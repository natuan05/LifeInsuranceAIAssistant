require('reflect-metadata');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { AgentRunService } = require('../dist/agent/services/agent-run.service');
const { loadPublicManifestEntries } = require('../dist/agent/services/agent-access.service');
const { ConversationTranscriptService } = require('../dist/conversations/services/conversation-transcript.service');
const manifest = require('../../../data/public/manifest-manulife-text.json');

const source = manifest.sources.find(row => row.source_relative_path === 'DuPhongXanh/MC-2025-Full-TnC-BW.pdf');
const entries = loadPublicManifestEntries();
const terms = entries.find(row => row.outputMarkdown === source.output_markdown);
const missing = entries.find(row => row !== terms);
const versionId = '94515b74-8423-46c2-8f36-1b97455df30f';
const productId = '2b0c658d-21fd-47c2-a785-0c783603b48a';
const location = { pages: [4, 5], clause: 'Điều 1–3', anchor: 'pdf-page-4' };
const title = 'Điều khoản Dự Phòng Xanh';

function version(versionNumber, checksumSha256 = source.source_sha256, active = true) {
  return { id: versionId, documentId: terms.businessDocumentId, versionNumber, checksumSha256, isActive: active };
}
function doc(current, active = true) {
  return { id: terms.businessDocumentId, title, accessScope: 'PUBLIC', policyId: null, ownerCustomerId: null, productId,
    product: { isActive: active }, currentVersion: current.versionNumber, current, versions: [current] };
}
function citation(entry) {
  return { evidence_id: entry.ragDocumentId, document_id: entry.ragDocumentId, document_version: entry.ragVersion,
    document_type: 'TERMS', title: 'Ignored Agent title', location };
}

test('Customer callback pins the exact original or a named legacy version and keeps the original ordinal', async () => {
  const service = new AgentRunService(null, null, null);
  const resolve = current => service.resolveAndVerifyCitations({
    insurancePolicy: { findMany: async () => [] }, document: { findMany: async () => [doc(current)] },
  }, { channelType: 'CUSTOMER_SUPPORT', targetCustomerId: 'test' }, [citation(missing), citation(terms)]);
  const expected = { documentId: terms.businessDocumentId, versionId, ordinal: 2, sourceLocation: location, page: 4 };
  assert.deepEqual(await resolve(version(terms.ragVersion)), { valid: true, mappedCitations: [expected] });
  for (const legacy of ['public-text-v2', 'public-text-v3']) {
    assert.deepEqual(await resolve(version(legacy, '0'.repeat(64))), { valid: true, mappedCitations: [expected] });
  }
  assert.deepEqual(await resolve(version(terms.ragVersion, '0'.repeat(64))), { valid: true, mappedCitations: [] });
  assert.deepEqual(await resolve(version('unrelated-release')), { valid: true, mappedCitations: [] });
});

test('Authorized transcript keeps full locators and exposes a page link only for the matching current PDF', async () => {
  const service = new ConversationTranscriptService(null, null, null);
  const stored = { documentId: terms.businessDocumentId, versionId, sourceLocation: location, ordinal: 2, page: 4 };
  const read = async (current, active = true, refs = [stored], currentVersion = current.versionNumber) =>
    (await service.citations({ conversation: { findUniqueOrThrow: async () => ({ linkedPolicyId: null }) },
      documentVersion: { findMany: async () => [{ ...current, document: { ...doc(current, active), currentVersion } }] },
    }, 'actor', 'CUSTOMER', 'conversation', [{ id: 'message', citations: refs }])).get('message');
  const visible = { ...stored, label: title };
  const original = version(terms.ragVersion);
  assert.deepEqual(await read(original), [{ ...visible, productId, pageVerified: true }]);
  assert.deepEqual(await read(version('public-text-v3', '0'.repeat(64))), [{ ...visible, pageVerified: false }]);
  assert.deepEqual(await read(version(terms.ragVersion, '0'.repeat(64))), []);
  assert.deepEqual(await read(original, false), []);
  assert.deepEqual(await read(original, true, [stored], 'unrelated-release'), []);
  const outside = { ...stored, page: source.source_page_count + 1, sourceLocation: { pages: [source.source_page_count + 1] } };
  assert.deepEqual(await read(original, true, [outside]), [{ ...outside, label: title, pageVerified: false }]);
  const oldRef = { documentId: terms.businessDocumentId, versionId, page: 4 };
  assert.deepEqual(await read(version('public-text-v2'), true, [oldRef]),
    [{ ...oldRef, ordinal: 1, sourceLocation: null, label: title, pageVerified: false }]);
});
