import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
export const ticketConfirmation = { textVersion: 'ticket-v1', text: 'Tôi xác nhận yêu cầu hỗ trợ với nội dung trên.' };
// PostgreSQL text/jsonb reject NUL and unpaired UTF-16 surrogates.
// The Unicode flag keeps valid supplementary characters (including emoji).
export const ticketUnicodePattern = /^[^\uD800-\uDFFF]*$/u;
export function ticketContent(input: { title: string; description: string; policyId?: string | null }) {
  if (typeof input.title !== 'string' || typeof input.description !== 'string') throw new BadRequestException();
  const title = input.title.trim(), description = input.description.trim();
  if (!title || !description || title.includes('\0') || description.includes('\0') || !ticketUnicodePattern.test(title) || !ticketUnicodePattern.test(description) || Array.from(title).length > 255 || Array.from(description).length > 4000) throw new BadRequestException();
  return { title, description, policyId: input.policyId?.trim().toLowerCase() || null };
}
export const ticketHash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** Deep copy with object keys sorted: JSONB does not keep key order, so hashes of stored JSON must not depend on it. */
export function canonicalJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonicalJson((value as Record<string, unknown>)[key])]));
  }
  return value;
}
/** Hash of an Agent handoff payload, stable across a JSONB round trip. */
export const handoffHash = (handoff: unknown) => ticketHash(canonicalJson(handoff));
/** Draft hash: title/description/policyId, plus the Agent handoff payload (summary + sources) when the draft has one. */
export function draftPayloadHash(content: { title: string; description: string; policyId: string | null }, handoff: unknown | null) {
  return handoff == null ? ticketHash(content) : ticketHash({ ...content, handoff: canonicalJson(handoff) });
}
