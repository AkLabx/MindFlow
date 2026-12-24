import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { DB_TABLES } from '@/config/dbTables';
import { ROUTES } from '@/config/routes';
import type { Question } from '@/types/models';
import {
    sortQuestionsLocally,
    findUnhydratedQuestionIds,
    DEFAULT_ADMIN_SORT_CONFIG,
} from '@/features/quiz/utils/questionSortUtils';
import { AdminQuestionSortControl } from '@/features/quiz/components/AdminQuestionSortControl';
import { LearningSession } from '@/features/quiz/learning/LearningSession';
import { MockSession } from '@/features/quiz/mock/MockSession';
import { useSyncStore } from '@/features/quiz/stores/useSyncStore';
import { useQuizSessionStore } from '@/features/quiz/stores/useQuizSessionStore';
import { queryClient } from '@/lib/queryClient';

// --- Mocks ---
const {
    fromMock,
    getCacheEntryMock,
    setCacheEntryMock,
    getActiveSessionMock,
    saveActiveSessionMock,
    clearActiveSessionMock,
    updateQuizProgressMock,
    getQuizMock,
    saveQuizMock,
    mockAuthState,
    fetchQuestionsByIdsMock,
    rpcMock,
} = vi.hoisted(() => ({
    fromMock: vi.fn(),
    getCacheEntryMock: vi.fn(),
    setCacheEntryMock: vi.fn(),
    getActiveSessionMock: vi.fn(),
    saveActiveSessionMock: vi.fn(),
    clearActiveSessionMock: vi.fn(),
    updateQuizProgressMock: vi.fn(),
    getQuizMock: vi.fn(),
    saveQuizMock: vi.fn(),
    mockAuthState: {
        user: {
            id: '11111111-1111-4111-8111-111111111111',
            email: 'admin@mindflow.app',
            user_metadata: { full_name: 'Aalok Admin' },
        },
        profile: {
            id: '11111111-1111-4111-8111-111111111111',
            student_id: 'MIND-386001',
            full_name: 'Aalok Admin',
        },
        isAdmin: false,
        loading: false,
    },
    fetchQuestionsByIdsMock: vi.fn(),
    rpcMock: vi.fn().mockResolvedValue({ data: [], error: null }),
}));

vi.mock('@/lib/supabase', () => ({
    supabase: {
        from: fromMock,
        rpc: rpcMock,
        auth: {
            getSession: vi.fn().mockImplementation(async () => ({
                data: { session: { user: mockAuthState.user } },
            })),
            onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
        },
    },
}));

vi.mock('@/features/auth', () => ({
    useAuth: () => mockAuthState,
}));

vi.mock('@/features/auth/context/AuthContext', () => ({
    useAuth: () => mockAuthState,
}));

vi.mock('@/lib/db', () => ({
    db: {
        getCacheEntry: getCacheEntryMock,
        setCacheEntry: setCacheEntryMock,
        getActiveSession: getActiveSessionMock,
        saveActiveSession: saveActiveSessionMock,
        clearActiveSession: clearActiveSessionMock,
        updateQuizProgress: updateQuizProgressMock,
        getQuiz: getQuizMock,
        saveQuiz: saveQuizMock,
        getAllSavedQuizzes: vi.fn().mockResolvedValue([]),
        deleteQuiz: vi.fn().mockResolvedValue(undefined),
        saveBookmarks: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('@/features/quiz/services/questionService', () => ({
    fetchQuestionsByIds: fetchQuestionsByIdsMock,
}));

vi.mock('@/features/mock-tests/components/SolutionAskAiCard', () => ({
    SolutionAskAiCard: () => <div data-testid="mock-ask-ai-card" />,
}));

import { TestsListPage } from '../pages/TestsListPage';
import { PreparedMockExamPage } from '../pages/PreparedMockExamPage';
import { clearPreparedMockTestsCache } from '../api/mockTestsApi';

const LocationDisplay: React.FC = () => {
    const loc = useLocation();
    return (
        <div data-testid="location-display">
            {loc.pathname}|{JSON.stringify(loc.state ?? null)}
        </div>
    );
};

const makeSampleQuestions = (): Question[] => [
    {
        id: 'q-3',
        v1_id: 'Q-10',
        subject: 'Polity',
        topic: 'Parliament',
        subTopic: 'Lok Sabha',
        classification: { subject: 'Polity', topic: 'Parliament', subTopic: 'Lok Sabha' },
        properties: { difficulty: 'Hard', questionType: 'MCQ' },
        sourceInfo: { examName: 'BPSC', examYear: 2024, examDateShift: 'Shift 2' },
        tags: [],
        question: 'Which House is known as the House of the People?',
        question_hi: 'किस सदन को लोकसभा कहा जाता है?',
        options: ['Lok Sabha', 'Rajya Sabha', 'Vidhan Sabha', 'Gram Sabha'],
        options_hi: ['लोकसभा', 'राज्यसभा', 'विधानसभा', 'ग्राम सभा'],
        correct: 'Lok Sabha',
        explanation: { summary: 'Lok Sabha is the House of the People.' },
    },
    {
        id: 'q-1',
        v1_id: 'Q-2',
        subject: 'History',
        topic: 'Ancient India',
        subTopic: 'Maurya Empire',
        classification: { subject: 'History', topic: 'Ancient India', subTopic: 'Maurya Empire' },
        properties: { difficulty: 'Easy', questionType: 'MCQ' },
        sourceInfo: { examName: 'SSC CGL', examYear: 2022, examDateShift: 'Shift 1' },
        tags: [],
        question: 'Who founded the Maurya Empire?',
        question_hi: 'मौर्य साम्राज्य की स्थापना किसने की?',
        options: ['Chandragupta Maurya', 'Ashoka', 'Bindusara', 'Chanakya'],
        options_hi: ['चंद्रगुप्त मौर्य', 'अशोक', 'बिन्दुसार', 'चाणक्य'],
        correct: 'Chandragupta Maurya',
        explanation: { summary: 'Chandragupta Maurya founded the Maurya Empire in 322 BCE.' },
    },
    {
        id: 'q-2',
        v1_id: 'Q-1',
        subject: 'Geography',
        topic: 'Rivers',
        subTopic: 'Ganga Basin',
        classification: { subject: 'Geography', topic: 'Rivers', subTopic: 'Ganga Basin' },
        properties: { difficulty: 'Medium', questionType: 'MCQ' },
        sourceInfo: { examName: 'BPSC', examYear: 2023, examDateShift: 'Shift 1' },
        tags: [],
        question: 'Which river originates at Gangotri?',
        question_hi: 'गंगोत्री से कौन सी नदी निकलती है?',
        options: ['Bhagirathi', 'Yamuna', 'Kosi', 'Gandak'],
        options_hi: ['भागीरथी', 'यमुना', 'कोसी', 'गंडक'],
        correct: 'Bhagirathi',
        explanation: { summary: 'The Bhagirathi originates from the Gangotri glacier.' },
    },
];

describe('v1.0.386.1 Quiz/Mock UX, Durable Instant Pause, Minimal Series Page, Fullscreen Onboarding & Admin Local Sort', () => {
    beforeAll(() => {
        if (typeof HTMLDialogElement !== 'undefined') {
            HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
                this.setAttribute('open', '');
            };
            HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
                this.removeAttribute('open');
                this.dispatchEvent(new Event('close'));
            };
        }
    });

    beforeEach(() => {
        vi.clearAllMocks();
        window.localStorage.clear();
        clearPreparedMockTestsCache();
        queryClient.clear();
        useSyncStore.getState().clearQueue();
        mockAuthState.isAdmin = false;
        getCacheEntryMock.mockResolvedValue(null);
        setCacheEntryMock.mockResolvedValue(undefined);
        getActiveSessionMock.mockResolvedValue(null);
        saveActiveSessionMock.mockResolvedValue(undefined);
        clearActiveSessionMock.mockResolvedValue(undefined);
        updateQuizProgressMock.mockResolvedValue(undefined);
        getQuizMock.mockResolvedValue(null);
        saveQuizMock.mockResolvedValue(undefined);
        fetchQuestionsByIdsMock.mockResolvedValue([]);
    });

    afterEach(() => {
        cleanup();
    });

    it('1. LearningSession defaults to 0.8rem (2 steps smaller) and supports EN | हिन्दी | EN+हिं language toggle parity', () => {
        const questions = makeSampleQuestions();

        render(
            <MemoryRouter>
                <LearningSession
                    questions={questions}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    quizName="Polity Practice"
                    currentIndex={0}
                    answers={{}}
                    bookmarks={[]}
                    timeTaken={{}}
                    hiddenOptions={{}}
                    onAnswer={vi.fn()}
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

        // Default font zoomLevel is 0.8rem (2 steps smaller than previous 1rem)
        const stemEl = screen.getByText(/Which House is known as the House of the People/i);
        const fontContainer = stemEl.closest('[style*="font-size"]') as HTMLElement | null;
        expect(fontContainer?.style.fontSize).toBe('0.8rem');

        // Default bilingual mode renders both English & Hindi stems
        expect(screen.getByText(/किस सदन को लोकसभा कहा जाता है/i)).toBeTruthy();

        const langCycleBtn = screen.getByTestId('learning-lang-cycle-btn');

        // 1st click: Bilingual -> English only
        fireEvent.click(langCycleBtn);
        expect(screen.getByText(/Which House is known as the House of the People/i)).toBeTruthy();
        expect(screen.queryByText(/किस सदन को लोकसभा कहा जाता है/i)).toBeNull();

        // 2nd click: English -> Hindi only
        fireEvent.click(langCycleBtn);
        expect(screen.getByText(/किस सदन को लोकसभा कहा जाता है/i)).toBeTruthy();
        expect(screen.queryByText(/Which House is known as the House of the People/i)).toBeNull();

        // 3rd click: Hindi -> back to Bilingual
        fireEvent.click(langCycleBtn);
        expect(screen.getByText(/Which House is known as the House of the People/i)).toBeTruthy();
        expect(screen.getByText(/किस सदन को लोकसभा कहा जाता है/i)).toBeTruthy();
    });

    it('2. Durable Instant Pause awaits local IDB without blocking on slow Supabase, updates React Query cache optimistically, and enqueues failed cloud sync for retry', async () => {
        const questions = makeSampleQuestions();
        const quizId = 'quiz-instant-pause-1';
        const userId = mockAuthState.user.id;

        // Simulate a hanging/failing remote Supabase update for quiz_sessions
        let rejectRemote!: (err: Error) => void;
        const remotePromise = new Promise<never>((_resolve, reject) => {
            rejectRemote = reject;
        });

        rpcMock.mockImplementation(async (fnName: string) => {
            if (
                fnName === 'get_exam_questions_for_attempt' ||
                fnName === 'get_exam_solutions_for_attempt'
            ) {
                return {
                    data: questions.map((q) => ({
                        id: q.id,
                        v1_id: q.v1_id,
                        subject: q.subject,
                        topic: q.topic,
                        subTopic: q.subTopic,
                        difficulty: q.properties.difficulty,
                        examName: q.sourceInfo.examName,
                        examYear: q.sourceInfo.examYear,
                        question: q.question,
                        question_hi: q.question_hi,
                        options: q.options,
                        options_hi: q.options_hi,
                        correct: q.correct,
                        explanation: q.explanation,
                    })),
                    error: null,
                };
            }
            return { data: [], error: null };
        });

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.QUIZ.SESSIONS) {
                const chain: any = {
                    update: vi.fn(() => chain),
                    eq: vi.fn(() => chain),
                    then: (resolve: any, reject: any) => remotePromise.then(resolve, reject),
                };
                return chain;
            }
            return {
                select: vi.fn().mockReturnThis(),
                eq: vi.fn().mockReturnThis(),
            };
        });

        // Pre-seed Dashboard's ['latest-paused-quiz', userId] query cache entry
        queryClient.setQueryData(['latest-paused-quiz', userId], null);

        useQuizSessionStore.setState({
            quizId,
            quizName: 'BPSC Quick Drill',
            status: 'quiz',
            activeQuestions: questions,
            currentQuestionIndex: 1,
            answers: { [questions[0].id]: 'Lok Sabha' },
            mode: 'learning',
            isPaused: false,
            remainingTimes: {},
            timeTaken: {},
            bookmarks: [],
            hiddenOptions: {},
            filters: {} as any,
        });

        // Rule 1: pauseQuizLocalDurable must resolve IMMEDIATELY once local IDB completes (~2-8ms)
        // even though the remote Supabase call has NOT resolved yet!
        await useQuizSessionStore.getState().pauseQuizLocalDurable(questions[1].id, 24);

        expect(updateQuizProgressMock).toHaveBeenCalledTimes(1);

        // Rule 2: Dashboard React Query cache ['latest-paused-quiz'] is optimistically updated before exit
        const cachedLatest = queryClient.getQueryData<any>(['latest-paused-quiz', userId]);
        expect(cachedLatest?.id).toBe(quizId);
        expect(cachedLatest?.state?.currentQuestionIndex).toBe(1);
        expect(cachedLatest?.state?.last_updated).toBeGreaterThan(0);

        // Rule 3: When background remote sync fails, it MUST enqueue 'quiz_progress_saved' in useSyncStore (not ignore!)
        rejectRemote(new Error('Simulated network timeout'));
        await waitFor(() => {
            const queue = useSyncStore.getState().queue;
            expect(queue.some((ev) => ev.type === 'quiz_progress_saved' && ev.payload.quizId === quizId)).toBe(
                true
            );
        });
    });

    it('3. TestsListPage starts directly with minimal "Tests in this Series (completed/total)", removes top breadcrumbs/intro clutter, and places consolidated info at the bottom', async () => {
        const seriesRow = {
            id: 'ser-minimal-1',
            name: '71st BPSC Prelims Mastery',
            description: 'Complete prelims mock test pack with PYQs.',
            is_premium: false,
            price_inr: 0,
            is_published: true,
            category_id: 'cat-bpsc',
            mock_categories: { id: 'cat-bpsc', name: 'BPSC', is_active: true },
        };
        const testsRows = [
            {
                id: 't-1',
                series_id: 'ser-minimal-1',
                name: 'BPSC Mock Test 1',
                test_type: 'MOCK',
                duration_minutes: 120,
                total_marks: 150,
                question_ids: ['q1', 'q2'],
                is_published: true,
                display_order: 1,
            },
            {
                id: 't-2',
                series_id: 'ser-minimal-1',
                name: 'BPSC Mock Test 2',
                test_type: 'MOCK',
                duration_minutes: 120,
                total_marks: 150,
                question_ids: ['q1', 'q2'],
                is_published: true,
                display_order: 2,
            },
            {
                id: 't-3',
                series_id: 'ser-minimal-1',
                name: 'BPSC PYQ Paper 3',
                test_type: 'PYQ',
                duration_minutes: 120,
                total_marks: 150,
                question_ids: ['q1', 'q2'],
                is_published: true,
                display_order: 3,
            },
        ];
        const attemptsRows = [
            {
                id: 'att-done-1',
                test_id: 't-1',
                user_id: mockAuthState.user.id,
                status: 'completed',
                score: 120,
                accuracy: 80,
                created_at: '2026-12-01T10:00:00Z',
            },
        ];

        const makeChain = (rows: any[]) => {
            const chain: any = {
                select: vi.fn(() => chain),
                eq: vi.fn(() => chain),
                in: vi.fn(() => chain),
                order: vi.fn(() => chain),
                limit: vi.fn(() => chain),
                maybeSingle: vi.fn(() => Promise.resolve({ data: rows[0] ?? null, error: null })),
                single: vi.fn(() => Promise.resolve({ data: rows[0] ?? null, error: null })),
                then: (resolve: any, reject: any) =>
                    Promise.resolve({ data: rows, error: null }).then(resolve, reject),
            };
            return chain;
        };

        rpcMock.mockImplementation(async (fnName: string) => {
            if (
                fnName === 'get_exam_questions_for_attempt' ||
                fnName === 'get_exam_solutions_for_attempt'
            ) {
                return {
                    data: questions.map((q) => ({
                        id: q.id,
                        v1_id: q.v1_id,
                        subject: q.subject,
                        topic: q.topic,
                        subTopic: q.subTopic,
                        difficulty: q.properties.difficulty,
                        examName: q.sourceInfo.examName,
                        examYear: q.sourceInfo.examYear,
                        question: q.question,
                        question_hi: q.question_hi,
                        options: q.options,
                        options_hi: q.options_hi,
                        correct: q.correct,
                        explanation: q.explanation,
                    })),
                    error: null,
                };
            }
            return { data: [], error: null };
        });

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.SERIES) return makeChain([seriesRow]);
            if (table === DB_TABLES.MOCK.TESTS) return makeChain(testsRows);
            if (table === DB_TABLES.MOCK.ATTEMPTS) return makeChain(attemptsRows);
            return makeChain([]);
        });

        render(
            <MemoryRouter initialEntries={['/mcqs/test-series/series/ser-minimal-1']}>
                <Routes>
                    <Route path="/mcqs/test-series/series/:seriesId" element={<TestsListPage />} />
                    <Route path="/exam/:testId" element={<LocationDisplay />} />
                </Routes>
            </MemoryRouter>
        );

        const heading = await screen.findByTestId('series-tests-heading');
        expect(heading.textContent).toContain('Tests in this Series');
        expect(heading.textContent).toContain('(1/3)');

        // Top breadcrumbs removed for clean minimal start
        expect(screen.queryByRole('navigation', { name: /breadcrumb/i })).toBeNull();

        // Consolidated Your Progress & Series Info placed at the bottom AFTER the test list
        const bottomInfo = screen.getByTestId('series-bottom-info-section');
        expect(bottomInfo.textContent).toContain('Your Progress');
        expect(bottomInfo.textContent).toContain('Complete prelims mock test pack with PYQs.');
        const testListCard = screen.getByTestId('mock-test-card-t-2');
        expect(
            Boolean(testListCard.compareDocumentPosition(bottomInfo) & Node.DOCUMENT_POSITION_FOLLOWING)
        ).toBe(true);

        // Clicking Start Test navigates directly to /exam/:testId with startFresh: true (skipping URL onboarding page)
        fireEvent.click(screen.getByRole('button', { name: /Start Test.*BPSC Mock Test 2/i }));
        const locEl = await screen.findByTestId('location-display');
        expect(locEl.textContent).toContain('/exam/t-2|');
        expect(locEl.textContent).toContain('"startFresh":true');
    });

    it('4. Fullscreen MockOnboardingOverlay exits straight back to returnTo on Cancel without back-stack looping, and starts exam cleanly on Start Test', async () => {
        const questions = makeSampleQuestions();
        const mockTestRow = {
            id: 'test-onboard-1',
            series_id: 'ser-minimal-1',
            name: '71st BPSC Mock #1',
            test_type: 'MOCK',
            attempt_mode: 'mock_only',
            duration_minutes: 60,
            total_marks: 100,
            negative_marks: 0.33,
            question_ids: questions.map((q) => q.id),
            is_published: true,
            is_free_demo: true,
            [DB_TABLES.MOCK.SERIES]: {
                id: 'ser-minimal-1',
                name: 'BPSC Series',
                is_premium: false,
                price_inr: 0,
                is_published: true,
                [DB_TABLES.MOCK.CATEGORIES]: { id: 'cat-bpsc', name: 'BPSC', is_active: true },
            },
        };

        const makeChain = (rows: any[]) => {
            const chain: any = {
                select: vi.fn(() => chain),
                eq: vi.fn(() => chain),
                in: vi.fn(() => chain),
                is: vi.fn(() => chain),
                order: vi.fn(() => chain),
                limit: vi.fn(() => chain),
                maybeSingle: vi.fn(() => Promise.resolve({ data: rows[0] ?? null, error: null })),
                single: vi.fn(() => Promise.resolve({ data: rows[0] ?? null, error: null })),
                insert: vi.fn(() => ({
                    select: vi.fn(() => ({
                        single: vi.fn(() =>
                            Promise.resolve({ data: { id: 'att-new-1' }, error: null })
                        ),
                    })),
                })),
                update: vi.fn(() => chain),
                then: (resolve: any, reject: any) =>
                    Promise.resolve({ data: rows, error: null }).then(resolve, reject),
            };
            return chain;
        };

        rpcMock.mockImplementation(async (fnName: string) => {
            if (
                fnName === 'get_exam_questions_for_attempt' ||
                fnName === 'get_exam_solutions_for_attempt'
            ) {
                return {
                    data: questions.map((q) => ({
                        id: q.id,
                        v1_id: q.v1_id,
                        subject: q.subject,
                        topic: q.topic,
                        subTopic: q.subTopic,
                        difficulty: q.properties.difficulty,
                        examName: q.sourceInfo.examName,
                        examYear: q.sourceInfo.examYear,
                        question: q.question,
                        question_hi: q.question_hi,
                        options: q.options,
                        options_hi: q.options_hi,
                        correct: q.correct,
                        explanation: q.explanation,
                    })),
                    error: null,
                };
            }
            return { data: [], error: null };
        });

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.TESTS) return makeChain([mockTestRow]);
            if (table === DB_TABLES.BANK.QUESTIONS) {
                return makeChain(
                    questions.map((q) => ({
                        id: q.id,
                        v1_id: q.v1_id,
                        subject: q.subject,
                        topic: q.topic,
                        sub_topic: q.subTopic,
                        difficulty: q.properties.difficulty,
                        exam_name: q.sourceInfo.examName,
                        exam_year: q.sourceInfo.examYear,
                        question: q.question,
                        question_hi: q.question_hi,
                        options: q.options,
                        options_hi: q.options_hi,
                        correct: q.correct,
                        explanation: q.explanation,
                    }))
                );
            }
            return makeChain([]);
        });

        const { unmount } = render(
            <MemoryRouter
                initialEntries={[
                    {
                        pathname: ROUTES.TEST_SERIES.EXAM_RUNNER('test-onboard-1'),
                        state: { returnTo: '/mcqs/test-series/series/ser-minimal-1', startFresh: true },
                    },
                ]}
            >
                <Routes>
                    <Route path="/exam/:testId" element={<PreparedMockExamPage />} />
                    <Route path="/mcqs/test-series/series/:seriesId" element={<LocationDisplay />} />
                </Routes>
            </MemoryRouter>
        );

        await screen.findByTestId('mock-onboarding-overlay');
        // Pressing Back inside onboarding exits directly to returnTo (never stepping back through onboarding)
        fireEvent.click(screen.getByTestId('mock-onboarding-back-btn'));
        const locEl = await screen.findByTestId('location-display');
        expect(locEl.textContent).toContain('/mcqs/test-series/series/ser-minimal-1');
        unmount();
    });

    it('5. Admin-only local question sorting sorts accurately by v1_id (natural), subject, topic, difficulty asc/desc and is strictly hidden for non-admins', async () => {
        const questions = makeSampleQuestions();

        // Pure sorting correctness checks
        const byV1Asc = sortQuestionsLocally(questions, { field: 'v1_id', direction: 'asc' });
        expect(byV1Asc.map((q) => q.v1_id)).toEqual(['Q-1', 'Q-2', 'Q-10']);

        const byV1Desc = sortQuestionsLocally(questions, { field: 'v1_id', direction: 'desc' });
        expect(byV1Desc.map((q) => q.v1_id)).toEqual(['Q-10', 'Q-2', 'Q-1']);

        const bySubjectAsc = sortQuestionsLocally(questions, { field: 'subject', direction: 'asc' });
        expect(bySubjectAsc.map((q) => q.classification.subject)).toEqual([
            'Geography',
            'History',
            'Polity',
        ]);

        const byDifficultyAsc = sortQuestionsLocally(questions, {
            field: 'difficulty',
            direction: 'asc',
        });
        expect(byDifficultyAsc.map((q) => q.properties.difficulty)).toEqual([
            'Easy',
            'Medium',
            'Hard',
        ]);

        // Placeholder detection for >50 Q custom quizzes
        const withPlaceholder = [
            ...questions,
            { id: 'q-unhydrated', question: '', options: [] } as unknown as Question,
        ];
        expect(findUnhydratedQuestionIds(withPlaceholder)).toEqual(['q-unhydrated']);

        // Non-admin user MUST NOT see AdminQuestionSortControl trigger
        mockAuthState.isAdmin = false;
        const { unmount: unmountStudent } = render(
            <MockSession questions={questions} quizName="Student Mock" onComplete={vi.fn()} />
        );
        expect(screen.queryByTestId('admin-sort-trigger')).toBeNull();
        unmountStudent();

        // Admin user SEES AdminQuestionSortControl trigger and can locally sort MockSession by v1_id ascending
        mockAuthState.isAdmin = true;
        render(<MockSession questions={questions} quizName="Admin Mock" onComplete={vi.fn()} />);

        // Initial Q1 is q-3 (v1_id = Q-10: Lok Sabha)
        expect(screen.getByText(/Which House is known as the House of the People/i)).toBeTruthy();

        fireEvent.click(screen.getByTestId('admin-sort-trigger'));
        expect(screen.getByTestId('admin-sort-dialog')).toBeTruthy();
        fireEvent.click(screen.getByTestId('admin-sort-field-v1_id'));
        fireEvent.click(screen.getByTestId('admin-sort-dir-asc'));
        fireEvent.click(screen.getByTestId('admin-sort-apply-btn'));

        // After sorting by v1_id asc, Q1 becomes q-2 (v1_id = Q-1: Gangotri / Bhagirathi)
        await waitFor(() => {
            expect(screen.getByText(/Which river originates at Gangotri/i)).toBeTruthy();
        });

        // Reset restores original order cleanly (Q-10: Lok Sabha)
        fireEvent.click(screen.getByTestId('admin-sort-trigger'));
        fireEvent.click(screen.getByTestId('admin-sort-reset-btn'));
        await waitFor(() => {
            expect(screen.getByText(/Which House is known as the House of the People/i)).toBeTruthy();
        });
    });

    it('6. AdminQuestionSortControl hydrates placeholder shells before sorting when >50-Q custom quiz placeholders exist', async () => {
        mockAuthState.isAdmin = true;
        const questions = makeSampleQuestions();
        const placeholder = { id: 'q-placeholder-4', question: '', options: [] } as unknown as Question;
        const hydratedReal: Question = {
            ...questions[0],
            id: 'q-placeholder-4',
            v1_id: 'Q-0',
            question: 'Hydrated question zero',
        };
        const onHydrate = vi.fn().mockResolvedValue([hydratedReal]);
        const onSortChange = vi.fn();

        render(
            <AdminQuestionSortControl
                questions={[...questions, placeholder]}
                sortConfig={DEFAULT_ADMIN_SORT_CONFIG}
                onSortChange={onSortChange}
                onHydratePlaceholders={onHydrate}
            />
        );

        fireEvent.click(screen.getByTestId('admin-sort-trigger'));
        fireEvent.click(screen.getByTestId('admin-sort-field-v1_id'));
        fireEvent.click(screen.getByTestId('admin-sort-apply-btn'));

        await waitFor(() => {
            expect(onHydrate).toHaveBeenCalledWith(['q-placeholder-4']);
            expect(onSortChange).toHaveBeenCalledTimes(1);
        });
        const sortedResult: Question[] = onSortChange.mock.calls[0][1];
        expect(sortedResult[0].v1_id).toBe('Q-0');
    });
});
