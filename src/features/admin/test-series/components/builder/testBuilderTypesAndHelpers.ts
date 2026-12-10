import {
    normalizeMockTestAttemptMode,
    type MockTestAttemptMode,
} from '@/features/mock-tests/api/mockTestsApi';
import {
    normalizeLearningTimerPolicy,
    parseAdminMinutesToSeconds,
    secondsToAdminMinutesInput,
    type LearningTimerMode,
} from '@/features/mock-tests/utils/learningTimerPolicy';
import { normalizeShiftSlot, type ShiftSlot } from '@/features/mock-tests/utils/shiftMetadata';
import {
    normalizeMockTestSections,
    type MockTestSectionConfig,
    type TestScoringMode,
} from '@/features/mock-tests/utils/testBlueprint';

export type StepNumber = 1 | 2 | 3 | 4;

export interface TestFormState {
    series_id: string;
    name: string;
    description: string;
    test_type: 'MOCK' | 'PYQ';
    attempt_mode: MockTestAttemptMode;
    learning_timer_mode: LearningTimerMode;
    learning_question_time_minutes: string;
    shift_slot: ShiftSlot | '';
    shift_timing: string;
    duration_minutes: string;
    total_marks: string;
    passing_marks: string;
    negative_marks: string;
    scoring_mode: TestScoringMode;
    merit_total_marks: string;
    sections: MockTestSectionConfig[];
    display_order: string;
    release_date: string;
    expiry_date: string;
    question_ids: string[];
    is_published: boolean;
    is_free_demo: boolean;
    is_live: boolean;
    live_start_at: string;
    live_end_at: string;
}

export type FieldKey =
    | 'name'
    | 'series_id'
    | 'display_order'
    | 'duration_minutes'
    | 'learning_question_time_minutes'
    | 'total_marks'
    | 'passing_marks'
    | 'negative_marks'
    | 'merit_total_marks'
    | 'release_date'
    | 'expiry_date'
    | 'live_end_at';

export interface ExamPreset {
    id: string;
    label: string;
    summary: string;
    duration_minutes: string;
    total_marks: string;
    passing_marks: string;
    negative_marks: string;
    scoring_mode?: TestScoringMode;
    merit_total_marks?: string;
}

export interface TestBuilderValidation {
    fieldErrors: Partial<Record<FieldKey, string>>;
    step1Invalid: FieldKey[];
    step2Invalid: FieldKey[];
    publishErrors: string[];
    warnings: string[];
    hasFieldErrors: boolean;
    canPublish: boolean;
    parsed: {
        durationMinutes: number;
        learningQuestionTimeSeconds: number | null;
        totalMarks: number;
        passingMarks: number;
        negativeMarks: number;
        meritTotalMarks: number | null;
        displayOrder: number;
    };
}

export const EXAM_PRESETS: ExamPreset[] = [
    {
        id: 'bpsc-tre',
        label: 'BPSC TRE',
        summary: '150m · 150 Paper / 120 Merit · Q:30% · No -ve',
        duration_minutes: '150',
        total_marks: '150',
        passing_marks: '9',
        negative_marks: '0',
        scoring_mode: 'qualifying_plus_merit',
        merit_total_marks: '120',
    },
    {
        id: 'bpsc-prelims',
        label: 'BPSC Prelims',
        summary: '120m · 150M · Pass 95 · -0.33',
        duration_minutes: '120',
        total_marks: '150',
        passing_marks: '95',
        negative_marks: '0.33',
        scoring_mode: 'standard',
        merit_total_marks: '',
    },
    {
        id: 'bpsc-sectional',
        label: 'BPSC Sectional',
        summary: '45m · 50M · Pass 30 · -0.33',
        duration_minutes: '45',
        total_marks: '50',
        passing_marks: '30',
        negative_marks: '0.33',
        scoring_mode: 'standard',
        merit_total_marks: '',
    },
    {
        id: 'general-ssc',
        label: 'General / SSC',
        summary: '60m · 100M · Pass 33 · -0.25',
        duration_minutes: '60',
        total_marks: '100',
        passing_marks: '33',
        negative_marks: '0.25',
        scoring_mode: 'standard',
        merit_total_marks: '',
    },
];

export const STEP_1_FIELDS: FieldKey[] = ['name', 'series_id', 'display_order'];
export const STEP_2_FIELDS: FieldKey[] = [
    'duration_minutes',
    'learning_question_time_minutes',
    'total_marks',
    'passing_marks',
    'negative_marks',
    'merit_total_marks',
    'expiry_date',
    'live_end_at',
];

export const STEPS: { number: StepNumber; label: string; shortLabel: string; nextLabel?: string }[] = [
    { number: 1, label: 'Basic Details', shortLabel: 'Basics', nextLabel: 'Timing & Schedule' },
    { number: 2, label: 'Timing & Schedule', shortLabel: 'Timing', nextLabel: 'Select Questions' },
    { number: 3, label: 'Select Questions', shortLabel: 'Questions', nextLabel: 'Review & Publish' },
    { number: 4, label: 'Review & Publish', shortLabel: 'Publish' },
];

export const INPUT_BASE_CLASS =
    'w-full min-h-[44px] px-4 py-2.5 text-base sm:text-sm rounded-xl border bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white outline-none transition-colors focus:ring-2 focus:ring-indigo-500 user-invalid:border-red-500';
export const VALID_BORDER_CLASS = 'border-slate-200 dark:border-slate-700';
export const ERROR_BORDER_CLASS = 'border-red-500 dark:border-red-500 focus:ring-red-500';

export const parseStepParam = (raw: string | null): StepNumber => {
    const num = Number(raw);
    if (!Number.isFinite(num) || raw === null || raw.trim() === '') return 1;
    const clamped = Math.min(4, Math.max(1, Math.trunc(num)));
    return clamped as StepNumber;
};

export const toLocalDateTimeInput = (iso?: string | null): string => {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

export const fromLocalDateTimeInput = (val: string): string | null => {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const date = new Date(trimmed);
    if (Number.isNaN(date.getTime())) return null;
    return date.toISOString();
};

export const parseStrictNumber = (raw: string): number => {
    const trimmed = raw.trim();
    if (!trimmed) return Number.NaN;
    return Number(trimmed);
};

export const isInstantOnlyAttemptMode = (mode?: string | null): boolean =>
    normalizeMockTestAttemptMode(mode) === 'instant_only';

export const applySeriesDefaultsToTestForm = (
    prev: TestFormState,
    matchedSeries: {
        series_type?: string | null;
        default_attempt_mode?: string | null;
        default_learning_timer_mode?: string | null;
        default_learning_question_time_seconds?: number | null;
    } | null | undefined,
    extraPatch?: Partial<TestFormState>
): TestFormState => {
    if (!matchedSeries) return { ...prev, ...extraPatch };
    const nextTestType: 'MOCK' | 'PYQ' = matchedSeries.series_type === 'PYQ' ? 'PYQ' : 'MOCK';
    const rawDefaultMode = matchedSeries.default_attempt_mode;
    const hasExplicitMode =
        rawDefaultMode === 'mock_only' ||
        rawDefaultMode === 'instant_only' ||
        rawDefaultMode === 'both';

    const hasExplicitLearningDefaults =
        matchedSeries.default_learning_timer_mode === 'untimed' ||
        matchedSeries.default_learning_timer_mode === 'per_question';
    const seriesLearningPolicy = hasExplicitLearningDefaults
        ? normalizeLearningTimerPolicy(matchedSeries, { fromSeriesDefaults: true })
        : null;
    const learningTimerPatch: Partial<TestFormState> = seriesLearningPolicy
        ? {
              learning_timer_mode: seriesLearningPolicy.mode,
              learning_question_time_minutes:
                  seriesLearningPolicy.mode === 'per_question'
                      ? secondsToAdminMinutesInput(seriesLearningPolicy.secondsPerQuestion)
                      : prev.learning_question_time_minutes || '1',
          }
        : {};

    if (!hasExplicitMode) {
        return { ...prev, ...learningTimerPatch, ...extraPatch, test_type: nextTestType };
    }

    const nextMode = rawDefaultMode as MockTestAttemptMode;
    if (nextMode === 'instant_only') {
        return {
            ...prev,
            ...learningTimerPatch,
            ...extraPatch,
            test_type: nextTestType,
            attempt_mode: nextMode,
            duration_minutes: '0',
            passing_marks: '0',
            negative_marks: '0',
        };
    }

    return {
        ...prev,
        ...(nextMode === 'both' ? learningTimerPatch : {}),
        ...extraPatch,
        test_type: nextTestType,
        attempt_mode: nextMode,
        duration_minutes:
            !prev.duration_minutes || Number(prev.duration_minutes) <= 0 ? '60' : prev.duration_minutes,
        passing_marks:
            prev.attempt_mode === 'instant_only' && Number(prev.passing_marks) === 0
                ? '33'
                : prev.passing_marks,
        negative_marks:
            prev.attempt_mode === 'instant_only' && Number(prev.negative_marks) === 0
                ? '0.25'
                : prev.negative_marks,
    };
};

export const buildFormState = (test: any | undefined, defaultSeriesId: string): TestFormState => {
    const attemptMode = normalizeMockTestAttemptMode(test?.attempt_mode);
    const instantOnly = attemptMode === 'instant_only';
    const learningPolicy = normalizeLearningTimerPolicy(test);
    return {
        series_id: test?.series_id ?? defaultSeriesId,
        name: test?.name ?? '',
        description: test?.description ?? '',
        test_type: test?.test_type === 'PYQ' ? 'PYQ' : 'MOCK',
        attempt_mode: attemptMode,
        learning_timer_mode: learningPolicy.mode,
        learning_question_time_minutes:
            learningPolicy.mode === 'per_question'
                ? secondsToAdminMinutesInput(learningPolicy.secondsPerQuestion)
                : '1',
        shift_slot: normalizeShiftSlot(test?.shift_slot) ?? '',
        shift_timing: typeof test?.shift_timing === 'string' ? test.shift_timing : '',
        duration_minutes: String(test?.duration_minutes ?? (instantOnly ? 0 : 60)),
        total_marks: String(test?.total_marks ?? 100),
        passing_marks: String(test?.passing_marks ?? (instantOnly ? 0 : 33)),
        negative_marks: String(test?.negative_marks ?? (instantOnly ? 0 : 0.25)),
        scoring_mode:
            test?.scoring_mode === 'qualifying_plus_merit' ? 'qualifying_plus_merit' : 'standard',
        merit_total_marks:
            test?.merit_total_marks !== null &&
            test?.merit_total_marks !== undefined &&
            Number(test.merit_total_marks) > 0
                ? String(test.merit_total_marks)
                : '',
        sections: normalizeMockTestSections(test?.sections),
        display_order: String(test?.display_order ?? 0),
        release_date: toLocalDateTimeInput(test?.release_date),
        expiry_date: toLocalDateTimeInput(test?.expiry_date),
        question_ids: Array.isArray(test?.question_ids) ? [...test.question_ids] : [],
        is_published: Boolean(test?.is_published),
        is_free_demo: Boolean(test?.is_free_demo),
        is_live: Boolean(test?.is_live),
        live_start_at: toLocalDateTimeInput(test?.live_start_at),
        live_end_at: toLocalDateTimeInput(test?.live_end_at),
    };
};

export const computeTestBuilderValidation = (
    formData: TestFormState,
    missingQuestionCount: number
): TestBuilderValidation => {
    const fieldErrors: Partial<Record<FieldKey, string>> = {};
    const isInstantOnly = isInstantOnlyAttemptMode(formData.attempt_mode);

    const rawDuration = formData.duration_minutes.trim();
    const durationMinutes =
        isInstantOnly && rawDuration === ''
            ? 0
            : isInstantOnly
              ? 0
              : parseStrictNumber(formData.duration_minutes);
    const totalMarks = parseStrictNumber(formData.total_marks);
    const rawPassing = formData.passing_marks.trim();
    const passingMarks =
        isInstantOnly && rawPassing === '' ? 0 : parseStrictNumber(formData.passing_marks);
    const rawNegative = formData.negative_marks.trim();
    const negativeMarks =
        isInstantOnly && rawNegative === '' ? 0 : parseStrictNumber(formData.negative_marks);
    const rawMerit = formData.merit_total_marks.trim();
    const parsedMeritRaw =
        formData.scoring_mode === 'qualifying_plus_merit' && rawMerit !== ''
            ? parseStrictNumber(rawMerit)
            : null;
    const meritTotalMarks =
        parsedMeritRaw !== null && Number.isFinite(parsedMeritRaw) && parsedMeritRaw > 0
            ? parsedMeritRaw
            : null;
    const displayOrder = parseStrictNumber(formData.display_order);

    if (!formData.name.trim()) {
        fieldErrors.name = 'Test Name is required.';
    }
    if (!formData.series_id) {
        fieldErrors.series_id = 'Select a Test Series before saving.';
    }
    if (!Number.isFinite(displayOrder) || !Number.isInteger(displayOrder) || displayOrder < 0) {
        fieldErrors.display_order = 'Display order must be a whole number (0 or greater).';
    }
    if (!isInstantOnly) {
        if (!Number.isFinite(durationMinutes) || !Number.isInteger(durationMinutes) || durationMinutes <= 0) {
            fieldErrors.duration_minutes = 'Duration must be a whole number greater than 0 minutes.';
        }
    }

    const supportsLearningMode = formData.attempt_mode !== 'mock_only';
    let learningQuestionTimeSeconds: number | null = null;
    if (supportsLearningMode && formData.learning_timer_mode === 'per_question') {
        const parsedLearning = parseAdminMinutesToSeconds(formData.learning_question_time_minutes);
        if (!parsedLearning.valid || !parsedLearning.seconds) {
            fieldErrors.learning_question_time_minutes =
                parsedLearning.error || 'Enter a valid per-question timer (0.25–30 minutes).';
        } else {
            learningQuestionTimeSeconds = parsedLearning.seconds;
        }
    }
    if (!Number.isFinite(totalMarks) || totalMarks <= 0) {
        fieldErrors.total_marks = 'Total marks must be greater than 0.';
    }
    if (
        !Number.isFinite(passingMarks) ||
        passingMarks < 0 ||
        (Number.isFinite(totalMarks) && passingMarks > totalMarks)
    ) {
        fieldErrors.passing_marks = 'Passing marks must be between 0 and Total Marks.';
    }
    if (!Number.isFinite(negativeMarks) || negativeMarks < 0) {
        fieldErrors.negative_marks = 'Negative marks must be 0 or greater.';
    }
    if (formData.scoring_mode === 'qualifying_plus_merit') {
        if (parsedMeritRaw === null || !Number.isFinite(parsedMeritRaw) || parsedMeritRaw <= 0) {
            fieldErrors.merit_total_marks =
                'Merit total marks must be greater than 0 (e.g. 120 for BPSC TRE).';
        } else if (Number.isFinite(totalMarks) && parsedMeritRaw > totalMarks) {
            fieldErrors.merit_total_marks =
                'Merit total marks cannot exceed Total Paper Marks.';
        }
    }
    if (formData.release_date.trim() && formData.expiry_date.trim()) {
        const rel = new Date(formData.release_date);
        const exp = new Date(formData.expiry_date);
        if (!Number.isNaN(rel.getTime()) && !Number.isNaN(exp.getTime()) && exp <= rel) {
            fieldErrors.expiry_date = 'Expiry date must be after Release date.';
        }
    }
    if (formData.is_live && formData.live_start_at.trim() && formData.live_end_at.trim()) {
        const start = new Date(formData.live_start_at);
        const end = new Date(formData.live_end_at);
        if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end <= start) {
            fieldErrors.live_end_at = 'Live Window End must be after Live Window Start.';
        }
    }

    const step1Invalid = STEP_1_FIELDS.filter(k => Boolean(fieldErrors[k]));
    const step2Invalid = STEP_2_FIELDS.filter(k => Boolean(fieldErrors[k]));

    const publishErrors: string[] = [];
    if (formData.question_ids.length === 0) {
        publishErrors.push('At least one question must be added before publishing.');
    } else {
        const dupCount = formData.question_ids.length - new Set(formData.question_ids).size;
        if (dupCount > 0) {
            publishErrors.push(`Found ${dupCount} duplicate question(s). Remove duplicates before publishing.`);
        }
        if (missingQuestionCount > 0) {
            publishErrors.push(
                `Found ${missingQuestionCount} missing or soft-deleted question(s). Prune missing questions before publishing.`
            );
        }
    }

    const warnings: string[] = [];
    if (!formData.description.trim()) {
        warnings.push('Test description is empty — students see this on the test detail screen.');
    }

    const hasFieldErrors = Object.keys(fieldErrors).length > 0;
    const canPublish = !hasFieldErrors && publishErrors.length === 0;

    return {
        fieldErrors,
        step1Invalid,
        step2Invalid,
        publishErrors,
        warnings,
        hasFieldErrors,
        canPublish,
        parsed: {
            durationMinutes,
            learningQuestionTimeSeconds,
            totalMarks,
            passingMarks,
            negativeMarks,
            meritTotalMarks,
            displayOrder,
        },
    };
};
