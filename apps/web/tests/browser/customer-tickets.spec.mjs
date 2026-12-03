import { test, expect } from '@playwright/test';

const actor = {
  id: 'synthetic-customer-tickets',
  role: 'CUSTOMER',
  fullName: 'Synthetic Customer',
  email: 'customer@synthetic.invalid',
  accountCode: 'CUS-TICKET',
  passwordChangeRecommended: false,
};

const longHandoff = {
  schemaVersion: 'ticket-handoff-v1',
  request: 'Yêu cầu hỗ trợ điều chỉnh thông tin người thụ hưởng cho hợp đồng BH-2026-01002.',
  context: 'Khách hàng muốn điều chỉnh thông tin người thụ hưởng cho hợp đồng BH-2026-01002 (Xanh Phú Quý) và cần nhân viên xác minh giấy tờ liên quan.',
  verifiedFindings: [
    { claim: 'Hợp đồng BH-2026-01002 thuộc sản phẩm Xanh Phú Quý đang có hiệu lực.', sourceRefs: ['doc-1'] },
    { claim: 'Thay đổi người thụ hưởng cần mẫu yêu cầu điều chỉnh hợp đồng có chữ ký bên mua bảo hiểm.', sourceRefs: ['doc-2'] },
  ],
  customerStatements: [
    'Tôi muốn đề nghị hỗ trợ điều chỉnh thông tin người thụ hưởng cho hợp đồng BH-2026-01002, hãy tạo phiếu hỗ trợ giúp tôi.',
    'Tôi cần cập nhật tỷ lệ thụ hưởng giữa hai người thân và kiểm tra danh mục giấy tờ cần nộp kèm.',
  ],
  stepsAlreadyTaken: [
    'Kiểm tra yêu cầu của khách hàng về việc tạo phiếu hỗ trợ điều chỉnh người thụ hưởng hợp đồng BH-2026-01002.',
    'Đối chiếu quy trình thay đổi người thụ hưởng trong điều khoản chung sản phẩm Xanh Phú Quý.',
  ],
  openIssues: [
    'Xác nhận chi tiết thông tin người thụ hưởng mới mà khách hàng mong muốn cho hợp đồng BH-2026-01002.',
    'Hướng dẫn khách hàng hoàn tất mẫu đơn xác nhận và kiểm tra bản sao giấy tờ tùy thân.',
  ],
  sources: [],
};

const ticketSummary = {
  id: 'ticket-ai-1',
  ticketCode: 'TK-1796265973255',
  title: 'Yêu cầu hỗ trợ điều chỉnh thông tin người thụ hưởng cho hợp đồng BH-2026-01002',
  status: 'OPEN',
  policyNumber: 'BH-2026-01002',
  createdAt: '2026-12-03T02:46:21.000Z',
};

const ticketDetail = {
  ...ticketSummary,
  assignedStaff: { id: 'staff-1', fullName: 'Nguyễn Hoàng Minh', accountCode: 'STF-001' },
  confirmationSource: 'AGENT_DRAFT',
  confirmedContent: {
    title: ticketSummary.title,
    description:
      'Yêu cầu hỗ trợ điều chỉnh thông tin người thụ hưởng cho hợp đồng BH-2026-01002\n\nBối cảnh: Khách hàng muốn điều chỉnh thông tin người thụ hưởng cho hợp đồng BH-2026-01002 (Xanh Phú Quý).\n\nCòn vướng:\n- Xác nhận chi tiết thông tin điều chỉnh người thụ hưởng mà khách hàng mong muốn cho hợp đồng BH-2026-01002',
    policyNumber: 'BH-2026-01002',
    handoff: longHandoff,
  },
};

async function setupCustomerTicketMocks(page) {
  await page.routeWebSocket('**/api/v1/realtime', () => {});
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url());
    const pathname = url.pathname;
    const json = body => route.fulfill({ status: 200, json: body });

    if (pathname === '/api/v1/auth/me') return json({ actor, csrfToken: 'synthetic-csrf' });
    if (pathname === '/api/v1/customers/me/profile') {
      return json({
        customer: { fullName: actor.fullName, accountCode: actor.accountCode, email: actor.email, status: 'ACTIVE' },
        staff: { fullName: 'Nguyễn Hoàng Minh', accountCode: 'STF-001', email: 'staff@synthetic.invalid', phone: '0900000000' },
        assignmentStatus: 'ASSIGNED',
      });
    }
    if (pathname === '/api/v1/customers/me/policies') return json({ items: [], total: 0 });
    if (pathname === '/api/v1/customers/me/notifications') return json({ items: [], unreadCount: 0 });
    if (pathname === '/api/v1/customers/me/conversations') return json({ items: [], pageInfo: { nextCursor: null } });
    if (pathname === '/api/v1/customers/me/tickets') return json({ items: [ticketSummary], total: 1, page: 1, pageSize: 10 });
    if (pathname === `/api/v1/customers/me/tickets/${ticketSummary.id}`) return json({ ticket: ticketDetail });
    if (pathname === '/api/v1/customers/me/conversations/conv-1/ticket-drafts/draft-1') {
      return json({
        draft: {
          id: 'draft-1',
          state: 'DRAFT',
          version: 1,
          title: ticketSummary.title,
          description: ticketDetail.confirmedContent.description,
          policyId: null,
          policyNumber: 'BH-2026-01002',
          handoff: longHandoff,
        },
        confirmation: {
          text: 'Please review and confirm that you want to create this support ticket.',
          textVersion: 'ticket-v1',
        },
      });
    }
    return json({});
  });
}

test('AI ticket detail and create modals stay bounded inside viewport with scrollable body', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  await setupCustomerTicketMocks(page);

  await page.goto('/customer');
  await page.getByRole('button', { name: 'Support Tickets', exact: false }).click();
  await page.getByText(ticketSummary.ticketCode).click();

  const detailDialog = page.getByRole('dialog', { name: 'Ticket details', exact: true });
  await expect(detailDialog).toBeVisible();
  await expect(detailDialog).toContainText('Summary prepared by the AI assistant');

  const cardBox = await detailDialog.locator('> div').boundingBox();
  expect(cardBox).not.toBeNull();
  expect(cardBox.y).toBeGreaterThanOrEqual(0);
  expect(cardBox.y + cardBox.height).toBeLessThanOrEqual(640);

  const closeXBox = await detailDialog.getByRole('button', { name: 'Close ticket details', exact: true }).boundingBox();
  const closeBtnBox = await detailDialog.getByRole('button', { name: 'Close', exact: true }).boundingBox();
  expect(closeXBox.y).toBeGreaterThanOrEqual(0);
  expect(closeBtnBox.y + closeBtnBox.height).toBeLessThanOrEqual(640);

  const scrollMetrics = await detailDialog.locator('> div > div').nth(1).evaluate(el => ({
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
    overflowY: getComputedStyle(el).overflowY,
  }));
  expect(scrollMetrics.overflowY).toBe('auto');
  expect(scrollMetrics.scrollHeight).toBeGreaterThan(scrollMetrics.clientHeight);

  await page.keyboard.press('Escape');
  await expect(detailDialog).toHaveCount(0);

  await page.setViewportSize({ width: 1280, height: 500 });
  await page.getByRole('button', { name: 'New support ticket', exact: true }).click();
  const createDialog = page.getByRole('dialog', { name: 'New support ticket', exact: true });
  await expect(createDialog).toBeVisible();
  const createCardBox = await createDialog.locator('> div').boundingBox();
  expect(createCardBox.y).toBeGreaterThanOrEqual(0);
  expect(createCardBox.y + createCardBox.height).toBeLessThanOrEqual(500);
  const submitBox = await createDialog.getByRole('button', { name: 'Submit request', exact: true }).boundingBox();
  expect(submitBox.y + submitBox.height).toBeLessThanOrEqual(500);
});

test('AI ticket confirmation modal keeps header and actions visible inside short viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await setupCustomerTicketMocks(page);

  await page.goto('/customer?conversationId=conv-1&ticketDraftId=draft-1');
  const confirmDialog = page.getByRole('dialog', { name: 'Review support ticket', exact: true });
  await expect(confirmDialog).toBeVisible();
  await expect(confirmDialog).toContainText('Summary prepared by the AI assistant');

  const cardBox = await confirmDialog.locator('> div').boundingBox();
  expect(cardBox).not.toBeNull();
  expect(cardBox.y).toBeGreaterThanOrEqual(0);
  expect(cardBox.y + cardBox.height).toBeLessThanOrEqual(600);

  const headingBox = await confirmDialog.getByRole('heading', { name: 'Review support ticket' }).boundingBox();
  const confirmBtnBox = await confirmDialog.getByRole('button', { name: 'Confirm ticket', exact: true }).boundingBox();
  expect(headingBox.y).toBeGreaterThanOrEqual(0);
  expect(confirmBtnBox.y + confirmBtnBox.height).toBeLessThanOrEqual(600);
});
