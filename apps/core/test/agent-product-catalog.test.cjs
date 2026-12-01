require('reflect-metadata');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { AuthFailed } = require('../dist/agent/hmac');
const { InternalAgentController } = require('../dist/agent/controllers/internal-agent.controller');
const { AgentAccessService, AgentApiError } = require('../dist/agent/services/agent-access.service');
const { ProductService } = require('../dist/products/services/product.service');

function catalogFixture() {
  const records = Array.from({ length: 104 }, (_, index) => ({ id: randomUUID(), summary: 'Synthetic summary',
    productCode: `P-${String(index).padStart(3, '0')}`, name: `Synthetic product ${index}`, isActive: index > 1 })).reverse();
  const reads = [], transactionOptions = [];
  const tx = { insuranceProduct: {
    count: async ({ where }) => {
      reads.push({ where });
      return records.filter(row => row.isActive === where.isActive).length;
    },
    findMany: async ({ where, orderBy, skip, take }) => {
      reads.push({ where, orderBy, skip, take });
      const eligible = records.filter(row => row.isActive === where.isActive);
      eligible.sort((a, b) => a.productCode.localeCompare(b.productCode) || a.id.localeCompare(b.id));
      return eligible.slice(skip, skip + take);
    },
  } };
  const database = { prisma: { $transaction: (work, options) => { transactionOptions.push(options); return work(tx); } } };
  return { database, records, reads, transactionOptions, tx };
}

test('Agent catalog returns a stable active prefix and counts all products in the same read snapshot', async () => {
  const { database, reads, transactionOptions } = catalogFixture();
  const service = new AgentAccessService(database, null, null);
  const runId = randomUUID(), attemptId = randomUUID();
  service.authorizeInTx = async (_tx, run, attempt) => assert.deepEqual([run, attempt], [runId, attemptId]);
  const expected = { total: 102, products: Array.from({ length: 100 }, (_, i) => ({
    code: `P-${String(i + 2).padStart(3, '0')}`, name: `Synthetic product ${i + 2}`,
  })) };
  assert.deepEqual(await service.listProducts(runId, attemptId), expected);
  assert.deepEqual(await service.listProducts(runId, attemptId), expected);
  assert.deepEqual(transactionOptions.map(options => options.isolationLevel), ['RepeatableRead', 'RepeatableRead']);
  const readPair = [{ where: { isActive: true } }, { where: { isActive: true }, orderBy: [{ productCode: 'asc' }, { id: 'asc' }], skip: 0, take: 100 }];
  assert.deepEqual(reads, [...readPair, ...readPair]);
  service.authorizeInTx = async () => { throw new AgentApiError(409, 'INVALID_ATTEMPT'); };
  await assert.rejects(() => service.listProducts(runId, attemptId), { code: 'INVALID_ATTEMPT' });
  assert.deepEqual(reads, [...readPair, ...readPair]);
});

test('Product list retains literal searching and the existing page order', async () => {
  const { tx, reads } = catalogFixture();
  const service = new ProductService(null, null);
  service.readCatalog = (_request, work) => work(tx);
  const page = await service.list({}, { page: 2, pageSize: 5, search: 'A%_\\B' });
  const contains = { contains: 'A\\%\\_\\\\B', mode: 'insensitive' };
  const where = { isActive: true, OR: [{ name: contains }, { productCode: contains }] };
  assert.deepEqual(reads, [{ where }, { where, orderBy: [{ productCode: 'asc' }, { id: 'asc' }], skip: 5, take: 5 }]);
  assert.equal(page.page, 2);
  assert.equal(page.pageSize, 5);
});

test('The internal catalog requires signature verification and preserves attempt denial', async () => {
  const runId = randomUUID(), attemptId = randomUUID();
  const request = { url: `/api/v1/internal/agent/runs/${runId}/products?attemptId=${attemptId}` };
  const calls = [];
  let authenticated = false;
  const controller = new InternalAgentController({ verifyInbound: async (req, raw) => {
    assert.equal(req, request);
    assert.equal(raw.length, 0);
    if (!authenticated) throw new AuthFailed('bad signature');
  } }, { listProducts: async (...args) => { calls.push(args); throw new AgentApiError(409, 'INVALID_ATTEMPT'); } }, null);
  const response = { setHeader: () => {}, end: raw => { response.body = JSON.parse(raw); } };
  await controller.listProducts(runId, request, response);
  assert.equal(response.statusCode, 401);
  assert.deepEqual(calls, []);
  authenticated = true;
  await controller.listProducts(runId, request, response);
  assert.equal(response.statusCode, 409);
  assert.deepEqual(response.body, { error: { code: 'INVALID_ATTEMPT' } });
  assert.deepEqual(calls, [[runId, attemptId]]);
});
