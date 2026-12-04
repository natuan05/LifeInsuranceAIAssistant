// Pure unit tests for Core TicketDraft PII defense-in-depth (no DB required).
// Verifies parity with apps/agent/src/life_agent/pii.py using 100% synthetic data.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  PLACEHOLDER_EMAIL,
  PLACEHOLDER_PHONE,
  PLACEHOLDER_ID,
  PLACEHOLDER_ACCOUNT,
  PLACEHOLDER_SECRET,
  PLACEHOLDER_DOB,
  PLACEHOLDER_ADDRESS,
  redactPiiText,
  clipSafeText,
} = require('../dist/tickets/pii-redaction');
const {
  redactTicketHandoffSummary,
  projectProposal,
  buildHandoffPayload,
} = require('../dist/tickets/agent-ticket-proposal');

function makeLuhn(prefix) {
  const digits = Array.from(prefix.replace(/\D/g, ''), Number);
  let total = 0;
  for (let i = 0; i < digits.length; i++) {
    const num = digits[digits.length - 1 - i];
    if (i % 2 === 0) {
      const doubled = num * 2;
      total += doubled > 9 ? doubled - 9 : doubled;
    } else {
      total += num;
    }
  }
  const check = (10 - (total % 10)) % 10;
  return `${prefix}${check}`;
}

const SYN_VISA = '4532-0151-1283-0366';
const SYN_NAPAS = makeLuhn('970400001234567');
const SYN_NAPAS_SPACED = `${SYN_NAPAS.slice(0, 4)} ${SYN_NAPAS.slice(4, 8)} ${SYN_NAPAS.slice(8, 12)} ${SYN_NAPAS.slice(12)}`;

test('Core redactPiiText masks all target Vietnamese PII groups and stays idempotent', () => {
  const sample =
    `Email anh.customer@dev.example.invalid, SĐT 0901 234 567, +84 912-345-678, máy bàn 028 3822 1234, ` +
    `0900000012, 0901.234.567. CCCD 079087001234, CMND cũ: 024567891, hộ chiếu B1234567, mã giấy tờ: DEMO-CUS-000001. ` +
    `Thẻ Visa ${SYN_VISA}, thẻ Napas ${SYN_NAPAS_SPACED}, STK Vietcombank 0011004567890. ` +
    `Mật khẩu đăng nhập: DemoPass!99, mã OTP của tôi là 482910, PIN 6543, CVV 829. ` +
    `Ngày sinh của bên mua: 01/07/1987, sinh ngày 2011-07-01. ` +
    `Địa chỉ của tôi là số 123 đường Lê Lợi, phường Bến Nghé, quận 1, TP.HCM.`;

  const redacted = redactPiiText(sample);

  for (const leaked of [
    'anh.customer@dev.example.invalid',
    '0901 234 567', '+84 912-345-678', '028 3822 1234', '0900000012', '0901.234.567',
    '079087001234', '024567891', 'B1234567', 'DEMO-CUS-000001',
    SYN_VISA, SYN_NAPAS_SPACED, '0011004567890',
    'DemoPass!99', '482910', '6543', '829',
    '01/07/1987', '2011-07-01',
    '123 đường Lê Lợi',
  ]) {
    assert.ok(!redacted.includes(leaked), `Leaked PII: ${leaked} in ${redacted}`);
  }

  for (const tag of [
    PLACEHOLDER_EMAIL, PLACEHOLDER_PHONE, PLACEHOLDER_ID, PLACEHOLDER_ACCOUNT,
    PLACEHOLDER_SECRET, PLACEHOLDER_DOB, PLACEHOLDER_ADDRESS,
  ]) {
    assert.ok(redacted.includes(tag), `Missing placeholder: ${tag}`);
  }

  assert.equal(redactPiiText(redacted), redacted);
});

test('Core redactPiiText preserves contract business facts, names, dates, codes, and medical concepts', () => {
  const business =
    'Hợp đồng DEMO-HTHP-0001 (SYN-POL-2024-0001, BH-2024-01001) của CUS-000001, STF-000001. ' +
    'Sản phẩm PUB-HTHP-GTBV-V2 (UL049, ULP50). Bên mua Lê Minh Anh, người được bảo hiểm Lê Quang Bình, ' +
    'người thụ hưởng Lê Minh Anh (100%). STBH 800.000.000 đồng, phí quy năm 14.400.000 đồng, ' +
    'Giá trị tài khoản cơ bản 9.600.000 đồng. Ngày hiệu lực 01/07/2026, đáo hạn 01/07/2111, kỳ phí 01/01/2027. ' +
    'Bệnh ung thư giai đoạn sớm và sốt xuất huyết, thời gian chờ 30 ngày tại Việt Nam. ' +
    'Nếu khách hàng nhập sai mã OTP liên tiếp trong 5 lần thì đường dẫn tạm khóa 24 giờ. ' +
    'Số không đạt Luhn 0000000000000000 và mức 900000000.';

  assert.equal(redactPiiText(business), business);
});

test('Core projectProposal and buildHandoffPayload sanitize all six TicketHandoffSummary groups', () => {
  const leakySummary = {
    request: 'Kiểm tra hồ sơ ung thư giai đoạn sớm cho hợp đồng DEMO-HTHP-0001, gọi 0901 234 567.',
    context: 'Khách Lê Minh Anh, email anh.customer@dev.example.invalid, địa chỉ: Khu mô phỏng A, Thành phố Hồ Chí Minh.',
    customer_statements: [
      'Khách nêu CCCD 079087001234, ngày sinh: 01/07/1987, nằm viện 3 ngày.',
      `Khách cung cấp STK Vietcombank 0011004567890 và thẻ ${SYN_VISA}.`,
    ],
    verified_findings: [{
      text: 'STBH 800.000.000 đồng; mã giấy tờ: DEMO-CUS-000001.',
      source_refs: ['evidence:op-1-E1', 'core:op-2'],
    }],
    attempted_steps: ['Đã kiểm tra hợp đồng DEMO-HTHP-0001, mật khẩu: Secret99!'],
    pending_issues: ['Cần đối chiếu hồ sơ y tế; bỏ qua OTP 482910.'],
  };

  const projection = projectProposal(leakySummary);
  assert.ok(projection);
  const payload = buildHandoffPayload('run-synthetic-1', leakySummary, [
    { ref: 'core:op-2', kind: 'CORE_RESULT', verifiedByCore: false },
  ]);

  const combined = JSON.stringify({ projection, payload });
  for (const leaked of [
    '0901 234 567', 'anh.customer@dev.example.invalid', 'Khu mô phỏng A',
    '079087001234', '01/07/1987', '0011004567890', SYN_VISA, 'DEMO-CUS-000001', 'Secret99!', '482910',
  ]) {
    assert.ok(!combined.includes(leaked), `Leaked PII in Core draft: ${leaked}`);
  }

  assert.ok(projection.title.includes(PLACEHOLDER_PHONE));
  assert.ok(projection.title.includes('DEMO-HTHP-0001'));
  assert.ok(projection.title.includes('ung thư giai đoạn sớm'));
  assert.ok(projection.description.includes('Lê Minh Anh'));
  assert.ok(projection.description.includes(PLACEHOLDER_EMAIL));
  assert.ok(projection.description.includes(PLACEHOLDER_ADDRESS));
  assert.deepEqual(payload.summary.verified_findings[0].source_refs, ['evidence:op-1-E1', 'core:op-2']);
  assert.ok(payload.summary.verified_findings[0].text.includes('800.000.000 đồng'));

  // Blank request still rejected cleanly.
  assert.equal(projectProposal({ ...leakySummary, request: ' \n\t ' }), null);
});

test('Core clipSafeText and title clipping never slice inside a Vietnamese placeholder', () => {
  const nearLimit = 'A'.repeat(246) + ' 0901234567';
  const projection = projectProposal({
    request: nearLimit,
    context: '',
    customer_statements: [],
    verified_findings: [],
    attempted_steps: [],
    pending_issues: [],
  });
  assert.ok(projection);
  assert.ok(Array.from(projection.title).length <= 255);
  assert.ok(!projection.title.includes('0901234567'));
  const tail = projection.title.slice(projection.title.lastIndexOf(']') + 1);
  assert.ok(!tail.includes('[đã ẩn'));

  const summary = redactTicketHandoffSummary({
    request: 'Yêu cầu',
    context: 'B'.repeat(992) + ' 0901234567',
    customer_statements: ['C'.repeat(492) + ' 0901234567'],
    verified_findings: [],
    attempted_steps: [],
    pending_issues: [],
  });
  assert.ok(Array.from(summary.context).length <= 1000);
  assert.ok(Array.from(summary.customer_statements[0]).length <= 500);
  assert.ok(!clipSafeText(`Đoạn ngắn ${PLACEHOLDER_EMAIL}`, 15).includes('[đã ẩn'));
});
