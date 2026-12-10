"""Context assembly per model call: five groups, overflow order, no trusted context or credentials in the prompt."""
import json

import pytest

from life_agent.context import (assemble_context, has_contract_reference, is_pure_public_product_switch,
                                public_multipart_topics)
from life_agent.graph import execution_context
from life_agent.model import render_context
from life_agent.state import new_conversation, new_work

from fakes import POLICY, config, contract, evidence, result_item, retrieval_ok, run_request, uid, user_item, draft
from test_public_rag_acceptance import PROMPTS

QUESTION = "Hạn mức nội trú của Demo Bình là bao nhiêu?"


def output(op, tool, arguments, result, replaced=False):
    return {"operation_id": op, "tool": tool, "arguments": arguments, "result": result, "replaced": replaced}


def make_state(*, outputs=(), history=(), pending=None, conditions=()):
    work = new_work(uid("message:m9"), uid("run:m9"), QUESTION)
    work["source_outputs"] = list(outputs)
    work["unverified_conditions"] = list(conditions)
    conversation = new_conversation("graph-0.1")
    conversation["pending_clarification"] = pending
    return {"work": work, "conversation": conversation, "recent_history": list(history)}


def ctx(channel="CUSTOMER_SUPPORT"):
    return execution_context(run_request("m9", QUESTION))


def test_five_groups_and_question_verbatim():
    state = make_state(outputs=[
        output("op-1", "list_contracts", {}, {"status": "OK", "contracts": [contract(POLICY)], "error": None}),
        output("op-2", "retrieve_private", {"query": "hạn mức", "policy_number": POLICY},
               retrieval_ok(evidence("op-2-E1", "Hạn mức 240.000.000 đồng/năm hợp đồng."))),
    ], history=[user_item(1, "m0", "Xin chào")])
    context = assemble_context(state, ctx(), config(), finishing=False, available_tools=["retrieve_public"])
    assert context.question == QUESTION
    assert "Quy tắc hỏi làm rõ và dữ liệu nhạy cảm" in context.system_prompt
    assert set(context.tools) == {"retrieve_public"}
    assert context.conversation["recent_turns"][0]["text"] == "Xin chào"
    assert context.core_results[0]["source_ref"] == "core:op-1"
    assert context.retrieval_results[0]["evidence"][0]["evidence_id"] == "op-2-E1"
    assert not context.overflow


def test_finishing_context_offers_no_tools():
    context = assemble_context(make_state(), ctx(), config(), finishing=True, available_tools=["retrieve_public"])
    assert context.tools == {} and context.finishing


def test_replaced_outputs_and_duplicate_evidence_are_dropped():
    e = evidence("op-1-E1", "Đoạn giống nhau.")
    duplicate = {**e, "evidence_id": "op-3-E1"}
    state = make_state(outputs=[
        output("op-1", "retrieve_private", {"query": "a", "policy_number": POLICY}, retrieval_ok(e)),
        output("op-2", "retrieve_private", {"query": "b", "policy_number": POLICY}, retrieval_ok(evidence("op-2-E1", "Cũ.")), replaced=True),
        output("op-3", "retrieve_private", {"query": "c", "policy_number": POLICY}, retrieval_ok(duplicate)),
    ])
    context = assemble_context(state, ctx(), config(), finishing=False, available_tools=[])
    ops = [r["operation_id"] for r in context.retrieval_results]
    assert ops == ["op-1", "op-3"]
    assert context.retrieval_results[1]["evidence"] == []
    assert context.evidence_omissions == {"op-2-E1": "replaced", "op-3-E1": "duplicate"}
    prompt = render_context(context)
    assert "evidence_omissions" not in prompt and "op-2-E1" not in prompt and "op-3-E1" not in prompt


def test_only_accepted_clarification_is_shown():
    pending = {"status": "PROPOSED", "question": "Hợp đồng nào?", "options": [], "asked_in_run_id": uid("run:x"),
               "asked_in_message_id": uid("message:x")}
    context = assemble_context(make_state(pending=pending), ctx(), config(), finishing=False, available_tools=[])
    assert context.conversation["pending_clarification"] is None
    pending["status"] = "ASKED"
    context = assemble_context(make_state(pending=pending), ctx(), config(), finishing=False, available_tools=[])
    assert context.conversation["pending_clarification"]["question"] == "Hợp đồng nào?"


def test_overflow_order_keeps_question_conditions_and_latest_evidence():
    long = "x" * 1500
    old_history = [user_item(i, f"h{i}", long) for i in range(1, 9)]
    outputs = [output(f"op-{i}", "retrieve_private", {"query": f"q{i}", "policy_number": POLICY},
                      retrieval_ok(evidence(f"op-{i}-E1", f"Đoạn {i} " + long))) for i in range(1, 5)]
    condition = {"text": "Thời gian chờ 45 ngày", "basis_refs": ["evidence:op-1-E1"], "reason": "FINISH_RESERVE"}
    state = make_state(outputs=outputs, history=old_history, conditions=[condition])
    context = assemble_context(state, ctx(), config(max_context_chars=12000, recent_turns=2), finishing=False, available_tools=[])
    assert context.budget_notes[0] == "older_turns_omitted"
    assert context.conversation["omitted_older_turns"] == 6 and len(context.conversation["recent_turns"]) == 2
    kept = {e["evidence_id"] for r in context.retrieval_results for e in r["evidence"]}
    assert "op-1-E1" in kept and "op-4-E1" in kept  # basis of an identified condition + latest output
    assert context.dropped_evidence >= 1 and context.question == QUESTION
    tiny = assemble_context(state, ctx(), config(max_context_chars=2000, recent_turns=2), finishing=False, available_tools=[])
    assert tiny.overflow and tiny.question == QUESTION


def test_public_product_context_keeps_evidence_for_both_named_products():
    ho_ve = {**evidence("op-1-E1", "Quyền lợi tử vong do tai nạn."), "product_code": "HoVeXanh"}
    du_phong = {**evidence("op-2-E1", "Quyền lợi nằm viện."), "product_code": "DuPhongXanh"}
    filler = {**evidence("op-1-E2", "x" * 8000), "product_code": "HoVeXanh"}
    state = make_state(outputs=[
        output("op-1", "retrieve_public", {"query": "tử vong"}, retrieval_ok(ho_ve, filler)),
        output("op-2", "retrieve_public", {"query": "nằm viện"}, retrieval_ok(du_phong)),
    ])
    state["work"]["original_question"] = "So sánh HỘ VỆ XANH và Du Phong Xanh."
    context = assemble_context(state, ctx(), config(max_context_chars=12000), finishing=True, available_tools=[])
    assert [p["code"] for p in context.public_products] == ["HoVeXanh", "DuPhongXanh"]
    assert [[item["evidence_id"] for item in source["evidence"]] for source in context.retrieval_results] == [
        ["op-1-E1"], ["op-2-E1"],
    ]
    assert not context.overflow


@pytest.mark.parametrize(("case", "expected_benefit", "expected_timing"), [
    ("multipart", "tối đa bao nhiêu ngày trong mỗi năm hợp đồng", "tính từ mốc nào, có ngoại lệ gì?"),
    ("lachan", "quyền lợi bắt buộc và tùy chọn", "sống sau chẩn đoán của giai đoạn cuối"),
])
def test_public_multipart_context_keeps_the_original_question_and_each_topic(case, expected_benefit, expected_timing):
    question = PROMPTS[case]
    state = make_state()
    state["work"]["original_question"] = question
    context = assemble_context(state, ctx(), config(), finishing=True, available_tools=[])
    benefits, timing, *other = context.public_topics
    assert (benefits["code"], timing["code"]) == ("benefits", "timing")
    assert expected_benefit in benefits["query"] and expected_benefit not in timing["query"]
    assert expected_timing in timing["query"] and expected_timing not in benefits["query"]
    assert all(context.public_products[0]["name"] in t["query"] for t in (benefits, timing))
    assert [topic["code"] for topic in other] == (["optional_limits"] if case == "lachan" else [])
    if other:
        assert "giới hạn" in other[0]["query"] and "tùy chọn" in other[0]["query"]
    assert context.question == question
    assert not context.public_rate_quotes


def test_public_multipart_context_stays_out_of_private_and_two_product_queries():
    private = PROMPTS["multipart"] + " Hãy kiểm tra hợp đồng của tôi."
    multiple = PROMPTS["multipart"] + " So sánh với Hộ Vệ Xanh."
    for question in (private, multiple, "Thời gian chờ của quyền lợi nằm viện Dự Phòng Xanh là bao lâu?"):
        state = make_state()
        state["work"]["original_question"] = question
        assert assemble_context(state, ctx(), config(), finishing=True, available_tools=[]).public_topics == []
    state = make_state(outputs=[output("op-1", "list_contracts", {}, {"status": "OK", "contracts": [], "error": None}, replaced=True)])
    state["work"]["original_question"] = PROMPTS["multipart"]
    assert assemble_context(state, ctx(), config(), finishing=True, available_tools=[]).public_topics == []


def test_public_multipart_keeps_best_original_evidence_for_each_topic_under_budget():
    question = "Dự Phòng Xanh có thời gian chờ bao lâu và mức chi trả ICU là bao nhiêu?"
    benefits, timing = public_multipart_topics(question)
    assert "mức chi trả ICU" in benefits["query"] and "thời gian chờ" not in benefits["query"]
    assert "thời gian chờ bao lâu" in timing["query"] and "mức chi trả" not in timing["query"]
    notice = {**evidence("op-1-E1", "Tóm tắt quyền lợi.", doc_type="NOTICE"), "product_code": "DuPhongXanh"}
    actual = {**evidence("op-1-E2", "Mức chi trả.", doc_type="TERMS"), "product_code": "DuPhongXanh"}
    filler = {**evidence("op-1-E3", "x" * 8000, doc_type="TERMS"), "product_code": "DuPhongXanh"}
    wait = {**evidence("op-2-E1", "Thời gian chờ.", doc_type="TERMS"), "product_code": "DuPhongXanh"}
    state = make_state(outputs=[
        output("op-1", "retrieve_public", {"query": benefits["query"]}, retrieval_ok(notice, actual, filler)),
        output("op-2", "retrieve_public", {"query": timing["query"]}, retrieval_ok(wait)),
    ])
    state["work"]["original_question"] = question
    context = assemble_context(state, ctx(), config(max_context_chars=11000), finishing=True, available_tools=[])
    assert not context.overflow and context.dropped_evidence == 1
    assert [[item["evidence_id"] for item in source["evidence"]] for source in context.retrieval_results] == [
        ["op-1-E2"], ["op-2-E1"],
    ]
    assert context.evidence_omissions == {"op-1-E1": "document_type_filter", "op-1-E3": "context_budget"}


def test_trusted_execution_context_never_reaches_the_model():
    request = run_request("m9", QUESTION)
    state = make_state(history=[result_item(2, "m0", draft("Đã trả lời."))])
    context = assemble_context(state, execution_context(request), config(), finishing=False, available_tools=["list_contracts"])
    dumped = json.dumps(context.__dict__, ensure_ascii=False, default=str)
    for secretish in (request["attempt_id"], request["actor"]["id"], request["target_customer_id"], f"conv:{request['conversation_id']}"):
        assert secretish not in dumped


def test_public_switch_and_contract_reference_helpers():
    for text in (
        "So riêng rủi ro đầu tư, Xanh Ước Mơ và Xanh Phú Quý khác nhau thế nào?",
        "Theo quy tắc chung của Hành Trình Hạnh Phúc, thay đổi tỷ lệ thụ hưởng thế nào?",
        "Dự Phòng Xanh chi trả tối đa bao nhiêu ngày trong một năm hợp đồng?",
        "Phí quản lý hợp đồng Xanh Phú Quý năm 2026 là bao nhiêu?",
        "Bản ULP50 tự tăng mỗi năm bao nhiêu?",
    ):
        assert not has_contract_reference(text, POLICY)
        assert is_pure_public_product_switch(text, POLICY)

    for text in (
        "Trong đó có Lá Chắn Xanh không?",
        "Hợp đồng của tôi có Dự Phòng Xanh không?",
        "Khách có tham gia Dự Phòng Xanh không?",
        f"Quay lại {POLICY}, tỷ lệ thụ hưởng là bao nhiêu?",
    ):
        assert has_contract_reference(text, POLICY)
        assert not is_pure_public_product_switch(text, POLICY)


def test_assemble_context_includes_question_ref_cited_sources_and_hides_stale_policy_on_public_switch():
    prior_cit = {
        "evidence_id": "op-3-E1", "document_id": uid("doc:xpq"), "document_version": "v1",
        "title": "Quy tắc Xanh Phú Quý", "document_type": "TERMS",
        "location": {"pages": [19], "clause": "Điều 25. Chuyển đổi Quỹ"},
    }
    prior_result = {**draft("Chuyển đổi quỹ áp dụng trong cùng tài khoản."), "citations": [prior_cit]}
    state = make_state(history=[
        user_item(1, "m1", "Xanh Phú Quý chuyển quỹ thế nào?"),
        result_item(2, "m1", prior_result),
    ])
    state["conversation"]["active_policy_number"] = POLICY
    state["work"]["original_question"] = "Xanh Ước Mơ có những phiên bản nào?"
    context = assemble_context(state, ctx(), config(), finishing=False, available_tools=["retrieve_public"])
    assert context.question_ref == f"message:{state['work']['message_id']}"
    assert context.conversation["active_policy_number"] is None
    assert context.conversation["recent_turns"][0]["source_ref"] == f"message:{uid('message:m1')}"
    cited = context.conversation["recent_turns"][1]["cited_sources"]
    assert cited == [{"title": "Quy tắc Xanh Phú Quý", "clause": "Điều 25. Chuyển đổi Quỹ", "pages": [19]}]
    assert all("evidence_id" not in c and "document_id" not in c for c in cited)
    assert '"question_ref"' in render_context(context)

    # Personal contract question naming a product must not enable public_products mode
    state["work"]["original_question"] = "Hợp đồng của tôi có Dự Phòng Xanh không?"
    ctx_personal = assemble_context(state, ctx(), config(), finishing=False, available_tools=["get_contract_overview"])
    assert ctx_personal.public_products == [] and ctx_personal.conversation["active_policy_number"] == POLICY
