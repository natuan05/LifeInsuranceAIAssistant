"""Managed API adapters with a scripted HTTP opener (no network, no key). Checks request shape, identity, filtered
errors and envelope conversion; answer quality is measured by evaluation/evaluate.py with the approved trial config."""
import io
import json
import socket
import urllib.error

import pytest

from life_agent import contracts
from life_agent.context import ModelContext
from life_agent.model import (EmbeddingConfig, GeminiEmbedding, GeminiHttp, GeminiModel, GenerationConfig, ProviderError,
                              envelope_to_decision)
from fakes import Harness, ManualClock, config, run_request

KEY = "test-key-not-real"


class Opener:
    def __init__(self, *responses):
        self.responses = list(responses)
        self.requests = []

    def __call__(self, request, timeout):
        self.requests.append((request, timeout))
        step = self.responses.pop(0)
        if isinstance(step, BaseException):
            raise step
        return io.BytesIO(step if isinstance(step, bytes) else json.dumps(step).encode())


def body(opener, i=0):
    return json.loads(opener.requests[i][0].data)


def emb_config(fmt="gemini-embedding-2-prefix", dims=3, normalize=True):
    return EmbeddingConfig(config_id=f"t.{fmt}", provider="gemini", model_id="gemini-embedding-x", model_version="x",
                           dimensions=dims, input_format=fmt, normalize=normalize, timeout_s=5, batch_size=2)


def test_embedding_input_format_follows_the_model():
    opener = Opener({"embeddings": [{"values": [3, 4, 0]}, {"values": [0, 0, 2]}]}, {"embeddings": [{"values": [1, 0, 0]}]})
    adapter = GeminiEmbedding(http=GeminiHttp(KEY, opener=opener))
    vectors = adapter.embed_documents(["a", "b"], emb_config())
    query = adapter.embed_query("q", emb_config())
    requests = body(opener)["requests"]
    assert [r["content"]["parts"][0]["text"] for r in requests] == ["title: none | text: a", "title: none | text: b"]
    assert "taskType" not in requests[0] and requests[0]["outputDimensionality"] == 3
    assert body(opener, 1)["requests"][0]["content"]["parts"][0]["text"] == "task: search result | query: q"
    assert vectors[0]["values"] == pytest.approx([0.6, 0.8, 0.0]) and query["config_id"] == "t.gemini-embedding-2-prefix"
    opener = Opener({"embeddings": [{"values": [1, 0, 0]}]})
    GeminiEmbedding(http=GeminiHttp(KEY, opener=opener)).embed_query("q", emb_config("gemini-task-type"))
    assert body(opener)["requests"][0]["taskType"] == "RETRIEVAL_QUERY"


def test_wrong_dimension_is_rejected():
    opener = Opener({"embeddings": [{"values": [1, 0]}]})
    with pytest.raises(ProviderError) as error:
        GeminiEmbedding(http=GeminiHttp(KEY, opener=opener)).embed_query("q", emb_config())
    assert error.value.code == "BAD_RESPONSE" and not error.value.outage


@pytest.mark.parametrize("failure,code,outage", [
    (urllib.error.HTTPError("u", 429, "x", {}, None), "RATE_LIMITED", True),
    (urllib.error.HTTPError("u", 503, "x", {}, None), "UNAVAILABLE", True),
    (urllib.error.HTTPError("u", 400, "x", {}, None), "REJECTED", False),
    (socket.timeout(), "TIMEOUT", True),
])
def test_http_errors_are_filtered(failure, code, outage):
    opener = Opener(failure)
    with pytest.raises(ProviderError) as error:
        GeminiHttp(KEY, opener=opener).post("models/m:generateContent", {}, timeout=1)
    assert error.value.code == code and error.value.outage is outage and KEY not in str(error.value)
    request = opener.requests[0][0]
    assert request.get_header("X-goog-api-key") == KEY and KEY not in request.full_url


def gen_config():
    return GenerationConfig(config_id="g", provider="gemini", model_id="gemini-x-flash", thinking_level="low",
                            max_output_tokens=512, temperature=None, timeout_s=10)


def context(**kw):
    values = dict(system_prompt="SYS", prompt_version="v", channel_type="CUSTOMER_SUPPORT", tools={}, question="Q",
                  conversation={}, linked_source=None, core_results=[], retrieval_results=[], unverified_conditions=[],
                  finishing=False, finalize_issue=None, overflow=False, dropped_evidence=0, size_chars=10)
    values.update(kw)
    return ModelContext(**values)


def reply(envelope, usage=None, thought=False):
    parts = ([{"text": "nghĩ", "thought": True}] if thought else []) + [{"text": json.dumps(envelope)}]
    return {"candidates": [{"content": {"parts": parts}, "finishReason": "STOP"}],
            "usageMetadata": usage or {"promptTokenCount": 100, "candidatesTokenCount": 20, "thoughtsTokenCount": 7}}


TOOL = {"kind": "TOOL", "tool": {"name": "retrieve_public", "query": "thời gian chờ", "policy_number": None},
        "answer": None, "assessment": {"sufficiency": "INSUFFICIENT", "notes": ""}, "unverified_conditions": [], "topic": None}


def test_decide_sends_json_schema_and_counts_thinking_tokens():
    opener = Opener(reply(TOOL, thought=True))
    out = GeminiModel(gen_config(), http=GeminiHttp(KEY, opener=opener)).decide(context())
    assert contracts.is_valid("AgentDecision", out.output)
    assert out.complete
    assert out.output == {"tool": "retrieve_public", "arguments": {"query": "thời gian chờ"}}
    assert (out.usage.input_tokens, out.usage.output_tokens, out.usage.thinking_tokens) == (100, 20, 7)
    sent = body(opener)
    assert sent["systemInstruction"]["parts"][0]["text"] == "SYS"
    assert sent["generationConfig"]["responseMimeType"] == "application/json"
    assert sent["generationConfig"]["thinkingConfig"] == {"thinkingLevel": "low"}
    assert json.loads(sent["contents"][0]["parts"][0]["text"])["question"] == "Q"


def test_answer_envelope_becomes_a_valid_draft_with_proposals():
    answer = {**TOOL, "kind": "ANSWER", "tool": None, "answer": {
        "response_type": "ANSWER", "message": "Thời gian chờ 30 ngày.", "citations": ["op-3-c1", "op-3-c1"],
        "handoff": {"subject": "Nhờ Staff kiểm tra", "reason": None}, "ticket": None}}
    decision, notes = envelope_to_decision(answer)
    assert contracts.is_valid("AgentDecision", decision)
    assert decision["citations"] == [{"evidence_id": "op-3-c1"}] and decision["actions"][0]["type"] == "PROPOSE_HANDOFF"
    assert notes["assessment"]["sufficiency"] == "INSUFFICIENT"


def test_envelope_kind_and_payload_mismatch_fails_contract_check():
    mismatch, _ = envelope_to_decision({**TOOL, "kind": "ANSWER"})
    assert not contracts.is_valid("AgentDecision", mismatch)


@pytest.mark.parametrize(("reason", "text", "complete"), [
    ("STOP", " Whole section. ", True),
    ("STOP", "A section longer than the permitted output.", False),
    ("MAX_TOKENS", "Partial", False),
    ("MAX_TOKENS", None, False),
    (None, "Looks complete.", False),
])
def test_summary_requires_a_complete_candidate_within_the_char_limit(reason, text, complete):
    candidate = {} if reason is None else {"finishReason": reason}
    if text is not None:
        candidate["content"] = {"parts": [{"text": text}]}
    opener = Opener({"candidates": [candidate], "usageMetadata": {
        "promptTokenCount": 100, "candidatesTokenCount": 20, "thoughtsTokenCount": 7,
    }})
    model = GeminiModel(gen_config(), http=GeminiHttp(KEY, opener=opener))
    out = model.summarize([{"position": "1", "text": "Synthetic chat"}], max_chars=20)
    assert out.complete is complete
    assert out.output == ("Whole section." if complete else "")
    assert out.usage.total == 127


def test_offline_document_embedding_waits_out_outages_but_queries_never_retry():
    busy = urllib.error.HTTPError("u", 429, "x", {}, None)
    waits = []
    opener = Opener(busy, {"embeddings": [{"values": [1, 0, 0]}]}, busy)
    adapter = GeminiEmbedding(http=GeminiHttp(KEY, opener=opener), document_retries=2, sleep=waits.append)
    assert len(adapter.embed_documents(["a"], emb_config())) == 1 and adapter.retries == 1 and waits == [2.0]
    with pytest.raises(ProviderError):
        adapter.embed_query("q", emb_config())  # retrieval falls back to keyword-only instead


def test_envelope_sanitizes_citations_handoff_and_null_tool_args():
    answer = {**TOOL, "kind": "ANSWER", "tool": None, "answer": {
        "response_type": "ANSWER", "message": "Chi tiết hợp đồng.",
        "citations": ["[op-1-E1]", "evidence:op-1-E2", "core:op-3", "message:m1", "op-1-E1"],
        "handoff": {"subject": "Cần Staff hỗ trợ", "reason": "   "}, "ticket": None}}
    decision, _ = envelope_to_decision(answer)
    assert contracts.is_valid("AgentDecision", decision)
    assert decision["citations"] == [{"evidence_id": "op-1-E1"}, {"evidence_id": "op-1-E2"}]
    assert decision["actions"] == [{"type": "PROPOSE_HANDOFF", "subject": "Cần Staff hỗ trợ", "reason": None}]

    d1, _ = envelope_to_decision({**TOOL, "tool": {"name": "get_contract_overview", "query": None, "policy_number": None}})
    assert d1 == {"tool": "list_contracts", "arguments": {}} and contracts.is_valid("AgentDecision", d1)

    d2, _ = envelope_to_decision({**TOOL, "tool": {"name": "retrieve_private", "query": "quyền lợi", "policy_number": None}})
    assert d2 == {"tool": "retrieve_public", "arguments": {"query": "quyền lợi"}} and contracts.is_valid("AgentDecision", d2)

    d3, _ = envelope_to_decision({**TOOL, "tool": {"name": "retrieve_private", "query": None, "policy_number": "BH-2026-01002"}})
    assert d3 == {"tool": "get_contract_overview", "arguments": {"policy_number": "BH-2026-01002"}} and contracts.is_valid("AgentDecision", d3)

    t_ans = {**TOOL, "kind": "ANSWER", "tool": None, "answer": {
        "response_type": "ANSWER", "message": "Tôi đề xuất tạo phiếu hỗ trợ.", "citations": [], "handoff": None,
        "ticket": {
            "request": "Điều chỉnh người thụ hưởng BH-2026-01002", "context": None,
            "customer_statements": ["Khách yêu cầu sửa người thụ hưởng", ""],
            "verified_findings": [{"text": "Có hợp đồng", "source_refs": ["op-3"]}, {"text": "Thiếu ref", "source_refs": []}],
            "attempted_steps": [], "pending_issues": ["Cần Staff xác minh"]}}}
    t_dec, _ = envelope_to_decision(t_ans)
    assert contracts.is_valid("AgentDecision", t_dec)
    assert t_dec["actions"][0]["summary"]["verified_findings"] == [{"text": "Có hợp đồng", "source_refs": ["core:op-3"]}]


_PROVIDER_DETAIL = "mock-provider-body-never-expose"
_ANSWER = {**TOOL, "kind": "ANSWER", "tool": None, "answer": {
    "response_type": "ANSWER", "message": "Đã nhận câu hỏi.", "citations": [], "handoff": None, "ticket": None,
}}


def provider_http_error(status):
    return urllib.error.HTTPError("u", status, _PROVIDER_DETAIL, {}, io.BytesIO(_PROVIDER_DETAIL.encode()))


@pytest.mark.parametrize("response", [b"not JSON", ["json array"], {"usageMetadata": [12]},
                                       {"usageMetadata": {"promptTokenCount": -1}},
                                       reply(TOOL, usage={"promptTokenCount": 2 ** 63}), {"candidates": ["invalid"]},
                                       {"candidates": [{"content": {"parts": [{"text": 42}]}}]}])
def test_invalid_provider_response_shapes_raise_filtered_bad_response(response):
    model = GeminiModel(gen_config(), http=GeminiHttp(KEY, opener=Opener(response)))
    with pytest.raises(ProviderError, match="^BAD_RESPONSE$") as error:
        model.decide(context())
    assert error.value.status is None and not error.value.outage


@pytest.mark.parametrize(("failure", "code", "status"), [
    (provider_http_error(503), "UNAVAILABLE", 503), (provider_http_error(429), "RATE_LIMITED", 429),
    (urllib.error.URLError(socket.timeout(_PROVIDER_DETAIL)), "TIMEOUT", None),
    (socket.timeout(_PROVIDER_DETAIL), "TIMEOUT", None),
])
def test_transient_provider_failure_retries_within_same_attempt_and_retains_cause(failure, code, status):
    opener = Opener(failure, reply(_ANSWER))
    harness = Harness(GeminiModel(gen_config(), http=GeminiHttp(KEY, opener=opener)))
    request = run_request("provider-recovered", "Câu hỏi công khai.")

    event = harness.run(request)

    assert event["kind"] == "RESULT" and event["attempt_id"] == request["attempt_id"]
    assert harness.run(request) == event and len(opener.requests) == 2
    spent = harness.store.usage(request["message_id"])
    assert spent["model_calls"] == 2 and spent["model_tokens"] > 127
    [error] = harness.state()["work"]["errors"]
    assert (error["source"], error["code"], error.get("http_status")) == ("MODEL", code, status)
    assert error["operation_id"] is not None
    assert _PROVIDER_DETAIL not in str(error) and KEY not in str(event)


@pytest.mark.parametrize(("failure", "code", "status"), [
    (provider_http_error(400), "REJECTED", 400), (_PROVIDER_DETAIL.encode(), "BAD_RESPONSE", None),
    (provider_http_error(502), "UNAVAILABLE", 502), (urllib.error.URLError(_PROVIDER_DETAIL), "UNAVAILABLE", None),
])
def test_non_transient_error_keeps_internal_cause_without_retry_or_public_detail(failure, code, status):
    opener = Opener(failure, reply(_ANSWER))
    harness = Harness(GeminiModel(gen_config(), http=GeminiHttp(KEY, opener=opener)))
    request = run_request("provider-terminal", "Câu hỏi công khai.")

    event = harness.run(request)

    assert event["kind"] == "ERROR" and event["payload"] == {"failure": {"code": "MODEL_ERROR", "retryable": False}}
    [error] = harness.state()["work"]["errors"]
    assert error["code"] == code and error.get("http_status") == status
    assert _PROVIDER_DETAIL not in str(harness.state()["work"])
    assert harness.run(request) == event and len(opener.requests) == 1
    next_event = harness.run(run_request("provider-next", "Câu hỏi công khai mới."))
    assert next_event["kind"] == "RESULT" and len(opener.requests) == 2


@pytest.mark.parametrize("generated", [_PROVIDER_DETAIL, "[]", "null"])
def test_malformed_generated_json_is_bad_response_with_known_token_usage(generated):
    response = reply(_ANSWER)
    response["candidates"][0]["content"]["parts"][0]["text"] = generated
    opener = Opener(response)
    harness = Harness(GeminiModel(gen_config(), http=GeminiHttp(KEY, opener=opener)))
    request = run_request("generated-bad-response", "Câu hỏi công khai.")

    event = harness.run(request)

    assert event["payload"] == {"failure": {"code": "MODEL_ERROR", "retryable": False}}
    [error] = harness.state()["work"]["errors"]
    assert error["code"] == "BAD_RESPONSE" and _PROVIDER_DETAIL not in str(error)
    assert harness.store.usage(request["message_id"])["model_tokens"] == 127
    assert len(opener.requests) == 1


@pytest.mark.parametrize(("generated", "outcome"), [(_PROVIDER_DETAIL, "ERROR"), (json.dumps(_ANSWER), "RESULT")])
def test_response_without_usage_metadata_keeps_token_reservation(generated, outcome):
    response = {"candidates": [{"content": {"parts": [{"text": generated}]}, "finishReason": "STOP"}]}
    harness = Harness(GeminiModel(gen_config(), http=GeminiHttp(KEY, opener=Opener(response))))
    request = run_request("provider-unmeasured-tokens", "Câu hỏi công khai.")

    assert harness.run(request)["kind"] == outcome

    assert harness.store.usage(request["message_id"])["model_tokens"] > 0


def test_terminal_failure_and_legacy_work_errors_do_not_require_provider_fields():
    legacy_error = {"source": "MODEL", "code": "SUMMARY_FAILED", "operation_id": None}
    assert contracts.is_valid("WorkError", legacy_error)
    assert contracts.is_valid("WorkError", {**legacy_error, "http_status": 503})
    assert not contracts.is_valid("WorkError", {**legacy_error, "http_status": "provider body"})
    assert not contracts.is_valid("WorkError", {**legacy_error, "http_status": 799})


def test_second_transient_fault_in_a_later_model_node_does_not_retry_again():
    opener = Opener(provider_http_error(503), reply(TOOL), socket.timeout(), reply(_ANSWER))
    harness = Harness(GeminiModel(gen_config(), http=GeminiHttp(KEY, opener=opener)))
    request = run_request("provider-single-retry", "Câu hỏi công khai.")

    event = harness.run(request)

    assert event["kind"] == "ERROR" and len(opener.requests) == 3
    assert harness.store.usage(request["message_id"])["model_calls"] == 3
    assert [e["code"] for e in harness.state()["work"]["errors"] if e["source"] == "MODEL"] == ["UNAVAILABLE", "TIMEOUT"]


def test_retry_timeout_is_clamped_to_remaining_deadline():
    clock = ManualClock()

    class AdvancingOpener(Opener):
        def __call__(self, request, timeout):
            if not self.requests:
                clock.advance(86)
            return super().__call__(request, timeout)

    opener = AdvancingOpener(socket.timeout(), reply(_ANSWER))
    harness = Harness(GeminiModel(gen_config(), http=GeminiHttp(KEY, opener=opener)), clock=clock)

    event = harness.run(run_request("provider-left", "Câu hỏi công khai."))

    assert event["kind"] == "RESULT"
    assert [timeout for _, timeout in opener.requests] == pytest.approx([10, 4])


def test_retry_does_not_send_after_deadline_or_when_model_call_budget_is_spent():
    clock = ManualClock()

    class LateOpener(Opener):
        def __call__(self, request, timeout):
            clock.advance(90)
            return super().__call__(request, timeout)

    for opener, overrides in ((LateOpener(socket.timeout()), {}),
                              (Opener(provider_http_error(503)), {"model_calls_max": 1})):
        clock.current = ManualClock().current
        harness = Harness(GeminiModel(gen_config(), http=GeminiHttp(KEY, opener=opener)), clock=clock)
        request = run_request("provider-no-budget", "Câu hỏi công khai.", limits_override=overrides)
        event = harness.run(request)
        assert event["kind"] == "ERROR" and len(opener.requests) == 1
        assert harness.store.usage(request["message_id"])["model_calls"] == 1


def test_retry_does_not_consume_a_call_when_token_budget_is_spent():
    opener = Opener(provider_http_error(503))
    harness = Harness(GeminiModel(gen_config(), http=GeminiHttp(KEY, opener=opener)), cfg=config(max_output_tokens=7000))
    request = run_request("provider-no-tokens", "Câu hỏi công khai.", limits_override={"turn_token_budget": 12000})

    event = harness.run(request)

    assert event["kind"] == "ERROR" and len(opener.requests) == 1
    assert harness.store.usage(request["message_id"])["model_calls"] == 1
    assert harness.state()["work"]["errors"][0]["code"] == "UNAVAILABLE"


def test_recovery_after_a_spent_retry_reservation_does_not_send_another_retry():
    class ProcessCrash(BaseException):
        pass

    opener = Opener(provider_http_error(503), ProcessCrash(), provider_http_error(429), reply(_ANSWER))
    harness = Harness(GeminiModel(gen_config(), http=GeminiHttp(KEY, opener=opener)))
    request = run_request("provider-after-interruption", "Câu hỏi công khai.")
    with pytest.raises(ProcessCrash):
        harness.run(request)

    event = harness.run(request)

    assert event["kind"] == "ERROR" and len(opener.requests) == 3
    assert harness.store.usage(request["message_id"])["model_calls"] == 3


def test_retry_in_final_model_slot_disables_tools():
    opener = Opener(provider_http_error(503), reply(_ANSWER))
    harness = Harness(GeminiModel(gen_config(), http=GeminiHttp(KEY, opener=opener)))
    request = run_request("provider-last-model-slot", "Câu hỏi công khai.", limits_override={"model_calls_max": 2})

    assert harness.run(request)["kind"] == "RESULT"
    contexts = [json.loads(body(opener, i)["contents"][0]["parts"][0]["text"]) for i in range(2)]
    assert contexts[0]["available_tools"] and not contexts[0]["finishing"]
    assert contexts[1]["finishing"] and not contexts[1]["available_tools"]
    assert all("request_timeout_s" not in value for value in contexts)


def test_envelope_normalizes_multi_inline_citations_and_unverified_condition_basis_refs():
    from life_agent.model import envelope_to_decision

    decision, notes = envelope_to_decision({
        "kind": "ANSWER",
        "tool": None,
        "answer": {
            "response_type": "ANSWER",
            "message": "Theo Điều 13 [op-3-e1, op-3-E2].",
            "citations": [],
            "handoff": None,
            "ticket": None,
        },
        "assessment": {"sufficiency": "SUFFICIENT", "notes": "Đủ"},
        "unverified_conditions": [
            {"text": "Kiểm tra điều kiện", "basis_refs": ["[op-3-e1]", "op-2", "evidence:op-99-E9"], "reason": "NOT_SEARCHED"},
        ],
        "topic": None,
    })
    assert [c["evidence_id"] for c in decision["citations"]] == ["op-3-E1", "op-3-E2"]
    assert notes["unverified_conditions"][0]["basis_refs"] == ["evidence:op-3-E1", "core:op-2", "evidence:op-99-E9"]


def test_opt_in_fallback_models_recover_on_503_and_429_without_falling_back_on_400():
    opener = Opener(provider_http_error(503), provider_http_error(429), reply(_ANSWER))
    env = {"GEMINI_API_KEY": KEY, "LIFE_AGENT_FALLBACK_MODELS": "gemini-3.1-flash-lite-preview, gemini-3.1-flash-lite"}
    model = GeminiModel(gen_config(), env=env, http=GeminiHttp(KEY, opener=opener))

    out = model.decide(context())

    assert out.output["response_type"] == "ANSWER"
    urls = [req.full_url for req, _ in opener.requests]
    assert urls == [
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-x-flash:generateContent",
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite-preview:generateContent",
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent",
    ]

    rejected = Opener(provider_http_error(400), reply(_ANSWER))
    model_rejected = GeminiModel(gen_config(), env=env, http=GeminiHttp(KEY, opener=rejected))
    with pytest.raises(ProviderError, match="^REJECTED$"):
        model_rejected.decide(context())
    assert len(rejected.requests) == 1


def test_opt_in_fallback_respects_request_timeout_deadline():
    now = [0.0]
    calls = []

    def slow_503(request, timeout):
        calls.append((request.full_url, timeout))
        now[0] += 19.5
        raise provider_http_error(503)

    model = GeminiModel(gen_config(), http=GeminiHttp(KEY, opener=slow_503), clock=lambda: now[0],
                        fallback_models=("gemini-3.1-flash-lite-preview",))
    with pytest.raises(ProviderError, match="^UNAVAILABLE$"):
        model.decide(context(request_timeout_s=20.0))
    assert len(calls) == 1
