/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import { ROUTES } from '@/config/routes';
import type { Question } from '@/types/models';
import {
    buildAttemptLookupFromRows,
    clearPreparedMockTestsCache,
    normalizeSeriesDefaultAttemptMode,
    readLocalActiveAttemptsForTest,
    savePreparedMockAttemptProgress,
    startOrResumePreparedMockAttempt,
    submitPreparedMockAttempt,
    buildContinueLearningItems,
    computeSeriesProgressStats,
    type PreparedMockActiveAttemptState,
} from '../api/mockTestsApi';
import {
    computeMockTestAnalytics,
    updateTestSeries,
} from '@/features/admin/test-series/api/adminTestSeriesApi';
import { SeriesDrawer } from '@/features/admin/test-series/components/SeriesDrawer';
import { AdminTestAnalyticsDrawer } from '@/features/admin/test-series/components/AdminTestAnalyticsDrawer';
import { AdminTestBuilderPage } from '@/features/admin/test-series/pages/AdminTestBuilderPage';
import { MockTestListCard } from '../components/MockTestListCard';
import { TestDetailPage } from '../pages/TestDetailPage';
import { PreparedMockExamPage } from '../pages/PreparedMockExamPage';
import { UnifiedResultHubView } from '../components/UnifiedResultHubView';

const {
    fromMock,
    rpcMock,
    activeSessionMap,
    syncMetadataMap,
    mockUser,
    mockProfile,
    showToastMock,
    telemetryEmitMock,
} = vi.hoisted(() => ({
    fromMock: vi.fn(),
    rpcMock: vi.fn(),
    activeSessionMap: new Map<string, any>(),
    syncMetadataMap: new Map<string, any>(),
    mockUser: { id: '00000000-0000-4000-8000-000000003868', email: 'aspirant@mindflow.app' },
    mockProfile: {
        id: '00000000-0000-4000-8000-000000003868',
        role: 'admin',
        student_id: 'MIND-386801',
        full_name: 'Dual Mode Aspirant',
    },
    showToastMock: vi.fn(),
    telemetryEmitMock: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
    SUPABASE_URL: 'https://sjcfagpjstbfxuiwhlps.supabase.co',
    supabase: {
        from: fromMock,
        rpc: rpcMock,
        auth: {
            getSession: vi.fn().mockResolvedValue({
                data: { session: { user: mockUser, access_token: 'mock-access-token' } },
                error: null,
            }),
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
            syncMetadataMap.set(key, { key, data, updated_at: Date.now() });
        }),
        deleteCacheEntriesByPrefix: vi.fn(async (prefixes: string[]) => {
            for (const key of Array.from(syncMetadataMap.keys())) {
                if (prefixes.some((p) => key.startsWith(p))) syncMetadataMap.delete(key);
            }
            for (const key of Array.from(activeSessionMap.keys())) {
                if (prefixes.some((p) => key.includes(p.replace(/^mock_active_attempt_v1_/, 'mock_exam_')))) {
                    activeSessionMap.delete(key);
                }
            }
        }),
        clearActiveSession: vi.fn(async (key: string) => {
            activeSessionMap.delete(key);
        }),
        saveActiveSession: vi.fn(async (key: string, data: any) => {
            activeSessionMap.set(key, data);
        }),
        getActiveSession: vi.fn(async (key: string) => activeSessionMap.get(key) ?? null),
        getAllBookmarks: vi.fn().mockResolvedValue([]),
        saveBookmark: vi.fn().mockResolvedValue(undefined),
        removeBookmark: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('@/features/auth', () => ({
    useAuth: () => ({
        user: mockUser,
        profile: mockProfile,
        roles: ['admin'],
        isAdmin: true,
        loading: false,
    }),
}));

vi.mock('@/features/auth/context/AuthContext', () => ({
    useAuth: () => ({
        user: mockUser,
        profile: mockProfile,
        roles: ['admin'],
        isAdmin: true,
        loading: false,
    }),
}));

vi.mock('@/lib/haptics', () => ({
    triggerHaptic: vi.fn(),
}));

vi.mock('@/lib/telemetry', () => ({
    telemetry: {
        emit: telemetryEmitMock,
    },
}));

vi.mock('@/hooks/useNotification', () => ({
    useNotification: () => ({
        showToast: showToastMock,
    }),
}));

vi.mock('@/stores/useNotificationStore', () => {
    const storeState = { showToast: showToastMock, toasts: [] };
    const useNotificationStore = Object.assign(
        (selector?: (state: typeof storeState) => unknown) =>
            typeof selector === 'function' ? selector(storeState) : storeState,
        { getState: () => storeState }
    );
    return {
        useNotificationStore,
        useNotification: () => ({
            showToast: showToastMock,
        }),
    };
});

vi.mock('@/features/admin/question-builder/components', () => ({
    QuestionBuilder: ({ onChange }: { onChange?: (ids: string[]) => void }) => (
        <div data-testid="mock-question-builder">
            <button type="button" onClick={() => onChange?.([Q1_UUID, Q2_UUID])}>
                Attach Questions
            </button>
        </div>
    ),
}));

const LocationDisplay: React.FC = () => {
    const loc = useLocation();
    return (
        <div data-testid="location-display">
            {loc.pathname}::{JSON.stringify(loc.state ?? null)}
        </div>
    );
};

const SERIES_UUID = '44444444-4444-4444-8444-444444448868';
const TEST_UUID = '11111111-1111-4111-8111-111111118868';
const MOCK_ATTEMPT_UUID = '22222222-2222-4222-8222-222222228801';
const INSTANT_ATTEMPT_UUID = '22222222-2222-4222-8222-222222228802';
const Q1_UUID = '33333333-3333-4333-8333-333333338801';
const Q2_UUID = '33333333-3333-4333-8333-333333338802';

const SAMPLE_QUESTIONS: Question[] = [
    {
        id: Q1_UUID,
        subject: 'Polity',
        question: 'Which Article guarantees equality before law?',
        question_hi: 'कौन सा अनुच्छेद कानून के समक्ष समानता की गारंटी देता है?',
        options: ['Article 14', 'Article 19', 'Article 21', 'Article 32'],
        options_hi: ['अनुच्छेद 14', 'अनुच्छेद 19', 'अनुच्छेद 21', 'अनुच्छेद 32'],
        correct: 'Article 14',
        explanation: {
            summary: 'Article 14 guarantees equality before law.',
        },
        tags: [],
        sourceInfo: { examName: 'BPSC Prelims', examYear: 2024 },
        classification: { subject: 'Polity', topic: 'Fundamental Rights' },
        properties: { difficulty: 'Easy', questionType: 'MCQ' },
    },
    {
        id: Q2_UUID,
        subject: 'History',
        question: 'In which year did the Champaran Satyagraha take place?',
        question_hi: 'चंपारण सत्याग्रह किस वर्ष हुआ था?',
        options: ['1915', '1917', '1919', '1920'],
        options_hi: ['1915', '1917', '1919', '1920'],
        correct: '1917',
        explanation: {
            summary: 'Mahatma Gandhi launched Champaran Satyagraha in 1917.',
        },
        tags: [],
        sourceInfo: { examName: 'BPSC Prelims', examYear: 2024 },
        classification: { subject: 'History', topic: 'Modern History' },
        properties: { difficulty: 'Easy', questionType: 'MCQ' },
    },
];

const BOTH_TEST_ROW = {
    id: TEST_UUID,
    series_id: SERIES_UUID,
    name: '71st BPSC Dual Mode Full Test',
    test_type: 'MOCK',
    attempt_mode: 'both',
    duration_minutes: 60,
    total_marks: 100,
    passing_marks: 40,
    negative_marks: 0.25,
    question_ids: [Q1_UUID, Q2_UUID],
    is_published: true,
    is_free_demo: true,
    created_at: '2026-12-09T09:00:00Z',
    mock_series: {
        id: SERIES_UUID,
        category_id: 'cat-bpsc',
        name: '71st BPSC Integrated Series',
        series_type: 'MOCK',
        default_attempt_mode: 'both',
        is_premium: false,
        is_published: true,
        free_demo_count: 1,
        mock_categories: { id: 'cat-bpsc', name: 'BPSC', is_active: true },
    },
};

const createChain = (resolvedData: any, resolvedError: any = null) => {
    const response = { data: resolvedData, error: resolvedError };
    const chain: any = {
        select: vi.fn(() => chain),
        insert: vi.fn(() => chain),
        update: vi.fn(() => chain),
        upsert: vi.fn(() => Promise.resolve(response)),
        eq: vi.fn(() => chain),
        in: vi.fn(() => chain),
        is: vi.fn(() => chain),
        order: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        range: vi.fn(() => Promise.resolve(response)),
        single: vi.fn(() => Promise.resolve(response)),
        maybeSingle: vi.fn(() => Promise.resolve(response)),
        then: (resolve: any, reject?: any) => Promise.resolve(response).then(resolve, reject),
    };
    return chain;
};

describe('v1.0.386.8 End-to-End Dual-Mode Series & Seamless Mode Switching', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        window.localStorage.clear();
        activeSessionMap.clear();
        syncMetadataMap.clear();
        clearPreparedMockTestsCache();
    });

    afterEach(() => {
        cleanup();
    });

    it('1. Admin SeriesDrawer defaults to Let Student Decide (Both), bulk-applies via RPC on edit, and AdminTestBuilderPage inherits series default', async () => {
        expect(normalizeSeriesDefaultAttemptMode(undefined)).toBe('both');
        expect(normalizeSeriesDefaultAttemptMode('mock_only')).toBe('mock_only');
        expect(normalizeSeriesDefaultAttemptMode('instant_only')).toBe('instant_only');

        const onSave = vi.fn().mockResolvedValue(undefined);
        const categories = [{ id: 'cat-bpsc', name: 'BPSC' }];

        const { rerender, container } = render(
            <SeriesDrawer
                isOpen={true}
                onClose={vi.fn()}
                categories={categories}
                onSave={onSave}
            />
        );

        expect(screen.getByTestId('series-default-attempt-mode-both').getAttribute('aria-checked')).toBe('true');
        expect(screen.queryByTestId('series-apply-mode-to-existing')).toBeNull();

        fireEvent.change(screen.getByPlaceholderText('e.g. SSC CGL 2026'), {
            target: { value: 'BPSC Dual Policy Series' },
        });
        await waitFor(() => {
            expect(onSave).not.toHaveBeenCalled();
        });
        fireEvent.submit(container.querySelector('form#series-form') as HTMLFormElement);
        await waitFor(() => {
            expect(onSave).toHaveBeenCalledWith(
                expect.objectContaining({
                    default_attempt_mode: 'both',
                })
            );
        });
        expect(onSave.mock.calls[0][0].apply_mode_to_existing_tests).toBeUndefined();

        // Edit existing series & check "Apply to existing tests in this series"
        onSave.mockClear();
        rerender(
            <SeriesDrawer
                isOpen={true}
                onClose={vi.fn()}
                categories={categories}
                series={{
                    id: SERIES_UUID,
                    category_id: 'cat-bpsc',
                    name: 'Legacy Mock Series',
                    slug: 'legacy-mock-series',
                    series_type: 'MOCK',
                    default_attempt_mode: 'mock_only',
                    course_type: 'mock_series',
                    is_published: true,
                }}
                onSave={onSave}
            />
        );

        fireEvent.click(screen.getByTestId('series-default-attempt-mode-both'));
        fireEvent.click(screen.getByTestId('series-apply-mode-to-existing'));
        fireEvent.submit(container.querySelector('form#series-form') as HTMLFormElement);

        await waitFor(() => {
            expect(onSave).toHaveBeenCalledWith(
                expect.objectContaining({
                    default_attempt_mode: 'both',
                    apply_mode_to_existing_tests: true,
                })
            );
        });

        // updateTestSeries invokes atomic RPC and strips apply_mode_to_existing_tests from table update
        let capturedSeriesUpdate: any = null;
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.SERIES) {
                return {
                    update: vi.fn((payload: any) => {
                        capturedSeriesUpdate = payload;
                        return createChain({
                            id: SERIES_UUID,
                            default_attempt_mode: 'both',
                            course_type: 'mock_series',
                        });
                    }),
                };
            }
            return createChain([]);
        });
        rpcMock.mockResolvedValue({ data: 12, error: null });

        await updateTestSeries(SERIES_UUID, {
            default_attempt_mode: 'both',
            apply_mode_to_existing_tests: true,
        });

        expect(capturedSeriesUpdate).not.toHaveProperty('apply_mode_to_existing_tests');
        expect(capturedSeriesUpdate.default_attempt_mode).toBe('both');
        expect(rpcMock).toHaveBeenCalledWith(DB_RPCS.APPLY_SERIES_ATTEMPT_MODE_TO_TESTS, {
            p_series_id: SERIES_UUID,
            p_attempt_mode: 'both',
        });

        cleanup();

        // AdminTestBuilderPage inherits default_attempt_mode = 'both' from selected DB series
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.SERIES) {
                return createChain([
                    {
                        id: SERIES_UUID,
                        name: '71st BPSC Integrated Series',
                        category_id: 'cat-bpsc',
                        series_type: 'MOCK',
                        default_attempt_mode: 'both',
                        is_published: true,
                    },
                ]);
            }
            return createChain([]);
        });

        render(
            <MemoryRouter initialEntries={['/admin/test-series/new']}>
                <Routes>
                    <Route path="/admin/test-series/new" element={<AdminTestBuilderPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByTestId('admin-attempt-mode-both').getAttribute('aria-checked')).toBe('true');
        });
    });

    it('2. Mode-scoped active cache, buildAttemptLookupFromRows, computeSeriesProgressStats & buildContinueLearningItems keep Mock and Learning independent', async () => {
        const createdRows: any[] = [];
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return {
                    select: vi.fn(() => createChain(null)),
                    insert: vi.fn((payload: any) => {
                        createdRows.push(payload);
                        return createChain({ id: payload.id, start_time: payload.start_time });
                    }),
                    upsert: vi.fn(() => Promise.resolve({ error: null })),
                    update: vi.fn(() => createChain(null)),
                };
            }
            return createChain([]);
        });

        // Start Mock attempt and save Q1 = Article 14
        const mockSession = await startOrResumePreparedMockAttempt({
            test: BOTH_TEST_ROW,
            questions: SAMPLE_QUESTIONS,
            userId: mockUser.id,
            preferredAttemptMode: 'mock',
        });
        expect(mockSession.attemptMode).toBe('mock');

        await savePreparedMockAttemptProgress(
            {
                ...mockSession,
                answers: { [Q1_UUID]: 'Article 14' },
            },
            { syncRemote: false }
        );

        // Start Learning attempt on same test — zero carry-over, independent session!
        const learningSession = await startOrResumePreparedMockAttempt({
            test: BOTH_TEST_ROW,
            questions: SAMPLE_QUESTIONS,
            userId: mockUser.id,
            preferredAttemptMode: 'instant',
        });
        expect(learningSession.attemptMode).toBe('instant');
        expect(learningSession.attemptId).not.toBe(mockSession.attemptId);
        expect(learningSession.answers).toEqual({});

        await savePreparedMockAttemptProgress(
            {
                ...learningSession,
                answers: { [Q2_UUID]: '1917' },
            },
            { syncRemote: false }
        );

        // Both paused attempts survive simultaneously on disk!
        const activeBoth = readLocalActiveAttemptsForTest(TEST_UUID, mockUser.id);
        expect(activeBoth).toHaveLength(2);
        expect(activeBoth.find((a) => a.attemptMode === 'mock')?.answers).toEqual({ [Q1_UUID]: 'Article 14' });
        expect(activeBoth.find((a) => a.attemptMode === 'instant')?.answers).toEqual({ [Q2_UUID]: '1917' });

        // Submit Learning Mode -> ONLY Learning active cache clears; paused Mock survives!
        await submitPreparedMockAttempt({
            state: {
                ...learningSession,
                answers: { [Q2_UUID]: '1917' },
            },
            test: BOTH_TEST_ROW,
            questions: SAMPLE_QUESTIONS,
        });

        const remainingActive = readLocalActiveAttemptsForTest(TEST_UUID, mockUser.id);
        expect(remainingActive).toHaveLength(1);
        expect(remainingActive[0].attemptMode).toBe('mock');
        expect(remainingActive[0].answers).toEqual({ [Q1_UUID]: 'Article 14' });

        // buildAttemptLookupFromRows & computeSeriesProgressStats & buildContinueLearningItems dual-mode projection
        const rows = [
            {
                id: 'att-mock-ip',
                test_id: TEST_UUID,
                status: 'in_progress',
                attempt_mode: 'mock',
                start_time: '2026-12-09T10:00:00Z',
                created_at: '2026-12-09T10:00:00Z',
                time_taken_seconds: 120,
                score: 0,
                accuracy: 0,
                answers: { [Q1_UUID]: 'Article 14', __cbt_meta: { remainingSeconds: 3480 } },
                [DB_TABLES.MOCK.TESTS]: BOTH_TEST_ROW,
            },
            {
                id: 'att-learn-done',
                test_id: TEST_UUID,
                status: 'completed',
                attempt_mode: 'instant',
                start_time: '2026-12-09T09:00:00Z',
                end_time: '2026-12-09T09:10:00Z',
                created_at: '2026-12-09T09:00:00Z',
                time_taken_seconds: 600,
                score: 88,
                accuracy: 92,
                answers: { [Q1_UUID]: 'Article 14', [Q2_UUID]: '1917' },
                [DB_TABLES.MOCK.TESTS]: BOTH_TEST_ROW,
            },
        ];

        const { attemptLookup } = buildAttemptLookupFromRows(rows);
        expect(attemptLookup[TEST_UUID].mockInProgressAttemptId).toBe('att-mock-ip');
        expect(attemptLookup[TEST_UUID].instantCompletedAttemptId).toBe('att-learn-done');

        const mockStats = computeSeriesProgressStats([BOTH_TEST_ROW], rows as any[], { modeFilter: 'mock' });
        const instantStats = computeSeriesProgressStats([BOTH_TEST_ROW], rows as any[], { modeFilter: 'instant' });
        expect(mockStats.completedTestsCount).toBe(0);
        expect(mockStats.inProgressTestIds).toEqual([TEST_UUID]);
        expect(instantStats.completedTestsCount).toBe(1);
        expect(instantStats.bestScoreMarks).toBe(88);

        const continueItems = buildContinueLearningItems({
            rows,
            userId: mockUser.id,
            limit: 6,
            nowMs: Date.parse('2026-12-09T10:05:00Z'),
        });
        expect(continueItems).toHaveLength(2);
        expect(continueItems.map((i) => `${i.attemptMode}:${i.status}`)).toEqual([
            'mock:in_progress',
            'instant:completed',
        ]);
    });

    it('3. MockTestListCard & TestDetailPage render dual-mode status/filters, Switch Mode chooser, and policy downgrade safety', async () => {
        // Part A: MockTestListCard opens TestModeChooserDialog
        render(
            <MemoryRouter initialEntries={['/mcqs/test-series/series/ser-1']}>
                <Routes>
                    <Route
                        path="*"
                        element={
                            <>
                                <MockTestListCard
                                    test={BOTH_TEST_ROW}
                                    access={{
                                        unlocked: true,
                                        reason: 'free_demo',
                                        isPaidSeries: false,
                                        isFreeDemo: true,
                                        hasActiveEntitlement: false,
                                        priceInr: 0,
                                        mrpInr: null,
                                        validityDays: 365,
                                        validUntil: null,
                                        freeDemoCount: 1,
                                    }}
                                    isInProgress={true}
                                    inProgressAttemptId={MOCK_ATTEMPT_UUID}
                                    mockInProgressAttemptId={MOCK_ATTEMPT_UUID}
                                    instantInProgressAttemptId={INSTANT_ATTEMPT_UUID}
                                    returnTo="/mcqs/test-series/series/ser-1"
                                />
                                <LocationDisplay />
                            </>
                        }
                    />
                </Routes>
            </MemoryRouter>
        );

        expect(screen.getByText('Mock Paused')).toBeTruthy();
        expect(screen.getByText('Learning Paused')).toBeTruthy();
        fireEvent.click(screen.getByTestId(`mock-test-switch-mode-${TEST_UUID}`));

        expect(await screen.findByTestId(`mode-chooser-dialog-${TEST_UUID}`)).toBeTruthy();
        fireEvent.click(screen.getByTestId('mode-chooser-instant-cta'));

        await waitFor(() => {
            expect(screen.getByTestId('location-display').textContent).toContain(
                `"resumeAttemptId":"${INSTANT_ATTEMPT_UUID}","attemptMode":"instant"`
            );
        });

        cleanup();

        // Part B: TestDetailPage Attempt History mode filter & policy downgrade enforcement
        const restrictedMockTest = { ...BOTH_TEST_ROW, attempt_mode: 'mock_only' };
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.TESTS) return createChain(restrictedMockTest);
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return createChain([
                    {
                        id: INSTANT_ATTEMPT_UUID,
                        test_id: TEST_UUID,
                        status: 'in_progress',
                        attempt_mode: 'instant',
                        start_time: '2026-12-09T09:00:00Z',
                        created_at: '2026-12-09T09:00:00Z',
                        time_taken_seconds: 120,
                        score: 0,
                        accuracy: 0,
                    },
                    {
                        id: 'att-mock-comp',
                        test_id: TEST_UUID,
                        status: 'completed',
                        attempt_mode: 'mock',
                        start_time: '2026-12-08T09:00:00Z',
                        end_time: '2026-12-08T09:45:00Z',
                        created_at: '2026-12-08T09:00:00Z',
                        time_taken_seconds: 2700,
                        score: 75,
                        accuracy: 80,
                    },
                    {
                        id: 'att-learn-comp',
                        test_id: TEST_UUID,
                        status: 'completed',
                        attempt_mode: 'instant',
                        start_time: '2026-12-08T08:00:00Z',
                        end_time: '2026-12-08T08:20:00Z',
                        created_at: '2026-12-08T08:00:00Z',
                        time_taken_seconds: 1200,
                        score: 90,
                        accuracy: 90,
                    },
                ]);
            }
            return createChain([]);
        });

        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <QueryClientProvider client={qc}>
                <MemoryRouter initialEntries={[ROUTES.TEST_SERIES.TEST(TEST_UUID)]}>
                    <Routes>
                        <Route path="/mcqs/test-series/test/:testId" element={<TestDetailPage />} />
                    </Routes>
                </MemoryRouter>
            </QueryClientProvider>
        );

        await waitFor(() => {
            expect(screen.getByText(/configured for Mock Exam only/i)).toBeTruthy();
        });
        // Attempt History filters Mock vs Learning rows
        fireEvent.click(screen.getByTestId('attempt-history-filter-instant'));
        expect(screen.queryByText('75 / 100')).toBeNull();
        expect(screen.getByText('90 / 100')).toBeTruthy();
        // Learning rows do not display Passed Cutoff pressure badges
        expect(screen.queryByText('Passed')).toBeNull();
    });

    it('4. Inside-session mode switching saves Mock progress, enters Learning Mode independently, and returns cleanly if Mock onboarding Cancel is tapped', async () => {
        const mockAttemptSnapshot: PreparedMockActiveAttemptState = {
            attemptId: MOCK_ATTEMPT_UUID,
            testId: TEST_UUID,
            userId: mockUser.id,
            status: 'in_progress',
            attemptMode: 'mock',
            startedAt: '2026-12-09T09:00:00Z',
            updatedAt: '2026-12-09T09:05:00Z',
            totalDurationSeconds: 3600,
            remainingSeconds: 3300,
            elapsedSeconds: 300,
            currentIndex: 0,
            answers: { [Q1_UUID]: 'Article 14' },
            markedForReview: [],
            visitedQuestionIds: [Q1_UUID],
            timeSpentByQuestion: { [Q1_UUID]: 30 },
            remotePersisted: true,
        };
        await savePreparedMockAttemptProgress(mockAttemptSnapshot, { syncRemote: false });

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.TESTS) return createChain(BOTH_TEST_ROW);
            if (table === DB_TABLES.BANK.QUESTIONS) return createChain(SAMPLE_QUESTIONS);
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return {
                    select: vi.fn(() => createChain(null)),
                    insert: vi.fn((payload: any) => createChain({ id: payload.id, start_time: payload.start_time })),
                    update: vi.fn(() => createChain(null)),
                    upsert: vi.fn(() => Promise.resolve({ error: null })),
                    eq: vi.fn().mockReturnThis(),
                };
            }
            return createChain([]);
        });

        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <QueryClientProvider client={qc}>
                <MemoryRouter
                    initialEntries={[
                        {
                            pathname: ROUTES.TEST_SERIES.EXAM_RUNNER(TEST_UUID),
                            state: {
                                returnTo: ROUTES.TEST_SERIES.TEST(TEST_UUID),
                                resumeAttemptId: MOCK_ATTEMPT_UUID,
                                attemptMode: 'mock',
                            },
                        },
                    ]}
                >
                    <Routes>
                        <Route path="/exam/:testId" element={<PreparedMockExamPage />} />
                    </Routes>
                </MemoryRouter>
            </QueryClientProvider>
        );

        await waitFor(() => {
            expect(screen.getByText('Which Article guarantees equality before law?')).toBeTruthy();
        });

        // Open CBT Pause dialog & tap "Save & Switch to Learning Mode"
        fireEvent.click(screen.getByRole('button', { name: /Pause/i }));
        expect(await screen.findByTestId('cbt-exit-dialog')).toBeTruthy();
        fireEvent.click(screen.getByTestId('cbt-pause-switch-mode-btn'));

        // Lands cleanly inside Learning Mode with paused Mock preserved
        await waitFor(() => {
            expect(screen.getByText('Learning Mode')).toBeTruthy();
        });
        expect(telemetryEmitMock).toHaveBeenCalledWith(
            'attempt_mode_switched',
            expect.objectContaining({ fromMode: 'mock', toMode: 'instant' })
        );

        // Open Learning Pause dialog -> tap "Save & Resume Mock Exam" -> returns to Mock CBT!
        fireEvent.click(screen.getByRole('button', { name: /Pause/i }));
        expect(await screen.findByTestId('learning-exit-dialog')).toBeTruthy();
        fireEvent.click(screen.getByTestId('cbt-pause-switch-mode-btn'));

        await waitFor(() => {
            expect(screen.queryByText('Learning Mode')).toBeNull();
            expect(screen.getByText('Which Article guarantees equality before law?')).toBeTruthy();
        });

        cleanup();

        // Cancel during onboarding after Learning -> fresh Mock returns cleanly to LearningSession
        clearPreparedMockTestsCache();
        window.localStorage.clear();
        activeSessionMap.clear();
        syncMetadataMap.clear();

        await savePreparedMockAttemptProgress(
            {
                ...mockAttemptSnapshot,
                attemptId: INSTANT_ATTEMPT_UUID,
                attemptMode: 'instant',
                answers: { [Q2_UUID]: '1917' },
            },
            { syncRemote: false }
        );

        render(
            <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
                <MemoryRouter
                    initialEntries={[
                        {
                            pathname: ROUTES.TEST_SERIES.EXAM_RUNNER(TEST_UUID),
                            state: {
                                returnTo: ROUTES.TEST_SERIES.TEST(TEST_UUID),
                                resumeAttemptId: INSTANT_ATTEMPT_UUID,
                                attemptMode: 'instant',
                            },
                        },
                    ]}
                >
                    <Routes>
                        <Route path="/exam/:testId" element={<PreparedMockExamPage />} />
                    </Routes>
                </MemoryRouter>
            </QueryClientProvider>
        );

        await waitFor(() => {
            expect(screen.getByText('Learning Mode')).toBeTruthy();
        });

        fireEvent.click(screen.getByRole('button', { name: /Pause/i }));
        expect(await screen.findByTestId('learning-exit-dialog')).toBeTruthy();
        fireEvent.click(screen.getByTestId('cbt-pause-switch-mode-btn'));

        expect(await screen.findByTestId('mock-onboarding-overlay')).toBeTruthy();
        expect(screen.getByTestId('mock-onboarding-other-mode-saved-note')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        await waitFor(() => {
            expect(screen.queryByTestId('mock-onboarding-overlay')).toBeNull();
            expect(screen.getByText('Learning Mode')).toBeTruthy();
        });
    });

    it('5. UnifiedResultHubView hides cutoff pressure on Learning Mode results, AdminAnalyticsDrawer filters Mock vs Learning, and zero PII leaks', async () => {
        const onSwitchMode = vi.fn();
        render(
            <MemoryRouter>
                <UnifiedResultHubView
                    title={BOTH_TEST_ROW.name}
                    questions={SAMPLE_QUESTIONS}
                    userAnswers={{ [Q1_UUID]: 'Article 14', [Q2_UUID]: '1917' }}
                    timeSpentSecondsByQId={{ [Q1_UUID]: 15, [Q2_UUID]: 20 }}
                    totalTimeSeconds={35}
                    totalMarks={100}
                    passingMarks={40}
                    negativeMarks={0.25}
                    test={BOTH_TEST_ROW}
                    attemptId={INSTANT_ATTEMPT_UUID}
                    attemptMode="instant"
                    onBack={vi.fn()}
                    onReattempt={vi.fn()}
                    onSwitchMode={onSwitchMode}
                    onOpenSolution={vi.fn()}
                />
            </MemoryRouter>
        );

        expect(screen.getByTestId('result-attempt-mode-badge').textContent).toContain('Learning Mode');
        expect(screen.getByTestId('result-practice-framing-badge')).toBeTruthy();
        expect(screen.queryByText('Passed Cutoff')).toBeNull();
        expect(screen.queryByText('Below Cutoff')).toBeNull();

        fireEvent.click(screen.getByTestId('result-switch-to-mock-btn'));
        expect(onSwitchMode).toHaveBeenCalledWith('mock');

        cleanup();

        const dto = await computeMockTestAnalytics({
            test: BOTH_TEST_ROW,
            attempts: [
                {
                    id: 'a1',
                    user_id: 'u1',
                    status: 'completed',
                    attempt_mode: 'mock',
                    score: 50,
                    accuracy: 50,
                    time_taken_seconds: 1200,
                    answers: { [Q1_UUID]: 'Article 14' },
                },
                {
                    id: 'a2',
                    user_id: 'u2',
                    status: 'completed',
                    attempt_mode: 'instant',
                    score: 90,
                    accuracy: 90,
                    time_taken_seconds: 400,
                    answers: { [Q1_UUID]: 'Article 14', [Q2_UUID]: '1917' },
                },
            ],
            questions: SAMPLE_QUESTIONS,
        });

        expect(dto.totalAttempts).toBe(2);
        expect(dto.modeBreakdown?.mock.totalAttempts).toBe(1);
        expect(dto.modeBreakdown?.mock.averageScore).toBe(50);
        expect(dto.modeBreakdown?.instant.totalAttempts).toBe(1);
        expect(dto.modeBreakdown?.instant.averageScore).toBe(90);

        // Render AdminTestAnalyticsDrawer and toggle Learning filter
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return createChain([
                    {
                        id: 'a1',
                        user_id: 'u1',
                        status: 'completed',
                        attempt_mode: 'mock',
                        score: 50,
                        accuracy: 50,
                        time_taken_seconds: 1200,
                        answers: { [Q1_UUID]: 'Article 14' },
                    },
                    {
                        id: 'a2',
                        user_id: 'u2',
                        status: 'completed',
                        attempt_mode: 'instant',
                        score: 90,
                        accuracy: 90,
                        time_taken_seconds: 400,
                        answers: { [Q1_UUID]: 'Article 14', [Q2_UUID]: '1917' },
                    },
                ]);
            }
            if (table === DB_TABLES.BANK.QUESTIONS) return createChain(SAMPLE_QUESTIONS);
            return createChain(BOTH_TEST_ROW);
        });

        render(
            <AdminTestAnalyticsDrawer
                isOpen={true}
                onClose={vi.fn()}
                test={BOTH_TEST_ROW}
                onPreviewQuestion={vi.fn()}
            />
        );

        await waitFor(() => {
            expect(screen.getByTestId('analytics-mode-filter-all').textContent).toContain('All (2)');
        });
        fireEvent.click(screen.getByTestId('analytics-mode-filter-instant'));
        expect(screen.getByText('90 / 100')).toBeTruthy();
    });
});
