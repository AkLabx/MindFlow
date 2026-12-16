import { APP_CONFIG } from '../../../constants/config';
import type { Question } from '../../../types/models';
import type { QuizMode } from '../types/store';
import {
  LEARNING_TIMER_MAX_SECONDS,
  LEARNING_TIMER_MIN_SECONDS,
  type LearningTimerMode,
  type LearningTimerPolicy,
} from '@/features/mock-tests/utils/learningTimerPolicy';

export type LearningTimerInputUnit = 'seconds' | 'minutes';

export interface CustomQuizTimerConfig {
  /** Learning Mode timer policy: 'untimed' (default) or 'per_question'. */
  learningTimerMode?: LearningTimerMode;
  /** Positive integer seconds per question when learningTimerMode === 'per_question' (15–1800s). */
  learningSecondsPerQuestion?: number | null;
  /** Positive integer total quiz duration in seconds for Mock Mode (60–21600s). */
  mockTotalDurationSeconds?: number | null;
}

export const CUSTOM_LEARNING_MIN_SECONDS = LEARNING_TIMER_MIN_SECONDS; // 15s
export const CUSTOM_LEARNING_MAX_SECONDS = LEARNING_TIMER_MAX_SECONDS; // 1800s (30 mins)
export const CUSTOM_LEARNING_DEFAULT_TIMED_SECONDS = APP_CONFIG.TIMERS.LEARNING_MODE_DEFAULT; // 60s
export const CUSTOM_LEARNING_PRESET_SECONDS = [30, 60, 90, 120, 180] as const;

export const CUSTOM_MOCK_MIN_MINUTES = 1;
export const CUSTOM_MOCK_MAX_MINUTES = 360; // 6 hours
export const CUSTOM_MOCK_MIN_SECONDS = CUSTOM_MOCK_MIN_MINUTES * 60;
export const CUSTOM_MOCK_MAX_SECONDS = CUSTOM_MOCK_MAX_MINUTES * 60;
export const CUSTOM_MOCK_PRESET_MINUTES = [15, 30, 60, 90, 120] as const;

/**
 * Auto-calculated default total duration (in whole minutes) for Custom Mock Mode.
 * Uses 30s/question rounded up to whole minutes, clamped to [1, 360].
 */
export const computeAutoMockDurationMinutes = (questionCount: number): number => {
  const safeCount = Number.isFinite(questionCount) && questionCount > 0 ? Math.trunc(questionCount) : 1;
  const rawMinutes = Math.ceil((safeCount * APP_CONFIG.TIMERS.MOCK_MODE_DEFAULT_PER_QUESTION) / 60);
  return Math.min(CUSTOM_MOCK_MAX_MINUTES, Math.max(CUSTOM_MOCK_MIN_MINUTES, rawMinutes));
};

export const computeAutoMockDurationSeconds = (questionCount: number): number =>
  computeAutoMockDurationMinutes(questionCount) * 60;

export interface LearningTimerValidationResult {
  valid: boolean;
  seconds: number | null;
  error?: string;
}

/**
 * Validates user-entered Learning Mode per-question duration in seconds or minutes.
 */
export const validateLearningTimerInput = (
  rawValue: string | number | null | undefined,
  unit: LearningTimerInputUnit
): LearningTimerValidationResult => {
  const trimmed = String(rawValue ?? '').trim();
  if (!trimmed) {
    return {
      valid: false,
      seconds: null,
      error:
        unit === 'minutes'
          ? 'Enter minutes per question (e.g. 1, 2, or 0.5).'
          : 'Enter seconds per question (15 to 1800).',
    };
  }

  // Reject invalid signs, scientific notation, or non-numeric garbage
  if (unit === 'seconds' && !/^\d+$/.test(trimmed)) {
    return {
      valid: false,
      seconds: null,
      error: 'Enter a whole number of seconds between 15 and 1800.',
    };
  }

  if (unit === 'minutes' && !/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return {
      valid: false,
      seconds: null,
      error: 'Enter a positive number of minutes (0.25 to 30).',
    };
  }

  const numeric = Number(trimmed);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return {
      valid: false,
      seconds: null,
      error: 'Timer duration must be greater than 0.',
    };
  }

  const seconds = unit === 'minutes' ? Math.round(numeric * 60) : Math.trunc(numeric);
  if (seconds < CUSTOM_LEARNING_MIN_SECONDS || seconds > CUSTOM_LEARNING_MAX_SECONDS) {
    return {
      valid: false,
      seconds: null,
      error:
        unit === 'minutes'
          ? 'Per-question time must be between 0.25 min (15s) and 30 mins.'
          : 'Per-question time must be between 15 and 1800 seconds (30 mins).',
    };
  }

  return { valid: true, seconds };
};

export interface MockTimerValidationResult {
  valid: boolean;
  minutes: number | null;
  seconds: number | null;
  error?: string;
}

/**
 * Validates user-entered Mock Mode total quiz duration in whole minutes (1–360 mins).
 */
export const validateMockTimerInput = (
  rawMinutes: string | number | null | undefined
): MockTimerValidationResult => {
  const trimmed = String(rawMinutes ?? '').trim();
  if (!trimmed) {
    return {
      valid: false,
      minutes: null,
      seconds: null,
      error: `Enter total quiz duration in minutes (${CUSTOM_MOCK_MIN_MINUTES} to ${CUSTOM_MOCK_MAX_MINUTES}).`,
    };
  }

  if (!/^\d+$/.test(trimmed)) {
    return {
      valid: false,
      minutes: null,
      seconds: null,
      error: `Enter a whole number of minutes between ${CUSTOM_MOCK_MIN_MINUTES} and ${CUSTOM_MOCK_MAX_MINUTES}.`,
    };
  }

  const minutes = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(minutes) || minutes < CUSTOM_MOCK_MIN_MINUTES || minutes > CUSTOM_MOCK_MAX_MINUTES) {
    return {
      valid: false,
      minutes: null,
      seconds: null,
      error: `Total duration must be between ${CUSTOM_MOCK_MIN_MINUTES} min and ${CUSTOM_MOCK_MAX_MINUTES} mins (6 hours).`,
    };
  }

  return { valid: true, minutes, seconds: minutes * 60 };
};

/**
 * Validates a structured CustomQuizTimerConfig payload before saving locally or calling Supabase RPCs.
 */
export const validateCustomQuizTimerConfig = (
  mode: QuizMode,
  config?: CustomQuizTimerConfig | null
): { valid: boolean; error?: string } => {
  if (!config) return { valid: true };

  if (mode === 'learning') {
    const ltMode = config.learningTimerMode ?? 'untimed';
    if (ltMode !== 'untimed' && ltMode !== 'per_question') {
      return { valid: false, error: 'Invalid Learning Mode timer setting.' };
    }
    if (ltMode === 'per_question') {
      const sec = Number(config.learningSecondsPerQuestion);
      if (
        !Number.isFinite(sec) ||
        !Number.isInteger(sec) ||
        sec < CUSTOM_LEARNING_MIN_SECONDS ||
        sec > CUSTOM_LEARNING_MAX_SECONDS
      ) {
        return {
          valid: false,
          error: `Per-question timer must be between ${CUSTOM_LEARNING_MIN_SECONDS}s and ${CUSTOM_LEARNING_MAX_SECONDS}s.`,
        };
      }
    }
    return { valid: true };
  }

  if (mode === 'mock') {
    if (config.mockTotalDurationSeconds !== undefined && config.mockTotalDurationSeconds !== null) {
      const sec = Number(config.mockTotalDurationSeconds);
      if (
        !Number.isFinite(sec) ||
        !Number.isInteger(sec) ||
        sec < CUSTOM_MOCK_MIN_SECONDS ||
        sec > CUSTOM_MOCK_MAX_SECONDS
      ) {
        return {
          valid: false,
          error: `Mock exam duration must be between ${CUSTOM_MOCK_MIN_MINUTES} min and ${CUSTOM_MOCK_MAX_MINUTES} mins.`,
        };
      }
    }
  }

  return { valid: true };
};

/**
 * Produces a normalized, canonical CustomQuizTimerConfig for persistence.
 */
export const normalizeCustomQuizTimerConfig = (
  mode: QuizMode,
  questionCount: number,
  config?: CustomQuizTimerConfig | null
): CustomQuizTimerConfig => {
  if (mode === 'mock' || mode === 'god') {
    const rawSec = Number(config?.mockTotalDurationSeconds);
    const mockTotalDurationSeconds =
      Number.isFinite(rawSec) &&
      Number.isInteger(rawSec) &&
      rawSec >= CUSTOM_MOCK_MIN_SECONDS &&
      rawSec <= CUSTOM_MOCK_MAX_SECONDS
        ? rawSec
        : computeAutoMockDurationSeconds(questionCount);
    return { mockTotalDurationSeconds };
  }

  const ltMode: LearningTimerMode =
    config?.learningTimerMode === 'per_question' ? 'per_question' : 'untimed';
  if (ltMode === 'per_question') {
    const rawSec = Number(config?.learningSecondsPerQuestion);
    const seconds =
      Number.isFinite(rawSec) &&
      Number.isInteger(rawSec) &&
      rawSec >= CUSTOM_LEARNING_MIN_SECONDS &&
      rawSec <= CUSTOM_LEARNING_MAX_SECONDS
        ? rawSec
        : CUSTOM_LEARNING_DEFAULT_TIMED_SECONDS;
    return {
      learningTimerMode: 'per_question',
      learningSecondsPerQuestion: seconds,
    };
  }

  return {
    learningTimerMode: 'untimed',
    learningSecondsPerQuestion: null,
  };
};

/**
 * Derives initial timer fields for a new or retaken Custom Quiz session.
 * Keeps `remainingTimes` empty `{}` so 300-question Learning sessions don't bloat JSONB;
 * `LearningSession` reads `configuredSecondsPerQuestion` for untouched questions and
 * only writes per-question overrides when pausing/leaving mid-countdown.
 */
export const buildInitialTimerRuntimeFields = (
  mode: QuizMode,
  questionCountOrQuestions: number | Question[],
  config?: CustomQuizTimerConfig | null
): {
  timerConfig: CustomQuizTimerConfig;
  quizTimeRemaining: number;
  remainingTimes: Record<string, number>;
} => {
  const count = Array.isArray(questionCountOrQuestions)
    ? questionCountOrQuestions.length
    : questionCountOrQuestions;
  const timerConfig = normalizeCustomQuizTimerConfig(mode, count, config);

  if (mode === 'mock' || mode === 'god') {
    return {
      timerConfig,
      quizTimeRemaining: timerConfig.mockTotalDurationSeconds ?? computeAutoMockDurationSeconds(count),
      remainingTimes: {},
    };
  }

  return {
    timerConfig,
    quizTimeRemaining: 0,
    remainingTimes: {},
  };
};

/**
 * Converts a persisted custom quiz `timerConfig` into the `LearningTimerPolicy`
 * consumed by `LearningSession` and `QuizSettingsModal`.
 * Returns `undefined` for legacy quizzes that predate custom timer configuration
 * so existing sessions continue respecting the user's legacy settings gracefully.
 */
export const resolveCustomLearningTimerPolicy = (
  timerConfig?: CustomQuizTimerConfig | null
): LearningTimerPolicy | undefined => {
  if (!timerConfig || typeof timerConfig !== 'object' || !timerConfig.learningTimerMode) {
    return undefined;
  }

  if (timerConfig.learningTimerMode === 'per_question') {
    const sec = Number(timerConfig.learningSecondsPerQuestion);
    if (
      Number.isFinite(sec) &&
      sec >= CUSTOM_LEARNING_MIN_SECONDS &&
      sec <= CUSTOM_LEARNING_MAX_SECONDS
    ) {
      return {
        mode: 'per_question',
        secondsPerQuestion: Math.trunc(sec),
        isAdminControlled: false,
      };
    }
  }

  return {
    mode: 'untimed',
    secondsPerQuestion: null,
    isAdminControlled: false,
  };
};

export const areTimerConfigsEqual = (
  a: CustomQuizTimerConfig | null | undefined,
  b: CustomQuizTimerConfig | null | undefined,
  mode: QuizMode,
  questionCount: number
): boolean => {
  const normA = normalizeCustomQuizTimerConfig(mode, questionCount, a);
  const normB = normalizeCustomQuizTimerConfig(mode, questionCount, b);

  if (mode === 'mock' || mode === 'god') {
    return normA.mockTotalDurationSeconds === normB.mockTotalDurationSeconds;
  }

  return (
    normA.learningTimerMode === normB.learningTimerMode &&
    (normA.learningSecondsPerQuestion ?? null) === (normB.learningSecondsPerQuestion ?? null)
  );
};

export const formatMockPaceLabel = (totalMinutes: number, questionCount: number): string => {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0 || questionCount <= 0) {
    return '';
  }
  const secsPerQ = Math.round((totalMinutes * 60) / questionCount);
  if (secsPerQ < 60) return `~${secsPerQ}s / Q`;
  const mins = Math.floor(secsPerQ / 60);
  const rem = secsPerQ % 60;
  return rem === 0 ? `~${mins}m / Q` : `~${mins}m ${rem}s / Q`;
};

export const formatLearningPresetLabel = (seconds: number): string => {
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return rem === 0 ? `${mins}m` : `${mins}m ${rem}s`;
};

export const stripRetakeAttemptSuffix = (name: string | undefined | null): string => {
  const raw = String(name ?? '').trim();
  if (!raw) return 'Custom Quiz';
  const stripped = raw
    .replace(/\s*(\(Retake(?:\s+#?\d+)?\)|\(Attempt\s+#?\d+\))\s*$/i, '')
    .trim();
  return stripped || 'Custom Quiz';
};

export const formatRetakeAttemptName = (
  originalName: string | undefined | null,
  attemptNumber: number
): string => {
  const base = stripRetakeAttemptSuffix(originalName);
  const safeAttempt = Number.isFinite(attemptNumber) && attemptNumber >= 2 ? Math.trunc(attemptNumber) : 2;
  return `${base} (Attempt #${safeAttempt})`;
};
