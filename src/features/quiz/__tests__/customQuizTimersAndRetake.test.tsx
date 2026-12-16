import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import {
  areTimerConfigsEqual,
  buildInitialTimerRuntimeFields,
  computeAutoMockDurationMinutes,
  formatMockPaceLabel,
  formatRetakeAttemptName,
  resolveCustomLearningTimerPolicy,
  validateCustomQuizTimerConfig,
  validateLearningTimerInput,
  validateMockTimerInput,
} from '../utils/customQuizTimer';
import { CreateQuizModeSheet } from '../components/ui/CreateQuizModeSheet';
import { QuizSettingsModal } from '../components/ui/QuizSettingsModal';
import { quizCreationService } from '../services/quizCreationService';
import { useQuizSessionStore } from '../stores/useQuizSessionStore';
import { useSyncStore } from '../stores/useSyncStore';
import { DB_RPCS } from '../../../config/dbTables';

const { mockRpc, mockGetSession, mockDbSaveQuiz, mockDbGetAllSavedQuizzes, mockDbGetQuiz } =
  vi.hoisted(() => ({
    mockRpc: vi.fn(),
    mockGetSession: vi.fn(),
    mockDbSaveQuiz: vi.fn(),
    mockDbGetAllSavedQuizzes: vi.fn(),
    mockDbGetQuiz: vi.fn(),
  }));

vi.mock('../../../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: mockGetSession,
    },
    rpc: mockRpc,
  },
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
}));

vi.mock('../../../lib/db', () => ({
  db: {
    saveQuiz: mockDbSaveQuiz,
    getAllSavedQuizzes: mockDbGetAllSavedQuizzes,
    getQuiz: mockDbGetQuiz,
    updateQuizProgress: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/lib/haptics', () => ({
  triggerHaptic: vi.fn(),
}));

const makeQuestion = (id: string) =>
  ({
    id,
    question: `Question ${id}`,
    options: ['A', 'B', 'C', 'D'],
    correct: 'A',
    explanation: { summary: 'Because A.' },
  }) as any;

describe('customQuizTimer utilities', () => {
  it('computes auto mock duration minutes accurately (30s/Q rounded up, min 1m)', () => {
    expect(computeAutoMockDurationMinutes(1)).toBe(1);
    expect(computeAutoMockDurationMinutes(2)).toBe(1);
    expect(computeAutoMockDurationMinutes(25)).toBe(13);
    expect(computeAutoMockDurationMinutes(100)).toBe(50);
    expect(computeAutoMockDurationMinutes(150)).toBe(75);
  });

  it('validates learning timer inputs in seconds and minutes and rejects invalid values', () => {
    expect(validateLearningTimerInput('45', 'seconds')).toEqual({ valid: true, seconds: 45 });
    expect(validateLearningTimerInput('15', 'seconds')).toEqual({ valid: true, seconds: 15 });
    expect(validateLearningTimerInput('1800', 'seconds')).toEqual({ valid: true, seconds: 1800 });
    expect(validateLearningTimerInput('1.5', 'minutes')).toEqual({ valid: true, seconds: 90 });
    expect(validateLearningTimerInput('0.25', 'minutes')).toEqual({ valid: true, seconds: 15 });

    expect(validateLearningTimerInput('', 'seconds').valid).toBe(false);
    expect(validateLearningTimerInput('0', 'seconds').valid).toBe(false);
    expect(validateLearningTimerInput('-30', 'seconds').valid).toBe(false);
    expect(validateLearningTimerInput('10', 'seconds').valid).toBe(false);
    expect(validateLearningTimerInput('1801', 'seconds').valid).toBe(false);
    expect(validateLearningTimerInput('31', 'minutes').valid).toBe(false);
    expect(validateLearningTimerInput('abc', 'seconds').valid).toBe(false);
  });

  it('validates mock total duration in minutes (1–360) and formats pace', () => {
    expect(validateMockTimerInput('1')).toEqual({ valid: true, minutes: 1, seconds: 60 });
    expect(validateMockTimerInput('45')).toEqual({ valid: true, minutes: 45, seconds: 2700 });
    expect(validateMockTimerInput('360')).toEqual({ valid: true, minutes: 360, seconds: 21600 });

    expect(validateMockTimerInput('').valid).toBe(false);
    expect(validateMockTimerInput('0').valid).toBe(false);
    expect(validateMockTimerInput('-5').valid).toBe(false);
    expect(validateMockTimerInput('361').valid).toBe(false);
    expect(validateMockTimerInput('12.5').valid).toBe(false);

    expect(formatMockPaceLabel(10, 20)).toBe('~30s / Q');
    expect(formatMockPaceLabel(30, 15)).toBe('~2m / Q');
  });

  it('resolves custom LearningTimerPolicy and keeps legacy sessions undefined', () => {
    expect(resolveCustomLearningTimerPolicy(undefined)).toBeUndefined();
    expect(resolveCustomLearningTimerPolicy({})).toBeUndefined();
    expect(
      resolveCustomLearningTimerPolicy({
        learningTimerMode: 'untimed',
        learningSecondsPerQuestion: null,
      })
    ).toEqual({
      mode: 'untimed',
      secondsPerQuestion: null,
      isAdminControlled: false,
    });
    expect(
      resolveCustomLearningTimerPolicy({
        learningTimerMode: 'per_question',
        learningSecondsPerQuestion: 45,
      })
    ).toEqual({
      mode: 'per_question',
      secondsPerQuestion: 45,
      isAdminControlled: false,
    });
  });

  it('strips chained retake/attempt suffixes and builds clean attempt titles', () => {
    expect(formatRetakeAttemptName('Polity Drill', 2)).toBe('Polity Drill (Attempt #2)');
    expect(formatRetakeAttemptName('Polity Drill (Retake)', 3)).toBe('Polity Drill (Attempt #3)');
    expect(formatRetakeAttemptName('Polity Drill (Attempt #2)', 3)).toBe(
      'Polity Drill (Attempt #3)'
    );
  });

  it('compares timer configs cleanly and builds lean runtime fields', () => {
    expect(
      areTimerConfigsEqual(
        { learningTimerMode: 'untimed', learningSecondsPerQuestion: null },
        { learningTimerMode: 'per_question', learningSecondsPerQuestion: 60 },
        'learning',
        10
      )
    ).toBe(false);

    expect(
      areTimerConfigsEqual(
        { mockTotalDurationSeconds: 600 },
        { mockTotalDurationSeconds: 1200 },
        'mock',
        20
      )
    ).toBe(false);

    const learningFields = buildInitialTimerRuntimeFields('learning', 50, {
      learningTimerMode: 'per_question',
      learningSecondsPerQuestion: 45,
    });
    expect(learningFields.remainingTimes).toEqual({});
    expect(learningFields.quizTimeRemaining).toBe(0);
    expect(learningFields.timerConfig).toEqual({
      learningTimerMode: 'per_question',
      learningSecondsPerQuestion: 45,
    });

    expect(
      validateCustomQuizTimerConfig('learning', {
        learningTimerMode: 'per_question',
        learningSecondsPerQuestion: -5,
      }).valid
    ).toBe(false);
    expect(
      validateCustomQuizTimerConfig('mock', {
        mockTotalDurationSeconds: 0,
      }).valid
    ).toBe(false);
  });
});

describe('CreateQuizModeSheet custom timer UI', () => {
  afterEach(() => {
    cleanup();
  });

  it('defaults Learning Mode to No Timer and allows custom per-question timer with validation', () => {
    const onLaunch = vi.fn();
    render(
      <CreateQuizModeSheet
        isOpen={true}
        onClose={vi.fn()}
        initialMode="learning"
        questionCount={25}
        totalMatchingCount={100}
        quizName="Polity Drill"
        onQuizNameChange={vi.fn()}
        isStarting={false}
        onLaunch={onLaunch}
      />
    );

    // Default is No Timer (Untimed)
    expect(screen.getByTestId('learning-timer-untimed-btn').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('create-quiz-launch-btn'));
    expect(onLaunch).toHaveBeenCalledWith('learning', 'Polity Drill', false, {
      learningTimerMode: 'untimed',
      learningSecondsPerQuestion: null,
    });

    onLaunch.mockClear();

    // Switch to Per-Question Timer and test invalid input blocking
    fireEvent.click(screen.getByTestId('learning-timer-per-question-btn'));
    const input = screen.getByTestId('learning-timer-custom-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '-10' } });
    fireEvent.click(screen.getByTestId('create-quiz-launch-btn'));

    expect(onLaunch).not.toHaveBeenCalled();
    expect(screen.getByTestId('learning-timer-error')).toBeTruthy();
    expect(input.getAttribute('aria-invalid')).toBe('true');

    // Fix to valid 45s and launch
    fireEvent.change(input, { target: { value: '45' } });
    fireEvent.click(screen.getByTestId('create-quiz-launch-btn'));
    expect(onLaunch).toHaveBeenCalledWith('learning', 'Polity Drill', false, {
      learningTimerMode: 'per_question',
      learningSecondsPerQuestion: 45,
    });

    // Unit conversion: 45s -> minutes (0.75) -> set 2 mins -> 120s
    onLaunch.mockClear();
    fireEvent.click(screen.getByTestId('learning-timer-unit-min'));
    expect((screen.getByTestId('learning-timer-custom-input') as HTMLInputElement).value).toBe('0.75');
    fireEvent.change(screen.getByTestId('learning-timer-custom-input'), {
      target: { value: '2' },
    });
    fireEvent.click(screen.getByTestId('create-quiz-launch-btn'));
    expect(onLaunch).toHaveBeenCalledWith('learning', 'Polity Drill', false, {
      learningTimerMode: 'per_question',
      learningSecondsPerQuestion: 120,
    });
  });

  it('pre-fills auto duration in Mock Exam Mode and allows custom duration override with validation', () => {
    const onLaunch = vi.fn();
    render(
      <CreateQuizModeSheet
        isOpen={true}
        onClose={vi.fn()}
        initialMode="mock"
        questionCount={25}
        totalMatchingCount={25}
        quizName="BPSC Speed Mock"
        onQuizNameChange={vi.fn()}
        isStarting={false}
        onLaunch={onLaunch}
      />
    );

    const mockInput = screen.getByTestId('mock-timer-custom-input') as HTMLInputElement;
    expect(mockInput.value).toBe('13'); // ceil(25 * 30 / 60) = 13m
    expect(screen.getByTestId('mock-timer-auto-btn').getAttribute('aria-pressed')).toBe('true');

    // Invalid input blocks launch and surfaces alert
    fireEvent.change(mockInput, { target: { value: '0' } });
    fireEvent.click(screen.getByTestId('create-quiz-launch-btn'));
    expect(onLaunch).not.toHaveBeenCalled();
    expect(screen.getByTestId('mock-timer-error')).toBeTruthy();
    expect(mockInput.getAttribute('aria-invalid')).toBe('true');

    // Override to custom 40 mins
    fireEvent.change(mockInput, { target: { value: '40' } });
    fireEvent.click(screen.getByTestId('create-quiz-launch-btn'));
    expect(onLaunch).toHaveBeenCalledWith('mock', 'BPSC Speed Mock', false, {
      mockTotalDurationSeconds: 2400,
    });
  });
});

describe('QuizSettingsModal custom timer policy badge', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders read-only creation-time badge for custom quiz learningTimerPolicy', () => {
    render(
      <QuizSettingsModal
        isOpen={true}
        onClose={vi.fn()}
        learningTimerPolicy={{
          mode: 'per_question',
          secondsPerQuestion: 45,
          isAdminControlled: false,
        }}
      />
    );

    const policyBox = screen.getByTestId('quiz-settings-session-timer-policy');
    expect(policyBox.textContent).toContain('Set when this quiz was created');
    expect(policyBox.textContent).toContain('45s / Q');
  });

  it('preserves admin lock badge when isAdminControlled is true', () => {
    render(
      <QuizSettingsModal
        isOpen={true}
        onClose={vi.fn()}
        learningTimerPolicy={{
          mode: 'untimed',
          secondsPerQuestion: null,
          isAdminControlled: true,
        }}
      />
    );

    const lockBox = screen.getByTestId('quiz-settings-admin-timer-lock');
    expect(lockBox.textContent).toContain('Locked by Test Admin for this test');
    expect(lockBox.textContent).toContain('Untimed');
  });
});

describe('quizCreationService custom timers & zero-bridge retake', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useQuizSessionStore.getState().resetStore();
    useSyncStore.getState().clearQueue();
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'user-1' } } } });
    mockDbSaveQuiz.mockResolvedValue(undefined);
    mockDbGetAllSavedQuizzes.mockResolvedValue([]);
    mockDbGetQuiz.mockResolvedValue(undefined);
    mockRpc.mockResolvedValue({ data: null, error: null });
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });

  it('rejects invalid timerConfig in createQuiz without touching DB', async () => {
    const result = await quizCreationService.createQuiz(
      [makeQuestion('q-1')],
      {} as any,
      'mock',
      'Invalid Mock',
      { timerConfig: { mockTotalDurationSeconds: -60 } }
    );

    expect(result.error).toBeTruthy();
    expect(mockDbSaveQuiz).not.toHaveBeenCalled();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('creates a distinct session when same questions have a different timerConfig', async () => {
    const q1 = makeQuestion('q-1');
    mockDbGetAllSavedQuizzes.mockResolvedValue([
      {
        id: 'existing-quiz-1',
        name: 'Old Mock',
        createdAt: Date.now() - 1000,
        filters: {},
        mode: 'mock',
        questions: [q1],
        state: {
          status: 'quiz',
          mode: 'mock',
          timerConfig: { mockTotalDurationSeconds: 60 },
          quizTimeRemaining: 60,
        },
      },
    ]);

    const result = await quizCreationService.createQuiz(
      [q1],
      {} as any,
      'mock',
      'Custom 10m Mock',
      { timerConfig: { mockTotalDurationSeconds: 600 } }
    );

    expect(result.reused).toBe(false);
    expect(result.quizId).toBeTruthy();
    expect(result.quizId).not.toBe('existing-quiz-1');
    expect(mockRpc).toHaveBeenCalledWith(
      DB_RPCS.CREATE_QUIZ_SESSION,
      expect.objectContaining({
        p_mode: 'mock',
        p_state: expect.objectContaining({
          quizTimeRemaining: 600,
          questionCount: 1,
          timerConfig: { mockTotalDurationSeconds: 600 },
        }),
      })
    );
  });

  it('retakeQuiz calls retake_quiz_session RPC (zero bridge duplication) and seeds local IndexedDB', async () => {
    const q1 = makeQuestion('q-1');
    const q2 = makeQuestion('q-2');
    mockRpc.mockResolvedValue({
      data: {
        new_quiz_id: 'retake-uuid-2',
        source_quiz_id: 'root-quiz-1',
        mode: 'mock',
        name: 'Polity Mock (Attempt #2)',
        attempt_number: 2,
        question_count: 2,
        created_at: 1700000000000,
        timer_config: { mockTotalDurationSeconds: 1800 },
        state: {
          status: 'quiz',
          mode: 'mock',
          quizId: 'retake-uuid-2',
          quizName: 'Polity Mock (Attempt #2)',
          sourceQuizId: 'root-quiz-1',
          attemptNumber: 2,
          questionCount: 2,
          quizTimeRemaining: 1800,
          remainingTimes: {},
          timerConfig: { mockTotalDurationSeconds: 1800 },
        },
      },
      error: null,
    });

    const result = await quizCreationService.retakeQuiz({
      originalQuizId: 'root-quiz-1',
      fallbackQuiz: {
        id: 'root-quiz-1',
        name: 'Polity Mock',
        mode: 'mock',
        questions: [q1, q2],
        filters: {} as any,
      },
    });

    expect(result.error).toBeUndefined();
    expect(result.quizId).toBe('retake-uuid-2');
    expect(result.sourceQuizId).toBe('root-quiz-1');
    expect(result.attemptNumber).toBe(2);
    expect(mockRpc).toHaveBeenCalledWith(
      DB_RPCS.RETAKE_QUIZ_SESSION,
      expect.objectContaining({
        p_original_quiz_id: 'root-quiz-1',
      })
    );
    expect(mockDbSaveQuiz).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'retake-uuid-2',
        sourceQuizId: 'root-quiz-1',
        attemptNumber: 2,
        questionCount: 2,
        state: expect.objectContaining({
          quizId: 'retake-uuid-2',
          quizName: 'Polity Mock (Attempt #2)',
          currentQuestionIndex: 0,
          quizTimeRemaining: 1800,
          timerConfig: { mockTotalDurationSeconds: 1800 },
        }),
      }),
      { skipRemotePush: true }
    );
  });

  it('retakeQuiz falls back cleanly offline and queues quiz_retake_created for reconnect sync', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    const q1 = makeQuestion('q-1');
    mockDbGetQuiz.mockResolvedValue({
      id: 'root-quiz-1',
      sourceQuizId: null,
      attemptNumber: 1,
      name: 'Offline Practice',
      mode: 'learning',
      filters: {},
      questions: [q1],
      state: {
        status: 'result',
        mode: 'learning',
        timerConfig: { learningTimerMode: 'per_question', learningSecondsPerQuestion: 45 },
      },
    });

    const result = await quizCreationService.retakeQuiz({
      originalQuizId: 'root-quiz-1',
    });

    expect(result.offline).toBe(true);
    expect(result.sourceQuizId).toBe('root-quiz-1');
    expect(result.name).toBe('Offline Practice (Attempt #2)');
    expect(mockRpc).not.toHaveBeenCalled();

    await waitFor(() => {
      const queued = useSyncStore.getState().queue;
      expect(queued).toHaveLength(1);
      expect(queued[0].type).toBe('quiz_retake_created');
      expect(queued[0].payload).toEqual({
        p_original_quiz_id: 'root-quiz-1',
        p_retake_quiz_id: result.quizId,
      });
    });
  });
});
