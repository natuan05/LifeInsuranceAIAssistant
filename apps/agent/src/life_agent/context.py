"""Context assembly for each Agent model call (Agent_Design #model-context-assembly, #context-overflow-policy).

Five source groups: instructions/tools, current question, conversation context, Core results, retrieval results.
Reduction order when over max_context_chars:
  1. drop replaced tool outputs and duplicate evidence (always);
  2. older history is represented by its summary (made in Prepare when over threshold); uncovered older own
     history, then older linked Copilot history, are omitted with coverage metadata;
  3. drop evidence not needed for identified conditions, oldest outputs first, keeping whole passages;
  4. if still too large, mark overflow so the Agent narrows the question or answers only the verified part.
The question, instructions and recent turns are never cut. Nothing here proves permissions.
"""
from __future__ import annotations

import json
import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any, Mapping

from .config import AgentConfig
from .corpus import PRODUCTS
from .prompts import TOOL_DEFINITIONS, build_system_prompt, prompt_version


@dataclass(frozen=True)
class ModelContext:
    system_prompt: str
    prompt_version: str
    channel_type: str
    tools: dict[str, Any]
    question: str
    conversation: dict[str, Any]
    linked_source: dict[str, Any] | None
    core_results: list[dict[str, Any]]
    retrieval_results: list[dict[str, Any]]
    unverified_conditions: list[dict[str, Any]]
    finishing: bool
    finalize_issue: dict[str, Any] | None
    overflow: bool
    dropped_evidence: int
    size_chars: int
    budget_notes: list[str] = field(default_factory=list)
    public_products: list[dict[str, str]] = field(default_factory=list)
    public_rate_quotes: bool = False
    public_topics: list[dict[str, str]] = field(default_factory=list)
    request_timeout_s: float | None = None
    question_ref: str = ""
    evidence_omissions: dict[str, str] = field(default_factory=dict, repr=False)  # diagnostic only


def normalized_words(text: str) -> str:
    decomposed = unicodedata.normalize("NFD", text.casefold()).replace("đ", "d")
    return " ".join(re.findall(r"\w+", "".join(c for c in decomposed if not unicodedata.combining(c))))


_PUBLIC_NAMES = {code: normalized_words(info["name"]) for code, info in PRODUCTS.items()}
_RATE_QUERY = re.compile(r"\b(?:muc chi tra|chi tra bao nhieu)\b")
_OTHER_TERMS = re.compile(r"\b(?:toi da|gioi han|loai tru|thoi gian cho|thong tin can luu y)\b")
_BENEFIT_TOPIC = re.compile(r"\b(?:quyen loi|tro cap|muc chi tra|chi tra bao nhieu|gioi han|toi da)\b")
_TIMING_TOPIC = re.compile(r"\b(?:thoi gian cho|thoi han cho|song sau (?:khi )?chan doan)\b")
_OPTIONAL_BENEFIT = re.compile(r"\b(?:tuy chon|lua chon them)\b")
_BENEFIT_LIMIT = re.compile(r"\b(?:gioi han|toi da)\b")
_PERSONAL_POLICY = re.compile(r"\bhop dong (?:bao hiem )?(?:cua )?(?:toi|minh|em|chung toi)\b")
_CONTRACT_REFERENCE = re.compile(
    r"\b(?:"
    r"hop dong (?:bao hiem )?(?:cua )?(?:toi|minh|em|chung toi|khach(?: hang)?)"
    r"|hop dong [a-z0-9 ]{0,48}\bcua (?:toi|minh|em|chung toi|khach(?: hang)?)"
    r"|hop dong (?:nay|do|tren|vua roi|dang xet|dang xem|hien tai|khac)"
    r"|trong (?:hop dong )?(?:do|nay)"
    r"|(?:toi|minh|em|khach(?: hang)?) (?:dang |da |co )?(?:tham gia|mua|so huu|ap dung)"
    r"|ho so hop dong (?:cua )?(?:toi|minh|em|chung toi|khach(?: hang)?)"
    r")\b"
)
_POLICY_CODE_TOKEN = re.compile(r"\b(?:DEMO|SYN|BH|POL)-[A-Z0-9-]+\b", re.IGNORECASE)
_PUBLIC_SWITCH_ALIASES = ("hanh trinh hanh phuc", "ul049", "ulp50")
_TOPIC_SEPARATOR = re.compile(r"(?:[,;?.]\s*|\s+(?:và|va)\s+)\s*$", re.IGNORECASE)


def named_public_products(text: str) -> list[dict[str, str]]:
    """Recognize full catalog names in mention order. These hints never grant document scope."""
    words = f" {normalized_words(text)} "
    mentions = [(words.find(f" {name} "), code) for code, name in _PUBLIC_NAMES.items()]
    return [{"code": code, "name": PRODUCTS[code]["name"]} for start, code in sorted(mentions) if start >= 0]


def has_contract_reference(text: str, active_policy_number: str | None = None) -> bool:
    """True when text explicitly refers to a personal/customer policy rather than generic product terms."""
    if not isinstance(text, str) or not text.strip():
        return False
    if _POLICY_CODE_TOKEN.search(text):
        return True
    if active_policy_number and re.search(rf"(?<![A-Za-z0-9_-]){re.escape(active_policy_number)}(?![A-Za-z0-9_-])",
                                          text, re.IGNORECASE):
        return True
    return bool(_CONTRACT_REFERENCE.search(normalized_words(text)))


def is_pure_public_product_switch(text: str, active_policy_number: str | None = None) -> bool:
    """True when text names a Public product (or known short alias) without referencing a personal contract."""
    if has_contract_reference(text, active_policy_number):
        return False
    if named_public_products(text):
        return True
    words = f" {normalized_words(text)} "
    return any(f" {alias} " in words for alias in _PUBLIC_SWITCH_ALIASES)


def public_multipart_topics(question: str) -> list[dict[str, str]]:
    """Plan separate Public lookups for explicit benefits and timing of one named product."""
    products = named_public_products(question)
    words = normalized_words(question)
    timing = _TIMING_TOPIC.search(words)
    if len(products) != 1 or timing is None or _PERSONAL_POLICY.search(words):
        return []
    text = unicodedata.normalize("NFC", question)
    tokens = list(re.finditer(r"\w+", text))
    timing_start = tokens[len(words[:timing.start()].split())].start()
    if _BENEFIT_TOPIC.search(words, 0, timing.start()):
        benefits_text, timing_text = text[:timing_start], text[timing_start:]
    else:
        benefits = _BENEFIT_TOPIC.search(words, timing.end())
        if benefits is None:
            return []
        benefits_start = tokens[len(words[:benefits.start()].split())].start()
        if not _TOPIC_SEPARATOR.search(text[timing_start:benefits_start]):
            return []
        benefits_text, timing_text = text[benefits_start:], text[:benefits_start]
    name = products[0]["name"]
    topics = []
    for code, label, fragment in (
        ("benefits", "Quyền lợi và giới hạn chi trả", benefits_text),
        ("timing", "Thời gian chờ và điều kiện áp dụng", timing_text),
    ):
        phrase = re.sub(r"(?:\s*,?\s+(?:và|va)|[,;])\s*$", "", fragment.strip(), flags=re.IGNORECASE).strip()
        query = phrase if name in phrase else f"{name}. {phrase}"
        if len(query) > 1000:
            return []
        topics.append({"code": code, "name": label, "query": query})
    benefit_words = normalized_words(benefits_text)
    if _OPTIONAL_BENEFIT.search(benefit_words) and _BENEFIT_LIMIT.search(benefit_words):
        topics.append({"code": "optional_limits", "name": "Giới hạn quyền lợi tùy chọn",
                       "query": f"{name}. Quyền lợi tùy chọn, lựa chọn thêm: giới hạn chi trả của từng quyền lợi, "
                                "số tiền bảo hiểm tối đa, tỷ lệ và mức tiền không vượt quá."})
    return topics


def compact_item(item: Mapping[str, Any]) -> dict[str, Any]:
    kind = item["kind"]
    if kind in ("USER_MESSAGE", "SOURCE_MESSAGE"):
        return {"position": item["position"], "role": item["senderType"], "text": item["content"]}
    if kind == "AGENT_RESULT":
        return {"position": item["position"], "role": "AGENT", "response_type": item["result"]["response_type"],
                "text": item["result"]["message"]}
    return {"position": item["position"], "role": "SYSTEM", "technical_outcome": item["status"], "code": item["code"]}


def _compact_cited_sources(citations: Any) -> list[dict[str, Any]]:
    """Compact source breadcrumbs for follow-up queries only; never exposes evidence/document/version IDs."""
    if not isinstance(citations, list):
        return []
    out: list[dict[str, Any]] = []
    seen: set[tuple[str, str, tuple[int, ...]]] = set()
    for item in citations:
        if not isinstance(item, Mapping):
            continue
        title = str(item.get("title") or "").strip()[:120]
        loc = item.get("location") if isinstance(item.get("location"), Mapping) else {}
        clause = str(loc.get("clause") or "").strip()[:80]
        raw_pages = loc.get("pages") if isinstance(loc.get("pages"), list) else []
        pages = [p for p in raw_pages if type(p) is int and p >= 1][:4]
        if not title and not clause:
            continue
        key = (title, clause, tuple(pages))
        if key in seen:
            continue
        seen.add(key)
        entry: dict[str, Any] = {}
        if title:
            entry["title"] = title
        if clause:
            entry["clause"] = clause
        if pages:
            entry["pages"] = pages
        out.append(entry)
        if len(out) >= 4:
            break
    return out


def _compact_own_history_item(item: Mapping[str, Any]) -> dict[str, Any]:
    """Own-conversation history item with message:<id> ref (for basis_refs) and compact cited_sources."""
    base = compact_item(item)
    if item["kind"] == "USER_MESSAGE" and isinstance(item.get("messageId"), str) and item["messageId"]:
        base["source_ref"] = f"message:{item['messageId']}"
    elif item["kind"] == "AGENT_RESULT":
        sources = _compact_cited_sources(item.get("result", {}).get("citations"))
        if sources:
            base["cited_sources"] = sources
    return base


def effective_active_policy(conversation: Mapping[str, Any], work: Mapping[str, Any], question: str) -> str | None:
    """Policy context visible to the model on this call without mutating persisted conversation state."""
    policy = conversation.get("active_policy_number")
    if policy and is_pure_public_product_switch(question, policy):
        policy = None
    for output in work.get("source_outputs", []):
        if output.get("replaced"):
            continue
        tool = output.get("tool")
        status = output.get("result", {}).get("status")
        if tool in ("get_contract_overview", "retrieve_private"):
            if status == "OK":
                policy = output["arguments"].get("policy_number")
            elif status in ("NOT_FOUND", "DENIED"):
                policy = None
        elif tool == "retrieve_public" and not has_contract_reference(question, policy):
            policy = None
    return policy


def _size(payload: Any) -> int:
    return len(json.dumps(payload, ensure_ascii=False))


def _dedupe_outputs(work: Mapping[str, Any]) -> tuple[list[dict], list[dict], dict[str, str]]:
    core, retrieval, seen = [], [], set()
    omissions: dict[str, str] = {}
    for output in work["source_outputs"]:
        is_core = output["tool"] in ("list_contracts", "get_contract_overview")
        if output["replaced"]:
            if not is_core:
                omissions.update((item["evidence_id"], "replaced") for item in output["result"]["evidence"])
            continue
        if is_core:
            core.append({"source_ref": f"core:{output['operation_id']}", "tool": output["tool"],
                         "arguments": output["arguments"], "result": output["result"]})
            continue
        result = output["result"]
        evidence = []
        for item in result["evidence"]:
            key = (item["document_id"], item["document_version"], json.dumps(item["location"], sort_keys=True), item["content"])
            if key in seen:
                omissions[item["evidence_id"]] = "duplicate"
                continue
            seen.add(key)
            evidence.append(item)
        retrieval.append({"operation_id": output["operation_id"], "tool": output["tool"], "arguments": output["arguments"],
                          "status": result["status"], "degraded": result["degraded"], "error": result["error"],
                          "missing": result["missing"], "conflicts": result["conflicts"], "evidence": evidence})
    return core, retrieval, omissions


def assemble_context(state: Mapping[str, Any], execution: Mapping[str, Any], config: AgentConfig, *,
                     finishing: bool, available_tools: list[str]) -> ModelContext:
    channel = execution["channel_type"]
    conversation = state["conversation"]
    work = state["work"]
    history = [_compact_own_history_item(i) for i in state.get("recent_history", [])]
    recent = history[-config.recent_turns:] if config.recent_turns else []
    older = history[: len(history) - len(recent)]
    summary = conversation.get("history_summary")
    if summary:
        older = [i for i in older if int(i["position"]) > int(summary["covers_through"])]
    pending = conversation.get("pending_clarification")
    active_policy = effective_active_policy(conversation, work, work["original_question"])
    conv_payload = {
        "topic": conversation.get("topic"),
        "active_policy_number": active_policy,
        "pending_clarification": pending if pending and pending["status"] == "ASKED" else None,
        "history_summary": summary["text"] if summary else None,
        "older_turns": older,
        "recent_turns": recent,
        "omitted_older_turns": 0,
    }
    core, retrieval, omissions = _dedupe_outputs(work)
    products = (named_public_products(work["original_question"])
                if channel == "CUSTOMER_SUPPORT" and not has_contract_reference(work["original_question"], active_policy)
                else [])
    if core or any(output["tool"] == "retrieve_private" for output in retrieval):
        products = []
    topics = public_multipart_topics(work["original_question"]) if products and all(
        output["tool"] == "retrieve_public" for output in work["source_outputs"]
    ) else []
    question_words = normalized_words(work["original_question"])
    rate_quotes = bool(products and not topics and _RATE_QUERY.search(question_words) and not _OTHER_TERMS.search(question_words))
    if rate_quotes or topics:
        for output in retrieval:
            terms = [item for item in output["evidence"] if item["document_type"] == "TERMS"]
            if rate_quotes or terms:
                omissions.update((item["evidence_id"], "document_type_filter") for item in output["evidence"]
                                 if item["document_type"] != "TERMS")
                output["evidence"] = terms
    linked = None
    if channel == "STAFF_COPILOT":
        items = [compact_item(i) for i in state.get("linked_history", [])]
        rollup = state.get("linked_rollup")
        window = items[-config.copilot_recent_items:] if config.copilot_recent_items else []
        linked = {"status": state.get("linked_status", "NONE"),
                  "view": (execution["linked_history_view"] if state.get("linked_status") == "PARTIAL"
                           else conversation.get("linked_sync") or state.get("linked_tail_sync")),
                  "older_items": [] if rollup else items[: len(items) - len(window)],
                  "recent_items": window,
                  "coverage": {"total_items": len(items), "recent_window": len(window),
                               "includes_start": state.get("linked_status") == "SYNCED", "omitted_older_items": 0}}
        if rollup:
            linked["older_sections"] = rollup
    tools = {} if finishing else {name: TOOL_DEFINITIONS[name] for name in available_tools}
    system_prompt = build_system_prompt(channel, public_products=bool(products), public_rate_quotes=rate_quotes,
                                        public_topics=bool(topics))
    conditions = list(work["unverified_conditions"])

    question_ref = f"message:{work['message_id']}" if work.get("message_id") else ""

    def payload() -> dict[str, Any]:
        result = {"system": system_prompt, "tools": tools, "question": work["original_question"],
                  "conversation": conv_payload, "linked_source": linked, "core_results": core,
                  "retrieval_results": retrieval, "unverified_conditions": conditions,
                  "finalize_issue": state.get("finalize_issue")}
        if question_ref:
            result["question_ref"] = question_ref
        if products:
            result["public_products"] = products
        if rate_quotes:
            result["public_rate_quotes"] = True
        if topics:
            result["public_topics"] = topics
        return result

    limit = config.max_context_chars
    notes: list[str] = []
    if _size(payload()) > limit and conv_payload["older_turns"]:
        conv_payload["omitted_older_turns"] = len(conv_payload["older_turns"])
        conv_payload["older_turns"] = []
        notes.append("older_turns_omitted")
    if linked and _size(payload()) > limit and linked["older_items"]:
        linked["coverage"]["omitted_older_items"] = len(linked["older_items"])
        linked["coverage"]["includes_start"] = False
        linked["older_items"] = []
        notes.append("linked_older_omitted")
    dropped = 0
    if _size(payload()) > limit:
        keep = {ref.split(":", 1)[1] for c in conditions for ref in c["basis_refs"] if ref.startswith("evidence:")}
        best_by_product = {}
        for output in retrieval:
            if output["tool"] != "retrieve_public":
                continue
            for item in output["evidence"]:
                best_by_product.setdefault(item.get("product_code"), item["evidence_id"])
        keep.update(best_by_product[p["code"]] for p in products if p["code"] in best_by_product)
        topic_queries = {topic["query"] for topic in topics}
        for output in retrieval:
            if output["evidence"] and output["arguments"]["query"] in topic_queries:
                keep.add(output["evidence"][0]["evidence_id"])
        latest = retrieval[-1]["operation_id"] if retrieval else None
        for output in retrieval:  # oldest first; whole passages only
            if output["operation_id"] == latest:
                continue
            for item in list(output["evidence"]):
                if _size(payload()) <= limit:
                    break
                if item["evidence_id"] in keep:
                    continue
                output["evidence"].remove(item)
                omissions[item["evidence_id"]] = "context_budget"
                dropped += 1
            if _size(payload()) <= limit:
                break
        if dropped:
            notes.append("evidence_reduced")
    size = _size(payload())
    version = prompt_version(channel, public_products=bool(products), public_rate_quotes=rate_quotes,
                             public_topics=bool(topics))
    return ModelContext(system_prompt=system_prompt, prompt_version=version, channel_type=channel,
                        tools=tools, question=work["original_question"], conversation=conv_payload, linked_source=linked,
                        core_results=core, retrieval_results=retrieval, unverified_conditions=conditions,
                        finishing=finishing, finalize_issue=state.get("finalize_issue"), overflow=size > limit,
                        dropped_evidence=dropped, size_chars=size, budget_notes=notes, public_products=products,
                        public_rate_quotes=rate_quotes, public_topics=topics, question_ref=question_ref,
                        evidence_omissions=omissions)
