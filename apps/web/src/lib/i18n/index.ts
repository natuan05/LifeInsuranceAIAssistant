import { AuthError } from '@/lib/auth-api';
import { ConversationError } from '@/lib/conversation-api';
import { messagesEn, type MessageDictionary, type MessageKey } from './messages.en';
import { messagesVi } from './messages.vi';
import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALE_STORAGE_KEY, normalizeLocale, type Locale } from './types';

export { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALE_STORAGE_KEY, normalizeLocale };
export type { Locale, MessageKey };

const dictionaries: Record<Locale, MessageDictionary> = {
  en: messagesEn,
  vi: messagesVi,
};

export type TranslateFn = (key: MessageKey, params?: Record<string, string | number>) => string;

export function createTranslator(locale: Locale): TranslateFn {
  const dict = dictionaries[locale] ?? messagesEn;
  return (key, params) => {
    const template = dict[key] ?? messagesEn[key];
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (_, token: string) =>
      Object.prototype.hasOwnProperty.call(params, token) ? String(params[token]) : `{${token}}`,
    );
  };
}

export function localeTag(locale: Locale): string {
  return locale === 'vi' ? 'vi-VN' : 'en-GB';
}

export function formatDate(iso: string | null | undefined, locale: Locale): string {
  if (!iso) return createTranslator(locale)('common.notProvided');
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(localeTag(locale), { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}

export function formatDateShort(iso: string | null | undefined, locale: Locale): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-US', {
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function formatDateTime(iso: string | null | undefined, locale: Locale): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(localeTag(locale), {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function formatTime(iso: string | null | undefined, locale: Locale): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(localeTag(locale), {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatDateCompact(iso: string | null | undefined, locale: Locale): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(localeTag(locale), {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function formatPaymentFrequency(frequency: string | null | undefined, t: TranslateFn): string | null {
  if (!frequency) return null;
  const upper = frequency.toUpperCase();
  if (upper === 'ANNUAL') return t('policies.frequency.ANNUAL');
  if (upper === 'SEMI_ANNUAL') return t('policies.frequency.SEMI_ANNUAL');
  if (upper === 'QUARTERLY') return t('policies.frequency.QUARTERLY');
  if (upper === 'MONTHLY') return t('policies.frequency.MONTHLY');
  if (upper === 'SINGLE') return t('policies.frequency.SINGLE');
  return frequency.toLowerCase().replaceAll('_', ' ');
}

export function formatPolicyStatus(status: 'ACTIVE' | 'LAPSED' | 'MATURED' | 'PENDING', t: TranslateFn): string {
  switch (status) {
    case 'ACTIVE':
      return t('policies.status.ACTIVE');
    case 'LAPSED':
      return t('policies.status.LAPSED');
    case 'MATURED':
      return t('policies.status.MATURED');
    case 'PENDING':
      return t('policies.status.PENDING');
    default:
      return status;
  }
}

export function formatDocumentKind(
  kind: 'POLICY' | 'POLICY_DRAFT' | 'TERMS' | 'PRODUCT_GUIDE' | 'ENDORSEMENT',
  t: TranslateFn,
): string {
  switch (kind) {
    case 'POLICY':
      return t('policies.kind.POLICY');
    case 'POLICY_DRAFT':
      return t('policies.kind.POLICY_DRAFT');
    case 'TERMS':
      return t('policies.kind.TERMS');
    case 'PRODUCT_GUIDE':
      return t('policies.kind.PRODUCT_GUIDE');
    case 'ENDORSEMENT':
      return t('policies.kind.ENDORSEMENT');
    default:
      return kind;
  }
}

export function formatTicketStatus(
  status: 'OPEN' | 'ASSIGNED' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED',
  t: TranslateFn,
): string {
  switch (status) {
    case 'OPEN':
      return t('tickets.status.OPEN');
    case 'ASSIGNED':
      return t('tickets.status.ASSIGNED');
    case 'IN_PROGRESS':
      return t('tickets.status.IN_PROGRESS');
    case 'RESOLVED':
      return t('tickets.status.RESOLVED');
    case 'CLOSED':
      return t('tickets.status.CLOSED');
    default:
      return status;
  }
}

export function formatConversationChannel(entryType: string, t: TranslateFn): string {
  switch (entryType) {
    case 'AI':
      return t('chat.channel.AI');
    case 'REQUEST':
      return t('chat.channel.REQUEST');
    case 'DIRECT':
      return t('chat.channel.DIRECT');
    case 'TRANSFERRED':
      return t('chat.channel.TRANSFERRED');
    default:
      return entryType;
  }
}

export function formatConversationSubject(subject: string | null | undefined, t: TranslateFn): string {
  const trimmed = (subject ?? '').trim();
  if (!trimmed || trimmed === 'Cuộc trò chuyện' || trimmed === 'Conversation') {
    return t('chat.defaultSubject');
  }
  if (trimmed === 'Yêu cầu Staff hỗ trợ' || trimmed === 'Staff support request') {
    return t('chat.defaultHandoffSubject');
  }
  return trimmed;
}

const ACCEPTED_SYSTEM_RE = /^Staff (.+) has accepted your request and will respond as soon as possible\.$/;
const TAKEOVER_SYSTEM_RE = /^Staff (.+) has taken over the conversation and will assist you directly\.$/;

export function formatSystemMessage(content: string, t: TranslateFn): string {
  const accepted = ACCEPTED_SYSTEM_RE.exec(content);
  if (accepted) return t('transcript.systemAccepted', { name: accepted[1] });
  const takeover = TAKEOVER_SYSTEM_RE.exec(content);
  if (takeover) return t('transcript.systemTakeover', { name: takeover[1] });
  return content;
}

const TICKET_CODE_RE = /#([A-Z0-9-]+)/i;

export function formatNotificationTitle(kind: string, rawTitle: string | null | undefined, t: TranslateFn): string {
  const raw = (rawTitle ?? '').trim();
  switch (kind) {
    case 'HANDOFF_REQUESTED':
      return t('notifications.kind.HANDOFF_REQUESTED');
    case 'CUSTOMER_MESSAGE_UNREAD':
      return t('notifications.kind.CUSTOMER_MESSAGE_UNREAD');
    case 'TICKET_CREATED':
      return t('notifications.kind.TICKET_CREATED');
    case 'TICKET_ACCEPTED':
      return t('notifications.kind.TICKET_ACCEPTED');
    case 'TICKET_STATUS_CHANGED':
      return t('notifications.kind.TICKET_STATUS_CHANGED');
    case 'STAFF_ACCEPTED_HANDOFF':
      if (/tiếp quản|taken over/i.test(raw)) {
        return t('notifications.kind.STAFF_TOOK_OVER');
      }
      return t('notifications.kind.STAFF_ACCEPTED_HANDOFF');
    case 'SUPPORT_TICKET_CREATED': {
      const code = TICKET_CODE_RE.exec(raw)?.[1];
      return code
        ? t('notifications.kind.SUPPORT_TICKET_CREATED_CODE', { code })
        : t('notifications.kind.SUPPORT_TICKET_CREATED');
    }
    case 'STAFF_MESSAGE_UNREAD':
      return t('notifications.kind.STAFF_MESSAGE_UNREAD');
    default:
      if (raw && raw !== 'Thông báo mới' && raw !== 'New notification') return raw;
      return t('notifications.kind.DEFAULT');
  }
}

export function formatTicketConfirmationText(textVersion: string, rawText: string, t: TranslateFn): string {
  if (textVersion === 'ticket-v1') {
    return t('ticketConfirm.textV1');
  }
  return rawText;
}

const CATALOG_PRODUCT_SUMMARY_KEYS: Record<string, MessageKey> = {
  'PUB-XANH-PHU-QUY': 'products.catalogSummary.PUB-XANH-PHU-QUY',
  'PUB-XANH-TUONG-LAI': 'products.catalogSummary.PUB-XANH-TUONG-LAI',
  'PUB-XANH-UOC-MO': 'products.catalogSummary.PUB-XANH-UOC-MO',
  'PUB-HTHP-GTBV-V2': 'products.catalogSummary.PUB-HTHP-GTBV-V2',
  'PUB-DU-PHONG-XANH': 'products.catalogSummary.PUB-DU-PHONG-XANH',
  'PUB-HO-VE-XANH': 'products.catalogSummary.PUB-HO-VE-XANH',
  'PUB-LA-CHAN-XANH': 'products.catalogSummary.PUB-LA-CHAN-XANH',
};

export function formatProductSummary(
  product: { productCode: string; summary: string | null },
  t: TranslateFn,
): string | null {
  if (!product.summary) return null;
  const key = CATALOG_PRODUCT_SUMMARY_KEYS[product.productCode];
  if (key) return t(key);
  return product.summary;
}

export function formatAuthError(error: unknown, t: TranslateFn): string {
  if (error instanceof AuthError) {
    if (error.status === 401) return t('errors.auth401');
    if (error.status === 400) return t('errors.auth400');
    if (error.status === 429) {
      return error.retryAfter
        ? t('errors.auth429Seconds', { seconds: error.retryAfter })
        : t('errors.auth429');
    }
    if (error.status === 403) return t('errors.auth403');
  }
  return t('errors.authNetwork');
}

export function formatConversationError(error: unknown, t: TranslateFn): string {
  if (error instanceof ConversationError) {
    if (error.status === 401) return t('errors.conv401');
    if (error.status === 403 || error.status === 404) return t('errors.conv403');
    if (error.status === 409) return t('errors.conv409');
    if (error.status === 429) return t('errors.conv429');
  }
  return t('errors.convGeneric');
}

