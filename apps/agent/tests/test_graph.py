"""Graph orchestration with a scripted fake model. These tests prove control flow, limits and provenance only;
whether a real model chooses well (finds conditions, asks good questions) is measured in Task 9."""
import json
import logging
from dataclasses import replace

import pytest

from life_agent.core_client import CoreError
from life_agent.model import ProviderError

from fakes import (CONV, POLICY, answer_citing, POLICY_2, PUBLIC_DOC, FakeCore, FakeRetrieval, Harness, ManualClock, ProcessCrash, ScriptedModel, config,
                   contract, draft, evidence, evidence_ids, outcome_item, overview, reply, result_item, retrieval_ok,
                   retrieval_status, run_request, tool, uid, user_item)

PUBLIC_EVIDENCE = evidence("E1", "Điều 12 › Thời gian cân nhắc: 21 ngày kể từ ngày nhận Hợp Đồng.", doc=PUBLIC_DOC,
                           version="6865-2019", doc_type="TERMS", anchor=None, pages=[10], clause="Điều 12")
BENEFIT = evidence("E1", "Quyền lợi nội trú DEMO-TITAN A — Hạn mức 240.000.000 đồng/năm hợp đồng.")
WAITING = evidence("E1", "Chờ bệnh thông thường: 45 ngày; mốc kết thúc chờ 2024-08-15.", anchor="syn-premiums")


def payload(event):
    return event["payload"]


def test_public_question_goes_through_prepare_agent_tool_finalize():
    model = ScriptedModel([reply(tool("retrieve_public", query="thời gian cân nhắc")),
                           answer_citing("Thời gian cân nhắc là 21 ngày kể từ ngày nhận Hợp Đồng.")])
    h = Harness(model, retrieval=FakeRetrieval({"thời gian cân nhắc": retrieval_ok(PUBLIC_EVIDENCE)}))
    event = h.run(run_request("m1", "Thời gian cân nhắc là bao lâu?"))
    assert event["kind"] == "RESULT" and event["sequence"] == 4
    citation = payload(event)["result"]["citations"][0]
    assert citation == {"evidence_id": citation["evidence_id"], "document_id": PUBLIC_DOC, "document_version": "6865-2019",
                        "title": "Tài liệu synthetic", "document_type": "TERMS", "location": {"pages": [10], "clause": "Điều 12"}}
    assert h.state()["trace"] == ["prepare", "agent", "execute_tools", "agent", "finalize"]
    assert h.core.count("list_contracts") == 0 and h.core.count("get_contract_overview") == 0  # Public needs no contract


def test_evidence_trace_matches_each_model_dispatch_including_retry_without_private_text(caplog):
    question, first_query, second_query = "private-question", "private-query-1", "private-query-2"
    passage = "private-evidence-content"
    source = {**evidence("E1", passage, pages=[44], clause="private-clause"), "title": "private-title"}
    result = retrieval_ok(source)
    model = ScriptedModel([
        reply(tool("retrieve_private", query=first_query, policy_number=POLICY)),
        reply(tool("retrieve_private", query=second_query, policy_number=POLICY)),
        ProviderError("UNAVAILABLE", 503),
        answer_citing("Đã tìm được bằng chứng."),
    ])
    harness = Harness(model, retrieval=FakeRetrieval({first_query: result, second_query: result}))
    request = run_request("evidence-trace", question)
    with caplog.at_level(logging.INFO, logger="life_agent.graph"):
        event = harness.run(request)

    assert event["kind"] == "RESULT"
    raw = [record.getMessage().removeprefix("model_evidence_context ") for record in caplog.records
           if record.getMessage().startswith("model_evidence_context ")]
    traces = [json.loads(entry) for entry in raw]
    assert [trace["model_operation_id"] for trace in traces] == ["model-1", "model-2", "model-3", "model-retry"]
    assert all(trace[key] == request[key] for trace in traces for key in ("message_id", "run_id", "attempt_id"))
    assert [trace["sent_evidence_ids"] for trace in traces] == [evidence_ids(ctx) for ctx in model.contexts]
    assert traces[0]["retrievals"] == []
    first, second = harness.state()["work"]["source_outputs"]
    expected_retrievals = [
        {"operation_id": output["operation_id"], "tool": "retrieve_private", "status": "OK",
         "received_evidence": [{"evidence_id": output["result"]["evidence"][0]["evidence_id"],
                                "document_id": source["document_id"], "document_version": source["document_version"],
                                "document_type": "CONTRACT", "pages": [44]}]}
        for output in (first, second)
    ]
    for trace in traces[-2:]:
        assert trace["retrievals"] == expected_retrievals
        assert trace["omitted_evidence"] == {second["result"]["evidence"][0]["evidence_id"]: "duplicate"}
    private_values = (question, first_query, second_query, passage, POLICY, source["title"], "private-clause", "syn-benefits")
    assert all(value not in entry for value in private_values for entry in raw)


def test_progress_is_visible_to_store_before_history_tool_and_composition_calls():
    observed = []

    def observe(call):
        observed.append((call, [event["payload"]["stage"] for event in h.store.events if event["kind"] == "PROGRESS"]))

    class ObservedCore(FakeCore):
        def history(self, *args, **kwargs):
            observe("history")
            return super().history(*args, **kwargs)

    class ObservedRetrieval(FakeRetrieval):
        def retrieve_public(self, *args, **kwargs):
            observe("retrieval")
            return super().retrieve_public(*args, **kwargs)

    def choose_tool(_):
        observe("first_model")
        return reply(tool("retrieve_public", query="điều khoản"))

    def compose(context):
        observe("composition_model")
        return answer_citing("Thông tin điều khoản.")(context)

    h = Harness(ScriptedModel([choose_tool, compose]), core=ObservedCore(),
                retrieval=ObservedRetrieval({"điều khoản": retrieval_ok(PUBLIC_EVIDENCE)}))
    result = h.run(run_request("progress-stages", "Điều khoản là gì?", history_cursor="p1"))

    assert observed == [
        ("history", ["PREPARING"]), ("first_model", ["PREPARING"]),
        ("retrieval", ["PREPARING", "LOOKING_UP"]),
        ("composition_model", ["PREPARING", "LOOKING_UP", "COMPOSING"]),
    ]
    assert h.store.events[-1] == result and result["sequence"] == 4


@pytest.mark.parametrize("scenario", ["valid", "missing", "wrong_product", "unsupported_rate"])
def test_public_product_sections_only_use_their_own_visible_evidence(scenario):
    query = "quyền lợi bảo hiểm"
    question = "So sánh Hộ Vệ Xanh với Dự Phòng Xanh."
    ho_ve = {**evidence("E1", "Chi trả 100% số tiền bảo hiểm khi tử vong do tai nạn.",
                        doc=PUBLIC_DOC, version="terms-hv", doc_type="TERMS", anchor=None, pages=[4]),
             "product_code": "HoVeXanh"}
    du_phong = {**evidence("E2", "Khoa thường: 100% số tiền bảo hiểm/ngày. ICU: 300% số tiền bảo hiểm/ngày.",
                          doc=uid("public-dp"), version="terms-dp", doc_type="TERMS", anchor=None, pages=[4]),
                "product_code": "DuPhongXanh"}
    unrelated = {**evidence("E3", "Chi trả 0,2% số tiền bảo hiểm mỗi ngày.", doc=uid("public-other"),
                             version="terms-other", doc_type="TERMS", anchor=None, pages=[4]),
                 "product_code": "HanhTrinhHanhPhuc_GiaTangBaoVe"}

    class ProductRetrieval(FakeRetrieval):
        def retrieve_public(self, execution, query, *, product_codes=()):
            self.codes = tuple(product_codes)
            return super().retrieve_public(execution, query)

    def answer(context):
        items = context.retrieval_results[0]["evidence"]
        ho_ref, du_ref = items[0]["evidence_id"], items[-1]["evidence_id"]
        if scenario == "wrong_product":
            du_ref = ho_ref
        text = "Khoa thường 100% mỗi ngày; ICU 300% mỗi ngày."
        if scenario in ("missing", "unsupported_rate"):
            text = "Khoa thường 0,2% mỗi ngày."
        return reply(draft("Nội dung phẳng không được dùng.", cites=dict.fromkeys([ho_ref, du_ref])), notes={"product_sections": [
            {"product_code": "HoVeXanh", "message": "Tử vong do tai nạn được chi trả 100%.", "evidence_ids": [ho_ref]},
            {"product_code": "DuPhongXanh", "message": text, "evidence_ids": [du_ref]},
        ]})

    selected = [ho_ve, unrelated if scenario == "missing" else du_phong]
    retrieval = ProductRetrieval({query: retrieval_ok(*selected)})
    model = ScriptedModel([reply(tool("retrieve_public", query=query)), answer])
    h = Harness(model, retrieval=retrieval)
    event = h.run(run_request("product-scope", question))
    assert retrieval.codes == ("HoVeXanh", "DuPhongXanh")
    assert [p["code"] for p in model.contexts[-1].public_products] == list(retrieval.codes)
    result = payload(event)["result"]
    sections = result["message"].split("**Dự Phòng Xanh**")
    assert "**Hộ Vệ Xanh**" in sections[0] and "100%" in sections[0] and "[1]" in sections[0]
    assert "Nội dung phẳng" not in result["message"] and "0,2%" not in sections[1]
    expected = [(PUBLIC_DOC, "terms-hv", [4])]
    if scenario == "valid":
        assert "300%" in sections[1] and "[2]" in sections[1]
        expected.append((du_phong["document_id"], "terms-dp", [4]))
    else:
        assert "Chưa xác định" in sections[1] and "[2]" not in sections[1]
    assert [(c["document_id"], c["document_version"], c["location"]["pages"]) for c in result["citations"]] == expected


def test_focused_payment_question_preserves_the_entire_terms_paragraph():
    query = "Hộ Vệ Xanh tử vong do tai nạn"
    rate = "Tử vong do tai nạn được chi trả 100% số tiền bảo hiểm"
    terms = f"Khi sản phẩm có hiệu lực, {rate}. Trừ các khoản đã chi theo Điều 3 đến Điều 6."
    source = {**evidence("E1", f"Điều 1\n\n{terms}\n\nThương tật được chi trả 100%.", doc=PUBLIC_DOC,
                         version="terms-hv", doc_type="TERMS", anchor=None, pages=[4]), "product_code": "HoVeXanh"}
    notice = {**source, "evidence_id": "E2", "content": rate, "document_type": "NOTICE"}
    exclusions = {**source, "evidence_id": "E3", "content": "Điều 8 quy định các trường hợp loại trừ.",
                  "location": {"pages": [9]}}

    class ProductRetrieval(FakeRetrieval):
        def retrieve_public(self, execution, query, *, product_codes=()):
            return super().retrieve_public(execution, query)

    def answer(context):
        assert context.public_rate_quotes
        shown = context.retrieval_results[0]["evidence"]
        assert len(shown) == 2 and all(item["document_type"] == "TERMS" for item in shown)
        ref, exclusion_ref = (item["evidence_id"] for item in shown)
        return reply(draft("100%."), notes={"product_sections": [{"product_code": "HoVeXanh",
                      "message": "100%.", "evidence_ids": [ref, exclusion_ref], "verbatim_quotes": [
                          {"evidence_id": ref, "quote": f"Điều 1\n\nKhi sản phẩm có hiệu lực, {rate}"},
                          {"evidence_id": exclusion_ref, "quote": exclusions["content"]},
                      ]}]})

    h = Harness(ScriptedModel([reply(tool("retrieve_public", query=query)), answer]),
                retrieval=ProductRetrieval({query: retrieval_ok(source, notice, exclusions)}))
    result = payload(h.run(run_request("focused-rate", "Hộ Vệ Xanh chi trả bao nhiêu khi tử vong do tai nạn?")))["result"]
    assert result["message"] == f"**Hộ Vệ Xanh**\n\nĐiều 1\n\n{terms} [1]"
    assert len(result["citations"]) == 1 and result["citations"][0]["location"] == {"pages": [4]}


@pytest.mark.parametrize("total", [2, 103])
def test_active_catalog_question_uses_core_rows_before_calling_the_model(total):
    class CatalogCore(FakeCore):
        def active_catalog(self, execution, *, timeout):
            return {"total": total, "products": [{"code": "A", "name": "Sản phẩm A"},
                                                 {"code": "B", "name": "Sản phẩm B"}]}

    model = ScriptedModel([])
    h = Harness(model, core=CatalogCore())
    event = h.run(run_request("catalog-question", "Danh mục sản phẩm bảo hiểm đang hoạt động có bao nhiêu sản phẩm? Liệt kê tên."))
    result = payload(event)["result"]
    assert f"{total} sản phẩm đang hoạt động" in result["message"]
    assert "- Sản phẩm A\n- Sản phẩm B" in result["message"]
    assert ("Hiển thị 2 sản phẩm" in result["message"]) == (total > 2)
    assert result["citations"] == [] and model.contexts == []
    assert h.state()["work"]["counters"]["core_read_requests"] == 1


@pytest.mark.parametrize("waiting_available", [True, False])
def test_multipart_public_question_searches_each_group_and_reports_missing(waiting_available):
    question = ("Với Dự Phòng Xanh, quyền lợi chi trả và giới hạn tối đa mỗi năm là bao nhiêu, "
                "thời gian chờ tính từ ngày nào và có ngoại lệ gì?")
    benefit = {**evidence("E1", "Khoa thường chi trả 100%. Tối đa 100 ngày trong năm hợp đồng.",
                          doc=PUBLIC_DOC, version="terms", doc_type="TERMS", anchor=None, pages=[4]),
               "product_code": "DuPhongXanh"}
    waiting = {**benefit, "content": "Chờ 30 ngày tính từ ngày hiệu lực.", "location": {"pages": [5]}}

    class TopicsRetrieval(FakeRetrieval):
        def retrieve_public(self, execution, query, *, product_codes=()):
            assert product_codes == ("DuPhongXanh",)
            self.calls.append(query)
            if "thời gian chờ" in query.casefold():
                return retrieval_ok(waiting) if waiting_available else retrieval_status("NO_MATCH")
            return retrieval_ok(benefit)

    def answer(context):
        assert [topic["code"] for topic in context.public_topics] == ["benefits", "timing"]
        results = [source["evidence"] for source in context.retrieval_results]
        return reply(draft(""), notes={"topic_sections": [
            {"topic_code": "benefits", "message": "Khoa thường chi trả 100%, tối đa 100 ngày.",
             "evidence_ids": [results[0][0]["evidence_id"]]},
            {"topic_code": "timing", "message": "Chờ 30 ngày tính từ ngày hiệu lực.",
             "evidence_ids": [results[1][0]["evidence_id"]] if results[1] else []},
        ]})

    retrieval = TopicsRetrieval()
    model = ScriptedModel([reply(tool("retrieve_public", query="Dự Phòng Xanh")), answer])
    h = Harness(model, retrieval=retrieval)
    result = payload(h.run(run_request("multipart", question)))["result"]
    assert len(retrieval.calls) == 2 and "thời gian chờ" in retrieval.calls[1].casefold()
    assert "100%" in result["message"]
    if waiting_available:
        assert "30 ngày" in result["message"]
        assert [item["location"]["pages"][0] for item in result["citations"]] == [4, 5]
    else:
        assert "Chưa xác định" in result["message"] and "30 ngày" not in result["message"]
        assert [item["location"]["pages"][0] for item in result["citations"]] == [4]


def test_prepare_does_not_call_tools_and_each_cycle_runs_one_tool():
    model = ScriptedModel([reply(tool("list_contracts")),
                           reply(tool("retrieve_private", query="hạn mức nội trú", policy_number=POLICY)),
                           answer_citing(f"Theo hợp đồng {POLICY}: hạn mức 240.000.000 đồng/năm hợp đồng.")])
    core = FakeCore()
    core.contract_list = [contract(POLICY)]
    h = Harness(model, core=core, retrieval=FakeRetrieval({"hạn mức nội trú": retrieval_ok(BENEFIT)}))
    event = h.run(run_request("m1", "Hạn mức nội trú của tôi?"))
    assert event["kind"] == "RESULT"
    assert h.state()["trace"] == ["prepare", "agent", "execute_tools", "agent", "execute_tools", "agent", "finalize"]
    assert model.contexts[0].core_results == [] and model.contexts[0].retrieval_results == []
    assert h.retrieval.calls == [("retrieve_private", "hạn mức nội trú", POLICY)]
    assert h.state()["conversation"]["active_policy_number"] == POLICY


def test_multiple_contracts_produce_clarification_with_core_order():
    model = ScriptedModel([reply(tool("list_contracts")),
                           reply(draft("Bạn muốn hỏi hợp đồng nào?", response_type="CLARIFICATION"))])
    core = FakeCore()
    core.contract_list = [contract(POLICY_2, "Xanh Ước Mơ (fixture)"), contract(POLICY)]
    h = Harness(model, core=core)
    event = h.run(run_request("m1", "Hợp đồng của tôi có bổ trợ gì?"))
    assert payload(event)["result"]["response_type"] == "CLARIFICATION"
    pending = h.state()["conversation"]["pending_clarification"]
    assert pending["status"] == "PROPOSED"
    assert [o["policy_number"] for o in pending["options"]] == [POLICY_2, POLICY]


@pytest.mark.parametrize("script,status", [([[]], "OK"), ([CoreError("UNAVAILABLE"), CoreError("TIMEOUT")], "ERROR")])
def test_no_candidate_or_core_error_is_shown_as_is_and_nothing_is_guessed(script, status):
    model = ScriptedModel([reply(tool("list_contracts")),
                           reply(draft("Chưa truy xuất được hợp đồng nên chưa thể trả lời phần cá nhân."))])
    core = FakeCore()
    core.script["list_contracts"] = list(script)
    h = Harness(model, core=core)
    h.run(run_request("m1", "Hợp đồng của tôi còn hiệu lực không?"))
    seen = model.contexts[1].core_results[0]["result"]
    assert seen["status"] == status and seen["contracts"] == []
    assert h.retrieval.calls == [] and h.core.count("get_contract_overview") == 0


@pytest.mark.parametrize("bad", [
    [tool("list_contracts"), tool("retrieve_public", query="phí")],
    {"tool_calls": [tool("list_contracts")]},
    tool("list_contracts", customer_id="472f999c-4dd4-5510-9cf2-33838eddaad4"),
    tool("retrieve_private", query="x", policy_number=POLICY, scope=[{"document_id": "x"}]),
    tool("read_history", conversation_id="x"),
])
def test_invalid_decisions_fail_safely_without_running_any_tool(bad):
    h = Harness(ScriptedModel([reply(bad)]))
    event = h.run(run_request("m1", "?"))
    assert event["kind"] == "ERROR" and payload(event)["failure"] == {"code": "OUTPUT_INVALID", "retryable": False}
    assert h.retrieval.calls == [] and h.core.calls == []


def test_three_retrievals_per_message_errors_included_fourth_never_reaches_engine():
    queries = ["a", "b", "c", "d"]
    model = ScriptedModel([reply(tool("retrieve_public", query=q)) for q in queries] +
                          [answer_citing("Chỉ xác minh được một phần; phần còn lại chưa kiểm tra.")])
    retrieval = FakeRetrieval({"a": retrieval_status("ERROR", error="SEARCH_UNAVAILABLE"), "b": retrieval_ok(PUBLIC_EVIDENCE),
                               "c": retrieval_status("NO_MATCH")})
    h = Harness(model, retrieval=retrieval)
    event = h.run(run_request("m1", "Câu hỏi cần nhiều lần tìm"))
    assert event["kind"] == "RESULT"
    assert [c[1] for c in retrieval.calls] == ["a", "b", "c"]
    work = h.state()["work"]
    assert work["counters"]["retrieval_calls"] == 3
    assert {"source": "TOOL", "code": "BUDGET_EXHAUSTED", "operation_id": None} in work["errors"]
    assert "retrieve_public" not in model.contexts[-1].tools


def test_proactive_condition_search_without_explicit_ref():
    model = ScriptedModel([
        reply(tool("retrieve_private", query="quyền lợi nội trú", policy_number=POLICY)),
        reply(tool("retrieve_private", query="thời gian chờ nội trú", policy_number=POLICY)),
        answer_citing("Hạn mức 240.000.000 đồng/năm; áp dụng thời gian chờ 45 ngày với bệnh thông thường.")])
    retrieval = FakeRetrieval({"quyền lợi nội trú": retrieval_ok(BENEFIT), "thời gian chờ nội trú": retrieval_ok(WAITING)})
    h = Harness(model, retrieval=retrieval)
    event = h.run(run_request("m1", "Nằm viện thì được trả bao nhiêu?"))
    first = model.contexts[1].retrieval_results[0]
    assert first["missing"] == []  # no reference edge pointed to the waiting period
    assert len(retrieval.calls) == 2 and len(payload(event)["result"]["citations"]) == 2


def test_finish_reserve_reports_only_identified_pending_conditions():
    invented = {"text": "Điều kiện X chưa có nguồn", "basis_refs": ["evidence:op-99-E9"], "reason": "NOT_SEARCHED"}

    def condition_for(ids):
        return {"text": "Thời gian chờ 45 ngày với bệnh thông thường", "basis_refs": [f"evidence:{ids[0]}"], "reason": "FINISH_RESERVE"}
    model = ScriptedModel([
        reply(tool("retrieve_private", query="quyền lợi nội trú", policy_number=POLICY), tokens=(2200, 300)),
        answer_citing("Hạn mức 240.000.000 đồng/năm. Chưa kiểm tra xong điều kiện thời gian chờ.",
                      notes=lambda ids: {"unverified_conditions": [condition_for(ids), invented]})])
    h = Harness(model, retrieval=FakeRetrieval({"quyền lợi nội trú": retrieval_ok(BENEFIT)}))
    event = h.run(run_request("m1", "Nằm viện được trả không?",
                              limits_override={"turn_token_budget": 5000, "finish_reserve_tokens": 2000}))
    assert event["kind"] == "RESULT"
    final_context = model.contexts[-1]
    assert final_context.finishing and final_context.tools == {}
    work = h.state()["work"]
    assert [c["text"] for c in work["unverified_conditions"]] == ["Thời gian chờ 45 ngày với bệnh thông thường"]
    assert any(e["code"] == "CONDITION_WITHOUT_BASIS" for e in work["errors"])
    assert len(h.retrieval.calls) == 1


def test_tool_request_after_finish_threshold_is_rejected():
    model = ScriptedModel([reply(tool("retrieve_public", query="a"), tokens=(2200, 300)),
                           reply(tool("retrieve_public", query="b"))])
    h = Harness(model, retrieval=FakeRetrieval({"a": retrieval_ok(PUBLIC_EVIDENCE)}))
    event = h.run(run_request("m1", "?", limits_override={"turn_token_budget": 5000, "finish_reserve_tokens": 2000}))
    assert payload(event)["failure"]["code"] == "OUTPUT_INVALID" and len(h.retrieval.calls) == 1


def test_last_model_call_is_kept_for_finishing():
    model = ScriptedModel([reply(tool("retrieve_public", query="a")), answer_citing("Phần đã xác minh.")])
    h = Harness(model, retrieval=FakeRetrieval({"a": retrieval_ok(PUBLIC_EVIDENCE)}))
    h.run(run_request("m1", "?", limits_override={"model_calls_max": 2}))
    assert not model.contexts[0].finishing and model.contexts[1].finishing


def test_hard_token_cap_reports_unfinished_without_calling_the_model():
    model = ScriptedModel([])
    h = Harness(model)
    event = h.run(run_request("m1", "?", limits_override={"turn_token_budget": 500, "finish_reserve_tokens": 100}))
    assert payload(event)["failure"]["code"] == "BUDGET_EXHAUSTED" and model.contexts == []


def test_graph_step_cap_stops_a_loop():
    model = ScriptedModel([reply(tool("list_contracts"))] * 10)
    core = FakeCore()
    core.contract_list = [contract(POLICY)]
    h = Harness(model, core=core)
    event = h.run(run_request("m1", "?", limits_override={"graph_steps_max": 4, "core_read_requests_max": 20}))
    assert payload(event)["failure"]["code"] == "BUDGET_EXHAUSTED"
    assert h.state()["trace"][-1] == "finalize"


def test_deadline_exceeded_is_a_technical_failure():
    model = ScriptedModel([lambda ctx: (h.clock.advance(120), reply(tool("retrieve_public", query="a")))[1]])
    h = Harness(model, retrieval=FakeRetrieval({"a": retrieval_ok(PUBLIC_EVIDENCE)}))
    event = h.run(run_request("m1", "?"))
    assert payload(event)["failure"]["code"] == "DEADLINE_EXCEEDED" and h.retrieval.calls == []


def test_finalize_repairs_unknown_citation_once():
    model = ScriptedModel([reply(tool("retrieve_public", query="a")),
                           reply(draft("Sai trích dẫn.", cites=["op-77-E7"])),
                           answer_citing("Đúng trích dẫn.")])
    h = Harness(model, retrieval=FakeRetrieval({"a": retrieval_ok(PUBLIC_EVIDENCE)}))
    event = h.run(run_request("m1", "?"))
    assert event["kind"] == "RESULT"
    assert model.contexts[2].finalize_issue == {"issues": [{"code": "CITATION_UNKNOWN", "ref": "op-77-E7"}]}
    assert model.contexts[2].tools == {}  # repair only uses evidence already obtained
    assert h.state()["work"]["counters"]["repair_attempts"] == 1
    assert h.state()["trace"].count("finalize") == 2


def test_second_invalid_output_is_never_published():
    model = ScriptedModel([reply(draft("Sai.", cites=["E404"])), reply(draft("Vẫn sai.", cites=["E405"]))])
    h = Harness(model)
    event = h.run(run_request("m1", "?"))
    assert event["kind"] == "ERROR" and payload(event)["failure"]["code"] == "OUTPUT_INVALID"
    assert [e["kind"] for e in h.store.events] == ["PROGRESS", "PROGRESS", "ERROR"]


def test_invalid_attempt_from_core_stops_the_turn_without_retry():
    model = ScriptedModel([reply(tool("get_contract_overview", policy_number=POLICY))])
    core = FakeCore()
    core.script["get_contract_overview"] = [CoreError("INVALID_ATTEMPT")]
    h = Harness(model, core=core)
    event = h.run(run_request("m1", "?"))
    assert payload(event)["failure"]["code"] == "ATTEMPT_INVALID" and core.count("get_contract_overview") == 1


# ---------------------------------------------------------------- multi-turn
def clarification_turn(h):
    return h.run(run_request("m1", "Hợp đồng của tôi có bổ trợ gì?"))


def test_pending_clarification_over_two_turns_second_option_follows_core_order():
    picked = {}

    def choose(context):
        options = context.conversation["pending_clarification"]["options"]
        picked["policy"] = options[1]["policy_number"]  # "cái thứ hai" resolved against Core's order
        return reply(tool("get_contract_overview", policy_number=picked["policy"]))

    model = ScriptedModel([reply(tool("list_contracts")), reply(draft("Bạn chọn hợp đồng nào?", response_type="CLARIFICATION")),
                           choose, reply(draft(f"Hợp đồng {POLICY} chưa có bổ trợ được xác nhận đầy đủ.", actions=[]))])
    core = FakeCore()
    core.contract_list = [contract(POLICY_2), contract(POLICY)]
    core.overviews[POLICY] = overview(POLICY)
    h = Harness(model, core=core)
    first = clarification_turn(h)
    core.histories[CONV] = [
        user_item(1, "m1", "Hợp đồng của tôi có bổ trợ gì?", run="m1"), result_item(2, "m1", payload(first)["result"])]
    event = h.run(run_request("m2", "Cái thứ hai", history_cursor="p2"))
    assert picked["policy"] == POLICY
    assert ("get_contract_overview", POLICY, None, 3.0) in core.calls
    assert event["kind"] == "RESULT"
    assert h.state()["conversation"]["pending_clarification"] is None  # answered, so cleared
    assert h.store.usage(uid("message:m2"))["core_read_requests"] == 1  # new message, new budget


def test_clarification_not_accepted_by_core_is_not_used():
    model = ScriptedModel([reply(tool("list_contracts")), reply(draft("Bạn chọn hợp đồng nào?", response_type="CLARIFICATION")),
                           reply(draft("Bạn muốn hỏi hợp đồng nào trong danh sách?", response_type="CLARIFICATION"))])
    core = FakeCore()
    core.contract_list = [contract(POLICY_2), contract(POLICY)]
    h = Harness(model, core=core)
    clarification_turn(h)
    core.histories[CONV] = [user_item(1, "m1", "Hợp đồng của tôi có bổ trợ gì?", run="m1"), outcome_item(2, "m1")]
    h.run(run_request("m2", "Cái thứ hai", history_cursor="p2"))
    assert model.contexts[-1].conversation["pending_clarification"] is None
    assert h.state()["conversation"]["pending_clarification"]["asked_in_message_id"] == uid("message:m2")


def test_follow_up_after_failed_turn_reads_previous_request_with_new_budget():
    model = ScriptedModel([reply(tool("get_contract_overview", policy_number=POLICY)), RuntimeError("provider down"),
                           lambda ctx: reply(tool("get_contract_overview", policy_number=POLICY)),
                           reply(draft(f"Hợp đồng {POLICY}: danh sách bổ trợ chưa xác nhận đầy đủ."))])
    core = FakeCore()
    core.script["get_contract_overview"] = [CoreError("TIMEOUT"), CoreError("TIMEOUT")]
    core.overviews[POLICY] = overview(POLICY)
    h = Harness(model, core=core)
    failed = h.run(run_request("m1", f"Hợp đồng {POLICY} có những sản phẩm bổ trợ nào?"))
    assert payload(failed)["failure"]["code"] == "MODEL_ERROR"
    core.histories[CONV] = [user_item(1, "m1", f"Hợp đồng {POLICY} có những sản phẩm bổ trợ nào?", run="m1"),
                            outcome_item(2, "m1", code="MODEL_ERROR")]
    event = h.run(run_request("m2", "Trong đó có Lá Chắn Xanh không?", history_cursor="p2"))
    turns = model.contexts[2].conversation["recent_turns"]
    assert turns[0]["text"].startswith(f"Hợp đồng {POLICY}") and turns[1]["technical_outcome"] == "FAILED"
    assert model.contexts[2].core_results == []  # nothing from the failed turn is replayed as evidence
    assert event["kind"] == "RESULT"
    assert h.store.usage(uid("message:m1"))["core_read_requests"] == 2
    assert h.store.usage(uid("message:m2"))["core_read_requests"] == 1


def test_replay_of_same_message_after_crash_keeps_spent_budget():
    model = ScriptedModel([reply(tool("retrieve_public", query="a")), reply(tool("retrieve_public", query="b")), ProcessCrash(),
                           reply(tool("retrieve_public", query="c")), reply(tool("retrieve_public", query="d")),
                           answer_citing("Phần đã xác minh.", which=[0])])
    retrieval = FakeRetrieval({q: retrieval_ok(PUBLIC_EVIDENCE) for q in "abcd"})
    h = Harness(model, retrieval=retrieval)
    with pytest.raises(ProcessCrash):
        h.run(run_request("m1", "?"))
    event = h.run(run_request("m1", "?", attempt="a2"))
    assert event["kind"] == "RESULT" and event["attempt_id"] == uid("attempt:m1:a2")
    assert [c[1] for c in retrieval.calls] == ["a", "b", "c"]  # third call of the message; "d" never reaches the engine
    assert h.store.usage(uid("message:m1"))["retrieval_calls"] == 3


def test_crash_after_reservation_before_result_does_not_grant_the_budget_again():
    model = ScriptedModel([reply(tool("retrieve_public", query="a")),
                           reply(tool("retrieve_public", query="a")), answer_citing("Chưa truy xuất được tài liệu.")])
    retrieval = FakeRetrieval({"a": [ProcessCrash(), retrieval_ok(PUBLIC_EVIDENCE)]})
    h = Harness(model, retrieval=retrieval)
    with pytest.raises(ProcessCrash):
        h.run(run_request("m1", "?", limits_override={"retrieval_calls_max": 1}))
    event = h.run(run_request("m1", "?", attempt="a2", limits_override={"retrieval_calls_max": 1}))
    assert event["kind"] == "RESULT"
    assert len(retrieval.calls) == 1  # the reservation spent before the crash is not re-granted
    assert h.store.usage(uid("message:m1"))["retrieval_calls"] == 1


def test_redelivery_of_the_same_attempt_does_not_rerun_the_graph():
    model = ScriptedModel([reply(draft("Xin chào."))])
    h = Harness(model)
    first = h.run(run_request("m1", "Chào"))
    again = h.run(run_request("m1", "Chào"))
    assert again == first and len(model.contexts) == 1
    assert [e["kind"] for e in h.store.events] == ["PROGRESS", "PROGRESS", "RESULT"]


def test_new_attempt_after_retryable_failure_runs_again_with_spent_budget():
    model = ScriptedModel([reply(tool("retrieve_public", query="a")), RuntimeError("provider timeout"),
                           answer_citing("Phần đã xác minh.")])
    h = Harness(model, retrieval=FakeRetrieval({"a": retrieval_ok(PUBLIC_EVIDENCE)}))
    failed = h.run(run_request("m1", "?"))
    assert failed["payload"]["failure"] == {"code": "MODEL_ERROR", "retryable": True}
    retried = h.run(run_request("m1", "?", attempt="a2"))
    assert retried["kind"] == "RESULT" and retried["attempt_id"] == uid("attempt:m1:a2")
    assert len(h.retrieval.calls) == 1  # evidence from the first attempt is reused, not fetched again
    assert h.store.usage(uid("message:m1"))["model_calls"] == 3


def test_missing_g4_limits_refuse_to_run():
    model = ScriptedModel([])
    h = Harness(model)
    event = h.run(run_request("m1", "?", limits_override={"model_calls_max": None}))
    assert payload(event)["failure"]["code"] == "INTERNAL" and model.contexts == []


@pytest.mark.parametrize("complete", [True, False])
def test_long_history_only_advances_coverage_for_a_complete_summary(complete):
    class SummaryModel(ScriptedModel):
        def summarize(self, items, *, max_chars):
            return replace(super().summarize(items, max_chars=max_chars), complete=complete)

    model = SummaryModel([reply(draft("Đã nắm bối cảnh."))])
    core = FakeCore()
    core.histories[CONV] = [user_item(i, f"h{i}", "nội dung " * 60) for i in range(1, 11)]
    h = Harness(model, core=core, cfg=config(recent_turns=3, history_summary_threshold_chars=1000))
    h.run(run_request("m11", "Tiếp tục", history_cursor="p10"))
    summary = h.state()["conversation"]["history_summary"]
    if complete:
        assert summary["covers_through"] == "7"
    else:
        assert summary is None
        assert [item["position"] for item in h.state()["recent_history"]] == [str(i) for i in range(1, 11)]
    assert len(model.summaries) == 1
    assert [t["position"] for t in model.contexts[0].conversation["recent_turns"]] == ["8", "9", "10"]
    assert h.store.usage(uid("message:m11"))["model_calls"] == 2


def test_summary_crash_before_prepare_checkpoint_does_not_reuse_call_reservation():
    class CrashingSummaryModel(ScriptedModel):
        def summarize(self, items, *, max_chars):
            self.summaries.append(items)
            raise ProcessCrash()

    model = CrashingSummaryModel([])
    core = FakeCore()
    core.histories[CONV] = [user_item(i, f"h{i}", "synthetic history " * 60) for i in range(1, 7)]
    h = Harness(model, core=core, cfg=config(recent_turns=1, history_summary_threshold_chars=100))
    for attempt in ("a1", "a2", "a3"):
        try:
            h.run(run_request("m7", "Continue", history_cursor="p6", attempt=attempt,
                              limits_override={"model_calls_max": 1}))
        except ProcessCrash:
            pass
    assert len(model.summaries) == 1
    assert h.store.usage(uid("message:m7"))["model_calls"] == 1


def test_model_answer_returning_after_deadline_is_not_published():
    clock = ManualClock()

    def late_answer(context):
        clock.advance(120)
        return reply(draft("This late answer must not be published."))

    h = Harness(ScriptedModel([late_answer]), clock=clock)
    event = h.run(run_request("late", "Question"))
    assert event["kind"] == "ERROR"
    assert payload(event)["failure"]["code"] == "DEADLINE_EXCEEDED"
    assert h.state()["result"] is None


def test_actual_model_usage_exceeding_token_cap_is_not_published():
    model = ScriptedModel([reply(draft("Over-budget answer"), tokens=(6000, 80))])
    h = Harness(model)
    event = h.run(run_request("over-budget", "Question",
                              limits_override={"turn_token_budget": 5000, "finish_reserve_tokens": 500}))
    assert event["kind"] == "ERROR"
    assert payload(event)["failure"]["code"] == "BUDGET_EXHAUSTED"


def test_long_evidence_ids_keep_distinct_sources():
    first = evidence("a" * 63 + "A", "First source", doc=PUBLIC_DOC)
    second = evidence("a" * 63 + "B", "Second source", doc=uid("other-document"))
    raw = retrieval_ok(first, second)
    model = ScriptedModel([reply(tool("retrieve_public", query="sources")), answer_citing("Two sources")])
    h = Harness(model, retrieval=FakeRetrieval({"sources": raw}))
    event = h.run(run_request("sources", "Compare the sources"))
    received = model.contexts[1].retrieval_results[0]["evidence"]
    assert len({item["evidence_id"] for item in received}) == 2
    assert [c["document_id"] for c in payload(event)["result"]["citations"]] == [first["document_id"], second["document_id"]]


def test_repair_rejects_new_tool_call_without_executing_it():
    model = ScriptedModel([reply(draft("Unknown citation", cites=["E404"])),
                           reply(tool("retrieve_public", query="repair search")), reply(draft("Must not reach here"))])
    h = Harness(model, retrieval=FakeRetrieval({"repair search": retrieval_ok(PUBLIC_EVIDENCE)}))
    event = h.run(run_request("repair-tool", "Question"))
    assert event["kind"] == "ERROR"
    assert payload(event)["failure"]["code"] == "OUTPUT_INVALID"
    assert h.retrieval.calls == []
    assert model.contexts[1].tools == {}


@pytest.mark.parametrize("error,expected_sleeps", [
    (ProviderError("UNAVAILABLE", 503), [2.0]),
    (ProviderError("RATE_LIMITED", 429), [2.0]),
    (ProviderError("TIMEOUT"), []),
])
def test_model_retry_applies_backoff_only_to_outage_and_rate_limit(error, expected_sleeps):
    clock = ManualClock()
    model = ScriptedModel([error, reply(draft("Đã phục hồi."))])
    h = Harness(model, clock=clock)
    event = h.run(run_request("retry-backoff", "Câu hỏi"))
    assert event["kind"] == "RESULT"
    assert clock.sleeps == expected_sleeps
    assert h.store.usage(uid("message:retry-backoff"))["model_calls"] == 2


def test_model_retry_skips_backoff_and_reservation_when_deadline_too_close():
    from datetime import timedelta

    clock = ManualClock()
    model = ScriptedModel([ProviderError("UNAVAILABLE", 503), reply(draft("Không được gọi."))])
    h = Harness(model, clock=clock)
    tight_deadline = (clock.now() + timedelta(seconds=1.5)).isoformat().replace("+00:00", "Z")
    event = h.run(run_request("retry-tight-deadline", "Câu hỏi", limits_override={"deadline_at": tight_deadline}))
    assert event["kind"] == "ERROR"
    assert payload(event)["failure"] == {"code": "MODEL_ERROR", "retryable": True}
    assert clock.sleeps == []
    assert h.store.usage(uid("message:retry-tight-deadline"))["model_calls"] == 1


def test_second_unavailable_after_single_retry_does_not_sleep_again():
    clock = ManualClock()
    model = ScriptedModel([
        ProviderError("UNAVAILABLE", 503),
        reply(tool("retrieve_public", query="a")),
        ProviderError("UNAVAILABLE", 503),
        reply(draft("Không được gọi.")),
    ])
    h = Harness(model, retrieval=FakeRetrieval({"a": retrieval_ok(PUBLIC_EVIDENCE)}), clock=clock)
    event = h.run(run_request("retry-once-only", "Câu hỏi"))
    assert event["kind"] == "ERROR"
    assert payload(event)["failure"] == {"code": "MODEL_ERROR", "retryable": True}
    assert clock.sleeps == [2.0]
    assert h.store.usage(uid("message:retry-once-only"))["model_calls"] == 3


def test_finalize_sanitizes_internal_ids_and_numeric_markers_without_touching_math_or_pii():
    query = "xanh phú quý rút tiền"
    src1 = evidence("E1", "Điều 24 quy định rút tối đa 80%.", pages=[19])
    src2 = evidence("E2", "Thời gian chờ 90 ngày và sống 14 ngày.", pages=[6])
    raw_msg = (
        "Theo Điều 24 [op-3-E1], mức rút tối đa là 80% của [Giá Trị Tài Khoản Cơ Bản trừ Phí Chấm Dứt Hợp Đồng].\n"
        "- Mức 100% [op-3-E1, op-3-E2] áp dụng cho năm [2025] (theo op-3-E1) và [3] [6].\n"
        "  - Liên hệ [đã ẩn SĐT] hoặc [1](https://example.invalid) `op-3-E2` [core:op-2] [evidence:op-3-E1].\n"
        "[1] Mục danh sách hợp lệ giữ nguyên."
    )
    model = ScriptedModel([
        reply(tool("retrieve_public", query=query)),
        lambda ctx: reply(draft(raw_msg, cites=[e["evidence_id"] for e in ctx.retrieval_results[0]["evidence"]])),
    ])
    h = Harness(model, retrieval=FakeRetrieval({query: retrieval_ok(src1, src2)}))
    event = h.run(run_request("sanitize-inline", "Giới hạn rút thế nào?"))
    msg = payload(event)["result"]["message"]
    for leaked in ("op-3-E1", "op-3-E2", "core:op-2", "evidence:", "[3]", "[6]"):
        assert leaked not in msg
    assert "[Giá Trị Tài Khoản Cơ Bản trừ Phí Chấm Dứt Hợp Đồng]" in msg
    assert "[2025]" in msg and "[đã ẩn SĐT]" in msg and "[1](https://example.invalid)" in msg
    assert "[1] Mục danh sách hợp lệ giữ nguyên." in msg
    assert "  - Liên hệ" in msg and " ." not in msg and " ," not in msg
    assert len(payload(event)["result"]["citations"]) == 2


def test_empty_message_after_stripping_internal_id_triggers_repair():
    model = ScriptedModel([
        reply(tool("retrieve_public", query="q")),
        lambda ctx: reply(draft(f"[{ctx.retrieval_results[0]['evidence'][0]['evidence_id']}]",
                                cites=[ctx.retrieval_results[0]["evidence"][0]["evidence_id"]])),
        lambda ctx: reply(draft("Đã nêu điều khoản đầy đủ.",
                                cites=[ctx.retrieval_results[0]["evidence"][0]["evidence_id"]])),
    ])
    h = Harness(model, retrieval=FakeRetrieval({"q": retrieval_ok(PUBLIC_EVIDENCE)}))
    event = h.run(run_request("empty-after-strip", "Câu hỏi"))
    assert event["kind"] == "RESULT"
    assert model.contexts[2].finalize_issue == {"issues": [{"code": "EMPTY_MESSAGE", "ref": "message"}]}
    assert payload(event)["result"]["message"] == "Đã nêu điều khoản đầy đủ."


def test_public_product_single_fallback_decimal_normalization_and_factor_quote():
    query = "HTHP trợ cấp nằm viện ICU"
    hthp_text = (
        "Điều 1. Quyền lợi trợ cấp y tế\n\n"
        "a) Trợ cấp Nằm Viện bằng 0,2% Số Tiền Bảo Hiểm (tối thiểu 200 ngàn đồng và tối đa 03 triệu đồng).\n\n"
        "b) Trợ cấp Nằm Viện đặc biệt bằng 2 lần Quyền lợi trợ cấp Nằm Viện khi điều trị tại ICU."
    )
    h4 = {**evidence("E1", hthp_text, doc=PUBLIC_DOC, version="terms-hthp", doc_type="TERMS", anchor=None, pages=[4]),
          "product_code": "HanhTrinhHanhPhuc_GiaTangBaoVe"}
    # 1. Single-product reply omitting product_sections with Decimal-equivalent 0,20% and prefixed evidence_id
    model = ScriptedModel([
        reply(tool("retrieve_public", query=query)),
        lambda ctx: reply(draft("Trợ cấp nằm viện 0,20% STBH; ICU bằng 2 lần mức thường.",
                                cites=[ctx.retrieval_results[0]["evidence"][0]["evidence_id"]])),
    ])
    h = Harness(model, retrieval=FakeRetrieval({query: retrieval_ok(h4)}))
    event = h.run(run_request("b01-single", "Còn Hành Trình Hạnh Phúc – Gia Tăng Bảo Vệ thì sao?"))
    res = payload(event)["result"]
    assert "0,20%" in res["message"] and "2 lần" in res["message"] and "[1]" in res["message"]
    assert len(res["citations"]) == 1 and len(model.contexts) == 2

    # 2. Focused rate quote preserves "2 lần" paragraph alongside "0,2%" paragraph while still dropping exclusion-only text
    excl = {**h4, "evidence_id": "E2", "content": "Điều 8 quy định các trường hợp loại trừ.", "location": {"pages": [9]}}
    def quote_answer(ctx):
        items = ctx.retrieval_results[0]["evidence"]
        ref, ex_ref = items[0]["evidence_id"], items[1]["evidence_id"]
        return reply(draft("Giới thiệu."), notes={"product_sections": [{
            "product_code": "HanhTrinhHanhPhuc_GiaTangBaoVe", "message": "",
            "evidence_ids": [f"evidence:{ref}"],
            "verbatim_quotes": [
                {"evidence_id": f"evidence:{ref}", "quote": "Trợ cấp Nằm Viện bằng 0,2% Số Tiền Bảo Hiểm"},
                {"evidence_id": ref, "quote": "Trợ cấp Nằm Viện đặc biệt bằng 2 lần Quyền lợi trợ cấp Nằm Viện"},
                {"evidence_id": ex_ref, "quote": excl["content"]},
            ],
        }]})

    model2 = ScriptedModel([reply(tool("retrieve_public", query=query)), quote_answer])
    h2 = Harness(model2, retrieval=FakeRetrieval({query: retrieval_ok(h4, excl)}))
    res2 = payload(h2.run(run_request(
        "b01-quote", "Hành Trình Hạnh Phúc – Gia Tăng Bảo Vệ chi trả bao nhiêu khi nằm viện?",
    )))["result"]
    assert "0,2%" in res2["message"] and "2 lần Quyền lợi trợ cấp Nằm Viện" in res2["message"]
    assert "Điều 8" not in res2["message"] and len(res2["citations"]) == 1


def test_followup_retrieve_public_uses_product_codes_from_query_without_enabling_product_sections():
    query = "Xanh Phú Quý Điều 25 Chuyển đổi Quỹ trong cùng một tài khoản"
    retrieval = FakeRetrieval({query: retrieval_ok(PUBLIC_EVIDENCE)})
    model = ScriptedModel([
        reply(tool("retrieve_public", query=query)),
        lambda ctx: reply(draft("Theo Điều 25, chuyển đổi quỹ áp dụng trong cùng một tài khoản.",
                                cites=[ctx.retrieval_results[0]["evidence"][0]["evidence_id"]])),
    ])
    h = Harness(model, retrieval=retrieval)
    event = h.run(run_request("b12-5", "Tôi đổi ý, muốn chuyển số đó từ Tài Khoản Cơ Bản sang Tài Khoản Đóng Thêm thì sao?"))
    assert event["kind"] == "RESULT"
    assert retrieval.calls == [("retrieve_public", query, ("XanhPhuQuy",))]
    assert model.contexts[0].public_products == [] and model.contexts[1].public_products == []


def test_unverified_conditions_accepts_message_ref_and_clips_long_text_without_condition_error():
    long_cond = "Điều kiện kiểm tra phân bổ quỹ: " + ("chi tiết " * 50)
    model = ScriptedModel([
        lambda ctx: reply(
            draft("Tỷ lệ 85% và 15% đáp ứng điều kiện."),
            notes={"unverified_conditions": [
                {"text": long_cond, "basis_refs": [ctx.question_ref], "reason": "NOT_SEARCHED"},
            ]},
        ),
    ])
    h = Harness(model)
    event = h.run(run_request("b12-2", "Giả sử chia 85% và 15% vào hai quỹ thì đạt chưa?"))
    assert event["kind"] == "RESULT"
    work = h.state()["work"]
    assert not any(e["code"] == "CONDITION_WITHOUT_BASIS" for e in work["errors"])
    assert len(work["unverified_conditions"]) == 1 and len(work["unverified_conditions"][0]["text"]) <= 300


def test_failed_turn_does_not_leak_active_policy_or_topic_to_next_turn():
    core = FakeCore()
    core.overviews[POLICY] = overview(POLICY)
    model = ScriptedModel([
        reply(tool("get_contract_overview", policy_number=POLICY), notes={"topic": f"Hợp đồng {POLICY}"}),
        ProviderError("UNAVAILABLE", 503),
        ProviderError("UNAVAILABLE", 503),
        reply(draft("Tôi chưa có căn cứ xác nhận trạng thái hồ sơ.")),
    ])
    h = Harness(model, core=core)
    failed = h.run(run_request("b06-5", "Hóa đơn 20 triệu có đủ tính tiền không?"))
    assert failed["kind"] == "ERROR"
    assert h.state()["conversation"]["active_policy_number"] is None
    assert h.state()["conversation"]["topic"] is None
    core.histories[CONV] = [user_item(1, "b06-5", "Hóa đơn 20 triệu?", run="b06-5"),
                            outcome_item(2, "b06-5", code="MODEL_ERROR")]
    event = h.run(run_request("b06-6", "Giả sử tôi đã gửi giấy tờ, bạn xác nhận duyệt chưa?", history_cursor="p2"))
    assert event["kind"] == "RESULT"
    assert model.contexts[-1].conversation["active_policy_number"] is None
    assert model.contexts[-1].conversation["topic"] is None


def test_public_switch_clears_active_policy_even_when_switch_turn_fails():
    core = FakeCore()
    core.overviews[POLICY] = overview(POLICY)
    model = ScriptedModel([
        reply(tool("get_contract_overview", policy_number=POLICY)),
        reply(draft(f"Hợp đồng {POLICY} là Hành Trình Hạnh Phúc.")),
        ProviderError("UNAVAILABLE", 503),
        ProviderError("UNAVAILABLE", 503),
        reply(draft("Chấm dứt trước hạn Xanh Ước Mơ không đảm bảo hoàn đủ phí.")),
    ])
    h = Harness(model, core=core)
    assert h.run(run_request("b10-4", "Hợp đồng của tôi đang áp dụng bản nào?"))["kind"] == "RESULT"
    assert h.state()["conversation"]["active_policy_number"] == POLICY
    core.histories[CONV] = [
        user_item(1, "b10-4", "Hợp đồng của tôi đang áp dụng bản nào?", run="b10-4"),
        result_item(2, "b10-4", draft(f"Hợp đồng {POLICY} là Hành Trình Hạnh Phúc.")),
    ]
    assert h.run(run_request("b10-5", "So riêng rủi ro đầu tư, Xanh Ước Mơ và Xanh Phú Quý khác nhau thế nào?",
                             history_cursor="p2"))["kind"] == "ERROR"
    assert h.state()["conversation"]["active_policy_number"] is None
    core.histories[CONV] += [
        user_item(3, "b10-5", "So riêng rủi ro đầu tư, Xanh Ước Mơ và Xanh Phú Quý khác nhau thế nào?", run="b10-5"),
        outcome_item(4, "b10-5", code="MODEL_ERROR"),
    ]
    assert h.run(run_request("b10-6", "Có lãi suất tối thiểu thì chấm dứt trước hạn chắc chắn nhận đủ phí chứ?",
                             history_cursor="p4"))["kind"] == "RESULT"
    assert model.contexts[-1].conversation["active_policy_number"] is None


def test_core_rejected_result_rolls_back_active_policy_and_speculative_overview_does_not_stick():
    core = FakeCore()
    core.overviews[POLICY] = overview(POLICY)
    # 1. Core rejects run 1 -> turn 2 rolls back active_policy_number to None
    model = ScriptedModel([
        reply(tool("get_contract_overview", policy_number=POLICY)),
        reply(draft(f"Hợp đồng {POLICY} đang hiệu lực.")),
        reply(draft("Câu hỏi tiếp theo.")),
    ])
    h = Harness(model, core=core)
    assert h.run(run_request("rb-1", "Xem hợp đồng của tôi."))["kind"] == "RESULT"
    assert h.state()["conversation"]["active_policy_number"] == POLICY
    core.histories[CONV] = [user_item(1, "rb-1", "Xem hợp đồng của tôi.", run="rb-1"),
                            outcome_item(2, "rb-1", code="OUTPUT_INVALID")]
    assert h.run(run_request("rb-2", "Còn điều kiện khác thì sao?", history_cursor="p2"))["kind"] == "RESULT"
    assert model.contexts[-1].conversation["active_policy_number"] is None

    # 2. Speculative get_contract_overview unused in a Public answer does not stick active_policy_number
    model2 = ScriptedModel([
        reply(tool("get_contract_overview", policy_number=POLICY)),
        reply(tool("retrieve_public", query="Dự Phòng Xanh")),
        lambda ctx: reply(draft("Dự Phòng Xanh chi trả theo STBH và số ngày nằm viện.",
                                cites=[ctx.retrieval_results[0]["evidence"][0]["evidence_id"]])),
    ])
    h2 = Harness(model2, core=core, retrieval=FakeRetrieval({"Dự Phòng Xanh": retrieval_ok(PUBLIC_EVIDENCE)}))
    assert h2.run(run_request("spec-1", "Hóa đơn 20 triệu tính thế nào?"))["kind"] == "RESULT"
    assert h2.state()["conversation"]["active_policy_number"] is None


def test_replay_after_crash_preserves_mid_turn_policy_and_commits_only_on_finalize():
    core = FakeCore()
    core.overviews[POLICY] = overview(POLICY)
    model = ScriptedModel([
        reply(tool("get_contract_overview", policy_number=POLICY)),
        ProcessCrash(),
        reply(draft(f"Hợp đồng {POLICY} đang có hiệu lực.")),
    ])
    h = Harness(model, core=core)
    with pytest.raises(ProcessCrash):
        h.run(run_request("cr-1", "Xem hợp đồng của tôi."))
    assert h.state()["conversation"]["active_policy_number"] is None
    event = h.run(run_request("cr-1", "Xem hợp đồng của tôi.", attempt="a2"))
    assert event["kind"] == "RESULT"
    assert model.contexts[-1].conversation["active_policy_number"] == POLICY
    assert h.state()["conversation"]["active_policy_number"] == POLICY
