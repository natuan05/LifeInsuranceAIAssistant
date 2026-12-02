require('reflect-metadata');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');
const { AgentApiError } = require('../dist/agent/services/agent-access.service');
const { AgentRunService } = require('../dist/agent/services/agent-run.service');
const { MessageQueryDto } = require('../dist/conversations/dto/message-query.dto');
const { ConversationEventService } = require('../dist/conversations/services/conversation-event.service');
const { ConversationTranscriptService } = require('../dist/conversations/services/conversation-transcript.service');

test('Customer progress and failure invalidate only once per effective stage and never after terminal status', async () => {
  const conversationId = randomUUID();
  const run = { id: randomUUID(), conversationId, conversation: { channelType: 'CUSTOMER_SUPPORT' },
    status: 'RUNNING', progressSequence: 0, progressStage: null };
  const attempt = { id: randomUUID(), runId: run.id, run, state: 'ACCEPTED' };
  const events = [], notices = [];
  const tx = {
    $queryRaw: async () => [],
    agentAttempt: { findUnique: async () => attempt, findUniqueOrThrow: async () => attempt,
      update: async ({ data }) => Object.assign(attempt, data) },
    agentRunEvent: {
      findUnique: async ({ where }) => events.find(row => where.eventId === row.eventId ||
        where.attemptId_sequence?.sequence === row.sequence),
      create: async ({ data }) => events.push(data),
    },
    agentRun: { findUniqueOrThrow: async () => ({ ...run }), update: async ({ data }) => Object.assign(run, data) },
    outboxEvent: { create: async ({ data }) => notices.push(data) },
  };
  const agent = new AgentRunService({ prisma: { $transaction: work => work(tx) } }, {
    authorizeInTx: async () => {
      if (run.status !== 'RUNNING') throw new AgentApiError(403, 'INVALID_ATTEMPT');
      return { channelType: 'CUSTOMER_SUPPORT' };
    },
  }, null);
  agent.claimNext = async () => {};
  const event = (sequence, kind, payload) => ({ schema_version: 'agent-v1', run_id: run.id,
    attempt_id: attempt.id, event_id: randomUUID(), sequence, kind, payload });
  const progress = event(2, 'PROGRESS', { stage: 'LOOKING_UP' });
  const apply = async callback => (await agent.applyEvent(callback)).body.outcome;
  assert.equal(await apply(progress), 'ACCEPTED');
  assert.equal(await apply(progress), 'DUPLICATE');
  assert.equal(await apply(event(1, 'PROGRESS', { stage: 'PREPARING' })), 'ACCEPTED');
  assert.equal(await apply(event(3, 'PROGRESS', { stage: 'LOOKING_UP' })), 'ACCEPTED');
  assert.equal(run.progressStage, 'LOOKING_UP');
  assert.equal(run.progressSequence, 3);
  assert.deepEqual(notices.map(row => row.eventType), ['CUSTOMER_AGENT_RUN_CHANGED']);
  const failure = event(4, 'ERROR', { failure: { code: 'MODEL_ERROR', retryable: true } });
  assert.equal(await apply(failure), 'ACCEPTED');
  assert.equal(await apply(failure), 'DUPLICATE');
  assert.equal(await apply(event(5, 'PROGRESS', { stage: 'COMPOSING' })), 'IGNORED_STALE');
  assert.equal(run.status, 'FAILED');
  assert.deepEqual(notices, Array.from({ length: 2 }, () => ({ aggregateType: 'CONVERSATION',
    aggregateId: conversationId, eventType: 'CUSTOMER_AGENT_RUN_CHANGED', payload: { schemaVersion: 1, runId: run.id } })));
});

test('Customer realtime refresh has an owner-only route with no notification', async () => {
  const customerId = randomUUID(), aggregateId = randomUUID();
  const tx = { conversation: { findUnique: async () => ({ customerId, channelType: 'CUSTOMER_SUPPORT', supportOrigin: 'AI' }) } };
  const service = new ConversationEventService(null, null, { transaction: work => work(tx), lock: async () => {} });
  assert.deepEqual(await service.route({ id: randomUUID(), aggregateId, eventType: 'CUSTOMER_AGENT_RUN_CHANGED' }),
    [{ actorId: customerId, role: 'CUSTOMER', transcript: true, notification: false }]);
});

test('Transcript exposes safe snapshots per Customer message and refreshes only matching old triggers', async () => {
  const conversationId = randomUUID(), owner = randomUUID(), foreign = randomUUID();
  const customerRow = (sequence, status, progressStage, failure) => {
    const id = randomUUID(), createdAt = new Date();
    return { id, sequence, senderType: 'CUSTOMER', content: 'Synthetic message', createdAt, citations: [], readAt: null, sender: null,
      triggerRun: { id: randomUUID(), conversationId, messageId: id, status, progressStage, failure } };
  };
  const first = customerRow(1n, 'FAILED', 'LOOKING_UP', { code: 'MODEL_ERROR', raw: 'PRIVATE_FAILURE_DETAIL' });
  const second = customerRow(2n, 'RUNNING', 'COMPOSING', null), third = customerRow(3n, 'QUEUED', null, null);
  const tx = { message: {
    findMany: async ({ where }) => {
      assert.equal(where.conversationId, conversationId);
      assert.equal(where.audience, 'CUSTOMER_VISIBLE');
      if (!where.id) return [third, second];
      assert.equal(where.senderType, 'CUSTOMER');
      assert.deepEqual(where.id.in, [first.id, foreign]);
      return [first];
    },
  } };
  const service = new ConversationTranscriptService({ read: (_request, _role, work) => work(tx, owner) },
    { requireCustomer: async (_tx, actor, id) => assert.deepEqual([actor, id], [owner, conversationId]) }, null);
  const page = await service.messages({}, 'CUSTOMER', conversationId, { limit: 2, turnMessageIds: `${first.id},${foreign}` });
  const snapshot = (row, more = {}) => ({ id: row.triggerRun.id, messageId: row.id, status: row.triggerRun.status, ...more });
  assert.deepEqual(page.items.map(row => row.agentRun), [snapshot(second, { progressStage: 'COMPOSING' }), snapshot(third)]);
  assert.deepEqual(page.agentTurns, [snapshot(first, { outcome: { code: 'MODEL_ERROR' } })]);
  assert.doesNotMatch(JSON.stringify(page), /PRIVATE_FAILURE_DETAIL/);
});

test('Turn refresh IDs accept at most one hundred UUIDs without affecting cursor validation', () => {
  const ids = Array.from({ length: 101 }, () => randomUUID());
  const check = fields => validateSync(plainToInstance(MessageQueryDto, fields)).map(error => error.property);
  assert.deepEqual(check({ after: 'cursor', turnMessageIds: ids.slice(0, 100).join(',') }), []);
  assert.deepEqual(check({ turnMessageIds: ids.join(',') }), ['turnMessageIds']);
  assert.deepEqual(check({ turnMessageIds: [ids[0], ids[1]] }), ['turnMessageIds']);
  assert.deepEqual(check({ turnMessageIds: `${ids[0]}\n` }), ['turnMessageIds']);
  assert.deepEqual(check({ turnMessageIds: 'unscoped select' }), ['turnMessageIds']);
});
