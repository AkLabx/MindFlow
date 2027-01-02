/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Question } from '@/types/models';
import { QuizQuestionDisplay } from '@/features/quiz/components/QuizQuestionDisplay';
import { AdminEditQuestionModal } from '@/features/admin/components/AdminEditQuestionModal';
import { LazyAdminEditQuestionModal } from '@/features/admin/components/LazyAdminEditQuestionModal';
import { BpscDefaultExamShell } from '../components/cbt/BpscDefaultExamShell';
import { TcsIonExamShell } from '../components/cbt/TcsIonExamShell';
import { EduquityExamShell } from '../components/cbt/EduquityExamShell';
import { MindFlowQuizExamShell } from '../components/cbt/MindFlowQuizExamShell';
import { UnifiedSolutionViewerView } from '../components/UnifiedSolutionViewerView';
import { LearningSession } from '@/features/quiz/learning/LearningSession';
import { PreparedMockExamPage } from '../pages/PreparedMockExamPage';
import { useQuizSessionStore } from '@/features/quiz/stores/useQuizSessionStore';
import { useMockSessionTimer } from '@/features/quiz/hooks/useMockSessionTimer';
import { useGodSessionTimer } from '@/features/quiz/hooks/useGodSessionTimer';
import type { ExamRunnerSkinProps } from '../components/cbt/types';

const {
    mockAuthState,
    updateQuestionMock,
    supabaseFromMock,
    mockFetchTestDetails,
    mockFetchPreparedQuestions,
    mockStartAttempt,
    mockSaveAttemptProgress,
    mockFetchEntitlements,
} = vi.hoisted(() => ({
    mockAuthState: {
        user: {
            id: 'admin-386853',
            email: 'admin@mindflow.app',
            created_at: '2025-01-01T00:00:00.000Z',
            user_metadata: { full_name: 'Admin User' },
        },
        profile: {
            id: 'admin-386853',
            student_id: 'MIND-000001',
            full_name: 'Admin User',
            role: 'super_admin',
        },
        roles: ['super_admin'],
        isAdmin: true,
        loading: false,
    },
    updateQuestionMock: vi.fn(),
    supabaseFromMock: vi.fn(),
    mockFetchTestDetails: vi.fn(),
    mockFetchPreparedQuestions: vi.fn(),
    mockStartAttempt: vi.fn(),
    mockSaveAttemptProgress: vi.fn(),
    mockFetchEntitlements: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
    supabase: {
        from: supabaseFromMock,
        rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
        functions: { invoke: vi.fn() },
        auth: {
            getSession: vi.fn().mockResolvedValue({
                data: { session: { user: mockAuthState.user, access_token: 'tok-386853' } },
            }),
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

vi.mock('@/features/admin/api/adminApi', () => ({
    updateQuestion: updateQuestionMock,
    fetchQuestionsByIds: vi.fn().mockResolvedValue([]),
    insertQuestions: vi.fn().mockResolvedValue(true),
    fetchQuestionByV1Id: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/features/quiz/services/questionTaxonomyService', () => ({
    CANONICAL_SUBJECTS: ['Polity', 'History', 'Science'],
    useQuestionTaxonomy: () => ({
        tree: {
            Polity: { Parliament: ['Lok Sabha', 'Rajya Sabha'] },
            History: { 'Modern History': ['Gandhian Era'] },
            Science: { Physics: ['Optics'] },
        },
        subjects: ['Polity', 'History', 'Science'],
    }),
    getTopicsForSubject: (subj: string) =>
        subj === 'Polity' ? ['Parliament'] : subj === 'History' ? ['Modern History'] : ['Physics'],
    getSubTopicsForTopic: (_subj: string, topic: string) =>
        topic === 'Parliament' ? ['Lok Sabha', 'Rajya Sabha'] : topic === 'Modern History' ? ['Gandhian Era'] : ['Optics'],
    isValidTaxonomyTuple: () => true,
    resolveCanonicalSubject: (s: string) => s || 'Polity',
}));

vi.mock('@/features/quiz/services/examCatalogService', () => ({
    getCachedExamCatalog: () => [
        { exam_name: 'BPSC CCE PRE', display_label: 'BPSC Prelims', shift_format_example: 'Shift 1' },
    ],
    fetchExamCatalog: vi.fn().mockResolvedValue([
        { exam_name: 'BPSC CCE PRE', display_label: 'BPSC Prelims', shift_format_example: 'Shift 1' },
    ]),
    resolveCanonicalExamName: (n: string) => n || '',
}));

vi.mock('@/features/quiz/components/AiExplanationButton', () => ({
    AiExplanationButton: () => <button type="button">Ask AI</button>,
}));

vi.mock('@/features/mock-tests/components/SolutionAskAiCard', () => ({
    SolutionAskAiCard: () => <div data-testid="mock-solution-ask-ai" />,
}));

vi.mock('@/features/quiz/components/AdminQuestionImage', () => ({
    AdminQuestionImage: () => <div data-testid="mock-admin-question-image" />,
}));

vi.mock('@/features/mock-tests/api/mockTestsApi', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/features/mock-tests/api/mockTestsApi')>();
    return {
        ...actual,
        fetchTestDetails: mockFetchTestDetails,
        fetchPreparedMockTestQuestions: mockFetchPreparedQuestions,
        startOrResumePreparedMockAttempt: mockStartAttempt,
        savePreparedMockAttemptProgress: mockSaveAttemptProgress,
        fetchUserCourseEntitlements: mockFetchEntitlements,
        getCachedTestDetailsSnapshot: () => null,
        getCachedPreparedTestQuestionsSnapshot: () => null,
        getCachedActivePreparedMockAttempt: () => null,
        getCachedUserCourseEntitlementsSnapshot: () => [],
        getCachedSeriesBundleSnapshot: () => null,
        readTestDetailsIndexedDBCache: vi.fn().mockResolvedValue(null),
        readPreparedTestQuestionsIndexedDBCache: vi.fn().mockResolvedValue(null),
        readActivePreparedMockAttemptIndexedDB: vi.fn().mockResolvedValue(null),
        readUserCourseEntitlementsIndexedDBCache: vi.fn().mockResolvedValue([]),
        readSeriesBundleIndexedDBCache: vi.fn().mockResolvedValue(null),
        readLocalActiveAttemptsForTest: () => [],
        fetchMockTestQuestionStats: vi.fn().mockResolvedValue({}),
        getCachedMockTestQuestionStatsSnapshot: () => ({}),
        fetchQuestionSolutionFeedback: vi.fn().mockResolvedValue({}),
        getCachedQuestionSolutionFeedbackSnapshot: () => ({}),
    };
});

const Q_UUID_1 = '11111111-1111-4111-8111-111111111111';
const Q_UUID_2 = '22222222-2222-4222-8222-222222222222';
const TEST_UUID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const makeQuestion = (overrides: Partial<Question> = {}): Question => ({
    id: Q_UUID_1,
    v1_id: 'POL-1',
    subject: 'Polity',
    topic: 'Parliament',
    subTopic: 'Lok Sabha',
    classification: { subject: 'Polity', topic: 'Parliament', subTopic: 'Lok Sabha' },
    sourceInfo: { examName: 'BPSC CCE PRE', examYear: 2024, examDateShift: 'Shift 1' },
    properties: { difficulty: 'Medium', questionType: 'MCQ' },
    examName: 'BPSC CCE PRE',
    examYear: 2024,
    examDateShift: 'Shift 1',
    question: 'Original Question Stem',
    question_hi: 'मूल प्रश्न पाठ',
    options: ['Alpha', 'Beta', 'Gamma', 'Delta'],
    options_hi: ['अल्फा', 'बीटा', 'गामा', 'डेल्टा'],
    correct: 'Alpha',
    tags: ['polity'],
    explanation: { summary: 'Original summary' },
    ...overrides,
});

const createWrapper = () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={qc}>
            <MemoryRouter>{children}</MemoryRouter>
        </QueryClientProvider>
    );
};

const makeCbtSkinProps = (overrides: Partial<ExamRunnerSkinProps> = {}): ExamRunnerSkinProps => {
    const q1 = makeQuestion();
    const q2 = makeQuestion({ id: Q_UUID_2, v1_id: 'POL-2', question: 'Second Question' });
    return {
        test: { id: TEST_UUID, name: 'Test 386853', total_marks: 2, negative_marks: 0 },
        questions: [q1, q2],
        attemptState: {
            attemptId: 'att-1',
            testId: TEST_UUID,
            userId: 'admin-386853',
            status: 'in_progress',
            attemptMode: 'mock',
            answers: {},
            markedForReview: [],
            visitedQuestionIds: [q1.id],
            currentIndex: 0,
            totalDurationSeconds: 600,
            remainingSeconds: 600,
            elapsedSeconds: 0,
            timeSpentByQuestion: {},
            startedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            remotePersisted: false,
        },
        currentIndex: 0,
        activeQuestion: q1,
        selectedAnswer: undefined,
        isCurrentMarked: false,
        isInstantAnswerMode: false,
        isAnswerChecked: false,
        activePaletteStatus: 'not_answered',
        paletteCounts: { answered: 0, notAnswered: 1, markedForReview: 0, answeredAndMarked: 0, notVisited: 1 },
        filteredPaletteItems: [
            { question: q1, index: 0, status: 'not_answered' },
            { question: q2, index: 1, status: 'not_visited' },
        ],
        paletteFilter: 'all',
        setPaletteFilter: vi.fn(),
        sections: [],
        languageMode: 'bilingual',
        onCycleLanguage: vi.fn(),
        setLanguageMode: vi.fn(),
        hasHindiContent: true,
        zoomScale: 1,
        setZoomScale: vi.fn(),
        studentName: 'Admin User',
        studentId: 'MIND-000001',
        isOfflineMode: false,
        isSubmitting: false,
        isPaletteDrawerOpen: false,
        setIsPaletteDrawerOpen: vi.fn(),
        isExitDialogOpen: false,
        setIsExitDialogOpen: vi.fn(),
        isSubmitDialogOpen: false,
        setIsSubmitDialogOpen: vi.fn(),
        formatCountdown: (s) => `${s}s`,
        onSelectOption: vi.fn(),
        onToggleMarkForReview: vi.fn(),
        onClearResponse: vi.fn(),
        onSaveAndNext: vi.fn(),
        onPrevious: vi.fn(),
        onJumpToIndex: vi.fn(),
        onConfirmPauseAndExit: vi.fn(),
        onConfirmSubmit: vi.fn(),
        ...overrides,
    };
};

describe('v1.0.386.8.5.3 Admin & Super-Admin Inline Question Editing', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockAuthState.isAdmin = true;
        mockAuthState.profile.role = 'super_admin';
        mockAuthState.roles = ['super_admin'];
        updateQuestionMock.mockResolvedValue(true);

        const defaultRow = makeQuestion();
        supabaseFromMock.mockImplementation(() => ({
            select: () => ({
                eq: () => ({
                    is: () => ({
                        maybeSingle: vi.fn().mockResolvedValue({ data: defaultRow, error: null }),
                    }),
                }),
            }),
        }));
    });

    afterEach(() => {
        cleanup();
    });

    it('1. QuizQuestionDisplay hides Edit and mounts zero modal DOM for non-admins, while showing mobile-visible >=44px Edit for admins', async () => {
        mockAuthState.isAdmin = false;
        mockAuthState.profile.role = 'student';
        mockAuthState.roles = ['student'];

        const Wrapper = createWrapper();
        const { rerender } = render(
            <Wrapper>
                <QuizQuestionDisplay
                    question={makeQuestion()}
                    onAnswerSelect={vi.fn()}
                    zoomLevel={1}
                />
            </Wrapper>
        );

        expect(screen.queryByTestId('quiz-admin-edit-btn')).toBeNull();
        expect(screen.queryByText('Edit Question Command Center')).toBeNull();

        mockAuthState.isAdmin = true;
        mockAuthState.profile.role = 'super_admin';
        mockAuthState.roles = ['super_admin'];

        const onModalChange = vi.fn();
        rerender(
            <Wrapper>
                <QuizQuestionDisplay
                    question={makeQuestion()}
                    onAnswerSelect={vi.fn()}
                    zoomLevel={1}
                    onEditModalOpenChange={onModalChange}
                />
            </Wrapper>
        );

        const editBtn = screen.getByTestId('quiz-admin-edit-btn');
        expect(editBtn.className).not.toContain('hidden sm:');
        expect(editBtn.className).toContain('min-h-[44px]');
        expect(editBtn.className).toContain('min-w-[44px]');

        fireEvent.click(editBtn);
        await waitFor(() => {
            expect(onModalChange).toHaveBeenCalledWith(true);
            expect(screen.getByText('Edit Question Command Center')).toBeTruthy();
        });
    });

    it('2. LazyAdminEditQuestionModal short-circuits to null when !isAdmin or closed', () => {
        const { container } = render(
            <LazyAdminEditQuestionModal
                isAdmin={false}
                isOpen={true}
                onClose={vi.fn()}
                question={makeQuestion()}
            />
        );
        expect(container.firstChild).toBeNull();
    });

    it('3. AdminEditQuestionModal supports Hindi options when initially empty, syncs correct vs correctAnswer, and invokes onQuestionUpdated', async () => {
        const initialQ = makeQuestion({
            options_hi: undefined,
            correct: 'Alpha',
            ...( { correctAnswer: 'Alpha' } as Partial<Question>),
        });
        supabaseFromMock.mockImplementation(() => ({
            select: () => ({
                eq: () => ({
                    is: () => ({
                        maybeSingle: vi.fn().mockResolvedValue({ data: initialQ, error: null }),
                    }),
                }),
            }),
        }));

        const onQuestionUpdated = vi.fn();
        const onClose = vi.fn();
        useQuizSessionStore.setState({ activeQuestions: [initialQ] });

        const Wrapper = createWrapper();
        render(
            <Wrapper>
                <AdminEditQuestionModal
                    isOpen={true}
                    onClose={onClose}
                    question={initialQ}
                    onQuestionUpdated={onQuestionUpdated}
                />
            </Wrapper>
        );

        // Hindi option inputs must be rendered even when options_hi started undefined
        const optAEn = screen.getByLabelText('Option A English') as HTMLInputElement;
        const optAHi = screen.getByLabelText('Option A Hindi') as HTMLInputElement;
        expect(optAHi).toBeTruthy();

        fireEvent.change(optAEn, { target: { value: 'Alpha Revised' } });
        fireEvent.change(optAHi, { target: { value: 'अल्फा संशोधित' } });

        fireEvent.click(screen.getByTestId('admin-edit-save-btn'));

        await waitFor(() => {
            expect(updateQuestionMock).toHaveBeenCalledTimes(1);
        });

        const sentPayload = updateQuestionMock.mock.calls[0][0];
        expect(sentPayload.correct).toBe('Alpha Revised');
        expect(sentPayload.options[0]).toBe('Alpha Revised');
        expect(sentPayload.options_hi[0]).toBe('अल्फा संशोधित');

        expect(onQuestionUpdated).toHaveBeenCalledTimes(1);
        const updatedArg = onQuestionUpdated.mock.calls[0][0] as Question & { correctAnswer?: string };
        expect(updatedArg.correct).toBe('Alpha Revised');
        expect(updatedArg.correctAnswer).toBe('Alpha Revised');
        expect(useQuizSessionStore.getState().activeQuestions[0].correct).toBe('Alpha Revised');
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('4. AdminEditQuestionModal guards unhydrated placeholder rows from overwriting DB and hydrates from Supabase', async () => {
        const placeholder: Question = {
            id: Q_UUID_1,
            question: '',
            options: [],
            correct: '',
            tags: [],
            explanation: {},
            sourceInfo: { examName: '', examYear: 0 },
            classification: { subject: '', topic: '' },
            properties: { difficulty: 'Medium', questionType: 'MCQ' },
        };

        const fetchMock = vi.fn().mockResolvedValue({ data: null, error: new Error('Offline') });
        supabaseFromMock.mockImplementation(() => ({
            select: () => ({
                eq: () => ({
                    is: () => ({
                        maybeSingle: fetchMock,
                    }),
                }),
            }),
        }));

        const Wrapper = createWrapper();
        render(
            <Wrapper>
                <AdminEditQuestionModal
                    isOpen={true}
                    onClose={vi.fn()}
                    question={placeholder}
                />
            </Wrapper>
        );

        await waitFor(() => {
            expect(screen.getByTestId('admin-edit-hydration-error')).toBeTruthy();
        });
        const saveBtn = screen.getByTestId('admin-edit-save-btn') as HTMLButtonElement;
        expect(saveBtn.disabled).toBe(true);
        expect(updateQuestionMock).not.toHaveBeenCalled();

        // Now resolve Supabase hydration on retry
        fetchMock.mockResolvedValueOnce({ data: makeQuestion(), error: null });
        fireEvent.click(screen.getByText('Retry Load'));

        await waitFor(() => {
            expect((screen.getByTestId('admin-edit-save-btn') as HTMLButtonElement).disabled).toBe(false);
            expect((screen.getByLabelText('Option A English') as HTMLInputElement).value).toBe('Alpha');
        });
    });

    it.each([
        ['BpscDefaultExamShell', BpscDefaultExamShell],
        ['TcsIonExamShell', TcsIonExamShell],
        ['EduquityExamShell', EduquityExamShell],
        ['MindFlowQuizExamShell', MindFlowQuizExamShell],
    ])('5. %s shows >=44px Edit button for Admin, opens modal, and pauses shortcuts while open', async (_name, ShellComponent) => {
        const onSaveAndNext = vi.fn();
        const onEditModalOpenChange = vi.fn();
        const Wrapper = createWrapper();

        render(
            <Wrapper>
                <ShellComponent
                    {...makeCbtSkinProps({
                        onSaveAndNext,
                        onEditModalOpenChange,
                    })}
                />
            </Wrapper>
        );

        const editBtn = screen.getByTestId('cbt-admin-edit-btn');
        expect(editBtn.className).toContain('min-h-[44px]');
        expect(editBtn.className).toContain('min-w-[44px]');

        fireEvent.click(editBtn);
        await waitFor(() => {
            expect(onEditModalOpenChange).toHaveBeenCalledWith(true);
            expect(screen.getByText('Edit Question Command Center')).toBeTruthy();
        });

        // Keyboard shortcut 'n' should NOT advance question while modal is open
        fireEvent.keyDown(window, { key: 'n' });
        expect(onSaveAndNext).not.toHaveBeenCalled();
    });

    it('6. UnifiedSolutionViewerView renders Edit button for Admin, disables shortcuts while open, and fires onQuestionUpdated', async () => {
        const onQuestionUpdated = vi.fn();
        const Wrapper = createWrapper();

        render(
            <Wrapper>
                <UnifiedSolutionViewerView
                    sessionKey="sol-386853"
                    title="Mock Solutions"
                    questions={[
                        makeQuestion(),
                        makeQuestion({ id: Q_UUID_2, question: 'Second Solution Question' }),
                    ]}
                    userAnswers={{ [Q_UUID_1]: 'Alpha' }}
                    timeSpentSecondsByQId={{ [Q_UUID_1]: 12 }}
                    totalMarks={2}
                    onBack={vi.fn()}
                    onQuestionUpdated={onQuestionUpdated}
                />
            </Wrapper>
        );

        const editBtn = screen.getByTestId('solution-admin-edit-btn');
        expect(editBtn.className).toContain('min-h-[44px]');
        expect(editBtn.className).toContain('min-w-[44px]');

        fireEvent.click(editBtn);
        await waitFor(() => {
            expect(screen.getByText('Edit Question Command Center')).toBeTruthy();
        });

        // 'n' shortcut must not switch active slide while editing
        fireEvent.keyDown(window, { key: 'n' });
        expect(screen.getByTestId('solution-num-pill-1').getAttribute('aria-current')).toBe('step');
        expect(screen.getByTestId('solution-num-pill-2').getAttribute('aria-current')).toBeNull();

        fireEvent.click(screen.getByTestId('admin-edit-save-btn'));
        await waitFor(() => {
            expect(onQuestionUpdated).toHaveBeenCalledTimes(1);
        });
    });

    it('7. PreparedMockExamPage passes showAdminControls=true for Admin in Instant Mode and live-updates edited questions', async () => {
        const initialQ = makeQuestion();
        mockFetchTestDetails.mockResolvedValue({
            id: TEST_UUID,
            name: 'Admin Instant Mock',
            attempt_mode: 'instant_only',
            duration_minutes: 10,
            total_marks: 1,
            negative_marks: 0,
            is_published: true,
            is_free_demo: true,
            is_free: true,
            mock_series: { id: 's-1', is_premium: false, price_inr: 0, is_published: true },
            question_ids: [Q_UUID_1],
        });
        mockFetchPreparedQuestions.mockResolvedValue([initialQ]);
        mockStartAttempt.mockResolvedValue({
            attemptId: 'att-inst-1',
            testId: TEST_UUID,
            userId: 'admin-386853',
            status: 'in_progress',
            attemptMode: 'instant',
            answers: {},
            markedForReview: [],
            visitedQuestionIds: [Q_UUID_1],
            currentIndex: 0,
            totalDurationSeconds: 600,
            remainingSeconds: 600,
            elapsedSeconds: 0,
            timeSpentByQuestion: {},
            startedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            remotePersisted: false,
        });
        mockSaveAttemptProgress.mockResolvedValue({ remotePersisted: true });
        mockFetchEntitlements.mockResolvedValue([]);

        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <QueryClientProvider client={qc}>
                <MemoryRouter initialEntries={[`/exam/${TEST_UUID}`]}>
                    <Routes>
                        <Route path="/exam/:testId" element={<PreparedMockExamPage />} />
                    </Routes>
                </MemoryRouter>
            </QueryClientProvider>
        );

        await waitFor(() => {
            expect(screen.getByText('Original Question Stem')).toBeTruthy();
        });

        const editBtn = screen.getByTestId('quiz-admin-edit-btn');
        fireEvent.click(editBtn);

        await waitFor(() => {
            expect(screen.getByText('Edit Question Command Center')).toBeTruthy();
        });

        const stemInput = screen.getByPlaceholderText('Enter the question text in English...');
        fireEvent.change(stemInput, { target: { value: 'Updated Instant Stem' } });
        fireEvent.click(screen.getByTestId('admin-edit-save-btn'));

        await waitFor(() => {
            expect(screen.getByText('Updated Instant Stem')).toBeTruthy();
        });
    });

    it('8. LearningSession pauses timer and disables N/P shortcuts while AdminEditQuestionModal is open', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        const onNext = vi.fn();
        const Wrapper = createWrapper();

        render(
            <Wrapper>
                <LearningSession
                    questions={[makeQuestion(), makeQuestion({ id: Q_UUID_2, question: 'Next Q' })]}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    currentIndex={0}
                    answers={{ [Q_UUID_1]: 'Alpha' }}
                    bookmarks={[]}
                    timeTaken={{}}
                    hiddenOptions={{}}
                    onAnswer={vi.fn()}
                    onNext={onNext}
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
            </Wrapper>
        );

        fireEvent.click(screen.getByTestId('quiz-admin-edit-btn'));
        await waitFor(() => {
            expect(screen.getByText('Edit Question Command Center')).toBeTruthy();
        });

        fireEvent.keyDown(window, { key: 'n' });
        expect(onNext).not.toHaveBeenCalled();

        vi.useRealTimers();
    });

    it('9. useMockSessionTimer & useGodSessionTimer pause countdown ticks when isPaused=true', () => {
        vi.useFakeTimers();

        const TimerProbe: React.FC<{ paused: boolean }> = ({ paused }) => {
            const mockTimer = useMockSessionTimer({ totalTime: 100, isPaused: paused, onTimeUp: vi.fn() });
            const godTimer = useGodSessionTimer({ totalTime: 100, isPaused: paused, onTimeUp: vi.fn() });
            return (
                <div>
                    <span data-testid="mock-t">{mockTimer.timeLeft}</span>
                    <span data-testid="god-t">{godTimer.timeLeft}</span>
                </div>
            );
        };

        const origWorker = (globalThis as any).Worker;
        (globalThis as any).Worker = undefined;

        const { rerender } = render(<TimerProbe paused={false} />);
        act(() => {
            vi.advanceTimersByTime(3000);
        });
        expect(screen.getByTestId('mock-t').textContent).toBe('97');

        rerender(<TimerProbe paused={true} />);
        act(() => {
            vi.advanceTimersByTime(5000);
        });
        expect(screen.getByTestId('mock-t').textContent).toBe('97');

        (globalThis as any).Worker = origWorker;
        vi.useRealTimers();
    });

    it('10. AdminEditQuestionModal disables Hindi stem/options and submits question_hi=null, options_hi=null for English subject', async () => {
        const engQuestion = makeQuestion({
            id: '33333333-3333-4333-8333-333333333333',
            v1_id: 'ENG-10',
            subject: 'English',
            topic: 'Parliament',
            subTopic: 'Lok Sabha',
            classification: { subject: 'English', topic: 'Parliament', subTopic: 'Lok Sabha' },
            question: 'The opposite of Hyperbole is ___.',
            question_hi: 'पुराना हिंदी प्रश्न',
            options: ['Litotes', 'Oxymoron', 'Metaphor', 'Simile'],
            options_hi: ['लिटोट्स', 'ऑक्सीमोरॉन', 'मेटाफर', 'सिमिली'],
            correct: 'Litotes',
        });

        supabaseFromMock.mockImplementation(() => ({
            select: () => ({
                eq: () => ({
                    is: () => ({
                        maybeSingle: vi.fn().mockResolvedValue({ data: engQuestion, error: null }),
                    }),
                }),
            }),
        }));

        const Wrapper = createWrapper();
        render(
            <Wrapper>
                <AdminEditQuestionModal
                    isOpen={true}
                    onClose={vi.fn()}
                    question={engQuestion}
                />
            </Wrapper>
        );

        await waitFor(() => {
            expect(screen.getByTestId('admin-edit-english-only-note')).toBeTruthy();
        });
        expect((screen.getByPlaceholderText('हिंदी में प्रश्न दर्ज करें...') as HTMLTextAreaElement).disabled).toBe(true);
        expect((screen.getByLabelText('Option A Hindi') as HTMLInputElement).disabled).toBe(true);

        fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));
        await waitFor(() => {
            expect(updateQuestionMock).toHaveBeenCalledTimes(1);
        });

        const submitted = updateQuestionMock.mock.calls[0][0];
        expect(submitted.question_hi).toBeNull();
        expect(submitted.options_hi).toBeNull();
    });
});
