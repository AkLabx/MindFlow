import React, { useEffect, useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { Question } from '@/types/models';
import { ROUTES } from '@/config/routes';
import { LearningSession } from '@/features/quiz/learning/LearningSession';
import { QuizSessionGuard } from '@/features/quiz/components/QuizSessionGuard';
import { CustomQuizResultPage } from '@/features/quiz/pages/CustomQuizResultPage';
import { CustomQuizSolutionPage } from '@/features/quiz/pages/CustomQuizSolutionPage';
import { BpscDefaultExamShell } from '@/features/mock-tests/components/cbt/BpscDefaultExamShell';
import { TcsIonExamShell } from '@/features/mock-tests/components/cbt/TcsIonExamShell';
import { EduquityExamShell } from '@/features/mock-tests/components/cbt/EduquityExamShell';
import type { ExamRunnerSkinProps } from '@/features/mock-tests/components/cbt/types';
import { useQuizSettingsStore } from '@/features/quiz/stores/useQuizSettingsStore';
import { useQuizSessionStore } from '@/features/quiz/stores/useQuizSessionStore';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { resolveHardwareBackTarget, resolveHardwareBackNavigationState } from '@/hooks/useHardwareBackButton';

const { mockAuthState, html2canvasMock } = vi.hoisted(() => ({
    mockAuthState: {
        user: {
            id: 'user-3863-test',
            email: 'student@mindflow.app',
            created_at: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
            user_metadata: { full_name: 'Aalok Student' },
        },
        profile: {
            id: 'user-3863-test',
            student_id: 'MIND-386300',
            full_name: 'Aalok Student',
            created_at: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
        },
        isAdmin: false,
        loading: false,
    },
    html2canvasMock: vi.fn().mockResolvedValue({
        toDataURL: () => 'data:image/png;base64,iVBORw0KGgo=',
    }),
}));

vi.mock('html2canvas', () => ({
    default: html2canvasMock,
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

vi.mock('@/features/quiz/components/AiExplanationButton', () => ({
    AiExplanationButton: ({ triggerLabel }: { triggerLabel?: React.ReactNode }) => (
        <button type="button" data-testid="mock-ai-tutor-btn">
            {triggerLabel || 'Ask AI Tutor'}
        </button>
    ),
}));

vi.mock('@/lib/supabase', () => ({
    supabase: {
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

const QUESTIONS: Question[] = [
    {
        id: 'q-3863-1',
        v1_id: 'POL101',
        subject: 'Polity',
        topic: 'Fundamental Rights',
        subTopic: 'Article 14',
        classification: { subject: 'Polity', topic: 'Fundamental Rights', subTopic: 'Article 14' },
        properties: { difficulty: 'Easy', questionType: 'MCQ' },
        sourceInfo: { examName: 'SSC CGL PRE', examYear: 2026, examDateShift: '12 Sep 2026 Shift 2' },
        tags: [],
        question: 'Which Article guarantees equality before law in India?',
        question_hi: 'भारत में कानून के समक्ष समानता की गारंटी कौन सा अनुच्छेद देता है?',
        options: ['Article 14', 'Article 17', 'Article 19', 'Article 21'],
        options_hi: ['अनुच्छेद 14', 'अनुच्छेद 17', 'अनुच्छेद 19', 'अनुच्छेद 21'],
        correct: 'Article 14',
        explanation: { summary: 'Article 14 guarantees equality before law.' },
    },
    {
        id: 'q-3863-2',
        v1_id: 'GEO202',
        subject: 'Geography',
        topic: 'Rivers',
        subTopic: 'Ganga',
        classification: { subject: 'Geography', topic: 'Rivers', subTopic: 'Ganga' },
        properties: { difficulty: 'Medium', questionType: 'MCQ' },
        sourceInfo: { examName: 'BPSC CCE PRE', examYear: 2026, examDateShift: '30 Sep 2026' },
        tags: [],
        question: 'Which is the longest river flowing entirely or mostly through India?',
        options: ['Ganga', 'Yamuna', 'Narmada', 'Godavari'],
        correct: 'Ganga',
        explanation: { summary: 'The Ganga is the longest river of India.' },
    },
    {
        id: 'q-3863-3',
        v1_id: 'HIS303',
        subject: 'History',
        topic: 'Ancient India',
        subTopic: 'Maurya',
        classification: { subject: 'History', topic: 'Ancient India', subTopic: 'Maurya' },
        properties: { difficulty: 'Medium', questionType: 'MCQ' },
        sourceInfo: { examName: 'UPPSC PRE', examYear: 2026, examDateShift: '15 Oct 2026' },
        tags: [],
        question: 'Who founded the Mauryan Empire?',
        options: ['Chandragupta Maurya', 'Ashoka', 'Bindusara', 'Bimbisara'],
        correct: 'Chandragupta Maurya',
        explanation: { summary: 'Chandragupta Maurya founded the empire in 322 BCE.' },
    },
];

const LocationDisplay: React.FC = () => {
    const loc = useLocation();
    return (
        <div data-testid="location-display">
            {loc.pathname}
            {loc.search}
        </div>
    );
};

const simulateSwipe = (
    el: HTMLElement,
    startX: number,
    startY: number,
    endX: number,
    endY: number
) => {
    fireEvent.touchStart(el, {
        touches: [{ clientX: startX, clientY: startY }],
    });
    fireEvent.touchMove(el, {
        touches: [{ clientX: (startX + endX) / 2, clientY: (startY + endY) / 2 }],
    });
    fireEvent.touchMove(el, {
        touches: [{ clientX: endX, clientY: endY }],
    });
    fireEvent.touchEnd(el, {
        changedTouches: [{ clientX: endX, clientY: endY }],
    });
};

const makeCbtProps = (overrides: Partial<ExamRunnerSkinProps> = {}): ExamRunnerSkinProps => ({
    test: {
        id: 'mock-test-3863',
        name: 'SSC CGL 2026 Mock Test',
        total_marks: 6,
        negative_marks: 0.5,
    },
    questions: QUESTIONS.slice(0, 2),
    attemptState: {
        attemptId: 'att-1',
        testId: 'mock-test-3863',
        userId: 'user-3863-test',
        status: 'in_progress',
        attemptMode: 'mock',
        startedAt: new Date().toISOString(),
        currentIndex: 0,
        answers: {},
        markedForReview: [],
        visitedQuestionIds: ['q-3863-1'],
        remainingSeconds: 1800,
        elapsedSeconds: 5,
        totalDurationSeconds: 1800,
        timeSpentByQuestion: {},
        updatedAt: new Date().toISOString(),
        remotePersisted: true,
    },
    currentIndex: 0,
    activeQuestion: QUESTIONS[0],
    selectedAnswer: undefined,
    isCurrentMarked: false,
    isInstantAnswerMode: false,
    isAnswerChecked: false,
    activePaletteStatus: 'not_answered',
    paletteCounts: {
        answered: 0,
        notAnswered: 1,
        markedForReview: 0,
        answeredAndMarked: 0,
        notVisited: 1,
    },
    filteredPaletteItems: [],
    paletteFilter: 'all',
    setPaletteFilter: vi.fn(),
    sections: [
        {
            id: 'sec-all',
            name: 'All',
            indices: [0, 1],
            startIndex: 0,
            totalCount: 2,
            answeredCount: 0,
            markedCount: 0,
            answeredAndMarkedCount: 0,
            notAnsweredCount: 1,
            notVisitedCount: 1,
        },
    ],
    languageMode: 'bilingual',
    onCycleLanguage: vi.fn(),
    setLanguageMode: vi.fn(),
    hasHindiContent: true,
    zoomScale: 1,
    setZoomScale: vi.fn(),
    studentName: 'Aalok Student',
    studentId: 'MIND-386300',
    isOfflineMode: false,
    isSubmitting: false,
    isPaletteDrawerOpen: false,
    setIsPaletteDrawerOpen: vi.fn(),
    isExitDialogOpen: false,
    setIsExitDialogOpen: vi.fn(),
    isSubmitDialogOpen: false,
    setIsSubmitDialogOpen: vi.fn(),
    formatCountdown: (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`,
    onSelectOption: vi.fn(),
    onToggleMarkForReview: vi.fn(),
    onClearResponse: vi.fn(),
    onSaveAndNext: vi.fn(),
    onPrevious: vi.fn(),
    onJumpToIndex: vi.fn(),
    onConfirmPauseAndExit: vi.fn(),
    onConfirmSubmit: vi.fn(),
    ...overrides,
});

describe('v1.0.386.3 — Learning Timer, Calm Scroll + Coach-Mark, Compact Meta Row, 3-Panel Swipe, Bookmark Pill & Back Routing', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        mockAuthState.user.created_at = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
        mockAuthState.profile.created_at = mockAuthState.user.created_at;
        useQuizSettingsStore.setState({
            isTimerEnabled: true,
            isExplanationEnabled: true,
            autoScrollToExplanation: false,
        });
        useNotificationStore.setState({ toasts: [], activePopup: null });
    });

    afterEach(() => {
        vi.useRealTimers();
        cleanup();
    });

    it('1. Learning Mode per-question timer counts down cleanly even when parent re-renders every second (Mock Test Series fix)', () => {
        vi.useFakeTimers();

        const ParentWith1SecTick: React.FC = () => {
            const [elapsed, setElapsed] = useState(0);
            useEffect(() => {
                const id = window.setInterval(() => setElapsed((e) => e + 1), 1000);
                return () => window.clearInterval(id);
            }, []);

            return (
                <MemoryRouter>
                    <LearningSession
                        questions={QUESTIONS}
                        filters={{} as any}
                        remainingTimes={{}}
                        isPaused={false}
                        quizName="Mock Test Series Learning Drill"
                        currentIndex={0}
                        answers={{}}
                        bookmarks={[]}
                        timeTaken={{ [QUESTIONS[0].id]: elapsed * 1000 }}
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
                        pauseBehavior="custom_callback"
                    />
                </MemoryRouter>
            );
        };

        render(<ParentWith1SecTick />);
        expect(screen.getByText('01:00')).toBeTruthy();

        act(() => {
            vi.advanceTimersByTime(3200);
        });

        expect(screen.getByText('00:57')).toBeTruthy();
    });

    it('2. Defaults autoScrollToExplanation to false and shows Reels-style swipe-up coach-mark on Q1–Q2 for <1yr accounts only', () => {
        // Fresh store migration/default check
        const freshDefault = useQuizSettingsStore.persist.getOptions().migrate?.({
            isTimerEnabled: true,
            isExplanationEnabled: true,
            autoScrollToExplanation: true,
        }, 0) as { autoScrollToExplanation?: boolean };
        expect(freshDefault.autoScrollToExplanation).toBe(false);

        const { rerender } = render(
            <MemoryRouter>
                <LearningSession
                    questions={QUESTIONS}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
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

        // Answer Q1 -> See Explanation pill + coach-mark appear
        rerender(
            <MemoryRouter>
                <LearningSession
                    questions={QUESTIONS}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    currentIndex={0}
                    answers={{ [QUESTIONS[0].id]: 'Article 14' }}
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
        expect(screen.getByTestId('learning-swipe-up-coachmark')).toBeTruthy();

        // Dismiss coach-mark on Q1
        fireEvent.click(screen.getByRole('button', { name: /Dismiss swipe up hint/i }));
        expect(screen.queryByTestId('learning-swipe-up-coachmark')).toBeNull();

        // Q3 (index 2) never shows the onboarding coach-mark even after answering
        rerender(
            <MemoryRouter>
                <LearningSession
                    questions={QUESTIONS}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    currentIndex={2}
                    answers={{ [QUESTIONS[0].id]: 'Article 14' }}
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
        rerender(
            <MemoryRouter>
                <LearningSession
                    questions={QUESTIONS}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    currentIndex={2}
                    answers={{ [QUESTIONS[0].id]: 'Article 14', [QUESTIONS[2].id]: 'Chandragupta Maurya' }}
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
        expect(screen.queryByTestId('learning-swipe-up-coachmark')).toBeNull();

        // Veteran account (>= 1 year old) never sees coach-mark on Q1
        cleanup();
        mockAuthState.user.created_at = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000).toISOString();
        mockAuthState.profile.created_at = mockAuthState.user.created_at;
        const veteran = render(
            <MemoryRouter>
                <LearningSession
                    questions={QUESTIONS}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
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
        veteran.rerender(
            <MemoryRouter>
                <LearningSession
                    questions={QUESTIONS}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    currentIndex={0}
                    answers={{ [QUESTIONS[0].id]: 'Article 14' }}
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
        expect(screen.queryByTestId('learning-swipe-up-coachmark')).toBeNull();
    });

    it('3. Places Q# on left, Exam Info popover, and Copy/Download/Ask AI/Speaker/Bookmark/Report in the question metadata row + Download confirm modal', async () => {
        const writeTextMock = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(navigator, 'clipboard', {
            configurable: true,
            value: { writeText: writeTextMock },
        });

        render(
            <MemoryRouter>
                <LearningSession
                    questions={QUESTIONS}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    currentIndex={0}
                    answers={{ [QUESTIONS[0].id]: 'Article 14' }}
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

        expect(screen.getByTestId('quiz-question-number-badge').textContent).toBe('Q1');
        // Bookmark & Speaker live inside the Question Card, NOT inside the top utility toolbar
        const toolbar = screen.getByTestId('learning-utility-toolbar');
        const bookmarkBtn = screen.getByTestId('learning-bookmark-btn');
        const speakerBtn = screen.getByTestId('quiz-tts-btn');
        expect(toolbar.contains(bookmarkBtn)).toBe(false);
        expect(screen.getByTestId('learning-session-shell').contains(bookmarkBtn)).toBe(true);
        expect(screen.getByTestId('learning-session-shell').contains(speakerBtn)).toBe(true);

        // Exam Info Popover reveals Exam Name + Shift
        fireEvent.click(screen.getByTestId('question-meta-info-trigger'));
        const metaPanel = screen.getByTestId('question-meta-info-panel');
        expect(metaPanel.textContent).toContain('SSC CGL PRE');
        expect(metaPanel.textContent).toContain('12 Sep 2026 Shift 2');

        // Copy emits explicit question & options notification
        await act(async () => {
            fireEvent.click(screen.getByTestId('quiz-copy-btn'));
        });
        expect(writeTextMock).toHaveBeenCalledTimes(1);
        const latestToast = useNotificationStore.getState().toasts.at(-1);
        expect(latestToast?.message).toBe('Copied question and options successfully');

        // Download opens confirmation dialog first instead of immediately running html2canvas
        fireEvent.click(screen.getByTestId('quiz-download-btn'));
        expect(screen.getByTestId('quiz-download-confirm-dialog')).toBeTruthy();
        expect(html2canvasMock).not.toHaveBeenCalled();

        // Cancel returns cleanly without capturing
        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(html2canvasMock).not.toHaveBeenCalled();

        // Confirm triggers capture
        vi.useFakeTimers();
        fireEvent.click(screen.getByTestId('quiz-download-btn'));
        fireEvent.click(screen.getByTestId('quiz-download-confirm-btn'));
        await act(async () => {
            await vi.advanceTimersByTimeAsync(200);
        });
        expect(html2canvasMock).toHaveBeenCalledTimes(1);
    });

    it('4. Shows Material 3 floating pill snackbar on Save / Unsave Question in Learning Mode', () => {
        vi.useFakeTimers();
        const toggleBookmarkMock = vi.fn();

        const { rerender } = render(
            <MemoryRouter>
                <LearningSession
                    questions={QUESTIONS}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    currentIndex={0}
                    answers={{}}
                    bookmarks={[]}
                    timeTaken={{}}
                    hiddenOptions={{}}
                    onAnswer={vi.fn()}
                    onNext={vi.fn()}
                    onPrev={vi.fn()}
                    onJump={vi.fn()}
                    onToggleBookmark={toggleBookmarkMock}
                    onFiftyFifty={vi.fn()}
                    onComplete={vi.fn()}
                    onGoHome={vi.fn()}
                    onPause={vi.fn()}
                    onResume={vi.fn()}
                    onSaveTimer={vi.fn()}
                />
            </MemoryRouter>
        );

        fireEvent.click(screen.getByTestId('learning-bookmark-btn'));
        expect(toggleBookmarkMock).toHaveBeenCalledWith(QUESTIONS[0].id);
        expect(screen.getByTestId('bookmark-snackbar-pill').textContent).toContain('Question Saved');

        rerender(
            <MemoryRouter>
                <LearningSession
                    questions={QUESTIONS}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    currentIndex={0}
                    answers={{}}
                    bookmarks={[QUESTIONS[0].id]}
                    timeTaken={{}}
                    hiddenOptions={{}}
                    onAnswer={vi.fn()}
                    onNext={vi.fn()}
                    onPrev={vi.fn()}
                    onJump={vi.fn()}
                    onToggleBookmark={toggleBookmarkMock}
                    onFiftyFifty={vi.fn()}
                    onComplete={vi.fn()}
                    onGoHome={vi.fn()}
                    onPause={vi.fn()}
                    onResume={vi.fn()}
                    onSaveTimer={vi.fn()}
                />
            </MemoryRouter>
        );

        fireEvent.click(screen.getByTestId('learning-bookmark-btn'));
        expect(screen.getByTestId('bookmark-snackbar-pill').textContent).toContain('Question Unsaved');

        act(() => {
            vi.advanceTimersByTime(1900);
        });
        expect(screen.queryByTestId('bookmark-snackbar-pill')).toBeNull();
    });

    it('5. Supports 1:1 axis-locked horizontal swipe in Learning Mode (forward & backward across Q1..Q(N-1), blocking last-Q submit) and all 3 CBT exam shells', () => {
        const onNextMock = vi.fn();
        const onPrevMock = vi.fn();

        const { rerender } = render(
            <MemoryRouter>
                <LearningSession
                    questions={QUESTIONS}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    currentIndex={0}
                    answers={{}}
                    bookmarks={[]}
                    timeTaken={{}}
                    hiddenOptions={{}}
                    onAnswer={vi.fn()}
                    onNext={onNextMock}
                    onPrev={onPrevMock}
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

        const stage = screen.getByTestId('learning-swipe-stage');
        // Unanswered Q1 -> left swipe advances cleanly to Q2 (forward browsing parity with backward swipe)
        simulateSwipe(stage, 280, 200, 110, 204);
        expect(onNextMock).toHaveBeenCalledTimes(1);

        // Answered Q1 -> left swipe advances to Q2 as well
        onNextMock.mockClear();
        rerender(
            <MemoryRouter>
                <LearningSession
                    questions={QUESTIONS}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    currentIndex={0}
                    answers={{ [QUESTIONS[0].id]: 'Article 14' }}
                    bookmarks={[]}
                    timeTaken={{}}
                    hiddenOptions={{}}
                    onAnswer={vi.fn()}
                    onNext={onNextMock}
                    onPrev={onPrevMock}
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
        // Vertical scroll does not advance
        simulateSwipe(stage, 200, 300, 190, 100);
        expect(onNextMock).not.toHaveBeenCalled();

        // Horizontal swipe left advances
        simulateSwipe(stage, 280, 200, 110, 202);
        expect(onNextMock).toHaveBeenCalledTimes(1);

        // Q2 -> right swipe goes to Previous
        rerender(
            <MemoryRouter>
                <LearningSession
                    questions={QUESTIONS}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    currentIndex={1}
                    answers={{ [QUESTIONS[0].id]: 'Article 14' }}
                    bookmarks={[]}
                    timeTaken={{}}
                    hiddenOptions={{}}
                    onAnswer={vi.fn()}
                    onNext={onNextMock}
                    onPrev={onPrevMock}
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
        simulateSwipe(stage, 100, 200, 270, 205);
        expect(onPrevMock).toHaveBeenCalledTimes(1);

        // Last question Q3 (index 2 of 3) -> left swipe MUST NOT trigger Finish/submit
        rerender(
            <MemoryRouter>
                <LearningSession
                    questions={QUESTIONS}
                    filters={{} as any}
                    remainingTimes={{}}
                    isPaused={false}
                    currentIndex={QUESTIONS.length - 1}
                    answers={{ [QUESTIONS[0].id]: 'Article 14' }}
                    bookmarks={[]}
                    timeTaken={{}}
                    hiddenOptions={{}}
                    onAnswer={vi.fn()}
                    onNext={onNextMock}
                    onPrev={onPrevMock}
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
        onNextMock.mockClear();
        simulateSwipe(stage, 280, 200, 110, 204);
        expect(onNextMock).not.toHaveBeenCalled();
        cleanup();

        // CBT Shells: BPSC, TCS iON, Eduquity swipe Next & Prev cleanly
        for (const [ShellComponent, stageTestId] of [
            [BpscDefaultExamShell, 'bpsc-swipe-stage'],
            [TcsIonExamShell, 'tcs-swipe-stage'],
            [EduquityExamShell, 'eduquity-swipe-stage'],
        ] as const) {
            const cbtNext = vi.fn();
            const cbtPrev = vi.fn();
            const props0 = makeCbtProps({ onSaveAndNext: cbtNext, onPrevious: cbtPrev });
            const shellView = render(
                <MemoryRouter>
                    <ShellComponent {...props0} />
                </MemoryRouter>
            );
            simulateSwipe(screen.getByTestId(stageTestId), 280, 200, 100, 204);
            expect(cbtNext).toHaveBeenCalledTimes(1);

            shellView.rerender(
                <MemoryRouter>
                    <ShellComponent
                        {...makeCbtProps({
                            currentIndex: 1,
                            activeQuestion: QUESTIONS[1],
                            onSaveAndNext: cbtNext,
                            onPrevious: cbtPrev,
                        })}
                    />
                </MemoryRouter>
            );
            simulateSwipe(screen.getByTestId(stageTestId), 100, 200, 280, 204);
            expect(cbtPrev).toHaveBeenCalledTimes(1);

            // Last question (index 1 of 2) MUST NOT trigger Submit on left swipe
            simulateSwipe(screen.getByTestId(stageTestId), 280, 200, 100, 204);
            expect(cbtNext).toHaveBeenCalledTimes(1);
            cleanup();
        }
    });

    it('6. Blocks reopening completed Learning Mode sessions via Back (QuizSessionGuard redirects to Result) and routes Back cleanly to Saved Quizzes / origin', () => {
        expect(resolveHardwareBackTarget('/result/custom-q-1')).toBe(ROUTES.QUIZ.LIBRARY);
        expect(
            resolveHardwareBackTarget('/result/custom-q-1', { returnTo: '/quiz/library?tab=created' })
        ).toBe('/quiz/library?tab=created');
        expect(
            resolveHardwareBackTarget('/result/custom-q-1', { returnTo: '//evil.com' })
        ).toBe(ROUTES.QUIZ.LIBRARY);
        expect(
            resolveHardwareBackNavigationState('/result/custom-q-1/solution', {
                resultReturnTo: '/quiz/library?tab=created',
            })
        ).toEqual({
            initialTab: 'solutions',
            returnTo: '/quiz/library?tab=created',
        });

        // Completed session in store on /quiz/session/learning/:quizId redirects straight to /result/:quizId
        useQuizSessionStore.setState({
            quizId: 'finished-quiz-1',
            quizName: 'Polity Practice',
            mode: 'learning',
            status: 'result',
            activeQuestions: QUESTIONS,
            answers: { [QUESTIONS[0].id]: 'Article 14' },
            timeTaken: { [QUESTIONS[0].id]: 15000 },
            bookmarks: [],
        });

        render(
            <MemoryRouter
                initialEntries={[
                    {
                        pathname: '/quiz/session/learning/finished-quiz-1',
                        state: { returnTo: '/quiz/library?tab=created' },
                    },
                ]}
            >
                <Routes>
                    <Route
                        path="/quiz/session/learning/:quizId"
                        element={
                            <QuizSessionGuard>
                                <div data-testid="active-session-should-not-mount" />
                            </QuizSessionGuard>
                        }
                    />
                    <Route
                        path="/result/:quizId"
                        element={
                            <CustomQuizResultPage
                                onRestart={vi.fn()}
                                onGoHome={vi.fn()}
                            />
                        }
                    />
                    <Route path="/result/:quizId/solution" element={<CustomQuizSolutionPage />} />
                    <Route path="/quiz/library" element={<LocationDisplay />} />
                </Routes>
            </MemoryRouter>
        );

        expect(screen.queryByTestId('active-session-should-not-mount')).toBeNull();
        expect(screen.getByText('Polity Practice')).toBeTruthy();

        // Back from Result Hub returns cleanly to Saved Quizzes origin tab
        fireEvent.click(screen.getByRole('button', { name: /Back to Quiz History/i }));
        expect(screen.getByTestId('location-display').textContent).toBe('/quiz/library?tab=created');
    });
});
