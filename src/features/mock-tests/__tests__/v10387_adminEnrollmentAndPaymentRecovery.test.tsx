/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import { ROUTES } from '@/config/routes';
import {
    MOCK_TEST_DETAIL_STORAGE_PREFIX,
    MOCK_TEST_QUESTIONS_IDB_PREFIX,
    MOCK_TEST_QUESTIONS_STORAGE_PREFIX,
} from '../api/mockCacheAndSync';
import {
    clearPreparedMockTestsCache,
    isPurchaseRequiredError,
    readPreparedTestQuestionsIndexedDBCache,
    submitCoursePaymentRequest,
} from '../api/mockTestsApi';
import {
    classifyEntitlementDiagnostic,
    revokeEntitlementForStudent,
    extendEntitlementForStudent,
} from '@/features/admin/financials/services/adminFinancialsService';
import { CourseCheckoutDialog } from '../components/CourseCheckoutDialog';
import { PurchasedCoursesPage } from '../pages/PurchasedCoursesPage';
import { PreparedMockExamPage } from '../pages/PreparedMockExamPage';
import { AdminFinancialsPage } from '@/features/admin/financials/pages/AdminFinancialsPage';

const {
    fromMock,
    rpcMock,
    syncMetadataMap,
    mockUser,
    mockProfile,
    showToastMock,
} = vi.hoisted(() => ({
    fromMock: vi.fn(),
    rpcMock: vi.fn(),
    syncMetadataMap: new Map<string, { key: string; data: any; updatedAt: number }>(),
    mockUser: {
        id: 'student-v387-1',
        email: 'student387@example.com',
        user_metadata: { full_name: 'Priya Singh' },
    },
    mockProfile: {
        id: 'student-v387-1',
        full_name: 'Priya Singh',
        email: 'student387@example.com',
        target_exam: 'BPSC CCE PRE',
        student_id: 'MIND-100387',
        avatar_url: null,
        role: 'student',
    },
    showToastMock: vi.fn(),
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
    },
}));

vi.mock('@/features/auth', () => ({
    useAuth: () => ({
        user: mockUser,
        profile: mockProfile,
        isAdmin: false,
    }),
}));

vi.mock('@/features/auth/context/AuthContext', () => ({
    useAuth: () => ({
        user: mockUser,
        profile: mockProfile,
        isAdmin: false,
    }),
}));

vi.mock('@/hooks/useNotification', () => ({
    useNotification: () => ({
        showToast: showToastMock,
    }),
}));

vi.mock('@/stores/useNotificationStore', () => ({
    useNotificationStore: () => ({
        showToast: showToastMock,
    }),
    useNotification: () => ({
        showToast: showToastMock,
    }),
}));

vi.mock('@/lib/haptics', () => ({
    triggerHaptic: vi.fn(),
}));

vi.mock('@/lib/telemetry', () => ({
    telemetry: { track: vi.fn() },
}));

vi.mock('@/lib/nativeScreenSecurity', () => ({
    usePaidScreenSecurity: vi.fn(),
}));

const makeQueryChain = (result: { data: any; error: any }) => {
    const chain: any = {
        select: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        in: vi.fn(() => chain),
        is: vi.fn(() => chain),
        order: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        maybeSingle: vi.fn(async () => result),
        single: vi.fn(async () => result),
        then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
    };
    return chain;
};

describe('MindFlow v1.0.387 — Admin Enrollment Audit, Payment Recovery & Hardened Lock Checks', () => {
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
        fromMock.mockReset();
        rpcMock.mockReset();
        showToastMock.mockReset();
        setOnlineState(true);
        if (!HTMLDialogElement.prototype.showModal) {
            HTMLDialogElement.prototype.showModal = function () {
                this.setAttribute('open', '');
            };
        }
        if (!HTMLDialogElement.prototype.close) {
            HTMLDialogElement.prototype.close = function () {
                this.removeAttribute('open');
            };
        }
    });

    afterEach(() => {
        cleanup();
        setOnlineState(true);
    });

    it('classifyEntitlementDiagnostic classifies active, expiring_soon, expired, revoked, and pending states accurately', () => {
        const now = Date.parse('2026-12-26T00:00:00.000Z');
        expect(
            classifyEntitlementDiagnostic(
                { status: 'active', valid_until: '2027-03-01T00:00:00.000Z' },
                now
            ).state
        ).toBe('active');
        expect(
            classifyEntitlementDiagnostic(
                { status: 'active', valid_until: '2027-01-05T00:00:00.000Z' },
                now
            )
        ).toMatchObject({ state: 'expiring_soon', daysRemaining: 10 });
        expect(
            classifyEntitlementDiagnostic(
                { status: 'active', valid_until: '2026-12-25T00:00:00.000Z' },
                now
            ).state
        ).toBe('expired');
        expect(
            classifyEntitlementDiagnostic(
                { status: 'revoked', valid_until: '2027-03-01T00:00:00.000Z' },
                now
            ).state
        ).toBe('revoked');
        expect(
            classifyEntitlementDiagnostic(
                { status: 'pending', valid_until: '2027-03-01T00:00:00.000Z' },
                now
            ).state
        ).toBe('pending');
    });

    it('revokeEntitlementForStudent and extendEntitlementForStudent validate inputs and call hardened RPCs', async () => {
        await expect(revokeEntitlementForStudent({ entitlementId: '' })).rejects.toThrow(
            'Entitlement ID is required.'
        );
        await expect(
            extendEntitlementForStudent({ entitlementId: 'ent-1', extendDays: 0 })
        ).rejects.toThrow('1 and 3650');

        rpcMock.mockResolvedValueOnce({ data: { ok: true, status: 'revoked' }, error: null });
        await revokeEntitlementForStudent({
            entitlementId: 'ent-1',
            adminNote: 'Chargeback dispute',
        });
        expect(rpcMock).toHaveBeenCalledWith(DB_RPCS.ADMIN_REVOKE_COURSE_ENTITLEMENT, {
            p_entitlement_id: 'ent-1',
            p_admin_note: 'Chargeback dispute',
        });

        rpcMock.mockResolvedValueOnce({ data: { ok: true, status: 'active' }, error: null });
        await extendEntitlementForStudent({
            entitlementId: 'ent-1',
            extendDays: 30,
            adminNote: 'Exam postponed',
        });
        expect(rpcMock).toHaveBeenCalledWith(DB_RPCS.ADMIN_EXTEND_COURSE_ENTITLEMENT, {
            p_entitlement_id: 'ent-1',
            p_extend_days: 30,
            p_admin_note: 'Exam postponed',
        });
    });

    it('isPurchaseRequiredError distinguishes lock errors from generic failures', () => {
        expect(isPurchaseRequiredError(new Error('Course purchase required to access this mock test'))).toBe(true);
        expect(isPurchaseRequiredError({ message: 'access revoked by admin' })).toBe(true);
        expect(isPurchaseRequiredError(new Error('Network request failed'))).toBe(false);
    });

    it('submitCoursePaymentRequest blocks cleanly offline and returns idempotent payloads online', async () => {
        setOnlineState(false);
        await expect(
            submitCoursePaymentRequest({
                seriesId: 'series-paid-1',
                upiReference: '432918273645',
                userId: mockUser.id,
            })
        ).rejects.toThrow(/offline/i);

        setOnlineState(true);
        rpcMock.mockResolvedValueOnce({
            data: {
                ok: true,
                idempotent: true,
                payment_id: 'pay-1',
                order_code: 'ORD-261226-ABC123',
                status: 'pending_verification',
                student_id: 'MIND-100387',
                amount_inr: 499,
                series_id: 'series-paid-1',
                series_name: 'BPSC TRE Pro Pack',
                target_route: '/mcqs/test-series/series/series-paid-1',
                validity_days: 365,
                upi_reference: '432918273645',
                created_at: '2026-12-26T04:00:00.000Z',
            },
            error: null,
        });

        const res = await submitCoursePaymentRequest({
            seriesId: 'series-paid-1',
            upiReference: ' 4329 1827 3645 ',
            userId: mockUser.id,
        });
        expect(res.idempotent).toBe(true);
        expect(res.order_code).toBe('ORD-261226-ABC123');
    });

    it('CourseCheckoutDialog reconciles existing pending receipt on flaky 23505 retry without duplicating errors', async () => {
        let paymentSelectCount = 0;
        fromMock.mockImplementation((table: string) => {
            if (table === 'app_ui_config') {
                return makeQueryChain({ data: { branding: { upi_id: 'mindflow@upi' } }, error: null });
            }
            if (table === DB_TABLES.BILLING.PAYMENTS) {
                paymentSelectCount += 1;
                if (paymentSelectCount === 1) {
                    return makeQueryChain({ data: [], error: null });
                }
                return makeQueryChain({
                    data: [
                        {
                            id: 'pay-reconciled-1',
                            user_id: mockUser.id,
                            order_code: 'ORD-261226-REC001',
                            amount: 499,
                            currency: 'INR',
                            status: 'pending_verification',
                            plan_purchased: 'BPSC TRE Pro',
                            series_id: 'series-paid-1',
                            course_type: 'mock_series',
                            target_route: '/mcqs/test-series/series/series-paid-1',
                            validity_days: 365,
                            payment_method: 'upi_manual',
                            upi_reference: '432918273645',
                            student_id_snapshot: 'MIND-100387',
                            created_at: '2026-12-26T04:00:00.000Z',
                        },
                    ],
                    error: null,
                });
            }
            return makeQueryChain({ data: [], error: null });
        });

        rpcMock.mockResolvedValueOnce({
            data: null,
            error: {
                code: '23505',
                message: 'A payment verification request is already pending for this course.',
            },
        });

        render(
            <MemoryRouter>
                <CourseCheckoutDialog
                    isOpen
                    onClose={vi.fn()}
                    series={{
                        id: 'series-paid-1',
                        name: 'BPSC TRE Pro',
                        price_inr: 499,
                        validity_days: 365,
                    }}
                    studentId="MIND-100387"
                    userId={mockUser.id}
                />
            </MemoryRouter>
        );

        const input = await screen.findByLabelText(/UPI Transaction Reference/i);
        fireEvent.change(input, { target: { value: '432918273645' } });
        fireEvent.click(screen.getByTestId('submit-upi-request-btn'));

        await waitFor(() => {
            expect(screen.getByTestId('checkout-pending-state')).toBeTruthy();
        });
        expect(screen.getByText(/ORD-261226-REC001/)).toBeTruthy();
    });

    it('PurchasedCoursesPage deduplicates duplicate order codes and displays Access Revoked note clearly', async () => {
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.BILLING.PAYMENTS) {
                return makeQueryChain({
                    data: [
                        {
                            id: 'pay-dup-1',
                            user_id: mockUser.id,
                            order_code: 'ORD-261226-DUP001',
                            amount: 499,
                            currency: 'INR',
                            status: 'paid',
                            plan_purchased: 'SSC CGL Pro',
                            series_id: 'series-ssc-1',
                            course_type: 'mock_series',
                            target_route: '/mcqs/test-series/series/series-ssc-1',
                            validity_days: 365,
                            payment_method: 'upi_manual',
                            upi_reference: 'UTR999888777',
                            admin_note: 'Revoked after refund',
                            created_at: '2026-12-20T04:00:00.000Z',
                        },
                        {
                            id: 'pay-dup-2',
                            user_id: mockUser.id,
                            order_code: 'ord-261226-dup001',
                            amount: 499,
                            currency: 'INR',
                            status: 'paid',
                            plan_purchased: 'SSC CGL Pro',
                            series_id: 'series-ssc-1',
                            course_type: 'mock_series',
                            target_route: '/mcqs/test-series/series/series-ssc-1',
                            validity_days: 365,
                            payment_method: 'upi_manual',
                            upi_reference: 'UTR999888777',
                            admin_note: 'Revoked after refund',
                            created_at: '2026-12-20T04:00:00.000Z',
                        },
                    ],
                    error: null,
                });
            }
            if (table === DB_TABLES.BILLING.ENTITLEMENTS) {
                return makeQueryChain({
                    data: [
                        {
                            id: 'ent-rev-1',
                            user_id: mockUser.id,
                            student_id_snapshot: 'MIND-100387',
                            series_id: 'series-ssc-1',
                            course_type: 'mock_series',
                            target_route: '/mcqs/test-series/series/series-ssc-1',
                            payment_id: 'pay-dup-1',
                            status: 'revoked',
                            starts_at: '2026-12-20T04:00:00.000Z',
                            valid_until: '2027-12-20T04:00:00.000Z',
                            created_at: '2026-12-20T04:00:00.000Z',
                            updated_at: '2026-12-25T04:00:00.000Z',
                        },
                    ],
                    error: null,
                });
            }
            return makeQueryChain({ data: [], error: null });
        });

        render(
            <MemoryRouter initialEntries={[ROUTES.PURCHASED]}>
                <PurchasedCoursesPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getAllByTestId('purchase-receipt-card')).toHaveLength(1);
        });
        expect(screen.getByText('Access Revoked')).toBeTruthy();
        expect(screen.getByText('Note: Revoked after refund')).toBeTruthy();
    });

    it('PreparedMockExamPage purges cached question payload and renders lock screen when RPC rejects with Course purchase required', async () => {
        const testId = 'test-locked-v387';
        const paidSeries = {
            id: 'series-paid-387',
            name: 'BPSC Premium Paid Series',
            is_premium: true,
            is_published: true,
            price_inr: 699,
            mrp_inr: 999,
            validity_days: 365,
            free_demo_count: 1,
            [DB_TABLES.MOCK.CATEGORIES]: { id: 'cat-1', name: 'BPSC', is_active: true },
        };
        const paidTest = {
            id: testId,
            series_id: paidSeries.id,
            name: 'Paid Full Mock #2',
            attempt_mode: 'mock_only',
            duration_minutes: 120,
            total_marks: 150,
            passing_marks: 60,
            negative_marks: 0.33,
            question_ids: ['11111111-1111-4111-8111-111111111111'],
            is_published: true,
            is_free_demo: false,
            [DB_TABLES.MOCK.SERIES]: paidSeries,
        };

        // Seed stale question cache in IndexedDB + localStorage
        localStorage.setItem(
            `${MOCK_TEST_DETAIL_STORAGE_PREFIX}${testId}`,
            JSON.stringify({ test: paidTest, fetchedAt: Date.now() })
        );
        localStorage.setItem(
            `${MOCK_TEST_QUESTIONS_STORAGE_PREFIX}${testId}`,
            JSON.stringify([{ id: '11111111-1111-4111-8111-111111111111', question: 'SECRET' }])
        );
        syncMetadataMap.set(`${MOCK_TEST_QUESTIONS_IDB_PREFIX}${testId}`, {
            key: `${MOCK_TEST_QUESTIONS_IDB_PREFIX}${testId}`,
            data: {
                questions: [{ id: '11111111-1111-4111-8111-111111111111', question: 'SECRET' }],
                questionIdsKey: '11111111-1111-4111-8111-111111111111',
                fetchedAt: Date.now(),
                hasSolutions: true,
            },
            updatedAt: Date.now(),
        });

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.TESTS) {
                return makeQueryChain({ data: paidTest, error: null });
            }
            if (table === DB_TABLES.BILLING.ENTITLEMENTS) {
                return makeQueryChain({
                    data: [
                        {
                            id: 'ent-active-stale',
                            user_id: mockUser.id,
                            student_id_snapshot: 'MIND-100387',
                            series_id: paidSeries.id,
                            course_type: 'mock_series',
                            status: 'active',
                            starts_at: '2026-01-01T00:00:00.000Z',
                            valid_until: '2027-12-31T00:00:00.000Z',
                        },
                    ],
                    error: null,
                });
            }
            return makeQueryChain({ data: [], error: null });
        });

        rpcMock.mockImplementation(async (name: string) => {
            if (name === DB_RPCS.GET_EXAM_QUESTIONS_FOR_ATTEMPT) {
                return {
                    data: null,
                    error: { message: 'Course purchase required to access this mock test' },
                };
            }
            return { data: [], error: null };
        });

        render(
            <MemoryRouter initialEntries={[`/exam/${testId}`]}>
                <Routes>
                    <Route path="/exam/:testId" element={<PreparedMockExamPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByTestId('cbt-paid-lock-screen')).toBeTruthy();
        });
        expect(await readPreparedTestQuestionsIndexedDBCache(testId)).toBeNull();
    });

    it('AdminFinancialsPage renders MIND-* entitlement diagnostics and runs Revoke via ConfirmDialog', async () => {
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.BILLING.PAYMENTS) {
                return makeQueryChain({ data: [], error: null });
            }
            if (table === DB_TABLES.MOCK.SERIES) {
                return makeQueryChain({
                    data: [
                        {
                            id: 'series-1',
                            name: 'BPSC TRE Pro',
                            price_inr: 499,
                            validity_days: 365,
                            is_premium: true,
                            is_published: true,
                            course_type: 'mock_series',
                        },
                    ],
                    error: null,
                });
            }
            return makeQueryChain({ data: [], error: null });
        });

        rpcMock.mockImplementation(async (name: string) => {
            if (name === DB_RPCS.LOOKUP_STUDENT_FOR_ENROLLMENT) {
                return {
                    data: {
                        found: true,
                        profile: {
                            id: 'stu-1',
                            student_id: 'MIND-100042',
                            full_name: 'Aarav Kumar',
                            email: 'aarav@example.com',
                            target_exam: 'BPSC',
                            created_at: '2026-10-01T00:00:00.000Z',
                        },
                        entitlements: [
                            {
                                id: 'ent-diag-1',
                                series_id: 'series-1',
                                series_name: 'BPSC TRE Pro',
                                course_type: 'mock_series',
                                status: 'active',
                                starts_at: '2026-12-01T00:00:00.000Z',
                                valid_until: '2027-06-01T00:00:00.000Z',
                                order_code: 'ORD-261201-AAA111',
                                payment_method: 'upi_manual',
                                is_currently_active: true,
                            },
                        ],
                        recent_payments: [
                            {
                                id: 'rp-1',
                                order_code: 'ORD-261201-AAA111',
                                series_id: 'series-1',
                                plan_purchased: 'BPSC TRE Pro',
                                amount: 499,
                                status: 'paid',
                                payment_method: 'upi_manual',
                                upi_reference: '432900001111',
                                created_at: '2026-12-01T00:00:00.000Z',
                            },
                        ],
                    },
                    error: null,
                };
            }
            if (name === DB_RPCS.ADMIN_REVOKE_COURSE_ENTITLEMENT) {
                return { data: { ok: true, status: 'revoked' }, error: null };
            }
            return { data: { ok: true }, error: null };
        });

        render(
            <MemoryRouter>
                <AdminFinancialsPage />
            </MemoryRouter>
        );

        const lookupInput = await screen.findByPlaceholderText(/MIND-100001/i);
        fireEvent.change(lookupInput, { target: { value: 'mind-100042' } });
        fireEvent.click(screen.getByRole('button', { name: /Lookup Student/i }));

        await waitFor(() => {
            expect(screen.getByTestId('student-entitlement-diagnostics')).toBeTruthy();
        });
        expect(screen.getAllByText(/ORD-261201-AAA111/).length).toBeGreaterThanOrEqual(1);

        fireEvent.click(screen.getByTestId('revoke-entitlement-btn-ent-diag-1'));
        const confirmBtn = await screen.findByRole('button', { name: /Revoke Access/i });
        fireEvent.click(confirmBtn);

        await waitFor(() => {
            expect(rpcMock).toHaveBeenCalledWith(DB_RPCS.ADMIN_REVOKE_COURSE_ENTITLEMENT, {
                p_entitlement_id: 'ent-diag-1',
                p_admin_note: 'Revoked by Admin from Enrollment Diagnostic',
            });
        });
    });
});
