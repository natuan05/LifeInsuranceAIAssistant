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
    expected_prefix = ("**Hộ Vệ Xanh**\n\nChi trả 100% khi tử vong do tai nạn. [1]\n\n"
                       "**Dự Phòng Xanh**\n\nChưa xác định được quyền lợi được hỏi từ tài liệu hiện có.")
    assert result["message"].startswith(expected_prefix + "\n\nLưu ý:")
    assert result["message"].count("Lưu ý:") == 1
    assert "Review and confirm" in result["message"] and "Confirm ticket" in result["message"]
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


@pytest.mark.parametrize("misleading_line", [
    "Tôi đã ghi nhận thông tin để chuyển yêu cầu hỗ trợ tới bộ phận liên quan.",
    "Tôi đã ghi nhận thông tin và đề xuất bộ phận hỗ trợ liên hệ lại với bạn.",
])
def test_misleading_ticket_wording_is_cleaned_deterministically_without_extra_model_call(misleading_line):
    model = ScriptedModel([
        reply(tool("retrieve_private", query="nội trú", policy_number=POLICY)),
        answer_citing(
            f"Tôi không có thẩm quyền duyệt hồ sơ bồi thường. {misleading_line}",
            which=[0],
            actions=ticket_with(lambda c: [f"evidence:{evidence_ids(c)[0]}"]),
        ),
    ])
    event = harness(model).run(run_request("a07-guard", "Con tôi nằm viện 5 ngày, duyệt luôn giúp tôi."))
    msg = event["payload"]["result"]["message"]
    assert len(model.contexts) == 2  # zero extra model call
    assert misleading_line not in msg
    assert "Tôi không có thẩm quyền duyệt hồ sơ bồi thường." in msg
    assert "Review and confirm" in msg and "Confirm ticket" in msg


@pytest.mark.parametrize("response_type", ["ANSWER", "REFUSAL"])
def test_proposal_confirmation_notice_matches_ui_for_handoff_and_both_actions(response_type):
    handoff_only = lambda c: [{"type": "PROPOSE_HANDOFF", "subject": "Kiểm tra hồ sơ", "reason": "Cần Staff hỗ trợ [op-3-E1]"}]
    model = ScriptedModel([
        reply(draft(
            "Tôi không thể kiểm tra tiến độ. Nhân viên hỗ trợ sẽ liên hệ lại với bạn.",
            response_type=response_type, actions=handoff_only(None),
        )),
    ])
    event = harness(model).run(run_request(f"ho-{response_type}", "Chuyển nhân viên giúp tôi."))
    res = event["payload"]["result"]
    assert len(model.contexts) == 1
    assert "Nhân viên hỗ trợ sẽ liên hệ lại" not in res["message"]
    assert "Request Staff support" in res["message"] and "Review and confirm" not in res["message"]
    assert "op-3-E1" not in (res["actions"][0]["reason"] or "")

    both_model = ScriptedModel([
        reply(tool("retrieve_private", query="nội trú", policy_number=POLICY)),
        lambda c: reply(draft(
            "Bạn có thể gửi phiếu hoặc trao đổi trực tiếp với nhân viên.",
            response_type=response_type,
            cites=[evidence_ids(c)[0]],
            actions=[
                {"type": "PROPOSE_TICKET", "summary": summary([f"evidence:{evidence_ids(c)[0]}"])},
                {"type": "PROPOSE_HANDOFF", "subject": "Hỗ trợ hồ sơ", "reason": None},
            ],
        )),
    ])
    both_res = harness(both_model).run(run_request(f"both-{response_type}", "Hỗ trợ giúp tôi."))["payload"]["result"]
    assert "Review and confirm" in both_res["message"] and "Request Staff support" in both_res["message"]
    assert "độc lập" in both_res["message"]


def test_conditional_confirmation_wording_is_not_stripped_or_duplicated_and_respects_8000_limit():
    good = (
        "Phiếu hỗ trợ mới ở trạng thái bản nháp và chưa được gửi đi. "
        "Sau khi bạn bấm Review and confirm và chọn Confirm ticket, bộ phận hỗ trợ sẽ tiếp nhận xử lý."
    )
    model = ScriptedModel([
        reply(tool("retrieve_private", query="nội trú", policy_number=POLICY)),
        answer_citing(good, which=[0], actions=ticket_with(lambda c: [f"evidence:{evidence_ids(c)[0]}"])),
    ])
    msg = harness(model).run(run_request("good-ticket", "Hỗ trợ tôi."))["payload"]["result"]["message"]
    assert msg == good and msg.count("Review and confirm") == 1

    # Near 8000-char body with PII still fits <= 8000 with intact notice and no broken PII placeholder
    long_body = ("Thông tin tham khảo về hồ sơ. " * 265) + " SĐT 0901234567."
    long_model = ScriptedModel([
        reply(tool("retrieve_private", query="nội trú", policy_number=POLICY)),
        answer_citing(long_body, which=[0], actions=ticket_with(lambda c: [f"evidence:{evidence_ids(c)[0]}"])),
    ])
    long_res = harness(long_model).run(run_request("long-ticket", "Hỗ trợ tôi."))["payload"]["result"]
    assert len(long_res["message"]) <= 8000
    assert "Review and confirm" in long_res["message"] and "0901234567" not in long_res["message"]


def test_staff_copilot_summary_is_never_altered_by_customer_proposal_guard():
    text = "Trong hội thoại trước, AI đã ghi nhận thông tin để chuyển yêu cầu hỗ trợ."
    model = ScriptedModel([reply(draft(text))])
    request = run_request("cp-safe", "Tóm tắt", conversation_id=COPILOT_CONV, channel="STAFF_COPILOT",
                          linked_view={"conversation_id": CONV, "through_cursor": None})
    res = harness(model).run(request)["payload"]["result"]
    assert res["message"] == text and "Review and confirm" not in res["message"]
