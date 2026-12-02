"""Ticket handoff summary: six groups and source provenance checked by code. Whether the summary is faithful to what
the customer meant is judged with a real model and a rubric in Task 9, not here."""
import pytest

from life_agent.core_client import CoreError

from fakes import (COPILOT_CONV, CONV, POLICY, PUBLIC_DOC, FakeCore, FakeRetrieval, Harness, ScriptedModel,
                   answer_citing, draft, evidence, evidence_ids, overview, reply, retrieval_ok, run_request, tool, uid)

BENEFIT = evidence("E1", "Quyền lợi nội trú DEMO-TITAN A — Hạn mức 240.000.000 đồng/năm hợp đồng.")


def summary(verified_refs):
    return {"request": "Khách muốn biết hồ sơ nằm viện có được chi trả không.",
            "context": f"Hợp đồng {POLICY}; quyền lợi nội trú DEMO-TITAN A.",
            "customer_statements": ["Khách cho biết người được bảo hiểm nằm viện 3 ngày.", "Khách sửa lại: không phải 5 ngày."],
            "verified_findings": [{"text": "Hạn mức nội trú 240.000.000 đồng/năm hợp đồng.", "source_refs": verified_refs}],
            "attempted_steps": ["Đọc tổng quan hợp đồng.", "Tra quyền lợi nội trú."],
            "pending_issues": ["Chưa có hồ sơ y tế/hóa đơn để đối chiếu điều kiện chi trả."]}


def ticket_with(refs_from_context):
    return lambda context: [{"type": "PROPOSE_TICKET", "summary": summary(refs_from_context(context))}]


def harness(model, *, overview_script=None):
    core = FakeCore()
    core.overviews[POLICY] = overview(POLICY)
    if overview_script:
        core.script["get_contract_overview"] = overview_script
    return Harness(model, core=core, retrieval=FakeRetrieval({"nội trú": retrieval_ok(BENEFIT)}))


def test_ticket_summary_keeps_source_provenance():
    refs = lambda c: [c.core_results[0]["source_ref"], f"evidence:{c.retrieval_results[0]['evidence'][0]['evidence_id']}"]
    model = ScriptedModel([reply(tool("get_contract_overview", policy_number=POLICY)),
                           reply(tool("retrieve_private", query="nội trú", policy_number=POLICY)),
                           answer_citing("Đây là thông tin tham khảo; em đề xuất chuyển Staff kiểm tra hồ sơ.",
                                         actions=ticket_with(refs))])
    h = harness(model)
    event = h.run(run_request("m1", "Nằm viện 3 ngày có được trả không?"))
    action = event["payload"]["result"]["actions"][0]
    assert action["type"] == "PROPOSE_TICKET"
    assert set(action["summary"]) == {"request", "context", "customer_statements", "verified_findings", "attempted_steps",
                                      "pending_issues"}
    kinds = [ref.split(":")[0] for ref in action["summary"]["verified_findings"][0]["source_refs"]]
    assert kinds == ["core", "evidence"]
    assert "Khách sửa lại: không phải 5 ngày." in action["summary"]["customer_statements"]


def test_evidence_behind_a_ticket_finding_is_always_cited_so_core_can_resolve_it():
    """Core resolves summary source refs against the citations it validated in the same RESULT (interim for contracts
    6.1): evidence used only by the summary is appended to the citations by code, without another model call."""
    refs = lambda c: [f"evidence:{c.retrieval_results[0]['evidence'][0]['evidence_id']}"]
    model = ScriptedModel([reply(tool("retrieve_private", query="nội trú", policy_number=POLICY)),
                           answer_citing("Em đề xuất tạo yêu cầu hỗ trợ.", which=[], actions=ticket_with(refs))])
    event = harness(model).run(run_request("m1", "Nằm viện 3 ngày có được trả không?"))
    result = event["payload"]["result"]
    ref = result["actions"][0]["summary"]["verified_findings"][0]["source_refs"][0]
    assert [f"evidence:{c['evidence_id']}" for c in result["citations"]] == [ref]
    assert len(model.contexts) == 2  # no repair round


def test_public_grounding_keeps_answer_numbering_and_adds_ticket_sources_once():
    query = "quyền lợi bảo hiểm"
    ticket_source = {**evidence("E1", "Điều 8 quy định loại trừ quyền lợi.", doc=PUBLIC_DOC,
                               doc_type="TERMS", pages=[8]), "product_code": "HoVeXanh"}
    answer_source = {**evidence("E2", "Chi trả 100% khi tử vong do tai nạn.", doc=PUBLIC_DOC,
                               doc_type="TERMS", pages=[4]), "product_code": "HoVeXanh"}

    class ProductRetrieval(FakeRetrieval):
        def retrieve_public(self, execution, query, *, product_codes=()):
            return super().retrieve_public(execution, query)

    def answer(context):
        ticket_id, answer_id = evidence_ids(context)
        refs = [f"evidence:{ticket_id}", f"evidence:{answer_id}"]
        first = {**summary(refs), "verified_findings": [{"text": "Điều 8 quy định loại trừ.", "source_refs": refs}]}
        second = {**first, "request": "Khách cần kiểm tra điều khoản loại trừ."}
        actions = [{"type": "PROPOSE_TICKET", "summary": finding} for finding in (first, second)]
        sections = [
            {"product_code": "HoVeXanh", "message": "Chi trả 100% khi tử vong do tai nạn.",
             "evidence_ids": [answer_id]},
            {"product_code": "DuPhongXanh", "message": "Chi trả 100% khi tử vong do tai nạn.",
             "evidence_ids": [answer_id]},
        ]
        return reply(draft("Nội dung chưa đối chiếu.", actions=actions), notes={"product_sections": sections})

    model = ScriptedModel([reply(tool("retrieve_public", query=query)), answer])
    h = Harness(model, retrieval=ProductRetrieval({query: retrieval_ok(ticket_source, answer_source)}))
    event = h.run(run_request("public-ticket", "So sánh Hộ Vệ Xanh với Dự Phòng Xanh."))

    result = event["payload"]["result"]
    assert result["message"] == ("**Hộ Vệ Xanh**\n\nChi trả 100% khi tử vong do tai nạn. [1]\n\n"
                                 "**Dự Phòng Xanh**\n\nChưa xác định được quyền lợi được hỏi từ tài liệu hiện có.")
    assert [citation["location"]["pages"] for citation in result["citations"]] == [[4], [8]]
    assert len(result["actions"]) == 2
    refs = [f"evidence:{citation['evidence_id']}" for citation in reversed(result["citations"])]
    assert all(action["summary"]["verified_findings"][0]["source_refs"] == refs for action in result["actions"])
    assert len(model.contexts) == 2


@pytest.mark.parametrize("repair_succeeds", [True, False])
def test_ticket_citation_overflow_gets_one_bounded_repair(repair_succeeds):
    answer_sources = retrieval_ok(*(evidence(f"E{i}", f"Nguồn chi tiết {i}") for i in range(20)))
    retrieval = FakeRetrieval({"chi tiết": answer_sources, "nội trú": retrieval_ok(BENEFIT)})
    actions = ticket_with(lambda c: [f"evidence:{evidence_ids(c)[-1]}"])
    overflowing = answer_citing("Đã đối chiếu hồ sơ.", which=list(range(20)), actions=actions)
    repaired = answer_citing("Đã đối chiếu hồ sơ.", which=list(range(19)), actions=actions)
    model = ScriptedModel([
        reply(tool("retrieve_private", query="chi tiết", policy_number=POLICY)),
        reply(tool("retrieve_private", query="nội trú", policy_number=POLICY)),
        overflowing, repaired if repair_succeeds else overflowing,
    ])
    h = Harness(model, retrieval=retrieval)
    event = h.run(run_request("ticket-citation-cap", "Đối chiếu giúp hồ sơ của tôi."))

    assert model.contexts[-1].finalize_issue == {"issues": [{"code": "TOO_MANY_SOURCES", "ref": "21", "limit": 20}]}
    assert h.state()["work"]["counters"]["repair_attempts"] == 1
    if repair_succeeds:
        result = event["payload"]["result"]
        assert len(result["citations"]) == 20
        final_reference = result["actions"][0]["summary"]["verified_findings"][0]["source_refs"][0]
        assert f"evidence:{result['citations'][-1]['evidence_id']}" == final_reference
    else:
        assert event["kind"] == "ERROR" and event["payload"]["failure"]["code"] == "OUTPUT_INVALID"


def test_ticket_cannot_cite_evidence_replaced_by_a_new_retrieval():
    retrieval = FakeRetrieval({"nội trú": [retrieval_ok(BENEFIT), retrieval_ok(evidence("E2", "Điều khoản cập nhật."))]})
    lookup = reply(tool("retrieve_private", query="nội trú", policy_number=POLICY))
    old_ref = ""

    def repeat_lookup(context):
        nonlocal old_ref
        old_ref = f"evidence:{evidence_ids(context)[0]}"
        return lookup

    model = ScriptedModel([
        lookup, repeat_lookup,
        answer_citing("Đề xuất tạo yêu cầu.", which=[], actions=ticket_with(lambda _: [old_ref])),
        answer_citing("Đề xuất tạo yêu cầu đã đối chiếu.", which=[],
                      actions=ticket_with(lambda c: [f"evidence:{evidence_ids(c)[0]}"])),
    ])
    h = Harness(model, retrieval=retrieval)
    event = h.run(run_request("ticket-replaced-source", "Nhờ kiểm tra quyền lợi nội trú."))

    assert model.contexts[3].finalize_issue == {"issues": [{"code": "SOURCE_REF_UNKNOWN", "ref": old_ref}]}
    result = event["payload"]["result"]
    [current] = result["citations"]
    assert current["evidence_id"] == evidence_ids(model.contexts[3])[0]
    assert f"evidence:{current['evidence_id']}" != old_ref


def test_customer_message_is_never_a_verified_finding():
    refs = lambda c: [f"message:{uid('message:m1')}"]
    h = harness(ScriptedModel([answer_citing("Tóm tắt.", actions=ticket_with(refs))]))
    event = h.run(run_request("m1", "Tôi nằm viện 3 ngày."))
    assert event["kind"] == "ERROR" and event["payload"]["failure"]["code"] == "OUTPUT_INVALID"


def test_failed_tool_or_invented_refs_are_rejected_by_finalize():
    refs = lambda c: [c.core_results[0]["source_ref"]]  # the overview read failed: not verified
    invented = lambda c: ["evidence:op-404-E1"]
    model = ScriptedModel([reply(tool("get_contract_overview", policy_number=POLICY)),
                           answer_citing("Chưa xác minh được.", actions=ticket_with(refs)),
                           answer_citing("Chưa xác minh được.", actions=ticket_with(invented))])
    h = harness(model, overview_script=[CoreError("TIMEOUT"), CoreError("TIMEOUT")])
    event = h.run(run_request("m1", "?"))
    assert model.contexts[2].finalize_issue["issues"][0]["code"] == "SOURCE_REF_UNKNOWN"
    assert event["kind"] == "ERROR" and event["payload"]["failure"]["code"] == "OUTPUT_INVALID"


def test_copilot_result_cannot_carry_actions():
    refs = lambda c: []
    no_refs_summary = lambda c: [{"type": "PROPOSE_HANDOFF", "subject": "Chuyển Staff", "reason": None}]
    model = ScriptedModel([answer_citing("Tóm tắt cho Staff.", actions=no_refs_summary), answer_citing("Tóm tắt cho Staff.")])
    h = harness(model)
    request = run_request("s1", "Tóm tắt giúp", conversation_id=COPILOT_CONV, channel="STAFF_COPILOT",
                          linked_view={"conversation_id": CONV, "through_cursor": None})
    event = h.run(request)
    assert model.contexts[1].finalize_issue["issues"] == [{"code": "ACTION_NOT_ALLOWED", "ref": "PROPOSE_HANDOFF"}]
    assert event["kind"] == "RESULT" and event["payload"]["result"]["actions"] == []
