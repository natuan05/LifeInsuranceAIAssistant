"""PostgreSQL + pgvector tests with the real roles (plan Task 8 Step 1/3/7): offline indexer writes, read-only
retrieval role searches. Synthetic fixture rows only, removed after each test. Skipped when the two DSNs are absent:
LIFE_AGENT_TEST_RAG_INDEXER_DSN and LIFE_AGENT_TEST_RAG_RETRIEVER_DSN (environment or root .env)."""
import dataclasses
import json
import uuid

import pytest

from life_agent import contracts
from life_agent.config import load_env
from life_agent.corpus import CorpusError, PgIndexWriter, build_chunks, index_version, prepare_document, resolve_refs
from life_agent.retrieval import PgIndexReader, SearchEngine

from corpus_fixtures import corpus_config, fixture_manifest
from rag_fakes import HashEmbedding, embedding_config
from test_retrieval import scope_of, search_config

ENV = load_env()
INDEXER = ENV.get("LIFE_AGENT_TEST_RAG_INDEXER_DSN")
RETRIEVER = ENV.get("LIFE_AGENT_TEST_RAG_RETRIEVER_DSN")
pytestmark = pytest.mark.skipif(not (INDEXER and RETRIEVER), reason="RAG test database DSNs not configured")


@pytest.fixture
def documents():
    created: list[str] = []
    yield created
    import psycopg

    with psycopg.connect(INDEXER) as conn:
        conn.execute("DELETE FROM rag.rag_knowledge_chunks WHERE document_id = ANY(%s::uuid[])", (created,))


def make_version(documents, *, document_id=None, label="fixture-v1", **cfg):
    manifest, source = fixture_manifest()
    doc = document_id or str(uuid.uuid4())
    if doc not in documents:
        documents.append(doc)
    return prepare_document(source, manifest, corpus_config(**cfg), catalog={"document_id": doc, "document_version": label})


def writer(embedder=None, cfg=None):
    return PgIndexWriter(INDEXER, embedder or HashEmbedding(), cfg or embedding_config())


def engine(cfg=None, embedder=None):
    reader = PgIndexReader(RETRIEVER)
    return SearchEngine(reader, embedder or HashEmbedding(), cfg or embedding_config()), reader


def rows_of(document_id):
    import psycopg

    with psycopg.connect(INDEXER) as conn:
        return conn.execute("SELECT document_version, metadata->>'fingerprint', count(*) FROM rag.rag_knowledge_chunks "
                            "WHERE document_id = %s GROUP BY 1, 2 ORDER BY 1", (document_id,)).fetchall()


def insert_private(version, policy_id, owner_id):
    """Private rows written through the offline writer (same path as `python -m life_agent.corpus --private-fixture`)."""
    private = dataclasses.replace(version, access_scope="PRIVATE_POLICY", policy_id=policy_id, owner_customer_id=owner_id)
    return index_version(private, writer())


# ---------------------------------------------------------------------------------------------- scope

def test_same_content_other_version_is_never_returned(documents):
    v1 = make_version(documents)
    v2 = make_version(documents, document_id=v1.document_id, label="fixture-v2")
    for v in (v1, v2):
        index_version(v, writer())
    eng, reader = engine()
    try:
        result = contracts.validate("RetrievalResult", eng.search("quyền lợi nằm viện thời gian chờ", scope_of(v1),
                                                                  search_config()))
    finally:
        reader.close()
    assert result["status"] == "OK" and eng.last_trace["keyword"] and eng.last_trace["vector"]
    assert {e["document_version"] for e in result["evidence"]} == {"fixture-v1"}  # newer version does not replace it
    # Ranking ties vary with fixture IDs. The invariant is scope, plus explicit missing when a target hits the cap.
    assert (any(e["location"]["clause"] == "Điều 4. Loại trừ" for e in result["evidence"])
            or any(m["code"] == "EXPANSION_CAP_REACHED" and m.get("reference") == "Điều 4"
                   for m in result["missing"]))


def test_scope_filter_applies_before_candidate_caps(documents):
    granted = make_version(documents)
    others = [make_version(documents) for _ in range(3)]
    for v in [granted, *others]:
        index_version(v, writer())
    eng, reader = engine()
    try:
        result = eng.search("thời gian chờ", scope_of(granted), search_config(keyword_candidates=1, vector_candidates=1))
    finally:
        reader.close()
    assert result["status"] == "OK"
    assert {e["document_id"] for e in result["evidence"]} == {granted.document_id}


def test_product_filter_uses_only_granted_index_versions_before_candidate_caps(documents):
    hosp = make_version(documents, label="current")
    accident = make_version(documents, label="current")
    accident = dataclasses.replace(accident, product={**accident.product, "code": "HoVeXanh"})
    prior = make_version(documents, document_id=hosp.document_id, label="previous")
    prior = dataclasses.replace(prior, product={**prior.product, "code": "LaChanXanh"})
    for version in (hosp, accident, prior):
        index_version(version, writer())
    eng, reader = engine()
    scope = scope_of(hosp, accident)
    config = search_config(keyword_candidates=1, vector_candidates=1, fused_candidates=2, max_evidence=2)
    try:
        comparison = contracts.validate("RetrievalResult", eng.search(
            "thời gian chờ", scope, config, product_codes=("DuPhongXanh", "HoVeXanh")))
        denied_version = contracts.validate("RetrievalResult", eng.search(
            "thời gian chờ", scope, config, product_codes=("LaChanXanh",)))
    finally:
        reader.close()

    assert [(e["product_code"], e["document_id"], e["document_version"]) for e in comparison["evidence"]] == [
        ("DuPhongXanh", hosp.document_id, "current"), ("HoVeXanh", accident.document_id, "current"),
    ]
    assert denied_version["status"] == "NO_SOURCE" and denied_version["evidence"] == []


def test_private_pairs_are_checked_with_policy(documents):
    shared_doc = str(uuid.uuid4())
    documents.append(shared_doc)
    mine = make_version(documents, document_id=shared_doc)
    insert_private(mine, policy_a := str(uuid.uuid4()), str(uuid.uuid4()))
    insert_private(make_version(documents, document_id=shared_doc, label="fixture-other"), str(uuid.uuid4()),
                   str(uuid.uuid4()))
    scope = scope_of(mine, kind="PRIVATE")
    scope["policy_number"] = "SYN-POLICY-A"
    scope["documents"][0]["policy_id"] = policy_a
    wrong = json.loads(json.dumps(scope))
    wrong["documents"][0]["policy_id"] = str(uuid.uuid4())  # same document/version, another policy
    eng, reader = engine()
    try:
        ok = contracts.validate("RetrievalResult", eng.search("thời gian chờ", scope, search_config(),
                                                               product_codes=("LaChanXanh",)))
        other = eng.search("thời gian chờ", wrong, search_config())
    finally:
        reader.close()
    assert ok["status"] == "OK" and {e["document_version"] for e in ok["evidence"]} == {"fixture-v1"}
    assert all("product_code" not in e for e in ok["evidence"])
    assert other["status"] == "ERROR"  # nothing indexed for that pair: never falls back to another policy's rows


def test_synthetic_contract_indexed_by_writer_is_found_only_with_its_policy(documents):
    from life_agent.corpus import SYNTHETIC_FIXTURE, prepare_private_fixture

    version = prepare_private_fixture(SYNTHETIC_FIXTURE, corpus_config())
    documents.append(version.document_id)
    receipt = index_version(version, writer())
    assert receipt.chunks_written > 0 and index_version(version, writer()).skipped
    import psycopg

    with psycopg.connect(INDEXER) as conn:
        rows = conn.execute("SELECT DISTINCT access_scope, policy_id::text, owner_customer_id::text, page_number "
                            "FROM rag.rag_knowledge_chunks WHERE document_id = %s", (version.document_id,)).fetchall()
    assert rows == [("PRIVATE_POLICY", version.policy_id, version.owner_customer_id, None)]
    scope = scope_of(version, kind="PRIVATE")
    scope["policy_number"] = "SYN-POL-2024-0001"
    scope["documents"][0]["policy_id"] = version.policy_id
    public = scope_of(version)  # same pair asked as Public: never matches Private rows
    foreign = json.loads(json.dumps(scope))
    foreign["documents"][0]["policy_id"] = str(uuid.uuid4())
    eng, reader = engine()
    try:
        ok = contracts.validate("RetrievalResult", eng.search("hạn mức nội trú DEMO-TITAN", scope, search_config()))
        as_public = eng.search("hạn mức nội trú DEMO-TITAN", public, search_config())
        other = eng.search("hạn mức nội trú DEMO-TITAN", foreign, search_config())
    finally:
        reader.close()
    assert ok["status"] == "OK" and {e["location"].get("anchor") for e in ok["evidence"]} & {"syn-benefits"}
    assert all("pages" not in e["location"] for e in ok["evidence"])
    assert as_public["evidence"] == [] and other["evidence"] == []


# ---------------------------------------------------------------------------------------------- roles

def test_retrieval_role_only_reads_rag():
    import psycopg

    with psycopg.connect(RETRIEVER) as conn:
        conn.execute("SELECT count(*) FROM rag.rag_knowledge_chunks").fetchone()
        for sql in ("DELETE FROM rag.rag_knowledge_chunks WHERE false", "SELECT 1 FROM business.users LIMIT 1"):
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                conn.execute(sql)
            conn.rollback()


# ---------------------------------------------------------------------------------------------- indexing

def test_index_write_is_atomic_and_deduplicated(documents):
    version = make_version(documents)
    first = index_version(version, writer())
    assert not first.skipped and rows_of(version.document_id)[0][2] == first.chunks_written
    assert index_version(version, writer()).skipped  # same checksum/dataset/config/model: not loaded twice
    changed = dataclasses.replace(version, dataset_version="test-dataset-2",
                                  corpus_config=dataclasses.replace(version.corpus_config, dataset_version="test-dataset-2"))
    with pytest.raises(Exception):
        index_version(changed, writer(HashEmbedding(fail_with="UNAVAILABLE")))
    assert rows_of(version.document_id) == [("fixture-v1", first.fingerprint, first.chunks_written)]
    broken = resolve_refs(build_chunks(changed)).chunks
    broken[-1].pages = [0]  # violates chunk_page_valid in the middle of the insert
    with pytest.raises(Exception):
        writer().write_version(changed, broken)
    assert rows_of(version.document_id) == [("fixture-v1", first.fingerprint, first.chunks_written)]  # no partial
    second = index_version(changed, writer())
    assert rows_of(version.document_id) == [("fixture-v1", second.fingerprint, second.chunks_written)]


def test_embedding_identity_mismatch_writes_nothing(documents):
    version = make_version(documents)
    with pytest.raises(CorpusError):
        index_version(version, writer(HashEmbedding(identity_override={"model_version": "2"})))
    assert rows_of(version.document_id) == []


def test_index_in_another_vector_space_is_refused_at_search(documents):
    version = make_version(documents)
    index_version(version, writer(cfg=embedding_config("fake-hash-64.other")))
    eng, reader = engine()
    try:
        result = eng.search("thời gian chờ", scope_of(version), search_config())
    finally:
        reader.close()
    assert result["error"]["code"] == "EMBEDDING_INCOMPATIBLE"


def test_same_config_id_with_changed_model_is_refused_and_reindexed(documents):
    version = make_version(documents)
    first = index_version(version, writer())
    changed = dataclasses.replace(embedding_config(), model_version="2")
    eng, reader = engine(cfg=changed)
    try:
        result = eng.search("thời gian chờ", scope_of(version), search_config())
    finally:
        reader.close()
    assert result["status"] == "ERROR" and result["error"]["code"] == "EMBEDDING_INCOMPATIBLE"
    second = index_version(version, writer(cfg=changed))
    assert not second.skipped and second.fingerprint != first.fingerprint
    eng, reader = engine(cfg=changed)
    try:
        assert eng.search("thời gian chờ", scope_of(version), search_config())["status"] == "OK"
    finally:
        reader.close()


def test_embedding_outage_uses_keyword_only_on_real_sql(documents):
    version = make_version(documents)
    index_version(version, writer())
    eng, reader = engine(embedder=HashEmbedding(fail_with="TIMEOUT"))
    try:
        result = eng.search("thời gian chờ", scope_of(version), search_config())
    finally:
        reader.close()
    assert result["status"] == "OK" and result["degraded"] is True and eng.last_trace["vector"] == []


def test_fts_normalization_executes_and_reduces_long_chunk_bias(documents):
    from life_agent.corpus import Block
    from life_agent.retrieval import ScopePair

    base = make_version(documents, child_target_chars=1800, child_max_chars=2400, child_min_chars=20, parent_max_chars=4000)
    blocks = [
        Block("heading", "Điều 1. Bảng tóm tắt", [1], "syn-short", level=3),
        Block("paragraph", "Người thụ hưởng và phí định kỳ.", [1], "syn-short"),
        Block("heading", "Điều 2. Diễn giải chung dài", [2], "syn-long", level=3),
        Block("paragraph", ("Quy định phí định kỳ. " + "Nội dung bổ sung không liên quan. " * 18) * 2 + " Phí.",
              [2], "syn-long"),
    ]
    version = dataclasses.replace(base, blocks=blocks, source_issues=[])
    index_version(version, writer())
    reader = PgIndexReader(RETRIEVER)
    pairs = [ScopePair(version.document_id, version.document_version, None)]
    try:
        ranked_raw = reader.keyword("phí định kỳ người thụ hưởng", pairs, "PUBLIC", search_config(fts_normalization=0))
        ranked_norm = reader.keyword("phí định kỳ người thụ hưởng", pairs, "PUBLIC", search_config(fts_normalization=1))
        fetched = reader.rows(list(dict.fromkeys(ranked_raw + ranked_norm)), pairs, "PUBLIC")
    finally:
        reader.close()
    assert [fetched[i].metadata["section_key"] for i in ranked_raw[:2]] == ["dieu-2", "dieu-1"]
    assert [fetched[i].metadata["section_key"] for i in ranked_norm[:2]] == ["dieu-1", "dieu-2"]
