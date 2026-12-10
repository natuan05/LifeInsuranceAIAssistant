"""Synthetic PII redaction tests for online Agent flows (Touchpoints 1 & 2).

All test inputs are 100% synthetic. Covers:
- Unit checks on pii.py: 8 target PII/secret groups + Private Markdown tables (recall) and insurance business
  figures/names/dates/codes/medical concepts (precision / no false positives).
- Touchpoint 1: wire JSON sent to Gemini :generateContent (decide, summarize) and :batchEmbedContents (embed_query),
  plus FTS keyword stripping without placeholder noise, for Customer Chat, Staff Copilot, and fallback queries.
- Touchpoint 2: Finalize redaction across message, PROPOSE_TICKET (6 groups), PROPOSE_HANDOFF, notes, and maxLength
  safety while keeping contracts valid.
"""
from __future__ import annotations

import io
import json
import unicodedata

import pytest

from life_agent import contracts
from life_agent.context import ModelContext, assemble_context, public_multipart_topics
from life_agent.model import EmbeddingConfig, GeminiEmbedding, GeminiHttp, GeminiModel, GenerationConfig
from life_agent.pii import (
    PLACEHOLDER_ACCOUNT,
    PLACEHOLDER_ADDRESS,
    PLACEHOLDER_DOB,
    PLACEHOLDER_EMAIL,
    PLACEHOLDER_ID,
    PLACEHOLDER_PHONE,
    PLACEHOLDER_SECRET,
    clip_safe,
    redact_text,
    strip_pii_for_keyword,
)
from life_agent.retrieval import SearchEngine

from fakes import (
    COPILOT_CONV,
    POLICY,
    PUBLIC_DOC,
    FakeCore,
    FakeRetrieval,
    Harness,
    ScriptedModel,
    answer_citing,
    config,
    draft,
    evidence,
    evidence_ids,
    overview,
    reply,
    retrieval_ok,
    run_request,
    tool,
    user_item,
)
from rag_fakes import embedding_config
from test_retrieval import index_rows, scope_of, search_config

KEY = "synthetic-test-key"

# Valid Luhn synthetic card numbers (never real accounts).
SYN_VISA = "4532-0151-1283-0366"
SYN_NAPAS = "9704 1234 5678 9012"  # Check Luhn dynamically below or compute exact check digit.


def _make_luhn(prefix: str) -> str:
    """Append a valid Luhn check digit to a synthetic card prefix."""
    digits = [int(ch) for ch in prefix if ch.isdigit()]
    total = 0
    for idx, num in enumerate(reversed(digits)):
        if idx % 2 == 0:
            doubled = num * 2
            total += doubled - 9 if doubled > 9 else doubled
        else:
            total += num
    check = (10 - (total % 10)) % 10
    return f"{prefix}{check}"


SYN_NAPAS_CARD = _make_luhn("970400001234567")  # 16-digit Napas BIN with valid Luhn
SYN_NAPAS_SPACED = f"{SYN_NAPAS_CARD[:4]} {SYN_NAPAS_CARD[4:8]} {SYN_NAPAS_CARD[8:12]} {SYN_NAPAS_CARD[12:]}"


class _Opener:
    def __init__(self, *responses):
        self.responses = list(responses)
        self.requests = []

    def __call__(self, request, timeout):
        self.requests.append((request, timeout))
        step = self.responses.pop(0)
        return io.BytesIO(step if isinstance(step, bytes) else json.dumps(step).encode("utf-8"))


def _sent_json(opener, idx=0):
    return json.loads(opener.requests[idx][0].data.decode("utf-8"))


def _gen_config():
    return GenerationConfig(config_id="g-pii", provider="gemini", model_id="gemini-3.8-flash", thinking_level="low",
                            max_output_tokens=512, temperature=None, timeout_s=10)


def _emb_config():
    return EmbeddingConfig(config_id="e-pii", provider="gemini", model_id="gemini-embedding-2", model_version="2",
                           dimensions=3, input_format="gemini-embedding-2-prefix", normalize=True, timeout_s=5, batch_size=2)


def _gemini_answer_envelope(message="Đã tiếp nhận.", *, ticket=None, handoff=None, citations=None, topic="Hợp đồng"):
    return {
        "candidates": [{"content": {"parts": [{"text": json.dumps({
            "kind": "ANSWER",
            "tool": None,
            "answer": {
                "response_type": "ANSWER",
                "message": message,
                "citations": citations or [],
                "handoff": handoff,
                "ticket": ticket,
            },
            "assessment": {"sufficiency": "SUFFICIENT", "notes": "Đủ căn cứ."},
            "unverified_conditions": [],
            "topic": topic,
        }, ensure_ascii=False)}]}, "finishReason": "STOP"}],
        "usageMetadata": {"promptTokenCount": 80, "candidatesTokenCount": 25, "thoughtsTokenCount": 5},
    }


# ---------------------------------------------------------------------------------------------------- 1. Unit: recall

def test_redacts_all_hard_identifiers_and_secrets_with_vietnamese_placeholders():
    sample = (
        "Email của tôi là anh.customer@dev.example.invalid, SĐT 0901 234 567 hoặc +84 912-345-678, "
        "máy bàn 028 3822 1234, số dự phòng 0900000012 và 0901.234.567. "
        "CCCD 079087001234, CMND cũ: 024567891, hộ chiếu B1234567, mã giấy tờ của bên mua: DEMO-CUS-000001. "
        f"Thẻ Visa {SYN_VISA}, thẻ Napas {SYN_NAPAS_SPACED}, STK Vietcombank 0011004567890. "
        "Mật khẩu đăng nhập: DemoPass!99, mã OTP của tôi là 482910, PIN 6543, CVV 829. "
        "Ngày sinh của bên mua: 01/07/1987, sinh ngày 2011-07-01. "
        "Địa chỉ của tôi là số 123 đường Lê Lợi, phường Bến Nghé, quận 1, TP.HCM."
    )
    redacted = redact_text(sample)

    for leaked in (
        "anh.customer@dev.example.invalid",
        "0901 234 567", "+84 912-345-678", "028 3822 1234", "0900000012", "0901.234.567",
        "079087001234", "024567891", "B1234567", "DEMO-CUS-000001",
        SYN_VISA, SYN_NAPAS_SPACED, "0011004567890",
        "DemoPass!99", "482910", "6543", "829",
        "01/07/1987", "2011-07-01",
        "123 đường Lê Lợi",
    ):
        assert leaked not in redacted, f"Leaked PII: {leaked} in {redacted}"

    for placeholder in (
        PLACEHOLDER_EMAIL, PLACEHOLDER_PHONE, PLACEHOLDER_ID, PLACEHOLDER_ACCOUNT,
        PLACEHOLDER_SECRET, PLACEHOLDER_DOB, PLACEHOLDER_ADDRESS,
    ):
        assert placeholder in redacted

    # Idempotent and preserves trailing punctuation.
    assert redacted.endswith(".")
    assert redact_text(redacted) == redacted


def test_redacts_unlabeled_structured_address_and_nfd_unicode_without_swallowing_question():
    raw = unicodedata.normalize(
        "NFD",
        "Tôi ở 45/12 Nguyễn Trãi, phường Bến Thành, quận 1, TP.HCM, tôi muốn hỏi thời gian chờ ung thư.",
    )
    redacted = redact_text(raw)
    assert "45/12" not in redacted and "Nguyễn Trãi" not in redacted
    assert PLACEHOLDER_ADDRESS in redacted
    assert "tôi muốn hỏi thời gian chờ ung thư." in redacted


def test_redacts_labeled_address_without_swallowing_adjacent_pii_fields():
    text = "Địa chỉ: Khu mô phỏng A, Thành phố Hồ Chí Minh, email: demo.an@example.invalid, SĐT: 0909 111 222."
    redacted = redact_text(text)
    assert "Khu mô phỏng A" not in redacted
    assert "demo.an@example.invalid" not in redacted
    assert "0909 111 222" not in redacted
    assert redacted == f"Địa chỉ: {PLACEHOLDER_ADDRESS}, email: {PLACEHOLDER_EMAIL}, SĐT: {PLACEHOLDER_PHONE}."


def test_redacts_private_markdown_tables_both_vertical_and_horizontal():
    vertical_table = "\n".join([
        "**DEMO-HTHP-0001** · hồ sơ **HS-DEMO-HTHP-0001** · Lê Minh Anh",
        "| Thông tin | Nội dung |",
        "| --- | --- |",
        "| Mã khách hàng | CUS-000001 |",
        "| Bên mua bảo hiểm | Lê Minh Anh |",
        "| Ngày sinh của bên mua | 01/07/1987 |",
        "| Mã giấy tờ của bên mua | DEMO-CUS-000001 |",
        "| Địa chỉ | Khu mô phỏng A, Thành phố Hồ Chí Minh |",
        "| Email | anh.customer@dev.example.invalid |",
        "| Điện thoại | — |",
        "| Người được bảo hiểm chính | Lê Quang Bình |",
        "| Ngày hiệu lực | 01/07/2026 |",
        "| Số tiền bảo hiểm cơ bản | 800.000.000 đồng |",
        "| Ngày đáo hạn | 01/07/2111 |",
    ])
    redacted_v = redact_text(vertical_table, table_aware=True)
    assert "01/07/1987" not in redacted_v and f"| Ngày sinh của bên mua | {PLACEHOLDER_DOB} |" in redacted_v
    assert "DEMO-CUS-000001" not in redacted_v and f"| Mã giấy tờ của bên mua | {PLACEHOLDER_ID} |" in redacted_v
    assert "Khu mô phỏng A" not in redacted_v and f"| Địa chỉ | {PLACEHOLDER_ADDRESS} |" in redacted_v
    assert "anh.customer@dev.example.invalid" not in redacted_v and f"| Email | {PLACEHOLDER_EMAIL} |" in redacted_v
    # Empty dash stays untouched.
    assert "| Điện thoại | — |" in redacted_v
    # Person names, policy/customer codes, amounts and contract dates stay untouched.
    for kept in ("DEMO-HTHP-0001", "HS-DEMO-HTHP-0001", "CUS-000001", "Lê Minh Anh", "Lê Quang Bình",
                 "01/07/2026", "800.000.000 đồng", "01/07/2111"):
        assert kept in redacted_v

    horizontal_table = "\n".join([
        "| Vai trò | Mã người | Tên giả lập | Ngày sinh | Tuổi |",
        "| --- | --- | --- | --- | --- |",
        "| Bên mua; người thụ hưởng | SYN-PER-001 | Khách hàng Demo An | 1987-07-01 | 37 / 39 |",
        "| Người được bảo hiểm chính | SYN-PER-002 | Người được bảo hiểm Demo Bình | 2011-07-01 | 13 / 15 |",
    ])
    redacted_h = redact_text(horizontal_table, table_aware=True)
    assert "1987-07-01" not in redacted_h and "2011-07-01" not in redacted_h
    assert f"| Bên mua; người thụ hưởng | SYN-PER-001 | Khách hàng Demo An | {PLACEHOLDER_DOB} | 37 / 39 |" in redacted_h
    assert f"| Người được bảo hiểm chính | SYN-PER-002 | Người được bảo hiểm Demo Bình | {PLACEHOLDER_DOB} | 13 / 15 |" in redacted_h


# ---------------------------------------------------------------------------------------------------- 2. Unit: precision

def test_preserves_insurance_amounts_dates_codes_names_medical_terms_and_otp_prose():
    business_text = (
        "Hợp đồng DEMO-HTHP-0001 (SYN-POL-2024-0001, BH-2024-01001) của khách hàng CUS-000001 "
        "do nhân viên STF-000001 phụ trách. Sản phẩm Hành Trình Hạnh Phúc – Gia Tăng Bảo Vệ "
        "(PUB-HTHP-GTBV-V2, UL049, ULP50). Bên mua Lê Minh Anh, người được bảo hiểm Lê Quang Bình, "
        "người thụ hưởng Lê Minh Anh (Mẹ, 100%). Số tiền bảo hiểm 800.000.000 đồng, phí quy năm "
        "14.400.000 đồng, phí định kỳ 7.200.000 đồng (800000000 VND), Giá trị tài khoản cơ bản 9.600.000 đồng. "
        "Ngày ký 20/06/2026, ngày hiệu lực 01/07/2026, ngày đáo hạn 01/07/2111, kỳ đóng phí 01/01/2027. "
        "Chi trả 100% khoa thường và 200% ICU, thời gian chờ 30 ngày với sốt xuất huyết và 90 ngày với ung thư "
        "giai đoạn sớm hoặc tiểu đường type 2 tại Việt Nam và Toàn cầu. "
        "Lưu ý: Nếu khách hàng nhập sai mã OTP liên tiếp trong 5 lần thì đường dẫn tạm khóa 24 giờ. "
        "Số tham chiếu không hợp lệ Luhn 0000000000000000 và số tiền trần 900000000."
    )
    assert redact_text(business_text) == business_text


def test_clip_safe_never_slices_inside_placeholder():
    text = f"Khách cần hỗ trợ với số {PLACEHOLDER_PHONE} và {PLACEHOLDER_EMAIL}"
    # Cut right inside "[đã ẩn email]".
    idx = text.index(PLACEHOLDER_EMAIL) + 5
    clipped = clip_safe(text, idx + 1)
    assert len(clipped) <= idx + 1
    assert "[đã ẩn" not in clipped[clipped.rfind("]") + 1:]


# ---------------------------------------------------------------------------------------------------- 3. Touchpoint 1

def test_touchpoint1_decide_redacts_customer_chat_history_private_evidence_and_keeps_public_exact():
    opener = _Opener(_gemini_answer_envelope("Người thụ hưởng là Lê Minh Anh (100%)."))
    model = GeminiModel(_gen_config(), http=GeminiHttp(KEY, opener=opener))

    public_passage = "Điều 1: Chi trả 100% Số Tiền Bảo Hiểm khoa thường và 200% tại ICU (thời gian chờ 30 ngày)."
    private_passage = (
        "| Thông tin | Nội dung |\n"
        "| --- | --- |\n"
        "| Người thụ hưởng | Lê Minh Anh |\n"
        "| Email | anh.customer@dev.example.invalid |\n"
        "| Địa chỉ | Khu mô phỏng A, Thành phố Hồ Chí Minh |\n"
        "| Ngày sinh của người thụ hưởng | 01/07/1987 |\n"
        "| Số tiền bảo hiểm | 800.000.000 đồng |"
    )
    ctx = ModelContext(
        system_prompt="SYS",
        prompt_version="v1",
        channel_type="CUSTOMER_SUPPORT",
        tools={},
        question="Tôi bị ung thư giai đoạn sớm, CCCD 079087001234, SĐT 0901 234 567, hỏi hợp đồng DEMO-HTHP-0001.",
        conversation={
            "topic": "Tra cứu cho SĐT 0909 888 777",
            "active_policy_number": "DEMO-HTHP-0001",
            "pending_clarification": {"status": "ASKED", "question": "Xác nhận email anh.customer@dev.example.invalid?"},
            "history_summary": "Khách từng nêu STK Vietcombank 0011004567890.",
            "older_turns": [{"position": "1", "role": "CUSTOMER", "text": "Mật khẩu: Secret99!"}],
            "recent_turns": [{"position": "2", "role": "CUSTOMER", "text": "Ngày sinh: 01/07/1987, hợp đồng DEMO-HTHP-0001."}],
        },
        linked_source=None,
        core_results=[{"source_ref": "core:op-1", "tool": "get_contract_overview",
                       "arguments": {"policy_number": "DEMO-HTHP-0001"},
                       "result": {"status": "OK", "overview": overview("DEMO-HTHP-0001")}}],
        retrieval_results=[
            {"operation_id": "op-2", "tool": "retrieve_private",
             "arguments": {"query": "người thụ hưởng CCCD 079087001234", "policy_number": "DEMO-HTHP-0001"},
             "status": "OK", "degraded": False, "error": None, "missing": [], "conflicts": [],
             "evidence": [evidence("op-2-E1", private_passage, pages=[44])]},
            {"operation_id": "op-3", "tool": "retrieve_public",
             "arguments": {"query": "thời gian chờ SĐT 0901234567"},
             "status": "OK", "degraded": False, "error": None, "missing": [], "conflicts": [],
             "evidence": [{**evidence("op-3-E1", public_passage, doc=PUBLIC_DOC, doc_type="TERMS", pages=[4]),
                           "product_code": "DuPhongXanh"}]},
        ],
        unverified_conditions=[{"text": "Chưa kiểm tra hồ sơ gửi qua email anh@example.invalid",
                                "basis_refs": ["evidence:op-2-E1"], "reason": "NEEDS_STAFF"}],
        finishing=True,
        finalize_issue=None,
        overflow=False,
        dropped_evidence=0,
        size_chars=100,
        public_topics=[{"code": "benefits", "name": "Quyền lợi", "query": "Dự Phòng Xanh SĐT 0901234567 quyền lợi"}],
    )

    model.decide(ctx)
    wire_text = _sent_json(opener)["contents"][0]["parts"][0]["text"]
    wire = json.loads(wire_text)

    for leaked in ("079087001234", "0901 234 567", "0909 888 777", "anh.customer@dev.example.invalid",
                   "0011004567890", "Secret99!", "01/07/1987", "Khu mô phỏng A", "0901234567", "anh@example.invalid"):
        assert leaked not in wire_text

    # Preserved business data, names, medical terms, and exact Public passage.
    assert "ung thư giai đoạn sớm" in wire["question"]
    assert "DEMO-HTHP-0001" in wire["question"]
    assert wire["conversation"]["active_policy_number"] == "DEMO-HTHP-0001"
    assert "Lê Minh Anh" in wire["retrieval_results"][0]["evidence"][0]["content"]
    assert "800.000.000 đồng" in wire["retrieval_results"][0]["evidence"][0]["content"]
    assert wire["retrieval_results"][1]["evidence"][0]["content"] == public_passage
    assert PLACEHOLDER_PHONE in wire["public_topics"][0]["query"]


def test_touchpoint1_copilot_linked_source_and_summarize_are_redacted():
    opener = _Opener(
        _gemini_answer_envelope("Tóm tắt diễn biến gần."),
        {"candidates": [{"content": {"parts": [{"text": "Khách gửi SĐT 0908 111 222 nhờ kiểm tra hợp đồng DEMO-HTHP-0001."}]},
                         "finishReason": "STOP"}],
         "usageMetadata": {"promptTokenCount": 50, "candidatesTokenCount": 15, "thoughtsTokenCount": 0}},
    )
    model = GeminiModel(_gen_config(), http=GeminiHttp(KEY, opener=opener))

    copilot_ctx = ModelContext(
        system_prompt="SYS", prompt_version="v1", channel_type="STAFF_COPILOT", tools={},
        question="Tóm tắt cuộc chat của khách.", conversation={},
        linked_source={
            "status": "SYNCED",
            "older_items": [{"position": "1", "role": "CUSTOMER", "text": "Email tôi là le.anh@dev.example.invalid"}],
            "recent_items": [{"position": "2", "role": "CUSTOMER", "text": "Gọi tôi số 0912 345 678, OTP 482910."}],
            "older_sections": [{"from_position": "1", "through_position": "1",
                                "text": "Khách cung cấp CCCD 079087001234."}],
        },
        core_results=[], retrieval_results=[], unverified_conditions=[],
        finishing=True, finalize_issue=None, overflow=False, dropped_evidence=0, size_chars=50,
    )
    model.decide(copilot_ctx)
    copilot_wire = _sent_json(opener, 0)["contents"][0]["parts"][0]["text"]
    for leaked in ("le.anh@dev.example.invalid", "0912 345 678", "482910", "079087001234"):
        assert leaked not in copilot_wire

    summary_reply = model.summarize([
        {"previous_summary": "Email cũ: old@example.invalid"},
        {"position": "1", "role": "CUSTOMER", "text": "Tôi là Lê Minh Anh, SĐT 0908 111 222, hợp đồng DEMO-HTHP-0001."},
    ], max_chars=200)
    sum_wire = _sent_json(opener, 1)["contents"][0]["parts"][0]["text"]
    assert "old@example.invalid" not in sum_wire
    assert "0908 111 222" not in sum_wire
    assert "Lê Minh Anh" in sum_wire and "DEMO-HTHP-0001" in sum_wire
    # Summary output itself is also sanitized.
    assert summary_reply.complete
    assert "0908 111 222" not in summary_reply.output
    assert PLACEHOLDER_PHONE in summary_reply.output


def test_touchpoint1_embed_query_redacts_and_fts_keyword_strips_without_placeholder_noise():
    opener = _Opener({"embeddings": [{"values": [1.0, 0.0, 0.0]}]})
    emb_cfg = _emb_config()
    embedder = GeminiEmbedding(http=GeminiHttp(KEY, opener=opener))

    version, rows = index_rows(emb_cfg)
    recorded_keyword_queries: list[str] = []

    class _SpyIndex:
        def __init__(self, inner):
            self._inner = inner

        def __getattr__(self, name):
            return getattr(self._inner, name)

        def keyword(self, query, pairs, access, cfg):
            recorded_keyword_queries.append(query)
            return self._inner.keyword(query, pairs, access, cfg)

    from test_retrieval import MemoryIndex

    mem = MemoryIndex(rows, emb_cfg)
    spy = _SpyIndex(mem)
    eng = SearchEngine(spy, embedder, emb_cfg)

    raw_query = "Thời gian chờ nằm viện, SĐT 0901 234 567, email anh@example.invalid, CCCD 079087001234"
    res = eng.search(raw_query, scope_of(version), search_config())
    assert res["status"] in ("OK", "NO_MATCH")

    embed_wire = _sent_json(opener)["requests"][0]["content"]["parts"][0]["text"]
    assert "0901 234 567" not in embed_wire
    assert "anh@example.invalid" not in embed_wire
    assert "079087001234" not in embed_wire
    assert PLACEHOLDER_PHONE in embed_wire and PLACEHOLDER_EMAIL in embed_wire and PLACEHOLDER_ID in embed_wire
    assert "Thời gian chờ nằm viện" in embed_wire

    # Keyword query stripped PII cleanly without inserting Vietnamese placeholder words into PostgreSQL FTS.
    assert len(recorded_keyword_queries) == 1
    kw_query = recorded_keyword_queries[0]
    for noise in ("0901", "anh@example.invalid", "079087001234", "[đã ẩn", "đã ẩn", "giấy tờ"):
        assert noise not in kw_query
    assert "Thời gian chờ nằm viện" in kw_query

    # Strip helper directly on PII-only query produces empty string (never crashes FTS).
    assert strip_pii_for_keyword("0901234567 anh@example.invalid") == ""


def test_touchpoint1_fallback_multipart_query_still_sanitized_before_embedding():
    question = (
        "Với Dự Phòng Xanh (SĐT 0901 234 567, CCCD 079087001234), "
        "trợ cấp mỗi ngày ICU là bao nhiêu và thời gian chờ là bao lâu?"
    )
    topics = public_multipart_topics(question)
    assert topics  # Confirm fallback query slices original question.
    opener = _Opener({"embeddings": [{"values": [1.0, 0.0, 0.0]}]})
    GeminiEmbedding(http=GeminiHttp(KEY, opener=opener)).embed_query(topics[0]["query"], _emb_config())
    embed_wire = _sent_json(opener)["requests"][0]["content"]["parts"][0]["text"]
    assert "0901 234 567" not in embed_wire and "079087001234" not in embed_wire
    assert "Dự Phòng Xanh" in embed_wire


# ---------------------------------------------------------------------------------------------------- 4. Touchpoint 2

def test_touchpoint2_finalize_redacts_message_ticket_handoff_and_notes_while_staying_contract_valid():
    ev = evidence("E1", "Người thụ hưởng là Lê Minh Anh (100%). Hạn mức nội trú 240.000.000 đồng.")
    refs = lambda c: [c.core_results[0]["source_ref"], f"evidence:{evidence_ids(c)[0]}"]

    def leaky_actions(context):
        return [
            {
                "type": "PROPOSE_TICKET",
                "summary": {
                    "request": "Kiểm tra hồ sơ ung thư giai đoạn sớm cho hợp đồng SYN-POL-2024-0001, gọi 0901 234 567.",
                    "context": "Khách Lê Minh Anh, email anh.customer@dev.example.invalid, địa chỉ: 123 Lê Lợi, phường Bến Nghé, quận 1, TP.HCM.",
                    "customer_statements": [
                        "Khách tự khai CCCD 079087001234, ngày sinh: 01/07/1987, nằm viện 3 ngày.",
                        f"Khách gửi STK Vietcombank 0011004567890 và thẻ {SYN_VISA}.",
                    ],
                    "verified_findings": [{
                        "text": "Hạn mức nội trú 240.000.000 đồng; mã giấy tờ: DEMO-CUS-000001.",
                        "source_refs": refs(context),
                    }],
                    "attempted_steps": ["Kiểm tra hợp đồng SYN-POL-2024-0001, mật khẩu: Pass1234!"],
                    "pending_issues": ["Chờ xác minh hồ sơ y tế; OTP 482910 không cần dùng."],
                },
            },
            {
                "type": "PROPOSE_HANDOFF",
                "subject": "Chuyển Staff gọi 0901 234 567 cho Lê Minh Anh",
                "reason": "Khách yêu cầu liên hệ email anh.customer@dev.example.invalid về bệnh ung thư giai đoạn sớm.",
            },
        ]

    def leaky_notes(ids):
        return {
            "assessment": {"sufficiency": "PARTIAL", "notes": "Thiếu hồ sơ, khách gửi SĐT 0901 234 567."},
            "unverified_conditions": [{"text": "Cần đối chiếu hồ sơ gửi về email anh.customer@dev.example.invalid.",
                                       "basis_refs": [f"evidence:{ids[0]}"], "reason": "NEEDS_STAFF"}],
            "topic": "Hỗ trợ CCCD 079087001234",
        }

    core = FakeCore()
    core.overviews[POLICY] = overview(POLICY)
    model = ScriptedModel([
        reply(tool("get_contract_overview", policy_number=POLICY)),
        reply(tool("retrieve_private", query="người thụ hưởng", policy_number=POLICY)),
        answer_citing(
            "Người thụ hưởng là Lê Minh Anh (100%), hạn mức 240.000.000 đồng. "
            "Không cần cung cấp CCCD 079087001234, SĐT 0901 234 567 hay OTP 482910.",
            notes=leaky_notes,
            actions=leaky_actions,
        ),
    ])
    h = Harness(model, core=core, retrieval=FakeRetrieval({"người thụ hưởng": retrieval_ok(ev)}))
    event = h.run(run_request("pii-finalize", "Người thụ hưởng là ai? CCCD 079087001234, SĐT 0901 234 567."))

    assert event["kind"] == "RESULT"
    result = contracts.validate("AgentResult", event["payload"]["result"])
    serialized = json.dumps(result, ensure_ascii=False)

    for leaked in ("079087001234", "0901 234 567", "anh.customer@dev.example.invalid", "123 Lê Lợi",
                   "01/07/1987", "0011004567890", SYN_VISA, "DEMO-CUS-000001", "Pass1234!", "482910"):
        assert leaked not in serialized, f"Leaked PII in Finalize result: {leaked}"

    # Preserved names, contract facts, medical context, and verified source_refs.
    assert "Lê Minh Anh" in result["message"]
    assert "240.000.000 đồng" in result["message"]
    ticket_action = next(a for a in result["actions"] if a["type"] == "PROPOSE_TICKET")
    handoff_action = next(a for a in result["actions"] if a["type"] == "PROPOSE_HANDOFF")
    assert "ung thư giai đoạn sớm" in ticket_action["summary"]["request"]
    assert "SYN-POL-2024-0001" in ticket_action["summary"]["request"]
    assert len(ticket_action["summary"]["verified_findings"][0]["source_refs"]) == 2
    assert "ung thư giai đoạn sớm" in handoff_action["reason"]
    assert PLACEHOLDER_PHONE in handoff_action["subject"]

    # Internal notes persisted in state are also sanitized.
    state = h.state()
    assert "079087001234" not in state["conversation"]["topic"]
    assert "0901 234 567" not in state["work"]["agent_assessment"]["notes"]
    assert "anh.customer@dev.example.invalid" not in state["work"]["unverified_conditions"][0]["text"]


def test_touchpoint2_redaction_respects_contract_max_length_bounds():
    # Near-limit handoff subject (180 chars) where replacing 10-char phone with 12-char placeholder would exceed 180.
    long_subject = ("A" * 169) + " 0901234567"  # 180 chars before redaction -> 182 chars after without clipping
    assert len(long_subject) == 180

    model = ScriptedModel([
        reply(draft(
            "Em đề xuất chuyển Staff hỗ trợ.",
            actions=[{"type": "PROPOSE_HANDOFF", "subject": long_subject, "reason": None}],
        )),
    ])
    h = Harness(model)
    event = h.run(run_request("pii-bounds", "Chuyển Staff giúp tôi."))
    result = contracts.validate("AgentResult", event["payload"]["result"])
    subject = result["actions"][0]["subject"]
    assert len(subject) <= 180
    assert "0901234567" not in subject
    assert "[đã ẩn" not in subject[subject.rfind("]") + 1:]


def test_touchpoint2_clarification_pending_question_is_redacted():
    model = ScriptedModel([
        reply(draft(
            "Bạn xác nhận hợp đồng nào cho email anh.customer@dev.example.invalid và SĐT 0901234567?",
            response_type="CLARIFICATION",
        )),
    ])
    h = Harness(model)
    event = h.run(run_request("pii-clarify", "Kiểm tra giúp tôi."))
    result = event["payload"]["result"]
    assert "anh.customer@dev.example.invalid" not in result["message"]
    assert "0901234567" not in result["message"]
    pending = h.state()["conversation"]["pending_clarification"]
    assert "anh.customer@dev.example.invalid" not in pending["question"]
    assert "0901234567" not in pending["question"]


def test_cited_sources_in_history_and_summary_are_redacted():
    from life_agent.pii import redact_model_context_payload, redact_summary_items

    turn = {
        "position": "2", "role": "AGENT", "text": "Đã kiểm tra.",
        "cited_sources": [{"title": "Hồ sơ SĐT 0901234567", "clause": "Email anh.customer@dev.example.invalid", "pages": [1]}],
    }
    redacted_ctx = redact_model_context_payload({"conversation": {"recent_turns": [turn]}})
    src = redacted_ctx["conversation"]["recent_turns"][0]["cited_sources"][0]
    assert "0901234567" not in src["title"] and PLACEHOLDER_PHONE in src["title"]
    assert "anh.customer@dev.example.invalid" not in src["clause"]
    redacted_sum = redact_summary_items([turn])
    assert "0901234567" not in redacted_sum[0]["cited_sources"][0]["title"]
