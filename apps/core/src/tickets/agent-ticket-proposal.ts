// Agent PROPOSE_TICKET → Customer ticket draft (I07 "Nối PROPOSE_TICKET vào draft"). Pure functions: the caller runs
// them inside the transaction that accepts the Agent RESULT, so the draft exists exactly when the event is accepted.
//
// Interim source check (contracts/agent-v1.md 6.1 is still open): an `evidence:<id>` ref is trusted only when the same
// RESULT cites that evidence and Core has already resolved the citation to a document/version the run may read. A
// `core:<op>` ref cannot be re-checked by Core yet, so it is kept and shown as not re-verified by Core.

import { BadRequestException } from '@nestjs/common';
import { ticketContent } from './dto/ticket-content';
import { clipSafeText, redactPiiText } from './pii-redaction';

export type TicketHandoffSummary = {
  request: string;
  context: string;
  customer_statements: string[];
  verified_findings: Array<{ text: string; source_refs: string[] }>;
  attempted_steps: string[];
  pending_issues: string[];
};

/** A citation of the same RESULT after Core checked it against the run's scope. */
export type ResolvedEvidence = {
  documentId: string;
  versionId: string;
  title: string;
  documentType: string;
  page: number | null;
  pageVerified?: boolean;
  clause: string | null;
  anchor: string | null;
};

export type HandoffSource =
  | ({ ref: string; kind: 'DOCUMENT'; verifiedByCore: true } & ResolvedEvidence)
  | { ref: string; kind: 'CORE_RESULT'; verifiedByCore: false };

export type AgentHandoffPayload = {
  schemaVersion: 1;
  origin: 'AGENT';
  runId: string;
  summary: TicketHandoffSummary;
  sources: HandoffSource[];
};

export const AGENT_DRAFT_TTL_MS = 30 * 60_000;
const TITLE_MAX = 255;
const DESCRIPTION_MAX = 4000;

function clip(text: string, max: number): string {
  const chars = Array.from(text.replace(/\s+/g, ' ').trim());
  if (chars.length <= max) return chars.join('');
  let cut = chars.slice(0, max - 1).join('');
  const openBracket = cut.lastIndexOf('[đã ẩn ');
  if (openBracket >= 0 && !cut.slice(openBracket).includes(']')) {
    cut = cut.slice(0, openBracket).trimEnd();
  } else {
    const space = cut.lastIndexOf(' ');
    cut = (space > max / 2 ? cut.slice(0, space) : cut).trimEnd();
  }
  return (cut || chars.slice(0, max - 1).join('').trimEnd()) + '…';
}

/** Defense-in-depth PII redaction across all six Agent TicketHandoffSummary groups before creating a draft. */
export function redactTicketHandoffSummary(summary: TicketHandoffSummary): TicketHandoffSummary {
  return {
    request: clipSafeText(redactPiiText(summary.request), 1000),
    context: clipSafeText(redactPiiText(summary.context), 1000),
    customer_statements: summary.customer_statements.map(item => clipSafeText(redactPiiText(item), 500)),
    verified_findings: summary.verified_findings.map(finding => ({
      text: clipSafeText(redactPiiText(finding.text), 500),
      source_refs: [...finding.source_refs],
    })),
    attempted_steps: summary.attempted_steps.map(item => clipSafeText(redactPiiText(item), 500)),
    pending_issues: summary.pending_issues.map(item => clipSafeText(redactPiiText(item), 500)),
  };
}

/** Bounded draft content; a proposal without valid Ticket content has no projection. */
export function projectProposal(summary: TicketHandoffSummary): { title: string; description: string } | null {
  const safe = redactTicketHandoffSummary(summary);
  const request = safe.request.trim();
  if (!request) return null;
  const title = clip(request, TITLE_MAX);
  const parts = [request];
  if (safe.context.trim()) parts.push(`Bối cảnh: ${safe.context.trim()}`);
  const issues = safe.pending_issues.map(item => item.trim()).filter(Boolean);
  if (issues.length) parts.push(`Còn vướng:\n${issues.map(item => `- ${item}`).join('\n')}`);
  const joined = Array.from(parts.join('\n\n'));
  const description = joined.length <= DESCRIPTION_MAX ? joined.join('') : clipSafeText(joined.join(''), DESCRIPTION_MAX);
  try {
    const content = ticketContent({ title, description });
    return { title: content.title, description: content.description };
  } catch (error) {
    if (error instanceof BadRequestException) return null;
    throw error;
  }
}

/**
 * Source registry of a summary, or `null` when a verified finding points at evidence Core did not validate in this
 * RESULT (no trusted draft is created then). Refs keep first-use order and appear once.
 */
export function resolveHandoffSources(summary: TicketHandoffSummary, evidence: ReadonlyMap<string, ResolvedEvidence>): HandoffSource[] | null {
  const sources: HandoffSource[] = [];
  const seen = new Set<string>();
  for (const finding of summary.verified_findings) {
    if (!finding.text.trim() || !finding.source_refs.length) return null;
    for (const ref of finding.source_refs) {
      if (seen.has(ref)) continue;
      seen.add(ref);
      const separator = ref.indexOf(':');
      const kind = ref.slice(0, separator), id = ref.slice(separator + 1);
      if (separator < 1 || !id) return null;
      if (kind === 'evidence') {
        const resolved = evidence.get(id);
        if (!resolved) return null;
        sources.push({ ref, kind: 'DOCUMENT', verifiedByCore: true, ...resolved });
      } else if (kind === 'core') {
        sources.push({ ref, kind: 'CORE_RESULT', verifiedByCore: false });
      } else {
        return null; // message:/unknown refs are never a verified finding
      }
    }
  }
  return sources;
}

export function buildHandoffPayload(runId: string, summary: TicketHandoffSummary, sources: HandoffSource[]): AgentHandoffPayload {
  const safe = redactTicketHandoffSummary(summary);
  return {
    schemaVersion: 1,
    origin: 'AGENT',
    runId,
    summary: {
      request: safe.request,
      context: safe.context,
      customer_statements: [...safe.customer_statements],
      verified_findings: safe.verified_findings.map(f => ({ text: f.text, source_refs: [...f.source_refs] })),
      attempted_steps: [...safe.attempted_steps],
      pending_issues: [...safe.pending_issues],
    },
    sources,
  };
}

const isStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string');

/** Validates a stored payload before it is shown or copied into a ticket snapshot; anything else is treated as absent. */
export function readHandoffPayload(value: unknown): AgentHandoffPayload | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const p = value as Record<string, unknown>;
  const s = p.summary as Record<string, unknown> | undefined;
  if (p.schemaVersion !== 1 || p.origin !== 'AGENT' || typeof p.runId !== 'string' || !s || typeof s !== 'object') return null;
  if (typeof s.request !== 'string' || typeof s.context !== 'string' || !isStringArray(s.customer_statements) ||
    !isStringArray(s.attempted_steps) || !isStringArray(s.pending_issues) || !Array.isArray(s.verified_findings) ||
    !Array.isArray(p.sources)) return null;
  for (const f of s.verified_findings as unknown[]) {
    if (!f || typeof f !== 'object' || typeof (f as Record<string, unknown>).text !== 'string' ||
      !isStringArray((f as Record<string, unknown>).source_refs)) return null;
  }
  for (const source of p.sources as unknown[]) {
    const src = source as Record<string, unknown>;
    if (!src || typeof src !== 'object' || typeof src.ref !== 'string') return null;
    if (src.kind === 'DOCUMENT') {
      if (src.verifiedByCore !== true || typeof src.documentId !== 'string' || typeof src.versionId !== 'string' ||
        typeof src.title !== 'string') return null;
      if (src.pageVerified !== undefined && typeof src.pageVerified !== 'boolean') return null;
      if (src.pageVerified && !(typeof src.page === 'number' && Number.isSafeInteger(src.page) && src.page > 0)) return null;
    } else if (src.kind !== 'CORE_RESULT' || src.verifiedByCore !== false) return null;
  }
  return value as AgentHandoffPayload;
}

/** Browser projection: the six groups and, per ref, only what is needed to label or open the source through Core. */
export function handoffView(payload: AgentHandoffPayload | null) {
  if (!payload) return null;
  return {
    summary: payload.summary,
    sources: payload.sources.map(source => source.kind === 'DOCUMENT'
      ? { ref: source.ref, kind: source.kind, verifiedByCore: true, title: source.title, documentType: source.documentType,
          documentId: source.documentId, versionId: source.versionId, page: source.pageVerified === true ? source.page : null,
          pageVerified: source.pageVerified === true, clause: source.clause }
      : { ref: source.ref, kind: source.kind, verifiedByCore: false }),
  };
}
