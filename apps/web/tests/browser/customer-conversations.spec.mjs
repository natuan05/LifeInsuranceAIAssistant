import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
const detail = { id: 'one', subject: 'Synthetic AI question', status: 'AI_ACTIVE', controlVersion: 0, entryType: 'AI', staff: null, allowedActions: { readMessages: true, send: true, requestStaff: true } };
async function setup(page, options = {}) {
  const state = { posts: [], sourceRequests: [], messages: [], sockets: [], turns: new Map(), turnReads: [], sent: [],
    version: 0, staffName: 'Synthetic Staff A', ...options };
  const conversation = state.agentFixture ? { ...detail, id: randomUUID() } : detail;
  state.conversationId = conversation.id;
  await page.routeWebSocket('**/api/v1/realtime', socket => { state.sockets.push(socket); });
  await page.route('**/api/v1/**', async route => {
    const req = route.request(), url = new URL(req.url()); const json = (body, status = 200) => route.fulfill({ json: body, status });
    if (url.pathname.endsWith('/auth/me')) return json({ actor: { id: 'synthetic-customer-test', role: 'CUSTOMER', fullName: 'Synthetic Customer', email: 'customer@synthetic.invalid', accountCode: 'CUS-TEST', passwordChangeRecommended: false }, csrfToken: 'synthetic-csrf' });
    if (url.pathname.endsWith('/chat-support')) return json({ availability: state.unavailable ? 'UNAVAILABLE' : 'AVAILABLE', assignmentVersion: state.version, staff: { fullName: state.staffName }, handoffConsent: { textVersion: 'handoff-v1', scope: 'ENTIRE_CUSTOMER_VISIBLE_CONVERSATION', text: 'Synthetic consent text' } });
    if (url.pathname.endsWith('/read')) return json({ success: true, readAt: '2026-11-16T00:00:00Z' });
    if (url.pathname.startsWith(`/api/v1/customers/me/conversations/${conversation.id}/ticket-drafts/`)) {
      if (req.method() !== 'GET') return json({ code: 'METHOD_NOT_ALLOWED' }, 405);
      const draft = state.drafts?.get(url.pathname.split('/').at(-1));
      return draft ? json({ draft, confirmation: { textVersion: 'ticket-v1', text: 'Synthetic ticket confirmation' } })
        : json({ code: 'NOT_FOUND' }, 404);
    }
    if (url.pathname.startsWith('/api/v1/products/') && url.pathname.endsWith('/view')) {
      state.sourceRequests.push({ path: url.pathname, query: url.search, method: req.method(),
        csrf: req.headers()['x-csrf-token'], body: req.postDataJSON() });
      if (state.sourceUnavailable) return json({ code: 'NOT_FOUND' }, 404);
      return json({ url: new URL(syntheticGrantPath, url).href, expiresAt: new Date(Date.now() + 60_000).toISOString() });
    }
    if (state.agentFixture && url.pathname.endsWith('/conversations/' + conversation.id + '/messages') && req.method() === 'POST') {
      const body = req.postDataJSON();
      state.sent.push(body.content);
      const message = { id: randomUUID(), sequence: String(state.messages.length + 1), clientMessageId: body.clientMessageId,
        senderType: 'CUSTOMER', sender: { displayName: 'Synthetic Customer' }, content: body.content,
        createdAt: '2026-11-16T00:00:00Z', citations: [] };
      state.messages.push(message);
      state.turns.set(message.id, { id: randomUUID(), messageId: message.id, status: 'QUEUED' });
      if (state.holdAcknowledgement) await state.holdAcknowledgement;
      return json({ message, controlVersion: 0 }, 201);
    }
    if (req.method() === 'POST') {
      const body = req.postDataJSON(); state.posts.push(body);
      if (state.conflict) { state.conflict = false; state.version = 1; state.staffName = 'Synthetic Staff B'; return json({ code: 'ROUTING_CHANGED' }, 409); }
      if (state.network) { state.network = false; return route.abort('failed'); }
      return json({ conversation: { ...detail, status: 'PENDING_HANDOFF', allowedActions: { ...detail.allowedActions, requestStaff: false } } }, 201);
    }
    if (url.pathname.endsWith('/read-state')) return json({ readThroughSequence: '0' });
    if (url.pathname.endsWith('/messages')) {
      const after = url.searchParams.get('after');
      const ids = url.searchParams.get('turnMessageIds')?.split(',');
      if (ids) state.turnReads.push(ids);
      return json({
        items: state.messages.filter(message => after === null || Number(message.sequence) > Number(after))
          .map(message => ({ ...message, agentRun: state.turns.get(message.id) })),
        ...(ids ? { agentTurns: ids.flatMap(id => state.turns.has(id) ? [state.turns.get(id)] : []) } : {}),
        pageInfo: { beforeCursor: null, afterCursor: state.messages.at(-1)?.sequence ?? '0', hasMoreBefore: false, hasMoreAfter: false },
      });
    }
    if (url.pathname.endsWith('/conversations/' + conversation.id)) {
      const aiReplyStatus = [...state.turns.values()].at(-1)?.status ?? state.aiReplyStatus;
      return json({ conversation: state.legacy ? { ...conversation, allowedActions: { readMessages: false, send: false, requestStaff: false } } : { ...conversation, aiReplyStatus } });
    }
    if (url.pathname.endsWith('/conversations')) return json({ items: [conversation], pageInfo: { hasMore: false, nextCursor: null } });
    return json({ customer: { fullName: 'Synthetic Customer', accountCode: 'CUS-TEST', email: 'customer@synthetic.invalid', status: 'ACTIVE' }, staff: null, assignmentStatus: 'UNASSIGNED' });
  });
  await page.goto('/customer?conversationId=' + conversation.id);
  await expect(page.getByRole('region', { name: 'Customer conversations', exact: true })).toBeVisible(); return state;
}

const syntheticGrantPath = '/synthetic-public-source.pdf?X-Amz-Signature=fixture&X-Amz-Credential=fixture%2Fscope';
const verifiedSource = { documentId: '10000000-0000-4000-8000-000000000001',
  versionId: '10000000-0000-4000-8000-000000000002', productId: '10000000-0000-4000-8000-000000000003',
  ordinal: 3, page: 4, label: 'Synthetic terms', pageVerified: true, sourceLocation: { pages: [4, 5], clause: 'Điều 3' } };
const sourceMessage = citations => ({ id: 'answer', sequence: '1', senderType: 'AI_AGENT',
  sender: { displayName: 'AI assistant' }, content: 'Synthetic answer [3]',
  createdAt: '2026-11-16T00:00:00Z', citations });

test('Customer opens the selected original page with the exact signed public version', async ({ page, context }) => {
  await context.route('**/synthetic-public-source.pdf?*', route => route.fulfill({ body: 'Synthetic PDF viewer' }));
  const state = await setup(page, { messages: [sourceMessage([verifiedSource])] });
  const transcript = page.getByRole('region', { name: 'Conversation messages', exact: true });
  await expect(transcript.getByText('[3] Synthetic terms', { exact: true })).toBeVisible();
  for (const sourcePage of [5, 4]) {
    const button = transcript.getByRole('button', { name: 'Open Synthetic terms, page ' + sourcePage + ' (new tab)' });
    const [popup] = await Promise.all([page.waitForEvent('popup'), button.click()]);
    const expected = new URL(syntheticGrantPath, page.url());
    expected.hash = 'page=' + sourcePage;
    await expect(popup).toHaveURL(expected.href);
    await popup.close();
  }
  const expectedRequest = { path: '/api/v1/products/10000000-0000-4000-8000-000000000003/documents/10000000-0000-4000-8000-000000000001/versions/10000000-0000-4000-8000-000000000002/view',
    query: '', method: 'POST', csrf: 'synthetic-csrf', body: {} };
  expect(state.sourceRequests).toEqual([expectedRequest, expectedRequest]);
});

test('Customer source without a verified page stays text and a revoked source has no fallback', async ({ page, context }) => {
  const legacy = { documentId: verifiedSource.documentId, versionId: verifiedSource.versionId, label: 'Legacy terms', page: 4 };
  const malformed = { ...verifiedSource, ordinal: 4, label: 'Malformed locator', sourceLocation: { pages: [0, -5, 4.5, '5'] } };
  const state = await setup(page, { messages: [sourceMessage([legacy, verifiedSource, malformed])], sourceUnavailable: true });
  const transcript = page.getByRole('region', { name: 'Conversation messages', exact: true });
  await expect(transcript.getByText('Legacy terms · p. 4')).toBeVisible();
  await expect(transcript.getByText('[4] Malformed locator')).toBeVisible();
  await expect(transcript.getByRole('button', { name: /Open (?:Legacy terms|Malformed locator)/ })).toHaveCount(0);
  await transcript.getByRole('button', { name: 'Open Synthetic terms, page 5 (new tab)' }).click();
  await expect(transcript.getByRole('alert')).toHaveText('Source document is unavailable.');
  await expect.poll(() => context.pages().length).toBe(1);
  expect(state.sourceRequests).toHaveLength(1);
  expect(state.sourceRequests[0].path).toContain('/versions/' + verifiedSource.versionId + '/view');
});

test('Customer can review each active support ticket proposal with shared citations shown once', async ({ page }) => {
  const expiresAt = '2099-11-16T00:30:00Z';
  const first = { id: '10000000-0000-4000-8000-000000000007', state: 'DRAFT', expiresAt };
  const expired = { id: '10000000-0000-4000-8000-000000000009', state: 'EXPIRED', expiresAt: '2026-11-16T00:30:00Z' };
  const confirmed = { id: '10000000-0000-4000-8000-000000000008', state: 'CONFIRMED', expiresAt };
  const superseded = { id: '10000000-0000-4000-8000-000000000005', state: 'SUPERSEDED', expiresAt };
  const second = { id: '10000000-0000-4000-8000-000000000006', state: 'DRAFT', expiresAt };
  const draftResult = (draft, title) => ({ ...draft, title, conversationId: detail.id, version: 1,
    description: 'Synthetic description', policyId: null, policyNumber: null, origin: 'AGENT',
    createdAt: '2026-11-16T00:00:00Z', handoff: { summary: { request: 'Synthetic help', context: '',
      customer_statements: [], verified_findings: [{ text: 'Synthetic finding', source_refs: ['evidence:sample', 'evidence:retired'] }],
      attempted_steps: [], pending_issues: [] }, sources: [{ ref: 'evidence:sample', kind: 'DOCUMENT', verifiedByCore: true,
      title: verifiedSource.label, documentType: 'TERMS', documentId: verifiedSource.documentId, versionId: verifiedSource.versionId,
      page: 5, pageVerified: true, clause: null }] } });
  const otherAnswer = { ...sourceMessage([]), id: 'plain-answer', sequence: '2', content: 'Synthetic policy insurance Ticket wording' };
  await setup(page, {
    drafts: new Map([[first.id, draftResult(first, 'Synthetic first draft')], [second.id, draftResult(second, 'Synthetic second draft')]]),
    messages: [{ ...sourceMessage([verifiedSource]), ticketDrafts: [first, expired, confirmed, superseded, second] }, otherAnswer],
  });
  const transcript = page.getByRole('region', { name: 'Conversation messages', exact: true });
  const answer = transcript.locator('[data-message-id="answer"]');
  await expect(answer.getByText('Synthetic answer [3]', { exact: true })).toHaveCount(1);
  await expect(answer.getByText('Expired', { exact: true })).toBeVisible();
  await expect(answer.getByText('Ticket created', { exact: true })).toBeVisible();
  await expect(answer.getByText('Superseded', { exact: true })).toBeVisible();
  await expect(answer.getByRole('list', { name: 'Sources' })).toHaveCount(1);
  for (const sourcePage of [4, 5]) {
    await expect(answer.getByRole('button', { name: `Open Synthetic terms, page ${sourcePage} (new tab)` })).toHaveCount(1);
  }
  const reviews = transcript.getByRole('button', { name: /Review and confirm/ });
  await expect(reviews).toHaveCount(2);
  const plainAnswer = transcript.locator('[data-message-id="plain-answer"]');
  await expect(plainAnswer.getByText(otherAnswer.content, { exact: true })).toBeVisible();
  await expect(plainAnswer.getByText(/ticket proposal/i)).toHaveCount(0);
  const dialog = page.getByRole('dialog', { name: 'Review support ticket' });
  await reviews.nth(0).click();
  await expect(page).toHaveURL(new RegExp(`ticketDraftId=${first.id}$`));
  await expect(dialog.getByRole('heading', { name: 'Synthetic first draft' })).toBeVisible();
  await expect(dialog.getByText('Synthetic terms · p. 5 · Source unavailable', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await reviews.nth(1).click();
  await expect(page).toHaveURL(new RegExp(`ticketDraftId=${second.id}$`));
  await expect(dialog.getByRole('heading', { name: 'Synthetic second draft' })).toBeVisible();
});

async function queueTwoTurns(page) {
  const state = await setup(page, { agentFixture: true });
  const transcript = page.getByRole('region', { name: 'Conversation messages', exact: true });
  const input = page.getByRole('textbox', { name: 'Message', exact: true });
  const questions = ['Synthetic first question', 'Synthetic second question'];
  for (const question of questions) {
    await input.fill(question);
    await input.press('Enter');
    await expect(transcript.getByText(question, { exact: true })).toBeVisible();
    await expect(input).toHaveValue('');
  }
  await expect.poll(() => state.sockets.length).toBeGreaterThan(0);
  const [first, second] = state.messages;
  const row = message => transcript.locator('[data-message-id="' + message.id + '"]');
  function setTurn(message, update) {
    state.turns.set(message.id, { ...state.turns.get(message.id), ...update });
  }
  function invalidate() {
    state.sockets.at(-1).send(JSON.stringify({ type: 'chat-invalidated', eventId: randomUUID(), conversationId: state.conversationId }));
  }
  return { state, transcript, first, second, row, setTurn, invalidate, questions };
}

test('Customer shows looking up and composing on the running message while another turn waits', async ({ page }) => {
  const { state, first, second, row, setTurn, invalidate, questions } = await queueTwoTurns(page);
  setTurn(first, { status: 'RUNNING', progressStage: 'LOOKING_UP' });
  invalidate();
  await expect(row(first).getByText('AI is looking up information')).toBeVisible();
  await expect(row(second).getByText('AI is waiting to respond')).toBeVisible();
  state.turnReads.length = 0;
  setTurn(first, { progressStage: 'COMPOSING' });
  await expect(row(first).getByText('AI is composing a reply')).toBeVisible({ timeout: 10000 });
  await expect(row(second).getByText('AI is waiting to respond')).toBeVisible();
  expect(state.turnReads.some(ids => ids.includes(first.id) && ids.includes(second.id))).toBe(true);
  expect(state.sent).toEqual(questions);
});

test('Customer keeps a failure on its own message after reconnect, a later answer and reload', async ({ page }) => {
  const { state, transcript, first, second, row, setTurn, invalidate, questions } = await queueTwoTurns(page);
  setTurn(first, { status: 'RUNNING', progressStage: 'LOOKING_UP' });
  invalidate();
  await expect(row(first).getByText('AI is looking up information')).toBeVisible();
  const previousSockets = state.sockets.length;
  await state.sockets.at(-1).close({ code: 1012 });
  setTurn(first, { status: 'FAILED', progressStage: undefined, outcome: { code: 'MODEL_ERROR' } });
  await expect.poll(() => state.sockets.length).toBeGreaterThan(previousSockets);
  state.sockets.at(-1).send(JSON.stringify({ type: 'ready' }));
  const firstFailure = row(first).getByRole('alert').filter({ hasText: 'You can send your question again.' });
  await expect(firstFailure).toBeVisible();
  await expect(row(second).getByRole('alert')).toHaveCount(0);

  setTurn(second, { status: 'COMPLETED' });
  state.messages.push({ ...sourceMessage([]), sequence: '3', content: 'Synthetic committed second answer',
    ticketDrafts: [{ id: randomUUID(), state: 'DRAFT', expiresAt: '2099-11-16T00:30:00Z' }] });
  invalidate();
  await expect(transcript.getByText('Synthetic committed second answer')).toBeVisible();
  await expect(transcript.getByRole('button', { name: 'Review and confirm', exact: true })).toBeVisible();
  await expect(firstFailure).toHaveCount(1);
  await page.reload();
  await expect(firstFailure).toHaveCount(1);
  await expect(transcript.getByText('Synthetic committed second answer')).toHaveCount(1);
  await expect(transcript.getByRole('button', { name: 'Review and confirm', exact: true })).toHaveCount(1);
  await expect(row(second).getByRole('status').filter({ hasText: /AI is / })).toHaveCount(0);
  expect(state.sent).toEqual(questions);
});

test('Customer late send receipt keeps the run state already loaded by realtime', async ({ page }) => {
  let acknowledge;
  const holdAcknowledgement = new Promise(resolve => { acknowledge = resolve; });
  const state = await setup(page, { agentFixture: true, holdAcknowledgement });
  const input = page.getByRole('textbox', { name: 'Message', exact: true });
  const transcript = page.getByRole('region', { name: 'Conversation messages', exact: true });
  try {
    await input.fill('Synthetic delayed acknowledgement');
    await input.press('Enter');
    await expect.poll(() => state.messages.length).toBe(1);
    await expect.poll(() => state.sockets.length).toBeGreaterThan(0);
    const [message] = state.messages;
    state.turns.set(message.id, { ...state.turns.get(message.id), status: 'RUNNING', progressStage: 'LOOKING_UP' });
    state.sockets.at(-1).send(JSON.stringify({ type: 'chat-invalidated', eventId: randomUUID(), conversationId: state.conversationId }));
    await expect(transcript.getByText('AI is looking up information')).toBeVisible();
    acknowledge();
    await expect(page.getByText('Sending / checking result…')).toHaveCount(0);
    await expect(transcript.getByText('AI is looking up information')).toHaveCount(1);
    await expect(transcript.getByText('Synthetic delayed acknowledgement')).toHaveCount(1);
    expect(state.sent).toEqual(['Synthetic delayed acknowledgement']);
  } finally {
    acknowledge();
  }
});

test('AI chat shows reply dots and replaces them with a failure status without a realtime event', async ({ page }) => {
  const state = await setup(page, { aiReplyStatus: 'RUNNING' });
  const transcript = page.getByRole('region', { name: 'Conversation messages', exact: true });
  await expect(transcript.getByText('AI is preparing a reply', { exact: true })).toHaveCount(1);
  state.aiReplyStatus = 'FAILED';
  await expect(transcript.getByText('AI could not answer this message. You can send your question again.')).toBeVisible();
  await expect(transcript.getByText('AI is preparing a reply')).toHaveCount(0);
});
test('handoff cancel/Escape restores focus and never records consent', async ({ page }) => {
  const state = await setup(page); const open = page.getByRole('button', { name: 'Request Staff support', exact: true });
  await open.click(); const dialog = page.getByRole('dialog'); await expect(dialog).toContainText('entire Customer-visible history');
  await expect(dialog).toContainText('does not create a Ticket');
  await page.keyboard.press('Escape'); await expect(dialog).toHaveCount(0); await expect(open).toBeFocused(); expect(state.posts).toHaveLength(0);
});
test('routing conflict refreshes Staff and requires a new explicit confirmation', async ({ page }) => {
  const state = await setup(page, { conflict: true });
  await page.getByRole('button', { name: 'Request Staff support', exact: true }).click();
  await page.getByRole('button', { name: 'Agree and request Staff support', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Synthetic Staff B'); expect(state.posts).toHaveLength(1);
  await page.getByRole('button', { name: 'Agree and request Staff support', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(state.posts[1].expectedAssignmentVersion).toBe(1); expect(state.posts[1].clientRequestId).not.toBe(state.posts[0].clientRequestId);
});
test('unknown create retries same UUID/payload, disables cancellation and does not duplicate intent', async ({ page }) => {
  const state = await setup(page, { network: true }); await page.getByRole('button', { name: 'New AI chat', exact: true }).click();
  await page.getByRole('textbox', { name: 'Subject', exact: true }).fill('Synthetic retry');
  await page.getByRole('button', { name: 'Create conversation', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Retry same request', exact: true }).click(); await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(state.posts).toHaveLength(2); expect(state.posts[1]).toEqual(state.posts[0]);
});
test('unavailable Staff blocks Direct confirmation; legacy chat has no composer', async ({ page }) => {
  await setup(page, { unavailable: true, legacy: true });
  await expect(page.getByRole('form', { name: 'Message composer' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Message Staff', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Create conversation', exact: true })).toBeDisabled();
});
test('mobile chat and consent dialog fit viewport and trap keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 }); await setup(page);
  await page.getByRole('button', { name: 'Request Staff support', exact: true }).click();
  const dialog = page.getByRole('dialog'); await expect(dialog).toBeVisible();
  for (let i = 0; i < 8; i++) { await page.keyboard.press('Tab'); expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true); }
  const box = await dialog.boundingBox(); expect(box.width).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('live refreshes on active customer chat never duplicate the transcript region', async ({ page }) => {
  await setup(page);
  const regions = page.getByRole('region', { name: 'Conversation messages', exact: true });
  await expect(regions).toHaveCount(1);
  await expect(page.getByRole('form', { name: 'Message composer' })).toHaveCount(1);
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('core:chat-changed')));
    await page.waitForTimeout(150);
  }
  await expect(regions).toHaveCount(1);
  await expect(page.getByRole('form', { name: 'Message composer' })).toHaveCount(1);
});

test('AI chat shows English usage notice above composer by default and hides it after the first message', async ({ page }) => {
  await setup(page, { agentFixture: true });
  const notice = page.getByRole('note');
  await expect(notice).toHaveCount(1);
  await expect(notice).toContainText('AI can make mistakes');
  await expect(notice).toContainText('support specialist');
  const input = page.getByRole('textbox', { name: 'Message', exact: true });
  await input.fill('Synthetic first AI question');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(notice).toHaveCount(0);
});