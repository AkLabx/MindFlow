/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import { ROUTES } from '@/config/routes';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { AdminTestSeriesDashboard } from '@/features/admin/test-series/pages/AdminTestSeriesDashboard';
import { CourseCheckoutDialog } from '../components/CourseCheckoutDialog';
import { PurchasedCoursesPage } from '../pages/PurchasedCoursesPage';
import { PreparedMockExamPage } from '../pages/PreparedMockExamPage';
import { clearPreparedMockTestsCache } from '../api/mockTestsApi';
import {
    SSC_CGL_CBT_SKIN_STORAGE_KEY,
    getPreferredSscCglSkin,
    setPreferredSscCglSkin,
} from '../components/cbt/types';

const {
    fromMock,
    rpcMock,
    syncMetadataMap,
    mockUser,
    mockProfile,
} = vi.hoisted(() => ({
    fromMock: vi.fn(),
    rpcMock: vi.fn(),
    syncMetadataMap: new Map<string, { key: string; data: any; updatedAt: number }>(),
    mockUser: {
        id: 'student-v388-1',
        email: 'student388@example.com',
        email_confirmed_at: '2026-10-01T00:00:00Z',
        user_metadata: { full_name: 'Kavya Nair', onboarding_completed: true },
    },
    mockProfile: {
        id: 'student-v388-1',
        full_name: 'Kavya Nair',
        email: 'student388@example.com',
        target_exam: 'SSC CGL',
        student_id: 'MIND-100388',
        avatar_url: null,
        role: 'student',
    },
}));

vi.mock('@/lib/supabase', () => ({
    supabase: {
        from: fromMock,
        rpc: rpcMock,
        auth: {
            getSession: vi.fn(async () => ({ data: { session: { user: mockUser } }, error: null })),
            getUser: vi.fn(async () => ({ data: { user: mockUser }, error: null })),
        },
    },
}));

vi.mock('@/lib/db', () => ({
    db: {
        getCacheEntry: vi.fn(async (key: string) => syncMetadataMap.get(key) ?? null),
        setCacheEntry: vi.fn(async (key: string, data: any) => {
            if (data === null) {
                syncMetadataMap.delete(key);
                return;
            }
            syncMetadataMap.set(key, { key, data, updatedAt: Date.now() });
        }),
        deleteCacheEntriesByPrefix: vi.fn(async (prefixes: string[]) => {
            for (const key of Array.from(syncMetadataMap.keys())) {
                if (prefixes.some((p) => key.startsWith(p))) {
                    syncMetadataMap.delete(key);
                }
            }
        }),
        getActiveSession: vi.fn(async () => null),
        saveActiveSession: vi.fn(async () => {}),
        clearActiveSession: vi.fn(async () => {}),
        getAllSavedQuizzes: vi.fn(async () => []),
    },
}));

vi.mock('@/features/auth', () => ({
    useAuth: () => ({
        user: mockUser,
        profile: mockProfile,
        roles: ['student'],
        isAdmin: false,
        loading: false,
    }),
}));

vi.mock('@/features/auth/context/AuthContext', () => ({
    useAuth: () => ({
        user: mockUser,
        profile: mockProfile,
        roles: ['student'],
        isAdmin: false,
        loading: false,
    }),
}));

vi.mock('@/lib/haptics', () => ({
    triggerHaptic: vi.fn(),
}));

vi.mock('@/lib/telemetry', () => ({
    telemetry: { track: vi.fn(), emit: vi.fn() },
}));

vi.mock('@/lib/nativeScreenSecurity', () => ({
    usePaidScreenSecurity: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
    Capacitor: {
        isNativePlatform: () => false,
    },
}));

vi.mock('@capacitor/clipboard', () => ({
    Clipboard: {
        write: vi.fn().mockResolvedValue(undefined),
    },
}));

const getByPath = (row: any, col: string): any => {
    if (!row || typeof row !== 'object') return undefined;
    if (!col.includes('.')) return row[col];
    return col.split('.').reduce<any>((acc, key) => (acc && typeof acc === 'object' ? acc[key] : undefined), row);
};

const createChain = (rows: any[], singleMode = false) => {
    const filters: Array<(row: any) => boolean> = [];
    let isSingle = singleMode;

    const execute = () => {
        const filtered = rows.filter((row) => filters.every((fn) => fn(row)));
        if (isSingle) {
            const first = filtered[0] ?? null;
            return Promise.resolve({
                data: first,
                error: first ? null : { code: 'PGRST116', message: '0 rows' },
            });
        }
        return Promise.resolve({ data: filtered, error: null });
    };

    const chain: any = {
        eq: vi.fn((col: string, val: any) => {
            filters.push((row) => getByPath(row, col) === val);
            return chain;
        }),
        neq: vi.fn((col: string, val: any) => {
            filters.push((row) => getByPath(row, col) !== val);
            return chain;
        }),
        in: vi.fn((col: string, vals: any[]) => {
            filters.push((row) => Array.isArray(vals) && vals.includes(getByPath(row, col)));
            return chain;
        }),
        is: vi.fn(() => chain),
        or: vi.fn(() => chain),
        order: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        maybeSingle: vi.fn(() => {
            isSingle = true;
            return execute();
        }),
        single: vi.fn(() => {
            isSingle = true;
            return execute();
        }),
        then: (resolve: any, reject: any) => execute().then(resolve, reject),
    };
    return chain;
};

describe('MindFlow v1.0.388 — Gen 2 Paid Course & Assessment Integration Matrix', () => {
    const setOnlineState = (online: boolean) => {
        Object.defineProperty(window.navigator, 'onLine', {
            configurable: true,
            get: () => online,
        });
    };

    beforeEach(() => {
        cleanup();
        localStorage.clear();
        syncMetadataMap.clear();
        clearPreparedMockTestsCache();
        useNotificationStore.setState({ toasts: [], activePopup: null });
        fromMock.mockReset();
        rpcMock.mockReset();
        setOnlineState(true);
        HTMLDialogElement.prototype.showModal = function () {
            this.setAttribute('open', '');
        };
        HTMLDialogElement.prototype.close = function () {
            this.removeAttribute('open');
        };
    });

    afterEach(() => {
        cleanup();
        setOnlineState(true);
        vi.restoreAllMocks();
    });

    describe('AdminTestSeriesDashboard bulk demo/lock/publish controls', () => {
        const makeCmsFixture = () => {
            const cat = { id: 'cat-1', name: 'SSC CGL', display_order: 1, is_active: true };
            const series = {
                id: 'ser-1',
                category_id: 'cat-1',
                name: 'SSC CGL Tier 1 Pro',
                is_published: true,
                series_type: 'MOCK',
                mock_categories: { id: 'cat-1', name: 'SSC CGL' },
            };
            const tests = [
                {
                    id: 't-pub-1',
                    series_id: 'ser-1',
                    name: 'SSC Live Mock 1',
                    description: 'Published paid test',
                    duration_minutes: 60,
                    total_marks: 200,
                    passing_marks: 120,
                    negative_marks: 0.5,
                    question_ids: ['q1', 'q2'],
                    is_published: true,
                    is_free_demo: false,
                    display_order: 1,
                    created_at: '2026-12-01T00:00:00Z',
                    mock_series: series,
                },
                {
                    id: 't-draft-ready',
                    series_id: 'ser-1',
                    name: 'SSC Ready Draft 2',
                    description: 'Valid draft ready for publish',
                    duration_minutes: 60,
                    total_marks: 200,
                    passing_marks: 120,
                    negative_marks: 0.5,
                    question_ids: ['q3'],
                    is_published: false,
                    is_free_demo: false,
                    display_order: 2,
                    created_at: '2026-12-02T00:00:00Z',
                    mock_series: series,
                },
                {
                    id: 't-draft-invalid',
                    series_id: 'ser-1',
                    name: 'SSC Empty Draft 3',
                    description: 'Incomplete draft with zero questions',
                    duration_minutes: 60,
                    total_marks: 200,
                    passing_marks: 120,
                    negative_marks: 0.5,
                    question_ids: [],
                    is_published: false,
                    is_free_demo: true,
                    display_order: 3,
                    created_at: '2026-12-03T00:00:00Z',
                    mock_series: series,
                },
            ];
            return { categories: [cat], series: [series], tests };
        };

        const bindCmsSupabase = (
            fixture: ReturnType<typeof makeCmsFixture>,
            opts?: { failUpdateId?: string }
        ) => {
            const updateCalls: Array<{ id: string; payload: any }> = [];
            fromMock.mockImplementation((table: string) => {
                if (table === DB_TABLES.MOCK.CATEGORIES) {
                    return { select: vi.fn(() => createChain(fixture.categories)) };
                }
                if (table === DB_TABLES.MOCK.SERIES) {
                    return { select: vi.fn(() => createChain(fixture.series)) };
                }
                if (table === DB_TABLES.MOCK.TESTS) {
                    return {
                        select: vi.fn(() => createChain(fixture.tests)),
                        update: vi.fn((payload: any) => ({
                            eq: vi.fn((_col: string, id: string) => ({
                                select: vi.fn(() => ({
                                    single: vi.fn(async () => {
                                        updateCalls.push({ id, payload });
                                        if (opts?.failUpdateId === id) {
                                            return { data: null, error: new Error('Simulated RLS error') };
                                        }
                                        const existing = fixture.tests.find((t) => t.id === id);
                                        const updated = { ...existing, ...payload };
                                        fixture.tests = fixture.tests.map((t) => (t.id === id ? updated : t));
                                        return { data: updated, error: null };
                                    }),
                                })),
                            })),
                        })),
                    };
                }
                return { select: vi.fn(() => createChain([])) };
            });
            return updateCalls;
        };

        it('runs bulk Publish (skipping invalid 0-question drafts), Free Demo, Paid Lock, Move to Draft, and 1-tap Demo toggle with >=44px controls', async () => {
            const fixture = makeCmsFixture();
            const updateCalls = bindCmsSupabase(fixture);

            render(
                <MemoryRouter initialEntries={['/admin/test-series?tab=tests']}>
                    <AdminTestSeriesDashboard />
                </MemoryRouter>
            );

            await waitFor(() => {
                expect(screen.getByTestId('cms-bulk-test-bar')).toBeTruthy();
                expect(screen.getByText('SSC Empty Draft 3')).toBeTruthy();
            });

            // 1. Select All Visible -> verify Clear Selection toggle & >=44px type="button" controls
            const selectAllBtn = screen.getByRole('button', { name: 'Select All Visible (3)' });
            expect(selectAllBtn.getAttribute('type')).toBe('button');
            expect(selectAllBtn.className).toContain('min-h-[44px]');
            fireEvent.click(selectAllBtn);

            expect(screen.getByText('3 selected')).toBeTruthy();
            expect(screen.getByRole('button', { name: 'Clear Selection' })).toBeTruthy();

            const bulkBar = screen.getByTestId('cms-bulk-test-bar');
            for (const btn of Array.from(bulkBar.querySelectorAll('button'))) {
                expect(btn.getAttribute('type')).toBe('button');
                expect(btn.className).toContain('min-h-[44px]');
            }

            // 2. Publish Selected -> skips SSC Empty Draft 3 cleanly!
            fireEvent.click(screen.getByRole('button', { name: 'Publish Selected' }));
            await waitFor(() => {
                expect(updateCalls.map((c) => c.id)).toEqual(['t-pub-1', 't-draft-ready']);
            });
            expect(updateCalls.some((c) => c.id === 't-draft-invalid')).toBe(false);
            await waitFor(() => {
                const toasts = useNotificationStore.getState().toasts;
                const last = toasts[toasts.length - 1];
                expect(last.title).toBe('Bulk Test Update Complete');
                expect(last.message).toBe('2 published • 1 skipped.');
            });
            // Selection resets after bulk operation
            expect(screen.getByRole('button', { name: 'Select All Visible (3)' })).toBeTruthy();

            // 3. Mark Free Demo across two selected tests
            fireEvent.click(screen.getByTestId('select-test-t-pub-1'));
            fireEvent.click(screen.getByTestId('select-test-t-draft-ready'));
            fireEvent.click(screen.getByRole('button', { name: 'Mark Free Demo' }));
            await waitFor(() => {
                expect(updateCalls.slice(-2)).toEqual([
                    { id: 't-pub-1', payload: { is_free_demo: true } },
                    { id: 't-draft-ready', payload: { is_free_demo: true } },
                ]);
            });
            await waitFor(() => {
                const last = useNotificationStore.getState().toasts.at(-1);
                expect(last?.message).toBe('2 marked Free Demo.');
            });

            // 4. Set Paid Lock across all 3 visible tests
            fireEvent.click(screen.getByRole('button', { name: 'Select All Visible (3)' }));
            fireEvent.click(screen.getByRole('button', { name: 'Set Paid Lock' }));
            await waitFor(() => {
                expect(updateCalls.slice(-3)).toEqual([
                    { id: 't-pub-1', payload: { is_free_demo: false } },
                    { id: 't-draft-ready', payload: { is_free_demo: false } },
                    { id: 't-draft-invalid', payload: { is_free_demo: false } },
                ]);
            });
            await waitFor(() => {
                const last = useNotificationStore.getState().toasts.at(-1);
                expect(last?.message).toBe('3 set to Paid Lock.');
            });

            // 5. Move to Draft on single selected test
            fireEvent.click(screen.getByTestId('select-test-t-pub-1'));
            fireEvent.click(screen.getByRole('button', { name: 'Move to Draft' }));
            await waitFor(() => {
                expect(updateCalls.at(-1)).toEqual({
                    id: 't-pub-1',
                    payload: { is_published: false },
                });
            });
            await waitFor(() => {
                const last = useNotificationStore.getState().toasts.at(-1);
                expect(last?.message).toBe('1 moved to Draft.');
            });

            // 6. Individual 1-tap Free Demo toggle on TestCard
            fireEvent.click(screen.getByTestId('toggle-free-demo-t-draft-invalid'));
            await waitFor(() => {
                expect(updateCalls.at(-1)).toEqual({
                    id: 't-draft-invalid',
                    payload: { is_free_demo: true },
                });
            });
        });

        it('reports partial failures with warning toast during bulk updates without crashing', async () => {
            const fixture = makeCmsFixture();
            bindCmsSupabase(fixture, { failUpdateId: 't-draft-ready' });

            render(
                <MemoryRouter initialEntries={['/admin/test-series?tab=tests']}>
                    <AdminTestSeriesDashboard />
                </MemoryRouter>
            );

            await waitFor(() => {
                expect(screen.getByTestId('select-test-t-pub-1')).toBeTruthy();
            });

            fireEvent.click(screen.getByTestId('select-test-t-pub-1'));
            fireEvent.click(screen.getByTestId('select-test-t-draft-ready'));
            fireEvent.click(screen.getByTestId('select-test-t-draft-invalid'));
            fireEvent.click(screen.getByRole('button', { name: 'Publish Selected' }));

            await waitFor(() => {
                const last = useNotificationStore.getState().toasts.at(-1);
                expect(last?.variant).toBe('warning');
                expect(last?.message).toBe('1 published • 1 skipped • 1 failed.');
            });
        });
    });

    describe('CourseCheckoutDialog idempotent UI banner & offline UTR preservation', () => {
        const paidSeries = {
            id: 'ser-paid-388',
            name: 'SSC CGL Ultimate Bundle',
            price_inr: 599,
            mrp_inr: 1199,
            validity_days: 365,
            category_name: 'SSC CGL',
        };

        it('preserves typed UTR offline, then renders Request Already Recorded banner on idempotent retry online', async () => {
            fromMock.mockImplementation((table: string) => {
                if (table === 'app_ui_config') {
                    return { select: vi.fn(() => createChain([{ branding: { upi_id: 'mindflow@upi' } }])) };
                }
                return { select: vi.fn(() => createChain([])) };
            });

            setOnlineState(false);
            render(
                <MemoryRouter>
                    <CourseCheckoutDialog
                        isOpen
                        onClose={vi.fn()}
                        series={paidSeries}
                        studentId="MIND-100388"
                        userId={mockUser.id}
                    />
                </MemoryRouter>
            );

            const utrInput = (await screen.findByLabelText(/UPI Transaction Reference/i)) as HTMLInputElement;
            const submitBtn = screen.getByTestId('submit-upi-request-btn') as HTMLButtonElement;

            // <6 chars keeps submit button disabled
            fireEvent.change(utrInput, { target: { value: '12345' } });
            expect(submitBtn.disabled).toBe(true);

            // Offline submit preserves typed UTR and avoids RPC calls
            fireEvent.change(utrInput, { target: { value: '432988776655' } });
            expect(submitBtn.disabled).toBe(false);
            fireEvent.click(submitBtn);

            const alertEl = await screen.findByRole('alert');
            expect(alertEl.textContent).toMatch(/offline/i);
            expect(alertEl.textContent).toMatch(/UTR stays saved/i);
            expect(utrInput.value).toBe('432988776655');
            expect(rpcMock).not.toHaveBeenCalled();

            // Reconnect and retry -> idempotent response surfaces dedicated idempotent UI banner + info toast
            setOnlineState(true);
            rpcMock.mockResolvedValueOnce({
                data: {
                    ok: true,
                    idempotent: true,
                    payment_id: 'pay-idemp-388',
                    order_code: 'ORD-261226-IDEMP1',
                    status: 'pending_verification',
                    student_id: 'MIND-100388',
                    amount_inr: 599,
                    series_id: paidSeries.id,
                    series_name: paidSeries.name,
                    target_route: `/mcqs/test-series/series/${paidSeries.id}`,
                    validity_days: 365,
                    upi_reference: '432988776655',
                    created_at: '2026-12-26T05:00:00Z',
                },
                error: null,
            });

            fireEvent.click(submitBtn);

            await waitFor(() => {
                expect(screen.getByTestId('checkout-pending-state')).toBeTruthy();
            });
            expect(screen.getByText('Request Already Recorded')).toBeTruthy();
            expect(screen.getByText(/ORD-261226-IDEMP1/)).toBeTruthy();
            const toast = useNotificationStore.getState().toasts.at(-1);
            expect(toast?.variant).toBe('info');
            expect(toast?.title).toBe('Existing Pending Request Found');
        });

        it('renders fresh Payment Request Submitted! state and success toast when idempotent is false', async () => {
            fromMock.mockImplementation((table: string) => {
                if (table === 'app_ui_config') {
                    return { select: vi.fn(() => createChain([{ branding: { upi_id: 'mindflow@upi' } }])) };
                }
                return { select: vi.fn(() => createChain([])) };
            });

            rpcMock.mockResolvedValueOnce({
                data: {
                    ok: true,
                    idempotent: false,
                    payment_id: 'pay-fresh-388',
                    order_code: 'ORD-261226-FRESH1',
                    status: 'pending_verification',
                    student_id: 'MIND-100388',
                    amount_inr: 599,
                    series_id: paidSeries.id,
                    series_name: paidSeries.name,
                    target_route: `/mcqs/test-series/series/${paidSeries.id}`,
                    validity_days: 365,
                    upi_reference: '554433221100',
                    created_at: '2026-12-26T05:10:00Z',
                },
                error: null,
            });

            render(
                <MemoryRouter>
                    <CourseCheckoutDialog
                        isOpen
                        onClose={vi.fn()}
                        series={paidSeries}
                        studentId="MIND-100388"
                        userId={mockUser.id}
                    />
                </MemoryRouter>
            );

            fireEvent.change(await screen.findByLabelText(/UPI Transaction Reference/i), {
                target: { value: '554433221100' },
            });
            fireEvent.click(screen.getByTestId('submit-upi-request-btn'));

            await waitFor(() => {
                expect(screen.getByText('Payment Request Submitted!')).toBeTruthy();
            });
            expect(screen.getByText(/ORD-261226-FRESH1/)).toBeTruthy();
            const toast = useNotificationStore.getState().toasts.at(-1);
            expect(toast?.variant).toBe('success');
            expect(toast?.title).toBe('Payment Request Submitted');
        });
    });

    describe('PurchasedCoursesPage bundle renewal matrix', () => {
        it('hides Renew Access for >14d bundles, shows Renew Access for <=14d & expired bundles, and renders ENT-* fallback bundles', async () => {
            const nowMs = Date.now();
            const plus60d = new Date(nowMs + 60 * 86_400_000).toISOString();
            const plus3d = new Date(nowMs + 3 * 86_400_000).toISOString();
            const minus10d = new Date(nowMs - 10 * 86_400_000).toISOString();
            let receiptsFetchCount = 0;

            fromMock.mockImplementation((table: string) => {
                if (table === DB_TABLES.BILLING.PAYMENTS) {
                    receiptsFetchCount += 1;
                    return {
                        select: vi.fn(() =>
                            createChain([
                                {
                                    id: 'pay-bundle-active',
                                    user_id: mockUser.id,
                                    order_code: 'ORD-BUND-ACTIVE',
                                    amount: 799,
                                    currency: 'INR',
                                    status: 'paid',
                                    plan_purchased: 'Active Mega Bundle',
                                    series_id: 'ser-bund-active',
                                    course_type: 'bundle',
                                    target_route: '/mcqs/test-series/series/ser-bund-active',
                                    validity_days: 365,
                                    valid_until: plus60d,
                                    payment_method: 'upi_manual',
                                    upi_reference: 'UTRACT60',
                                    created_at: '2026-10-01T00:00:00Z',
                                },
                                {
                                    id: 'pay-bundle-soon',
                                    user_id: mockUser.id,
                                    order_code: 'ORD-BUND-SOON',
                                    amount: 599,
                                    currency: 'INR',
                                    status: 'paid',
                                    plan_purchased: 'Expiring SSC Bundle',
                                    series_id: 'ser-bund-soon',
                                    course_type: 'bundle',
                                    target_route: '/mcqs/test-series/series/ser-bund-soon',
                                    validity_days: 365,
                                    valid_until: plus3d,
                                    payment_method: 'upi_manual',
                                    upi_reference: 'UTRSOON3',
                                    created_at: '2025-12-29T00:00:00Z',
                                },
                                {
                                    id: 'pay-bundle-expired',
                                    user_id: mockUser.id,
                                    order_code: 'ORD-BUND-EXP',
                                    amount: 499,
                                    currency: 'INR',
                                    status: 'paid',
                                    plan_purchased: 'Expired BPSC Bundle',
                                    series_id: 'ser-bund-exp',
                                    course_type: 'bundle',
                                    target_route: '/mcqs/test-series/series/ser-bund-exp',
                                    validity_days: 365,
                                    valid_until: minus10d,
                                    payment_method: 'upi_manual',
                                    upi_reference: 'UTREXP10',
                                    created_at: '2025-12-01T00:00:00Z',
                                },
                            ])
                        ),
                    };
                }
                if (table === DB_TABLES.BILLING.ENTITLEMENTS) {
                    return {
                        select: vi.fn(() =>
                            createChain([
                                {
                                    id: 'ent-direct-bundle-uuid',
                                    user_id: mockUser.id,
                                    student_id_snapshot: 'MIND-100388',
                                    series_id: 'ser-bund-direct',
                                    series_name: 'Admin Gifted Bundle',
                                    course_type: 'bundle',
                                    target_route: '/mcqs/test-series/series/ser-bund-direct',
                                    payment_id: null,
                                    status: 'active',
                                    starts_at: '2026-12-20T00:00:00Z',
                                    valid_until: plus60d,
                                    created_at: '2026-12-20T00:00:00Z',
                                    updated_at: '2026-12-20T00:00:00Z',
                                },
                            ])
                        ),
                    };
                }
                if (table === DB_TABLES.MOCK.SERIES) {
                    return {
                        select: vi.fn(() =>
                            createChain([
                                {
                                    id: 'ser-bund-soon',
                                    name: 'Expiring SSC Bundle',
                                    price_inr: 649,
                                    mrp_inr: 1299,
                                    validity_days: 365,
                                    is_premium: true,
                                    is_published: true,
                                    course_type: 'bundle',
                                    mock_categories: { id: 'cat-ssc', name: 'SSC CGL', is_active: true },
                                },
                            ])
                        ),
                    };
                }
                if (table === 'app_ui_config') {
                    return { select: vi.fn(() => createChain([{ branding: { upi_id: 'mindflow@upi' } }])) };
                }
                return { select: vi.fn(() => createChain([])) };
            });

            rpcMock.mockResolvedValueOnce({
                data: {
                    ok: true,
                    idempotent: false,
                    payment_id: 'pay-renew-ok',
                    order_code: 'ORD-261226-RENOK',
                    status: 'pending_verification',
                    student_id: 'MIND-100388',
                    amount_inr: 649,
                    series_id: 'ser-bund-soon',
                    series_name: 'Expiring SSC Bundle',
                    target_route: '/mcqs/test-series/series/ser-bund-soon',
                    validity_days: 365,
                    upi_reference: '776655443322',
                    created_at: '2026-12-26T05:30:00Z',
                },
                error: null,
            });

            render(
                <MemoryRouter initialEntries={[ROUTES.PURCHASED]}>
                    <PurchasedCoursesPage />
                </MemoryRouter>
            );

            await waitFor(() => {
                expect(screen.getAllByTestId('purchase-receipt-card')).toHaveLength(4);
            });

            expect(screen.getByText('Admin Gifted Bundle')).toBeTruthy();
            expect(screen.getByText(/Order ID: #ENT-ENT-DIRE/i)).toBeTruthy();
            expect(screen.getAllByText('Bundle').length).toBeGreaterThanOrEqual(4);

            // >14d active bundle hides Renew Access button
            expect(screen.queryByTestId('renew-access-btn-pay-bundle-active')).toBeNull();
            // <=14d and expired bundles render >=44px Renew Access buttons
            const soonBtn = screen.getByTestId('renew-access-btn-pay-bundle-soon');
            const expBtn = screen.getByTestId('renew-access-btn-pay-bundle-expired');
            expect(soonBtn.className).toContain('min-h-[44px]');
            expect(expBtn.className).toContain('min-h-[44px]');
            expect(screen.getByText(/3 days remaining/i)).toBeTruthy();
            expect(screen.getByText('Expired')).toBeTruthy();

            const fetchesBeforeRenew = receiptsFetchCount;
            fireEvent.click(soonBtn);

            const dialog = await screen.findByTestId('course-checkout-dialog');
            expect(within(dialog).getByText('Renew Course Access')).toBeTruthy();
            await waitFor(() => {
                expect(within(dialog).getByText('₹649')).toBeTruthy();
            });

            fireEvent.change(within(dialog).getByLabelText(/UPI Transaction Reference/i), {
                target: { value: '776655443322' },
            });
            fireEvent.click(within(dialog).getByTestId('submit-upi-request-btn'));

            await waitFor(() => {
                expect(receiptsFetchCount).toBeGreaterThan(fetchesBeforeRenew);
                expect(within(dialog).getByText(/ORD-261226-RENOK/)).toBeTruthy();
            });
        });
    });

    describe('Modular CBT shell switching (BPSC, TCS iON, Eduquity)', () => {
        const Q1_ID = '88888888-8888-4888-8888-000000000001';
        const sampleQuestions = [
            {
                id: Q1_ID,
                v1_id: Q1_ID,
                subject: 'Polity',
                question: 'Which Article guarantees Right to Equality?',
                question_hi: 'कौन-सा अनुच्छेद समानता के अधिकार की गारंटी देता है?',
                options: ['Article 14', 'Article 19', 'Article 21', 'Article 32'],
                options_hi: ['अनुच्छेद 14', 'अनुच्छेद 19', 'अनुच्छेद 21', 'अनुच्छेद 32'],
                correct: 'Article 14',
                correct_answer: 'Article 14',
            },
        ];

        const setupExamTables = (testRow: any) => {
            fromMock.mockImplementation((table: string) => {
                if (table === DB_TABLES.MOCK.TESTS) {
                    return { select: vi.fn(() => createChain([testRow])) };
                }
                if (table === DB_TABLES.BANK.QUESTIONS) {
                    return { select: vi.fn(() => createChain(sampleQuestions)) };
                }
                return { select: vi.fn(() => createChain([])) };
            });
            rpcMock.mockImplementation(async (name: string) => {
                if (name === DB_RPCS.GET_EXAM_QUESTIONS_FOR_ATTEMPT) {
                    return { data: sampleQuestions, error: null };
                }
                return { data: [], error: null };
            });
        };

        it('keeps BPSC on BpscDefaultExamShell ignoring SSC skin override, and switches SSC CGL between TCS iON and Eduquity with localStorage persistence', async () => {
            // Seed SSC override in localStorage — BPSC MUST ignore it
            setPreferredSscCglSkin('ssc_cgl_eduquity');
            const bpscTest = {
                id: 't-bpsc-388',
                series_id: 'ser-bpsc-388',
                name: '71st BPSC Prelims Mock 388',
                attempt_mode: 'mock_only',
                duration_minutes: 120,
                total_marks: 1,
                passing_marks: 1,
                negative_marks: 0.33,
                question_ids: [Q1_ID],
                is_published: true,
                is_free_demo: true,
                mock_series: {
                    id: 'ser-bpsc-388',
                    name: '71st BPSC Series',
                    is_premium: false,
                    is_published: true,
                    mock_categories: { id: 'cat-bpsc', name: 'BPSC', slug: 'bpsc', is_active: true },
                },
            };
            setupExamTables(bpscTest);

            const { unmount: unmountBpsc } = render(
                <MemoryRouter initialEntries={['/exam/t-bpsc-388']}>
                    <Routes>
                        <Route path="/exam/:testId" element={<PreparedMockExamPage />} />
                    </Routes>
                </MemoryRouter>
            );

            await waitFor(() => {
                expect(screen.getByTestId('mock-onboarding-overlay')).toBeTruthy();
            });
            expect(screen.queryByTestId('ssc-cgl-cbt-skin-selector')).toBeNull();
            fireEvent.click(screen.getByTestId('onboarding-declaration-checkbox'));
            fireEvent.click(screen.getByTestId('mock-onboarding-start-btn'));

            await waitFor(() => {
                expect(screen.getByTestId('cbt-save-next-btn')).toBeTruthy();
            });
            expect(screen.queryByTestId('cbt-skin-tcs-ion')).toBeNull();
            expect(screen.queryByTestId('cbt-skin-eduquity')).toBeNull();
            unmountBpsc();

            // SSC CGL -> switch from Eduquity to TCS iON Classic
            localStorage.removeItem(SSC_CGL_CBT_SKIN_STORAGE_KEY);
            clearPreparedMockTestsCache();
            const sscTest = {
                id: 't-ssc-388',
                series_id: 'ser-ssc-388',
                name: 'SSC CGL Tier 1 Full Mock 388',
                attempt_mode: 'mock_only',
                duration_minutes: 60,
                total_marks: 2,
                passing_marks: 1,
                negative_marks: 0.5,
                question_ids: [Q1_ID],
                is_published: true,
                is_free_demo: true,
                mock_series: {
                    id: 'ser-ssc-388',
                    name: 'SSC CGL Tier 1 Pack',
                    is_premium: false,
                    is_published: true,
                    mock_categories: { id: 'cat-ssc', name: 'SSC CGL', slug: 'ssc-cgl', is_active: true },
                },
            };
            setupExamTables(sscTest);

            const { unmount: unmountTcs } = render(
                <MemoryRouter initialEntries={['/exam/t-ssc-388']}>
                    <Routes>
                        <Route path="/exam/:testId" element={<PreparedMockExamPage />} />
                    </Routes>
                </MemoryRouter>
            );

            await waitFor(() => {
                expect(screen.getByTestId('ssc-cgl-cbt-skin-selector')).toBeTruthy();
            });
            fireEvent.click(screen.getByTestId('cbt-skin-option-ssc_cgl_tcs_ion'));
            fireEvent.click(screen.getByTestId('onboarding-declaration-checkbox'));
            fireEvent.click(screen.getByTestId('mock-onboarding-start-btn'));

            await waitFor(() => {
                expect(screen.getByTestId('cbt-skin-tcs-ion')).toBeTruthy();
            });
            expect(getPreferredSscCglSkin()).toBe('ssc_cgl_tcs_ion');
            unmountTcs();

            // SSC CGL -> switch to Eduquity New Pattern & verify persistence
            clearPreparedMockTestsCache();
            render(
                <MemoryRouter initialEntries={['/exam/t-ssc-388']}>
                    <Routes>
                        <Route path="/exam/:testId" element={<PreparedMockExamPage />} />
                    </Routes>
                </MemoryRouter>
            );

            await waitFor(() => {
                expect(screen.getByTestId('ssc-cgl-cbt-skin-selector')).toBeTruthy();
            });
            fireEvent.click(screen.getByTestId('cbt-skin-option-ssc_cgl_eduquity'));
            fireEvent.click(screen.getByTestId('onboarding-declaration-checkbox'));
            fireEvent.click(screen.getByTestId('mock-onboarding-start-btn'));

            await waitFor(() => {
                expect(screen.getByTestId('cbt-skin-eduquity')).toBeTruthy();
                expect(screen.getByTestId('eduquity-zoom-in-btn')).toBeTruthy();
            });
            expect(getPreferredSscCglSkin()).toBe('ssc_cgl_eduquity');
        });
    });
});
