// Agent PROPOSE_TICKET → Customer draft → confirm → Staff ticket (I07). Runs in Docker core-tests with isolated
// synthetic rows; never resets shared data:
//   docker compose --profile tests run --rm core-tests node --test test/agent-ticket-proposal.test.cjs
require('reflect-metadata');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { PrismaClient } = require('../dist/generated/prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { AgentRunService } = require('../dist/agent/services/agent-run.service');
const { loadPublicManifestEntries } = require('../dist/agent/services/agent-access.service');
const { TicketDraftService } = require('../dist/tickets/services/ticket-draft.service');
const { TicketService } = require('../dist/tickets/services/ticket.service');
const { TicketCursorService } = require('../dist/tickets/services/ticket-cursor.service');
const { TicketEventService } = require('../dist/tickets/services/ticket-event.service');
const { CustomerTicketController } = require('../dist/tickets/controllers/customer-ticket.controller');
const { StaffTicketController } = require('../dist/tickets/controllers/staff-ticket.controller');
const proposal = require('../dist/tickets/agent-ticket-proposal');
const { projectHandoffSources } = require('../dist/tickets/services/ticket-handoff-sources');
const { createConversationTestApp } = require('./support/conversation-test.module.cjs');
process.env.NODE_ENV = 'test'; process.env.CORS_ORIGINS = 'http://localhost:8080';
const runId = `i07-agent-${randomUUID()}`, userIds = [], products = [];
const hash = value => createHash('sha256').update(value).digest('hex');
const client = (role, path) => new PrismaClient({ adapter: new PrismaPg({ host: process.env.PGHOST,
  database: process.env.I01_TEST_DATABASE, user: role, password: readFileSync(path, 'utf8').trim(), max: 8 }) });
const admin = client('admin_runtime', '/credentials/admin/password'), core = client('core_runtime', '/credentials/core/password');
const owned = '/api/v1/customers/me/conversations';
let app, base;

const summary = refs => ({
  request: 'Khách cần nhân viên kiểm tra hồ sơ nằm viện của hợp đồng synthetic.',
  context: 'Hợp đồng synthetic; quyền lợi trợ cấp nằm viện.',
  customer_statements: ['Khách cho biết đã nằm viện 3 ngày.'],
  verified_findings: [{ text: 'Trợ cấp nằm viện tính theo mỗi ngày nằm viện.', source_refs: refs }],
  attempted_steps: ['Tra quy tắc sản phẩm.'],
  pending_issues: ['Chưa có hồ sơ y tế để đối chiếu.'],
});

test('Ticket source projection independently checks exact Private policy catalog access', async () => {
  const actorId = randomUUID(), policyId = randomUUID(), revokedPolicy = randomUUID();
  const version = (policy, current) => ({ id: randomUUID(), documentId: randomUUID(), versionNumber: 'v1',
    document: { accessScope: 'PRIVATE_POLICY', policyId: policy, currentVersion: current } });
  const authorized = version(policyId, 'v2'), unbound = version(policyId, 'v1'), revoked = version(revokedPolicy, 'v1');
  const versions = [authorized, unbound, revoked];
  const sources = versions.map((row, index) => ({ ref: `evidence:${index}`, kind: 'DOCUMENT', verifiedByCore: true,
    documentId: row.documentId, versionId: row.id }));
  const handoff = { summary: summary(sources.map(source => source.ref)), sources };
  const calls = [];
  const tx = { documentVersion: { findMany: async ({ where }) => {
    assert.equal(where.isActive, true);
    assert.deepEqual(where.OR, versions.map(row => ({ id: row.id, documentId: row.documentId })));
    return versions;
  } } };
  const policies = { citationCatalog: async (_, actor, role, policy) => {
    calls.push([actor, role, policy]);
    if (policy === revokedPolicy) throw new (require('@nestjs/common').NotFoundException)();
    return { items: [{ documentId: authorized.documentId, versionId: authorized.id, accessScope: 'PRIVATE_POLICY' }] };
  } };
  const view = await projectHandoffSources(tx, policies, actorId, 'STAFF', handoff);
  assert.deepEqual(view, { ...handoff, sources: [sources[0]] });
  assert.deepEqual(calls, [[actorId, 'STAFF', policyId], [actorId, 'STAFF', revokedPolicy]]);
});

// ---------------------------------------------------------------------------------------------- pure functions

test('projection keeps title/description bounded and never invents content', () => {
  const long = { ...summary(['evidence:E1']), request: 'Yêu cầu '.repeat(80) };
  const { title, description } = proposal.projectProposal(long);
  assert.ok(Array.from(title).length <= 255 && title.endsWith('…'));
  assert.ok(description.startsWith('Yêu cầu') && description.includes('Bối cảnh:') && description.includes('- Chưa có hồ sơ y tế'));
  const bare = proposal.projectProposal({ ...summary([]), context: '', pending_issues: [] });
  assert.equal(bare.description, bare.title);
  assert.equal(proposal.projectProposal({ ...summary([]), request: ' \n\t ' }), null);
});

test('only evidence Core validated in the same RESULT backs a finding; core refs stay marked unverified', () => {
  const evidence = new Map([['E1', { documentId: randomUUID(), versionId: randomUUID(), title: 'Terms', documentType: 'TERMS',
    page: 4, pageVerified: true, clause: null, anchor: null }]]);
  const sources = proposal.resolveHandoffSources(summary(['evidence:E1', 'core:op-1', 'evidence:E1']), evidence);
  assert.deepEqual(sources.map(s => [s.ref, s.kind, s.verifiedByCore]), [['evidence:E1', 'DOCUMENT', true], ['core:op-1', 'CORE_RESULT', false]]);
  assert.equal(proposal.resolveHandoffSources(summary(['evidence:E2']), evidence), null); // not cited/validated
  assert.equal(proposal.resolveHandoffSources(summary(['message:m1']), evidence), null); // customer text is never verified
  const payload = proposal.buildHandoffPayload('run-1', summary(['evidence:E1']), sources.slice(0, 1));
  assert.deepEqual(proposal.readHandoffPayload(JSON.parse(JSON.stringify(payload))), payload);
  assert.equal(proposal.readHandoffPayload({ ...payload, sources: [{ ref: 'evidence:E1', kind: 'DOCUMENT', verifiedByCore: false }] }), null);
  assert.equal(proposal.handoffView(payload).sources[0].anchor, undefined); // browser projection is allowlisted
  const { pageVerified, ...unpinnedSource } = sources[0];
  assert.equal(pageVerified, true);
  const legacy = { ...payload, sources: [unpinnedSource] };
  assert.equal(proposal.handoffView(proposal.readHandoffPayload(legacy)).sources[0].page, null);
});

test('a Ticket source requires exact PDF identity before verifying the page', async () => {
  const [entry] = loadPublicManifestEntries();
  const id = randomUUID();
  const citation = { evidence_id: 'E1', document_id: entry.ragDocumentId, document_version: entry.ragVersion,
    title: 'Agent label', document_type: 'TERMS', location: { pages: [1] } };
  const agent = new AgentRunService(null, null, null);
  const check = async (versionNumber, checksumSha256, citations = [citation]) => {
    const evidence = new Map();
    const result = await agent.resolveAndVerifyCitations({ insurancePolicy: { findMany: async () => [] },
      document: { findMany: async () => [{ id: entry.businessDocumentId, title: 'Core label', product: { isActive: true },
        current: { id, versionNumber, checksumSha256, isActive: true } }] },
    }, { channelType: 'CUSTOMER_SUPPORT', targetCustomerId: 'fixture' }, citations, evidence);
    return { ...result, evidence };
  };

  const exact = await check(entry.ragVersion, entry.sourceSha256);
  assert.deepEqual(exact.evidence.get('E1'), { documentId: entry.businessDocumentId, versionId: id, title: 'Core label',
    documentType: 'TERMS', page: 1, pageVerified: true, clause: null, anchor: null });

  const outOfBounds = await check(entry.ragVersion, entry.sourceSha256, [
    { ...citation, location: { pages: [1, entry.sourcePageCount + 1] } },
  ]);
  assert.deepEqual([outOfBounds.evidence.get('E1').page, outOfBounds.evidence.get('E1').pageVerified], [null, false]);

  const legacy = await check('public-text-v3', '0'.repeat(64));
  assert.equal(legacy.mappedCitations.length, 1);
  assert.equal(legacy.evidence.size, 0);

  const legacyDirect = await check('public-text-v3', '0'.repeat(64), [
    { ...citation, document_id: entry.businessDocumentId, document_version: 'public-text-v3' },
  ]);
  assert.deepEqual([legacyDirect.evidence.get('E1').page, legacyDirect.evidence.get('E1').pageVerified], [null, false]);

  const differentPdf = await check(entry.ragVersion, '0'.repeat(64));
  assert.deepEqual([differentPdf.mappedCitations.length, differentPdf.evidence.size], [0, 0]);
});

// ---------------------------------------------------------------------------------------------- end-to-end in Core

async function actor(role) {
  const id = randomUUID(), token = randomBytes(32).toString('hex'), csrf = randomBytes(32).toString('hex');
  await admin.user.create({ data: { id, role, accountCode: `${role === 'STAFF' ? 'STF' : 'CUS'}-${BigInt('0x' + id.replaceAll('-', '')).toString().slice(0, 22)}`,
    email: `${id}@synthetic.invalid`, passwordHash: 'synthetic-proposal-fixture-not-for-login',
    ...(role === 'STAFF' ? { staffProfile: { create: { fullName: 'Synthetic Proposal Staff' } } }
      : { customerProfile: { create: { fullName: 'Synthetic Proposal Customer' } } }) } });
  userIds.push(id);
  await admin.authSession.create({ data: { userId: id, tokenHash: hash(token), csrfTokenHash: hash(csrf), expiresAt: new Date(Date.now() + 3600000) } });
  return { id, cookie: `li_session=${token}; li_csrf=${csrf}`, csrf };
}
async function api(who, method, path, body, expected = 200) {
  const headers = { Cookie: who.cookie, Origin: 'http://localhost:8080' };
  if (method !== 'GET') Object.assign(headers, { 'Content-Type': 'application/json', 'X-Auth-Request': '1', 'X-CSRF-Token': who.csrf });
  const response = await fetch(base + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(15000) });
  const json = await response.json();
  assert.equal(response.status, expected, `Unexpected ${response.status} on ${method} ${path}: ${JSON.stringify(json)}`);
  return json;
}
async function claimedRun(conversationId, notId = null) {
  for (let tries = 0; tries < 80; tries++) {
    const run = await admin.agentRun.findFirst({ where: { conversationId, ...(notId ? { id: { not: notId } } : {}) }, orderBy: { createdAt: 'desc' } });
    if (run?.currentAttemptId) return run;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  assert.fail('The Customer AI run was not claimed.');
}
const resultEvent = (run, citations, actions, message = 'Em đề xuất tạo yêu cầu hỗ trợ để nhân viên kiểm tra.') => ({
  schema_version: 'agent-v1', run_id: run.id, attempt_id: run.currentAttemptId, event_id: randomUUID(), sequence: 1, kind: 'RESULT',
  payload: { result: { response_type: 'ANSWER', message, citations, actions } },
});

before(async () => {
  app = await createConversationTestApp(core, {
    copilot: { dispatchRun: async () => ({ outcome: 'ACCEPTED' }), revokeAttempt: async () => null },
    extra: { controllers: [CustomerTicketController, StaffTicketController],
      providers: [TicketDraftService, TicketService, TicketCursorService, TicketEventService] },
  });
  base = await app.getUrl();
});
after(async () => {
  await app?.close();
  try {
    const convIds = (await admin.conversation.findMany({ where: { customerId: { in: userIds } }, select: { id: true } })).map(c => c.id);
    const msgIds = (await admin.message.findMany({ where: { conversationId: { in: convIds } }, select: { id: true } })).map(m => m.id);
    const tickets = (await admin.supportTicket.findMany({ where: { customerId: { in: userIds } }, select: { id: true } })).map(t => t.id);
    const drafts = (await admin.ticketDraft.findMany({ where: { customerId: { in: userIds } }, select: { id: true } })).map(d => d.id);
    const docs = (await admin.document.findMany({ where: { productId: { in: products } }, select: { id: true } })).map(d => d.id);
    await admin.$transaction(async tx => {
      await tx.auditLog.deleteMany({ where: { OR: [{ actorId: { in: userIds } }, { targetId: { in: [...msgIds, ...tickets, ...drafts] } }] } });
      await tx.outboxEvent.deleteMany({ where: { aggregateId: { in: [...convIds, ...tickets] } } });
      await tx.notification.deleteMany({ where: { OR: [{ conversationId: { in: convIds } }, { ticketId: { in: tickets } }] } });
      await tx.supportTicket.deleteMany({ where: { id: { in: tickets } } });
      await tx.ticketDraft.deleteMany({ where: { id: { in: drafts } } });
      await tx.conversationCommandReceipt.deleteMany({ where: { actorId: { in: userIds } } });
      await tx.agentRunEvent.deleteMany({ where: { run: { conversationId: { in: convIds } } } });
      await tx.agentRun.updateMany({ where: { conversationId: { in: convIds } }, data: { currentAttemptId: null } });
      await tx.agentAttempt.deleteMany({ where: { run: { conversationId: { in: convIds } } } });
      await tx.agentRun.deleteMany({ where: { conversationId: { in: convIds } } });
      await tx.message.deleteMany({ where: { conversationId: { in: convIds } } });
      await tx.conversation.deleteMany({ where: { id: { in: convIds } } });
      await tx.document.updateMany({ where: { id: { in: docs } }, data: { currentVersion: null } });
      await tx.documentVersion.deleteMany({ where: { documentId: { in: docs } } });
      await tx.document.deleteMany({ where: { id: { in: docs } } });
      await tx.insuranceProduct.deleteMany({ where: { id: { in: products } } });
      await tx.rateLimitBucket.deleteMany({ where: { clientToken: { in: userIds.map(hash) } } });
      await tx.authSession.deleteMany({ where: { userId: { in: userIds } } });
      await tx.staffAssignment.deleteMany({ where: { customerId: { in: userIds } } });
      await tx.customerProfile.deleteMany({ where: { userId: { in: userIds } } });
      await tx.staffProfile.deleteMany({ where: { userId: { in: userIds } } });
      await tx.user.deleteMany({ where: { id: { in: userIds } } });
    }, { timeout: 20000 });
  } finally { await Promise.all([core.$disconnect(), admin.$disconnect()]); }
});

test('an Agent ticket proposal becomes a draft the Customer confirms and the assigned Staff reads with its sources', async () => {
  const staff = await actor('STAFF'), customer = await actor('CUSTOMER');
  await admin.staffAssignment.create({ data: { customerId: customer.id, staffId: staff.id, operatorId: runId } });
  const product = await admin.insuranceProduct.create({ data: { productCode: 'AP-' + randomUUID(), name: 'Synthetic proposal product' } });
  products.push(product.id);
  const doc = await admin.document.create({ data: { title: 'Synthetic public terms', accessScope: 'PUBLIC', productId: product.id } });
  const version = await admin.documentVersion.create({ data: { documentId: doc.id, versionNumber: '1.0',
    storageBucket: 'synthetic-tests', storageObjectKey: `not-uploaded/${randomUUID()}.pdf`, checksumSha256: '0'.repeat(64) } });
  await admin.document.update({ where: { id: doc.id }, data: { currentVersion: version.versionNumber } });

  const id = (await api(customer, 'POST', owned, { kind: 'AI', clientRequestId: randomUUID() }, 201)).conversation.id;
  await api(customer, 'POST', `${owned}/${id}/messages`, { content: 'Tôi nằm viện 3 ngày, nhờ nhân viên kiểm tra.', expectedVersion: 0, clientMessageId: randomUUID() }, 201);
  const run = await claimedRun(id);
  const citation = { evidence_id: 'op-1-E1', document_id: doc.id, document_version: version.versionNumber, document_type: 'TERMS',
    title: 'Agent label', location: { pages: [4] } };
  const followUp = { ...summary([]), request: 'Nhờ hướng dẫn bổ sung chứng từ.', verified_findings: [] };
  const event = resultEvent(run, [citation], [
    { type: 'PROPOSE_TICKET', summary: summary(['evidence:op-1-E1', 'core:op-2']) },
    { type: 'PROPOSE_TICKET', summary: followUp },
  ]);
  const agent = app.get(AgentRunService);
  const simultaneous = await Promise.all([agent.applyEvent(event), agent.applyEvent(event)]);
  assert.deepEqual(simultaneous.map(ack => ack.body.outcome).sort(), ['ACCEPTED', 'DUPLICATE']);

  const drafts = await admin.ticketDraft.findMany({ where: { conversationId: id }, orderBy: { sourceActionIndex: 'asc' } });
  assert.equal(drafts.length, 2);
  const [draft, otherDraft] = drafts;
  const message = await admin.message.findFirstOrThrow({ where: { conversationId: id, senderType: 'AI_AGENT' } });
  assert.deepEqual([draft.sourceEventId, draft.sourceActionIndex, draft.sourceMessageId, draft.state, draft.customerId],
    [event.event_id, 0, message.id, 'DRAFT', customer.id]);
  assert.equal(draft.title, summary([]).request);
  assert.deepEqual([otherDraft.sourceActionIndex, otherDraft.sourceMessageId, otherDraft.title], [1, message.id, followUp.request]);
  assert.ok(draft.expiresAt > new Date());

  const page = await api(customer, 'GET', `${owned}/${id}/messages?limit=20`);
  const aiItem = page.items.find(item => item.senderType === 'AI_AGENT');
  assert.deepEqual(aiItem.ticketDrafts.map(item => [item.id, item.state]), [[draft.id, 'DRAFT'], [otherDraft.id, 'DRAFT']]);
  assert.ok(page.items.filter(item => item.senderType !== 'AI_AGENT').every(item => !item.ticketDrafts?.length));

  const review = await api(customer, 'GET', `/api/v1/customers/me/conversations/${id}/ticket-drafts/${draft.id}`);
  assert.equal(review.draft.origin, 'AGENT');
  assert.deepEqual(review.draft.handoff.summary, summary(['evidence:op-1-E1', 'core:op-2']));
  const [documentSource, coreSource] = review.draft.handoff.sources;
  assert.equal(documentSource.ref, 'evidence:op-1-E1');
  assert.equal(documentSource.kind, 'DOCUMENT');
  assert.equal(documentSource.verifiedByCore, true);
  assert.equal(documentSource.title, 'Synthetic public terms');
  assert.equal(documentSource.documentType, 'TERMS');
  assert.deepEqual([documentSource.documentId, documentSource.versionId], [doc.id, version.id]);
  assert.deepEqual([documentSource.page, documentSource.pageVerified], [null, false]);
  assert.deepEqual(coreSource, { ref: 'core:op-2', kind: 'CORE_RESULT', verifiedByCore: false });
  const edited = await api(customer, 'PUT', `/api/v1/customers/me/conversations/${id}/ticket-drafts/${draft.id}`,
    { expectedVersion: 1, title: 'Kiểm tra hồ sơ nằm viện', description: 'Nhờ nhân viên kiểm tra giúp.', policyId: null });
  assert.equal(edited.draft.version, 2);
  assert.deepEqual(edited.draft.handoff, review.draft.handoff); // the Customer edits title/description/policy only

  const receipt = await api(customer, 'POST', '/api/v1/customers/me/tickets', { clientRequestId: randomUUID(), draftId: draft.id,
    expectedDraftVersion: 2, confirmation: { confirmed: true, textVersion: 'ticket-v1' } });
  assert.equal(receipt.ticket.status, 'OPEN');
  const stored = await admin.supportTicket.findUniqueOrThrow({ where: { id: receipt.ticket.id } });
  assert.deepEqual([stored.assignedStaffId, stored.sourceDraftId, stored.title], [staff.id, draft.id, 'Kiểm tra hồ sơ nằm viện']);

  const { ticket } = await api(staff, 'GET', `/api/v1/staff/tickets/${receipt.ticket.id}`);
  assert.equal(ticket.confirmationSource, 'CUSTOMER_CONFIRMED');
  assert.equal(ticket.confirmedContent.description, 'Nhờ nhân viên kiểm tra giúp.');
  assert.deepEqual(ticket.confirmedContent.handoff, review.draft.handoff);
  const own = await api(customer, 'GET', `/api/v1/customers/me/tickets/${receipt.ticket.id}`);
  assert.deepEqual(own.ticket.confirmedContent.handoff, review.draft.handoff);

  const after = await api(customer, 'GET', `${owned}/${id}/messages?limit=20`);
  assert.deepEqual(after.items.find(item => item.senderType === 'AI_AGENT').ticketDrafts.map(item => item.state), ['CONFIRMED', 'DRAFT']);

  // Neither the ambiguous evidence ref nor the blank request warrants a draft. The answer is still delivered.
  await api(customer, 'POST', `${owned}/${id}/messages`, { content: 'Còn câu hỏi khác.', expectedVersion: 0, clientMessageId: randomUUID() }, 201);
  const second = await claimedRun(id, run.id);
  const [unmapped] = loadPublicManifestEntries();
  const shadowed = { ...citation, document_id: unmapped.ragDocumentId, document_version: unmapped.ragVersion };
  const unverified = resultEvent(second, [citation, shadowed], [
    { type: 'PROPOSE_TICKET', summary: summary(['evidence:op-1-E1']) },
    { type: 'PROPOSE_TICKET', summary: { ...followUp, request: ' \n\t ' } },
  ], 'Câu trả lời thứ hai.');
  assert.equal((await agent.applyEvent(unverified)).body.outcome, 'ACCEPTED');
  assert.equal(await admin.ticketDraft.count({ where: { conversationId: id } }), 2);
  assert.equal((await admin.agentRun.findUniqueOrThrow({ where: { id: second.id } })).status, 'COMPLETED');
  const last = (await api(customer, 'GET', `${owned}/${id}/messages?limit=20`)).items.at(-1);
  assert.equal(last.content, 'Câu trả lời thứ hai.');
  assert.ok(!last.ticketDrafts?.length);
  assert.equal(last.citations[0].documentId, doc.id);

  await admin.documentVersion.update({ where: { id: version.id }, data: { isActive: false } });
  const afterRevoke = (await api(staff, 'GET', `/api/v1/staff/tickets/${receipt.ticket.id}`)).ticket;
  assert.equal(afterRevoke.confirmationSource, 'CUSTOMER_CONFIRMED');
  assert.deepEqual(afterRevoke.confirmedContent.handoff.summary, review.draft.handoff.summary);
  assert.deepEqual(afterRevoke.confirmedContent.handoff.sources, [coreSource]);

  // Altering the stored summary invalidates the snapshot.
  await admin.supportTicket.update({ where: { id: stored.id }, data: { confirmedContent: {
    ...stored.confirmedContent, handoff: { ...stored.confirmedContent.handoff, summary: { ...summary([]), request: 'Altered' } } } } });
  assert.equal((await api(staff, 'GET', `/api/v1/staff/tickets/${receipt.ticket.id}`)).ticket.confirmationSource, 'LEGACY_UNVERIFIED');
});

test('AgentRunService redacts PII in PROPOSE_TICKET before persisting TicketDraft and handoffPayload', async () => {
  const customer = await actor('CUSTOMER');
  const convId = (await api(customer, 'POST', owned, { kind: 'AI', clientRequestId: randomUUID() }, 201)).conversation.id;
  await api(customer, 'POST', `${owned}/${convId}/messages`,
    { content: 'Nhờ kiểm tra hồ sơ ung thư giai đoạn sớm.', expectedVersion: 0, clientMessageId: randomUUID() }, 201);
  const run = await claimedRun(convId);
  const leaky = {
    request: 'Kiểm tra hồ sơ ung thư giai đoạn sớm hợp đồng DEMO-HTHP-0001, gọi 0901 234 567.',
    context: 'Bên mua Lê Minh Anh, email anh.customer@dev.example.invalid, địa chỉ: Khu mô phỏng A, Thành phố Hồ Chí Minh.',
    customer_statements: ['Khách nêu CCCD 079087001234, ngày sinh: 01/07/1987, STK Vietcombank 0011004567890.'],
    verified_findings: [{ text: 'STBH 800.000.000 đồng; mã giấy tờ: DEMO-CUS-000001.', source_refs: ['core:op-1'] }],
    attempted_steps: ['Tra hợp đồng DEMO-HTHP-0001; bỏ qua mật khẩu: DemoPass!99.'],
    pending_issues: ['Chờ hồ sơ y tế; bỏ qua OTP 482910.'],
  };
  const agent = app.get(AgentRunService);
  const ack = await agent.applyEvent(resultEvent(run, [], [{ type: 'PROPOSE_TICKET', summary: leaky }]));
  assert.equal(ack.body.outcome, 'ACCEPTED');

  const draft = await admin.ticketDraft.findFirstOrThrow({ where: { conversationId: convId } });
  const storedJson = JSON.stringify({ title: draft.title, description: draft.description, handoffPayload: draft.handoffPayload });
  for (const leaked of ['0901 234 567', 'anh.customer@dev.example.invalid', 'Khu mô phỏng A',
    '079087001234', '01/07/1987', '0011004567890', 'DEMO-CUS-000001', 'DemoPass!99', '482910']) {
    assert.ok(!storedJson.includes(leaked), `PII leaked into persisted TicketDraft: ${leaked}`);
  }
  assert.ok(draft.title.includes('[đã ẩn SĐT]') && draft.title.includes('DEMO-HTHP-0001') && draft.title.includes('ung thư giai đoạn sớm'));
  assert.ok(draft.description.includes('Lê Minh Anh') && draft.description.includes('[đã ẩn email]') && draft.description.includes('[đã ẩn địa chỉ]'));

  const review = await api(customer, 'GET', `/api/v1/customers/me/conversations/${convId}/ticket-drafts/${draft.id}`);
  assert.equal(review.draft.handoff.summary.verified_findings[0].source_refs[0], 'core:op-1');
  assert.ok(review.draft.handoff.summary.verified_findings[0].text.includes('800.000.000 đồng'));
  assert.ok(review.draft.handoff.summary.verified_findings[0].text.includes('[đã ẩn giấy tờ]'));

  // Confirming the sanitized draft succeeds with intact payloadHash verification.
  const confirmed = await api(customer, 'POST', '/api/v1/customers/me/tickets', {
    clientRequestId: randomUUID(), draftId: draft.id, expectedDraftVersion: 1,
    confirmation: { confirmed: true, textVersion: 'ticket-v1' },
  });
  assert.equal(confirmed.ticket.status, 'OPEN');
  const ownTicket = await api(customer, 'GET', `/api/v1/customers/me/tickets/${confirmed.ticket.id}`);
  assert.equal(ownTicket.ticket.confirmationSource, 'CUSTOMER_CONFIRMED');
  assert.ok(!JSON.stringify(ownTicket.ticket).includes('079087001234'));
});
