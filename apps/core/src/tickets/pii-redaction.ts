// Deterministic Vietnamese PII redaction for Core TicketDraft defense-in-depth (mirrors apps/agent/src/life_agent/pii.py).
// Protects TicketDraft projections and stored Agent handoff payloads against hard identifiers and secrets even if an
// upstream proposal bypassed Agent redaction, while preserving names, policy numbers, contract amounts and medical topics.

export const PLACEHOLDER_EMAIL = '[đã ẩn email]';
export const PLACEHOLDER_PHONE = '[đã ẩn SĐT]';
export const PLACEHOLDER_ID = '[đã ẩn giấy tờ]';
export const PLACEHOLDER_ACCOUNT = '[đã ẩn tài khoản]';
export const PLACEHOLDER_SECRET = '[đã ẩn bí mật]';
export const PLACEHOLDER_DOB = '[đã ẩn ngày sinh]';
export const PLACEHOLDER_ADDRESS = '[đã ẩn địa chỉ]';

export const ALL_PLACEHOLDERS = new Set<string>([
  PLACEHOLDER_EMAIL,
  PLACEHOLDER_PHONE,
  PLACEHOLDER_ID,
  PLACEHOLDER_ACCOUNT,
  PLACEHOLDER_SECRET,
  PLACEHOLDER_DOB,
  PLACEHOLDER_ADDRESS,
]);

const PROTECTED_CODE_RE = new RegExp(
  '(?<![A-Za-z0-9-])(?:' +
    'DEMO-HTHP-\\d+|' +
    'HS-DEMO-[A-Z0-9-]+|' +
    'SYN-(?:POL|PER|BEN|RCPT|CONTRACT|HTHP)-[A-Z0-9-]+|' +
    'PUB-[A-Z0-9-]+|' +
    'BH-\\d{4}-\\d+|' +
    '(?:CUS|STF)-\\d+|' +
    'ULP?\\d{2,4}|' +
    '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}' +
    ')(?![A-Za-z0-9-])',
  'giu',
);

const PROTECTED_CODE_EXACT_RE = new RegExp(`^${PROTECTED_CODE_RE.source}$`, 'iu');

const MONEY_SUFFIX_RE = /^\s*(?:đồng|dong|vnd|vnđ|đ(?![\p{L}\p{N}_])|triệu|trieu|tỷ|ty|nghìn|nghin|ngàn|ngan|%)/iu;

const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/gu;

const PHONE_MOBILE_RE =
  /(?<![\dA-Za-z_/-])(?<!\d\.)(?:\+?84[\s.-]?|0)(?:3[2-9]|5[25689]|7[06-9]|8[1-9]|9\d)(?:[\s.-]?\d){7}(?![\dA-Za-z_/-]|\.\d)/gu;

const PHONE_LANDLINE_RE =
  /(?<![\dA-Za-z_/-])(?<!\d\.)(?:\+?84[\s.-]?|0)2(?:[48][\s.-]?\d{4}[\s.-]?\d{4}|[0-35-79]\d[\s.-]?\d{3,4}[\s.-]?\d{3,4})(?![\dA-Za-z_/-]|\.\d)/gu;

const CCCD_STANDALONE_RE = /(?<![\dA-Za-z_/-])(?<!\d\.)0\d{2}(?:[\s-]?\d{3}){3}(?![\dA-Za-z_/-]|\.\d)/gu;

const CARD_CANDIDATE_RE = /(?<![\dA-Za-z_/-])(?<!\d\.)\d(?:[ -]?\d){12,18}(?![\dA-Za-z_/-]|\.\d)/gu;

const STOP_WORDS_SECRET = new Set<string>([
  'không', 'khong', 'của', 'cua', 'mới', 'moi', 'cũ', 'cu', 'để', 'de', 'vào', 'vao',
  'sai', 'đúng', 'dung', 'mạnh', 'manh', 'yếu', 'yeu', 'bảo', 'bao', 'mật', 'mat',
  'đăng', 'dang', 'nhập', 'nhap', 'liên', 'lien', 'tiếp', 'tiep', 'sẽ', 'se', 'tới', 'toi',
  'được', 'duoc', 'nhận', 'nhan', 'gửi', 'gui', 'khi', 'này', 'nay', 'đó', 'do',
  'hợp', 'hop', 'lệ', 'le', 'hết', 'het', 'hạn', 'han', 'tạm', 'tam', 'khóa', 'khoa',
]);

const OTP_PIN_RE = new RegExp(
  '(?<label>(?:mã\\s*otp|ma\\s*otp|(?<![A-Za-z0-9_])otp(?![A-Za-z0-9_])|mã\\s*xác\\s*thực|ma\\s*xac\\s*thuc|' +
    'mã\\s*pin|ma\\s*pin|(?<![A-Za-z0-9_])pin(?![A-Za-z0-9_])|(?<![A-Za-z0-9_])cvv(?![A-Za-z0-9_])|(?<![A-Za-z0-9_])cvc(?![A-Za-z0-9_]))' +
    '(?:\\s+(?:của\\s+(?:tôi|mình|em|khách)|hiện\\s*tại|mới|gửi\\s*về))?' +
    '\\s*(?:là|la|:|=)\\s*|' +
    '(?:(?<![A-Za-z0-9_])(?:otp|pin|cvv|cvc)(?![A-Za-z0-9_])|mã\\s*xác\\s*thực|ma\\s*xac\\s*thuc)\\s+)' +
    '(?<value>(?=[A-Za-z0-9_-]*\\d)[A-Za-z0-9_-]{3,16})(?![\\p{L}\\p{N}_-])',
  'giu',
);

const PASSWORD_RE = new RegExp(
  '(?<label>(?:mật\\s*khẩu|mat\\s*khau|password|passcode|passwd)' +
    '(?:\\s+(?:của\\s+(?:tôi|mình|em|khách)|đăng\\s*nhập|tài\\s*khoản|mới|cũ))?' +
    '\\s*(?:là|la|:|=)\\s*)' +
    '(?<value>[^\\s,;.)\\]"\']{4,64})',
  'giu',
);

const DOB_RE = new RegExp(
  '(?<label>(?:ngày\\s*(?:tháng\\s*năm\\s*)?sinh|ngay\\s*(?:thang\\s*nam\\s*)?sinh|' +
    'sinh\\s*ngày|sinh\\s*ngay|(?<![A-Za-z0-9_])dob(?![A-Za-z0-9_])|date\\s+of\\s+birth)' +
    '(?:\\s+của\\s+[^:\\n,.;|]{1,32})?' +
    '(?:\\s*(?:là|la|:|=)\\s*|\\s+))' +
    '(?<value>(?:(?:0?[1-9]|[12]\\d|3[01])[/-](?:0?[1-9]|1[0-2])[/-](?:19|20)\\d{2}|' +
    '(?:19|20)\\d{2}[/-](?:0?[1-9]|1[0-2])[/-](?:0?[1-9]|[12]\\d|3[01])))' +
    '(?![\\d/-])',
  'giu',
);

const LABELED_NUMERIC_ID_RE = new RegExp(
  '(?<label>(?:số\\s*|so\\s*)?' +
    '(?:cccd|cmnd|căn\\s*cước(?:\\s*công\\s*dân)?|can\\s*cuoc(?:\\s*cong\\s*dan)?|' +
    'chứng\\s*minh(?:\\s*nhân\\s*dân)?|chung\\s*minh(?:\\s*nhan\\s*dan)?|' +
    'số\\s*định\\s*danh|so\\s*dinh\\s*danh)' +
    '(?:\\s+(?:cũ|cu|mới|moi|gắn\\s*chip|gan\\s*chip|(?:9|12)\\s*số|(?:9|12)\\s*so))?' +
    '(?:\\s+của\\s+[^:\\n,.;|]{1,32})?' +
    '(?:\\s*(?:số|so|là|la|:|=)\\s*|\\s+))' +
    '(?<value>\\d(?:[\\s-]?\\d){8,11})(?![\\dA-Za-z_/-]|\\.\\d)',
  'giu',
);

const LABELED_DOC_ID_RE = new RegExp(
  '(?<label>(?:số\\s*|so\\s*)?' +
    '(?:hộ\\s*chiếu|ho\\s*chieu|passport|mã\\s*giấy\\s*tờ|ma\\s*giay\\s*to|' +
    'số\\s*giấy\\s*tờ|so\\s*giay\\s*to|giấy\\s*tờ\\s*tùy\\s*thân|giay\\s*to\\s*tuy\\s*than)' +
    '(?:\\s+của\\s+[^:\\n,.;|]{1,32})?' +
    '(?:\\s*(?:số|so|là|la|:|=)\\s*|\\s+))' +
    '(?<value>(?=[A-Za-z0-9-]*\\d)[A-Za-z0-9][A-Za-z0-9-]{4,24})(?![A-Za-z0-9-])',
  'giu',
);

const BANK_ACCOUNT_RE = new RegExp(
  '(?<label>(?:số\\s*tài\\s*khoản|so\\s*tai\\s*khoan|(?<![A-Za-z0-9_])stk(?![A-Za-z0-9_])|' +
    'tài\\s*khoản\\s*(?:ngân\\s*hàng|nhận\\s*tiền|thụ\\s*hưởng)|' +
    'tai\\s*khoan\\s*(?:ngan\\s*hang|nhan\\s*tien|thu\\s*huong)|' +
    'số\\s*thẻ|so\\s*the|thẻ\\s*(?:tín\\s*dụng|ghi\\s*nợ|ngân\\s*hàng|atm)|' +
    'the\\s*(?:tin\\s*dung|ghi\\s*no|ngan\\s*hang|atm)|' +
    'chuyển\\s*khoản\\s*(?:vào|tới|đến)\\s*(?:số|tài\\s*khoản|tk))' +
    '(?:\\s+(?:ngân\\s*hàng|ngan\\s*hang|tại|tai|của|cua|vietcombank|vcb|techcombank|tcb|bidv|vietinbank|' +
    'agribank|mbbank|mb|acb|vpbank|tpbank|sacombank|vib|shb|hdbank|ocb|msb|seabank|eximbank|namabank))*' +
    '(?:\\s*(?:số|so|là|la|:|=)\\s*|\\s+))' +
    '(?<value>\\d(?:[\\s-]?\\d){7,18})(?![\\dA-Za-z/_-]|[.,]\\d)',
  'giu',
);

const NEXT_FIELD_STOP =
  '(?=\\s*(?:[\\n;|]|' +
  ',\\s*(?:email|e-mail|thư\\s*điện\\s*tử|sđt|sdt|điện\\s*thoại|dien\\s*thoai|phone|' +
  'cccd|cmnd|căn\\s*cước|hộ\\s*chiếu|mã\\s*giấy\\s*tờ|stk|số\\s*tài\\s*khoản|ngày\\s*sinh|' +
  'mật\\s*khẩu|password|otp|mã\\s*hợp\\s*đồng|hợp\\s*đồng)|' +
  '\\.\\s+(?:[A-ZÀ-ỸĐ]|Tôi|Em|Mình|Anh|Chị|Khách|Hợp|Quyền|Nhờ|Cho|Xin)|$))';

const LABELED_ADDRESS_RE = new RegExp(
  '(?<label>(?:địa\\s*chỉ(?:\\s*(?:thường\\s*trú|tạm\\s*trú|liên\\s*hệ|nhà|hiện\\s*tại|cư\\s*trú))?|' +
    'dia\\s*chi(?:\\s*(?:thuong\\s*tru|tam\\s*tru|lien\\s*he|nha|hien\\s*tai|cu\\s*tru))?|' +
    'nơi\\s*(?:ở|cư\\s*trú|thường\\s*trú)|noi\\s*(?:o|cu\\s*tru|thuong\\s*tru)|' +
    '(?:địa\\s*chỉ\\s+)?(?:thường\\s*trú|thuong\\s*tru|tạm\\s*trú|tam\\s*tru))' +
    '(?:\\s+của\\s+[^:\\n,.;|]{1,28})?' +
    '\\s*(?::|=|là|la|tại|tai|ở|o)\\s*)' +
    '(?<value>[^\\n;|]{6,180}?)' +
    NEXT_FIELD_STOP,
  'giu',
);

const ADDRESS_HINT_RE = new RegExp(
  '(?:(?<![\\p{L}\\p{N}_])(?:số|so|đường|duong|phố|pho|ngõ|ngo|hẻm|hem|ngách|ngach|phường|phuong|p\\.|xã|xa|' +
    'quận|quan|q\\.|huyện|huyen|thị\\s*xã|tỉnh|tinh|thành\\s*phố|thanh\\s*pho|tp\\.?|' +
    'khu\\s*(?:phố|mô\\s*phỏng|đô\\s*thị|dân\\s*cư|demo)|tòa\\s*nhà|chung\\s*cư|ấp|ap|thôn|thon|tổ|to)(?![\\p{L}\\p{N}_])|\\d)',
  'iu',
);

const STRUCTURED_ADDRESS_RE = new RegExp(
  '(?<![\\p{L}\\p{N}_/])(?:số\\s+)?\\d{1,4}(?:/\\d{1,4}[A-Za-z]?)?(?:\\s+(?:đường|duong|phố|pho|ngõ|ngo|hẻm|hem))?' +
    '\\s+[A-Za-zÀ-ỹĐđ][^\\n,;|]{1,40},\\s*' +
    '(?:(?:phường|phuong|p\\.|xã|xa|thị\\s*trấn|tt\\.)\\s*[^\\n,;|]{1,35},\\s*)?' +
    '(?:quận|quan|q\\.|huyện|huyen|thị\\s*xã|tx\\.|tp\\.?|thành\\s*phố|thanh\\s*pho|tỉnh|tinh)\\s*[^\\n,.;|]{1,35}' +
    '(?:,\\s*(?:tp\\.?|thành\\s*phố|thanh\\s*pho|tỉnh|tinh)\\s*[^\\n,.;|]{1,35})?',
  'giu',
);

type Span = { start: number; end: number; replacement: string };

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

function isLuhnValid(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19 || new Set(digits).size <= 1) return false;
  let total = 0;
  for (let i = 0; i < digits.length; i++) {
    let num = digits.charCodeAt(digits.length - 1 - i) - 48;
    if (i % 2 === 1) {
      num *= 2;
      if (num > 9) num -= 9;
    }
    total += num;
  }
  return total % 10 === 0;
}

function isValidCardBin(digits: string): boolean {
  if (/^(?:4|34|37|35|6011|65|62|9704)/.test(digits)) return true;
  const firstTwo = Number(digits.slice(0, 2));
  if (firstTwo >= 51 && firstTwo <= 55) return true;
  const firstFour = Number(digits.slice(0, 4));
  return firstFour >= 2221 && firstFour <= 2720;
}

function isProtectedSpan(start: number, end: number, protectedSpans: Array<[number, number]>): boolean {
  return protectedSpans.some(([pStart, pEnd]) => !(end <= pStart || start >= pEnd));
}

function hasMoneySuffix(text: string, end: number): boolean {
  return MONEY_SUFFIX_RE.test(text.slice(end, end + 20));
}

function normalizeVnPhone(raw: string): string {
  const digits = digitsOnly(raw);
  return digits.startsWith('84') ? '0' + digits.slice(2) : digits;
}

function applyReplacements(text: string, spans: Span[]): string {
  if (!spans.length) return text;
  spans.sort((a, b) => a.start - b.start || (b.end - b.start) - (a.end - a.start));
  const selected: Span[] = [];
  let lastEnd = -1;
  for (const span of spans) {
    if (span.start < lastEnd) continue;
    selected.push(span);
    lastEnd = span.end;
  }
  let out = '';
  let cursor = 0;
  for (const span of selected) {
    out += text.slice(cursor, span.start) + span.replacement;
    cursor = span.end;
  }
  return out + text.slice(cursor);
}

/** Replace target Vietnamese PII/secrets with Vietnamese placeholders. Idempotent. */
export function redactPiiText(input: string): string {
  if (!input) return input;
  const text = input.normalize('NFC');
  const protectedSpans: Array<[number, number]> = [];
  for (const m of text.matchAll(PROTECTED_CODE_RE)) {
    if (m.index !== undefined) protectedSpans.push([m.index, m.index + m[0].length]);
  }
  for (const placeholder of ALL_PLACEHOLDERS) {
    let pos = text.indexOf(placeholder);
    while (pos >= 0) {
      protectedSpans.push([pos, pos + placeholder.length]);
      pos = text.indexOf(placeholder, pos + placeholder.length);
    }
  }

  const spans: Span[] = [];

  for (const m of text.matchAll(OTP_PIN_RE)) {
    if (m.index === undefined || !m.groups) continue;
    const vStart = m.index + m.groups.label.length;
    const vEnd = vStart + m.groups.value.length;
    if (!isProtectedSpan(vStart, vEnd, protectedSpans)) {
      spans.push({ start: vStart, end: vEnd, replacement: PLACEHOLDER_SECRET });
    }
  }

  for (const m of text.matchAll(PASSWORD_RE)) {
    if (m.index === undefined || !m.groups) continue;
    const val = m.groups.value;
    if (STOP_WORDS_SECRET.has(val.toLowerCase()) || ALL_PLACEHOLDERS.has(val)) continue;
    const vStart = m.index + m.groups.label.length;
    const vEnd = vStart + val.length;
    if (!isProtectedSpan(vStart, vEnd, protectedSpans)) {
      spans.push({ start: vStart, end: vEnd, replacement: PLACEHOLDER_SECRET });
    }
  }

  for (const m of text.matchAll(DOB_RE)) {
    if (m.index === undefined || !m.groups) continue;
    const vStart = m.index + m.groups.label.length;
    const vEnd = vStart + m.groups.value.length;
    if (!isProtectedSpan(vStart, vEnd, protectedSpans)) {
      spans.push({ start: vStart, end: vEnd, replacement: PLACEHOLDER_DOB });
    }
  }

  for (const m of text.matchAll(LABELED_NUMERIC_ID_RE)) {
    if (m.index === undefined || !m.groups) continue;
    const vStart = m.index + m.groups.label.length;
    const vEnd = vStart + m.groups.value.length;
    const digits = digitsOnly(m.groups.value);
    if ((digits.length !== 9 && digits.length !== 12) || hasMoneySuffix(text, vEnd)) continue;
    if (!isProtectedSpan(vStart, vEnd, protectedSpans)) {
      spans.push({ start: vStart, end: vEnd, replacement: PLACEHOLDER_ID });
    }
  }

  for (const m of text.matchAll(LABELED_DOC_ID_RE)) {
    if (m.index === undefined || !m.groups) continue;
    const val = m.groups.value;
    const vStart = m.index + m.groups.label.length;
    const vEnd = vStart + val.length;
    if (PROTECTED_CODE_EXACT_RE.test(val) || hasMoneySuffix(text, vEnd)) continue;
    if (!isProtectedSpan(vStart, vEnd, protectedSpans)) {
      spans.push({ start: vStart, end: vEnd, replacement: PLACEHOLDER_ID });
    }
  }

  for (const m of text.matchAll(BANK_ACCOUNT_RE)) {
    if (m.index === undefined || !m.groups) continue;
    const vStart = m.index + m.groups.label.length;
    const vEnd = vStart + m.groups.value.length;
    const digits = digitsOnly(m.groups.value);
    if (digits.length < 8 || digits.length > 19 || hasMoneySuffix(text, vEnd)) continue;
    if (!isProtectedSpan(vStart, vEnd, protectedSpans)) {
      spans.push({ start: vStart, end: vEnd, replacement: PLACEHOLDER_ACCOUNT });
    }
  }

  for (const m of text.matchAll(EMAIL_RE)) {
    if (m.index !== undefined) {
      spans.push({ start: m.index, end: m.index + m[0].length, replacement: PLACEHOLDER_EMAIL });
    }
  }

  for (const m of text.matchAll(LABELED_ADDRESS_RE)) {
    if (m.index === undefined || !m.groups) continue;
    const raw = m.groups.value.trim().replace(/[.,]+$/, '');
    if (raw.length < 6 || !ADDRESS_HINT_RE.test(raw)) continue;
    const vStart = m.index + m.groups.label.length;
    const trimmedLen = m.groups.value.replace(/[ .,]+$/, '').length;
    const vEnd = vStart + trimmedLen;
    if (vEnd > vStart && !isProtectedSpan(vStart, vEnd, protectedSpans)) {
      spans.push({ start: vStart, end: vEnd, replacement: PLACEHOLDER_ADDRESS });
    }
  }

  for (const m of text.matchAll(STRUCTURED_ADDRESS_RE)) {
    if (m.index === undefined) continue;
    const raw = m[0].trim().replace(/[.,]+$/, '');
    const trimmedLen = m[0].replace(/[ .,]+$/, '').length;
    const vEnd = m.index + trimmedLen;
    if (raw.length >= 12 && vEnd > m.index && !isProtectedSpan(m.index, vEnd, protectedSpans)) {
      spans.push({ start: m.index, end: vEnd, replacement: PLACEHOLDER_ADDRESS });
    }
  }

  for (const m of text.matchAll(CARD_CANDIDATE_RE)) {
    if (m.index === undefined) continue;
    const end = m.index + m[0].length;
    if (isProtectedSpan(m.index, end, protectedSpans) || hasMoneySuffix(text, end)) continue;
    const digits = digitsOnly(m[0]);
    if (isValidCardBin(digits) && isLuhnValid(digits)) {
      spans.push({ start: m.index, end, replacement: PLACEHOLDER_ACCOUNT });
    }
  }

  for (const m of text.matchAll(CCCD_STANDALONE_RE)) {
    if (m.index === undefined) continue;
    const end = m.index + m[0].length;
    if (isProtectedSpan(m.index, end, protectedSpans) || hasMoneySuffix(text, end)) continue;
    const digits = digitsOnly(m[0]);
    const province = Number(digits.slice(0, 3));
    if (digits.length === 12 && province >= 1 && province <= 96) {
      spans.push({ start: m.index, end, replacement: PLACEHOLDER_ID });
    }
  }

  for (const m of text.matchAll(PHONE_MOBILE_RE)) {
    if (m.index === undefined) continue;
    const end = m.index + m[0].length;
    if (isProtectedSpan(m.index, end, protectedSpans) || hasMoneySuffix(text, end)) continue;
    if (normalizeVnPhone(m[0]).length === 10) {
      spans.push({ start: m.index, end, replacement: PLACEHOLDER_PHONE });
    }
  }

  for (const m of text.matchAll(PHONE_LANDLINE_RE)) {
    if (m.index === undefined) continue;
    const end = m.index + m[0].length;
    if (isProtectedSpan(m.index, end, protectedSpans) || hasMoneySuffix(text, end)) continue;
    if (normalizeVnPhone(m[0]).length === 11) {
      spans.push({ start: m.index, end, replacement: PLACEHOLDER_PHONE });
    }
  }

  return applyReplacements(text, spans);
}

/** Clip text by Unicode code points without slicing inside a Vietnamese placeholder tag. */
export function clipSafeText(text: string, maxLength: number): string {
  const chars = Array.from(text);
  if (chars.length <= maxLength) return text;
  if (maxLength <= 1) return chars.slice(0, maxLength).join('');
  let cut = chars.slice(0, maxLength - 1).join('');
  const openBracket = cut.lastIndexOf('[đã ẩn ');
  if (openBracket >= 0 && !cut.slice(openBracket).includes(']')) {
    cut = cut.slice(0, openBracket);
  }
  cut = cut.trimEnd();
  return cut ? cut + '…' : chars.slice(0, maxLength).join('');
}
