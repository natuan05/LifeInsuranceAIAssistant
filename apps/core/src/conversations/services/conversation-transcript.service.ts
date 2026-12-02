import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { validateContract } from '../../agent/hmac';
import { isOriginalPublicManifestPdf, loadPublicManifestEntries } from '../../agent/services/agent-access.service';
import { Prisma } from '../../generated/prisma/client';
import { PolicyService } from '../../policies/services/policy.service';
import { agentTurnProgressStages, type AgentTurnDto, type TranscriptTicketDraftDto } from '../dto/conversation-workflow-response.dto';
import type { MessageQueryDto } from '../dto/message-query.dto';
import { ConversationAccessService } from './conversation-access.service';
import { ConversationSessionService, type ConversationRequest, type ConversationRole } from './conversation-session.service';
import { decodeMessageCursor, encodeMessageCursor } from './message-cursor';
const triggerSelect = { id: true, senderType: true, triggerRun: { select: {
  id: true, conversationId: true, messageId: true, status: true, progressStage: true, failure: true,
} } } satisfies Prisma.MessageSelect;
const select = { ...triggerSelect, sequence: true, content: true, createdAt: true, readAt: true, citations: true,
  sender: { select: { customerProfile: { select: { fullName: true } }, staffProfile: { select: { fullName: true } } } },
} satisfies Prisma.MessageSelect;
type Row = Prisma.MessageGetPayload<{ select: typeof select }>;
type SourceLocation = { pages?: number[]; clause?: string; anchor?: string };
type CitationRef = { documentId: string; versionId: string; ordinal: number; page: number | null; sourceLocation: SourceLocation | null };
type Citation = CitationRef & { label: string; pageVerified: boolean; productId?: string; policyId?: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const turnOutcomeCodes = new Set(['DEADLINE_EXCEEDED', 'BUDGET_EXHAUSTED', 'MODEL_ERROR', 'OUTPUT_INVALID', 'PERMISSION_DENIED',
  'ATTEMPT_INVALID', 'SOURCE_UNAVAILABLE', 'INTERNAL', 'STAFF_TAKEOVER', 'CANCELLED_BY_CORE']);

function agentTurn(conversationId: string, message: Prisma.MessageGetPayload<{ select: typeof triggerSelect }>): AgentTurnDto | undefined {
  const run = message.triggerRun;
  if (message.senderType !== 'CUSTOMER' || run?.conversationId !== conversationId || run.messageId !== message.id) return;
  const turn: AgentTurnDto = { id: run.id, messageId: message.id, status: run.status };
  const stage = agentTurnProgressStages.find(candidate => candidate === run.progressStage);
  if (run.status === 'RUNNING' && stage) turn.progressStage = stage;
  if (run.status === 'FAILED' || run.status === 'CANCELLED') {
    const failure = run.failure;
    const code = failure && typeof failure === 'object' && !Array.isArray(failure) ? failure.code : null;
    turn.outcome = { code: typeof code === 'string' && turnOutcomeCodes.has(code) ? code : 'INTERNAL' };
  }
  return turn;
}

function positiveInteger(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= max;
}

function readSourceLocation(value: Prisma.JsonValue | undefined): SourceLocation | null {
  if (value === undefined || value === null) return null;
  try {
    return validateContract<SourceLocation>('EvidenceLocation', value);
  } catch (error) {
    if (!(error instanceof Error) || !('code' in error) || error.code !== 'SCHEMA_INVALID') throw error;
    return null;
  }
}

@Injectable()
export class ConversationTranscriptService {
  constructor(private readonly session: ConversationSessionService, private readonly access: ConversationAccessService,
    private readonly policies: PolicyService) {}
  readState(request: ConversationRequest, role: ConversationRole, id: string) {
    return this.session.read(request, role, async (tx, actorId) => {
      if (role === 'STAFF') await this.access.requireTranscript(tx, actorId, id);
      else await this.access.requireCustomer(tx, actorId, id);
      const where = { conversationId: id, audience: 'CUSTOMER_VISIBLE' as const, senderType: role };
      const unread = await tx.message.aggregate({ where: { ...where, readAt: null }, _min: { sequence: true } });
      // Never infer read receipts beyond an unread hole in legacy history.
      const through = unread._min.sequence !== null ? unread._min.sequence - 1n
        : (await tx.message.aggregate({ where, _max: { sequence: true } }))._max.sequence ?? 0n;
      return { readThroughSequence: through.toString() };
    });
  }
  messages(request: ConversationRequest, role: ConversationRole, id: string, query: MessageQueryDto) {
    return this.session.read(request, role, async (tx, actorId) => {
      if (role === 'STAFF') await this.access.requireTranscript(tx, actorId, id);
      else await this.access.requireCustomer(tx, actorId, id);
      if (query.before !== undefined && query.after !== undefined) throw new BadRequestException();
      const direction = query.before ? 'before' : query.after ? 'after' : 'latest';
      const boundary = direction === 'latest' ? null : decodeMessageCursor((query.before ?? query.after)!, actorId, id, role, direction);
      const where: Prisma.MessageWhereInput = { conversationId: id, audience: 'CUSTOMER_VISIBLE' };
      const rows = await tx.message.findMany({ where: { ...where, ...(boundary !== null ? {
        sequence: direction === 'before' ? { lt: boundary } : { gt: boundary } } : {}) },
        orderBy: { sequence: direction === 'after' ? 'asc' : 'desc' }, take: query.limit + 1, select });
      const more = rows.length > query.limit;
      const visible = rows.slice(0, query.limit);
      if (direction !== 'after') visible.reverse();
      const first = visible[0]?.sequence ?? boundary ?? 0n;
      const last = visible.at(-1)?.sequence ?? boundary ?? 0n;
      const hasMoreBefore = direction !== 'after' ? more : !!await tx.message.findFirst({ where: {
        ...where, sequence: visible.length ? { lt: first } : { lte: first } }, select: { id: true } });
      const hasMoreAfter = direction === 'after' ? more : direction === 'latest' ? false : !!await tx.message.findFirst({ where: {
        ...where, sequence: visible.length ? { gt: last } : { gte: last } }, select: { id: true } });
      const citations = await this.citations(tx, actorId, role, id, visible);
      const agentTurns = query.turnMessageIds === undefined ? undefined : await this.requestedAgentTurns(tx, role, id, query.turnMessageIds);
      const drafts = await this.ticketDrafts(tx, actorId, role, id, visible);
      return { items: visible.map(row => {
        const run = role === 'CUSTOMER' ? agentTurn(id, row) : undefined;
        const ticketDrafts = drafts.get(row.id);
        return { id: row.id, sequence: row.sequence.toString(), senderType: row.senderType,
          sender: { displayName: row.senderType === 'CUSTOMER' ? row.sender?.customerProfile?.fullName ?? 'Customer'
            : row.senderType === 'STAFF' ? row.sender?.staffProfile?.fullName ?? 'Staff' : row.senderType === 'AI_AGENT' ? 'AI assistant' : 'System' },
          content: row.content, createdAt: row.createdAt.toISOString(), readAt: row.readAt ? row.readAt.toISOString() : null,
          citations: citations.get(row.id) ?? [], ...(run ? { agentRun: run } : {}), ...(ticketDrafts ? { ticketDrafts } : {}) };
      }), ...(agentTurns === undefined ? {} : { agentTurns }),
        pageInfo: { beforeCursor: visible.length || boundary !== null ? encodeMessageCursor(actorId, id, role, 'before', first) : null,
          afterCursor: encodeMessageCursor(actorId, id, role, 'after', last), hasMoreBefore, hasMoreAfter } };
    });
  }
  private async requestedAgentTurns(tx: Prisma.TransactionClient, role: ConversationRole, conversationId: string, messageIds: string) {
    if (role !== 'CUSTOMER') return [];
    const ids = [...new Set(messageIds.toLowerCase().split(','))];
    const rows = await tx.message.findMany({ where: { id: { in: ids }, conversationId, senderType: 'CUSTOMER', audience: 'CUSTOMER_VISIBLE' },
      orderBy: { sequence: 'asc' }, select: triggerSelect });
    return rows.flatMap(row => {
      const run = agentTurn(conversationId, row);
      return run ? [run] : [];
    });
  }

  private async ticketDrafts(tx: Prisma.TransactionClient, actorId: string, role: ConversationRole, conversationId: string, rows: Row[]) {
    const result = new Map<string, TranscriptTicketDraftDto[]>();
    const ids = rows.filter(row => row.senderType === 'AI_AGENT').map(row => row.id);
    if (role !== 'CUSTOMER' || !ids.length) return result;
    const drafts = await tx.ticketDraft.findMany({ where: { sourceMessageId: { in: ids }, customerId: actorId, conversationId },
      select: { id: true, sourceMessageId: true, state: true, expiresAt: true }, orderBy: { sourceActionIndex: 'asc' } });
    const now = new Date();
    for (const draft of drafts) {
      if (!draft.sourceMessageId) continue;
      const proposals = result.get(draft.sourceMessageId) ?? [];
      proposals.push({ id: draft.id, expiresAt: draft.expiresAt.toISOString(),
        state: draft.state === 'DRAFT' && draft.expiresAt <= now ? 'EXPIRED' : draft.state });
      result.set(draft.sourceMessageId, proposals);
    }
    return result;
  }
  private async citations(tx: Prisma.TransactionClient, actorId: string, role: ConversationRole, id: string, rows: Row[]) {
    const candidates = new Map<string, CitationRef[]>();
    for (const row of rows) {
      const list = Array.isArray(row.citations) ? row.citations.slice(0, 20) : [];
      candidates.set(row.id, list.flatMap((value, index) => {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
        const { documentId, versionId, page } = value;
        if (typeof documentId !== 'string' || !uuid.test(documentId) || typeof versionId !== 'string' || !uuid.test(versionId)) return [];
        const sourceLocation = readSourceLocation(value.sourceLocation);
        const legacyPage = positiveInteger(page, 1000000) ? page : null;
        if (!sourceLocation && legacyPage === null) return [];
        const ordinal = positiveInteger(value.ordinal, 20) ? value.ordinal : index + 1;
        return [{ documentId: documentId.toLowerCase(), versionId: versionId.toLowerCase(), ordinal, sourceLocation,
          page: sourceLocation ? sourceLocation.pages?.[0] ?? null : legacyPage }];
      }));
    }
    const pairs = [...new Map([...candidates.values()].flat().map(c => [c.versionId + ':' + c.documentId, c])).values()];
    const result = new Map<string, Citation[]>(); if (!pairs.length) return result;
    const conversation = await tx.conversation.findUniqueOrThrow({ where: { id }, select: { linkedPolicyId: true } });
    let allowed: Set<string> | null = null;
    if (conversation.linkedPolicyId) {
      try {
        const catalog = await this.policies.citationCatalog(tx, actorId, role, conversation.linkedPolicyId);
        allowed = new Set(catalog.items.map(v => v.versionId + ':' + v.documentId));
      } catch (error) { if (error instanceof NotFoundException) return result; throw error; }
    }
    const scopeFilter = allowed === null
      ? {
          OR: [
            { accessScope: 'PUBLIC' as const, policyId: null, ownerCustomerId: null },
            role === 'CUSTOMER'
              ? { accessScope: 'PRIVATE_POLICY' as const, ownerCustomerId: actorId }
              : { accessScope: 'PRIVATE_POLICY' as const, owner: { assignments: { some: { staffId: actorId, isActive: true } } } },
          ],
        }
      : undefined;
    const versions = await tx.documentVersion.findMany({ where: { isActive: true,
      OR: pairs.filter(p => allowed === null || allowed.has(p.versionId + ':' + p.documentId)).map(p => ({ id: p.versionId, documentId: p.documentId })),
      ...(scopeFilter ? { document: scopeFilter } : {}),
    }, select: { id: true, documentId: true, versionNumber: true, checksumSha256: true,
      document: { select: { title: true, accessScope: true, currentVersion: true, productId: true, policyId: true, product: { select: { isActive: true } } } } } });
    const found = new Map(versions.map(v => [v.id + ':' + v.documentId, v]));
    const originals = new Map(loadPublicManifestEntries().map(entry => [entry.businessDocumentId, entry]));
    for (const [messageId, list] of candidates) result.set(messageId, list.flatMap<Citation>(c => {
      const version = found.get(c.versionId + ':' + c.documentId);
      if (!version) return [];
      const document = version.document;
      const entry = document.accessScope === 'PUBLIC' ? originals.get(c.documentId) : undefined;
      const isOriginal = entry !== undefined && isOriginalPublicManifestPdf(entry, version);
      if (entry && version.versionNumber === entry.ragVersion && !isOriginal) return [];
      const current = document.currentVersion === version.versionNumber;
      if (c.sourceLocation && document.accessScope === 'PUBLIC' && (!current || (entry && !document.product?.isActive))) return [];
      const pages = c.sourceLocation?.pages;
      const productId = document.productId;
      const label = document.title;
      if (entry && isOriginal && productId && current && document.product?.isActive && pages?.length && pages.every(page => page <= entry.sourcePageCount)) {
        return [{ ...c, label, productId, pageVerified: true }];
      }
      if (document.accessScope === 'PRIVATE_POLICY' && document.policyId && current && pages?.length) {
        return [{ ...c, label, policyId: document.policyId, pageVerified: true }];
      }
      return [{ ...c, label, pageVerified: false }];
    }));
    return result;
  }
}
