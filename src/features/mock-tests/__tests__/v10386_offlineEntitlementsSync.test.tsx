/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, cleanup, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import { ROUTES } from '@/config/routes';
import { queryClient } from '@/lib/queryClient';
import { useSyncStore } from '@/features/quiz/stores/useSyncStore';
import { syncService } from '@/lib/syncService';
import { useAppVisibilityReawakening } from '@/hooks/useAppVisibilityReawakening';
import {
    MOCK_ENTITLEMENTS_IDB_PREFIX,
    MOCK_ENTITLEMENTS_STORAGE_PREFIX,
    MOCK_RECEIPTS_IDB_PREFIX,
    MOCK_RECEIPTS_STORAGE_PREFIX,
    MOCK_TEST_DETAIL_STORAGE_PREFIX,
    MOCK_TEST_QUESTIONS_IDB_PREFIX,
    MOCK_TEST_QUESTIONS_STORAGE_PREFIX,
} from '../api/mockCacheAndSync';
import {
    MOCK_CACHE_INVALIDATED_EVENT,
    clearPreparedMockTestsCache,
    fetchUserCourseEntitlements,
    fetchUserPurchaseReceipts,
    getCachedActivePreparedMockAttempt,
    getCachedPreparedTestQuestionsSnapshot,
    purgeLockedTestQuestionPayload,
    readPreparedTestQuestionsIndexedDBCache,
    reconcileCourseEntitlementsOnReconnect,
    savePreparedMockAttemptProgress,
    type PreparedMockActiveAttemptState,
    type UserCourseEntitlementItem,
} from '../api/mockTestsApi';
import { PreparedMockExamPage } from '../pages/PreparedMockExamPage';
import { PurchasedCoursesPage } from '../pages/PurchasedCoursesPage';

const {
    fromMock,
    rpcMock,
    getSessionMock,
    syncMetadataMap,
    activeSessionMap,
    getCacheEntryMock,
    setCacheEntryMock,
    deleteCacheEntriesByPrefixMock,
    getActiveSessionMock,
    saveActiveSessionMock,
    clearActiveSessionMock,
    mockUser,
    mockProfile,
} = vi.hoisted(() => ({
    fromMock: vi.fn(),
    rpcMock: vi.fn(),
    getSessionMock: vi.fn(),
    syncMetadataMap: new Map<string, { key: string; data: any; updatedAt: number }>(),
    activeSessionMap: new Map<string, any>(),
    getCacheEntryMock: vi.fn(),
    setCacheEntryMock: vi.fn(),
    deleteCacheEntriesByPrefixMock: vi.fn(),
    getActiveSessionMock: vi.fn(),
    saveActiveSessionMock: vi.fn(),
    clearActiveSessionMock: vi.fn(),
    mockUser: {
        id: 'student-v386-1',
        email: 'student386@example.com',
        user_metadata: { full_name: 'Kiran Verma' },
    },
    mockProfile: {
        id: 'student-v386-1',
        full_name: 'Kiran Verma',
        email: 'student386@example.com',
        target_exam: 'SSC CGL',
        student_id: 'MIND-100386',
        avatar_url: null,
    },
}));

vi.mock('@/lib/supabase', () => ({
    supabase: {
        from: fromMock,
        rpc: rpcMock,
        auth: {
            getSession: getSessionMock,
            getUser: vi.fn(async () => ({ data: { user: mockUser }, error: null })),
        },
    },
}));

vi.mock('@/lib/db', () => ({
    db: {
        getCacheEntry: getCacheEntryMock,
        setCacheEntry: setCacheEntryMock,
        deleteCacheEntriesByPrefix: deleteCacheEntriesByPrefixMock,
        getActiveSession: getActiveSessionMock,
        saveActiveSession: saveActiveSessionMock,
        clearActiveSession: clearActiveSessionMock,
        saveBookmark: vi.fn().mockResolvedValue(undefined),
        removeBookmark: vi.fn().mockResolvedValue(undefined),
    },
    getChatConversations: vi.fn().mockResolvedValue([]),
    getChatMessages: vi.fn().mockResolvedValue([]),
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

vi.mock('@/lib/haptics', () => ({
    triggerHaptic: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
    Capacitor: {
        isNativePlatform: () => false,
    },
}));

vi.mock('@capacitor/app', () => ({
    App: {
        addListener: vi.fn().mockResolvedValue({ remove: vi.fn() }),
    },
}));

const makeUuid = (n: number): string =>
    `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const getByPath = (row: any, col: string): any => {
    if (!row || typeof row !== 'object') return undefined;
    if (!col.includes('.')) return row[col];
    return col
        .split('.')
        .reduce<any>((acc, key) => (acc && typeof acc === 'object' ? acc[key] : undefined), row);
};

interface MockBackend {
    entitlements: any[];
    payments: any[];
    bundleItems: any[];
    series: any[];
    tests: any[];
    questions: any[];
    attempts: any[];
    entitlementsError?: any;
    paymentsError?: any;
    bundleItemsError?: any;
    callCounts: Record<string, number>;
    attemptUpserts: Array<{ payload: any; options: any }>;
    bookmarkUpserts: any[];
    bookmarkDeletes: number;
    upsertDeferred?: {
        promise: Promise<{ error: any }>;
        resolve: (val: { error: any }) => void;
    };
}

const createQueryChain = (rows: any[], err: any = null) => {
    const filters: Array<(row: any) => boolean> = [];
    let isSingle = false;

    const execute = () => {
        if (err) {
            return Promise.resolve({ data: null, error: err });
        }
        const filtered = rows.filter((r) => filters.every((fn) => fn(r)));
        if (isSingle) {
            return Promise.resolve({ data: filtered[0] ?? null, error: null });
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
        is: vi.fn((col: string, val: any) => {
            if (val === null) {
                filters.push((row) => getByPath(row, col) == null);
            }
            return chain;
        }),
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

const setupBackend = (backend: MockBackend) => {
    const bump = (key: string) => {
        backend.callCounts[key] = (backend.callCounts[key] || 0) + 1;
    };

    rpcMock.mockImplementation(async (fnName: string, args?: any) => {
        if (fnName === DB_RPCS.SUBMIT_MOCK_TEST_ATTEMPT) {
            bump(`rpc:${fnName}`);
            backend.attemptUpserts.push({
                payload: {
                    id: args?.p_attempt_id,
                    test_id: args?.p_test_id,
                    answers: args?.p_answers ?? {},
                    question_times: args?.p_question_times ?? {},
                },
                options: { rpc: fnName },
            });
            if (backend.upsertDeferred) {
                const res = await backend.upsertDeferred.promise;
                return {
                    data: res?.error
                        ? null
                        : {
                              id: args?.p_attempt_id,
                              test_id: args?.p_test_id,
                              status: 'completed',
                              score: 42,
                              accuracy: 100,
                              is_qualified: true,
                          },
                    error: res?.error ?? null,
                };
            }
            return {
                data: {
                    id: args?.p_attempt_id,
                    test_id: args?.p_test_id,
                    status: 'completed',
                    score: 42,
                    accuracy: 100,
                    is_qualified: true,
                },
                error: null,
            };
        }
        return { data: [], error: null };
    });

    fromMock.mockImplementation((table: string) => {
        if (table === DB_TABLES.BILLING.ENTITLEMENTS) {
            return {
                select: vi.fn(() => {
                    bump(`select:${table}`);
                    return createQueryChain(backend.entitlements, backend.entitlementsError ?? null);
                }),
            };
        }
        if (table === DB_TABLES.BILLING.PAYMENTS) {
            return {
                select: vi.fn(() => {
                    bump(`select:${table}`);
                    return createQueryChain(backend.payments, backend.paymentsError ?? null);
                }),
            };
        }
        if (table === DB_TABLES.MOCK.BUNDLE_ITEMS) {
            return {
                select: vi.fn(() => {
                    bump(`select:${table}`);
                    return createQueryChain(backend.bundleItems, backend.bundleItemsError ?? null);
                }),
            };
        }
        if (table === DB_TABLES.MOCK.SERIES) {
            return {
                select: vi.fn(() => {
                    bump(`select:${table}`);
                    return createQueryChain(backend.series);
                }),
            };
        }
        if (table === DB_TABLES.MOCK.TESTS) {
            return {
                select: vi.fn(() => {
                    bump(`select:${table}`);
                    return createQueryChain(backend.tests);
                }),
            };
        }
        if (table === DB_TABLES.BANK.QUESTIONS) {
            return {
                select: vi.fn(() => {
                    bump(`select:${table}`);
                    return createQueryChain(backend.questions);
                }),
            };
        }
        if (table === DB_TABLES.MOCK.ATTEMPTS) {
            return {
                select: vi.fn(() => {
                    bump(`select:${table}`);
                    return createQueryChain(backend.attempts);
                }),
                insert: vi.fn((payload: any) => ({
                    select: vi.fn(() => ({
                        maybeSingle: vi.fn(async () => ({
                            data: { id: payload.id, start_time: payload.start_time },
                            error: null,
                        })),
                    })),
                })),
                upsert: vi.fn(async (payload: any, options?: any) => {
                    bump(`upsert:${table}`);
                    backend.attemptUpserts.push({ payload, options });
                    if (backend.upsertDeferred) {
                        return backend.upsertDeferred.promise;
                    }
                    return { error: null };
                }),
            };
        }
        if (table === 'user_bookmarks') {
            return {
                upsert: vi.fn(async (payload: any) => {
                    bump(`upsert:${table}`);
                    backend.bookmarkUpserts.push(payload);
                    return { error: null };
                }),
                delete: vi.fn(() => {
                    bump(`delete:${table}`);
                    backend.bookmarkDeletes += 1;
                    const delChain: any = {
                        eq: vi.fn(() => delChain),
                        in: vi.fn(() => delChain),
                        then: (resolve: any, reject: any) =>
                            Promise.resolve({ error: null }).then(resolve, reject),
                    };
                    return delChain;
                }),
            };
        }
        return {
            select: vi.fn(() => createQueryChain([])),
        };
    });
};

const resetDbMocks = () => {
    syncMetadataMap.clear();
    activeSessionMap.clear();
    getCacheEntryMock.mockImplementation(async (key: string) => syncMetadataMap.get(key) ?? null);
    setCacheEntryMock.mockImplementation(async (key: string, data: any) => {
        if (data === null) {
            syncMetadataMap.delete(key);
            return;
        }
        syncMetadataMap.set(key, { key, data, updatedAt: Date.now() });
    });
    deleteCacheEntriesByPrefixMock.mockImplementation(async (prefixes: string[]) => {
        const clean = prefixes.map((p) => String(p ?? '').trim()).filter(Boolean);
        for (const key of Array.from(syncMetadataMap.keys())) {
            if (clean.some((prefix) => key.startsWith(prefix))) {
                syncMetadataMap.delete(key);
            }
        }
    });
    getActiveSessionMock.mockImplementation(async (id: string) => activeSessionMap.get(id) ?? null);
    saveActiveSessionMock.mockImplementation(async (id: string, data: any) => {
        activeSessionMap.set(id, { id, ...data });
    });
    clearActiveSessionMock.mockImplementation(async (id: string) => {
        activeSessionMap.delete(id);
    });
};

const ReawakeningHarness: React.FC = () => {
    useAppVisibilityReawakening();
    return null;
};

describe('v1.0.386 Step 6 — Offline Mock Caching, 3-Tier Entitlement SWR, Locked-Payload Isolation & Reconnect Sync', () => {
    beforeEach(() => {
        cleanup();
        vi.clearAllMocks();
        resetDbMocks();
        localStorage.clear();
        queryClient.clear();
        useSyncStore.getState().clearQueue();
        clearPreparedMockTestsCache();
        getSessionMock.mockResolvedValue({
            data: { session: { user: mockUser } },
            error: null,
        });
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
        onlineManager.setOnline(true);
    });

    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
        localStorage.clear();
        queryClient.clear();
        useSyncStore.getState().clearQueue();
        clearPreparedMockTestsCache();
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
        onlineManager.setOnline(true);
    });

    it('1. hydrates entitlements & receipts across 3-tier MindFlowDB SWR, coalesces concurrent fetches, preserves bundle children on error, and sanitizes target_route', async () => {
        const futureIso = new Date(Date.now() + 60 * 86_400_000).toISOString();
        const backend: MockBackend = {
            entitlements: [
                {
                    id: 'ent-bundle-386',
                    user_id: mockUser.id,
                    student_id_snapshot: 'MIND-100386',
                    series_id: 'ser-bundle-1',
                    course_type: 'bundle',
                    target_route: '/mcqs/test-series/series/ser-bundle-1',
                    payment_id: 'pay-bundle-1',
                    status: 'active',
                    starts_at: '2026-11-01T00:00:00Z',
                    valid_until: futureIso,
                    created_at: '2026-11-01T00:00:00Z',
                    updated_at: '2026-11-01T00:00:00Z',
                    mock_series: {
                        id: 'ser-bundle-1',
                        name: 'SSC + BPSC Combo Bundle',
                        course_type: 'bundle',
                        target_route: '/mcqs/test-series/series/ser-bundle-1',
                    },
                },
            ],
            payments: [
                {
                    id: 'pay-bundle-1',
                    user_id: mockUser.id,
                    order_code: 'ORD-261206-BND1',
                    amount: 599,
                    currency: 'INR',
                    status: 'paid',
                    plan_purchased: 'SSC + BPSC Combo Bundle',
                    series_id: 'ser-bundle-1',
                    course_type: 'bundle',
                    target_route: '//evil.attacker.example/steal',
                    validity_days: 365,
                    valid_until: futureIso,
                    payment_method: 'upi_manual',
                    upi_reference: 'UTR386BUNDLE',
                    student_id_snapshot: 'MIND-100386',
                    created_at: '2026-12-01T10:00:00Z',
                },
            ],
            bundleItems: [
                { bundle_series_id: 'ser-bundle-1', child_series_id: 'ser-ssc-paid', display_order: 1 },
                { bundle_series_id: 'ser-bundle-1', child_series_id: 'ser-bpsc-paid', display_order: 2 },
            ],
            series: [],
            tests: [],
            questions: [],
            attempts: [],
            callCounts: {},
            attemptUpserts: [],
            bookmarkUpserts: [],
            bookmarkDeletes: 0,
        };
        setupBackend(backend);

        // Concurrent forceRefresh calls coalesce into a single Supabase query per resource
        const [entA, entB] = await Promise.all([
            fetchUserCourseEntitlements(mockUser.id, { forceRefresh: true }),
            fetchUserCourseEntitlements(mockUser.id, { forceRefresh: true }),
        ]);
        const [recA, recB] = await Promise.all([
            fetchUserPurchaseReceipts(mockUser.id, { forceRefresh: true }),
            fetchUserPurchaseReceipts(mockUser.id, { forceRefresh: true }),
        ]);

        expect(backend.callCounts[`select:${DB_TABLES.BILLING.ENTITLEMENTS}`]).toBe(1);
        expect(backend.callCounts[`select:${DB_TABLES.BILLING.PAYMENTS}`]).toBe(1);
        expect(entA).toEqual(entB);
        expect(entA[0].included_series_ids).toEqual(['ser-ssc-paid', 'ser-bpsc-paid']);
        expect(recA).toEqual(recB);
        expect(recA[0].target_route).toBe('/mcqs/test-series/series/ser-bundle-1');

        // Cold Memory + LS -> hydrates directly from MindFlowDB.sync_metadata when fresh with 0 network reads
        const savedEntIdb = syncMetadataMap.get(`${MOCK_ENTITLEMENTS_IDB_PREFIX}${mockUser.id}`);
        const savedRecIdb = syncMetadataMap.get(`${MOCK_RECEIPTS_IDB_PREFIX}${mockUser.id}`);
        expect(savedEntIdb).toBeDefined();
        expect(savedRecIdb).toBeDefined();

        clearPreparedMockTestsCache();
        localStorage.clear();
        syncMetadataMap.set(`${MOCK_ENTITLEMENTS_IDB_PREFIX}${mockUser.id}`, savedEntIdb!);
        syncMetadataMap.set(`${MOCK_RECEIPTS_IDB_PREFIX}${mockUser.id}`, savedRecIdb!);

        const idbEnt = await fetchUserCourseEntitlements(mockUser.id);
        const idbRec = await fetchUserPurchaseReceipts(mockUser.id);

        expect(idbEnt).toHaveLength(1);
        expect(idbEnt[0].included_series_ids).toEqual(['ser-ssc-paid', 'ser-bpsc-paid']);
        expect(idbRec).toHaveLength(1);
        expect(backend.callCounts[`select:${DB_TABLES.BILLING.ENTITLEMENTS}`]).toBe(1);
        expect(backend.callCounts[`select:${DB_TABLES.BILLING.PAYMENTS}`]).toBe(1);
        expect(localStorage.getItem(`${MOCK_ENTITLEMENTS_STORAGE_PREFIX}${mockUser.id}`)).not.toBeNull();
        expect(localStorage.getItem(`${MOCK_RECEIPTS_STORAGE_PREFIX}${mockUser.id}`)).not.toBeNull();

        // Degraded bundle-items query preserves previously cached included_series_ids
        backend.bundleItemsError = { message: 'Temporary bundle table timeout' };
        const refreshedWithDegradedBundle = await fetchUserCourseEntitlements(mockUser.id, {
            forceRefresh: true,
        });
        expect(refreshedWithDegradedBundle[0].included_series_ids).toEqual([
            'ser-ssc-paid',
            'ser-bpsc-paid',
        ]);

        // Network failure with cold Memory/LS falls back cleanly to IDB without throwing
        const entBeforeFailure = syncMetadataMap.get(`${MOCK_ENTITLEMENTS_IDB_PREFIX}${mockUser.id}`);
        const recBeforeFailure = syncMetadataMap.get(`${MOCK_RECEIPTS_IDB_PREFIX}${mockUser.id}`);
        clearPreparedMockTestsCache();
        localStorage.clear();
        syncMetadataMap.set(`${MOCK_ENTITLEMENTS_IDB_PREFIX}${mockUser.id}`, entBeforeFailure!);
        syncMetadataMap.set(`${MOCK_RECEIPTS_IDB_PREFIX}${mockUser.id}`, recBeforeFailure!);
        backend.entitlementsError = { message: 'Network unreachable' };
        backend.paymentsError = { message: 'Network unreachable' };

        const offlineFallbackEnt = await fetchUserCourseEntitlements(mockUser.id, {
            forceRefresh: true,
        });
        const offlineFallbackRec = await fetchUserPurchaseReceipts(mockUser.id, {
            forceRefresh: true,
        });
        expect(offlineFallbackEnt).toHaveLength(1);
        expect(offlineFallbackRec).toHaveLength(1);
    });

    it('2. enforces strict locked-payload isolation when entitlement expires offline or is revoked online, while preserving active attempts and allowing valid offline bundle access', async () => {
        const q1Id = makeUuid(101);
        const q2Id = makeUuid(102);
        const paidSeries = {
            id: 'ser-ssc-paid',
            name: 'SSC CGL Rankers Paid Pack',
            is_premium: true,
            price_inr: 499,
            validity_days: 365,
            free_demo_count: 0,
            is_published: true,
            mock_categories: { id: 'cat-ssc', name: 'SSC CGL', is_active: true },
        };
        const paidTest = {
            id: 'test-paid-locked',
            series_id: 'ser-ssc-paid',
            name: 'SSC CGL Paid Mock #4',
            test_type: 'MOCK',
            display_order: 4,
            duration_minutes: 60,
            total_marks: 200,
            passing_marks: 120,
            negative_marks: 0.5,
            question_ids: [q1Id, q2Id],
            is_published: true,
            is_free_demo: false,
            mock_series: paidSeries,
        };
        const questions = [
            {
                id: q1Id,
                subject: 'Quantitative Aptitude',
                topic: 'Algebra',
                question: 'Paid secret question 1?',
                options: ['10', '20', '30', '40'],
                correct: '20',
                explanation: { summary: 'Answer 20' },
                deleted_at: null,
            },
            {
                id: q2Id,
                subject: 'General Awareness',
                topic: 'Polity',
                question: 'Paid secret question 2?',
                options: ['A', 'B', 'C', 'D'],
                correct: 'A',
                explanation: { summary: 'Answer A' },
                deleted_at: null,
            },
        ];

        const backend: MockBackend = {
            entitlements: [],
            payments: [],
            bundleItems: [],
            series: [paidSeries],
            tests: [paidTest],
            questions,
            attempts: [],
            callCounts: {},
            attemptUpserts: [],
            bookmarkUpserts: [],
            bookmarkDeletes: 0,
        };
        setupBackend(backend);

        // Preserve an unrelated in-flight CBT attempt across all 3 tiers
        const otherActiveAttempt: PreparedMockActiveAttemptState = {
            attemptId: 'att-active-preserved',
            testId: 'test-free-other',
            userId: mockUser.id,
            status: 'in_progress',
            attemptMode: 'mock',
            startedAt: '2026-12-06T08:00:00Z',
            updatedAt: '2026-12-06T08:05:00Z',
            totalDurationSeconds: 3600,
            remainingSeconds: 3300,
            elapsedSeconds: 300,
            currentIndex: 0,
            answers: { [q1Id]: '20' },
            markedForReview: [],
            visitedQuestionIds: [q1Id],
            timeSpentByQuestion: { [q1Id]: 15 },
            remotePersisted: false,
        };
        await savePreparedMockAttemptProgress(otherActiveAttempt, { syncRemote: false });

        // Part A: Expired entitlement while offline -> lock screen, 0 question fetches, cached question payload purged
        const expiredEnt: UserCourseEntitlementItem = {
            id: 'ent-expired-1',
            user_id: mockUser.id,
            student_id_snapshot: 'MIND-100386',
            series_id: 'ser-ssc-paid',
            course_type: 'mock_series',
            target_route: '/mcqs/test-series/series/ser-ssc-paid',
            payment_id: 'pay-expired',
            status: 'active',
            starts_at: '2025-11-01T00:00:00Z',
            valid_until: '2026-11-01T00:00:00Z',
            created_at: '2025-11-01T00:00:00Z',
            updated_at: '2025-11-01T00:00:00Z',
        };
        const staleQuestionCache = {
            questions,
            questionIdsKey: `${q1Id},${q2Id}`,
            fetchedAt: Date.now(),
        };
        localStorage.setItem(
            `${MOCK_TEST_DETAIL_STORAGE_PREFIX}${paidTest.id}`,
            JSON.stringify({ test: paidTest, fetchedAt: Date.now() })
        );
        localStorage.setItem(
            `${MOCK_TEST_QUESTIONS_STORAGE_PREFIX}${paidTest.id}`,
            JSON.stringify(staleQuestionCache)
        );
        syncMetadataMap.set(`${MOCK_TEST_QUESTIONS_IDB_PREFIX}${paidTest.id}`, {
            key: `${MOCK_TEST_QUESTIONS_IDB_PREFIX}${paidTest.id}`,
            data: staleQuestionCache,
            updatedAt: Date.now(),
        });
        syncMetadataMap.set(`${MOCK_ENTITLEMENTS_IDB_PREFIX}${mockUser.id}`, {
            key: `${MOCK_ENTITLEMENTS_IDB_PREFIX}${mockUser.id}`,
            data: { entitlements: [expiredEnt], fetchedAt: Date.now() },
            updatedAt: Date.now(),
        });

        Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });

        const { unmount: unmountExpired } = render(
            <MemoryRouter initialEntries={[`/exam/${paidTest.id}`]}>
                <Routes>
                    <Route path="/exam/:testId" element={<PreparedMockExamPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByTestId('cbt-paid-lock-screen')).toBeTruthy();
        });
        expect(backend.callCounts[`select:${DB_TABLES.BANK.QUESTIONS}`] ?? 0).toBe(0);
        expect(getCachedPreparedTestQuestionsSnapshot(paidTest.id)).toBeNull();
        expect(localStorage.getItem(`${MOCK_TEST_QUESTIONS_STORAGE_PREFIX}${paidTest.id}`)).toBeNull();
        expect(syncMetadataMap.has(`${MOCK_TEST_QUESTIONS_IDB_PREFIX}${paidTest.id}`)).toBe(false);
        expect(getCachedActivePreparedMockAttempt('test-free-other', mockUser.id)?.attemptId).toBe(
            'att-active-preserved'
        );
        unmountExpired();

        // Part B: Online entitlement revoked remotely while local cache still looked active
        const futureIso = new Date(Date.now() + 90 * 86_400_000).toISOString();
        const activeCachedEnt: UserCourseEntitlementItem = {
            ...expiredEnt,
            id: 'ent-revoked-later',
            valid_until: futureIso,
        };
        const revokedRemoteEnt = { ...activeCachedEnt, status: 'revoked' };
        backend.entitlements = [revokedRemoteEnt];
        localStorage.setItem(
            `${MOCK_ENTITLEMENTS_STORAGE_PREFIX}${mockUser.id}`,
            JSON.stringify({ entitlements: [activeCachedEnt], fetchedAt: Date.now() })
        );
        localStorage.setItem(
            `${MOCK_TEST_QUESTIONS_STORAGE_PREFIX}${paidTest.id}`,
            JSON.stringify(staleQuestionCache)
        );
        syncMetadataMap.set(`${MOCK_TEST_QUESTIONS_IDB_PREFIX}${paidTest.id}`, {
            key: `${MOCK_TEST_QUESTIONS_IDB_PREFIX}${paidTest.id}`,
            data: staleQuestionCache,
            updatedAt: Date.now(),
        });

        Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });

        const { unmount: unmountRevoked } = render(
            <MemoryRouter initialEntries={[`/exam/${paidTest.id}`]}>
                <Routes>
                    <Route path="/exam/:testId" element={<PreparedMockExamPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByTestId('cbt-paid-lock-screen')).toBeTruthy();
        });
        expect(backend.callCounts[`select:${DB_TABLES.BANK.QUESTIONS}`] ?? 0).toBe(0);
        expect(localStorage.getItem(`${MOCK_TEST_QUESTIONS_STORAGE_PREFIX}${paidTest.id}`)).toBeNull();
        expect(syncMetadataMap.has(`${MOCK_TEST_QUESTIONS_IDB_PREFIX}${paidTest.id}`)).toBe(false);
        expect(getCachedActivePreparedMockAttempt('test-free-other', mockUser.id)?.attemptId).toBe(
            'att-active-preserved'
        );
        unmountRevoked();

        // Part C: Cold offline reload with valid unexpired bundle entitlement + IDB cached questions launches in 0ms
        clearPreparedMockTestsCache();
        localStorage.clear();
        const validBundleEnt: UserCourseEntitlementItem = {
            id: 'ent-bundle-valid',
            user_id: mockUser.id,
            student_id_snapshot: 'MIND-100386',
            series_id: 'ser-master-bundle',
            course_type: 'bundle',
            included_series_ids: ['ser-ssc-paid'],
            target_route: '/mcqs/test-series/series/ser-master-bundle',
            payment_id: 'pay-bundle-valid',
            status: 'active',
            starts_at: '2026-11-01T00:00:00Z',
            valid_until: futureIso,
            created_at: '2026-11-01T00:00:00Z',
            updated_at: '2026-11-01T00:00:00Z',
        };
        syncMetadataMap.set(`mock_test_detail_v1_${paidTest.id}`, {
            key: `mock_test_detail_v1_${paidTest.id}`,
            data: { test: paidTest, fetchedAt: Date.now() },
            updatedAt: Date.now(),
        });
        syncMetadataMap.set(`${MOCK_ENTITLEMENTS_IDB_PREFIX}${mockUser.id}`, {
            key: `${MOCK_ENTITLEMENTS_IDB_PREFIX}${mockUser.id}`,
            data: { entitlements: [validBundleEnt], fetchedAt: Date.now() },
            updatedAt: Date.now(),
        });
        syncMetadataMap.set(`${MOCK_TEST_QUESTIONS_IDB_PREFIX}${paidTest.id}`, {
            key: `${MOCK_TEST_QUESTIONS_IDB_PREFIX}${paidTest.id}`,
            data: staleQuestionCache,
            updatedAt: Date.now(),
        });
        Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });

        render(
            <MemoryRouter
                initialEntries={[
                    { pathname: `/exam/${paidTest.id}`, state: { skipOnboarding: true } },
                ]}
            >
                <Routes>
                    <Route path="/exam/:testId" element={<PreparedMockExamPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText(/Paid secret question 1\?/i)).toBeTruthy();
        });
        expect(backend.callCounts[`select:${DB_TABLES.BANK.QUESTIONS}`] ?? 0).toBe(0);

        // Verify purge helper leaves active attempts untouched
        purgeLockedTestQuestionPayload(paidTest.id);
        expect(await readPreparedTestQuestionsIndexedDBCache(paidTest.id)).toBeNull();
        expect(activeSessionMap.size).toBeGreaterThanOrEqual(1);
    });

    it('3. coalesces duplicate attempt & bookmark events, drains mid-flight arrivals, and reconciles pending receipts on reconnect/visibility', async () => {
        const q1Id = makeUuid(201);
        const attemptId = '33333333-3333-4333-8333-333333333333';
        const attempt2Id = '44444444-4444-4444-8444-444444444444';
        const futureIso = new Date(Date.now() + 30 * 86_400_000).toISOString();

        const backend: MockBackend = {
            entitlements: [],
            payments: [
                {
                    id: 'pay-pending-386',
                    user_id: mockUser.id,
                    order_code: 'ORD-261206-PEN1',
                    amount: 349,
                    currency: 'INR',
                    status: 'pending_verification',
                    plan_purchased: 'SSC CGL Pro Pack',
                    series_id: 'ser-ssc-pro',
                    course_type: 'mock_series',
                    target_route: '/mcqs/test-series/series/ser-ssc-pro',
                    validity_days: 365,
                    valid_until: null,
                    payment_method: 'upi_manual',
                    upi_reference: 'UTR386PEN',
                    student_id_snapshot: 'MIND-100386',
                    created_at: '2026-12-06T09:00:00Z',
                },
            ],
            bundleItems: [],
            series: [],
            tests: [],
            questions: [],
            attempts: [],
            callCounts: {},
            attemptUpserts: [],
            bookmarkUpserts: [],
            bookmarkDeletes: 0,
        };
        setupBackend(backend);

        // A. Store-level addEvent coalescing
        useSyncStore.getState().addEvent({
            type: 'mock_test_attempt_submit',
            payload: { id: attemptId, user_id: mockUser.id, test_id: 't1', score: 10, answers: {} },
        });
        useSyncStore.getState().addEvent({
            type: 'mock_test_attempt_submit',
            payload: { id: attemptId, user_id: mockUser.id, test_id: 't1', score: 25, answers: { [q1Id]: 'A' } },
        });
        useSyncStore.getState().addEvent({
            type: 'bookmark_toggled',
            payload: { questionId: q1Id, isBookmarked: true, question: { id: q1Id } },
        });
        useSyncStore.getState().addEvent({
            type: 'bookmark_toggled',
            payload: { questionId: q1Id, isBookmarked: false },
        });
        expect(useSyncStore.getState().queue).toHaveLength(2);
        expect(useSyncStore.getState().queue[0].payload.score).toBe(25);
        expect(useSyncStore.getState().queue[1].payload.isBookmarked).toBe(false);

        // B. Defensive queue collapse on persisted duplicate entries (ON -> OFF -> ON bookmark + duplicate attempt)
        useSyncStore.setState({
            queue: [
                {
                    id: 'ev-att-old',
                    type: 'mock_test_attempt_submit',
                    payload: { id: attemptId, user_id: mockUser.id, test_id: 't1', score: 10, answers: {} },
                    timestamp: 100,
                },
                {
                    id: 'ev-bm-1',
                    type: 'bookmark_toggled',
                    payload: { questionId: q1Id, isBookmarked: true, question: { id: q1Id } },
                    timestamp: 110,
                },
                {
                    id: 'ev-bm-2',
                    type: 'bookmark_toggled',
                    payload: { questionId: q1Id, isBookmarked: false },
                    timestamp: 120,
                },
                {
                    id: 'ev-att-new',
                    type: 'mock_test_attempt_submit',
                    payload: { id: attemptId, user_id: mockUser.id, test_id: 't1', score: 42, answers: { [q1Id]: 'B' } },
                    timestamp: 130,
                },
                {
                    id: 'ev-bm-3',
                    type: 'bookmark_toggled',
                    payload: { questionId: q1Id, isBookmarked: true, question: { id: q1Id } },
                    timestamp: 140,
                },
            ],
        });

        const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
        await syncService.processEventQueue(mockUser.id);

        expect(backend.attemptUpserts).toHaveLength(1);
        expect(backend.attemptUpserts[0].payload.id).toBe(attemptId);
        expect(backend.attemptUpserts[0].options).toEqual({ rpc: DB_RPCS.SUBMIT_MOCK_TEST_ATTEMPT });
        expect(backend.bookmarkUpserts).toHaveLength(1);
        expect(backend.bookmarkDeletes).toBe(0);
        expect(useSyncStore.getState().queue).toHaveLength(0);
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['bookmarks'] });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['dashboard-bookmark-count'] });

        // C. Mid-flight enqueue follow-up pass drains new events arriving during an active flush
        backend.attemptUpserts = [];
        let resolveFirst!: (val: { error: any }) => void;
        backend.upsertDeferred = {
            promise: new Promise((resolve) => {
                resolveFirst = resolve;
            }),
            resolve: resolveFirst,
        };
        useSyncStore.getState().addEvent({
            type: 'mock_test_attempt_submit',
            payload: { id: attemptId, user_id: mockUser.id, test_id: 't1', score: 50, answers: {} },
        });
        const firstFlushPromise = syncService.processEventQueue(mockUser.id);
        await waitFor(() => {
            expect(backend.attemptUpserts).toHaveLength(1);
        });

        useSyncStore.getState().addEvent({
            type: 'mock_test_attempt_submit',
            payload: { id: attempt2Id, user_id: mockUser.id, test_id: 't2', score: 88, answers: {} },
        });
        const secondFlushPromise = syncService.flushOfflineQueue();
        backend.upsertDeferred = undefined;
        resolveFirst({ error: null });
        await Promise.all([firstFlushPromise, secondFlushPromise]);

        expect(backend.attemptUpserts).toHaveLength(2);
        expect(backend.attemptUpserts.map((c) => c.payload.id)).toEqual([attemptId, attempt2Id]);
        expect(useSyncStore.getState().queue).toHaveLength(0);

        // C2. Calling processEventQueue on an empty queue must NOT poison inFlightEventQueueSync for later enqueues
        backend.attemptUpserts = [];
        await syncService.processEventQueue(mockUser.id);
        expect(backend.attemptUpserts).toHaveLength(0);
        const attempt3Id = '33333333-3333-4333-8333-000000000003';
        useSyncStore.getState().addEvent({
            type: 'mock_test_attempt_submit',
            payload: { id: attempt3Id, user_id: mockUser.id, test_id: 't3', score: 91, answers: {} },
        });
        await syncService.processEventQueue(mockUser.id);
        expect(backend.attemptUpserts).toHaveLength(1);
        expect(backend.attemptUpserts[0].payload.id).toBe(attempt3Id);
        expect(useSyncStore.getState().queue).toHaveLength(0);

        // D. Reconnect & visibility reconciliation + PurchasedCoursesPage live update without false offline flips
        const invalidatedEvents: Array<{ scope?: string }> = [];
        const onInvalidated = (ev: Event) => {
            invalidatedEvents.push((ev as CustomEvent<{ scope?: string }>).detail || {});
        };
        window.addEventListener(MOCK_CACHE_INVALIDATED_EVENT, onInvalidated);

        try {
            render(
                <QueryClientProvider client={queryClient}>
                    <MemoryRouter initialEntries={[ROUTES.PURCHASED]}>
                        <ReawakeningHarness />
                        <Routes>
                            <Route path={ROUTES.PURCHASED} element={<PurchasedCoursesPage />} />
                        </Routes>
                    </MemoryRouter>
                </QueryClientProvider>
            );

            await waitFor(() => {
                expect(screen.getByText(/Awaiting Admin Approval/i)).toBeTruthy();
            });

            // Foreground visibility change while offline must NOT set onlineManager online or call Supabase
            const prevEntCalls = backend.callCounts[`select:${DB_TABLES.BILLING.ENTITLEMENTS}`] ?? 0;
            Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
            Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
            act(() => {
                window.dispatchEvent(new Event('offline'));
                document.dispatchEvent(new Event('visibilitychange'));
            });
            expect(onlineManager.isOnline()).toBe(false);
            expect(backend.callCounts[`select:${DB_TABLES.BILLING.ENTITLEMENTS}`] ?? 0).toBe(
                prevEntCalls
            );

            // Admin approves payment while user was offline -> user reconnects -> reconciles automatically
            backend.payments[0] = {
                ...backend.payments[0],
                status: 'paid',
                valid_until: futureIso,
            };
            backend.entitlements = [
                {
                    id: 'ent-approved-386',
                    user_id: mockUser.id,
                    student_id_snapshot: 'MIND-100386',
                    series_id: 'ser-ssc-pro',
                    series_name: 'SSC CGL Pro Pack',
                    course_type: 'mock_series',
                    target_route: '/mcqs/test-series/series/ser-ssc-pro',
                    payment_id: 'pay-pending-386',
                    status: 'active',
                    starts_at: '2026-12-06T09:05:00Z',
                    valid_until: futureIso,
                    created_at: '2026-12-06T09:05:00Z',
                    updated_at: '2026-12-06T09:05:00Z',
                },
            ];

            Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
            await act(async () => {
                window.dispatchEvent(new Event('online'));
                await reconcileCourseEntitlementsOnReconnect(mockUser.id, {
                    reason: 'online',
                    forceRefresh: true,
                });
            });

            await waitFor(() => {
                expect(screen.getByText(/30 days remaining|29 days remaining/i)).toBeTruthy();
            });
            expect(onlineManager.isOnline()).toBe(true);
            expect(invalidatedEvents.some((d) => d.scope === 'entitlements')).toBe(true);

            // E. Throttled visibility reconciliation hitting synchronous early return must NOT poison subsequent forceRefresh
            const throttled = await reconcileCourseEntitlementsOnReconnect(mockUser.id, {
                reason: 'visibility',
                minIntervalMs: 60_000,
            });
            expect(throttled.changed).toBe(false);

            backend.entitlements = [
                {
                    ...backend.entitlements[0],
                    status: 'revoked',
                },
            ];
            const forcedAfterThrottle = await reconcileCourseEntitlementsOnReconnect(mockUser.id, {
                reason: 'online',
                forceRefresh: true,
            });
            expect(forcedAfterThrottle.changed).toBe(true);
            expect(forcedAfterThrottle.entitlements[0]?.status).toBe('revoked');
        } finally {
            window.removeEventListener(MOCK_CACHE_INVALIDATED_EVENT, onInvalidated);
        }
    });
});
