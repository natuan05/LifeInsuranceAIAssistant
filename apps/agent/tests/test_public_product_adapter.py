"""The provider-only sections survive adaptation without expanding AgentDecision."""
import json

from life_agent import contracts
from life_agent.model import GeminiHttp, GeminiModel
from test_model_adapters import KEY, TOOL, Opener, body, context, gen_config, reply


def test_gemini_returns_product_sections_only_as_answer_notes():
    targets = [{"code": "HoVeXanh", "name": "Hộ Vệ Xanh"}]
    sections = [{"product_code": "HoVeXanh", "message": "Chi trả 100%.", "evidence_ids": ["op-1-E1"]}]
    answer = {**TOOL, "kind": "ANSWER", "tool": None, "product_sections": sections, "answer": {
        "response_type": "ANSWER", "message": "Thông tin quyền lợi.", "citations": [],
        "handoff": None, "ticket": None,
    }}
    opener = Opener(reply(answer), reply({**TOOL, "product_sections": sections}), reply(TOOL))
    model = GeminiModel(gen_config(), http=GeminiHttp(KEY, opener=opener))
    targeted = context(public_products=targets)

    out = model.decide(targeted)

    assert out.notes.get("product_sections") == sections
    assert "product_sections" not in out.output and contracts.is_valid("AgentDecision", out.output)
    sent = body(opener)
    schema = sent["generationConfig"]["responseJsonSchema"]
    assert schema["properties"]["product_sections"]["items"]["required"] == ["product_code", "message", "evidence_ids"]
    payload = json.loads(sent["contents"][0]["parts"][0]["text"])
    assert payload["public_products"] == targets
    assert "public_rate_quotes" not in payload

    assert "product_sections" not in model.decide(targeted).notes
    model.decide(context())
    assert "product_sections" not in body(opener, 2)["generationConfig"]["responseJsonSchema"]["properties"]


def test_gemini_requires_verbatim_quotes_for_a_focused_payout_question():
    targets = [{"code": "HoVeXanh", "name": "Hộ Vệ Xanh"}]
    quotes = [{"evidence_id": "op-1-E1", "quote": "Tử vong do tai nạn: 100%."}]
    sections = [{"product_code": "HoVeXanh", "message": "", "evidence_ids": ["op-1-E1"], "verbatim_quotes": quotes}]
    answer = {**TOOL, "kind": "ANSWER", "tool": None, "product_sections": sections, "answer": {
        "response_type": "ANSWER", "message": "Thông tin quyền lợi.", "citations": [],
        "handoff": None, "ticket": None,
    }}
    opener = Opener(reply(answer))
    model = GeminiModel(gen_config(), http=GeminiHttp(KEY, opener=opener))
    targeted = context(public_products=targets, public_rate_quotes=True)

    out = model.decide(targeted)

    sent = body(opener)
    payload = json.loads(sent["contents"][0]["parts"][0]["text"])
    assert payload["public_rate_quotes"] is True
    section = sent["generationConfig"]["responseJsonSchema"]["properties"]["product_sections"]["items"]
    assert "verbatim_quotes" in section["required"]
    assert section["properties"]["verbatim_quotes"]["items"]["required"] == ["evidence_id", "quote"]
    assert out.notes["product_sections"] == sections
    assert contracts.is_valid("AgentDecision", out.output)


def test_gemini_keeps_public_topic_sections_as_answer_notes_only():
    products = [{"code": "DuPhongXanh", "name": "Dự Phòng Xanh"}]
    topics = [{"code": "benefits", "name": "Quyền lợi", "query": "mức chi trả"},
              {"code": "timing", "name": "Thời gian", "query": "thời gian chờ"}]
    sections = [{"topic_code": "benefits", "message": "Chi trả 100%.", "evidence_ids": ["op-1-E1"]},
                {"topic_code": "timing", "message": "Chưa xác định thời gian chờ.", "evidence_ids": []}]
    answer = {**TOOL, "kind": "ANSWER", "tool": None, "topic_sections": sections, "answer": {
        "response_type": "ANSWER", "message": "Thông tin quyền lợi.", "citations": [], "handoff": None, "ticket": None,
    }}
    opener = Opener(reply(answer), reply({**TOOL, "topic_sections": sections}))
    model = GeminiModel(gen_config(), http=GeminiHttp(KEY, opener=opener))
    targeted = context(public_products=products, public_topics=topics)
    out = model.decide(targeted)
    sent = body(opener)
    payload = json.loads(sent["contents"][0]["parts"][0]["text"])
    properties = sent["generationConfig"]["responseJsonSchema"]["properties"]
    assert payload["public_topics"] == topics
    assert "product_sections" not in properties
    assert properties["topic_sections"]["items"]["properties"]["topic_code"]["enum"] == ["benefits", "timing"]
    assert out.notes["topic_sections"] == sections
    assert "topic_sections" not in out.output and contracts.is_valid("AgentDecision", out.output)
    assert "topic_sections" not in model.decide(targeted).notes
