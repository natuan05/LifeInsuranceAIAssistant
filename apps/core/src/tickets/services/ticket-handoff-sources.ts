import { NotFoundException } from '@nestjs/common';
import { isOriginalPublicManifestPdf, loadPublicManifestEntries } from '../../agent/services/agent-access.service';
import type { Prisma } from '../../generated/prisma/client';
import type { PolicyService } from '../../policies/services/policy.service';
import type { handoffView } from '../agent-ticket-proposal';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Keep the confirmed summary and recheck access before projecting its document metadata. */
export async function projectHandoffSources(tx: Prisma.TransactionClient, policies: PolicyService,
  actorId: string, role: 'STAFF' | 'CUSTOMER', handoff: ReturnType<typeof handoffView>) {
  if (!handoff) return null;
  const documents = handoff.sources.flatMap(source => source.kind === 'DOCUMENT' &&
    uuid.test(source.documentId) && uuid.test(source.versionId) ? [{ id: source.versionId, documentId: source.documentId }] : []);
  const versions = documents.length ? await tx.documentVersion.findMany({
    where: { isActive: true, OR: documents },
    select: { id: true, documentId: true, versionNumber: true, checksumSha256: true,
      document: { select: { accessScope: true, currentVersion: true, policyId: true, ownerCustomerId: true,
        product: { select: { isActive: true } } } } },
  }) : [];
  const manifests = new Map(loadPublicManifestEntries().map(entry => [entry.businessDocumentId, entry]));
  const allowed = new Set<string>();
  const privatePolicies = new Set<string>();
  for (const version of versions) {
    const document = version.document;
    if (document.accessScope === 'PRIVATE_POLICY' && document.policyId) privatePolicies.add(document.policyId);
    if (document.accessScope !== 'PUBLIC' || document.policyId || document.ownerCustomerId ||
      document.currentVersion !== version.versionNumber || !document.product?.isActive) continue;
    const entry = manifests.get(version.documentId);
    if (entry && entry.ragVersion === version.versionNumber && !isOriginalPublicManifestPdf(entry, version)) continue;
    allowed.add(`${version.documentId}:${version.id}`);
  }
  for (const policyId of privatePolicies) {
    try {
      const catalog = await policies.citationCatalog(tx, actorId, role, policyId);
      for (const item of catalog.items) {
        if (item.accessScope === 'PRIVATE_POLICY') allowed.add(`${item.documentId}:${item.versionId}`);
      }
    } catch (error) {
      if (!(error instanceof NotFoundException)) throw error;
    }
  }
  return { ...handoff, sources: handoff.sources.filter(source => source.kind !== 'DOCUMENT' ||
    allowed.has(`${source.documentId}:${source.versionId}`)) };
}
