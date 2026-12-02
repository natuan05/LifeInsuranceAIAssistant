import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Prisma } from '../generated/prisma/client';
import { devAccounts, type DevAccountDefinition } from './dev-accounts';
import { renderFixturePdf, type FixturePdf } from './dev-policy-pdf';
import type { FixtureStorage } from './dev-policy-storage';
import { hash, loadPublicCorpus, policyFixture, publicCorpusSources, publicDerivativeVersions, publicPdfVersion, publicProducts,
  publicTermsPdf, syntheticDataset, syntheticProductCode, type loadOriginalPublicPdfs, type PolicyOwner } from './dev-policy-source';
import { contractVersion, loadPolicyPortfolio, policyParties, portfolioContractPdf, portfolioVersion } from './dev-policy-portfolio';

export const policySeedOperator = 'dev-bootstrap-synthetic-manulife-v1';
const fixedDate = new Date('2026-10-01T00:00:00Z');
export function fixtureId(value: string) {
  const hex = createHash('sha256').update(`${policyFixture}:${value}`).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
export const fixtureObjectPrefix = `dev-fixtures/${policyFixture}/`;
type Plan = { id: string; title: string; productId: string; policyId: string | null; ownerCustomerId: string | null; version: string; pdf: FixturePdf };

const versionId = (namespace: string, documentId: string, version: string) => fixtureId(`${namespace}:version:${documentId}:${version}`);
const objectKey = (namespace: string, documentId: string, version: string) => `${fixtureObjectPrefix}${namespace.toLowerCase()}/${documentId}/${version}.pdf`;

async function ensureVersion(tx: Prisma.TransactionClient, storage: FixtureStorage, namespace: string,
  documentId: string, version: string, bytes: Buffer, checksum: string) {
  const id = versionId(namespace, documentId, version);
  const key = objectKey(namespace, documentId, version);
  const existing = await tx.documentVersion.findUnique({ where: { documentId_versionNumber: { documentId, versionNumber: version } } });
  if (existing && (existing.id !== id || existing.storageBucket !== storage.bucket || existing.storageObjectKey !== key
    || existing.checksumSha256 !== checksum)) throw new Error('Reserved version conflict.');
  const objectCreated = await storage.ensure(key, bytes, checksum);
  if (!existing) {
    await tx.documentVersion.create({ data: { id, documentId, versionNumber: version,
      storageBucket: storage.bucket, storageObjectKey: key, checksumSha256: checksum, createdAt: fixedDate } });
  }
  return { objectCreated, versionCreated: !existing, active: existing?.isActive ?? true };
}

async function promoteFromSeedDerivative(tx: Prisma.TransactionClient, storage: FixtureStorage, namespace: string,
  documentId: string, productId: string, version: string, from: readonly string[]) {
  // Compare against the actual current row in this write, so a concurrent editorial version wins.
  return (await tx.document.updateMany({ where: {
    id: documentId, productId, accessScope: 'PUBLIC', policyId: null, ownerCustomerId: null,
    versions: { some: { versionNumber: version, isActive: true } },
    currentVersion: { in: [...from] }, current: { is: { isActive: true, storageBucket: storage.bucket, OR: from.map(prior => ({
      id: versionId(namespace, documentId, prior), storageObjectKey: objectKey(namespace, documentId, prior),
    })) } },
  }, data: { currentVersion: version } })).count;
}

// Explicit opt-in command. Verify the complete source bundle before this transaction.
// The standard seed owns the documents and derivative versions. Import only adds verified Public versions.
export async function publishOriginalPublicPdfs(tx: Prisma.TransactionClient, storage: FixtureStorage,
  originals: ReturnType<typeof loadOriginalPublicPdfs>, namespace = 'DEV') {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(6213, 1101)`;
  const plans = originals.map(original => ({ ...original,
    documentId: fixtureId(`${namespace}:public:${original.source.output_markdown}`),
    productId: fixtureId(`${namespace}:product:${original.source.product.code}`),
  }));
  for (const plan of plans) {
    const document = await tx.document.findUnique({ where: { id: plan.documentId } });
    if (!document || document.accessScope !== 'PUBLIC' || document.productId !== plan.productId
      || document.policyId !== null || document.ownerCustomerId !== null || !await tx.auditLog.findFirst({
        where: { targetId: plan.documentId, operatorId: policySeedOperator, action: 'DEV_DOCUMENT_CREATED', outcome: 'SUCCESS' },
        select: { id: true },
      })) throw new Error('Run the standard local seed first or resolve the reserved Public document conflict.');
  }
  const result = { versionsCreated: 0, objectsCreated: 0, documentsPromoted: 0 };
  for (const plan of plans) {
    const version = await ensureVersion(tx, storage, namespace, plan.documentId, plan.version, plan.bytes, plan.source.source_sha256);
    result.versionsCreated += Number(version.versionCreated);
    result.objectsCreated += Number(version.objectCreated);
    if (version.active) result.documentsPromoted += await promoteFromSeedDerivative(tx, storage, namespace,
      plan.documentId, plan.productId, plan.version, publicDerivativeVersions);
  }
  return result;
}

// Bootstrap is additive and preserves all edited rows. Destructive replacement is
// a separate, explicitly invoked local-only operation in reset-dev-data.ts.
export async function seedPoliciesInTransaction(tx: Prisma.TransactionClient, storage: FixtureStorage,
  fixtures: readonly DevAccountDefinition[] = devAccounts, namespace = 'DEV') {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(6213, 1101)`;
  const source = loadPolicyPortfolio(); const { portfolio } = source;
  const customers = fixtures.filter(row => row.role === 'CUSTOMER').slice(0, 2);
  if (customers.length !== 2) throw new Error('Two reserved synthetic customers are required.');
  const owners: PolicyOwner[] = [];
  for (const fixture of customers) {
    const user = await tx.user.findUnique({ where: { accountCode: fixture.accountCode } });
    if (!user || user.email !== fixture.email || user.role !== 'CUSTOMER' || !await tx.auditLog.findFirst({
      where: { targetId: user.id, operatorId: 'dev-bootstrap', action: 'ACCOUNT_CREATED', outcome: 'SUCCESS' }, select: { id: true },
    })) throw new Error('Reserved customer conflict.');
    owners.push({ id: user.id, accountCode: fixture.accountCode, fullName: fixture.fullName });
  }
  async function owned(id: string, action: string) {
    return Boolean(await tx.auditLog.findFirst({ where: { targetId: id, operatorId: policySeedOperator, action, outcome: 'SUCCESS' }, select: { id: true } }));
  }
  async function mark(id: string, targetType: string, action: string) {
    await tx.auditLog.create({ data: { actorType: 'OPERATOR', operatorId: policySeedOperator, action, targetType, targetId: id,
      outcome: 'SUCCESS', requestId: randomUUID(), metadata: { fixture: policyFixture, dataset: syntheticDataset, sourceChecksum: source.sourceChecksum } } });
  }
  const result = { productsCreated: 0, policiesCreated: 0, documentsCreated: 0, versionsCreated: 0, objectsCreated: 0, policiesPreserved: 0 };
  const corpus = loadPublicCorpus();
  const products = publicProducts.map(row => ({ id: fixtureId(`${namespace}:product:${row.code}`),
    productCode: namespace === 'DEV' ? row.code : `${namespace}-${row.code.slice(4)}`, name: row.name,
    summary: `${row.kind}. Thông tin và điều khoản từ nguồn Public; chưa duyệt nghiệp vụ. Hợp đồng, phí và quyền lợi DEMO-TITAN trong bộ dev là dữ liệu synthetic, không phải báo giá hoặc xác nhận ghép sản phẩm thương mại.` }));
  for (const item of products) {
    const matches = await tx.insuranceProduct.findMany({ where: { OR: [{ id: item.id }, { productCode: item.productCode }] } });
    if (matches.length) {
      if (matches.length !== 1 || matches[0].id !== item.id || !await owned(item.id, 'DEV_PRODUCT_CREATED')) throw new Error('Reserved product conflict.');
    } else {
      await tx.insuranceProduct.create({ data: { ...item, createdAt: fixedDate } });
      await mark(item.id, 'InsuranceProduct', 'DEV_PRODUCT_CREATED'); result.productsCreated++;
    }
  }
  const plans: Plan[] = corpus.map(item => {
    const suffix = item.product.folder === 'XanhUocMo' && item.document_kind === 'terms_and_conditions'
      ? item.output_markdown.includes('UL049') ? ' - STBH không tự động gia tăng (UL049)' : ' - STBH tự động gia tăng (ULP50)' : '';
    const title = `${item.document_kind === 'important_note' ? 'Thông tin cần lưu ý' : 'Quy tắc và điều khoản'} - ${item.product.name}${suffix}`;
    return { id: fixtureId(`${namespace}:public:${item.output_markdown}`), title,
      productId: fixtureId(`${namespace}:product:${item.product.code}`), policyId: null, ownerCustomerId: null,
      version: item.derivativeVersion, pdf: publicTermsPdf(item.markdown, title, item.product.code, item.derivativeVersion) };
  });
  for (const scenario of portfolio.policies) {
    const owner = owners[scenario.ownerSlot];
    const product = products.find(item => item.id === fixtureId(`${namespace}:product:${scenario.productCode}`))!;
    const terms = corpus.find(item => item.output_markdown === scenario.termsPath)!;
    const termsId = fixtureId(`${namespace}:public:${scenario.termsPath}`);
    const number = namespace === 'DEV' ? scenario.number : scenario.number.replace(/^BH/, namespace);
    const id = fixtureId(`${namespace}:portfolio:${portfolioVersion}:${scenario.scenarioId}`);
    const mainId = fixtureId(`${namespace}:portfolio-main:${portfolioVersion}:${scenario.scenarioId}`);
    const existing = await tx.insurancePolicy.findMany({ where: { OR: [{ id }, { policyNumber: number }] } });
    if (existing.length && (existing.length !== 1 || existing[0].id !== id || !await owned(id, 'DEV_POLICY_CREATED'))) throw new Error('Reserved policy conflict. Use explicit policy-fixture replacement for the retired duplicate dataset.');
    const parties = policyParties(scenario, owner);
    if (!existing.length) {
      await tx.insurancePolicy.create({ data: { id, policyNumber: number, productId: product.id, customerId: owner.id,
        status: 'ACTIVE', premiumAmount: String(scenario.premiumAmount), paymentFrequency: scenario.paymentFrequency,
        sumAssured: String(scenario.sumAssured), effectiveDate: new Date(scenario.effectiveDate),
        expiryDate: new Date(scenario.expiryDate), nextDueDate: new Date(scenario.nextDueDate), createdAt: new Date(scenario.issueDate),
        benefitsSnapshot: { fixture: policyFixture, synthetic: true, dataset: syntheticDataset,
          datasetVersion: contractVersion, portfolioVersion, scenarioId: scenario.scenarioId, purpose: scenario.purpose,
          sourceChecksum: source.sourceChecksum, currency: 'VND', snapshotAsOf: portfolio.asOfDate,
          insuranceTermYears: Number(scenario.expiryDate.slice(0, 4)) - Number(scenario.effectiveDate.slice(0, 4)),
          premiumTermYears: scenario.premiumTermYears, annualPremium: `${scenario.annualPremium}.00`,
          schemaVersion: 1, riders: [], ridersComplete: true, parties, option: scenario.option,
          payments: scenario.paidDueDates.map((date, i) => ({ receiptId: `${number}-PT${i + 1}`, dueDate: date, paidDate: date, amount: `${scenario.premiumAmount}.00`, synthetic: true })),
          businessSnapshot: { accountValue: null, cashSurrenderValue: null, debt: null, claimPayable: null, claimStatus: 'NOT_ASSESSED' },
          sourceBinding: { publicDocumentRef: scenario.productCode, publicMarkdownSha256: terms.output_sha256,
            humanApproved: false, originalPdf: false, pricingValidated: false, commercialCompatibilityValidated: false },
          benefits: [{ code: 'MAIN', name: 'Main sum assured', amount: `${scenario.sumAssured}.00`, unit: 'VND' }],
          documents: { main: { documentId: mainId, version: contractVersion, kind: 'POLICY' },
            terms: { documentId: termsId, version: terms.derivativeVersion, kind: 'TERMS' }, endorsements: [] },
        } as Prisma.InputJsonObject } });
      await mark(id, 'InsurancePolicy', 'DEV_POLICY_CREATED'); result.policiesCreated++;
    } else result.policiesPreserved++;
    const pdf = portfolioContractPdf(portfolio, scenario, owner, number);
    plans.push({ id: mainId, title: pdf.title, productId: product.id, policyId: id,
      ownerCustomerId: owner.id, version: contractVersion, pdf });
  }
  for (const plan of plans) {
    const document = await tx.document.findUnique({ where: { id: plan.id } });
    if (document && !await owned(plan.id, 'DEV_DOCUMENT_CREATED')) throw new Error('Reserved document conflict.');
    if (!document) {
      if (plan.policyId) {
        const policy = await tx.insurancePolicy.findUniqueOrThrow({ where: { id: plan.policyId }, select: { customerId: true, productId: true, benefitsSnapshot: true } });
        if (policy.customerId !== plan.ownerCustomerId || policy.productId !== plan.productId || !JSON.stringify(policy.benefitsSnapshot).includes(plan.id)) continue;
      }
      await tx.document.create({ data: { id: plan.id, title: plan.title, productId: plan.productId,
        policyId: plan.policyId, ownerCustomerId: plan.ownerCustomerId, accessScope: plan.policyId ? 'PRIVATE_POLICY' : 'PUBLIC', createdAt: fixedDate } });
      await mark(plan.id, 'Document', 'DEV_DOCUMENT_CREATED'); result.documentsCreated++;
    }
    const bytes = await renderFixturePdf(plan.pdf);
    const version = await ensureVersion(tx, storage, namespace, plan.id, plan.version, bytes, hash(bytes));
    result.objectsCreated += Number(version.objectCreated);
    result.versionsCreated += Number(version.versionCreated);
    if (!document) await tx.document.update({ where: { id: plan.id }, data: { currentVersion: plan.version } });
    else if (!plan.policyId && plan.version !== publicPdfVersion && version.active) {
      await promoteFromSeedDerivative(tx, storage, namespace, plan.id, plan.productId, plan.version, [publicPdfVersion]);
    }
  }
  return result;
}

type PrivateDemoManifest = {
  dataset_id: string;
  policy_number: string;
  document_version: string;
  access_scope: 'PRIVATE_POLICY';
  files: Array<{ path: string; sha256: string }>;
};

export async function publishPrivateDemoPolicy(tx: Prisma.TransactionClient, storage: FixtureStorage,
  directory: string, namespace = 'DEV') {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(6213, 1102)`;
  const manifest = JSON.parse(readFileSync(resolve(directory, 'manifest.json'), 'utf8')) as PrivateDemoManifest;
  if (manifest.access_scope !== 'PRIVATE_POLICY' || !manifest.policy_number || !manifest.document_version) {
    throw new Error('Invalid private demo manifest.');
  }
  const mdEntry = manifest.files.find(file => file.path.endsWith('.md'));
  const pdfEntry = manifest.files.find(file => file.path.endsWith('.pdf'));
  if (!mdEntry || !pdfEntry) throw new Error('Private demo manifest requires Markdown and PDF files.');
  const mdBytes = readFileSync(resolve(directory, mdEntry.path));
  const pdfBytes = readFileSync(resolve(directory, pdfEntry.path));
  const mdSha256 = hash(mdBytes);
  const pdfSha256 = hash(pdfBytes);
  if (mdSha256 !== mdEntry.sha256 || pdfSha256 !== pdfEntry.sha256 || !pdfBytes.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    throw new Error('Private demo checksum or PDF header mismatch.');
  }
  const owner = await tx.user.findUnique({
    where: { accountCode: 'CUS-000001' },
    include: { customerProfile: { select: { fullName: true } } },
  });
  if (!owner || owner.role !== 'CUSTOMER') throw new Error('Reserved customer CUS-000001 is required.');
  const ownerFullName = owner.customerProfile?.fullName ?? 'Lê Minh Anh';
  const product = await tx.insuranceProduct.findUnique({ where: { productCode: syntheticProductCode } });
  if (!product) throw new Error(`Product ${syntheticProductCode} is required.`);
  const termsSource = publicCorpusSources().find(source => source.product.code === syntheticProductCode && source.document_kind === 'terms_and_conditions');
  const termsId = termsSource ? fixtureId(`${namespace}:public:${termsSource.output_markdown}`) : null;
  const termsDoc = termsId ? await tx.document.findUnique({ where: { id: termsId }, select: { id: true, currentVersion: true } }) : null;

  const policyId = fixtureId(`${namespace}:private-demo:${manifest.policy_number}`);
  const documentId = fixtureId(`${namespace}:private-demo-doc:${manifest.policy_number}`);
  const existingPolicy = await tx.insurancePolicy.findFirst({ where: { OR: [{ id: policyId }, { policyNumber: manifest.policy_number }] } });
  if (existingPolicy && (existingPolicy.id !== policyId || existingPolicy.customerId !== owner.id || existingPolicy.productId !== product.id)) {
    throw new Error('Reserved private demo policy conflict.');
  }

  const snapshot: Prisma.InputJsonObject = {
    fixture: policyFixture,
    synthetic: false,
    dataset: manifest.dataset_id,
    datasetVersion: manifest.document_version,
    currency: 'VND',
    snapshotAsOf: '2026-07-01',
    insuranceTermYears: 85,
    premiumTermYears: 20,
    annualPremium: '14400000.00',
    schemaVersion: 1,
    riders: [],
    ridersComplete: true,
    parties: {
      policyholder: { name: ownerFullName, accountCode: owner.accountCode },
      insured: { name: 'Lê Quang Bình', ageAtEffectiveDate: 15 },
      beneficiaries: [{ name: ownerFullName, relationship: 'mẹ', sharePercent: 100 }],
    },
    option: 'Quyền lợi cơ bản',
    payments: [],
    businessSnapshot: { accountValue: null, cashSurrenderValue: null, debt: null, claimPayable: null, claimStatus: 'NOT_ASSESSED' },
    sourceBinding: { publicDocumentRef: syntheticProductCode, humanApproved: false, originalPdf: true },
    benefits: [{ code: 'MAIN', name: 'Số tiền bảo hiểm cơ bản', amount: '800000000.00', unit: 'VND' }],
    documents: {
      main: { documentId, version: manifest.document_version, kind: 'POLICY' },
      ...(termsDoc?.currentVersion ? { terms: { documentId: termsDoc.id, version: termsDoc.currentVersion, kind: 'TERMS' } } : {}),
      endorsements: [],
    },
  };

  let policyCreated = false;
  if (!existingPolicy) {
    await tx.insurancePolicy.create({
      data: {
        id: policyId,
        policyNumber: manifest.policy_number,
        productId: product.id,
        customerId: owner.id,
        status: 'ACTIVE',
        premiumAmount: '7200000.00',
        paymentFrequency: 'SEMI_ANNUAL',
        sumAssured: '800000000.00',
        effectiveDate: new Date('2026-07-01T00:00:00Z'),
        expiryDate: new Date('2111-07-01T00:00:00Z'),
        nextDueDate: new Date('2027-01-01T00:00:00Z'),
        createdAt: new Date('2026-06-20T00:00:00Z'),
        benefitsSnapshot: snapshot,
      },
    });
    policyCreated = true;
  }

  const existingDoc = await tx.document.findUnique({ where: { id: documentId } });
  if (existingDoc && (existingDoc.accessScope !== 'PRIVATE_POLICY' || existingDoc.policyId !== policyId
    || existingDoc.ownerCustomerId !== owner.id || existingDoc.productId !== product.id)) {
    throw new Error('Reserved private demo document conflict.');
  }
  let documentCreated = false;
  if (!existingDoc) {
    await tx.document.create({
      data: {
        id: documentId,
        title: `Hợp đồng bảo hiểm ${manifest.policy_number} – Hành Trình Hạnh Phúc – Gia Tăng Bảo Vệ`,
        productId: product.id,
        policyId,
        ownerCustomerId: owner.id,
        accessScope: 'PRIVATE_POLICY',
        createdAt: new Date('2026-06-20T00:00:00Z'),
      },
    });
    documentCreated = true;
  }

  const version = await ensureVersion(tx, storage, namespace, documentId, manifest.document_version, pdfBytes, pdfSha256);
  const pdfVersionId = versionId(namespace, documentId, manifest.document_version);
  await tx.document.update({ where: { id: documentId }, data: { currentVersion: manifest.document_version } });
  await tx.insurancePolicy.update({ where: { id: policyId }, data: { benefitsSnapshot: snapshot } });

  return {
    policyCreated,
    documentCreated,
    versionCreated: version.versionCreated,
    objectCreated: version.objectCreated,
    handoff: {
      access_scope: 'PRIVATE_POLICY',
      policy_number: manifest.policy_number,
      policy_id: policyId,
      owner_customer_id: owner.id,
      document_id: documentId,
      document_version: manifest.document_version,
      pdf_version_id: pdfVersionId,
      pdf_sha256: pdfSha256,
      markdown_sha256: mdSha256,
    },
  };
}
