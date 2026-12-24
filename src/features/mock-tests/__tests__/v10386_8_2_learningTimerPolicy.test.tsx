/**
 * @vitest-environment jsdom
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Question } from '@/types/models';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import {
    LEARNING_TIMER_MAX_SECONDS,
    LEARNING_TIMER_MIN_SECONDS,
    formatLearningTimerBadge,
    formatLearningTimerLongLabel,
    normalizeLearningTimerPolicy,
    parseAdminMinutesToSeconds,
    resolveValidatedLearningTimerDbFields,
} from '../utils/learningTimerPolicy';
import {
    applySeriesDefaultsToTestForm,
    buildFormState,
    computeTestBuilderValidation,
    type TestFormState,
} from '@/features/admin/test-series/components/builder/testBuilderTypesAndHelpers';
import { TimingScheduleStep } from '@/features/admin/test-series/components/builder/TimingScheduleStep';
import { ReviewPublishStep } from '@/features/admin/test-series/components/builder/ReviewPublishStep';
import { SeriesDrawer } from '@/features/admin/test-series/components/SeriesDrawer';
import { TestCard } from '@/features/admin/test-series/components/TestCard';
import {
    cloneTest,
    validateTestForPublish,
} from '@/features/admin/test-series/api/cmsTestsAndBundlesApi';
import { updateTestSeries } from '@/features/admin/test-series/api/cmsCategoriesAndSeriesApi';
import { MockTestListCard } from '../components/MockTestListCard';
import { MockOnboardingOverlay } from '../components/MockOnboardingOverlay';
import { TestModeChooserDialog } from '../components/TestModeChooserDialog';
import { CbtPauseExitDialog } from '../components/cbt/CbtPauseExitDialog';
import { UnifiedResultHubView } from '../components/UnifiedResultHubView';
import { LearningSession } from '@/features/quiz/learning/LearningSession';
import { useQuizSettingsStore } from '@/features/quiz/stores/useQuizSettingsStore';
import {
    extractAttemptAnswersAndMeta,
    normalizeActiveAttemptState,
    normalizeSeriesRecord,
    normalizeTestRecord,
    sanitizeContinueLearningItem,
} from '../api/mockCacheAndSync';
import {
    savePreparedMockAttemptProgress,
    startOrResumePreparedMockAttempt,
    submitPreparedMockAttempt,
} from '../api/examQuestionsAndAttempts';

const { fromMock, rpcMock, mockAuthState } = vi.hoisted(() => ({
    fromMock: vi.fn(),
    rpcMock: vi.fn(),
    mockAuthState: {
        user: {
            id: 'user-38682-test',
            email: 'student38682@mindflow.app',
            created_at: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
            user_metadata: { full_name: 'Student 38682' },
        },
        profile: {
            id: 'user-38682-test',
            student_id: 'MIND-386820',
            full_name: 'Student 38682',
            created_at: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
        },
        isAdmin: true,
        loading: false,
    },
}));

vi.mock('@/lib/supabase', () => ({
    supabase: {
        from: fromMock,
        rpc: rpcMock,
        auth: {
            getSession: vi.fn().mockResolvedValue({
                data: { session: { user: mockAuthState.user, access_token: 'tok-38682' } },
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

vi.mock('@/features/quiz/components/AiExplanationButton', () => ({
    AiExplanationButton: ({ triggerLabel }: { triggerLabel?: React.ReactNode }) => (
        <button type="button" data-testid="mock-ai-tutor-btn">
            {triggerLabel || 'Ask AI Tutor'}
        </button>
    ),
}));

const SERIES_UUID = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaa1';
const TEST_UUID = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbb2';

const SAMPLE_QUESTIONS: Question[] = [
    {
        id: 'q-38682-1',
        v1_id: 'POL101',
        subject: 'Polity',
        topic: 'Parliament',
        subTopic: 'Lok Sabha',
        classification: { subject: 'Polity', topic: 'Parliament', subTopic: 'Lok Sabha' },
        properties: { difficulty: 'Easy', questionType: 'MCQ' },
        sourceInfo: { examName: 'BPSC CCE PRE', examYear: 2026, examDateShift: 'Morning' },
        tags: [],
        question: 'What is the minimum age to be a member of Lok Sabha?',
        options: ['21 years', '25 years', '30 years', '35 years'],
        correct: '25 years',
        explanation: { summary: 'Article 84 specifies 25 years for Lok Sabha.' },
    },
    {
        id: 'q-38682-2',
        v1_id: 'GEO202',
        subject: 'Geography',
        topic: 'Rivers',
        subTopic: 'Bihar',
        classification: { subject: 'Geography', topic: 'Rivers', subTopic: 'Bihar' },
        properties: { difficulty: 'Medium', questionType: 'MCQ' },
        sourceInfo: { examName: 'BPSC CCE PRE', examYear: 2026, examDateShift: 'Morning' },
        tags: [],
        question: 'Which river is known as the Sorrow of Bihar?',
        options: ['Ganga', 'Son', 'Kosi', 'Gandak'],
        correct: 'Kosi',
        explanation: { summary: 'Kosi is historically called the Sorrow of Bihar.' },
    },
];

describe('v1.0.386.8.2 — Admin-Controlled Learning Mode Timer Policy (Untimed vs Per-Question)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        sessionStorage.clear();
        useQuizSettingsStore.setState({
            isTimerEnabled: true,
            isExplanationEnabled: true,
            autoScrollToExplanation: false,
        });
    });

    afterEach(() => {
        vi.useRealTimers();
        cleanup();
    });

    it('1. Policy normalization, validation boundaries, formatting, and catalog/series sanitizers work end-to-end', () => {
        expect(normalizeLearningTimerPolicy(null)).toEqual({
            mode: 'untimed',
            secondsPerQuestion: null,
        });
        expect(
            normalizeLearningTimerPolicy({
                attempt_mode: 'mock_only',
                learning_timer_mode: 'per_question',
                learning_question_time_seconds: 120,
            })
        ).toEqual({ mode: 'untimed', secondsPerQuestion: null });

        const timedPolicy = normalizeLearningTimerPolicy(
            {
                attempt_mode: 'both',
                learning_timer_mode: 'per_question',
                learning_question_time_seconds: 90,
            },
            { isAdminControlled: true }
        );
        expect(timedPolicy).toEqual({
            mode: 'per_question',
            secondsPerQuestion: 90,
            isAdminControlled: true,
        });
        expect(formatLearningTimerBadge(timedPolicy)).toBe('1m 30s / Q');
        expect(formatLearningTimerLongLabel(timedPolicy)).toBe('1m 30s per question timer');

        expect(parseAdminMinutesToSeconds('0.5')).toEqual({ valid: true, seconds: 30 });
        expect(parseAdminMinutesToSeconds('1.5')).toEqual({ valid: true, seconds: 90 });
        expect(parseAdminMinutesToSeconds('0.1').valid).toBe(false);
        expect(parseAdminMinutesToSeconds('35').valid).toBe(false);
        expect(parseAdminMinutesToSeconds('').valid).toBe(false);

        expect(() =>
            resolveValidatedLearningTimerDbFields({
                attemptMode: 'instant_only',
                rawTimerMode: 'per_question',
                rawSeconds: LEARNING_TIMER_MIN_SECONDS - 1,
            })
        ).toThrow();
        expect(() =>
            resolveValidatedLearningTimerDbFields({
                attemptMode: 'both',
                rawTimerMode: 'per_question',
                rawSeconds: LEARNING_TIMER_MAX_SECONDS + 1,
            })
        ).toThrow();

        const normalizedSeries = normalizeSeriesRecord({
            id: SERIES_UUID,
            default_attempt_mode: 'both',
            default_learning_timer_mode: 'per_question',
            default_learning_question_time_seconds: 120,
        });
        expect(normalizedSeries.default_learning_timer_mode).toBe('per_question');
        expect(normalizedSeries.default_learning_question_time_seconds).toBe(120);

        const normalizedTest = normalizeTestRecord({
            id: TEST_UUID,
            attempt_mode: 'instant_only',
            learning_timer_mode: 'per_question',
            learning_question_time_seconds: 150,
        });
        expect(normalizedTest.learning_timer_mode).toBe('per_question');
        expect(normalizedTest.learning_question_time_seconds).toBe(150);

        const sanitizedContinue = sanitizeContinueLearningItem({
            attemptId: 'att-1',
            testId: TEST_UUID,
            status: 'in_progress',
            attemptMode: 'instant',
            testAttemptMode: 'both',
            learningTimerMode: 'per_question',
            learningQuestionTimeSeconds: 90,
        });
        expect(sanitizedContinue?.learningTimerMode).toBe('per_question');
        expect(sanitizedContinue?.learningQuestionTimeSeconds).toBe(90);
    });

    it('2. Admin Builder Step 2, Step 4, Series defaults inheritance, cloneTest, and validateTestForPublish synchronize cleanly', async () => {
        let formState: TestFormState = buildFormState(undefined, SERIES_UUID);
        formState = applySeriesDefaultsToTestForm(formState, {
            series_type: 'MOCK',
            default_attempt_mode: 'both',
            default_learning_timer_mode: 'per_question',
            default_learning_question_time_seconds: 120,
        });

        expect(formState.attempt_mode).toBe('both');
        expect(formState.learning_timer_mode).toBe('per_question');
        expect(formState.learning_question_time_minutes).toBe('2');

        const Step2Harness: React.FC = () => {
            const [state, setState] = useState<TestFormState>({
                ...formState,
                name: 'Synced Learning Timer Test',
                question_ids: ['q-1', 'q-2'],
                total_marks: '10',
            });
            const validation = computeTestBuilderValidation(state, 0);
            return (
                <>
                    <TimingScheduleStep
                        formData={state}
                        setFormData={setState}
                        validation={validation}
                        showFieldError={(key) => Boolean(validation.fieldErrors[key])}
                        markTouched={vi.fn()}
                        stepHeadingRef={{ current: null }}
                        fieldRefs={{ current: {} }}
                        onApplyPreset={vi.fn()}
                        onNextStep={vi.fn()}
                    />
                    <ReviewPublishStep
                        formData={{ ...state, attempt_mode: 'instant_only' }}
                        setFormData={vi.fn()}
                        seriesLabel="BPSC · Practice"
                        validation={validation}
                        submitAttempted={false}
                        submitError={null}
                        stepHeadingRef={{ current: null }}
                        errorSummaryRef={{ current: null }}
                        missingQuestionsBanner={null}
                        onGoToStep={vi.fn()}
                    />
                </>
            );
        };

        render(<Step2Harness />);
        expect(screen.getByTestId('learning-timer-policy-section')).toBeTruthy();
        expect(screen.getByTestId('review-untimed-learning-label').textContent).toContain('2m / Q');

        // Tap 30s preset -> 0.5m -> = 30s / Q
        fireEvent.click(screen.getByTestId('learning-timer-preset-30'));
        expect((screen.getByTestId('learning-question-minutes-input') as HTMLInputElement).value).toBe('0.5');
        expect(screen.getByTestId('review-untimed-learning-label').textContent).toContain('30s / Q');

        // Out-of-bounds input shows alert error
        fireEvent.change(screen.getByTestId('learning-question-minutes-input'), {
            target: { value: '0.1' },
        });
        expect(screen.getByRole('alert').textContent).toContain('0.25 mins');

        // Switch to No Timer (Untimed) -> input disappears & review switches cleanly to Untimed
        fireEvent.click(screen.getByTestId('learning-timer-mode-untimed'));
        expect(screen.queryByTestId('learning-question-minutes-input')).toBeNull();
        expect(screen.getByTestId('review-untimed-learning-label').textContent).toBe(
            'Untimed (Instant Learning)'
        );

        // validateTestForPublish parity
        const invalidPublish = validateTestForPublish({
            name: 'Invalid Timer Test',
            series_id: SERIES_UUID,
            attempt_mode: 'instant_only',
            learning_timer_mode: 'per_question',
            learning_question_time_seconds: 5,
            duration_minutes: 0,
            total_marks: 10,
            question_ids: ['q-1'],
        });
        expect(invalidPublish.canPublish).toBe(false);

        const validPublish = validateTestForPublish({
            name: 'Valid Timer Test',
            series_id: SERIES_UUID,
            attempt_mode: 'both',
            learning_timer_mode: 'per_question',
            learning_question_time_seconds: 90,
            duration_minutes: 60,
            total_marks: 10,
            question_ids: ['q-1'],
        });
        expect(validPublish.canPublish).toBe(true);

        // cloneTest preserves learning_timer_mode & learning_question_time_seconds
        let insertedClonePayload: any = null;
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.TESTS) {
                return {
                    insert: vi.fn((rows: any[]) => {
                        insertedClonePayload = rows[0];
                        return {
                            select: vi.fn(() => ({
                                single: vi.fn().mockResolvedValue({
                                    data: { id: 'cloned-id', ...rows[0] },
                                    error: null,
                                }),
                            })),
                        };
                    }),
                };
            }
            if (table === DB_TABLES.MOCK.BUNDLE_ITEMS) {
                return {
                    delete: vi.fn(() => ({
                        eq: vi.fn().mockResolvedValue({ error: null }),
                    })),
                };
            }
            return {};
        });
        await cloneTest({
            series_id: SERIES_UUID,
            name: 'Weekly Polity',
            attempt_mode: 'both',
            learning_timer_mode: 'per_question',
            learning_question_time_seconds: 150,
            duration_minutes: 60,
            total_marks: 20,
            question_ids: ['q-1'],
        });
        expect(insertedClonePayload.learning_timer_mode).toBe('per_question');
        expect(insertedClonePayload.learning_question_time_seconds).toBe(150);
    });

    it('3. SeriesDrawer configures Learning Timer defaults & updateTestSeries propagates them to bulk RPC', async () => {
        const onSave = vi.fn().mockResolvedValue(undefined);
        render(
            <SeriesDrawer
                isOpen={true}
                onClose={vi.fn()}
                categories={[{ id: 'cat-1', name: 'BPSC' }]}
                series={{
                    id: SERIES_UUID,
                    category_id: 'cat-1',
                    name: '71st BPSC Series',
                    slug: '71st-bpsc-series',
                    series_type: 'MOCK',
                    default_attempt_mode: 'both',
                    default_learning_timer_mode: 'untimed',
                    default_learning_question_time_seconds: null,
                    course_type: 'mock_series',
                    price_inr: 0,
                    validity_days: 365,
                    free_demo_count: 1,
                }}
                onSave={onSave}
            />
        );

        fireEvent.click(screen.getByTestId('series-default-learning-timer-per_question'));
        fireEvent.change(screen.getByTestId('series-default-learning-question-minutes'), {
            target: { value: '1.5' },
        });
        fireEvent.click(screen.getByTestId('series-apply-mode-to-existing'));
        fireEvent.submit(document.getElementById('series-form')!);

        await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
        expect(onSave).toHaveBeenCalledWith(
            expect.objectContaining({
                default_attempt_mode: 'both',
                default_learning_timer_mode: 'per_question',
                default_learning_question_time_seconds: 90,
                apply_mode_to_existing_tests: true,
            })
        );

        let capturedSeriesUpdate: any = null;
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.SERIES) {
                return {
                    update: vi.fn((payload: any) => {
                        capturedSeriesUpdate = payload;
                        const chain: any = {
                            eq: vi.fn(() => chain),
                            select: vi.fn(() => chain),
                            single: vi.fn().mockResolvedValue({
                                data: { id: SERIES_UUID, ...payload },
                                error: null,
                            }),
                        };
                        return chain;
                    }),
                };
            }
            if (table === DB_TABLES.MOCK.BUNDLE_ITEMS) {
                return {
                    delete: vi.fn(() => ({
                        eq: vi.fn().mockResolvedValue({ error: null }),
                    })),
                };
            }
            return {};
        });
        rpcMock.mockResolvedValue({ data: 5, error: null });

        await updateTestSeries(SERIES_UUID, onSave.mock.calls[0][0]);
        expect(capturedSeriesUpdate.default_learning_timer_mode).toBe('per_question');
        expect(capturedSeriesUpdate.default_learning_question_time_seconds).toBe(90);
        expect(rpcMock).toHaveBeenCalledWith(DB_RPCS.APPLY_SERIES_ATTEMPT_MODE_TO_TESTS, {
            p_series_id: SERIES_UUID,
            p_attempt_mode: 'both',
            p_learning_timer_mode: 'per_question',
            p_learning_question_time_seconds: 90,
        });
    });

    it('4. Student cards, onboarding, mode chooser, pause dialog & result hub display dynamic Learning Timer labels', () => {
        const timedLearningTest = {
            id: TEST_UUID,
            name: 'Polity Practice Drill',
            attempt_mode: 'instant_only',
            learning_timer_mode: 'per_question',
            learning_question_time_seconds: 120,
            duration_minutes: 0,
            total_marks: 10,
            passing_marks: 0,
            negative_marks: 0,
            question_ids: ['q-1', 'q-2'],
            is_published: true,
        };

        render(
            <MemoryRouter>
                <TestCard test={timedLearningTest} onEdit={vi.fn()} onDelete={vi.fn()} />
                <MockTestListCard
                    test={timedLearningTest}
                    returnTo="/mcqs/test-series/s1"
                    access={{
                        unlocked: true,
                        reason: 'free_series',
                        isPaidSeries: false,
                        isFreeDemo: false,
                        hasActiveEntitlement: false,
                        priceInr: 0,
                        mrpInr: null,
                        validityDays: 365,
                        validUntil: null,
                        freeDemoCount: 0,
                    }}
                />
                <MockOnboardingOverlay
                    isOpen={true}
                    test={{ ...timedLearningTest, attempt_mode: 'both', duration_minutes: 60 }}
                    isQuestionsReady={true}
                    initialAttemptMode="instant"
                    onStart={vi.fn()}
                    onCancel={vi.fn()}
                />
                <TestModeChooserDialog
                    isOpen={true}
                    onClose={vi.fn()}
                    testId={TEST_UUID}
                    testName={timedLearningTest.name}
                    returnTo="/test-detail"
                    testAttemptPolicy="both"
                    learningTimerMode="per_question"
                    learningQuestionTimeSeconds={120}
                />
                <CbtPauseExitDialog
                    isOpen={true}
                    onClose={vi.fn()}
                    onConfirmPauseAndExit={vi.fn()}
                    answeredCount={1}
                    remainingSecondsFormatted="59:00"
                    currentMode="mock"
                />
                <UnifiedResultHubView
                    title={timedLearningTest.name}
                    questions={SAMPLE_QUESTIONS}
                    userAnswers={{}}
                    timeSpentSecondsByQId={{}}
                    totalTimeSeconds={45}
                    totalMarks={10}
                    test={{ ...timedLearningTest, attempt_mode: 'both', duration_minutes: 60 }}
                    attemptMode="instant"
                    onBack={vi.fn()}
                    onReattempt={vi.fn()}
                    onSwitchMode={vi.fn()}
                    onOpenSolution={vi.fn()}
                />
            </MemoryRouter>
        );

        expect(screen.getAllByText('2m / Q').length).toBeGreaterThanOrEqual(2);
        expect(screen.getByTestId('mock-test-learning-timer-' + TEST_UUID).textContent).toContain('2m / Q');
        expect(screen.getByTestId('student-instant-only-banner').textContent).toContain(
            '2m per question timer'
        );
        expect(screen.getByTestId('mode-chooser-instant-card').textContent).toContain('2m per-question timer');
        expect(screen.queryByTestId('cbt-pause-switch-mode-btn')).toBeNull();
        expect(screen.getByText(/2m \/ Q Learning Session/i)).toBeTruthy();
    });

    it('5. LearningSession strictly enforces Admin Untimed (zero timeout + working 50:50 + locked Settings) and fixed Per-Question (2m countdown + progress scale)', async () => {
        vi.useFakeTimers();
        const onAnswerMock = vi.fn();
        const onFiftyFiftyMock = vi.fn();

        // Case A: Admin Untimed (even when store isTimerEnabled === true!)
        const testQueryClient = new QueryClient({
            defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
        });
        const { rerender } = render(
            <QueryClientProvider client={testQueryClient}>
                <MemoryRouter>
                    <LearningSession
                        questions={SAMPLE_QUESTIONS}
                        filters={{} as any}
                        remainingTimes={{}}
                        isPaused={false}
                        quizName="Untimed Admin Test"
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
                        onFiftyFifty={onFiftyFiftyMock}
                        onComplete={vi.fn()}
                        onGoHome={vi.fn()}
                        onPause={vi.fn()}
                        onResume={vi.fn()}
                        onSaveTimer={vi.fn()}
                        showAdminControls={false}
                        learningTimerPolicy={{
                            mode: 'untimed',
                            secondsPerQuestion: null,
                            isAdminControlled: true,
                        }}
                    />
                </MemoryRouter>
            </QueryClientProvider>
        );

        expect(screen.getByTestId('learning-untimed-badge').textContent).toBe('Untimed');
        expect(screen.queryByText('01:00')).toBeNull();

        act(() => {
            vi.advanceTimersByTime(70000);
        });
        expect(onAnswerMock).not.toHaveBeenCalled();

        // 50:50 lifeline MUST still work when untimed (timeLeft === 0 fix!)
        fireEvent.click(screen.getByTitle('50:50 Lifeline'));
        expect(onFiftyFiftyMock).toHaveBeenCalledTimes(1);

        // Settings modal shows Admin Lock instead of editable Timer toggle
        fireEvent.click(screen.getByLabelText('Quiz Settings'));
        expect(screen.getByTestId('quiz-settings-admin-timer-lock').textContent).toContain('Untimed');
        fireEvent.click(screen.getByLabelText('Close settings'));

        // Case B: Admin fixed 2 min/Q (120s) even when store isTimerEnabled === false!
        useQuizSettingsStore.setState({ isTimerEnabled: false });
        rerender(
            <QueryClientProvider client={testQueryClient}>
                <MemoryRouter>
                    <LearningSession
                        questions={SAMPLE_QUESTIONS}
                        filters={{} as any}
                        remainingTimes={{}}
                        isPaused={false}
                        quizName="Timed Learning 2m/Q"
                        currentIndex={1}
                        answers={{}}
                        bookmarks={[]}
                        timeTaken={{}}
                        hiddenOptions={{}}
                        onAnswer={onAnswerMock}
                        onNext={vi.fn()}
                        onPrev={vi.fn()}
                        onJump={vi.fn()}
                        onToggleBookmark={vi.fn()}
                        onFiftyFifty={onFiftyFiftyMock}
                        onComplete={vi.fn()}
                        onGoHome={vi.fn()}
                        onPause={vi.fn()}
                        onResume={vi.fn()}
                        onSaveTimer={vi.fn()}
                        showAdminControls={false}
                        learningTimerPolicy={{
                            mode: 'per_question',
                            secondsPerQuestion: 120,
                            isAdminControlled: true,
                        }}
                    />
                </MemoryRouter>
            </QueryClientProvider>
        );

        expect(screen.getByText('02:00')).toBeTruthy();

        act(() => {
            vi.advanceTimersByTime(60000);
        });
        expect(screen.getByText('01:00')).toBeTruthy();

        // Finish countdown -> fires TIME_UP once expired
        act(() => {
            vi.advanceTimersByTime(61000);
        });
        expect(onAnswerMock).toHaveBeenCalledWith(SAMPLE_QUESTIONS[1].id, 'TIME_UP', 0);

        fireEvent.click(screen.getByLabelText('Quiz Settings'));
        expect(screen.getByTestId('quiz-settings-admin-timer-lock').textContent).toContain('2m / Q');
    });

    it('6. Pause/Resume __cbt_meta preserves learningRemainingTimes & timedOutQuestionIds and strips __cbt_meta on submit', async () => {
        const mockTest = {
            id: TEST_UUID,
            name: 'Dual Mode Timed Learning',
            attempt_mode: 'both',
            learning_timer_mode: 'per_question',
            learning_question_time_seconds: 120,
            duration_minutes: 60,
            total_marks: 2,
            passing_marks: 1,
            negative_marks: 0,
            question_ids: SAMPLE_QUESTIONS.map((q) => q.id),
        };

        let savedRemoteAnswers: any = null;
        let submittedCleanAnswers: any = null;

        rpcMock.mockImplementation((fn: string, params?: any) => {
            if (fn === DB_RPCS.SUBMIT_MOCK_TEST_ATTEMPT) {
                submittedCleanAnswers = params?.p_answers ?? null;
                return Promise.resolve({
                    data: {
                        id: params?.p_attempt_id ?? 'att-resume-38682',
                        test_id: params?.p_test_id ?? TEST_UUID,
                        status: 'completed',
                        attempt_mode: params?.p_attempt_mode ?? 'instant',
                        score: 1,
                        accuracy: 100,
                        is_qualified: true,
                        time_taken_seconds: params?.p_client_elapsed_seconds ?? 0,
                        tab_switch_count: params?.p_tab_switch_count ?? 0,
                        integrity_flagged: false,
                    },
                    error: null,
                });
            }
            return Promise.resolve({ data: null, error: null });
        });

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return {
                    insert: vi.fn((row: any) => ({
                        select: vi.fn(() => ({
                            maybeSingle: vi.fn().mockResolvedValue({
                                data: { id: row.id, start_time: row.start_time },
                                error: null,
                            }),
                        })),
                    })),
                    update: vi.fn((payload: any) => {
                        if (payload.status === 'in_progress') {
                            savedRemoteAnswers = payload.answers;
                        } else if (payload.status === 'completed') {
                            submittedCleanAnswers = payload.answers;
                        }
                        const chain: any = {
                            eq: vi.fn(() => chain),
                            select: vi.fn(() => chain),
                            maybeSingle: vi.fn().mockResolvedValue({
                                data: { id: 'att-resume-38682' },
                                error: null,
                            }),
                        };
                        return chain;
                    }),
                    select: vi.fn(() => {
                        const chain: any = {
                            eq: vi.fn(() => chain),
                            order: vi.fn(() => chain),
                            limit: vi.fn(() => chain),
                            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                        };
                        return chain;
                    }),
                };
            }
            if (table === DB_TABLES.MOCK.BUNDLE_ITEMS) {
                return {
                    delete: vi.fn(() => ({
                        eq: vi.fn().mockResolvedValue({ error: null }),
                    })),
                };
            }
            return {};
        });

        const started = await startOrResumePreparedMockAttempt({
            test: mockTest,
            questions: SAMPLE_QUESTIONS,
            userId: mockAuthState.user.id,
            preferredAttemptMode: 'instant',
        });

        await savePreparedMockAttemptProgress(
            {
                ...started,
                answers: { 'q-38682-1': '25 years' },
                learningRemainingTimes: { 'q-38682-2': 85 },
                timedOutQuestionIds: { 'q-38682-2': true },
            },
            { syncRemote: true }
        );

        expect(savedRemoteAnswers.__cbt_meta.learningRemainingTimes).toEqual({ 'q-38682-2': 85 });
        expect(savedRemoteAnswers.__cbt_meta.timedOutQuestionIds).toEqual({ 'q-38682-2': true });

        const extracted = extractAttemptAnswersAndMeta(savedRemoteAnswers);
        expect(extracted.meta.learningRemainingTimes).toEqual({ 'q-38682-2': 85 });
        expect(extracted.meta.timedOutQuestionIds).toEqual({ 'q-38682-2': true });

        const resumed = normalizeActiveAttemptState(
            {
                ...started,
                learningRemainingTimes: extracted.meta.learningRemainingTimes,
                timedOutQuestionIds: extracted.meta.timedOutQuestionIds,
            },
            { testId: TEST_UUID, userId: mockAuthState.user.id }
        );
        expect(resumed?.learningRemainingTimes).toEqual({ 'q-38682-2': 85 });
        expect(resumed?.timedOutQuestionIds).toEqual({ 'q-38682-2': true });

        await submitPreparedMockAttempt({
            state: {
                ...started,
                answers: { 'q-38682-1': '25 years' },
                learningRemainingTimes: { 'q-38682-2': 0 },
                timedOutQuestionIds: { 'q-38682-2': true },
            },
            test: mockTest,
            questions: SAMPLE_QUESTIONS,
        });

        expect(submittedCleanAnswers).toEqual({ 'q-38682-1': '25 years' });
        expect(submittedCleanAnswers.__cbt_meta).toBeUndefined();
    });
});
