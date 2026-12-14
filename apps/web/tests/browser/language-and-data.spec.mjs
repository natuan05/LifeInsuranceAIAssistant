import { test, expect } from '@playwright/test';

const VIETNAMESE_CHAR_RE = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđĐ]/;

async function mockCustomerApis(page, { withPolicies = false, withStaff = false } = {}) {
  const documents = [];
  page.on('request', r => {
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) documents.push(r.url());
  });
  await page.routeWebSocket('**/api/v1/realtime', () => {});
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) => route.fulfill({ json: body, status });
    if (url.pathname.endsWith('/auth/me')) {
      return json({
        actor: {
          id: 'cust-lang-1',
          role: 'CUSTOMER',
          fullName: 'Alex Morgan',
          accountCode: 'CUS-LANG-01',
          email: 'alex.morgan@synthetic.invalid',
          phone: '+84900000011',
          passwordChangeRecommended: false,
        },
        csrfToken: 'synthetic-csrf',
      });
    }
    if (url.pathname.endsWith('/customers/me')) {
      return json({
        customer: {
          id: 'cust-lang-1',
          accountCode: 'CUS-LANG-01',
          fullName: 'Alex Morgan',
          email: 'alex.morgan@synthetic.invalid',
          phone: '+84900000011',
          birth: '1990-05-12',
          address: 'Da Nang',
          status: 'ACTIVE',
        },
        assignmentStatus: withStaff ? 'ASSIGNED' : 'UNASSIGNED',
        staff: withStaff
          ? {
              id: 'staff-real-1',
              fullName: 'Jordan Lee',
              email: 'jordan.lee@synthetic.invalid',
              phone: '+84900000022',
              department: 'Policyholder Care',
            }
          : null,
      });
    }
    if (url.pathname.endsWith('/customers/me/policies')) {
      return json({
        items: withPolicies
          ? [
              {
                id: 'pol-real-1',
                policyNumber: 'POL-REAL-88',
                status: 'ACTIVE',
                sumAssured: '250000000',
                premiumAmount: '12000000',
                currency: 'VND',
                paymentFrequency: 'ANNUAL',
                effectiveDate: '2026-01-10',
                expiryDate: '2036-01-10',
                nextDueDate: '2027-01-10',
                product: { id: 'prod-1', productCode: 'LIFE-1', name: 'An Tam Protection Plan' },
              },
            ]
          : [],
        total: withPolicies ? 1 : 0,
        page: 1,
        pageSize: 10,
      });
    }
    if (url.pathname.endsWith('/customers/me/staff-availability')) {
      return json(
        withStaff
          ? {
              available: true,
              assignmentVersion: 1,
              staff: {
                id: 'staff-real-1',
                fullName: 'Jordan Lee',
                accountCode: 'STF-REAL-01',
                email: 'jordan.lee@synthetic.invalid',
                phone: null,
                department: 'Policyholder Care',
              },
            }
          : { available: false, assignmentVersion: 0, staff: null },
      );
    }
    if (url.pathname.endsWith('/products')) {
      return json({ items: [], total: 0, page: 1, pageSize: 10 });
    }
    if (url.pathname.endsWith('/customers/me/notifications')) {
      return json({
        items: [
          {
            id: 'notif-1',
            kind: 'STAFF_MESSAGE_UNREAD',
            title: 'Bạn có tin nhắn mới từ nhân viên hỗ trợ',
            isRead: false,
            createdAt: '2026-11-16T08:00:00Z',
            target: { type: 'CONVERSATION', id: 'conv-1' },
          },
          {
            id: 'notif-2',
            kind: 'SUPPORT_TICKET_CREATED',
            title: 'Yêu cầu hỗ trợ #TKT-2026-0099 đã được tạo',
            isRead: false,
            createdAt: '2026-11-16T08:05:00Z',
            target: { type: 'TICKET', id: 'ticket-1' },
          },
        ],
        pageInfo: { hasMore: false, nextCursor: null },
      });
    }
    if (url.pathname.endsWith('/customers/me/tickets')) {
      return json({
        items: withPolicies
          ? [
              {
                id: 'ticket-real-1',
                ticketCode: 'TKT-REAL-01',
                title: 'Beneficiary update inquiry',
                status: 'OPEN',
                policyNumber: 'POL-REAL-88',
                createdAt: '2026-11-16T08:00:00Z',
                confirmedAt: '2026-11-16T08:00:00Z',
              },
            ]
          : [],
        total: withPolicies ? 1 : 0,
        page: 1,
        pageSize: 5,
      });
    }
    if (url.pathname.endsWith('/customers/me/conversations')) {
      return json({
        items: withPolicies
          ? [
              {
                id: 'conv-real-1',
                subject: 'Annual premium schedule question',
                status: 'AI_ACTIVE',
                entryType: 'AI',
                activityAt: '2026-11-16T09:00:00Z',
              },
            ]
          : [],
        pageInfo: { hasMore: false, nextCursor: null },
      });
    }
    return json({ items: [], total: 0, pageInfo: { hasMore: false, nextCursor: null } });
  });
  return { documents };
}

test('Customer portal defaults to 100% English, switches to Vietnamese without reload, persists, and localizes Core notifications', async ({ page }) => {
  const { documents } = await mockCustomerApis(page, { withPolicies: true, withStaff: true });
  await page.goto('/customer');

  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { name: /Welcome back, Alex Morgan/ })).toBeVisible();
  // Real policies, tickets, conversations, and staff render on Dashboard
  await expect(page.getByText('#POL-REAL-88').first()).toBeVisible();
  await expect(page.getByText('TKT-REAL-01')).toBeVisible();
  await expect(page.getByText('Annual premium schedule question')).toBeVisible();
  await expect(page.getByText('Jordan Lee')).toBeVisible();

  // Open notifications and confirm Core Vietnamese titles are localized to English
  await page.getByRole('button', { name: /^Notifications, / }).click();
  await expect(page.getByText('You have a new message from your support specialist')).toBeVisible();
  await expect(page.getByText('Your support ticket #TKT-2026-0099 has been created')).toBeVisible();

  const englishBody = await page.locator('body').innerText();
  expect(englishBody).not.toMatch(VIETNAMESE_CHAR_RE);

  // Switch to Vietnamese via globe menu without full page reload
  await page.getByRole('button', { name: 'Language', exact: true }).click();
  await page.getByRole('menuitemradio', { name: /Tiếng Việt/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
  await expect(page.getByRole('heading', { name: /Xin chào, Alex Morgan/ })).toBeVisible();
  // Clicking the language menu closes the notification popover via click-outside; reopen to check Vietnamese copy
  await page.getByRole('button', { name: /^Thông báo, / }).click();
  await expect(page.getByText('Quý khách có tin nhắn mới từ chuyên viên tư vấn')).toBeVisible();
  await expect(page.getByText('Yêu cầu hỗ trợ #TKT-2026-0099 của Quý khách đã được tạo')).toBeVisible();
  expect(documents).toHaveLength(1);

  // Persistence across reload
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
  await expect(page.getByRole('heading', { name: /Xin chào, Alex Morgan/ })).toBeVisible();

  // Switch back to English cleanly
  await page.getByRole('button', { name: 'Ngôn ngữ', exact: true }).click();
  await page.getByRole('menuitemradio', { name: /English/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { name: /Welcome back, Alex Morgan/ })).toBeVisible();
  // Real policies, tickets, conversations, and staff render on Dashboard
  await expect(page.getByText('#POL-REAL-88').first()).toBeVisible();
  await expect(page.getByText('TKT-REAL-01')).toBeVisible();
  await expect(page.getByText('Annual premium schedule question')).toBeVisible();
  await expect(page.getByText('Jordan Lee')).toBeVisible();
});

test('Customer dashboard and My Staff show honest empty states with zero mock data', async ({ page }) => {
  await mockCustomerApis(page, { withPolicies: false, withStaff: false });
  await page.goto('/customer');

  await expect(page.getByRole('heading', { name: /Welcome back, Alex Morgan/ })).toBeVisible();
  const dashboardText = await page.locator('body').innerText();
  for (const forbidden of ['1,000,000,000', '1800-6868', 'DEV-POL-A-001', 'Synthetic Staff A', 'MoF Certified', '6+ years', '4.9', 'Le Loi']) {
    expect(dashboardText).not.toContain(forbidden);
  }
  await expect(page.getByText('No upcoming due date')).toBeVisible();
  await expect(page.getByText('No active policies in your portfolio yet')).toBeVisible();

  // Navigate to My Staff tab and verify honest unassigned state & no fake policies
  await page.getByRole('button', { name: 'My Staff', exact: true }).click();
  await expect(page.getByText('No Support Specialist Assigned')).toBeVisible();
  await expect(page.getByText('You have no insurance policies on record.')).toBeVisible();
  const staffTabText = await page.locator('body').innerText();
  for (const forbidden of ['1,000,000,000', '1800-6868', 'DEV-POL-A-001', 'Synthetic Staff A', 'MoF Certified', '6+ years', '4.9', 'Le Loi', 'Request Callback']) {
    expect(staffTabText).not.toContain(forbidden);
  }
});

test('Staff workspace defaults to 100% English without dead quick-search input and switches to Vietnamese', async ({ page }) => {
  await page.routeWebSocket('**/api/v1/realtime', () => {});
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url());
    const json = (body, status = 200) => route.fulfill({ json: body, status });
    if (url.pathname.endsWith('/auth/me')) {
      return json({
        actor: {
          id: 'staff-lang-1',
          role: 'STAFF',
          fullName: 'Taylor Reid',
          accountCode: 'STF-LANG-01',
          email: 'taylor.reid@synthetic.invalid',
          passwordChangeRecommended: false,
        },
        csrfToken: 'synthetic-csrf',
      });
    }
    if (url.pathname.endsWith('/staff/customers')) {
      return json({ items: [], total: 0, page: 1, pageSize: 10 });
    }
    if (url.pathname.endsWith('/staff/notifications')) {
      return json({ items: [], pageInfo: { hasMore: false, nextCursor: null } });
    }
    return json({ items: [], total: 0, pageInfo: { hasMore: false, nextCursor: null } });
  });

  await page.goto('/staff/customers');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { name: 'Customers', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Quick search' })).toHaveCount(0);

  const englishBody = await page.locator('body').innerText();
  expect(englishBody).not.toMatch(VIETNAMESE_CHAR_RE);

  await page.getByRole('button', { name: 'Language', exact: true }).click();
  await page.getByRole('menuitemradio', { name: /Tiếng Việt/ }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
  await expect(page.getByRole('heading', { name: 'Khách hàng', exact: true })).toBeVisible();
  await expect(page.getByText('Cổng Chuyên viên')).toBeVisible();
});
