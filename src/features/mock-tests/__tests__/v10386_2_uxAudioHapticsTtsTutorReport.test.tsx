import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, renderHook, act } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { queryClient } from '@/lib/queryClient';
import type { Question } from '@/types/models';
import { LearningSession } from '@/features/quiz/learning/LearningSession';
import { QuizSettingsModal } from '@/features/quiz/components/ui/QuizSettingsModal';
import { TestTitlePopover } from '@/features/quiz/components/TestTitlePopover';
import { AiExplanationButton } from '@/features/quiz/components/AiExplanationButton';
import { BpscDefaultExamShell } from '@/features/mock-tests/components/cbt/BpscDefaultExamShell';
import { TcsIonExamShell } from '@/features/mock-tests/components/cbt/TcsIonExamShell';
import { EduquityExamShell } from '@/features/mock-tests/components/cbt/EduquityExamShell';
import { isPenPaperExamContext } from '@/features/mock-tests/components/cbt/types';
import {
    prepareQuestionTextForTts,
    chunkTtsText,
} from '@/features/quiz/utils/ttsTextSanitizer';
import { formatQuestionText } from '@/features/quiz/utils/questionFormatter';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useQuizSettingsStore } from '@/features/quiz/stores/useQuizSettingsStore';
import {
    useQuizSounds,
    __resetQuizAudioContextForTests,
} from '@/features/quiz/hooks/useQuizSounds';
import { triggerHaptic } from '@/lib/haptics';

const { mockAuthState, invokeMock, submitQuestionReportMock } = vi.hoisted(() => ({
    mockAuthState: {
        user: {
            id: '22222222-2222-4222-8222-222222222222',
            email: 'student@mindflow.app',
            user_metadata: { full_name: 'Student Tester' },
        },
        profile: {
            id: '22222222-2222-4222-8222-222222222222',
            student_id: 'MIND-386200',
            full_name: 'Student Tester',
        },
        isAdmin: false,
        loading: false,
    },
    invokeMock: vi.fn(),
    submitQuestionReportMock: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
    supabase: {
        functions: {
            invoke: invokeMock,
        },
        from: vi.fn(() => ({
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({ data: null, error: null }),
        })),
        auth: {
            getSession: vi.fn().mockResolvedValue({
                data: { session: { user: mockAuthState.user, access_token: 'tok-test' } },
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

vi.mock('@/features/mock-tests/components/SolutionAskAiCard', () => ({
    SolutionAskAiCard: () => <div data-testid="mock-ask-ai-card" />,
}));

vi.mock('@/features/mock-tests/api/mockTestsApi', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/features/mock-tests/api/mockTestsApi')>();
    return {
        ...actual,
        submitQuestionReport: submitQuestionReportMock,
    };
});

const SAMPLE_QUESTION: Question = {
    id: 'q-uppsc-1',
    v1_id: 'HIS2445',
    subject: 'History',
    topic: 'Modern India',
    subTopic: 'Revolt of 1857',
    classification: { subject: 'History', topic: 'Modern India', subTopic: 'Revolt of 1857' },
    properties: { difficulty: 'Medium', questionType: 'MCQ' },
    sourceInfo: { examName: 'UP PSC PRELIMS', examYear: 2026, examDateShift: '06 Dec 2026' },
    tags: [],
    question:
        'Given below are two statements: Assertion (A): Enzymes generally act as biological catalysts. Reason (R): All enzymes are lipids.',
    question_hi:
        'नीचे दो कथन दिए गए हैं: अभिकथन (A): एंजाइम जैविक उत्प्रेरक के रूप में कार्य करते हैं। कारण (R): सभी एंजाइम लिपिड होते हैं।',
    options: [
        'Both (A) and (R) are true',
        '(A) is true but (R) is false',
        '(A) is false but (R) is true',
        'Both (A) and (R) are false',
    ],
    options_hi: [
        '(A) और (R) दोनों सही हैं',
        '(A) सही है लेकिन (R) गलत है',
        '(A) गलत है लेकिन (R) सही है',
        '(A) और (R) दोनों गलत हैं',
    ],
    correct: '(A) is true but (R) is false',
    explanation: { summary: 'Enzymes are mostly proteins, not lipids.' },
};

const makeMockCbtProps = (testOverride: Record<string, any> = {}) => ({
    test: {
        id: 'test-1',
        name: 'UP PSC Prelims 2026 Full Length Mock Test 01 (General Studies Paper I)',
        total_marks: 150,
        negative_marks: 0.33,
        ...testOverride,
    },
    questions: [SAMPLE_QUESTION],
    attemptState: {
        attemptId: 'att-1',
        testId: 'test-1',
        userId: mockAuthState.user.id,
        status: 'in_progress' as const,
        attemptMode: 'mock' as const,
        answers: {},
        markedForReview: [],
        visitedQuestionIds: [SAMPLE_QUESTION.id],
        currentIndex: 0,
        totalDurationSeconds: 3600,
        remainingSeconds: 3550,
        elapsedSeconds: 50,
        timeSpentByQuestion: {},
        startedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        remotePersisted: true,
    },
    currentIndex: 0,
    activeQuestion: SAMPLE_QUESTION,
    selectedAnswer: undefined,
    isCurrentMarked: false,
    isInstantAnswerMode: false,
    activePaletteStatus: 'not_answered' as const,
    paletteCounts: {
        answered: 0,
        notAnswered: 1,
        markedForReview: 0,
        answeredAndMarked: 0,
        notVisited: 0,
    },
    filteredPaletteItems: [
        { question: SAMPLE_QUESTION, index: 0, status: 'not_answered' as const },
    ],
    paletteFilter: 'all' as const,
    setPaletteFilter: vi.fn(),
    sections: [
        {
            id: 'section-0',
            name: 'History',
            startIndex: 0,
            indices: [0],
            totalCount: 1,
            answeredCount: 0,
            markedCount: 0,
            answeredAndMarkedCount: 0,
            notAnsweredCount: 1,
            notVisitedCount: 0,
        },
    ],
    languageMode: 'bilingual' as const,
    onCycleLanguage: vi.fn(),
    setLanguageMode: vi.fn(),
    hasHindiContent: true,
    zoomScale: 1,
    setZoomScale: vi.fn(),
    studentName: 'Student Tester',
    studentId: 'MIND-386200',
    isOfflineMode: false,
    isSubmitting: false,
    isPaletteDrawerOpen: false,
    setIsPaletteDrawerOpen: vi.fn(),
    isExitDialogOpen: false,
    setIsExitDialogOpen: vi.fn(),
    isSubmitDialogOpen: false,
    setIsSubmitDialogOpen: vi.fn(),
    formatCountdown: () => '59:10',
    onSelectOption: vi.fn(),
    onToggleMarkForReview: vi.fn(),
    onClearResponse: vi.fn(),
    onSaveAndNext: vi.fn(),
    onPrevious: vi.fn(),
    onJumpToIndex: vi.fn(),
    onConfirmPauseAndExit: vi.fn(),
    onConfirmSubmit: vi.fn(),
});

describe('v1.0.386.2 — Quiz UX, Audio/Haptics, Native TTS, Ask AI Tutor, Popover & Report', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        __resetQuizAudioContextForTests();
        mockAuthState.isAdmin = false;
        useSettingsStore.setState({
            isSoundEnabled: true,
            isHapticEnabled: true,
            learningZoomLevel: 0.8,
            cbtZoomScale: 1,
            preferredLanguageMode: 'bilingual',
        });
        useQuizSettingsStore.setState({
            isTimerEnabled: true,
            isExplanationEnabled: true,
            autoScrollToExplanation: true,
            isSoundEnabled: true,
            isHapticEnabled: true,
        });
        submitQuestionReportMock.mockResolvedValue({ id: 'rep-1', deduplicated: false });
    });

    afterEach(() => {
        cleanup();
    });

    it('1. Single-row compact Learning toolbar uses cycling language button + Bookmark icon + TestTitlePopover', () => {
        render(
            <MemoryRouter>
                <LearningSession
                    questions={[SAMPLE_QUESTION]}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    quizName="UP PSC Prelims 2026 Full Length Mock Test 01"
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
                    modeBadgeLabel="Learning Mode"
                />
            </MemoryRouter>
        );

        // Single cycling language button + Fullscreen + Bookmark all present inside single-row toolbar
        const langBtn = screen.getByTestId('learning-lang-cycle-btn');
        expect(langBtn.textContent).toContain('EN+हिं');
        expect(screen.getByTestId('learning-fullscreen-btn')).toBeTruthy();
        expect(screen.getByTestId('learning-bookmark-btn')).toBeTruthy();

        // Tap title popover to reveal full un-truncated test name
        fireEvent.click(screen.getByTestId('test-title-popover-trigger'));
        const popoverPanel = screen.getByTestId('test-title-popover-panel');
        expect(popoverPanel.textContent).toContain('UP PSC Prelims 2026 Full Length Mock Test 01');
    });

    it('2. Unifies Sound & Haptics SSOT across useSettingsStore, useQuizSettingsStore, triggerHaptic & singleton AudioContext', async () => {
        const vibrateMock = vi.fn();
        Object.defineProperty(navigator, 'vibrate', {
            configurable: true,
            writable: true,
            value: vibrateMock,
        });

        // Turning off haptics in QuizSettingsModal syncs to useSettingsStore and suppresses triggerHaptic
        useQuizSettingsStore.getState().toggleHaptics();
        expect(useSettingsStore.getState().isHapticEnabled).toBe(false);
        await triggerHaptic('medium');
        expect(vibrateMock).not.toHaveBeenCalled();

        // Turning back on fires vibration
        useSettingsStore.getState().toggleHaptics();
        expect(useQuizSettingsStore.getState().isHapticEnabled).toBe(true);
        await triggerHaptic('success');
        expect(vibrateMock).toHaveBeenCalledWith([20, 35, 25]);

        // Singleton AudioContext awaits resume() before starting oscillators
        const oscStart = vi.fn();
        const oscStop = vi.fn();
        const resumeMock = vi.fn().mockImplementation(function (this: any) {
            this.state = 'running';
            return Promise.resolve();
        });
        class MockAudioContext {
            state = 'suspended';
            currentTime = 0;
            destination = {};
            resume = resumeMock;
            createOscillator = () => ({
                type: 'sine',
                frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
                connect: vi.fn(),
                start: oscStart,
                stop: oscStop,
            });
            createGain = () => ({
                gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
                connect: vi.fn(),
            });
        }
        (window as any).AudioContext = MockAudioContext;

        const { result } = renderHook(() => useQuizSounds());
        await act(async () => {
            result.current.playCorrect();
            await Promise.resolve();
        });
        expect(resumeMock).toHaveBeenCalledTimes(1);
        expect(oscStart).toHaveBeenCalled();
    });

    it('3. TTS sanitizer strips HTML/Markdown/LaTeX cleanly and Assertion-Reason formatter injects clear line breaks', () => {
        const dirty =
            '<p>Given **Assertion (A)**: Value is $\\frac{3}{4}$ and $x^2 + 50\\%$</p><ul><li>Point 1</li></ul>';
        const cleanEn = prepareQuestionTextForTts(dirty, 'en-IN');
        expect(cleanEn).not.toContain('**');
        expect(cleanEn).not.toContain('<p>');
        expect(cleanEn).not.toContain('\\frac');
        expect(cleanEn).toContain('3 over 4');
        expect(cleanEn).toContain('percent');

        const chunks = chunkTtsText(`${cleanEn}. ${cleanEn}. ${cleanEn}.`, 120);
        expect(chunks.length).toBeGreaterThanOrEqual(2);
        expect(chunks.every((c) => c.length <= 120)).toBe(true);

        const formatted = formatQuestionText(SAMPLE_QUESTION.question);
        expect(formatted).toContain('\n\n**Assertion (A):**');
        expect(formatted).toContain('\n\n**Reason (R):**');
    });

    it('4. Hides #v1_id from students, shows it to Admins, and wires Report Question dialog in Learning & all CBT skins', async () => {
        const { rerender } = render(
            <QueryClientProvider client={queryClient}>
                <MemoryRouter>
                    <LearningSession
                        questions={[SAMPLE_QUESTION]}
                        filters={{} as any}
                        remainingTimes={{}}
                        isPaused={false}
                        quizName="UP PSC Prelims 2026"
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
            </QueryClientProvider>
        );

        // Student MUST NOT see internal #HIS2445 v1_id
        expect(screen.queryByTestId('admin-question-v1-id')).toBeNull();
        expect(screen.queryByText(/HIS2445/)).toBeNull();

        // Student sees Report Question Issue button and can open QuestionReportDialog
        fireEvent.click(screen.getByTestId('quiz-report-question-btn'));
        expect(screen.getByTestId('question-report-dialog')).toBeTruthy();

        // Admin sees #HIS2445
        mockAuthState.isAdmin = true;
        rerender(
            <QueryClientProvider client={queryClient}>
                <MemoryRouter>
                    <LearningSession
                        questions={[SAMPLE_QUESTION]}
                        filters={{} as any}
                        remainingTimes={{}}
                        isPaused={false}
                        quizName="UP PSC Prelims 2026"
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
            </QueryClientProvider>
        );
        expect(screen.getByTestId('admin-question-v1-id').textContent).toContain('HIS2445');
    });

    it('5. Option Strike-Through is enabled ONLY for BPSC/UPPSC pen-and-paper exams and NEVER for SSC CGL CBT', () => {
        expect(isPenPaperExamContext({ name: '70th BPSC Prelims Full Mock 01' })).toBe(true);
        expect(isPenPaperExamContext({ name: 'UP PSC Prelims 2026 GS-1' })).toBe(true);
        expect(isPenPaperExamContext({ name: 'SSC CGL Tier 1 Full Mock 01' })).toBe(false);
        expect(isPenPaperExamContext({ name: 'RRB NTPC Mock 01' })).toBe(false);

        // BPSC / UPPSC shell renders strike-through buttons + unanswered count on last question
        const { unmount } = render(<BpscDefaultExamShell {...makeMockCbtProps()} />);
        const strikeBtn = screen.getByTestId('option-strikethrough-btn-0');
        expect(strikeBtn).toBeTruthy();
        fireEvent.click(strikeBtn);
        expect(strikeBtn.getAttribute('aria-pressed')).toBe('true');
        expect(screen.getByTestId('cbt-save-next-btn').textContent).toContain('(1 Left)');
        expect(screen.getByTestId('quiz-report-question-btn')).toBeTruthy();
        unmount();

        // SSC CGL TCS iON shell NEVER renders strike-through buttons
        const { unmount: unmountTcs } = render(
            <TcsIonExamShell
                {...makeMockCbtProps({ name: 'SSC CGL Tier 1 Mock Test 01' })}
            />
        );
        expect(screen.queryByTestId('option-strikethrough-btn-0')).toBeNull();
        expect(screen.getByTestId('quiz-report-question-btn')).toBeTruthy();
        expect(screen.getByTestId('cbt-save-next-btn').textContent).toContain('(1 Left)');
        unmountTcs();

        // SSC CGL Eduquity shell NEVER renders strike-through buttons
        render(
            <EduquityExamShell
                {...makeMockCbtProps({ name: 'SSC CGL Tier 1 New Pattern Mock 02' })}
            />
        );
        expect(screen.queryByTestId('option-strikethrough-btn-0')).toBeNull();
        expect(screen.getByTestId('quiz-report-question-btn')).toBeTruthy();
        expect(screen.getByTestId('cbt-save-next-btn').textContent).toContain('(1 Left)');
    });

    it('6. Dual-mode Learning explanation scroll shows "See Explanation ↓" pill when Auto-Scroll is OFF and exposes toggle in QuizSettingsModal', () => {
        // Verify toggle exists in QuizSettingsModal
        const { unmount } = render(<QuizSettingsModal isOpen={true} onClose={vi.fn()} />);
        expect(screen.getByText(/Auto-Scroll to Explanation/i)).toBeTruthy();
        unmount();

        // Turn OFF autoScrollToExplanation -> answering reveals floating "See Explanation ↓" pill
        useQuizSettingsStore.setState({ autoScrollToExplanation: false });

        const { rerender } = render(
            <MemoryRouter>
                <LearningSession
                    questions={[SAMPLE_QUESTION]}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    quizName="UP PSC Prelims 2026"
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

        expect(screen.queryByTestId('learning-jump-explanation-pill')).toBeNull();

        // Answer the question -> pill appears
        rerender(
            <MemoryRouter>
                <LearningSession
                    questions={[SAMPLE_QUESTION]}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    quizName="UP PSC Prelims 2026"
                    currentIndex={0}
                    answers={{ [SAMPLE_QUESTION.id]: '(A) is true but (R) is false' }}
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

        expect(screen.getByTestId('learning-jump-explanation-pill')).toBeTruthy();
    });

    it('7. AiExplanationButton opens cached explanation in 0ms, sends locale, and strips inline style attributes via hardened DOMPurify', async () => {
        const cachedQuestion: Question = {
            ...SAMPLE_QUESTION,
            ask_ai_explanation: {
                correct_answer: '(A) is true but (R) is false',
                reasoning: '<span style="color:red">Enzymes are proteins.</span>',
                exam_facts: ['Almost all enzymes are globular proteins.'],
                recent_news: '',
                interesting_facts: [],
                fun_fact: '',
            },
        };

        render(
            <AiExplanationButton
                question={cachedQuestion}
                selectedAnswer="(A) is true but (R) is false"
                languageMode="en"
            />
        );

        fireEvent.click(screen.getByRole('button', { name: /Ask AI Tutor/i }));

        // Opens immediately without calling Edge Function and strips style attribute
        await waitFor(() => {
            expect(screen.getByText(/Enzymes are proteins/i)).toBeTruthy();
        });
        expect(invokeMock).not.toHaveBeenCalled();
        const spanEl = screen.getByText(/Enzymes are proteins/i);
        expect(spanEl.getAttribute('style')).toBeNull();
    });

    it('8. TestTitlePopover reveals full title & badge on tap', () => {
        render(
            <TestTitlePopover
                title="70th BPSC Combined Competitive Preliminary Exam — Full Length Test 14"
                badge="Mock Mode"
                subtitle="Question 12 of 150"
            />
        );
        fireEvent.click(screen.getByTestId('test-title-popover-trigger'));
        const panel = screen.getByTestId('test-title-popover-panel');
        expect(panel.textContent).toContain(
            '70th BPSC Combined Competitive Preliminary Exam — Full Length Test 14'
        );
        expect(panel.textContent).toContain('Mock Mode');
    });
});
