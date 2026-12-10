"""Deterministic Vietnamese PII redaction for online Agent flows (Touchpoints 1 & 2).

Scope agreed for Agent 3.0 online prototype:
- Redact hard identifiers and secrets one-way with Vietnamese placeholders before sending text to Gemini
  (generateContent / embed_query) and before emitting Agent outputs (message, PROPOSE_TICKET, PROPOSE_HANDOFF, notes).
- Keep person names on contracts, policy numbers, contract monetary/date figures, Public RAG passages, and general
  medical/benefit terms intact so AI reasoning and contract Q&A remain unaffected.
- Pure standard-library Python (no external NLP/ML dependencies).
"""
from __future__ import annotations

import copy
import re
import unicodedata
from typing import Any, Mapping, Sequence

# Vietnamese replacement placeholders (safe for SafeText, Markdown, _percentages and _INLINE_REFERENCE).
PLACEHOLDER_EMAIL = "[đã ẩn email]"
PLACEHOLDER_PHONE = "[đã ẩn SĐT]"
PLACEHOLDER_ID = "[đã ẩn giấy tờ]"
PLACEHOLDER_ACCOUNT = "[đã ẩn tài khoản]"
PLACEHOLDER_SECRET = "[đã ẩn bí mật]"
PLACEHOLDER_DOB = "[đã ẩn ngày sinh]"
PLACEHOLDER_ADDRESS = "[đã ẩn địa chỉ]"

ALL_PLACEHOLDERS = frozenset({
    PLACEHOLDER_EMAIL,
    PLACEHOLDER_PHONE,
    PLACEHOLDER_ID,
    PLACEHOLDER_ACCOUNT,
    PLACEHOLDER_SECRET,
    PLACEHOLDER_DOB,
    PLACEHOLDER_ADDRESS,
})

# Non-PII business codes that must never be redacted as IDs or accounts.
_PROTECTED_CODE_RE = re.compile(
    r"(?<![A-Za-z0-9-])(?:"
    r"DEMO-HTHP-\d+|"
    r"HS-DEMO-[A-Z0-9-]+|"
    r"SYN-(?:POL|PER|BEN|RCPT|CONTRACT|HTHP)-[A-Z0-9-]+|"
    r"PUB-[A-Z0-9-]+|"
    r"BH-\d{4}-\d+|"
    r"(?:CUS|STF)-\d+|"
    r"ULP?\d{2,4}|"
    r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
    r")(?![A-Za-z0-9-])",
    re.IGNORECASE,
)

# Currency / business unit words following a number indicate monetary/coverage amounts, never phone/ID/card numbers.
_MONEY_SUFFIX_RE = re.compile(
    r"^\s*(?:đồng|dong|vnd|vnđ|đ\b|triệu|trieu|tỷ|ty|nghìn|nghin|ngàn|ngan|%)",
    re.IGNORECASE,
)

# ---------------------------------------------------------------------------------------------------- standalone patterns

_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")

# Standalone Vietnamese mobile (03/05/07/08/09 or +84/84) and landline (02x or +84 2x).
_PHONE_MOBILE_RE = re.compile(
    r"(?<![\dA-Za-z_/-])(?<!\d\.)(?:\+?84[\s.-]?|0)"
    r"(?:3[2-9]|5[25689]|7[06-9]|8[1-9]|9\d)"
    r"(?:[\s.-]?\d){7}(?![\dA-Za-z_/-]|\.\d)"
)
_PHONE_LANDLINE_RE = re.compile(
    r"(?<![\dA-Za-z_/-])(?<!\d\.)(?:\+?84[\s.-]?|0)2"
    r"(?:[48][\s.-]?\d{4}[\s.-]?\d{4}|[0-35-79]\d[\s.-]?\d{3,4}[\s.-]?\d{3,4})"
    r"(?![\dA-Za-z_/-]|\.\d)"
)

# Standalone 12-digit Vietnamese CCCD (province codes 001..096; allows space or '-' grouping, never '.').
_CCCD_STANDALONE_RE = re.compile(
    r"(?<![\dA-Za-z_/-])(?<!\d\.)0\d{2}(?:[\s-]?\d{3}){3}(?![\dA-Za-z_/-]|\.\d)"
)

# Candidate payment card numbers (13-19 digits, space or '-' separators only, verified by BIN prefix + Luhn).
_CARD_CANDIDATE_RE = re.compile(
    r"(?<![\dA-Za-z_/-])(?<!\d\.)\d(?:[ -]?\d){12,18}(?![\dA-Za-z_/-]|\.\d)"
)

# ------------------------------------------------------------------------------------------------ context-labeled patterns

_STOP_WORDS_SECRET = frozenset({
    "không", "khong", "của", "cua", "mới", "moi", "cũ", "cu", "để", "de", "vào", "vao",
    "sai", "đúng", "dung", "mạnh", "manh", "yếu", "yeu", "bảo", "bao", "mật", "mat",
    "đăng", "dang", "nhập", "nhap", "liên", "lien", "tiếp", "tiep", "sẽ", "se", "tới", "toi",
    "được", "duoc", "nhận", "nhan", "gửi", "gui", "khi", "này", "nay", "đó", "do",
    "hợp", "hop", "lệ", "le", "hết", "het", "hạn", "han", "tạm", "tam", "khóa", "khoa",
})

# OTP / PIN / CVV / verification codes (must contain at least one digit to avoid matching prose like "mã OTP liên tiếp").
_OTP_PIN_RE = re.compile(
    r"(?P<label>(?:mã\s*otp|ma\s*otp|\botp\b|mã\s*xác\s*thực|ma\s*xac\s*thuc|"
    r"mã\s*pin|ma\s*pin|\bpin\b|\bcvv\b|\bcvc\b)"
    r"(?:\s+(?:của\s+(?:tôi|mình|em|khách)|hiện\s*tại|mới|gửi\s*về))?"
    r"\s*(?:là|la|:|=)\s*|"
    r"(?:\botp|\bpin|\bcvv|\bcvc|mã\s*xác\s*thực|ma\s*xac\s*thuc)\s+)"
    r"(?P<value>(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{3,16})(?![\w-])",
    re.IGNORECASE,
)

# Passwords (requires explicit assignment separator: ':', '=', 'là'/'la').
_PASSWORD_RE = re.compile(
    r"(?P<label>(?:mật\s*khẩu|mat\s*khau|password|passcode|passwd)"
    r"(?:\s+(?:của\s+(?:tôi|mình|em|khách)|đăng\s*nhập|tài\s*khoản|mới|cũ))?"
    r"\s*(?:là|la|:|=)\s*)"
    r"(?P<value>[^\s,;.)\]\"']{4,64})",
    re.IGNORECASE,
)

# Date of birth only when explicitly labeled (never matches policy effective/maturity/payment dates).
_DOB_RE = re.compile(
    r"(?P<label>(?:ngày\s*(?:tháng\s*năm\s*)?sinh|ngay\s*(?:thang\s*nam\s*)?sinh|"
    r"sinh\s*ngày|sinh\s*ngay|\bdob\b|date\s+of\s+birth)"
    r"(?:\s+của\s+[^:\n,.;|]{1,32})?"
    r"(?:\s*(?:là|la|:|=)\s*|\s+))"
    r"(?P<value>(?:(?:0?[1-9]|[12]\d|3[01])[/-](?:0?[1-9]|1[0-2])[/-](?:19|20)\d{2}|"
    r"(?:19|20)\d{2}[/-](?:0?[1-9]|1[0-2])[/-](?:0?[1-9]|[12]\d|3[01])))"
    r"(?![\d/-])",
    re.IGNORECASE,
)

# Labeled CCCD/CMND (9 or 12 digits) and labeled passport / document IDs (must include a digit).
_LABELED_NUMERIC_ID_RE = re.compile(
    r"(?P<label>(?:số\s*|so\s*)?"
    r"(?:cccd|cmnd|căn\s*cước(?:\s*công\s*dân)?|can\s*cuoc(?:\s*cong\s*dan)?|"
    r"chứng\s*minh(?:\s*nhân\s*dân)?|chung\s*minh(?:\s*nhan\s*dan)?|"
    r"số\s*định\s*danh|so\s*dinh\s*danh)"
    r"(?:\s+(?:cũ|cu|mới|moi|gắn\s*chip|gan\s*chip|(?:9|12)\s*số|(?:9|12)\s*so))?"
    r"(?:\s+của\s+[^:\n,.;|]{1,32})?"
    r"(?:\s*(?:số|so|là|la|:|=)\s*|\s+))"
    r"(?P<value>\d(?:[\s-]?\d){8,11})(?![\dA-Za-z_/-]|\.\d)",
    re.IGNORECASE,
)

_LABELED_DOC_ID_RE = re.compile(
    r"(?P<label>(?:số\s*|so\s*)?"
    r"(?:hộ\s*chiếu|ho\s*chieu|passport|mã\s*giấy\s*tờ|ma\s*giay\s*to|"
    r"số\s*giấy\s*tờ|so\s*giay\s*to|giấy\s*tờ\s*tùy\s*thân|giay\s*to\s*tuy\s*than)"
    r"(?:\s+của\s+[^:\n,.;|]{1,32})?"
    r"(?:\s*(?:số|so|là|la|:|=)\s*|\s+))"
    r"(?P<value>(?=[A-Za-z0-9-]*\d)[A-Za-z0-9][A-Za-z0-9-]{4,24})(?![A-Za-z0-9-])",
    re.IGNORECASE,
)

# Labeled bank account / card numbers (excludes "giá trị tài khoản" insurance account values).
_BANK_ACCOUNT_RE = re.compile(
    r"(?P<label>(?:số\s*tài\s*khoản|so\s*tai\s*khoan|\bstk\b|"
    r"tài\s*khoản\s*(?:ngân\s*hàng|nhận\s*tiền|thụ\s*hưởng)|"
    r"tai\s*khoan\s*(?:ngan\s*hang|nhan\s*tien|thu\s*huong)|"
    r"số\s*thẻ|so\s*the|thẻ\s*(?:tín\s*dụng|ghi\s*nợ|ngân\s*hàng|atm)|"
    r"the\s*(?:tin\s*dung|ghi\s*no|ngan\s*hang|atm)|"
    r"chuyển\s*khoản\s*(?:vào|tới|đến)\s*(?:số|tài\s*khoản|tk))"
    r"(?:\s+(?:ngân\s*hàng|ngan\s*hang|tại|tai|của|cua|vietcombank|vcb|techcombank|tcb|bidv|vietinbank|"
    r"agribank|mbbank|mb|acb|vpbank|tpbank|sacombank|vib|shb|hdbank|ocb|msb|seabank|eximbank|namabank))*"
    r"(?:\s*(?:số|so|là|la|:|=)\s*|\s+))"
    r"(?P<value>\d(?:[\s-]?\d){7,18})(?![\dA-Za-z/_-]|[.,]\d)",
    re.IGNORECASE,
)

# Labeled address stopping before line breaks, table pipes, semicolons, next PII label, or sentence break.
_NEXT_FIELD_STOP = (
    r"(?=\s*(?:[\n;|]|"
    r",\s*(?:email|e-mail|thư\s*điện\s*tử|sđt|sdt|điện\s*thoại|dien\s*thoai|phone|"
    r"cccd|cmnd|căn\s*cước|hộ\s*chiếu|mã\s*giấy\s*tờ|stk|số\s*tài\s*khoản|ngày\s*sinh|"
    r"mật\s*khẩu|password|otp|mã\s*hợp\s*đồng|hợp\s*đồng)|"
    r"\.\s+(?:[A-ZÀ-Ỹ]|Tôi|Em|Mình|Anh|Chị|Khách|Hợp|Quyền|Nhờ|Cho|Xin)|$))"
)

_LABELED_ADDRESS_RE = re.compile(
    r"(?P<label>(?:địa\s*chỉ(?:\s*(?:thường\s*trú|tạm\s*trú|liên\s*hệ|nhà|hiện\s*tại|cư\s*trú))?|"
    r"dia\s*chi(?:\s*(?:thuong\s*tru|tam\s*tru|lien\s*he|nha|hien\s*tai|cu\s*tru))?|"
    r"nơi\s*(?:ở|cư\s*trú|thường\s*trú)|noi\s*(?:o|cu\s*tru|thuong\s*tru)|"
    r"(?:địa\s*chỉ\s+)?(?:thường\s*trú|thuong\s*tru|tạm\s*trú|tam\s*tru))"
    r"(?:\s+của\s+[^:\n,.;|]{1,28})?"
    r"\s*(?::|=|là|la|tại|tai|ở|o)\s*)"
    r"(?P<value>[^\n;|]{6,180}?)" + _NEXT_FIELD_STOP,
    re.IGNORECASE,
)

_ADDRESS_HINT_RE = re.compile(
    r"(?:\b(?:số|so|đường|duong|phố|pho|ngõ|ngo|hẻm|hem|ngách|ngach|phường|phuong|p\.|xã|xa|"
    r"quận|quan|q\.|huyện|huyen|thị\s*xã|tỉnh|tinh|thành\s*phố|thanh\s*pho|tp\.?|"
    r"khu\s*(?:phố|mô\s*phỏng|đô\s*thị|dân\s*cư|demo)|tòa\s*nhà|chung\s*cư|ấp|ap|thôn|thon|tổ|to)\b|\d)",
    re.IGNORECASE,
)

# Unlabeled structured Vietnamese street address (requires street number + administrative unit to avoid false positives).
_STRUCTURED_ADDRESS_RE = re.compile(
    r"(?<![\w/])(?:số\s+)?\d{1,4}(?:/\d{1,4}[A-Za-z]?)?(?:\s+(?:đường|duong|phố|pho|ngõ|ngo|hẻm|hem))?"
    r"\s+[A-Za-zÀ-ỹĐđ][^\n,;|]{1,40},\s*"
    r"(?:(?:phường|phuong|p\.|xã|xa|thị\s*trấn|tt\.)\s*[^\n,;|]{1,35},\s*)?"
    r"(?:quận|quan|q\.|huyện|huyen|thị\s*xã|tx\.|tp\.?|thành\s*phố|thanh\s*pho|tỉnh|tinh)\s*[^\n,.;|]{1,35}"
    r"(?:,\s*(?:tp\.?|thành\s*phố|thanh\s*pho|tỉnh|tinh)\s*[^\n,.;|]{1,35})?",
    re.IGNORECASE,
)

# ---------------------------------------------------------------------------------------------------- Markdown tables

_EMPTY_CELLS = frozenset({"", "-", "–", "—", "n/a", "none", "null", "không có", "khong co", "chưa có", "chua co"})


def _norm_label(text: str) -> str:
    decomposed = unicodedata.normalize("NFD", text.casefold()).replace("đ", "d")
    stripped = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return " ".join(re.findall(r"[a-z0-9]+", stripped))


def _table_label_placeholder(label: str) -> str | None:
    norm = _norm_label(label)
    if not norm:
        return None
    if norm in ("email", "e mail", "thu dien tu") or norm.startswith("email "):
        return PLACEHOLDER_EMAIL
    if norm in ("dien thoai", "so dien thoai", "sdt", "phone", "di dong") or norm.startswith(("dien thoai ", "so dien thoai ")):
        return PLACEHOLDER_PHONE
    if norm == "dia chi" or norm.startswith(("dia chi ", "noi o", "noi cu tru", "thuong tru", "tam tru")):
        return PLACEHOLDER_ADDRESS
    if norm in ("ngay sinh", "dob", "date of birth") or norm.startswith(("ngay sinh ", "ngay thang nam sinh")):
        return PLACEHOLDER_DOB
    if (norm in ("cccd", "cmnd", "so cccd", "so cmnd", "ho chieu", "passport", "ma giay to", "so giay to", "so dinh danh")
            or norm.startswith(("ma giay to ", "so giay to ", "so cccd ", "so cmnd ", "ho chieu ", "cccd ", "cmnd "))):
        return PLACEHOLDER_ID
    if (norm in ("so tai khoan", "stk", "tai khoan ngan hang", "so the")
            or norm.startswith(("so tai khoan ", "tai khoan ngan hang ", "so the "))):
        return PLACEHOLDER_ACCOUNT
    return None


def _is_separator_row(cells: Sequence[str]) -> bool:
    return bool(cells) and all(re.fullmatch(r":?-{2,}:?", cell.strip()) for cell in cells)


def _split_md_row(line: str) -> list[str] | None:
    stripped = line.strip()
    if not (stripped.startswith("|") and stripped.endswith("|") and stripped.count("|") >= 3):
        return None
    return [cell.strip() for cell in stripped[1:-1].split("|")]


def _format_md_row(cells: Sequence[str]) -> str:
    return "| " + " | ".join(cells) + " |"


def _redact_markdown_tables(text: str, *, strip_only: bool) -> str:
    lines = text.split("\n")
    out: list[str] = []
    column_placeholders: dict[int, str] | None = None

    for idx, line in enumerate(lines):
        cells = _split_md_row(line)
        if cells is None:
            column_placeholders = None
            out.append(line)
            continue

        if _is_separator_row(cells):
            out.append(line)
            continue

        # Detect multi-column header row when followed by a Markdown separator row.
        next_cells = _split_md_row(lines[idx + 1]) if idx + 1 < len(lines) else None
        if next_cells is not None and len(next_cells) == len(cells) and _is_separator_row(next_cells):
            header_map = {col: ph for col, header in enumerate(cells) if (ph := _table_label_placeholder(header))}
            column_placeholders = header_map if header_map else None
            out.append(line)
            continue

        # Multi-column table data row matching sensitive column headers.
        if column_placeholders:
            updated = list(cells)
            changed = False
            for col, placeholder in column_placeholders.items():
                if col < len(updated):
                    val = updated[col].strip()
                    if val.casefold() not in _EMPTY_CELLS and val not in ALL_PLACEHOLDERS:
                        updated[col] = "" if strip_only else placeholder
                        changed = True
            out.append(_format_md_row(updated) if changed else line)
            continue

        # Two-column key/value table row: | Label | Value |
        if len(cells) == 2:
            placeholder = _table_label_placeholder(cells[0])
            val = cells[1].strip()
            if placeholder and val.casefold() not in _EMPTY_CELLS and val not in ALL_PLACEHOLDERS:
                out.append(_format_md_row([cells[0], "" if strip_only else placeholder]))
                continue

        out.append(line)

    return "\n".join(out)


# ---------------------------------------------------------------------------------------------------- validators

def _digits_only(value: str) -> str:
    return "".join(ch for ch in value if ch.isdigit())


def _is_luhn_valid(digits: str) -> bool:
    if not (13 <= len(digits) <= 19) or len(set(digits)) <= 1:
        return False
    total = 0
    for index, ch in enumerate(reversed(digits)):
        num = ord(ch) - 48
        if index % 2 == 1:
            num *= 2
            if num > 9:
                num -= 9
        total += num
    return total % 10 == 0


def _is_valid_card_bin(digits: str) -> bool:
    # Visa (4), Mastercard (51-55, 2221-2720), Amex (34, 37), JCB (35), Discover (6011, 65), UnionPay (62), Napas VN (9704).
    if digits.startswith(("4", "34", "37", "35", "6011", "65", "62", "9704")):
        return True
    if len(digits) >= 2 and 51 <= int(digits[:2]) <= 55:
        return True
    if len(digits) >= 4 and 2221 <= int(digits[:4]) <= 2720:
        return True
    return False


def _is_protected_span(start: int, end: int, protected: Sequence[tuple[int, int]]) -> bool:
    return any(not (end <= p_start or start >= p_end) for p_start, p_end in protected)


def _has_money_suffix(text: str, end: int) -> bool:
    return bool(_MONEY_SUFFIX_RE.match(text[end: end + 20]))


def _normalize_vn_phone(raw: str) -> str:
    digits = _digits_only(raw)
    if digits.startswith("84"):
        digits = "0" + digits[2:]
    return digits


def _apply_replacements(text: str, replacements: list[tuple[int, int, str]]) -> str:
    if not replacements:
        return text
    # Sort by start ascending, longer match first; drop overlapping spans.
    replacements.sort(key=lambda item: (item[0], -(item[1] - item[0])))
    selected: list[tuple[int, int, str]] = []
    last_end = -1
    for start, end, repl in replacements:
        if start < last_end:
            continue
        selected.append((start, end, repl))
        last_end = end
    chunks: list[str] = []
    cursor = 0
    for start, end, repl in selected:
        chunks.append(text[cursor:start])
        chunks.append(repl)
        cursor = end
    chunks.append(text[cursor:])
    return "".join(chunks)


# ---------------------------------------------------------------------------------------------------- core redactor

def _collect_spans(text: str, *, strip_only: bool) -> list[tuple[int, int, str]]:
    protected = [(m.start(), m.end()) for m in _PROTECTED_CODE_RE.finditer(text)]
    # Also protect already-redacted Vietnamese placeholders so repeated passes stay idempotent.
    for placeholder in ALL_PLACEHOLDERS:
        pos = text.find(placeholder)
        while pos >= 0:
            protected.append((pos, pos + len(placeholder)))
            pos = text.find(placeholder, pos + len(placeholder))

    def tag(placeholder: str) -> str:
        return " " if strip_only else placeholder

    spans: list[tuple[int, int, str]] = []

    # 1. Context-labeled secrets (OTP/PIN/CVV and passwords).
    for m in _OTP_PIN_RE.finditer(text):
        v_start, v_end = m.span("value")
        if not _is_protected_span(v_start, v_end, protected):
            spans.append((v_start, v_end, tag(PLACEHOLDER_SECRET)))

    for m in _PASSWORD_RE.finditer(text):
        v_start, v_end = m.span("value")
        val = m.group("value")
        if val.casefold() in _STOP_WORDS_SECRET or val in ALL_PLACEHOLDERS:
            continue
        if not _is_protected_span(v_start, v_end, protected):
            spans.append((v_start, v_end, tag(PLACEHOLDER_SECRET)))

    # 2. Context-labeled date of birth.
    for m in _DOB_RE.finditer(text):
        v_start, v_end = m.span("value")
        if not _is_protected_span(v_start, v_end, protected):
            spans.append((v_start, v_end, tag(PLACEHOLDER_DOB)))

    # 3. Context-labeled CCCD/CMND (9 or 12 digits) & passport/document IDs.
    for m in _LABELED_NUMERIC_ID_RE.finditer(text):
        v_start, v_end = m.span("value")
        digits = _digits_only(m.group("value"))
        if len(digits) not in (9, 12) or _has_money_suffix(text, v_end):
            continue
        if not _is_protected_span(v_start, v_end, protected):
            spans.append((v_start, v_end, tag(PLACEHOLDER_ID)))

    for m in _LABELED_DOC_ID_RE.finditer(text):
        v_start, v_end = m.span("value")
        val = m.group("value")
        if _PROTECTED_CODE_RE.fullmatch(val) or _has_money_suffix(text, v_end):
            continue
        if not _is_protected_span(v_start, v_end, protected):
            spans.append((v_start, v_end, tag(PLACEHOLDER_ID)))

    # 4. Context-labeled bank accounts / card numbers.
    for m in _BANK_ACCOUNT_RE.finditer(text):
        v_start, v_end = m.span("value")
        digits = _digits_only(m.group("value"))
        if not (8 <= len(digits) <= 19) or _has_money_suffix(text, v_end):
            continue
        if not _is_protected_span(v_start, v_end, protected):
            spans.append((v_start, v_end, tag(PLACEHOLDER_ACCOUNT)))

    # 5. Emails (before addresses so an inline email is tagged specifically if not part of address).
    for m in _EMAIL_RE.finditer(text):
        spans.append((m.start(), m.end(), tag(PLACEHOLDER_EMAIL)))

    # 6. Labeled addresses and structured street addresses.
    for m in _LABELED_ADDRESS_RE.finditer(text):
        v_start, v_end = m.span("value")
        raw = m.group("value").strip().rstrip(".,")
        if len(raw) < 6 or not _ADDRESS_HINT_RE.search(raw):
            continue
        trimmed_end = v_start + len(m.group("value").rstrip(" .,"))
        if trimmed_end > v_start and not _is_protected_span(v_start, trimmed_end, protected):
            spans.append((v_start, trimmed_end, tag(PLACEHOLDER_ADDRESS)))

    for m in _STRUCTURED_ADDRESS_RE.finditer(text):
        raw = m.group(0).strip().rstrip(".,")
        trimmed_end = m.start() + len(m.group(0).rstrip(" .,"))
        if len(raw) >= 12 and trimmed_end > m.start() and not _is_protected_span(m.start(), trimmed_end, protected):
            spans.append((m.start(), trimmed_end, tag(PLACEHOLDER_ADDRESS)))

    # 7. Standalone payment cards (Luhn + BIN validated).
    for m in _CARD_CANDIDATE_RE.finditer(text):
        if _is_protected_span(m.start(), m.end(), protected) or _has_money_suffix(text, m.end()):
            continue
        digits = _digits_only(m.group(0))
        if _is_valid_card_bin(digits) and _is_luhn_valid(digits):
            spans.append((m.start(), m.end(), tag(PLACEHOLDER_ACCOUNT)))

    # 8. Standalone 12-digit Vietnamese CCCD (valid province prefix 001..096).
    for m in _CCCD_STANDALONE_RE.finditer(text):
        if _is_protected_span(m.start(), m.end(), protected) or _has_money_suffix(text, m.end()):
            continue
        digits = _digits_only(m.group(0))
        if len(digits) == 12 and 1 <= int(digits[:3]) <= 96:
            spans.append((m.start(), m.end(), tag(PLACEHOLDER_ID)))

    # 9. Standalone Vietnamese mobile & landline phone numbers.
    for m in _PHONE_MOBILE_RE.finditer(text):
        if _is_protected_span(m.start(), m.end(), protected) or _has_money_suffix(text, m.end()):
            continue
        if len(_normalize_vn_phone(m.group(0))) == 10:
            spans.append((m.start(), m.end(), tag(PLACEHOLDER_PHONE)))

    for m in _PHONE_LANDLINE_RE.finditer(text):
        if _is_protected_span(m.start(), m.end(), protected) or _has_money_suffix(text, m.end()):
            continue
        if len(_normalize_vn_phone(m.group(0))) == 11:
            spans.append((m.start(), m.end(), tag(PLACEHOLDER_PHONE)))

    return spans


def redact_text(text: str, *, table_aware: bool = False) -> str:
    """Replace target Vietnamese PII/secrets with readable Vietnamese placeholders. Idempotent."""
    if not isinstance(text, str) or not text:
        return text
    normalized = unicodedata.normalize("NFC", text)
    working = _redact_markdown_tables(normalized, strip_only=False) if table_aware else normalized
    spans = _collect_spans(working, strip_only=False)
    return _apply_replacements(working, spans)


def strip_pii_for_keyword(query: str) -> str:
    """Remove PII spans from a search query without inserting placeholder words that pollute PostgreSQL FTS."""
    if not isinstance(query, str) or not query:
        return query
    normalized = unicodedata.normalize("NFC", query)
    spans = _collect_spans(normalized, strip_only=True)
    cleaned = _apply_replacements(normalized, spans)
    return " ".join(cleaned.split())


def clip_safe(text: str, max_length: int) -> str:
    """Clip a string to max_length without slicing through a Vietnamese PII placeholder."""
    if len(text) <= max_length:
        return text
    if max_length <= 1:
        return text[:max_length]
    cut = text[: max_length - 1]
    open_bracket = cut.rfind("[đã ẩn ")
    if open_bracket >= 0 and "]" not in cut[open_bracket:]:
        cut = cut[:open_bracket]
    cut = cut.rstrip()
    return (cut + "…") if cut else text[:max_length]


# ---------------------------------------------------------------------------------------------------- structured payloads

def _redact_cited_sources(sources: Any) -> Any:
    if not isinstance(sources, list):
        return sources
    out = []
    for src in sources:
        if isinstance(src, Mapping):
            copied = dict(src)
            if isinstance(copied.get("title"), str):
                copied["title"] = redact_text(copied["title"])
            if isinstance(copied.get("clause"), str):
                copied["clause"] = redact_text(copied["clause"])
            out.append(copied)
        else:
            out.append(src)
    return out


def _redact_turn_list(items: Any) -> list[Any]:
    if not isinstance(items, list):
        return items
    out = []
    for item in items:
        if isinstance(item, Mapping):
            copied = dict(item)
            if isinstance(copied.get("text"), str):
                copied["text"] = redact_text(copied["text"])
            if "cited_sources" in copied:
                copied["cited_sources"] = _redact_cited_sources(copied["cited_sources"])
            out.append(copied)
        else:
            out.append(item)
    return out


def redact_summary_items(items: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """Redact history/linked items before sending them to Gemini summarize()."""
    out: list[dict[str, Any]] = []
    for item in items:
        copied = dict(item)
        if isinstance(copied.get("text"), str):
            copied["text"] = redact_text(copied["text"])
        if isinstance(copied.get("previous_summary"), str):
            copied["previous_summary"] = redact_text(copied["previous_summary"])
        if "cited_sources" in copied:
            copied["cited_sources"] = _redact_cited_sources(copied["cited_sources"])
        out.append(copied)
    return out


def redact_model_context_payload(payload: Mapping[str, Any]) -> dict[str, Any]:
    """Redact user/history/Private-evidence fields right before sending context JSON to Gemini generateContent.

    Public retrieval passages, Core read results (policy numbers/products/riders), tools and metadata stay untouched.
    """
    out = copy.deepcopy(dict(payload))
    if isinstance(out.get("question"), str):
        out["question"] = redact_text(out["question"])

    conv = out.get("conversation")
    if isinstance(conv, dict):
        if isinstance(conv.get("topic"), str):
            conv["topic"] = redact_text(conv["topic"])
        if isinstance(conv.get("history_summary"), str):
            conv["history_summary"] = redact_text(conv["history_summary"])
        pending = conv.get("pending_clarification")
        if isinstance(pending, dict) and isinstance(pending.get("question"), str):
            pending["question"] = redact_text(pending["question"])
        if "older_turns" in conv:
            conv["older_turns"] = _redact_turn_list(conv["older_turns"])
        if "recent_turns" in conv:
            conv["recent_turns"] = _redact_turn_list(conv["recent_turns"])

    linked = out.get("linked_source")
    if isinstance(linked, dict):
        for key in ("older_items", "recent_items", "older_sections"):
            if key in linked:
                linked[key] = _redact_turn_list(linked[key])

    retrieval = out.get("retrieval_results")
    if isinstance(retrieval, list):
        for output in retrieval:
            if not isinstance(output, dict):
                continue
            args = output.get("arguments")
            if isinstance(args, dict) and isinstance(args.get("query"), str):
                args["query"] = redact_text(args["query"])
            # Only redact Private evidence passages; Public passages have no customer PII and must stay exact.
            if output.get("tool") == "retrieve_private" and isinstance(output.get("evidence"), list):
                for item in output["evidence"]:
                    if isinstance(item, dict) and isinstance(item.get("content"), str):
                        item["content"] = redact_text(item["content"], table_aware=True)

    conditions = out.get("unverified_conditions")
    if isinstance(conditions, list):
        for cond in conditions:
            if isinstance(cond, dict) and isinstance(cond.get("text"), str):
                cond["text"] = redact_text(cond["text"])

    public_topics = out.get("public_topics")
    if isinstance(public_topics, list):
        for topic in public_topics:
            if isinstance(topic, dict) and isinstance(topic.get("query"), str):
                topic["query"] = redact_text(topic["query"])

    return out


def redact_ticket_summary(summary: Mapping[str, Any]) -> dict[str, Any]:
    """Redact PII across all six TicketHandoffSummary groups while keeping source_refs and schema bounds."""
    request = clip_safe(redact_text(str(summary["request"])), 1000)
    context = clip_safe(redact_text(str(summary["context"])), 1000)
    customer_statements = [clip_safe(redact_text(str(item)), 500) for item in summary["customer_statements"]]
    verified_findings = [
        {"text": clip_safe(redact_text(str(finding["text"])), 500), "source_refs": list(finding["source_refs"])}
        for finding in summary["verified_findings"]
    ]
    attempted_steps = [clip_safe(redact_text(str(item)), 500) for item in summary["attempted_steps"]]
    pending_issues = [clip_safe(redact_text(str(item)), 500) for item in summary["pending_issues"]]
    return {
        "request": request,
        "context": context,
        "customer_statements": customer_statements,
        "verified_findings": verified_findings,
        "attempted_steps": attempted_steps,
        "pending_issues": pending_issues,
    }


def redact_agent_result(result: Mapping[str, Any]) -> dict[str, Any]:
    """Touchpoint 2 gate: redact message, PROPOSE_TICKET summary, and PROPOSE_HANDOFF before Finalize persists."""
    out = copy.deepcopy(dict(result))
    if isinstance(out.get("message"), str):
        out["message"] = clip_safe(redact_text(out["message"]), 8000)
    actions = out.get("actions")
    if isinstance(actions, list):
        sanitized_actions = []
        for action in actions:
            if not isinstance(action, Mapping):
                sanitized_actions.append(action)
                continue
            copied = copy.deepcopy(dict(action))
            if copied.get("type") == "PROPOSE_TICKET" and isinstance(copied.get("summary"), Mapping):
                copied["summary"] = redact_ticket_summary(copied["summary"])
            elif copied.get("type") == "PROPOSE_HANDOFF":
                if isinstance(copied.get("subject"), str):
                    copied["subject"] = clip_safe(redact_text(copied["subject"]), 180)
                if isinstance(copied.get("reason"), str):
                    copied["reason"] = clip_safe(redact_text(copied["reason"]), 1000)
            sanitized_actions.append(copied)
        out["actions"] = sanitized_actions
    return out
