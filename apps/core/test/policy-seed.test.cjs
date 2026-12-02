require('reflect-metadata');
const { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { resolve } = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { PrismaPg } = require('@prisma/adapter-pg');
const { PrismaClient } = require('../dist/generated/prisma/client');
const { bootstrapInTransaction, devAccounts, newDevManifest } = require('../dist/cli/dev-accounts');
const { seedPoliciesInTransaction, publishOriginalPublicPdfs, fixtureId } = require('../dist/cli/dev-policies');
const { loadOriginalPublicPdfs, publicCorpusSources, hash } = require('../dist/cli/dev-policy-source');
const { renderFixturePdf } = require('../dist/cli/dev-policy-pdf');

const docker = process.env.PGHOST === 'postgres';
const input = docker ? { password: readFileSync('/credentials/admin/password', 'utf8').trim(), port: 5432 } : JSON.parse(readFileSync(0, 'utf8'));
const client = new PrismaClient({ adapter: new PrismaPg({ host: docker ? 'postgres' : '127.0.0.1', port: input.port, database: process.env.TEST_RESET_DATABASE || 'life_insurance', user: 'admin_runtime', password: input.password, max: 2 }) });
if (!docker) process.env.DEV_PDF_FONT_DIR = resolve(__dirname, '../../web/public/fonts');
after(() => client.$disconnect());
const rollback = new Error('SYNTHETIC_SEED_TEST_ROLLBACK');
function identities() {
  const suffix = Date.now().toString() + Math.floor(Math.random() * 1000);
  const fixtures = devAccounts.map((row, i) => ({ ...row, accountCode: `${row.role === 'STAFF' ? 'STF' : 'CUS'}-${suffix}${i}`,
    email: `policy-seed.${suffix}.${i}@dev.example.invalid`, ...(row.staffCode ? { staffCode: `STF-${suffix}${i === 2 ? 0 : 1}` } : {}) }));
  return { fixtures, namespace: `T${suffix}` };
}
function store() {
  const objects = new Map();
  return { bucket: 'synthetic-test-bucket', objects, ensure: async (key, bytes, checksum) => {
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    assert.equal(createHash('sha256').update(bytes).digest('hex'), checksum);
    if (objects.has(key)) { assert.equal(objects.get(key), checksum); return false; }
    objects.set(key, checksum); return true;
  } };
}

function originalFiles(t) {
  const directory = mkdtempSync(resolve(tmpdir(), 'life-insurance-public-pdf-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const sources = publicCorpusSources().map(source => {
    const pdf = Buffer.from(`%PDF-1.7\nSynthetic test PDF ${source.source_relative_path}\n%%EOF`);
    mkdirSync(resolve(directory, source.product.folder), { recursive: true });
    writeFileSync(resolve(directory, source.source_relative_path), pdf);
    return { ...source, source_sha256: hash(pdf) };
  });
  return { directory, sources };
}

test('original PDF loader rejects a late checksum mismatch before publishing any source', t => {
  const { directory, sources } = originalFiles(t);
  const last = sources.at(-1);
  writeFileSync(resolve(directory, last.source_relative_path), '%PDF-1.7\nDifferent bytes\n%%EOF');
  assert.throws(() => loadOriginalPublicPdfs(directory, sources), /Public original PDF checksum mismatch/);
});

test('original PDF loader rejects non-Public and traversing manifest paths', t => {
  const { directory, sources } = originalFiles(t);
  const invalid = { ...sources[0], source_relative_path: `${sources[0].product.folder}/../private.pdf` };
  assert.throws(() => loadOriginalPublicPdfs(directory, [invalid, ...sources.slice(1)]), /Invalid Public original PDF path/);
});

test('PDF generation is byte-stable, contains pages and embeds the synthetic reference', async () => {
  const definition = { title: 'Hợp đồng mô phỏng', reference: 'SYNTHETIC-TEST', version: '1.0', sections: [{ title: 'Thông tin mô phỏng', paragraphs: ['Dữ liệu giả lập. Không có giá trị pháp lý.'] }] };
  const a = await renderFixturePdf(definition), b = await renderFixturePdf(definition);
  assert(a.equals(b)); assert.match(a.toString('latin1'), /\/Type \/Page\b/); assert(a.length > 5000);
});

test('common policy seed is complete, scoped and idempotent while preserving edited business fields, versions and assignments', async () => {
  const { fixtures, namespace } = identities(), storage = store();
  await assert.rejects(client.$transaction(async tx => {
    await bootstrapInTransaction(tx, client, newDevManifest(fixtures), fixtures);
    const first = await seedPoliciesInTransaction(tx, storage, fixtures, namespace);
    assert.deepEqual(first, { productsCreated: 7, policiesCreated: 4, documentsCreated: 17, versionsCreated: 17, objectsCreated: 17, policiesPreserved: 0 });
    const users = await tx.user.findMany({ where: { accountCode: { in: fixtures.filter(x => x.role === 'CUSTOMER').map(x => x.accountCode) } }, include: { customerProfile: { include: { policies: true, assignments: true } } } });
    assert.equal(users.find(x => x.accountCode === fixtures[2].accountCode).customerProfile.policies.length, 2);
    assert.equal(users.find(x => x.accountCode === fixtures[3].accountCode).customerProfile.policies.length, 2);
    assert.equal(users.find(x => x.accountCode === fixtures[4].accountCode).customerProfile.policies.length, 0);
    const policy = await tx.insurancePolicy.findUniqueOrThrow({ where: { policyNumber: `${namespace}-2024-01001` } });
    const main = policy.benefitsSnapshot.documents.main, term = policy.benefitsSnapshot.documents.terms;
    assert.equal(main.version, 'portfolio-v2.1'); assert.equal(term.version, 'public-text-v2');
    assert.equal(policy.premiumAmount.toFixed(2), '6000000.00'); assert.equal(policy.paymentFrequency, 'SEMI_ANNUAL');
    assert.equal(policy.sumAssured.toFixed(2), '750000000.00');
    assert.equal(policy.benefitsSnapshot.demoRiders, undefined);
    assert.deepEqual(policy.benefitsSnapshot.riders, []);
    assert.equal(policy.benefitsSnapshot.ridersComplete, true);
    assert.equal(policy.benefitsSnapshot.parties.insured.relationToPolicyholder, 'CHILD');
    const all = await tx.insurancePolicy.findMany({ where: { policyNumber: { startsWith: namespace } } });
    assert.equal(new Set(all.map(row => row.productId)).size, 4);
    assert.equal(new Set(all.map(row => `${row.customerId}:${row.productId}:${row.benefitsSnapshot.parties.insured.name}`)).size, 4);
    assert.equal((await tx.document.findUniqueOrThrow({ where: { id: term.documentId } })).currentVersion, 'public-text-v2');
    await tx.insurancePolicy.update({ where: { id: policy.id }, data: { premiumAmount: '42.00', status: 'LAPSED', benefitsSnapshot: { edited: true } } });
    await tx.document.update({ where: { id: main.documentId }, data: { title: 'Edited synthetic title', currentVersion: null } });
    await tx.documentVersion.update({ where: { documentId_versionNumber: { documentId: main.documentId, versionNumber: 'portfolio-v2.1' } }, data: { isActive: false } });
    await tx.insuranceProduct.update({ where: { id: policy.productId }, data: { name: 'Edited synthetic product', isActive: false } });
    const customerId = policy.customerId;
    await tx.staffAssignment.updateMany({ where: { customerId, isActive: true }, data: { isActive: false, endedAt: new Date() } });
    const second = await seedPoliciesInTransaction(tx, storage, fixtures, namespace);
    assert.deepEqual(second, { productsCreated: 0, policiesCreated: 0, documentsCreated: 0, versionsCreated: 0, objectsCreated: 0, policiesPreserved: 4 });
    const preserved = await tx.insurancePolicy.findUniqueOrThrow({ where: { id: policy.id } });
    assert.equal(preserved.premiumAmount.toFixed(2), '42.00'); assert.equal(preserved.status, 'LAPSED'); assert.deepEqual(preserved.benefitsSnapshot, { edited: true });
    const doc = await tx.document.findUniqueOrThrow({ where: { id: main.documentId } }); assert.equal(doc.title, 'Edited synthetic title'); assert.equal(doc.currentVersion, null);
    assert.equal((await tx.documentVersion.findUniqueOrThrow({ where: { documentId_versionNumber: { documentId: main.documentId, versionNumber: 'portfolio-v2.1' } } })).isActive, false);
    assert.equal((await tx.insuranceProduct.findUniqueOrThrow({ where: { id: policy.productId } })).isActive, false);
    assert.equal(await tx.staffAssignment.count({ where: { customerId, isActive: true } }), 0);
    throw rollback;
  }, { timeout: 120000 }), error => error === rollback);
  assert.equal(await client.insurancePolicy.count({ where: { policyNumber: { startsWith: namespace } } }), 0);
});

test('original publication and derivative upgrade preserve immutable versions, manual current and policy snapshots', async t => {
  const { directory, sources } = originalFiles(t);
  const originals = loadOriginalPublicPdfs(directory, sources);
  const { fixtures, namespace } = identities(), storage = store();
  const edited = originals.at(-1);
  const updated = originals.find(row => row.source.derivativeVersion === 'public-text-v3');
  assert.ok(updated, 'Dự Phòng Xanh requires the new derivative version');
  const documentId = source => fixtureId(`${namespace}:public:${source.output_markdown}`);
  await assert.rejects(client.$transaction(async tx => {
    await bootstrapInTransaction(tx, client, newDevManifest(fixtures), fixtures);
    await seedPoliciesInTransaction(tx, storage, fixtures, namespace);
    const currentId = documentId(updated.source);
    const legacy = 'public-text-v2';
    const legacyId = fixtureId(`${namespace}:version:${currentId}:${legacy}`);
    const legacyKey = `dev-fixtures/synthetic-manulife-v1/${namespace.toLowerCase()}/${currentId}/${legacy}.pdf`;
    const legacyBytes = Buffer.from('%PDF-1.7\nSynthetic pre-upgrade derivative\n%%EOF');
    const legacyHash = hash(legacyBytes);
    await storage.ensure(legacyKey, legacyBytes, legacyHash);
    await tx.documentVersion.create({ data: { id: legacyId, documentId: currentId, versionNumber: legacy,
      storageBucket: storage.bucket, storageObjectKey: legacyKey, checksumSha256: legacyHash } });
    await tx.document.update({ where: { id: currentId }, data: { currentVersion: legacy } });
    const manualId = documentId(edited.source);
    await tx.documentVersion.create({ data: { documentId: manualId, versionNumber: 'editorial-v1',
      storageBucket: storage.bucket, storageObjectKey: 'manual/test.pdf', checksumSha256: 'f'.repeat(64) } });
    await tx.document.update({ where: { id: manualId }, data: { currentVersion: 'editorial-v1' } });
    const policiesBefore = await tx.insurancePolicy.findMany({ where: { policyNumber: { startsWith: namespace } }, orderBy: { id: 'asc' } });

    await seedPoliciesInTransaction(tx, storage, fixtures, namespace);
    assert.equal((await tx.document.findUniqueOrThrow({ where: { id: currentId } })).currentVersion, 'public-text-v3');
    assert.deepEqual(await publishOriginalPublicPdfs(tx, storage, originals, namespace), {
      versionsCreated: 13, objectsCreated: 13, documentsPromoted: 12,
    });
    assert.deepEqual(await publishOriginalPublicPdfs(tx, storage, originals, namespace), {
      versionsCreated: 0, objectsCreated: 0, documentsPromoted: 0,
    });

    const current = await tx.document.findUniqueOrThrow({ where: { id: currentId }, include: { versions: true } });
    assert.equal(current.currentVersion, updated.version);
    assert.deepEqual(current.versions.map(row => row.versionNumber).sort(), ['public-text-v2', 'public-text-v3', updated.version]);
    assert.equal(current.versions.find(row => row.id === legacyId).checksumSha256, legacyHash);
    assert.equal(storage.objects.get(legacyKey), legacyHash);
    assert.equal((await tx.document.findUniqueOrThrow({ where: { id: manualId } })).currentVersion, 'editorial-v1');
    assert.deepEqual(await tx.insurancePolicy.findMany({ where: { policyNumber: { startsWith: namespace } }, orderBy: { id: 'asc' } }), policiesBefore);
    throw rollback;
  }, { timeout: 120000 }), error => error === rollback);
});

test('partial original storage failure rolls back new DB versions and retry reuses immutable uploads', async t => {
  const { directory, sources } = originalFiles(t);
  const originals = loadOriginalPublicPdfs(directory, sources);
  const { fixtures, namespace } = identities(), storage = store();
  const first = originals[0];
  const documentId = fixtureId(`${namespace}:public:${first.source.output_markdown}`);
  const key = `dev-fixtures/synthetic-manulife-v1/${namespace.toLowerCase()}/${documentId}/${first.version}.pdf`;
  let attempts = 0;
  const failingStorage = { ...storage, ensure: async (...args) => {
    if (++attempts === 2) throw new Error('SYNTHETIC_ORIGINAL_STORAGE_FAILURE');
    return storage.ensure(...args);
  } };
  await assert.rejects(client.$transaction(async tx => {
    await bootstrapInTransaction(tx, client, newDevManifest(fixtures), fixtures);
    await seedPoliciesInTransaction(tx, storage, fixtures, namespace);
    await publishOriginalPublicPdfs(tx, failingStorage, originals, namespace);
  }, { timeout: 120000 }), /SYNTHETIC_ORIGINAL_STORAGE_FAILURE/);
  assert.equal(await client.document.findUnique({ where: { id: documentId } }), null);
  assert.equal(storage.objects.get(key), first.source.source_sha256);
  await assert.rejects(client.$transaction(async tx => {
    await bootstrapInTransaction(tx, client, newDevManifest(fixtures), fixtures);
    await seedPoliciesInTransaction(tx, storage, fixtures, namespace);
    assert.deepEqual(await publishOriginalPublicPdfs(tx, storage, originals, namespace), {
      versionsCreated: 13, objectsCreated: 12, documentsPromoted: 13,
    });
    throw rollback;
  }, { timeout: 120000 }), error => error === rollback);
});

test('storage failure rolls DB back; retry reuses completed objects and missing objects can be restored', async () => {
  const { fixtures, namespace } = identities(), storage = store();
  const fail = { ...storage, ensure: async (...args) => { if (storage.objects.size >= 2) throw new Error('SYNTHETIC_STORAGE_FAILURE'); return storage.ensure(...args); } };
  await assert.rejects(client.$transaction(async tx => {
    await bootstrapInTransaction(tx, client, newDevManifest(fixtures), fixtures);
    await seedPoliciesInTransaction(tx, fail, fixtures, namespace);
  }, { timeout: 120000 }), /SYNTHETIC_STORAGE_FAILURE/);
  assert.equal(await client.insurancePolicy.count({ where: { policyNumber: { startsWith: namespace } } }), 0);
  await assert.rejects(client.$transaction(async tx => {
    await bootstrapInTransaction(tx, client, newDevManifest(fixtures), fixtures);
    assert.equal((await seedPoliciesInTransaction(tx, storage, fixtures, namespace)).objectsCreated, 15);
    storage.objects.delete(storage.objects.keys().next().value);
    const restored = await seedPoliciesInTransaction(tx, storage, fixtures, namespace);
    assert.equal(restored.objectsCreated, 1); assert.equal(restored.versionsCreated, 0); assert.equal(restored.policiesCreated, 0);
    throw rollback;
  }, { timeout: 120000 }), error => error === rollback);
});

test('seed refuses reserved product collisions instead of adopting unrelated records', async () => {
  const { fixtures, namespace } = identities(), storage = store();
  await assert.rejects(client.$transaction(async tx => {
    await bootstrapInTransaction(tx, client, newDevManifest(fixtures), fixtures);
    await tx.insuranceProduct.create({ data: { id: randomUUID(), productCode: `${namespace}-HTHP-GTBV-V2`, name: 'Unrelated synthetic product' } });
    await seedPoliciesInTransaction(tx, storage, fixtures, namespace);
  }, { timeout: 120000 }), /Reserved product conflict/);
  assert.equal(storage.objects.size, 0);
  assert.notEqual(fixtureId(`${namespace}:product:life`), fixtureId(`${namespace}:product:care`));
});
