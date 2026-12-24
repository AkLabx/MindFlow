/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import type { Question } from '@/types/models';
import {
    cachePreparedMockAttemptDetail,
    clearPreparedMockTestsCache,
    normalizeMockTestAttemptMode,
    resolveAllowedStudentAttemptMode,
    startOrResumePreparedMockAttempt,
    submitPreparedMockAttempt,
} from '../api/mockTestsApi';
import { cloneTest } from '@/features/admin/test-series/api/adminTestSeriesApi';
import { AdminTestBuilderPage } from '@/features/admin/test-series/pages/AdminTestBuilderPage';
import { TestDetailPage } from '../pages/TestDetailPage';
import { MockOnboardingOverlay } from '../components/MockOnboardingOverlay';
import { PreparedMockExamPage } from '../pages/PreparedMockExamPage';
import { PreparedMockResultPage } from '../pages/PreparedMockResultPage';

const {
    fromMock,
    rpcMock,
    getCacheEntryMock,
    setCacheEntryMock,
    saveActiveSessionMock,
    clearActiveSessionMock,
    mockUser,
    mockProfile,
    showToastMock,
} = vi.hoisted(() => ({
    fromMock: vi.fn(),
    rpcMock: vi.fn(),
    getCacheEntryMock: vi.fn(),
    setCacheEntryMock: vi.fn(),
    saveActiveSessionMock: vi.fn(),
    clearActiveSessionMock: vi.fn(),
    mockUser: { id: '00000000-0000-4000-8000-000000000910', email: 'aspirant@mindflow.app' },
    mockProfile: {
        id: '00000000-0000-4000-8000-000000000910',
        role: 'admin',
        student_id: 'MIND-910001',
        full_name: 'Mode Tester',
    },
    showToastMock: vi.fn(),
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
        getCacheEntry: getCacheEntryMock,
        setCacheEntry: setCacheEntryMock,
        deleteCacheEntriesByPrefix: vi.fn().mockResolvedValue(undefined),
        clearActiveSession: clearActiveSessionMock,
        saveActiveSession: saveActiveSessionMock,
        getActiveSession: vi.fn().mockResolvedValue(null),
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

const SERIES_UUID = '44444444-4444-4444-8444-444444444910';
const TEST_UUID = '11111111-1111-4111-8111-111111111910';
const INSTANT_TEST_UUID = '11111111-1111-4111-8111-111111111911';
const ATTEMPT_UUID = '22222222-2222-4222-8222-222222222910';
const Q1_UUID = '33333333-3333-4333-8333-333333333901';
const Q2_UUID = '33333333-3333-4333-8333-333333333902';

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
            summary: 'Fundamental Right under Part III. Article 14 provides equality before law.',
        },
        tags: [],
        sourceInfo: { examName: 'BPSC Prelims', examYear: 2024 },
        classification: { subject: 'Polity', topic: 'Fundamental Rights' },
        properties: { difficulty: 'Easy', questionType: 'MCQ' },
    },
    {
        id: Q2_UUID,
        subject: 'Geography',
        question: 'Which river is known as the Sorrow of Bihar?',
        question_hi: 'किस नदी को बिहार का शोक कहा जाता है?',
        options: ['Ganga', 'Kosi', 'Gandak', 'Son'],
        options_hi: ['गंगा', 'कोसी', 'गंडक', 'सोन'],
        correct: 'Kosi',
        explanation: {
            summary: 'Kosi frequently changes course causing floods.',
        },
        tags: [],
        sourceInfo: { examName: 'BPSC Prelims', examYear: 2024 },
        classification: { subject: 'Geography', topic: 'Rivers' },
        properties: { difficulty: 'Easy', questionType: 'MCQ' },
    },
];

const createQueryChain = (rows: any[] | any, error: any = null) => {
    const chain: any = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        is: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: Array.isArray(rows) ? rows[0] ?? null : rows, error }),
        single: vi.fn().mockResolvedValue({ data: Array.isArray(rows) ? rows[0] ?? null : rows, error }),
        insert: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        upsert: vi.fn().mockReturnThis(),
        delete: vi.fn().mockReturnThis(),
        then: (resolve: (val: any) => void) =>
            Promise.resolve({ data: rows, error }).then(resolve),
    };
    return chain;
};

describe('Gen 2 Step 5O — Admin & Student Mock Test Attempt Mode (v1.0.385.8.2.10)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        clearPreparedMockTestsCache();
        getCacheEntryMock.mockResolvedValue(null);
        setCacheEntryMock.mockResolvedValue(undefined);
        saveActiveSessionMock.mockResolvedValue(undefined);
        clearActiveSessionMock.mockResolvedValue(undefined);
        rpcMock.mockResolvedValue({ data: [], error: null });
    });

    afterEach(() => {
        cleanup();
    });

    it('1. Normalizes test & student attempt modes and preserves attempt_mode when cloning', async () => {
        expect(normalizeMockTestAttemptMode(undefined)).toBe('mock_only');
        expect(normalizeMockTestAttemptMode('instant_only')).toBe('instant_only');
        expect(normalizeMockTestAttemptMode('both')).toBe('both');

        expect(resolveAllowedStudentAttemptMode('mock_only', 'instant')).toBe('mock');
        expect(resolveAllowedStudentAttemptMode('instant_only', 'mock')).toBe('instant');
        expect(resolveAllowedStudentAttemptMode('both', 'instant')).toBe('instant');
        expect(resolveAllowedStudentAttemptMode('both', 'mock')).toBe('mock');

        const insertedPayloads: any[] = [];
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.TESTS) {
                return {
                    insert: vi.fn((rows: any[]) => {
                        insertedPayloads.push(rows[0]);
                        return createQueryChain({ ...rows[0], id: 'cloned-test-1' });
                    }),
                };
            }
            return createQueryChain([]);
        });

        await cloneTest(
            {
                id: TEST_UUID,
                series_id: SERIES_UUID,
                name: '70th BPSC Instant Practice',
                test_type: 'MOCK',
                attempt_mode: 'instant_only',
                duration_minutes: 60,
                total_marks: 100,
                passing_marks: 33,
                negative_marks: 0.33,
                question_ids: [Q1_UUID],
            },
            []
        );

        expect(insertedPayloads[0]?.attempt_mode).toBe('instant_only');
    });

    it('2. AdminTestBuilderPage lets Admin select and persist attempt_mode (mock_only / instant_only / both)', async () => {
        const insertedTests: any[] = [];
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.SERIES) {
                return createQueryChain([
                    {
                        id: SERIES_UUID,
                        name: '70th BPSC Series',
                        category_id: 'cat-1',
                        series_type: 'MOCK',
                        is_published: true,
                    },
                ]);
            }
            if (table === DB_TABLES.MOCK.TESTS) {
                return {
                    select: vi.fn().mockReturnThis(),
                    eq: vi.fn().mockReturnThis(),
                    insert: vi.fn((rows: any[]) => {
                        insertedTests.push(rows[0]);
                        return createQueryChain({ ...rows[0], id: TEST_UUID });
                    }),
                    single: vi.fn().mockResolvedValue({ data: null, error: null }),
                };
            }
            return createQueryChain([]);
        });

        render(
            <MemoryRouter initialEntries={['/admin/test-series/new']}>
                <Routes>
                    <Route path="/admin/test-series/new" element={<AdminTestBuilderPage />} />
                    <Route path="*" element={<LocationDisplay />} />
                </Routes>
            </MemoryRouter>
        );

        const instantRadio = await screen.findByTestId('admin-attempt-mode-instant_only');
        expect(instantRadio.getAttribute('type')).toBe('button');
        expect(screen.getByTestId('admin-attempt-mode-mock_only').getAttribute('aria-checked')).toBe('true');

        fireEvent.change(screen.getByPlaceholderText(/70th BPSC Full Length/i), {
            target: { value: 'Polity Instant Drill' },
        });
        fireEvent.click(instantRadio);
        expect(instantRadio.getAttribute('aria-checked')).toBe('true');

        fireEvent.click(screen.getByRole('button', { name: /Next/i }));
        fireEvent.click(await screen.findByRole('button', { name: /Next/i }));
        await screen.findByTestId('mock-question-builder');
        fireEvent.click(screen.getByRole('button', { name: /Next/i }));

        expect((await screen.findByTestId('review-attempt-mode-label')).textContent).toContain(
            'Instant Answer Mode Only'
        );

        fireEvent.click(screen.getByRole('button', { name: /^Save Draft$/i }));

        await waitFor(() => {
            expect(insertedTests.length).toBe(1);
        });
        expect(insertedTests[0].attempt_mode).toBe('instant_only');
    });

    it('3. MockOnboardingOverlay provides Mock vs Instant chooser for both-mode tests and TestDetailPage launches instant_only cleanly', async () => {
        const makeTestRow = (attemptMode: 'mock_only' | 'instant_only' | 'both') => ({
            id: TEST_UUID,
            series_id: SERIES_UUID,
            name: '70th BPSC Combined Practice',
            test_type: 'MOCK',
            attempt_mode: attemptMode,
            duration_minutes: 30,
            total_marks: 10,
            passing_marks: 4,
            negative_marks: 0,
            question_ids: [Q1_UUID, Q2_UUID],
            is_published: true,
            is_free_demo: true,
            [DB_TABLES.MOCK.SERIES]: {
                id: SERIES_UUID,
                name: 'BPSC Free Series',
                category_id: 'cat-1',
                is_premium: false,
                is_published: true,
                price_inr: 0,
                series_type: 'MOCK',
                [DB_TABLES.MOCK.CATEGORIES]: {
                    id: 'cat-1',
                    name: 'BPSC',
                    is_active: true,
                },
            },
        });

        // 1. Both-mode chooser lives inside fullscreen MockOnboardingOverlay
        const onStartBoth = vi.fn();
        render(
            <MockOnboardingOverlay
                isOpen
                test={makeTestRow('both')}
                isQuestionsReady
                onStart={onStartBoth}
                onCancel={vi.fn()}
            />
        );

        const mockChoice = screen.getByTestId('student-attempt-mode-mock');
        const instantChoice = screen.getByTestId('student-attempt-mode-instant');
        expect(mockChoice.getAttribute('aria-checked')).toBe('true');
        fireEvent.click(instantChoice);
        expect(instantChoice.getAttribute('aria-checked')).toBe('true');

        // Choosing Learning Mode hides CBT declaration and enables instant launch
        expect(screen.getByTestId('student-instant-only-banner')).toBeTruthy();
        expect(screen.queryByTestId('onboarding-declaration-checkbox')).toBeNull();
        fireEvent.click(screen.getByTestId('onboarding-lang-bilingual'));
        fireEvent.click(screen.getByTestId('mock-onboarding-start-btn'));

        expect(onStartBoth).toHaveBeenCalledWith(
            expect.objectContaining({ attemptMode: 'instant', languageMode: 'bilingual' })
        );

        cleanup();
        localStorage.clear();
        clearPreparedMockTestsCache();
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.TESTS) {
                return createQueryChain([{ ...makeTestRow('instant_only'), id: INSTANT_TEST_UUID }]);
            }
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return createQueryChain([]);
            }
            return createQueryChain([]);
        });

        const qcInstant = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <QueryClientProvider client={qcInstant}>
                <MemoryRouter initialEntries={[`/mcqs/test-series/test/${INSTANT_TEST_UUID}`]}>
                    <Routes>
                        <Route path="/mcqs/test-series/test/:testId" element={<TestDetailPage />} />
                        <Route path="/exam/:testId" element={<LocationDisplay />} />
                    </Routes>
                </MemoryRouter>
            </QueryClientProvider>
        );

        const instantCta = await screen.findByTestId('test-detail-primary-cta');
        expect(instantCta.textContent).toContain('Start Learning Mode');
        expect(screen.queryByTestId('onboarding-declaration-checkbox')).toBeNull();
        fireEvent.click(instantCta);

        const instantLocationEl = await screen.findByTestId('location-display');
        expect(instantLocationEl.textContent).toContain(`/exam/${INSTANT_TEST_UUID}`);
    });

    it('4. PreparedMockExamPage mounts enhanced LearningSession in instant mode, locks option, reveals explanation + inline AI card, and preserves instant mode on reload', async () => {
        const upsertedAttempts: any[] = [];
        const testRow = {
            id: TEST_UUID,
            series_id: SERIES_UUID,
            name: 'BPSC Instant Drill',
            test_type: 'MOCK',
            attempt_mode: 'both',
            duration_minutes: 30,
            total_marks: 10,
            passing_marks: 4,
            negative_marks: 0,
            question_ids: [Q1_UUID, Q2_UUID],
            is_published: true,
            is_free_demo: true,
            [DB_TABLES.MOCK.SERIES]: {
                id: SERIES_UUID,
                name: 'BPSC Free Series',
                category_id: 'cat-1',
                is_premium: false,
                is_published: true,
                price_inr: 0,
                series_type: 'MOCK',
                [DB_TABLES.MOCK.CATEGORIES]: {
                    id: 'cat-1',
                    name: 'BPSC',
                    is_active: true,
                },
            },
        };

        const mapRawQuestions = (includeSolutions: boolean) =>
            SAMPLE_QUESTIONS.map((q) => ({
                id: q.id,
                question: q.question,
                question_hi: q.question_hi,
                options: q.options,
                options_hi: q.options_hi,
                ...(includeSolutions ? { correct: q.correct, explanation: q.explanation } : {}),
                subject: q.subject,
                exam_name: 'BPSC Prelims',
                exam_year: 2024,
            }));

        rpcMock.mockImplementation((fn: string) => {
            if (fn === DB_RPCS.GET_EXAM_QUESTIONS_FOR_ATTEMPT) {
                return Promise.resolve({ data: mapRawQuestions(false), error: null });
            }
            if (fn === DB_RPCS.GET_EXAM_SOLUTIONS_FOR_ATTEMPT) {
                return Promise.resolve({ data: mapRawQuestions(true), error: null });
            }
            return Promise.resolve({ data: [], error: null });
        });

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.TESTS) {
                return createQueryChain([testRow]);
            }
            if (table === DB_TABLES.BANK.QUESTIONS) {
                return createQueryChain(mapRawQuestions(true));
            }
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return {
                    select: vi.fn().mockReturnThis(),
                    eq: vi.fn().mockReturnThis(),
                    order: vi.fn().mockReturnThis(),
                    limit: vi.fn().mockReturnThis(),
                    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                    insert: vi.fn((payload: any) => {
                        upsertedAttempts.push(payload);
                        return createQueryChain({ id: payload.id, start_time: payload.start_time });
                    }),
                    update: vi.fn(() => createQueryChain([])),
                    upsert: vi.fn((payload: any) => {
                        upsertedAttempts.push(payload);
                        return createQueryChain([]);
                    }),
                };
            }
            return createQueryChain([]);
        });

        const { unmount } = render(
            <MemoryRouter
                initialEntries={[
                    {
                        pathname: `/exam/${TEST_UUID}`,
                        state: {
                            attemptMode: 'instant',
                            cbtSkin: 'mindflow_quiz',
                            initialLanguage: 'bilingual',
                        },
                    },
                ]}
            >
                <Routes>
                    <Route path="/exam/:testId" element={<PreparedMockExamPage />} />
                </Routes>
            </MemoryRouter>
        );

        await screen.findByText(/Which Article guarantees equality before law/i);
        expect(screen.getByTestId('learning-session-shell')).toBeTruthy();
        expect(screen.getByTestId('cbt-instant-mode-badge').textContent).toContain('Learning Mode');

        const optWrong = screen.getByRole('button', { name: /Article 19/i });
        fireEvent.click(optWrong);

        // Immediately locked + explanation shown + inline AI follow-up chat with zero admin upload buttons
        const reveal = await screen.findByTestId('instant-answer-reveal-panel');
        expect(reveal.textContent).toContain('Fundamental Right under Part III');
        expect(reveal.textContent).toContain('Ask MindFlow AI');
        expect(screen.queryByRole('button', { name: /Upload Diagram/i })).toBeNull();
        expect(screen.queryByTestId('cbt-clear-response-btn')).toBeNull();

        // Attempting to change selection after checking is blocked
        const optRight = screen.getByRole('button', { name: /Article 14/i });
        expect((optRight as HTMLButtonElement).disabled).toBe(true);
        fireEvent.click(optRight);
        expect(optWrong.getAttribute('aria-pressed')).toBe('true');
        expect(optRight.getAttribute('aria-pressed')).toBe('false');

        expect(upsertedAttempts[0]?.attempt_mode).toBe('instant');

        // Unmount and simulate browser reload preserving instant mode + locked answer
        unmount();
        render(
            <MemoryRouter
                initialEntries={[
                    {
                        pathname: `/exam/${TEST_UUID}`,
                    },
                ]}
            >
                <Routes>
                    <Route path="/exam/:testId" element={<PreparedMockExamPage />} />
                </Routes>
            </MemoryRouter>
        );

        await screen.findByText(/Which Article guarantees equality before law/i);
        expect(screen.getByTestId('learning-session-shell')).toBeTruthy();
        expect(screen.getByTestId('cbt-instant-mode-badge')).toBeTruthy();
        expect(screen.getByTestId('instant-answer-reveal-panel')).toBeTruthy();
    });

    it('5. Persists attempt_mode=instant on submit and surfaces leaderboard exclusion notice on PreparedMockResultPage', async () => {
        const updatePayloads: any[] = [];
        rpcMock.mockImplementation((fn: string, params?: any) => {
            if (fn === DB_RPCS.SUBMIT_MOCK_TEST_ATTEMPT) {
                updatePayloads.push(params);
                return Promise.resolve({
                    data: {
                        id: params?.p_attempt_id || ATTEMPT_UUID,
                        test_id: params?.p_test_id || TEST_UUID,
                        status: 'completed',
                        attempt_mode: params?.p_attempt_mode || 'instant',
                        score: 10,
                        accuracy: 100,
                        is_qualified: true,
                        time_taken_seconds: params?.p_client_elapsed_seconds ?? 95,
                        tab_switch_count: params?.p_tab_switch_count ?? 0,
                        integrity_flagged: false,
                    },
                    error: null,
                });
            }
            if (fn === DB_RPCS.GET_EXAM_SOLUTIONS_FOR_ATTEMPT) {
                return Promise.resolve({
                    data: SAMPLE_QUESTIONS.map((q) => ({
                        id: q.id,
                        question: q.question,
                        question_hi: q.question_hi,
                        options: q.options,
                        options_hi: q.options_hi,
                        correct: q.correct,
                        explanation: q.explanation,
                        subject: q.subject,
                        exam_name: 'BPSC Prelims',
                        exam_year: 2024,
                    })),
                    error: null,
                });
            }
            return Promise.resolve({ data: [], error: null });
        });
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return {
                    update: vi.fn((payload: any) => {
                        updatePayloads.push(payload);
                        return createQueryChain([]);
                    }),
                    upsert: vi.fn((payload: any) => {
                        updatePayloads.push(payload);
                        return createQueryChain([]);
                    }),
                };
            }
            return createQueryChain([]);
        });

        const state = await startOrResumePreparedMockAttempt({
            test: { id: TEST_UUID, attempt_mode: 'both', duration_minutes: 30 },
            questions: SAMPLE_QUESTIONS,
            userId: mockUser.id,
            preferredAttemptMode: 'instant',
        });

        expect(state.attemptMode).toBe('instant');

        const result = await submitPreparedMockAttempt({
            state: {
                ...state,
                answers: { [Q1_UUID]: 'Article 14', [Q2_UUID]: 'Kosi' },
                elapsedSeconds: 95,
            },
            test: { id: TEST_UUID, name: 'BPSC Instant Drill', total_marks: 10, negative_marks: 0, passing_marks: 4 },
            questions: SAMPLE_QUESTIONS,
        });

        expect(result.attempt.attempt_mode).toBe('instant');
        expect(updatePayloads.length).toBeGreaterThan(0);

        cachePreparedMockAttemptDetail({
            id: ATTEMPT_UUID,
            test_id: TEST_UUID,
            user_id: mockUser.id,
            start_time: '2026-12-05T08:00:00Z',
            end_time: '2026-12-05T08:15:00Z',
            time_taken_seconds: 95,
            score: 10,
            accuracy: 100,
            status: 'completed',
            attempt_mode: 'instant',
            answers: { [Q1_UUID]: 'Article 14', [Q2_UUID]: 'Kosi' },
        });

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.TESTS) {
                return createQueryChain([
                    {
                        id: TEST_UUID,
                        series_id: SERIES_UUID,
                        name: 'BPSC Instant Drill',
                        test_type: 'MOCK',
                        attempt_mode: 'both',
                        duration_minutes: 30,
                        total_marks: 10,
                        passing_marks: 4,
                        negative_marks: 0,
                        question_ids: [Q1_UUID, Q2_UUID],
                        is_published: true,
                        is_free_demo: true,
                    },
                ]);
            }
            if (table === DB_TABLES.BANK.QUESTIONS) {
                return createQueryChain(SAMPLE_QUESTIONS);
            }
            return createQueryChain([]);
        });

        render(
            <MemoryRouter
                initialEntries={[
                    `/mcqs/test-series/test/${TEST_UUID}/result/${ATTEMPT_UUID}`,
                ]}
            >
                <Routes>
                    <Route
                        path="/mcqs/test-series/test/:testId/result/:attemptId"
                        element={<PreparedMockResultPage />}
                    />
                </Routes>
            </MemoryRouter>
        );

        const leaderboardTab = await screen.findByRole('tab', { name: /Leaderboard/i });
        fireEvent.click(leaderboardTab);

        const notice = await screen.findByTestId('instant-mode-leaderboard-notice');
        expect(notice.textContent).toContain('Instant Answer Mode Attempt');
        expect(notice.textContent).toContain('only standard Timed Mock Test Mode attempts');
    });
});
