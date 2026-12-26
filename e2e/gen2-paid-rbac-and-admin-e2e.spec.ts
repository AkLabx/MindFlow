import { expect, test, type Page, type Route } from '@playwright/test';

const SUPABASE_URL = 'https://sjcfagpjstbfxuiwhlps.supabase.co';
const STUDENT_ID_CODE = 'MIND-100042';
const STUDENT_USER_ID = '33333333-3333-4333-8333-333333333333';
const ADMIN_USER_ID = '99999999-9999-4999-8999-999999999999';

const CAT_SSC_ID = 'cat-ssc-388';
const CAT_BPSC_ID = 'cat-bpsc-388';
const SER_SSC_BUNDLE_ID = 'ser-ssc-bundle-388';
const SER_BPSC_ID = 'ser-bpsc-388';
const TEST_SSC_VALID_ID = 'test-ssc-valid-388';
const TEST_SSC_DRAFT_READY_ID = 'test-ssc-ready-388';
const TEST_SSC_DRAFT_INVALID_ID = 'test-ssc-invalid-388';
const TEST_BPSC_FREE_ID = 'test-bpsc-free-388';
const Q1_ID = '33333333-3333-4333-8333-000000000001';

const STUDENT_USER = {
  id: STUDENT_USER_ID,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'student388@mindflow.test',
  email_confirmed_at: '2026-10-01T00:00:00Z',
  created_at: '2026-10-01T00:00:00Z',
  user_metadata: {
    full_name: 'Neha Patel',
    onboarding_completed: true,
  },
};

const ADMIN_USER = {
  id: ADMIN_USER_ID,
  aud: 'authenticated',
  role: 'authenticated',
  email: 'admin388@mindflow.test',
  email_confirmed_at: '2026-01-01T00:00:00Z',
  created_at: '2026-01-01T00:00:00Z',
  app_metadata: { role: 'admin' },
  user_metadata: {
    full_name: 'Admin Lead',
    onboarding_completed: true,
    role: 'admin',
  },
};

const BASE_UI_CONFIG = {
  id: 1,
  version: 1,
  show_intro: false,
  maintenance_mode: false,
  intro: { active: 'blue', duration: 0, skipDelay: 0, enabled: false },
  theme: { mode: 'system', primaryColor: '#4f46e5', fontFamily: 'sans' },
  loading: { activeVariant: 'synaptic', speed: 'normal', showEmblem: true },
  dashboard: {},
  branding: {
    appName: 'MindFlow',
    welcomeText: 'Welcome to MindFlow',
    tagline: 'The ultimate learning platform.',
    upi_id: 'mindflow@upi',
    versionNotice: { enabled: false, message: '', severity: 'info', dismissible: true },
  },
};

const CATEGORIES = [
  { id: CAT_SSC_ID, name: 'SSC CGL', description: 'SSC Exams', is_active: true, display_order: 1, created_at: '2026-01-01T00:00:00Z' },
  { id: CAT_BPSC_ID, name: 'BPSC', description: 'BPSC Exams', is_active: true, display_order: 2, created_at: '2026-01-01T00:00:00Z' },
];

const SERIES = [
  {
    id: SER_SSC_BUNDLE_ID,
    category_id: CAT_SSC_ID,
    name: 'SSC CGL Mega Bundle',
    slug: 'ssc-cgl-mega-bundle',
    description: 'Complete SSC CGL bundle with PYQ & Expert mocks.',
    series_type: 'MOCK',
    course_type: 'bundle',
    is_premium: true,
    price_inr: 599,
    mrp_inr: 1199,
    validity_days: 365,
    free_demo_count: 1,
    is_published: true,
    created_at: '2026-02-01T00:00:00Z',
    mock_categories: CATEGORIES[0],
  },
  {
    id: SER_BPSC_ID,
    category_id: CAT_BPSC_ID,
    name: '71st BPSC Official Series',
    slug: '71st-bpsc-official-series',
    description: 'Free BPSC Prelims mocks.',
    series_type: 'PYQ',
    course_type: 'mock_series',
    is_premium: false,
    price_inr: 0,
    mrp_inr: null,
    validity_days: 365,
    free_demo_count: 1,
    is_published: true,
    created_at: '2026-02-02T00:00:00Z',
    mock_categories: CATEGORIES[1],
  },
];

const QUESTIONS = [
  {
    id: Q1_ID,
    v1_id: Q1_ID,
    subject: 'Polity',
    topic: 'Fundamental Rights',
    question: 'Which Article protects equality before the law?',
    question_hi: 'कौन-सा अनुच्छेद कानून के समक्ष समानता की रक्षा करता है?',
    options: ['Article 14', 'Article 19', 'Article 21', 'Article 32'],
    options_hi: ['अनुच्छेद 14', 'अनुच्छेद 19', 'अनुच्छेद 21', 'अनुच्छेद 32'],
    correct: 'Article 14',
    correct_answer: 'Article 14',
    explanation: { summary: 'Article 14 guarantees equality before law.' },
  },
];

function parseEq(val: string | null): string | null {
  if (!val) return null;
  const m = val.match(/^eq\.(.*)$/);
  return m ? m[1] : null;
}

function parseIn(val: string | null): string[] | null {
  if (!val) return null;
  const m = val.match(/^in\.\((.*)\)$/);
  if (!m) return null;
  return m[1]
    .split(',')
    .map((s) => s.trim().replace(/^"|"$/g, ''))
    .filter(Boolean);
}

async function gotoHydrated(page: Page, url: string) {
  await page.goto(url, { waitUntil: 'load', timeout: 90_000 });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await page.waitForFunction(
        () => Boolean(document.querySelector('#root')?.childElementCount),
        null,
        { timeout: 30_000 }
      );
      return;
    } catch (err: any) {
      const msg = String(err?.message ?? '');
      if (attempt < 2 && /Execution context was destroyed|navigation/i.test(msg)) {
        await page.waitForLoadState('load', { timeout: 30_000 }).catch(() => {});
        continue;
      }
      throw err;
    }
  }
}

async function fulfillPostgrest(route: Route, rows: any[], status = 200) {
  const accept = route.request().headers()['accept'] ?? '';
  if (accept.includes('application/vnd.pgrst.object+json')) {
    if (rows.length === 0) {
      await route.fulfill({
        status: 406,
        contentType: 'application/json',
        body: JSON.stringify({ code: 'PGRST116', message: '0 rows' }),
      });
      return;
    }
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(rows[0]) });
    return;
  }
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(rows) });
}

async function assertNoHorizontalOverflow(page: Page, label: string) {
  const overflowPx = await page.evaluate(() =>
    Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)
  );
  expect(overflowPx, `Horizontal overflow on ${label} (${overflowPx}px)`).toBe(0);
}

async function setupSupabaseMock(
  page: Page,
  mode: 'guest' | 'student' | 'admin',
  options?: { expiringBundle?: boolean }
) {
  const adminRpcCalls: string[] = [];
  const paymentRpcCalls: any[] = [];
  const testPatches: Array<{ id: string; payload: any }> = [];
  let testsState = [
    {
      id: TEST_SSC_VALID_ID,
      series_id: SER_SSC_BUNDLE_ID,
      name: 'SSC CGL Full Demo Mock #1',
      description: 'Published free demo test',
      test_type: 'MOCK',
      attempt_mode: 'mock_only',
      display_order: 1,
      duration_minutes: 60,
      total_marks: 200,
      passing_marks: 120,
      negative_marks: 0.5,
      question_ids: [Q1_ID],
      is_published: true,
      is_free_demo: true,
      created_at: '2026-12-01T00:00:00Z',
      mock_series: SERIES[0],
    },
    {
      id: TEST_SSC_DRAFT_READY_ID,
      series_id: SER_SSC_BUNDLE_ID,
      name: 'SSC CGL Ready Draft #2',
      description: 'Draft ready to publish',
      test_type: 'MOCK',
      attempt_mode: 'mock_only',
      display_order: 2,
      duration_minutes: 60,
      total_marks: 200,
      passing_marks: 120,
      negative_marks: 0.5,
      question_ids: [Q1_ID],
      is_published: false,
      is_free_demo: false,
      created_at: '2026-12-02T00:00:00Z',
      mock_series: SERIES[0],
    },
    {
      id: TEST_SSC_DRAFT_INVALID_ID,
      series_id: SER_SSC_BUNDLE_ID,
      name: 'SSC CGL Empty Draft #3',
      description: 'Draft missing questions',
      test_type: 'MOCK',
      attempt_mode: 'mock_only',
      display_order: 3,
      duration_minutes: 60,
      total_marks: 200,
      passing_marks: 120,
      negative_marks: 0.5,
      question_ids: [],
      is_published: false,
      is_free_demo: false,
      created_at: '2026-12-03T00:00:00Z',
      mock_series: SERIES[0],
    },
    {
      id: TEST_BPSC_FREE_ID,
      series_id: SER_BPSC_ID,
      name: '71st BPSC Official Paper 1',
      description: 'BPSC default shell paper',
      test_type: 'PYQ',
      attempt_mode: 'mock_only',
      display_order: 1,
      duration_minutes: 120,
      total_marks: 150,
      passing_marks: 90,
      negative_marks: 0.33,
      question_ids: [Q1_ID],
      is_published: true,
      is_free_demo: true,
      created_at: '2026-12-04T00:00:00Z',
      mock_series: SERIES[1],
    },
  ];
  let entStatus = 'active';
  const expiringDate = new Date(Date.now() + 5 * 86_400_000).toISOString();

  const activeUser = mode === 'admin' ? ADMIN_USER : mode === 'student' ? STUDENT_USER : null;

  await page.addInitScript(
    ({ user, userMode }) => {
      Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        get: () => sessionStorage.getItem('__e2e_offline') !== '1',
      });
      sessionStorage.setItem('mindflow_intro_played_v2', 'true');
      sessionStorage.setItem('mindflow_booted', 'true');
      if (user && userMode !== 'guest') {
        localStorage.setItem(
          'sb-sjcfagpjstbfxuiwhlps-auth-token',
          JSON.stringify({
            access_token: `e2e-${userMode}-token`,
            refresh_token: `e2e-${userMode}-refresh`,
            expires_in: 3600,
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            token_type: 'bearer',
            user,
          })
        );
        localStorage.setItem(`onboarding_status_${user.id}`, 'COMPLETED');
        localStorage.setItem('mindflow_device_session_id', `e2e-session-${userMode}`);
        localStorage.setItem('mindflow_last_auth_user_id', user.id);
        localStorage.setItem(`mindflow_last_full_sync_${user.id}`, String(Date.now()));
      } else {
        localStorage.removeItem('sb-sjcfagpjstbfxuiwhlps-auth-token');
      }
    },
    { user: activeUser, userMode: mode }
  );

  await page.routeWebSocket(/sjcfagpjstbfxuiwhlps\.supabase\.co\/realtime\/v1/, (ws) => {
    ws.onMessage((msg) => {
      if (typeof msg !== 'string') return;
      try {
        const parsed = JSON.parse(msg);
        if (parsed && 'topic' in parsed && 'ref' in parsed) {
          ws.send(JSON.stringify({ topic: parsed.topic, event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: parsed.ref }));
        }
      } catch {}
    });
  });

  await page.route(`${SUPABASE_URL}/auth/v1/**`, async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (!activeUser) {
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'unauthorized' }) });
      return;
    }
    if (pathname.endsWith('/auth/v1/user')) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(activeUser) });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: `e2e-${mode}-token`,
        refresh_token: `e2e-${mode}-refresh`,
        expires_in: 3600,
        user: activeUser,
      }),
    });
  });

  await page.route(`${SUPABASE_URL}/rest/v1/**`, async (route) => {
    const request = route.request();
    const method = request.method().toUpperCase();
    const url = new URL(request.url());
    const pathname = url.pathname;

    if (pathname.endsWith('/rest/v1/app_ui_config')) {
      await fulfillPostgrest(route, [BASE_UI_CONFIG]);
      return;
    }

    if (pathname.endsWith('/rest/v1/profiles')) {
      if (!activeUser) {
        await fulfillPostgrest(route, []);
        return;
      }
      await fulfillPostgrest(route, [
        {
          id: activeUser.id,
          full_name: activeUser.user_metadata.full_name,
          email: activeUser.email,
          target_exam: 'SSC CGL',
          student_id: mode === 'admin' ? 'MIND-100001' : STUDENT_ID_CODE,
          role: mode === 'admin' ? 'admin' : 'student',
          status: 'active',
          delete_requested_at: null,
        },
      ]);
      return;
    }

    if (pathname.endsWith('/rest/v1/user_active_sessions')) {
      await fulfillPostgrest(
        route,
        activeUser ? [{ user_id: activeUser.id, session_token: `e2e-session-${mode}` }] : []
      );
      return;
    }

    if (pathname.endsWith('/rest/v1/rpc/get_my_roles')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(mode === 'admin' ? ['admin'] : mode === 'student' ? ['student'] : []),
      });
      return;
    }

    if (pathname.endsWith('/rest/v1/rpc/lookup_student_for_enrollment')) {
      adminRpcCalls.push('lookup_student_for_enrollment');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          found: true,
          profile: {
            id: STUDENT_USER_ID,
            student_id: STUDENT_ID_CODE,
            full_name: 'Neha Patel',
            email: STUDENT_USER.email,
            target_exam: 'SSC CGL',
            created_at: '2026-10-01T00:00:00Z',
          },
          entitlements: [
            {
              id: 'ent-388-1',
              series_id: SER_SSC_BUNDLE_ID,
              series_name: 'SSC CGL Mega Bundle',
              course_type: 'bundle',
              status: entStatus,
              starts_at: '2026-01-01T00:00:00Z',
              valid_until: expiringDate,
              order_code: 'ORD-261226-BUND1',
              payment_method: 'upi_manual',
              is_currently_active: entStatus === 'active',
            },
          ],
          recent_payments: [
            {
              id: 'pay-388-1',
              order_code: 'ORD-261226-BUND1',
              series_id: SER_SSC_BUNDLE_ID,
              plan_purchased: 'SSC CGL Mega Bundle',
              amount: 599,
              status: 'paid',
              payment_method: 'upi_manual',
              upi_reference: '432900112233',
              created_at: '2026-12-01T00:00:00Z',
            },
          ],
        }),
      });
      return;
    }

    if (pathname.endsWith('/rest/v1/rpc/admin_revoke_course_entitlement')) {
      adminRpcCalls.push('admin_revoke_course_entitlement');
      entStatus = 'revoked';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, status: 'revoked' }),
      });
      return;
    }

    if (pathname.endsWith('/rest/v1/rpc/admin_extend_course_entitlement')) {
      adminRpcCalls.push('admin_extend_course_entitlement');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, status: 'active' }),
      });
      return;
    }

    if (pathname.endsWith('/rest/v1/rpc/submit_course_payment_request')) {
      const body = request.postDataJSON() ?? {};
      paymentRpcCalls.push(body);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: true,
          idempotent: true,
          payment_id: 'pay-idemp-99',
          order_code: 'ORD-261226-IDEMP99',
          status: 'pending_verification',
          student_id: STUDENT_ID_CODE,
          amount_inr: 599,
          series_id: SER_SSC_BUNDLE_ID,
          series_name: 'SSC CGL Mega Bundle',
          target_route: `/mcqs/test-series/series/${SER_SSC_BUNDLE_ID}`,
          validity_days: 365,
          upi_reference: String(body.p_upi_reference ?? '998877665544').replace(/\s+/g, ''),
          created_at: '2026-12-26T05:00:00Z',
        }),
      });
      return;
    }

    if (pathname.endsWith('/rest/v1/rpc/get_exam_questions_for_attempt')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(QUESTIONS),
      });
      return;
    }

    if (pathname.endsWith('/rest/v1/mock_categories')) {
      await fulfillPostgrest(route, CATEGORIES);
      return;
    }

    if (pathname.endsWith('/rest/v1/mock_series')) {
      const idFilter = parseEq(url.searchParams.get('id'));
      await fulfillPostgrest(route, idFilter ? SERIES.filter((s) => s.id === idFilter) : SERIES);
      return;
    }

    if (pathname.endsWith('/rest/v1/mock_tests')) {
      if (method === 'PATCH') {
        const idFilter = parseEq(url.searchParams.get('id'));
        const patch = request.postDataJSON() ?? {};
        if (idFilter) {
          testPatches.push({ id: idFilter, payload: patch });
          testsState = testsState.map((t) => (t.id === idFilter ? { ...t, ...patch } : t));
          await fulfillPostgrest(route, testsState.filter((t) => t.id === idFilter));
          return;
        }
      }
      const idFilter = parseEq(url.searchParams.get('id'));
      await fulfillPostgrest(route, idFilter ? testsState.filter((t) => t.id === idFilter) : testsState);
      return;
    }

    if (pathname.endsWith('/rest/v1/questions')) {
      const inIds = parseIn(url.searchParams.get('id'));
      await fulfillPostgrest(route, inIds ? QUESTIONS.filter((q) => inIds.includes(q.id)) : QUESTIONS);
      return;
    }

    if (pathname.endsWith('/rest/v1/payments')) {
      if (options?.expiringBundle && mode === 'student') {
        await fulfillPostgrest(route, [
          {
            id: 'pay-bund-exp-5d',
            user_id: STUDENT_USER_ID,
            order_code: 'ORD-261226-BUND1',
            amount: 599,
            currency: 'INR',
            status: 'paid',
            plan_purchased: 'SSC CGL Mega Bundle',
            series_id: SER_SSC_BUNDLE_ID,
            course_type: 'bundle',
            target_route: `/mcqs/test-series/series/${SER_SSC_BUNDLE_ID}`,
            validity_days: 365,
            valid_until: expiringDate,
            payment_method: 'upi_manual',
            upi_reference: '432900112233',
            student_id_snapshot: STUDENT_ID_CODE,
            created_at: '2025-12-31T00:00:00Z',
            mock_series: { id: SER_SSC_BUNDLE_ID, name: 'SSC CGL Mega Bundle', slug: 'ssc-cgl-mega-bundle' },
          },
        ]);
        return;
      }
      await fulfillPostgrest(route, []);
      return;
    }

    if (pathname.endsWith('/rest/v1/user_course_entitlements')) {
      if (options?.expiringBundle && mode === 'student') {
        await fulfillPostgrest(route, [
          {
            id: 'ent-bund-exp-5d',
            user_id: STUDENT_USER_ID,
            student_id_snapshot: STUDENT_ID_CODE,
            series_id: SER_SSC_BUNDLE_ID,
            series_name: 'SSC CGL Mega Bundle',
            course_type: 'bundle',
            target_route: `/mcqs/test-series/series/${SER_SSC_BUNDLE_ID}`,
            payment_id: 'pay-bund-exp-5d',
            status: entStatus,
            starts_at: '2025-12-31T00:00:00Z',
            valid_until: expiringDate,
            created_at: '2025-12-31T00:00:00Z',
            updated_at: '2025-12-31T00:00:00Z',
            mock_series: { id: SER_SSC_BUNDLE_ID, name: 'SSC CGL Mega Bundle' },
          },
        ]);
        return;
      }
      await fulfillPostgrest(route, []);
      return;
    }

    const accept = request.headers()['accept'] ?? '';
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(accept.includes('application/vnd.pgrst.object+json') ? {} : []),
    });
  });

  return {
    getAdminRpcCalls: () => adminRpcCalls,
    getPaymentRpcCalls: () => paymentRpcCalls,
    getTestPatches: () => testPatches,
  };
}

for (const vp of [
  { name: 'Desktop 1280x800', width: 1280, height: 800, isMobile: false, hasTouch: false },
  { name: 'Mobile 390x844', width: 390, height: 844, isMobile: true, hasTouch: true },
]) {
  test(`RBAC redirects & guest auth portal (${vp.name})`, async ({ browser }) => {
    test.setTimeout(120_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    // 1. Guest access checks
    const guestCtx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      isMobile: vp.isMobile,
      hasTouch: vp.hasTouch,
      serviceWorkers: 'block',
    });
    const gPage = await guestCtx.newPage();
    gPage.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    gPage.on('pageerror', (e) => pageErrors.push(e.message));
    const guestMock = await setupSupabaseMock(gPage, 'guest');

    await gotoHydrated(gPage, '/#/');
    await expect(gPage.getByTestId('auth-view-signin-email')).toBeVisible();
    await expect(gPage.getByRole('button', { name: /guest/i })).toHaveCount(0);
    await assertNoHorizontalOverflow(gPage, `guest / (${vp.name})`);

    for (const protectedRoute of ['#/admin/financials', '#/admin/test-series', '#/purchased']) {
      await gotoHydrated(gPage, `/${protectedRoute}`);
      await expect(gPage).toHaveURL(/#\/$/);
      await expect(gPage.getByTestId('auth-view-signin-email')).toBeVisible();
    }
    expect(guestMock.getAdminRpcCalls()).toEqual([]);
    await guestCtx.close();

    // 2. Authenticated non-admin student RBAC checks
    const stuCtx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      isMobile: vp.isMobile,
      hasTouch: vp.hasTouch,
      serviceWorkers: 'block',
    });
    const sPage = await stuCtx.newPage();
    sPage.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    sPage.on('pageerror', (e) => pageErrors.push(e.message));
    const stuMock = await setupSupabaseMock(sPage, 'student');

    for (const adminRoute of ['#/admin/financials', '#/admin/test-series']) {
      await gotoHydrated(sPage, `/${adminRoute}`);
      await expect(sPage).toHaveURL(/#\/dashboard$/);
      await assertNoHorizontalOverflow(sPage, `student redirected from ${adminRoute} (${vp.name})`);
    }
    expect(stuMock.getAdminRpcCalls()).toEqual([]);

    await gotoHydrated(sPage, '/#/purchased');
    await expect(sPage.getByRole('heading', { level: 1, name: 'My Purchase' })).toBeVisible();
    await assertNoHorizontalOverflow(sPage, `student /purchased (${vp.name})`);
    await stuCtx.close();

    expect(pageErrors, `Page errors (${vp.name}): ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors (${vp.name}): ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test(`Admin bulk CMS & enrollment diagnostics (${vp.name})`, async ({ browser }) => {
    test.setTimeout(150_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      isMobile: vp.isMobile,
      hasTouch: vp.hasTouch,
      serviceWorkers: 'block',
    });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => pageErrors.push(e.message));
    const mock = await setupSupabaseMock(page, 'admin');

    // 1. Admin Test Series bulk publish (skip invalid), Free Demo, Paid Lock
    await gotoHydrated(page, '/#/admin/test-series?tab=tests');
    await expect(page.getByTestId('cms-bulk-test-bar')).toBeVisible();
    await expect(page.getByText('SSC CGL Ready Draft #2')).toBeVisible();
    await assertNoHorizontalOverflow(page, `admin test-series (${vp.name})`);

    const selectAllBox = await page.getByRole('button', { name: /Select All Visible/i }).boundingBox();
    expect(selectAllBox?.height ?? 0).toBeGreaterThanOrEqual(44);

    await page.getByRole('button', { name: /Select All Visible/i }).click();
    await page.getByRole('button', { name: 'Publish Selected' }).click();
    await expect.poll(() => mock.getTestPatches().filter((p) => p.payload?.is_published === true).length).toBeGreaterThanOrEqual(2);
    expect(mock.getTestPatches().some((p) => p.id === TEST_SSC_DRAFT_INVALID_ID && p.payload?.is_published === true)).toBe(false);

    await page.getByTestId(`select-test-${TEST_SSC_DRAFT_READY_ID}`).click();
    await page.getByTestId('cms-bulk-test-bar').getByRole('button', { name: 'Mark Free Demo' }).click();
    await expect.poll(() => mock.getTestPatches().some((p) => p.id === TEST_SSC_DRAFT_READY_ID && p.payload?.is_free_demo === true)).toBe(true);

    await page.getByTestId(`select-test-${TEST_SSC_DRAFT_READY_ID}`).click();
    await page.getByTestId('cms-bulk-test-bar').getByRole('button', { name: 'Set Paid Lock' }).click();
    await expect.poll(() => mock.getTestPatches().some((p) => p.id === TEST_SSC_DRAFT_READY_ID && p.payload?.is_free_demo === false)).toBe(true);

    // 2. Admin Financials MIND-* lookup & ConfirmDialog revoke
    await gotoHydrated(page, '/#/admin/financials');
    const lookupInput = page.getByPlaceholder(/MIND-100001/i);
    await expect(lookupInput).toBeVisible();
    await lookupInput.fill(STUDENT_ID_CODE);
    await page.getByRole('button', { name: /Lookup Student/i }).click();
    await expect(page.getByTestId('student-entitlement-diagnostics')).toBeVisible();
    await expect(page.getByTestId('entitlement-diag-row-ent-388-1')).toContainText('ORD-261226-BUND1');
    await assertNoHorizontalOverflow(page, `admin financials (${vp.name})`);

    await page.getByTestId('revoke-entitlement-btn-ent-388-1').click();
    await page.getByRole('button', { name: 'Revoke Access' }).click();
    await expect.poll(() => mock.getAdminRpcCalls().includes('admin_revoke_course_entitlement')).toBe(true);

    await ctx.close();
    expect(pageErrors, `Page errors (${vp.name}): ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors (${vp.name}): ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test(`Bundle renewal, offline UTR idempotency & modular CBT switching (${vp.name})`, async ({ browser }) => {
    test.setTimeout(150_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      isMobile: vp.isMobile,
      hasTouch: vp.hasTouch,
      serviceWorkers: 'block',
    });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => pageErrors.push(e.message));
    const mock = await setupSupabaseMock(page, 'student', { expiringBundle: true });

    // 1. Expiring bundle renewal + offline UTR preservation + idempotent retry banner
    await gotoHydrated(page, '/#/purchased');
    await expect(page.getByText('SSC CGL Mega Bundle')).toBeVisible();
    await expect(page.getByText('Bundle', { exact: true })).toBeVisible();
    const renewBtn = page.getByTestId('renew-access-btn-pay-bund-exp-5d');
    await expect(renewBtn).toBeVisible();
    const renewBox = await renewBtn.boundingBox();
    expect(renewBox?.height ?? 0).toBeGreaterThanOrEqual(44);
    await assertNoHorizontalOverflow(page, `purchased bundle renewal (${vp.name})`);

    await renewBtn.click();
    const dialog = page.getByTestId('course-checkout-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('Renew Course Access')).toBeVisible();

    await page.evaluate(() => {
      sessionStorage.setItem('__e2e_offline', '1');
      window.dispatchEvent(new Event('offline'));
    });

    const utrInput = dialog.getByLabel(/UPI Transaction Reference/i);
    await utrInput.fill('998877665544');
    await dialog.getByTestId('submit-upi-request-btn').click();
    await expect(dialog.getByRole('alert')).toContainText(/offline/i);
    await expect(utrInput).toHaveValue('998877665544');
    expect(mock.getPaymentRpcCalls()).toHaveLength(0);

    await page.evaluate(() => {
      sessionStorage.setItem('__e2e_offline', '0');
      window.dispatchEvent(new Event('online'));
    });

    await dialog.getByTestId('submit-upi-request-btn').click();
    await expect(dialog.getByTestId('checkout-pending-state')).toBeVisible();
    await expect(dialog.getByText('Request Already Recorded')).toBeVisible();
    await expect(dialog.getByText(/ORD-261226-IDEMP99/)).toBeVisible();
    expect(mock.getPaymentRpcCalls()).toHaveLength(1);

    // 2. Modular CBT switching: SSC CGL TCS iON -> clean Eduquity context -> BPSC default
    await gotoHydrated(page, `/#/exam/${TEST_SSC_VALID_ID}`);
    await expect(page.getByTestId('ssc-cgl-cbt-skin-selector')).toBeVisible();
    await page.getByTestId('cbt-skin-option-ssc_cgl_tcs_ion').click();
    await page.getByTestId('onboarding-declaration-checkbox').check();
    await page.getByTestId('mock-onboarding-start-btn').click();
    await expect(page.getByTestId('cbt-skin-tcs-ion')).toBeVisible();
    await assertNoHorizontalOverflow(page, `SSC TCS iON (${vp.name})`);
    await ctx.close();

    // Open a clean context so the crash-safe in_progress TCS iON attempt does not bypass onboarding
    const eduCtx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      isMobile: vp.isMobile,
      hasTouch: vp.hasTouch,
      serviceWorkers: 'block',
    });
    const eduPage = await eduCtx.newPage();
    eduPage.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    eduPage.on('pageerror', (e) => pageErrors.push(e.message));
    await setupSupabaseMock(eduPage, 'student', { expiringBundle: true });

    await gotoHydrated(eduPage, `/#/exam/${TEST_SSC_VALID_ID}`);
    await expect(eduPage.getByTestId('ssc-cgl-cbt-skin-selector')).toBeVisible();
    await eduPage.getByTestId('cbt-skin-option-ssc_cgl_eduquity').click();
    await eduPage.getByTestId('onboarding-declaration-checkbox').check();
    await eduPage.getByTestId('mock-onboarding-start-btn').click();
    await expect(eduPage.getByTestId('cbt-skin-eduquity')).toBeVisible();
    await assertNoHorizontalOverflow(eduPage, `SSC Eduquity (${vp.name})`);

    await gotoHydrated(eduPage, `/#/exam/${TEST_BPSC_FREE_ID}`);
    await expect(eduPage.getByTestId('mock-onboarding-overlay')).toBeVisible();
    await expect(eduPage.getByTestId('ssc-cgl-cbt-skin-selector')).toHaveCount(0);
    await eduPage.getByTestId('onboarding-declaration-checkbox').check();
    await eduPage.getByTestId('mock-onboarding-start-btn').click();
    await expect(eduPage.getByTestId('cbt-save-next-btn')).toBeVisible();
    await expect(eduPage.getByTestId('cbt-skin-tcs-ion')).toHaveCount(0);
    await expect(eduPage.getByTestId('cbt-skin-eduquity')).toHaveCount(0);
    await assertNoHorizontalOverflow(eduPage, `BPSC default (${vp.name})`);

    await eduCtx.close();
    expect(pageErrors, `Page errors (${vp.name}): ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors (${vp.name}): ${consoleErrors.join(' | ')}`).toEqual([]);
  });
}
