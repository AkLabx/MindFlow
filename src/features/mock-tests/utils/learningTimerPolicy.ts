/**
 * Shared Learning Mode timer policy utilities (`v1.0.386.8.2`).
 *
 * Single source of truth used across Admin CMS (`SeriesDrawer`, `AdminTestBuilderPage`),
 * Student Catalog/Sync/Detail/Onboarding caches, `PreparedMockExamPage`, and `LearningSession`.
 */

export type LearningTimerMode = 'untimed' | 'per_question';

export interface LearningTimerPolicy {
    mode: LearningTimerMode;
    secondsPerQuestion: number | null;
    isAdminControlled?: boolean;
}

export const LEARNING_TIMER_MIN_SECONDS = 15;
export const LEARNING_TIMER_MAX_SECONDS = 1800; // 30 minutes max per question
export const LEARNING_TIMER_DEFAULT_PER_QUESTION_SECONDS = 60;
export const LEARNING_TIMER_PRESETS_SECONDS = [30, 60, 90, 120, 180, 300] as const;

export const clampPerQuestionSeconds = (value: unknown): number => {
    const parsed = Math.round(Number(value));
    if (!Number.isFinite(parsed) || parsed <= 0) {
        return LEARNING_TIMER_DEFAULT_PER_QUESTION_SECONDS;
    }
    return Math.min(LEARNING_TIMER_MAX_SECONDS, Math.max(LEARNING_TIMER_MIN_SECONDS, parsed));
};

export const normalizeLearningTimerMode = (rawMode: unknown): LearningTimerMode => {
    const normalized = String(rawMode ?? '')
        .trim()
        .toLowerCase();
    return normalized === 'per_question' ? 'per_question' : 'untimed';
};

/**
 * Normalizes a raw DB record, cached catalog object, `ContinueLearningItem`,
 * or `mock_series` row into a canonical `LearningTimerPolicy`.
 */
export const normalizeLearningTimerPolicy = (
    raw: any,
    options?: {
        fromSeriesDefaults?: boolean;
        isAdminControlled?: boolean;
    }
): LearningTimerPolicy => {
    const fromSeries = Boolean(options?.fromSeriesDefaults);
    const isAdminControlled = options?.isAdminControlled;

    if (!raw || typeof raw !== 'object') {
        return {
            mode: 'untimed',
            secondsPerQuestion: null,
            ...(isAdminControlled !== undefined ? { isAdminControlled } : {}),
        };
    }

    const rawAttemptMode = String(raw.attempt_mode ?? raw.testAttemptMode ?? '')
        .trim()
        .toLowerCase();
    if (!fromSeries && rawAttemptMode === 'mock_only') {
        return {
            mode: 'untimed',
            secondsPerQuestion: null,
            ...(isAdminControlled !== undefined ? { isAdminControlled } : {}),
        };
    }

    const rawMode = fromSeries
        ? raw.default_learning_timer_mode ??
          raw.defaultLearningTimerMode ??
          raw.learning_timer_mode ??
          raw.learningTimerMode
        : raw.learning_timer_mode ?? raw.learningTimerMode;

    const rawSeconds = fromSeries
        ? raw.default_learning_question_time_seconds ??
          raw.defaultLearningQuestionTimeSeconds ??
          raw.learning_question_time_seconds ??
          raw.learningQuestionTimeSeconds
        : raw.learning_question_time_seconds ??
          raw.learningQuestionTimeSeconds ??
          raw.secondsPerQuestion;

    const mode = normalizeLearningTimerMode(rawMode);
    if (mode === 'untimed') {
        return {
            mode: 'untimed',
            secondsPerQuestion: null,
            ...(isAdminControlled !== undefined ? { isAdminControlled } : {}),
        };
    }

    return {
        mode: 'per_question',
        secondsPerQuestion: clampPerQuestionSeconds(rawSeconds),
        ...(isAdminControlled !== undefined ? { isAdminControlled } : {}),
    };
};

export const secondsToAdminMinutesInput = (seconds: number | null | undefined): string => {
    const clamped = clampPerQuestionSeconds(seconds ?? LEARNING_TIMER_DEFAULT_PER_QUESTION_SECONDS);
    const minutes = clamped / 60;
    const rounded = Number(minutes.toFixed(2));
    return String(rounded);
};

export const parseAdminMinutesToSeconds = (
    rawMinutes: string | number | null | undefined
): { valid: boolean; seconds: number | null; error?: string } => {
    const trimmed = String(rawMinutes ?? '').trim();
    if (!trimmed) {
        return {
            valid: false,
            seconds: null,
            error: 'Enter time per question in minutes (e.g. 0.5, 1, 1.5, or 2).',
        };
    }

    const numeric = Number(trimmed);
    if (!Number.isFinite(numeric) || numeric <= 0) {
        return {
            valid: false,
            seconds: null,
            error: 'Per-question time must be greater than 0 minutes.',
        };
    }

    const seconds = Math.round(numeric * 60);
    if (seconds < LEARNING_TIMER_MIN_SECONDS || seconds > LEARNING_TIMER_MAX_SECONDS) {
        return {
            valid: false,
            seconds: null,
            error: 'Per-question time must be between 0.25 mins (15s) and 30 mins (1800s).',
        };
    }

    return { valid: true, seconds };
};

export const formatLearningTimerDuration = (seconds: number | null | undefined): string => {
    const safeSeconds = clampPerQuestionSeconds(seconds ?? LEARNING_TIMER_DEFAULT_PER_QUESTION_SECONDS);
    const mins = Math.floor(safeSeconds / 60);
    const remSecs = safeSeconds % 60;
    if (mins === 0) return `${remSecs}s`;
    if (remSecs === 0) return `${mins}m`;
    return `${mins}m ${remSecs}s`;
};

export const formatLearningTimerBadge = (rawOrPolicy: any): string => {
    const policy =
        rawOrPolicy && typeof rawOrPolicy === 'object' && 'mode' in rawOrPolicy && 'secondsPerQuestion' in rawOrPolicy
            ? (rawOrPolicy as LearningTimerPolicy)
            : normalizeLearningTimerPolicy(rawOrPolicy);
    if (policy.mode === 'per_question' && policy.secondsPerQuestion) {
        return `${formatLearningTimerDuration(policy.secondsPerQuestion)} / Q`;
    }
    return 'Untimed';
};

export const formatLearningTimerLongLabel = (rawOrPolicy: any): string => {
    const policy =
        rawOrPolicy && typeof rawOrPolicy === 'object' && 'mode' in rawOrPolicy && 'secondsPerQuestion' in rawOrPolicy
            ? (rawOrPolicy as LearningTimerPolicy)
            : normalizeLearningTimerPolicy(rawOrPolicy);
    if (policy.mode === 'per_question' && policy.secondsPerQuestion) {
        return `${formatLearningTimerDuration(policy.secondsPerQuestion)} per question timer`;
    }
    return 'No Timer (Untimed)';
};

export const formatLearningTimerHintText = (rawOrPolicy: any): string => {
    const policy =
        rawOrPolicy && typeof rawOrPolicy === 'object' && 'mode' in rawOrPolicy && 'secondsPerQuestion' in rawOrPolicy
            ? (rawOrPolicy as LearningTimerPolicy)
            : normalizeLearningTimerPolicy(rawOrPolicy);
    if (policy.mode === 'per_question' && policy.secondsPerQuestion) {
        return `${formatLearningTimerDuration(policy.secondsPerQuestion)} per-question timer with instant answer check, explanations & AI tutor.`;
    }
    return 'Untimed practice with instant answer check, explanations & AI tutor.';
};

/**
 * Validates and serializes Admin Learning Timer fields before Supabase mutations
 * across both `mock_tests` and `mock_series`.
 */
export const resolveValidatedLearningTimerDbFields = (params: {
    attemptMode?: string | null;
    rawTimerMode: unknown;
    rawSeconds: unknown;
    errorMessage?: string;
}): { mode: LearningTimerMode; secondsPerQuestion: number | null } => {
    const normalizedAttempt = String(params.attemptMode ?? '')
        .trim()
        .toLowerCase();
    if (normalizedAttempt === 'mock_only') {
        return { mode: 'untimed', secondsPerQuestion: null };
    }

    const mode = normalizeLearningTimerMode(params.rawTimerMode);
    if (mode === 'untimed') {
        return { mode: 'untimed', secondsPerQuestion: null };
    }

    const parsedSeconds = Number(params.rawSeconds);
    if (
        !Number.isFinite(parsedSeconds) ||
        !Number.isInteger(parsedSeconds) ||
        parsedSeconds < LEARNING_TIMER_MIN_SECONDS ||
        parsedSeconds > LEARNING_TIMER_MAX_SECONDS
    ) {
        throw new Error(
            params.errorMessage ||
                'Learning Mode per-question timer must be between 0.25 mins (15s) and 30 mins (1800s).'
        );
    }

    return {
        mode: 'per_question',
        secondsPerQuestion: parsedSeconds,
    };
};
