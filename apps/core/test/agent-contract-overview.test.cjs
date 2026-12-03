require('reflect-metadata');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { AgentAccessService, AgentApiError } = require('../dist/agent/services/agent-access.service');

const decimal = value => ({ toFixed: digits => Number(digits) === 2 ? value : value });

function createFixture({ policy = null, catalog = [], authError = null, targetCustomerId = randomUUID() } = {}) {
  const queries = [];
  const tx = {
    insurancePolicy: {
      findFirst: async args => {
        queries.push({ table: 'insurancePolicy', args });
        if (!policy) return null;
        if (args.where.policyNumber !== policy.policyNumber || args.where.customerId !== policy.customerId) return null;
        return policy;
      },
    },
    insuranceProduct: {
      findMany: async args => {
        queries.push({ table: 'insuranceProduct', args });
        return catalog;
      },
    },
  };
  const database = { prisma: { $transaction: work => work(tx) } };
  const service = new AgentAccessService(database, null, null);
  service.authorizeInTx = async (_tx, runId, attemptId) => {
    queries.push({ table: 'authorizeInTx', runId, attemptId });
    if (authError) throw authError;
    return { runId, attemptId, targetCustomerId, channelType: 'CUSTOMER_SUPPORT', actor: { id: targetCustomerId, role: 'CUSTOMER' } };
  };
  return { service, queries, targetCustomerId };
}

test('getContractOverview returns whitelisted financial/date fields and excludes unwhitelisted snapshot data', async () => {
  const customerId = randomUUID();
  const { service } = createFixture({
    targetCustomerId: customerId,
    catalog: [{ productCode: 'SYN-RIDER-1', name: 'Synthetic Rider One' }],
    policy: {
      policyNumber: 'SYN-POL-2026-0001',
      customerId,
      status: 'ACTIVE',
      sumAssured: decimal('9999999999999.99'),
      premiumAmount: decimal('7200000.00'),
      paymentFrequency: 'SEMI_ANNUAL',
      effectiveDate: new Date('2026-07-01T00:00:00.000Z'),
      expiryDate: new Date('2111-07-01T00:00:00.000Z'),
      nextDueDate: new Date('2027-01-01T00:00:00.000Z'),
      product: { productCode: 'SYN-MAIN-1', name: 'Synthetic Main Product' },
      benefitsSnapshot: {
        schemaVersion: 1,
        ridersComplete: true,
        riders: ['SYN-RIDER-1'],
        currency: 'VND',
        annualPremium: '14400000.00',
        premiumTermYears: 20,
        insuranceTermYears: 85,
        snapshotAsOf: '2026-12-02',
        benefits: [{ code: 'LIFE', name: 'Synthetic Life', amount: '800000000.00', unit: 'VND' }],
        parties: { beneficiary: 'SYNTHETIC_INTERNAL_SECRET' },
        documents: { main: { documentId: randomUUID(), version: '1.0', kind: 'POLICY' } },
        citizenId: 'SYNTHETIC_INTERNAL_SECRET',
        storageObjectKey: 'SYNTHETIC_INTERNAL_SECRET',
      },
    },
  });

  const overview = await service.getContractOverview(randomUUID(), randomUUID(), 'SYN-POL-2026-0001');
  assert.deepEqual(overview, {
    policy_number: 'SYN-POL-2026-0001',
    main_product: { code: 'SYN-MAIN-1', name: 'Synthetic Main Product' },
    riders: [{ code: 'SYN-RIDER-1', name: 'Synthetic Rider One' }],
    riders_complete: true,
    status: 'ACTIVE',
    currency: 'VND',
    sum_assured: '9999999999999.99',
    premium_amount: '7200000.00',
    annual_premium: '14400000.00',
    payment_frequency: 'SEMI_ANNUAL',
    effective_date: '2026-07-01',
    expiry_date: '2111-07-01',
    next_due_date: '2027-01-01',
    premium_term_years: 20,
    insurance_term_years: 85,
    snapshot_as_of: '2026-12-02',
  });
  assert.doesNotMatch(JSON.stringify(overview), /SYNTHETIC_INTERNAL_SECRET|parties|documents|citizenId|storageObjectKey|benefits/);
});

test('getContractOverview keeps missing/legacy financial and date fields null instead of zero', async () => {
  const customerId = randomUUID();
  const { service } = createFixture({
    targetCustomerId: customerId,
    policy: {
      policyNumber: 'SYN-POL-LEGACY-1',
      customerId,
      status: 'PENDING',
      sumAssured: null,
      premiumAmount: null,
      paymentFrequency: null,
      effectiveDate: null,
      expiryDate: null,
      nextDueDate: null,
      product: { productCode: 'SYN-MAIN-1', name: 'Synthetic Main Product' },
      benefitsSnapshot: null,
    },
  });

  const overview = await service.getContractOverview(randomUUID(), randomUUID(), 'SYN-POL-LEGACY-1');
  assert.deepEqual(overview, {
    policy_number: 'SYN-POL-LEGACY-1',
    main_product: { code: 'SYN-MAIN-1', name: 'Synthetic Main Product' },
    riders: [],
    riders_complete: false,
    status: 'PENDING',
    currency: null,
    sum_assured: null,
    premium_amount: null,
    annual_premium: null,
    payment_frequency: null,
    effective_date: null,
    expiry_date: null,
    next_due_date: null,
    premium_term_years: null,
    insurance_term_years: null,
    snapshot_as_of: null,
  });
});

test('getContractOverview degrades invalid benefitsSnapshot fields to null while keeping trusted DB columns', async () => {
  const customerId = randomUUID();
  const { service } = createFixture({
    targetCustomerId: customerId,
    policy: {
      policyNumber: 'SYN-POL-BADSNAP-1',
      customerId,
      status: 'ACTIVE',
      sumAssured: decimal('500000000.00'),
      premiumAmount: decimal('2500000.00'),
      paymentFrequency: 'QUARTERLY',
      effectiveDate: new Date('2026-01-15T00:00:00.000Z'),
      expiryDate: null,
      nextDueDate: new Date('2026-04-15T00:00:00.000Z'),
      product: { productCode: 'SYN-MAIN-1', name: 'Synthetic Main Product' },
      benefitsSnapshot: {
        schemaVersion: 1,
        ridersComplete: true,
        riders: ['UNMAPPED-RIDER'],
        currency: 'VND',
        annualPremium: 'not-an-amount',
        premiumTermYears: 20,
        insuranceTermYears: 60,
        snapshotAsOf: '2026-02-30',
      },
    },
  });

  const overview = await service.getContractOverview(randomUUID(), randomUUID(), 'SYN-POL-BADSNAP-1');
  assert.equal(overview.riders_complete, false);
  assert.equal(overview.status, 'ACTIVE');
  assert.equal(overview.sum_assured, '500000000.00');
  assert.equal(overview.premium_amount, '2500000.00');
  assert.equal(overview.payment_frequency, 'QUARTERLY');
  assert.equal(overview.effective_date, '2026-01-15');
  assert.equal(overview.next_due_date, '2026-04-15');
  assert.equal(overview.currency, null);
  assert.equal(overview.annual_premium, null);
  assert.equal(overview.premium_term_years, null);
  assert.equal(overview.insurance_term_years, null);
  assert.equal(overview.snapshot_as_of, null);
});

test('getContractOverview enforces input validation, attempt authorization and targetCustomerId scoping', async () => {
  const ownerId = randomUUID();
  const otherCustomerId = randomUUID();
  const policy = {
    policyNumber: 'SYN-POL-OWNER-1',
    customerId: ownerId,
    status: 'ACTIVE',
    product: { productCode: 'SYN-MAIN-1', name: 'Synthetic Main Product' },
    benefitsSnapshot: null,
  };

  const denied = createFixture({ policy, targetCustomerId: ownerId, authError: new AgentApiError(409, 'INVALID_ATTEMPT') });
  await assert.rejects(() => denied.service.getContractOverview(randomUUID(), randomUUID(), 'SYN-POL-OWNER-1'), { code: 'INVALID_ATTEMPT' });
  assert.equal(denied.queries.filter(q => q.table === 'insurancePolicy').length, 0);

  const foreign = createFixture({ policy, targetCustomerId: otherCustomerId });
  await assert.rejects(() => foreign.service.getContractOverview(randomUUID(), randomUUID(), 'SYN-POL-OWNER-1'), { status: 404, code: 'NOT_FOUND' });

  await assert.rejects(() => foreign.service.getContractOverview(randomUUID(), randomUUID(), '../bad policy'), { status: 400, code: 'INVALID_INPUT' });
});
