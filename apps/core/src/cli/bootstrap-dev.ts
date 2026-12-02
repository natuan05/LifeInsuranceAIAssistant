import 'reflect-metadata';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { bootstrapInTransaction, newDevManifest, sharedDevPassword } from './dev-accounts';
import { publishOriginalPublicPdfs, publishPrivateDemoPolicy, seedPoliciesInTransaction } from './dev-policies';
import { loadOriginalPublicPdfs } from './dev-policy-source';
import { localFixtureStorage } from './dev-policy-storage';

const originalCommand = '--publish-public-originals';
const privateDemoCommand = '--publish-private-demo';
const publishing = process.argv[3] === originalCommand;
const publishingPrivateDemo = process.argv[3] === privateDemoCommand;
async function main() {
  const cloudRds = process.env.ALLOW_CLOUD_RDS_SEED === 'true' && Boolean(process.env.PGHOST);
  if (process.argv[2] !== '--compose-local' || process.env.NODE_ENV !== 'development'
    || process.env.LOCAL_DEV_SEED !== 'true' || (!cloudRds && process.env.PGHOST !== 'postgres') || !existsSync('/.dockerenv')
    || process.argv.length !== (publishing || publishingPrivateDemo ? 4 : 3)) throw new Error();
  const originals = publishing ? loadOriginalPublicPdfs('/public-original-pdfs') : null;
  const host = process.env.PGHOST ?? 'postgres';
  const port = Number(process.env.PGPORT ?? '5432');
  const password = readFileSync('/credentials/admin/password', 'utf8').trim();
  if (password.length < 16 || password.length > 128 || /[\r\n\0]/.test(password)) throw new Error();
  const client = new PrismaClient({ adapter: new PrismaPg({ host, port,
    user: 'admin_runtime', database: 'life_insurance', password,
    ssl: process.env.PGSSLMODE === 'require' ? { rejectUnauthorized: false } : undefined,
    max: 2, connectionTimeoutMillis: 5000 }) });
  try {
    if (originals) {
      const storage = localFixtureStorage();
      try {
        const result = await client.$transaction(tx => publishOriginalPublicPdfs(tx, storage, originals),
          { timeout: 120000, maxWait: 120000 });
        console.log(`Local Public original PDFs: ${originals.length} verified, ${result.versionsCreated} versions created, ${result.objectsCreated} objects uploaded/restored, ${result.documentsPromoted} current versions updated.`);
        console.log('Open Products through the local gateway documented in docs/operations/getting-started.md. PDFs are served from the MinIO Docker volume. No host PDF, credential or account file was created.');
      } finally { storage.close(); }
      return;
    }
    if (publishingPrivateDemo) {
      const storage = localFixtureStorage();
      const directory = process.env.DEV_POLICY_DATA_DIR
        ? resolve(process.env.DEV_POLICY_DATA_DIR, 'private/DEMO-HTHP-0001')
        : resolve(__dirname, '../../../../data/private/DEMO-HTHP-0001');
      try {
        const result = await client.$transaction(tx => publishPrivateDemoPolicy(tx, storage, directory),
          { timeout: 120000, maxWait: 120000 });
        console.log(JSON.stringify(result.handoff));
      } finally { storage.close(); }
      return;
    }
    const result = await client.$transaction(async tx => {
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(6213, 1100)`;
      const accounts = await bootstrapInTransaction(tx, client, newDevManifest());
      return { accounts };
    }, { timeout: 60000, maxWait: 60000 });
    console.log('Local dev seed: ' + result.accounts.filter(row => row.created).length + ' created, ' + result.accounts.filter(row => !row.created).length + ' preserved.');
    console.log('Public LOCAL fixture password: ' + sharedDevPassword + '. Account list: docs/operations/getting-started.md (section 7) in Git.');
    const different = result.accounts.filter(row => !row.initialPasswordValid).map(row => row.accountCode);
    if (different.length) console.log('Existing passwords preserved for: ' + different.join(', ') + '. Shared initial password does not match; see upgrade note in docs/operations/getting-started.md (section 7).');
    const storage = localFixtureStorage();
    try {
      const policies = await client.$transaction(tx => seedPoliciesInTransaction(tx, storage), { timeout: 120000, maxWait: 120000 });
      console.log(`Synthetic policy seed: ${policies.productsCreated} products, ${policies.policiesCreated} policies, ${policies.documentsCreated} documents, ${policies.versionsCreated} versions created; ${policies.policiesPreserved} policies preserved; ${policies.objectsCreated} PDFs uploaded/restored.`);
      console.log('PDFs stay private in the MinIO Docker volume; no host PDF or credential file was created. Open the gateway Staff Customers page; access URLs and account commands are in docs/operations/getting-started.md.');
    } finally { storage.close(); }
  } finally { await client.$disconnect(); }
}
void main().catch(() => {
  console.error(publishing
    ? 'Local Public PDF import failed. Check the read-only Public PDF mount, original SHA-256 checksums, standard local seed, reserved versions and MinIO access.'
    : 'Local dev seed failed. Check schema, local-only configuration, reserved identities, PDF fonts and MinIO access; existing data is not reset.');
  process.exitCode = 1;
});
