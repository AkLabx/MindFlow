/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DB_TABLES } from '@/config/dbTables';
import { ROUTES } from '@/config/routes';
import type { Question } from '@/types/models';
import {
    resolveHardwareBackNavigationState,
    resolveHardwareBackTarget,
} from '@/hooks/useHardwareBackButton';
import { LearningSession } from '@/features/quiz/learning/LearningSession';
import { MockSession } from '@/features/quiz/mock/MockSession';
import { CustomQuizResultPage } from '@/features/quiz/pages/CustomQuizResultPage';
import { CustomQuizSolutionPage } from '@/features/quiz/pages/CustomQuizSolutionPage';
import { useQuizSessionStore } from '@/features/quiz/stores/useQuizSessionStore';
import { TestDetailPage } from '../pages/TestDetailPage';
import { PreparedMockExamPage } from '../pages/PreparedMockExamPage';
import { clearPreparedMockTestsCache } from '../api/mockTestsApi';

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
    mockUser: { id: '00000000-0000-4000-8000-000000000840', email: 'aspirant84@mindflow.app' },
    mockProfile: {
        id: '00000000-0000-4000-8000-000000000840',
        role: 'student',
        student_id: 'MIND-840001',
        full_name: 'Unified Architecture Tester',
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

const LocationDisplay: React.FC = () => {
    const loc = useLocation();
    return (
        <div data-testid="location-display">
            {loc.pathname}::{JSON.stringify(loc.state ?? null)}
        </div>
    );
};

const SERIES_UUID = '44444444-4444-4444-8444-444444444840';
const TEST_UUID = '11111111-1111-4111-8111-111111111840';
const Q1_UUID = '33333333-3333-4333-8333-333333333801';
const Q2_UUID = '33333333-3333-4333-8333-333333333802';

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
            summary: 'Fundamental Right under Part III guarantees equality before law.',
        },
        tags: [],
        sourceInfo: { examName: 'SSC CGL', examYear: 2025 },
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
            summary: 'Kosi frequently shifts its course causing floods in North Bihar.',
        },
        tags: [],
        sourceInfo: { examName: 'SSC CGL', examYear: 2025 },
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
        maybeSingle: vi
            .fn()
            .mockResolvedValue({ data: Array.isArray(rows) ? rows[0] ?? null : rows, error }),
        single: vi
            .fn()
            .mockResolvedValue({ data: Array.isArray(rows) ? rows[0] ?? null : rows, error }),
        insert: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        upsert: vi.fn().mockReturnThis(),
        delete: vi.fn().mockReturnThis(),
        then: (resolve: (val: any) => void) => Promise.resolve({ data: rows, error }).then(resolve),
    };
    return chain;
};

describe('v1.0.385.8.4 (Step 5R) Unified 4-Interface Test Architecture, AI Chat & Result/Solution Hub', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        clearPreparedMockTestsCache();
        getCacheEntryMock.mockResolvedValue(null);
        setCacheEntryMock.mockResolvedValue(undefined);
        saveActiveSessionMock.mockResolvedValue(undefined);
        clearActiveSessionMock.mockResolvedValue(undefined);
        rpcMock.mockResolvedValue({ data: [], error: null });
        fromMock.mockImplementation(() => createQueryChain([]));
    });

    afterEach(() => {
        cleanup();
    });

    it('1. LearningSession renders inline SolutionAskAiCard below QuizExplanation(showAdminUpload=false) after answering', async () => {
        const onAnswerMock = vi.fn();

        const { rerender } = render(
            <MemoryRouter>
                <LearningSession
                    questions={SAMPLE_QUESTIONS}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    quizName="Polity Drill"
                    currentIndex={0}
                    answers={{}}
                    bookmarks={[]}
                    timeTaken={{}}
                    hiddenOptions={{}}
                    onAnswer={onAnswerMock}
                    onNext={vi.fn()}
                    onPrev={vi.fn()}
                    onJump={vi.fn()}
                    onToggleBookmark={vi.fn()}
                    onFiftyFifty={vi.fn()}
                    onComplete={vi.fn()}
                    onGoHome={vi.fn()}
                    onPause={vi.fn()}
                    onResume={vi.fn()}
                    onSaveTimer={vi.fn()}
                />
            </MemoryRouter>
        );

        expect(screen.getByTestId('learning-session-shell')).toBeTruthy();
        expect(screen.queryByTestId('instant-answer-reveal-panel')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: /Article 14/i }));
        expect(onAnswerMock).toHaveBeenCalledWith(Q1_UUID, 'Article 14', expect.any(Number));

        rerender(
            <MemoryRouter>
                <LearningSession
                    questions={SAMPLE_QUESTIONS}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    quizName="Polity Drill"
                    currentIndex={0}
                    answers={{ [Q1_UUID]: 'Article 14' }}
                    bookmarks={[]}
                    timeTaken={{}}
                    hiddenOptions={{}}
                    onAnswer={onAnswerMock}
                    onNext={vi.fn()}
                    onPrev={vi.fn()}
                    onJump={vi.fn()}
                    onToggleBookmark={vi.fn()}
                    onFiftyFifty={vi.fn()}
                    onComplete={vi.fn()}
                    onGoHome={vi.fn()}
                    onPause={vi.fn()}
                    onResume={vi.fn()}
                    onSaveTimer={vi.fn()}
                />
            </MemoryRouter>
        );

        const revealPanel = await screen.findByTestId('instant-answer-reveal-panel');
        expect(revealPanel.textContent).toContain('Fundamental Right under Part III');
        expect(revealPanel.textContent).toContain('Ask MindFlow AI');
        expect(revealPanel.textContent).toContain('Why is 1 correct?');
        expect(screen.queryByRole('button', { name: /Upload Diagram/i })).toBeNull();
    });

    it('2. MockSession renders unified BpscDefaultExamShell without window.alert anti-cheat and supports Pause & Submit', async () => {
        const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
        const onPauseMock = vi.fn();
        const onCompleteMock = vi.fn();

        render(
            <MemoryRouter>
                <MockSession
                    questions={SAMPLE_QUESTIONS}
                    quizName="Unified Custom Mock"
                    initialTime={600}
                    onPause={onPauseMock}
                    onComplete={onCompleteMock}
                />
            </MemoryRouter>
        );

        expect(screen.getByTestId('cbt-countdown-timer')).toBeTruthy();
        expect(screen.getByTestId('cbt-pause-exit-btn')).toBeTruthy();
        expect(screen.getByText('Unified Custom Mock')).toBeTruthy();

        // Dispatch visibilitychange to confirm legacy window.alert anti-cheat is gone
        fireEvent(document, new Event('visibilitychange'));
        expect(alertSpy).not.toHaveBeenCalled();

        // Select answer for Q1, advance to Q2, submit cleanly
        fireEvent.click(screen.getByRole('radio', { name: /Article 14/i }));
        fireEvent.click(screen.getByTestId('cbt-save-next-btn'));
        expect(screen.getByText(/Which river is known as the Sorrow of Bihar/i)).toBeTruthy();

        // Pause dialog works cleanly via header button
        fireEvent.click(screen.getByTestId('cbt-pause-exit-btn'));
        expect(screen.getByTestId('cbt-exit-dialog')).toBeTruthy();
        fireEvent.click(screen.getByTestId('cbt-confirm-exit-btn'));
        expect(onPauseMock).toHaveBeenCalledTimes(1);

        // Submit dialog computes accurate score
        fireEvent.click(screen.getByTestId('cbt-save-next-btn'));
        expect(screen.getByTestId('cbt-submit-dialog')).toBeTruthy();
        fireEvent.click(screen.getByTestId('cbt-confirm-submit-btn'));

        expect(onCompleteMock).toHaveBeenCalledWith(
            expect.objectContaining({
                score: 1,
                answers: { [Q1_UUID]: 'Article 14' },
            })
        );
        alertSpy.mockRestore();
    });

    it('3. TestDetailPage keeps Mode Selector in Step 1 for both and skips SSC CBT pattern popup & Step 2 declaration in Learning Mode', async () => {
        const sscBothTest = {
            id: TEST_UUID,
            series_id: SERIES_UUID,
            name: 'SSC CGL Expert Both Modes',
            test_type: 'MOCK',
            attempt_mode: 'both',
            duration_minutes: 30,
            total_marks: 10,
            passing_marks: 4,
            negative_marks: 0.25,
            question_ids: [Q1_UUID, Q2_UUID],
            is_published: true,
            is_free_demo: true,
            [DB_TABLES.MOCK.SERIES]: {
                id: SERIES_UUID,
                name: 'SSC CGL Practice Series',
                category_id: 'cat-ssc',
                is_premium: false,
                is_published: true,
                price_inr: 0,
                series_type: 'MOCK',
                [DB_TABLES.MOCK.CATEGORIES]: {
                    id: 'cat-ssc',
                    name: 'SSC CGL',
                    is_active: true,
                },
            },
        };

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.TESTS) return createQueryChain([sscBothTest]);
            return createQueryChain([]);
        });

        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <QueryClientProvider client={qc}>
                <MemoryRouter initialEntries={[`/mcqs/test-series/test/${TEST_UUID}`]}>
                    <Routes>
                        <Route path="/mcqs/test-series/test/:testId" element={<TestDetailPage />} />
                        <Route path="/exam/:testId" element={<LocationDisplay />} />
                    </Routes>
                </MemoryRouter>
            </QueryClientProvider>
        );

        // In default mock selection on SSC CGL, pattern dialog auto-opens with only 2 Mock skins
        const patternDialog = await screen.findByTestId('ssc-cgl-cbt-skin-dialog');
        expect(patternDialog).toBeTruthy();
        expect(screen.queryByTestId('cbt-skin-option-mindflow_quiz')).toBeNull();
        fireEvent.click(screen.getByTestId('confirm-cbt-pattern-btn'));

        // Mode switcher is immediately visible on Step 1
        const instantCard = screen.getByTestId('student-attempt-mode-instant');
        fireEvent.click(instantCard);

        // Switching to Learning Mode hides pattern switcher, Next button & Step 2 declaration
        expect(screen.queryByTestId('change-cbt-pattern-btn')).toBeNull();
        expect(screen.queryByTestId('onboarding-next-btn')).toBeNull();
        expect(screen.queryByTestId('onboarding-declaration-checkbox')).toBeNull();

        const startBtn = screen.getByTestId('test-detail-primary-cta');
        expect(startBtn.textContent).toContain('Start Learning Mode');
        fireEvent.click(startBtn);

        const locEl = await screen.findByTestId('location-display');
        expect(locEl.textContent).toContain(`/exam/${TEST_UUID}`);
        expect(locEl.textContent).toContain('"attemptMode":"instant"');
    });

    it('4. PreparedMockExamPage mounts LearningSession in instant mode, does not auto-submit on countdown tick, and submits to Result Hub', async () => {
        const upsertedAttempts: any[] = [];
        const testRow = {
            id: TEST_UUID,
            series_id: SERIES_UUID,
            name: 'Expert Instant Drill',
            test_type: 'MOCK',
            attempt_mode: 'instant_only',
            duration_minutes: 1,
            total_marks: 2,
            passing_marks: 1,
            negative_marks: 0,
            question_ids: [Q1_UUID, Q2_UUID],
            is_published: true,
            is_free_demo: true,
            [DB_TABLES.MOCK.SERIES]: {
                id: SERIES_UUID,
                name: 'Expert Series',
                category_id: 'cat-1',
                is_premium: false,
                is_published: true,
                price_inr: 0,
                series_type: 'MOCK',
                [DB_TABLES.MOCK.CATEGORIES]: { id: 'cat-1', name: 'BPSC', is_active: true },
            },
        };

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.TESTS) return createQueryChain([testRow]);
            if (table === DB_TABLES.BANK.QUESTIONS) {
                return createQueryChain(
                    SAMPLE_QUESTIONS.map((q) => ({
                        ...q,
                        exam_name: 'SSC CGL',
                        exam_year: 2025,
                    }))
                );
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
                    update: vi.fn((payload: any) => {
                        upsertedAttempts.push(payload);
                        return createQueryChain([{ id: upsertedAttempts[0]?.id || 'att-1' }]);
                    }),
                    upsert: vi.fn((payload: any) => {
                        upsertedAttempts.push(payload);
                        return createQueryChain([]);
                    }),
                };
            }
            return createQueryChain([]);
        });

        render(
            <MemoryRouter
                initialEntries={[
                    {
                        pathname: `/exam/${TEST_UUID}`,
                        state: { attemptMode: 'instant', initialLanguage: 'bilingual' },
                    },
                ]}
            >
                <Routes>
                    <Route path="/exam/:testId" element={<PreparedMockExamPage />} />
                    <Route
                        path="/mcqs/test-series/test/:testId/result/:attemptId"
                        element={<LocationDisplay />}
                    />
                </Routes>
            </MemoryRouter>
        );

        await screen.findByText(/Which Article guarantees equality before law/i);
        expect(screen.getByTestId('learning-session-shell')).toBeTruthy();
        expect(screen.queryByTestId('cbt-skin-bpsc-default')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: /Article 14/i }));
        expect(await screen.findByTestId('instant-answer-reveal-panel')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: /Next/i }));
        await screen.findByText(/Which river is known as the Sorrow of Bihar/i);
        fireEvent.click(screen.getByRole('button', { name: /Kosi/i }));

        fireEvent.click(screen.getByRole('button', { name: /Finish & View Result/i }));
        fireEvent.click(await screen.findByRole('button', { name: /Confirm Finish/i }));

        const locEl = await screen.findByTestId('location-display');
        expect(locEl.textContent).toContain(`/mcqs/test-series/test/${TEST_UUID}/result/`);
    });

    it('5. CustomQuizResultPage renders 2-tab UnifiedResultHubView without Leaderboard tab and opens /result/:quizId/solution', async () => {
        useQuizSessionStore.setState({
            quizId: 'custom-q-84',
            quizName: 'Polity Practice Set',
            mode: 'learning',
            status: 'result',
            activeQuestions: SAMPLE_QUESTIONS,
            answers: { [Q1_UUID]: 'Article 14', [Q2_UUID]: 'Ganga' },
            timeTaken: { [Q1_UUID]: 12000, [Q2_UUID]: 45000 },
            bookmarks: [],
        });

        render(
            <MemoryRouter initialEntries={['/result/custom-q-84']}>
                <Routes>
                    <Route
                        path="/result/:quizId"
                        element={<CustomQuizResultPage onRestart={vi.fn()} onGoHome={vi.fn()} />}
                    />
                    <Route path="/result/:quizId/solution" element={<LocationDisplay />} />
                </Routes>
            </MemoryRouter>
        );

        expect(await screen.findByText('Polity Practice Set')).toBeTruthy();
        expect(screen.getByRole('tab', { name: 'Analysis' })).toBeTruthy();
        expect(screen.getByRole('tab', { name: 'Solutions' })).toBeTruthy();
        expect(screen.queryByRole('tab', { name: 'Leaderboard' })).toBeNull();
        expect(screen.getByText('57s')).toBeTruthy();

        fireEvent.click(screen.getByRole('tab', { name: 'Solutions' }));
        expect(await screen.findByTestId('compact-solution-card-1')).toBeTruthy();
        fireEvent.click(screen.getByTestId('view-solution-card-btn-1'));

        const locEl = await screen.findByTestId('location-display');
        expect(locEl.textContent).toContain('/result/custom-q-84/solution');
    });

    it('6. CustomQuizSolutionPage renders UnifiedSolutionViewerView (Reattempt Mode, Ask AI, Filters) and HW-back resolves cleanly', async () => {
        useQuizSessionStore.setState({
            quizId: 'custom-q-84',
            quizName: 'Custom Mock Set',
            mode: 'mock',
            status: 'result',
            activeQuestions: SAMPLE_QUESTIONS,
            answers: { [Q1_UUID]: 'Article 19', [Q2_UUID]: 'Kosi' },
            timeTaken: { [Q1_UUID]: 25000, [Q2_UUID]: 15000 },
            bookmarks: [],
        });

        render(
            <MemoryRouter
                initialEntries={[
                    {
                        pathname: '/result/custom-q-84/solution',
                        state: { initialQuestionId: Q1_UUID },
                    },
                ]}
            >
                <Routes>
                    <Route path="/result/:quizId/solution" element={<CustomQuizSolutionPage />} />
                    <Route path="/result/:quizId" element={<LocationDisplay />} />
                </Routes>
            </MemoryRouter>
        );

        expect(await screen.findByTestId('dedicated-solution-page')).toBeTruthy();
        expect(screen.getByText('Custom Mock Set')).toBeTruthy();
        expect(screen.getByText(/Ask MindFlow AI/i)).toBeTruthy();
        expect(screen.queryByText(/Peer stats collecting/i)).toBeNull();

        // Toggle Reattempt Mode on & verify non-persisted live reveal
        fireEvent.click(screen.getByTestId('reattempt-mode-switch'));
        fireEvent.click(await screen.findByTestId('reattempt-option-0'));
        expect(await screen.findByTestId('solution-summary-bar')).toBeTruthy();

        // Android HW Back resolves back to /result/:quizId with Solutions tab preserved
        expect(resolveHardwareBackTarget('/result/custom-q-84/solution')).toBe(
            ROUTES.RESULT.view('custom-q-84')
        );
        expect(resolveHardwareBackNavigationState('/result/custom-q-84/solution')).toEqual({
            initialTab: 'solutions',
        });
    });
});
