import { DB_TABLES } from '@/config/dbTables';
import { db } from '@/lib/db';
import type { Question } from '@/types/models';
import type { CanonicalExam } from '@/features/dashboard/constants/examRegistry';
import {
    extractShiftBadgeInfo,
    normalizeShiftSlot,
    type ShiftSlot,
} from '../utils/shiftMetadata';
import {
    normalizeMockTestSections,
    resolveEffectiveMeritTotalMarks,
    type MockTestSectionConfig,
    type SectionScoreResult,
    type TestScoringMode,
} from '../utils/testBlueprint';
import {
    normalizeLearningTimerPolicy,
    type LearningTimerMode,
} from '../utils/learningTimerPolicy';

export type MockSeriesType = 'MOCK' | 'PYQ';
export type MockTestType = 'MOCK' | 'PYQ';
export type MockTestAttemptMode = 'mock_only' | 'instant_only' | 'both';
export type StudentAttemptMode = 'mock' | 'instant';
export type CourseType = 'mock_series' | 'bundle' | 'video' | 'pdf';

export interface TestLeaderboardEntry {
    rank: number;
    user_id: string;
    display_name: string;
    avatar_url: string | null;
    score: number;
    accuracy: number;
    time_taken_seconds: number | null;
    completed_at: string | null;
    is_current_user: boolean;
}

export interface PreparedMockSeriesItem {
    id: string;
    category_id: string;
    name: string;
    slug?: string;
    description?: string | null;
    thumbnail_url?: string | null;
    series_type: MockSeriesType;
    default_attempt_mode?: MockTestAttemptMode;
    default_learning_timer_mode?: LearningTimerMode;
    default_learning_question_time_seconds?: number | null;
    course_type?: CourseType;
    price_inr?: number;
    mrp_inr?: number | null;
    validity_days?: number;
    free_demo_count?: number;
    is_premium: boolean;
    is_published: boolean;
    category_name: string;
    test_count: number;
    target_route?: string | null;
    included_series_ids?: string[];
}

export interface AttemptStatusLookupEntry {
    latestCompletedAttemptId?: string | null;
    activeInProgressAttemptId?: string | null;
    activeInProgressMode?: StudentAttemptMode | null;
    mockInProgressAttemptId?: string | null;
    instantInProgressAttemptId?: string | null;
    mockCompletedAttemptId?: string | null;
    instantCompletedAttemptId?: string | null;
}

export interface PreparedMockTestItem {
    id: string;
    series_id: string;
    name: string;
    description?: string | null;
    test_type: MockTestType;
    attempt_mode?: MockTestAttemptMode;
    learning_timer_mode?: LearningTimerMode;
    learning_question_time_seconds?: number | null;
    display_order: number;
    duration_minutes: number;
    total_marks: number;
    passing_marks: number;
    negative_marks: number;
    sections?: MockTestSectionConfig[];
    scoring_mode?: TestScoringMode;
    merit_total_marks?: number | null;
    question_ids: string[];
    question_count: number;
    is_published: boolean;
    is_free_demo?: boolean;
    is_live?: boolean;
    live_start_at?: string | null;
    live_end_at?: string | null;
    release_date?: string | null;
    expiry_date?: string | null;
    is_upcoming_locked?: boolean;
    created_at?: string | null;
    shift_slot: ShiftSlot | null;
    shift_timing: string | null;
    track_key?: string | null;
    schedule_day?: number | null;
    latest_completed_attempt_id?: string | null;
    active_in_progress_attempt_id?: string | null;
    active_in_progress_mode?: StudentAttemptMode | null;
    mock_in_progress_attempt_id?: string | null;
    instant_in_progress_attempt_id?: string | null;
    mock_completed_attempt_id?: string | null;
    instant_completed_attempt_id?: string | null;
    series_name: string;
    series_is_premium: boolean;
    series_price_inr?: number;
    category_id: string | null;
    category_name: string;
    is_full_length: boolean;
    is_free: boolean;
    is_attempted: boolean;
}

export interface PreparedMockTestsResult {
    exam: CanonicalExam;
    categories: any[];
    series: PreparedMockSeriesItem[];
    tests: PreparedMockTestItem[];
    attemptedTestIds: string[];
    fetchedAt: number;
    source: 'cache' | 'network';
}

export interface MockCatalogCachePayload {
    categories: any[];
    series: any[];
    tests: any[];
    bundleItemsBySeries?: Record<string, string[]>;
    fetchedAt: number;
}

export interface MockHomeCachePayload {
    categories?: any[];
    recommendedSeries?: any[];
    fetchedAt: number;
}

export interface MockQuestionPeerStat {
    question_id: string;
    total_participants: number;
    answered_count: number;
    correct_count: number;
    correct_percentage: number;
    avg_time_seconds: number | null;
}

export type QuestionPaceCategory =
    | 'fast_correct'
    | 'slow_correct'
    | 'fast_wrong'
    | 'slow_wrong'
    | 'unmeasured'
    | 'unattempted';

export interface UserTestAttemptItem {
    id: string;
    test_id: string;
    start_time: string | null;
    end_time: string | null;
    time_taken_seconds: number | null;
    score: number;
    accuracy: number;
    status: 'in_progress' | 'completed' | 'abandoned';
    attempt_mode?: StudentAttemptMode;
    is_qualified?: boolean;
    selected_language_track?: string | null;
    section_results?: SectionScoreResult[] | null;
    created_at: string | null;
}

export interface CachedUserAttemptsPayload {
    ids: string[];
    attemptLookup?: Record<string, AttemptStatusLookupEntry>;
    fetchedAt: number;
}

export interface SeriesProgressStats {
    totalTests: number;
    completedTestsCount: number;
    inProgressTestIds: string[];
    completionPercent: number;
    bestScoreMarks: number | null;
    bestScoreTotalMarks: number | null;
    bestScorePercent: number | null;
    averageScorePercent: number | null;
    averageScoreMarks: number | null;
    uniformTotalMarks: number | null;
    overallAccuracyPercent: number | null;
    totalTimeSpentSeconds: number;
    latestCompletedTestId: string | null;
    activeInProgressAttempt: { testId: string; attemptId: string } | null;
    bestAttemptByTestId: Record<string, UserTestAttemptItem>;
    mockCompletedTestsCount?: number;
    instantCompletedTestsCount?: number;
    mockBestScoreMarks?: number | null;
    mockAverageScorePercent?: number | null;
    mockOverallAccuracyPercent?: number | null;
    inProgressByTestIdAndMode?: Record<string, { mock?: string; instant?: string }>;
    completedByTestIdAndMode?: Record<string, { mock?: UserTestAttemptItem; instant?: UserTestAttemptItem }>;
}

export type PreparedMockPaletteStatus =
    | 'not_visited'
    | 'not_answered'
    | 'answered'
    | 'marked_for_review'
    | 'answered_and_marked';

export interface PreparedMockActiveAttemptState {
    attemptId: string;
    testId: string;
    userId: string;
    status: 'in_progress' | 'completed' | 'abandoned';
    attemptMode?: StudentAttemptMode;
    startedAt: string;
    updatedAt: string;
    totalDurationSeconds: number;
    remainingSeconds: number;
    elapsedSeconds: number;
    currentIndex: number;
    answers: Record<string, string>;
    markedForReview: string[];
    visitedQuestionIds: string[];
    timeSpentByQuestion: Record<string, number>;
    learningRemainingTimes?: Record<string, number>;
    timedOutQuestionIds?: Record<string, boolean>;
    selectedLanguageTrack?: string | null;
    tabSwitchCount?: number;
    remotePersisted: boolean;
}

export interface PreparedMockScoreSummary {
    score: number;
    accuracy: number;
    correctCount: number;
    wrongCount: number;
    unansweredCount: number;
    attemptedCount: number;
    totalQuestions: number;
    validQuestions?: number;
    deletedCount?: number;
    effectiveMarksPerQuestion?: number;
    effectiveNegativeMarks?: number;
    totalMarks: number;
    passingMarks: number;
    negativeMarks: number;
    marksPerQuestion: number;
    positiveMarks: number;
    negativeDeduction: number;
    maxPossibleMarks: number;
    passed: boolean;
    scoringMode?: TestScoringMode;
    meritScore?: number;
    meritTotalMarks?: number;
    rawTotalScore?: number;
    rawTotalMarks?: number;
    isQualified?: boolean;
    qualifyingSections?: SectionScoreResult[];
    meritSections?: SectionScoreResult[];
    sectionResults?: SectionScoreResult[];
}

export interface PreparedMockSubmitResult {
    attempt: UserTestAttemptItem;
    summary: PreparedMockScoreSummary;
    remoteSynced: boolean;
}

export interface ActiveAttemptCbtMeta {
    markedForReview?: unknown[];
    visitedQuestionIds?: unknown[];
    currentIndex?: unknown;
    remainingSeconds?: unknown;
    timeSpentByQuestion?: Record<string, unknown>;
    learningRemainingTimes?: Record<string, unknown>;
    timedOutQuestionIds?: Record<string, unknown> | unknown[];
    attemptMode?: unknown;
    selectedLanguageTrack?: unknown;
    updatedAt?: unknown;
}

export interface PreparedMockCompletedAttemptDetail {
    id: string;
    test_id: string;
    user_id: string;
    start_time: string | null;
    end_time: string | null;
    time_taken_seconds: number | null;
    score: number;
    accuracy: number;
    status: 'completed' | 'in_progress' | 'abandoned';
    attempt_mode?: StudentAttemptMode;
    is_qualified?: boolean;
    selected_language_track?: string | null;
    section_results?: SectionScoreResult[] | null;
    answers: Record<string, string>;
    time_spent_by_question?: Record<string, number> | null;
    pending_server_score?: boolean;
    integrity_flagged?: boolean;
    tab_switch_count?: number;
    created_at?: string | null;
}

export interface PreparedMockSubjectBreakdown {
    subject: string;
    totalQuestions: number;
    attemptedCount: number;
    correctCount: number;
    wrongCount: number;
    unansweredCount: number;
    marks: number;
    positiveMarks: number;
    negativeDeduction: number;
    maxMarks: number;
    accuracy: number;
    timeSpentSeconds: number | null;
    avgSecondsPerQuestion: number | null;
    timeSharePercent: number | null;
    sectionId?: string;
    sectionRole?: 'qualifying' | 'merit' | 'standard';
    qualified?: boolean;
    qualifyingMinMarks?: number | null;
    subRows?: PreparedMockSubjectBreakdown[];
}

export interface ContinueLearningItem {
    attemptId: string;
    testId: string;
    seriesId: string | null;
    categoryId: string | null;
    testName: string;
    seriesName: string;
    categoryName: string;
    status: 'in_progress' | 'completed';
    answeredCount: number;
    totalQuestions: number;
    attemptMode?: StudentAttemptMode;
    testAttemptMode?: MockTestAttemptMode;
    learningTimerMode?: LearningTimerMode;
    learningQuestionTimeSeconds?: number | null;
    remainingSeconds: number | null;
    durationMinutes: number;
    score: number;
    totalMarks: number;
    passingMarks: number;
    accuracy: number;
    timeTakenSeconds: number | null;
    activityAt: string;
    release_date: string | null;
    expiry_date: string | null;
    is_published: boolean;
    series_is_published: boolean;
    category_is_active: boolean;
}

export interface ResolvedContinueLearningTestMeta {
    seriesId: string | null;
    categoryId: string | null;
    testName: string;
    seriesName: string;
    categoryName: string;
    totalQuestions: number;
    durationMinutes: number;
    totalMarks: number;
    passingMarks: number;
    testAttemptMode?: MockTestAttemptMode;
    learningTimerMode?: LearningTimerMode;
    learningQuestionTimeSeconds?: number | null;
    release_date: string | null;
    expiry_date: string | null;
    is_published: boolean;
    series_is_published: boolean;
    category_is_active: boolean;
}

export interface PublishedMockSeriesCatalogItem {
    id: string;
    category_id: string;
    name: string;
    slug?: string;
    description?: string | null;
    thumbnail_url?: string | null;
    series_type: MockSeriesType;
    course_type: CourseType;
    price_inr: number;
    mrp_inr: number | null;
    validity_days: number;
    free_demo_count: number;
    is_premium: boolean;
    is_published: boolean;
    created_at?: string | null;
    category_name: string;
    published_test_count: number;
    default_attempt_mode?: MockTestAttemptMode;
    default_learning_timer_mode?: LearningTimerMode;
    default_learning_question_time_seconds?: number | null;
    target_route: string | null;
    included_series_ids: string[];
    [DB_TABLES.MOCK.CATEGORIES]?: {
        id: string;
        name: string;
        is_active: boolean;
    } | null;
}

export interface PublishedMockSeriesCatalogResult {
    categories: any[];
    series: PublishedMockSeriesCatalogItem[];
    fetchedAt: number;
    source: 'cache' | 'network';
}

export interface UserCourseEntitlementItem {
    id: string;
    user_id: string;
    student_id_snapshot: string;
    series_id: string;
    series_name?: string | null;
    course_type: CourseType;
    target_route: string | null;
    included_series_ids?: string[];
    payment_id: string | null;
    status: 'pending' | 'active' | 'expired' | 'revoked';
    starts_at: string;
    valid_until: string;
    created_at: string;
    updated_at: string;
}

export interface UserPaymentReceiptItem {
    id: string;
    user_id: string;
    order_code: string;
    razorpay_order_id: string | null;
    razorpay_payment_id: string | null;
    amount_inr: number;
    currency: string;
    status: string;
    plan_purchased: string;
    series_id: string | null;
    series_name: string;
    course_type: CourseType;
    target_route: string | null;
    validity_days: number | null;
    valid_until: string | null;
    payment_method: 'upi_manual' | 'admin_grant' | 'razorpay';
    upi_reference: string | null;
    student_id_snapshot: string | null;
    admin_note: string | null;
    created_at: string;
}

export interface CoursePaymentRequestResult {
    ok: boolean;
    payment_id: string;
    order_code: string;
    status: 'pending_verification';
    student_id: string;
    amount_inr: number;
    series_id: string;
    series_name: string;
    target_route: string;
    validity_days: number;
    upi_reference: string;
    created_at: string;
}

export interface MockTestAccessResolution {
    unlocked: boolean;
    reason: 'free_series' | 'entitled' | 'free_demo' | 'locked_paid';
    isPaidSeries: boolean;
    isFreeDemo: boolean;
    hasActiveEntitlement: boolean;
    priceInr: number;
    mrpInr: number | null;
    validityDays: number;
    validUntil: string | null;
    freeDemoCount: number;
}

export const MOCK_SWR_STALE_TIMES_MS = {
    CATALOG: 5 * 60 * 1000,
    TEST_DETAILS: 5 * 60 * 1000,
    SERIES_BUNDLE: 5 * 60 * 1000,
    QUESTIONS: 15 * 60 * 1000,
    ATTEMPTS: 2 * 60 * 1000,
    LEADERBOARD: 60 * 1000,
    QUESTION_STATS: 2 * 60 * 1000,
    ENTITLEMENTS: 2 * 60 * 1000,
    RECEIPTS: 2 * 60 * 1000,
    LIVE_TESTS: 2 * 60 * 1000,
} as const;

export const MOCK_CACHE_INVALIDATED_EVENT = 'mindflow:mock-cache-invalidated';
export const MOCK_CACHE_VERSION_KEY = 'mindflow_mock_cache_epoch_v1';

export const MOCK_CATALOG_STORAGE_KEY = 'mindflow_prepared_mock_catalog_v1';
export const MOCK_CATALOG_IDB_KEY = 'prepared_mock_catalog_v1';
export const MOCK_HOME_STORAGE_KEY = 'mindflow_mock_home_cache_v1';
export const MOCK_HOME_IDB_KEY = 'mock_home_cache_v1';
export const MOCK_ATTEMPTS_STORAGE_PREFIX = 'mindflow_mock_attempts_v1_';
export const MOCK_ATTEMPTS_IDB_PREFIX = 'mock_attempts_v1_';
export const MOCK_TEST_DETAIL_STORAGE_PREFIX = 'mindflow_mock_test_detail_v1_';
export const MOCK_TEST_DETAIL_IDB_PREFIX = 'mock_test_detail_v1_';
export const MOCK_TEST_ATTEMPTS_STORAGE_PREFIX = 'mindflow_mock_test_attempts_v1_';
export const MOCK_TEST_ATTEMPTS_IDB_PREFIX = 'mock_test_attempts_v1_';
export const MOCK_SAVED_TESTS_STORAGE_PREFIX = 'mindflow_saved_mock_tests_v1_';
export const MOCK_SAVED_TESTS_IDB_PREFIX = 'saved_mock_tests_v1_';
export const MOCK_TEST_QUESTIONS_STORAGE_PREFIX = 'mindflow_mock_test_questions_v1_';
export const MOCK_TEST_QUESTIONS_IDB_PREFIX = 'mock_test_questions_v1_';
export const MOCK_ACTIVE_QUESTIONS_IDB_PREFIX = 'mock_active_questions_v1_';
export const MOCK_TEST_QUESTIONS_LRU_IDB_KEY = 'mock_test_questions_lru_v1';
export const MAX_CACHED_QUESTION_BANKS = 10;
export const MOCK_ACTIVE_ATTEMPT_STORAGE_PREFIX = 'mindflow_mock_active_attempt_v1_';
export const MOCK_ACTIVE_ATTEMPT_IDB_PREFIX = 'mock_active_attempt_v1_';
export const MOCK_CONTINUE_LEARNING_STORAGE_PREFIX = 'mindflow_mock_continue_learning_v1_';
export const MOCK_CONTINUE_LEARNING_IDB_PREFIX = 'mock_continue_learning_v1_';
export const MOCK_SERIES_BUNDLE_STORAGE_PREFIX = 'mindflow_mock_series_bundle_v1_';
export const MOCK_SERIES_BUNDLE_IDB_PREFIX = 'mock_series_bundle_v1_';
export const MOCK_SERIES_ATTEMPTS_STORAGE_PREFIX = 'mindflow_mock_series_attempts_v1_';
export const MOCK_SERIES_ATTEMPTS_IDB_PREFIX = 'mock_series_attempts_v1_';
export const MOCK_LEADERBOARD_STORAGE_PREFIX = 'mindflow_mock_leaderboard_v1_';
export const MOCK_LEADERBOARD_IDB_PREFIX = 'mock_leaderboard_v1_';
export const MOCK_SERIES_CATALOG_STORAGE_KEY = 'mindflow_mock_series_catalog_v1';
export const MOCK_SERIES_CATALOG_IDB_KEY = 'mock_series_catalog_v1';
export const MOCK_ENTITLEMENTS_STORAGE_PREFIX = 'mindflow_course_entitlements_v1_';
export const MOCK_ENTITLEMENTS_IDB_PREFIX = 'course_entitlements_v1_';
export const MOCK_RECEIPTS_STORAGE_PREFIX = 'mindflow_payment_receipts_v1_';
export const MOCK_RECEIPTS_IDB_PREFIX = 'payment_receipts_v1_';
export const MOCK_LIVE_TESTS_STORAGE_KEY = 'mindflow_live_mock_tests_v1';
export const MOCK_LIVE_TESTS_IDB_KEY = 'live_mock_tests_v1';
export const MOCK_QUESTION_STATS_STORAGE_PREFIX = 'mindflow_mock_question_stats_v1_';
export const MOCK_QUESTION_STATS_IDB_PREFIX = 'mock_question_stats_v1_';
export const MOCK_SOLUTION_FEEDBACK_STORAGE_PREFIX = 'mindflow_mock_solution_feedback_v1_';
export const MOCK_SOLUTION_FEEDBACK_IDB_PREFIX = 'mock_solution_feedback_v1_';
export const MOCK_ATTEMPT_DETAIL_STORAGE_PREFIX = 'mindflow_mock_attempt_detail_';
export const MOCK_ATTEMPT_DETAIL_IDB_PREFIX = 'mindflow_mock_attempt_detail_idb_';
export const MOCK_ATTEMPT_TIMING_STORAGE_PREFIX = 'mindflow_mock_attempt_timing_';
export const MOCK_ATTEMPT_TIMING_IDB_PREFIX = 'mindflow_mock_attempt_timing_idb_';

export const UUID_CHUNK_SIZE = 100;
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const mockMemoryCacheState: {
    catalog: MockCatalogCachePayload | null;
    seriesCatalog: MockCatalogCachePayload | null;
    home: MockHomeCachePayload | null;
    liveTests: { tests: PreparedMockTestItem[]; fetchedAt: number } | null;
} = {
    catalog: null,
    seriesCatalog: null,
    home: null,
    liveTests: null,
};

export const memoryQuestionStatsCache = new Map<
    string,
    { statsByQuestionId: Record<string, MockQuestionPeerStat>; fetchedAt: number }
>();
export const memorySolutionFeedbackCache = new Map<string, Record<string, boolean>>();
export const memoryAttemptsCache = new Map<string, { ids: string[]; fetchedAt: number }>();
export const memoryTestDetailCache = new Map<string, { test: any; fetchedAt: number }>();
export const memoryTestAttemptsCache = new Map<string, { attempts: UserTestAttemptItem[]; fetchedAt: number }>();
export const memorySavedTestsCache = new Map<string, string[]>();
export const memoryTestQuestionsCache = new Map<
    string,
    { questions: Question[]; questionIdsKey: string; fetchedAt: number; hasSolutions?: boolean }
>();
export const memoryActiveMockQuestionsCache = new Map<
    string,
    { questions: Question[]; questionIdsKey: string; fetchedAt: number }
>();
export const memoryActiveAttemptCache = new Map<string, PreparedMockActiveAttemptState>();
export const memoryContinueLearningCache = new Map<
    string,
    { items: ContinueLearningItem[]; fetchedAt: number }
>();
export const memorySeriesBundleCache = new Map<
    string,
    { series: any; tests: any[]; fetchedAt: number; testsLoaded?: boolean }
>();
export const memorySeriesAttemptsCache = new Map<
    string,
    { attempts: UserTestAttemptItem[]; fetchedAt: number }
>();
export const memoryLeaderboardCache = new Map<
    string,
    { entries: TestLeaderboardEntry[]; fetchedAt: number; limit?: number }
>();
export const memoryEntitlementsCache = new Map<
    string,
    { entitlements: UserCourseEntitlementItem[]; fetchedAt: number }
>();
export const memoryReceiptsCache = new Map<
    string,
    { receipts: UserPaymentReceiptItem[]; fetchedAt: number }
>();
export const lastEntitlementReconcileAt = new Map<string, number>();
export const memoryAttemptDetailCache = new Map<
    string,
    { detail: PreparedMockCompletedAttemptDetail; fetchedAt: number }
>();
export const memoryAttemptTimingCache = new Map<string, Record<string, number>>();

export const escapeRegex = (value: string): string =>
    value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const safeReadLocalStorage = <T>(key: string): T | null => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return null;
        const raw = window.localStorage.getItem(key);
        if (!raw) return null;
        return JSON.parse(raw) as T;
    } catch {
        return null;
    }
};

export const safeWriteLocalStorage = (key: string, value: unknown): void => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Ignore storage quota or private-browsing errors
    }
};

export const safeRemoveLocalStorage = (key: string): void => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.removeItem(key);
    } catch {
        // Ignore storage removal errors
    }
};

export const removeLocalStorageKeysByPrefixes = (prefixes: string[]): void => {
    const cleanPrefixes = prefixes.map((p) => String(p ?? '').trim()).filter(Boolean);
    if (cleanPrefixes.length === 0) return;
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
                const storageKey = window.localStorage.key(i);
                if (
                    storageKey &&
                    cleanPrefixes.some((prefix) => storageKey.startsWith(prefix))
                ) {
                    window.localStorage.removeItem(storageKey);
                }
            }
        }
    } catch {
        // Ignore localStorage enumeration errors
    }
};

export const normalizeMockSeriesType = (raw: unknown): MockSeriesType =>
    raw === 'PYQ' ? 'PYQ' : 'MOCK';

export const normalizeMockTestType = (raw: unknown): MockTestType =>
    raw === 'PYQ' ? 'PYQ' : 'MOCK';

export const normalizeMockTestAttemptMode = (raw: unknown): MockTestAttemptMode => {
    if (raw === 'instant_only' || raw === 'both') return raw;
    return 'mock_only';
};

export const normalizeSeriesDefaultAttemptMode = (raw: unknown): MockTestAttemptMode => {
    if (raw === 'mock_only' || raw === 'instant_only' || raw === 'both') return raw;
    return 'both';
};

export const normalizeStudentAttemptMode = (raw: unknown): StudentAttemptMode =>
    raw === 'instant' ? 'instant' : 'mock';

export const isStudentAttemptModeAllowed = (
    testAttemptMode: unknown,
    candidateMode: unknown
): boolean => {
    const policy = normalizeMockTestAttemptMode(testAttemptMode);
    const mode = normalizeStudentAttemptMode(candidateMode);
    if (policy === 'both') return true;
    return policy === 'instant_only' ? mode === 'instant' : mode === 'mock';
};

export const resolveAllowedStudentAttemptMode = (
    testAttemptMode: unknown,
    preferredMode?: unknown
): StudentAttemptMode => {
    const policy = normalizeMockTestAttemptMode(testAttemptMode);
    if (policy === 'instant_only') return 'instant';
    if (policy === 'mock_only') return 'mock';
    return normalizeStudentAttemptMode(preferredMode);
};

export const normalizeCourseType = (raw: unknown): CourseType => {
    if (raw === 'bundle' || raw === 'video' || raw === 'pdf') return raw;
    return 'mock_series';
};

export const isMockSeriesPaid = (
    series: { is_premium?: boolean | null; price_inr?: number | null } | null | undefined
): boolean => {
    if (!series) return false;
    return Boolean(series.is_premium) || Number(series.price_inr ?? 0) > 0;
};

export const sanitizeTargetRoute = (raw: unknown): string | null => {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//')) {
        return null;
    }
    return trimmed;
};

export const normalizeIncludedSeriesIds = (raw: any): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    const pushId = (val: unknown) => {
        const clean = typeof val === 'string' ? val.trim() : '';
        if (clean && !seen.has(clean)) {
            seen.add(clean);
            out.push(clean);
        }
    };

    if (Array.isArray(raw)) {
        for (const item of raw) {
            if (typeof item === 'string') {
                pushId(item);
            } else if (item && typeof item === 'object' && item.child_series_id) {
                pushId(item.child_series_id);
            }
        }
        return out;
    }

    if (raw && typeof raw === 'object') {
        if (Array.isArray(raw.included_series_ids)) {
            for (const id of raw.included_series_ids) pushId(id);
        } else {
            const embedded = raw[DB_TABLES.MOCK.BUNDLE_ITEMS] ?? raw.mock_series_bundle_items;
            if (Array.isArray(embedded)) {
                const sorted = [...embedded].sort(
                    (a, b) => Number(a?.display_order ?? 0) - Number(b?.display_order ?? 0)
                );
                for (const item of sorted) {
                    pushId(item?.child_series_id);
                }
            }
        }
    }

    return out;
};

export const normalizeSeriesRecord = <T extends Record<string, any> | null | undefined>(series: T): T => {
    if (!series || typeof series !== 'object') return series;
    const rawPrice = series.price_inr != null ? Number(series.price_inr) : 0;
    const priceInr = Number.isFinite(rawPrice) ? Math.max(0, Math.round(rawPrice)) : 0;
    const rawMrp = series.mrp_inr != null ? Number(series.mrp_inr) : null;
    const mrpInr = rawMrp !== null && Number.isFinite(rawMrp) ? Math.max(priceInr, Math.round(rawMrp)) : null;
    const rawValidity = series.validity_days != null ? Number(series.validity_days) : 365;
    const validityDays = Number.isFinite(rawValidity) ? Math.min(3650, Math.max(1, Math.round(rawValidity))) : 365;
    const rawDemo = series.free_demo_count != null ? Number(series.free_demo_count) : 1;
    const freeDemoCount = Number.isFinite(rawDemo) ? Math.min(50, Math.max(0, Math.round(rawDemo))) : 1;
    return {
        ...series,
        series_type: normalizeMockSeriesType(series.series_type),
        default_attempt_mode: normalizeSeriesDefaultAttemptMode(series.default_attempt_mode),
        ...(() => {
            const defaultPolicy = normalizeLearningTimerPolicy(series, { fromSeriesDefaults: true });
            return {
                default_learning_timer_mode: defaultPolicy.mode,
                default_learning_question_time_seconds: defaultPolicy.secondsPerQuestion,
            };
        })(),
        course_type: normalizeCourseType(series.course_type),
        price_inr: priceInr,
        mrp_inr: mrpInr,
        validity_days: validityDays,
        free_demo_count: freeDemoCount,
        is_premium: Boolean(series.is_premium) || priceInr > 0,
        target_route: sanitizeTargetRoute(series.target_route),
        included_series_ids: normalizeIncludedSeriesIds(series),
    };
};

export const normalizeTestRecord = <T extends Record<string, any> | null | undefined>(test: T): T => {
    if (!test || typeof test !== 'object') return test;
    const explicitShiftSlot = normalizeShiftSlot(test.shift_slot);
    const explicitShiftTiming =
        typeof test.shift_timing === 'string' && test.shift_timing.trim()
            ? test.shift_timing.trim()
            : null;
    const inferredShift =
        explicitShiftSlot && explicitShiftTiming
            ? null
            : extractShiftBadgeInfo({
                  shift_slot: explicitShiftSlot,
                  shift_timing: explicitShiftTiming,
                  name: test.name,
                  description: test.description,
              });
    const learningPolicy = normalizeLearningTimerPolicy(test);
    const next: Record<string, any> = {
        ...test,
        test_type: normalizeMockTestType(test.test_type),
        attempt_mode: normalizeMockTestAttemptMode(test.attempt_mode),
        learning_timer_mode: learningPolicy.mode,
        learning_question_time_seconds: learningPolicy.secondsPerQuestion,
        is_free_demo: Boolean(test.is_free_demo),
        is_live: Boolean(test.is_live),
        live_start_at: test.live_start_at ?? null,
        live_end_at: test.live_end_at ?? null,
        sections: normalizeMockTestSections(test.sections),
        scoring_mode:
            test.scoring_mode === 'qualifying_plus_merit' ? 'qualifying_plus_merit' : 'standard',
        merit_total_marks:
            test.merit_total_marks !== null &&
            test.merit_total_marks !== undefined &&
            Number.isFinite(Number(test.merit_total_marks))
                ? Number(test.merit_total_marks)
                : null,
        shift_slot: explicitShiftSlot ?? inferredShift?.slot ?? null,
        shift_timing: explicitShiftTiming ?? inferredShift?.timing ?? null,
        track_key:
            typeof test.track_key === 'string' && test.track_key.trim()
                ? test.track_key.trim().toLowerCase()
                : null,
        schedule_day:
            test.schedule_day !== null &&
            test.schedule_day !== undefined &&
            Number.isFinite(Number(test.schedule_day))
                ? Number(test.schedule_day)
                : null,
        latest_completed_attempt_id: test.latest_completed_attempt_id
            ? String(test.latest_completed_attempt_id)
            : null,
        active_in_progress_attempt_id: test.active_in_progress_attempt_id
            ? String(test.active_in_progress_attempt_id)
            : null,
        active_in_progress_mode: test.active_in_progress_mode
            ? normalizeStudentAttemptMode(test.active_in_progress_mode)
            : null,
        mock_in_progress_attempt_id: test.mock_in_progress_attempt_id
            ? String(test.mock_in_progress_attempt_id)
            : null,
        instant_in_progress_attempt_id: test.instant_in_progress_attempt_id
            ? String(test.instant_in_progress_attempt_id)
            : null,
        mock_completed_attempt_id: test.mock_completed_attempt_id
            ? String(test.mock_completed_attempt_id)
            : null,
        instant_completed_attempt_id: test.instant_completed_attempt_id
            ? String(test.instant_completed_attempt_id)
            : null,
    };
    if (test[DB_TABLES.MOCK.SERIES]) {
        next[DB_TABLES.MOCK.SERIES] = normalizeSeriesRecord(test[DB_TABLES.MOCK.SERIES]);
    }
    if (test.mock_series) {
        next.mock_series = normalizeSeriesRecord(test.mock_series);
    }
    if (test.test_series) {
        next.test_series = normalizeSeriesRecord(test.test_series);
    }
    return next as T;
};

/**
 * Checks whether a mock test is visible within its configured release/expiry schedule window.
 * Unscheduled tests (`release_date` / `expiry_date` omitted or null) are treated as active.
 */
export const isTestWithinScheduleWindow = (
    test: { release_date?: string | null; expiry_date?: string | null } | null | undefined,
    nowMs: number = Date.now()
): boolean => {
    if (!test) return false;

    if (test.release_date !== undefined && test.release_date !== null && String(test.release_date).trim() !== '') {
        const relMs = Date.parse(String(test.release_date));
        if (Number.isNaN(relMs) || relMs > nowMs) {
            return false;
        }
    }

    if (test.expiry_date !== undefined && test.expiry_date !== null && String(test.expiry_date).trim() !== '') {
        const expMs = Date.parse(String(test.expiry_date));
        if (Number.isNaN(expMs) || expMs <= nowMs) {
            return false;
        }
    }

    return true;
};

export const isCachedTestDetailVisible = (
    test: any,
    nowMs: number = Date.now(),
    options?: { includeScheduled?: boolean }
): boolean => {
    if (!test || test.is_published === false) {
        return false;
    }
    if (!options?.includeScheduled && !isTestWithinScheduleWindow(test, nowMs)) {
        return false;
    }
    const series = test[DB_TABLES.MOCK.SERIES] ?? test.mock_series ?? test.test_series;
    if (series && series.is_published === false) {
        return false;
    }
    const category =
        series?.[DB_TABLES.MOCK.CATEGORIES] ??
        series?.mock_categories ??
        series?.exam_categories;
    if (category && category.is_active === false) {
        return false;
    }
    return true;
};

/**
 * Checks whether a cached payload timestamp (`fetchedAt`) is still within its SWR stale-time window.
 */
export const isMockCacheFresh = (
    fetchedAt: number | null | undefined,
    staleTimeMs: number,
    nowMs: number = Date.now()
): boolean => {
    if (
        typeof fetchedAt !== 'number' ||
        !Number.isFinite(fetchedAt) ||
        fetchedAt <= 0 ||
        fetchedAt > nowMs
    ) {
        return false;
    }
    if (!Number.isFinite(staleTimeMs) || staleTimeMs <= 0) {
        return false;
    }
    return nowMs - fetchedAt < staleTimeMs;
};

export const emitMockCacheInvalidatedEvent = (detail?: {
    scope?: string;
    testId?: string;
    seriesId?: string;
    userId?: string;
}): void => {
    const epoch = String(Date.now());
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(MOCK_CACHE_VERSION_KEY, epoch);
        }
    } catch {
        // Ignore storage quota or private-browsing errors
    }

    try {
        if (
            typeof window !== 'undefined' &&
            typeof window.dispatchEvent === 'function' &&
            typeof CustomEvent === 'function'
        ) {
            window.dispatchEvent(
                new CustomEvent(MOCK_CACHE_INVALIDATED_EVENT, {
                    detail: detail ?? {},
                })
            );
        }
    } catch {
        // Ignore CustomEvent dispatch errors
    }

    try {
        if (typeof BroadcastChannel !== 'undefined') {
            const channel = new BroadcastChannel('mindflow-mock-cache');
            channel.postMessage({
                type: 'invalidated',
                ...(detail ?? {}),
                epoch,
            });
            channel.close();
        }
    } catch {
        // Ignore BroadcastChannel unavailability
    }
};

/**
 * Normalizes a `mock_test_attempts` row and strips any sensitive `answers` JSONB payload.
 */
export const sanitizeUserTestAttempt = (row: any): UserTestAttemptItem => {
    const rawStatus = String(row?.status ?? '').trim();
    const status: UserTestAttemptItem['status'] =
        rawStatus === 'completed' || rawStatus === 'abandoned' || rawStatus === 'in_progress'
            ? rawStatus
            : 'in_progress';
    const rawScore = Number(row?.score ?? 0);
    const rawAccuracy = Number(row?.accuracy ?? 0);
    const rawDuration = row?.time_taken_seconds != null ? Number(row.time_taken_seconds) : null;

    return {
        id: String(row?.id ?? ''),
        test_id: String(row?.test_id ?? ''),
        start_time: row?.start_time ? String(row.start_time) : null,
        end_time: row?.end_time ? String(row.end_time) : null,
        time_taken_seconds: rawDuration != null && Number.isFinite(rawDuration) ? rawDuration : null,
        score: Number.isFinite(rawScore) ? rawScore : 0,
        accuracy: Number.isFinite(rawAccuracy) ? rawAccuracy : 0,
        status,
        attempt_mode: normalizeStudentAttemptMode(row?.attempt_mode),
        is_qualified: typeof row?.is_qualified === 'boolean' ? row.is_qualified : true,
        selected_language_track:
            typeof row?.selected_language_track === 'string' && row.selected_language_track.trim()
                ? row.selected_language_track.trim().toLowerCase()
                : null,
        section_results: Array.isArray(row?.section_results) ? row.section_results : null,
        created_at: row?.created_at ? String(row.created_at) : null,
    };
};

export const normalizeQuestionIdsList = (questionIds: unknown): string[] => {
    if (!Array.isArray(questionIds)) return [];
    const seen = new Set<string>();
    const ordered: string[] = [];
    for (const raw of questionIds) {
        const id = String(raw ?? '').trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        ordered.push(id);
    }
    return ordered;
};

/**
 * Separates clean question-UUID answers from embedded `__cbt_meta` crash-recovery metadata
 * stored on `in_progress` `mock_test_attempts.answers` JSONB rows.
 */
export const extractAttemptAnswersAndMeta = (
    rawAnswers: unknown
): {
    answers: Record<string, string>;
    meta: {
        markedForReview: string[];
        visitedQuestionIds: string[];
        currentIndex: number;
        remainingSeconds: number | null;
        timeSpentByQuestion: Record<string, number>;
        learningRemainingTimes: Record<string, number>;
        timedOutQuestionIds: Record<string, boolean>;
        attemptMode: StudentAttemptMode;
        selectedLanguageTrack: string | null;
        updatedAt: string | null;
    };
} => {
    const cleanAnswers: Record<string, string> = {};
    let rawMeta: ActiveAttemptCbtMeta = {};

    if (rawAnswers && typeof rawAnswers === 'object' && !Array.isArray(rawAnswers)) {
        for (const [key, value] of Object.entries(rawAnswers as Record<string, unknown>)) {
            if (key === '__cbt_meta' && value && typeof value === 'object') {
                rawMeta = value as ActiveAttemptCbtMeta;
                continue;
            }
            if (typeof value === 'string' && value.trim() !== '') {
                cleanAnswers[key] = value;
            }
        }
    }

    const markedForReview = Array.isArray(rawMeta.markedForReview)
        ? Array.from(new Set(rawMeta.markedForReview.map((id) => String(id).trim()).filter(Boolean)))
        : [];
    const visitedQuestionIds = Array.isArray(rawMeta.visitedQuestionIds)
        ? Array.from(
              new Set(rawMeta.visitedQuestionIds.map((id) => String(id).trim()).filter(Boolean))
          )
        : [];
    const parsedIndex = Number(rawMeta.currentIndex);
    const currentIndex = Number.isFinite(parsedIndex) && parsedIndex >= 0 ? Math.trunc(parsedIndex) : 0;
    const parsedRemaining =
        rawMeta.remainingSeconds !== undefined && rawMeta.remainingSeconds !== null
            ? Number(rawMeta.remainingSeconds)
            : NaN;
    const remainingSeconds =
        Number.isFinite(parsedRemaining) && parsedRemaining >= 0
            ? Math.trunc(parsedRemaining)
            : null;

    const timeSpentByQuestion: Record<string, number> = {};
    if (rawMeta.timeSpentByQuestion && typeof rawMeta.timeSpentByQuestion === 'object') {
        for (const [qId, secs] of Object.entries(rawMeta.timeSpentByQuestion)) {
            const num = Number(secs);
            if (Number.isFinite(num) && num >= 0) {
                timeSpentByQuestion[qId] = Math.trunc(num);
            }
        }
    }

    const learningRemainingTimes: Record<string, number> = {};
    if (rawMeta.learningRemainingTimes && typeof rawMeta.learningRemainingTimes === 'object') {
        for (const [qId, secs] of Object.entries(rawMeta.learningRemainingTimes)) {
            const num = Number(secs);
            if (Number.isFinite(num) && num >= 0) {
                learningRemainingTimes[qId] = Math.trunc(num);
            }
        }
    }

    const timedOutQuestionIds: Record<string, boolean> = {};
    if (Array.isArray(rawMeta.timedOutQuestionIds)) {
        for (const rawId of rawMeta.timedOutQuestionIds) {
            const qId = String(rawId ?? '').trim();
            if (qId) timedOutQuestionIds[qId] = true;
        }
    } else if (rawMeta.timedOutQuestionIds && typeof rawMeta.timedOutQuestionIds === 'object') {
        for (const [qId, flagged] of Object.entries(rawMeta.timedOutQuestionIds)) {
            if (flagged) timedOutQuestionIds[qId] = true;
        }
    }

    return {
        answers: cleanAnswers,
        meta: {
            markedForReview,
            visitedQuestionIds,
            currentIndex,
            remainingSeconds,
            timeSpentByQuestion,
            learningRemainingTimes,
            timedOutQuestionIds,
            attemptMode: normalizeStudentAttemptMode(rawMeta.attemptMode),
            selectedLanguageTrack:
                typeof rawMeta.selectedLanguageTrack === 'string' &&
                rawMeta.selectedLanguageTrack.trim()
                    ? rawMeta.selectedLanguageTrack.trim().toLowerCase()
                    : null,
            updatedAt: rawMeta.updatedAt ? String(rawMeta.updatedAt) : null,
        },
    };
};

export const normalizeActiveAttemptState = (
    raw: any,
    fallback?: { testId?: string; userId?: string; totalDurationSeconds?: number }
): PreparedMockActiveAttemptState | null => {
    if (!raw || typeof raw !== 'object') return null;
    const attemptId = String(raw.attemptId ?? '').trim();
    const testId = String(raw.testId ?? fallback?.testId ?? '').trim();
    const userId = String(raw.userId ?? fallback?.userId ?? '').trim();
    if (!attemptId || !testId || !userId) return null;

    const totalDurationSeconds = Math.max(
        60,
        Number.isFinite(Number(raw.totalDurationSeconds))
            ? Math.trunc(Number(raw.totalDurationSeconds))
            : Number(fallback?.totalDurationSeconds ?? 3600)
    );
    const remainingRaw = Number(raw.remainingSeconds);
    const remainingSeconds = Number.isFinite(remainingRaw)
        ? Math.max(0, Math.min(totalDurationSeconds, Math.trunc(remainingRaw)))
        : totalDurationSeconds;
    const elapsedRaw = Number(raw.elapsedSeconds);
    const elapsedSeconds =
        Number.isFinite(elapsedRaw) && elapsedRaw >= 0
            ? Math.trunc(elapsedRaw)
            : Math.max(0, totalDurationSeconds - remainingSeconds);
    const currentIndexRaw = Number(raw.currentIndex);
    const currentIndex =
        Number.isFinite(currentIndexRaw) && currentIndexRaw >= 0 ? Math.trunc(currentIndexRaw) : 0;

    const cleanAnswers: Record<string, string> = {};
    if (raw.answers && typeof raw.answers === 'object') {
        for (const [qId, opt] of Object.entries(raw.answers)) {
            if (qId !== '__cbt_meta' && typeof opt === 'string' && opt.trim() !== '') {
                cleanAnswers[qId] = opt;
            }
        }
    }

    const timeSpentByQuestion: Record<string, number> = {};
    if (raw.timeSpentByQuestion && typeof raw.timeSpentByQuestion === 'object') {
        for (const [qId, secs] of Object.entries(raw.timeSpentByQuestion)) {
            const num = Number(secs);
            if (Number.isFinite(num) && num >= 0) {
                timeSpentByQuestion[qId] = Math.trunc(num);
            }
        }
    }

    const learningRemainingTimes: Record<string, number> = {};
    if (raw.learningRemainingTimes && typeof raw.learningRemainingTimes === 'object') {
        for (const [qId, secs] of Object.entries(raw.learningRemainingTimes)) {
            const num = Number(secs);
            if (Number.isFinite(num) && num >= 0) {
                learningRemainingTimes[qId] = Math.trunc(num);
            }
        }
    }

    const timedOutQuestionIds: Record<string, boolean> = {};
    if (raw.timedOutQuestionIds && typeof raw.timedOutQuestionIds === 'object') {
        for (const [qId, flagged] of Object.entries(raw.timedOutQuestionIds)) {
            if (flagged) timedOutQuestionIds[qId] = true;
        }
    }

    const status =
        raw.status === 'completed' || raw.status === 'abandoned' || raw.status === 'in_progress'
            ? raw.status
            : 'in_progress';

    return {
        attemptId,
        testId,
        userId,
        status,
        attemptMode: normalizeStudentAttemptMode(raw.attemptMode ?? raw.attempt_mode),
        startedAt: String(raw.startedAt ?? new Date().toISOString()),
        updatedAt: String(raw.updatedAt ?? new Date().toISOString()),
        totalDurationSeconds,
        remainingSeconds,
        elapsedSeconds,
        currentIndex,
        answers: cleanAnswers,
        markedForReview: Array.isArray(raw.markedForReview)
            ? Array.from(new Set(raw.markedForReview.map((id: unknown) => String(id).trim()).filter(Boolean)))
            : [],
        visitedQuestionIds: Array.isArray(raw.visitedQuestionIds)
            ? Array.from(
                  new Set(raw.visitedQuestionIds.map((id: unknown) => String(id).trim()).filter(Boolean))
              )
            : [],
        timeSpentByQuestion,
        learningRemainingTimes,
        timedOutQuestionIds,
        selectedLanguageTrack:
            typeof (raw.selectedLanguageTrack ?? raw.selected_language_track) === 'string' &&
            String(raw.selectedLanguageTrack ?? raw.selected_language_track).trim()
                ? String(raw.selectedLanguageTrack ?? raw.selected_language_track)
                      .trim()
                      .toLowerCase()
                : null,
        remotePersisted: Boolean(raw.remotePersisted),
    };
};

export const buildActiveAttemptCacheKey = (testId: string, userId: string): string =>
    `${userId.trim()}_${testId.trim()}`;

export const buildModeScopedActiveAttemptCacheKey = (
    testId: string,
    userId: string,
    attemptMode: StudentAttemptMode
): string => `${buildActiveAttemptCacheKey(testId, userId)}__${normalizeStudentAttemptMode(attemptMode)}`;

export const stripModeSuffixFromActiveCacheKey = (rawSuffix: string): string =>
    String(rawSuffix ?? '').replace(/__(?:mock|instant)$/, '');

export const sanitizeTimeSpentMap = (raw: unknown): Record<string, number> | null => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const cleaned: Record<string, number> = {};
    let hasEntries = false;
    for (const [qId, secs] of Object.entries(raw as Record<string, unknown>)) {
        const trimmedId = String(qId ?? '').trim();
        const num = Number(secs);
        if (trimmedId && Number.isFinite(num) && num >= 0) {
            cleaned[trimmedId] = Math.trunc(num);
            hasEntries = true;
        }
    }
    return hasEntries ? cleaned : null;
};

export const cachePreparedMockAttemptTiming = (
    attemptId: string,
    timeSpentByQuestion: Record<string, number> | null | undefined
): void => {
    const trimmedId = String(attemptId ?? '').trim();
    const cleaned = sanitizeTimeSpentMap(timeSpentByQuestion);
    if (!trimmedId || !cleaned) return;
    memoryAttemptTimingCache.set(trimmedId, cleaned);
    safeWriteLocalStorage(`${MOCK_ATTEMPT_TIMING_STORAGE_PREFIX}${trimmedId}`, cleaned);
    db.setCacheEntry(`${MOCK_ATTEMPT_TIMING_IDB_PREFIX}${trimmedId}`, cleaned).catch(() => {});
};

export const getCachedPreparedMockAttemptTimingSnapshot = (
    attemptId?: string | null
): Record<string, number> | null => {
    const trimmedId = String(attemptId ?? '').trim();
    if (!trimmedId) return null;
    const mem = memoryAttemptTimingCache.get(trimmedId);
    if (mem) return mem;
    const stored = sanitizeTimeSpentMap(
        safeReadLocalStorage<unknown>(`${MOCK_ATTEMPT_TIMING_STORAGE_PREFIX}${trimmedId}`)
    );
    if (stored) {
        memoryAttemptTimingCache.set(trimmedId, stored);
        return stored;
    }
    return null;
};

export const readPreparedMockAttemptTimingIndexedDBCache = async (
    attemptId: string
): Promise<Record<string, number> | null> => {
    const syncTiming = getCachedPreparedMockAttemptTimingSnapshot(attemptId);
    if (syncTiming) return syncTiming;
    const trimmedId = String(attemptId ?? '').trim();
    if (!trimmedId) return null;
    try {
        const entry = await db.getCacheEntry<unknown>(`${MOCK_ATTEMPT_TIMING_IDB_PREFIX}${trimmedId}`);
        const cleaned = sanitizeTimeSpentMap(entry?.data);
        if (cleaned) {
            memoryAttemptTimingCache.set(trimmedId, cleaned);
            safeWriteLocalStorage(`${MOCK_ATTEMPT_TIMING_STORAGE_PREFIX}${trimmedId}`, cleaned);
            return cleaned;
        }
    } catch {
        // Ignore IDB unavailability
    }
    return null;
};

export const cachePreparedMockAttemptDetail = (detail: PreparedMockCompletedAttemptDetail): void => {
    if (!detail?.id) return;
    const cacheKey = String(detail.id).trim();
    const timing =
        sanitizeTimeSpentMap(detail.time_spent_by_question) ??
        getCachedPreparedMockAttemptTimingSnapshot(cacheKey);
    if (timing) {
        cachePreparedMockAttemptTiming(cacheKey, timing);
    }
    const normalizedDetail: PreparedMockCompletedAttemptDetail = timing
        ? { ...detail, time_spent_by_question: timing }
        : detail;
    const payload = { detail: normalizedDetail, fetchedAt: Date.now() };
    memoryAttemptDetailCache.set(cacheKey, payload);
    safeWriteLocalStorage(`${MOCK_ATTEMPT_DETAIL_STORAGE_PREFIX}${cacheKey}`, payload);
    db.setCacheEntry(`${MOCK_ATTEMPT_DETAIL_IDB_PREFIX}${cacheKey}`, payload).catch(() => {});
};

export const getCachedPreparedMockAttemptByIdSnapshot = (
    attemptId?: string | null
): PreparedMockCompletedAttemptDetail | null => {
    const trimmedId = String(attemptId ?? '').trim();
    if (!trimmedId) return null;

    const mem = memoryAttemptDetailCache.get(trimmedId);
    if (mem?.detail) {
        const timing =
            mem.detail.time_spent_by_question ?? getCachedPreparedMockAttemptTimingSnapshot(trimmedId);
        return timing ? { ...mem.detail, time_spent_by_question: timing } : mem.detail;
    }

    const stored = safeReadLocalStorage<{ detail?: PreparedMockCompletedAttemptDetail }>(
        `${MOCK_ATTEMPT_DETAIL_STORAGE_PREFIX}${trimmedId}`
    );
    if (stored?.detail) {
        const timing =
            stored.detail.time_spent_by_question ??
            getCachedPreparedMockAttemptTimingSnapshot(trimmedId);
        const normalizedDetail = timing ? { ...stored.detail, time_spent_by_question: timing } : stored.detail;
        memoryAttemptDetailCache.set(trimmedId, { detail: normalizedDetail, fetchedAt: Date.now() });
        return normalizedDetail;
    }

    return null;
};

export const readPreparedMockAttemptByIdIndexedDBCache = async (
    attemptId: string
): Promise<PreparedMockCompletedAttemptDetail | null> => {
    const trimmedId = String(attemptId ?? '').trim();
    if (!trimmedId) return null;
    try {
        const cached = await db.getCacheEntry<{ detail?: PreparedMockCompletedAttemptDetail }>(
            `${MOCK_ATTEMPT_DETAIL_IDB_PREFIX}${trimmedId}`
        );
        if (cached?.data?.detail) {
            const timing =
                sanitizeTimeSpentMap(cached.data.detail.time_spent_by_question) ??
                (await readPreparedMockAttemptTimingIndexedDBCache(trimmedId));
            const normalizedDetail = timing
                ? { ...cached.data.detail, time_spent_by_question: timing }
                : cached.data.detail;
            memoryAttemptDetailCache.set(trimmedId, { detail: normalizedDetail, fetchedAt: Date.now() });
            safeWriteLocalStorage(`${MOCK_ATTEMPT_DETAIL_STORAGE_PREFIX}${trimmedId}`, {
                ...cached.data,
                detail: normalizedDetail,
            });
            return normalizedDetail;
        }
    } catch {
        // IDB fallback
    }
    return null;
};

export const readCatalogFromSyncCache = (): MockCatalogCachePayload | null => {
    if (mockMemoryCacheState.catalog) return mockMemoryCacheState.catalog;

    const stored = safeReadLocalStorage<MockCatalogCachePayload>(MOCK_CATALOG_STORAGE_KEY);
    if (
        stored &&
        Array.isArray(stored.categories) &&
        Array.isArray(stored.series) &&
        Array.isArray(stored.tests)
    ) {
        mockMemoryCacheState.catalog = stored;
        return stored;
    }
    return null;
};

export const readCachedBundleItemsMapSnapshot = (): Record<string, string[]> => {
    const seriesCatalog =
        mockMemoryCacheState.seriesCatalog ??
        safeReadLocalStorage<MockCatalogCachePayload>(MOCK_SERIES_CATALOG_STORAGE_KEY);
    if (seriesCatalog?.bundleItemsBySeries && typeof seriesCatalog.bundleItemsBySeries === 'object') {
        return seriesCatalog.bundleItemsBySeries;
    }
    const mainCatalog = readCatalogFromSyncCache();
    if (mainCatalog?.bundleItemsBySeries && typeof mainCatalog.bundleItemsBySeries === 'object') {
        return mainCatalog.bundleItemsBySeries;
    }
    return {};
};

export const getCachedUserCourseEntitlementsMeta = (
    userId?: string | null
): { entitlements: UserCourseEntitlementItem[]; fetchedAt: number } | null => {
    const trimmed = userId ? String(userId).trim() : '';
    if (!trimmed) return null;

    const mem = memoryEntitlementsCache.get(trimmed);
    if (mem && Array.isArray(mem.entitlements)) return mem;

    const stored = safeReadLocalStorage<{
        entitlements: UserCourseEntitlementItem[];
        fetchedAt: number;
    }>(`${MOCK_ENTITLEMENTS_STORAGE_PREFIX}${trimmed}`);
    if (stored && Array.isArray(stored.entitlements)) {
        const normalized = {
            entitlements: stored.entitlements,
            fetchedAt: typeof stored.fetchedAt === 'number' ? stored.fetchedAt : 0,
        };
        memoryEntitlementsCache.set(trimmed, normalized);
        return normalized;
    }
    return null;
};

export const getCachedUserPurchaseReceiptsMeta = (
    userId?: string | null
): { receipts: UserPaymentReceiptItem[]; fetchedAt: number } | null => {
    const trimmed = userId ? String(userId).trim() : '';
    if (!trimmed) return null;

    const mem = memoryReceiptsCache.get(trimmed);
    if (mem && Array.isArray(mem.receipts)) return mem;

    const stored = safeReadLocalStorage<{
        receipts: UserPaymentReceiptItem[];
        fetchedAt: number;
    }>(`${MOCK_RECEIPTS_STORAGE_PREFIX}${trimmed}`);
    if (stored && Array.isArray(stored.receipts)) {
        const normalized = {
            receipts: stored.receipts,
            fetchedAt: typeof stored.fetchedAt === 'number' ? stored.fetchedAt : 0,
        };
        memoryReceiptsCache.set(trimmed, normalized);
        return normalized;
    }
    return null;
};

/**
 * Removes legacy heavy question-bank JSON blobs (`mindflow_mock_test_questions_v1_*`)
 * from synchronous `localStorage` so only `MindFlowDB` IndexedDB stores them (`PERF-02`).
 */
export const pruneLegacyQuestionLocalStorage = (): void => {
    removeLocalStorageKeysByPrefixes([MOCK_TEST_QUESTIONS_STORAGE_PREFIX]);
};

let legacyQuestionLsPruned = false;
let memoryQuestionsLruOrder: string[] = [];

/**
 * Updates MRU->LRU ordering for cached mock question banks in `MindFlowDB.sync_metadata`
 * and evicts the oldest banks beyond `MAX_CACHED_QUESTION_BANKS` (never touching active attempts).
 */
export const touchMockQuestionsCacheLru = async (testId: string): Promise<void> => {
    const trimmedTestId = String(testId ?? '').trim();
    if (!trimmedTestId) return;

    if (!legacyQuestionLsPruned) {
        legacyQuestionLsPruned = true;
        pruneLegacyQuestionLocalStorage();
    }

    try {
        if (memoryQuestionsLruOrder.length === 0) {
            const entry = await db.getCacheEntry<string[]>(MOCK_TEST_QUESTIONS_LRU_IDB_KEY);
            if (Array.isArray(entry?.data)) {
                memoryQuestionsLruOrder = entry.data.map((id) => String(id ?? '').trim()).filter(Boolean);
            }
        }
    } catch {
        // Ignore IndexedDB unavailability
    }

    const deduped = [
        trimmedTestId,
        ...memoryQuestionsLruOrder.filter((id) => id && id !== trimmedTestId),
    ];
    const evicted = deduped.slice(MAX_CACHED_QUESTION_BANKS);
    memoryQuestionsLruOrder = deduped.slice(0, MAX_CACHED_QUESTION_BANKS);

    if (evicted.length > 0) {
        for (const evictedId of evicted) {
            memoryTestQuestionsCache.delete(evictedId);
            memoryActiveMockQuestionsCache.delete(evictedId);
        }
        await db
            .deleteCacheEntriesByPrefix?.(
                evicted.flatMap((id) => [
                    `${MOCK_TEST_QUESTIONS_IDB_PREFIX}${id}`,
                    `${MOCK_ACTIVE_QUESTIONS_IDB_PREFIX}${id}`,
                ])
            )
            ?.catch(() => {});
    }

    await db
        .setCacheEntry?.(MOCK_TEST_QUESTIONS_LRU_IDB_KEY, memoryQuestionsLruOrder)
        ?.catch(() => {});
};

/**
 * Evicts cached question payloads for a locked/unentitled mock test across Memory, `localStorage`,
 * and `MindFlowDB.sync_metadata`, without touching `mock_active_attempt_*` (`DEC-0026`/`DEC-0027`).
 */
export const purgeLockedTestQuestionPayload = (testId?: string | null): void => {
    const trimmedTestId = testId ? String(testId).trim() : '';
    if (!trimmedTestId) return;

    memoryTestQuestionsCache.delete(trimmedTestId);
    memoryActiveMockQuestionsCache.delete(trimmedTestId);
    memoryQuestionsLruOrder = memoryQuestionsLruOrder.filter((id) => id !== trimmedTestId);
    safeRemoveLocalStorage(`${MOCK_TEST_QUESTIONS_STORAGE_PREFIX}${trimmedTestId}`);
    db.deleteCacheEntriesByPrefix?.([
        `${MOCK_TEST_QUESTIONS_IDB_PREFIX}${trimmedTestId}`,
        `${MOCK_ACTIVE_QUESTIONS_IDB_PREFIX}${trimmedTestId}`,
    ])?.catch(() => {});
};

export const writeCatalogToCache = (payload: MockCatalogCachePayload): void => {
    mockMemoryCacheState.catalog = payload;
    safeWriteLocalStorage(MOCK_CATALOG_STORAGE_KEY, payload);
    db.setCacheEntry(MOCK_CATALOG_IDB_KEY, payload).catch(() => {});
};

export const writeHomeCacheSnapshot = (partial: { categories?: any[]; recommendedSeries?: any[] }): void => {
    const next: MockHomeCachePayload = {
        categories: partial.categories ?? mockMemoryCacheState.home?.categories,
        recommendedSeries: partial.recommendedSeries ?? mockMemoryCacheState.home?.recommendedSeries,
        fetchedAt: Date.now(),
    };
    mockMemoryCacheState.home = next;
    safeWriteLocalStorage(MOCK_HOME_STORAGE_KEY, next);
    db.setCacheEntry(MOCK_HOME_IDB_KEY, next).catch(() => {});
};

export const getCachedMockHomeSnapshot = (): { categories: any[] | null; recommendedSeries: any[] | null } => {
    if (mockMemoryCacheState.home) {
        return {
            categories: Array.isArray(mockMemoryCacheState.home.categories)
                ? mockMemoryCacheState.home.categories
                : null,
            recommendedSeries: Array.isArray(mockMemoryCacheState.home.recommendedSeries)
                ? mockMemoryCacheState.home.recommendedSeries
                : null,
        };
    }
    const stored = safeReadLocalStorage<MockHomeCachePayload>(MOCK_HOME_STORAGE_KEY);
    if (stored && typeof stored === 'object') {
        mockMemoryCacheState.home = stored;
        return {
            categories: Array.isArray(stored.categories) ? stored.categories : null,
            recommendedSeries: Array.isArray(stored.recommendedSeries) ? stored.recommendedSeries : null,
        };
    }
    return { categories: null, recommendedSeries: null };
};

export const hydrateMockHomeFromIndexedDB = async (): Promise<{
    categories: any[] | null;
    recommendedSeries: any[] | null;
}> => {
    const syncSnapshot = getCachedMockHomeSnapshot();
    if (syncSnapshot.categories || syncSnapshot.recommendedSeries) {
        return syncSnapshot;
    }
    try {
        const entry = await db.getCacheEntry<MockHomeCachePayload>(MOCK_HOME_IDB_KEY);
        if (entry?.data && typeof entry.data === 'object') {
            mockMemoryCacheState.home = entry.data;
            safeWriteLocalStorage(MOCK_HOME_STORAGE_KEY, entry.data);
            return {
                categories: Array.isArray(entry.data.categories) ? entry.data.categories : null,
                recommendedSeries: Array.isArray(entry.data.recommendedSeries)
                    ? entry.data.recommendedSeries
                    : null,
            };
        }
    } catch {
        // Ignore IndexedDB unavailability
    }
    return { categories: null, recommendedSeries: null };
};

export const cacheActiveExamCategoriesSnapshot = (categories: any[]): void => {
    writeHomeCacheSnapshot({ categories });
};

export const readAttemptsPayloadFromSyncCache = (
    userId?: string | null
): CachedUserAttemptsPayload | null => {
    if (!userId) return null;
    const mem = memoryAttemptsCache.get(userId) as CachedUserAttemptsPayload | undefined;
    if (mem) return mem;

    const stored = safeReadLocalStorage<CachedUserAttemptsPayload>(
        `${MOCK_ATTEMPTS_STORAGE_PREFIX}${userId}`
    );
    if (stored && Array.isArray(stored.ids)) {
        memoryAttemptsCache.set(userId, stored);
        return stored;
    }
    return null;
};

export const readAttemptsFromSyncCache = (userId?: string | null): string[] => {
    return readAttemptsPayloadFromSyncCache(userId)?.ids ?? [];
};

export const writeAttemptsToCache = (
    userId: string,
    ids: string[],
    attemptLookup?: Record<string, AttemptStatusLookupEntry>
): void => {
    const payload: CachedUserAttemptsPayload = {
        ids,
        ...(attemptLookup ? { attemptLookup } : {}),
        fetchedAt: Date.now(),
    };
    memoryAttemptsCache.set(userId, payload);
    safeWriteLocalStorage(`${MOCK_ATTEMPTS_STORAGE_PREFIX}${userId}`, payload);
    db.setCacheEntry(`${MOCK_ATTEMPTS_IDB_PREFIX}${userId}`, payload).catch(() => {});
};

export const readAttemptsPayloadFromIndexedDB = async (
    userId?: string | null
): Promise<CachedUserAttemptsPayload | null> => {
    if (!userId) return null;
    const syncPayload = readAttemptsPayloadFromSyncCache(userId);
    if (syncPayload && syncPayload.ids.length > 0) return syncPayload;
    try {
        const entry = await db.getCacheEntry<CachedUserAttemptsPayload>(
            `${MOCK_ATTEMPTS_IDB_PREFIX}${userId}`
        );
        if (entry?.data && Array.isArray(entry.data.ids)) {
            memoryAttemptsCache.set(userId, entry.data);
            safeWriteLocalStorage(`${MOCK_ATTEMPTS_STORAGE_PREFIX}${userId}`, entry.data);
            return entry.data;
        }
    } catch {
        // Ignore IndexedDB failures
    }
    return syncPayload;
};

export const buildAttemptLookupFromRows = (
    rows: any[]
): { ids: string[]; attemptLookup: Record<string, AttemptStatusLookupEntry> } => {
    const uniqueIds = new Set<string>();
    const attemptLookup: Record<string, AttemptStatusLookupEntry> = {};

    const sortedRows = [...rows].sort((a, b) => {
        const aTime = Date.parse(String(a?.end_time ?? a?.created_at ?? '')) || 0;
        const bTime = Date.parse(String(b?.end_time ?? b?.created_at ?? '')) || 0;
        return bTime - aTime;
    });

    for (const row of sortedRows) {
        const testId = row?.test_id ? String(row.test_id).trim() : '';
        if (!testId) continue;
        uniqueIds.add(testId);

        const attemptId = row?.id ? String(row.id).trim() : '';
        if (!attemptId) continue;

        if (!attemptLookup[testId]) {
            attemptLookup[testId] = {};
        }

        const status = String(row?.status ?? '').trim();
        const attemptMode: StudentAttemptMode = row?.attempt_mode
            ? normalizeStudentAttemptMode(row.attempt_mode)
            : extractAttemptAnswersAndMeta(row?.answers).meta.attemptMode;

        if (status === 'completed') {
            if (!attemptLookup[testId].latestCompletedAttemptId) {
                attemptLookup[testId].latestCompletedAttemptId = attemptId;
            }
            if (attemptMode === 'instant') {
                if (!attemptLookup[testId].instantCompletedAttemptId) {
                    attemptLookup[testId].instantCompletedAttemptId = attemptId;
                }
            } else if (!attemptLookup[testId].mockCompletedAttemptId) {
                attemptLookup[testId].mockCompletedAttemptId = attemptId;
            }
        } else if (status === 'in_progress') {
            if (!attemptLookup[testId].activeInProgressAttemptId) {
                attemptLookup[testId].activeInProgressAttemptId = attemptId;
                attemptLookup[testId].activeInProgressMode = attemptMode;
            }
            if (attemptMode === 'instant') {
                if (!attemptLookup[testId].instantInProgressAttemptId) {
                    attemptLookup[testId].instantInProgressAttemptId = attemptId;
                }
            } else if (!attemptLookup[testId].mockInProgressAttemptId) {
                attemptLookup[testId].mockInProgressAttemptId = attemptId;
            }
        }
    }

    return { ids: Array.from(uniqueIds), attemptLookup };
};

/**
 * Synchronous 0ms cache lookup for a single mock test detail page (Memory -> `localStorage` -> prepared catalog snapshot),
 * always validating `DEC-0017` schedule window and active/published parent status.
 */
export const getCachedTestDetailsSnapshot = (
    testId: string,
    nowMs: number = Date.now(),
    options?: { includeScheduled?: boolean }
): any | null => {
    const trimmedId = String(testId ?? '').trim();
    if (!trimmedId) return null;

    const mem = memoryTestDetailCache.get(trimmedId);
    if (mem?.test && isCachedTestDetailVisible(mem.test, nowMs, options)) {
        return normalizeTestRecord(mem.test);
    }

    const stored = safeReadLocalStorage<{ test: any; fetchedAt: number }>(
        `${MOCK_TEST_DETAIL_STORAGE_PREFIX}${trimmedId}`
    );
    if (stored?.test && isCachedTestDetailVisible(stored.test, nowMs, options)) {
        const normalized = { ...stored, test: normalizeTestRecord(stored.test) };
        memoryTestDetailCache.set(trimmedId, normalized);
        return normalized.test;
    }

    const catalogTest = readCatalogFromSyncCache()?.tests.find((t) => t?.id === trimmedId);
    if (catalogTest && isCachedTestDetailVisible(catalogTest, nowMs, options)) {
        return normalizeTestRecord(catalogTest);
    }

    return null;
};

/**
 * Synchronous 0ms cache lookup for user-scoped attempt history on a specific mock test (`DEC-0004`).
 */
export const getCachedUserTestAttemptsSnapshot = (
    testId: string,
    userId?: string | null
): UserTestAttemptItem[] | null => {
    const trimmedTestId = String(testId ?? '').trim();
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedTestId || !trimmedUserId) return null;

    const cacheKey = `${trimmedUserId}_${trimmedTestId}`;
    const mem = memoryTestAttemptsCache.get(cacheKey);
    if (mem) return mem.attempts;

    const stored = safeReadLocalStorage<{ attempts: any[]; fetchedAt: number }>(
        `${MOCK_TEST_ATTEMPTS_STORAGE_PREFIX}${cacheKey}`
    );
    if (stored && Array.isArray(stored.attempts)) {
        const sanitized = stored.attempts.map(sanitizeUserTestAttempt);
        memoryTestAttemptsCache.set(cacheKey, {
            attempts: sanitized,
            fetchedAt: stored.fetchedAt ?? Date.now(),
        });
        return sanitized;
    }

    return null;
};

export const upsertCachedUserAttemptSummary = (
    userId: string,
    testId: string,
    item: UserTestAttemptItem
): void => {
    const cacheKey = `${userId}_${testId}`;
    const existing = getCachedUserTestAttemptsSnapshot(testId, userId) ?? [];
    const filtered = existing.filter((a) => a.id !== item.id);
    const nextList = [item, ...filtered];
    const payload = { attempts: nextList, fetchedAt: Date.now() };
    memoryTestAttemptsCache.set(cacheKey, payload);
    safeWriteLocalStorage(`${MOCK_TEST_ATTEMPTS_STORAGE_PREFIX}${cacheKey}`, payload);
    db.setCacheEntry(`${MOCK_TEST_ATTEMPTS_IDB_PREFIX}${cacheKey}`, payload).catch(() => {});

    const existingAttemptedIds = readAttemptsFromSyncCache(userId);
    if (!existingAttemptedIds.includes(testId)) {
        writeAttemptsToCache(userId, [testId, ...existingAttemptedIds]);
    }
};

/**
 * Verifies whether a specific `attemptId` has already been submitted locally (`DEC-0004`)
 * so stale remote `in_progress` rows never revert a completed offline submission.
 */
export const isTestAttemptLocallyCompleted = (
    testId: string,
    attemptId: string,
    userId: string
): boolean => {
    const trimmedTestId = String(testId ?? '').trim();
    const trimmedAttemptId = String(attemptId ?? '').trim();
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedAttemptId) return false;

    const detailSnapshot = getCachedPreparedMockAttemptByIdSnapshot(trimmedAttemptId);
    if (
        detailSnapshot &&
        detailSnapshot.status === 'completed' &&
        (!trimmedUserId || !detailSnapshot.user_id || detailSnapshot.user_id === trimmedUserId) &&
        (!trimmedTestId || !detailSnapshot.test_id || detailSnapshot.test_id === trimmedTestId)
    ) {
        return true;
    }

    if (trimmedTestId && trimmedUserId) {
        const testAttempts = getCachedUserTestAttemptsSnapshot(trimmedTestId, trimmedUserId);
        if (
            Array.isArray(testAttempts) &&
            testAttempts.some((a) => a.id === trimmedAttemptId && a.status === 'completed')
        ) {
            return true;
        }
    }

    return false;
};

export const findLocallyCompletedAttemptSnapshot = (
    testId: string,
    attemptId: string,
    userId: string
): {
    score: number;
    accuracy: number;
    timeTakenSeconds: number | null;
    answeredCount: number | null;
    activityAt: string | null;
} | null => {
    const trimmedTestId = String(testId ?? '').trim();
    const trimmedAttemptId = String(attemptId ?? '').trim();
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedAttemptId) return null;

    const detail = getCachedPreparedMockAttemptByIdSnapshot(trimmedAttemptId);
    if (
        detail &&
        detail.status === 'completed' &&
        (!trimmedUserId || !detail.user_id || detail.user_id === trimmedUserId) &&
        (!trimmedTestId || !detail.test_id || detail.test_id === trimmedTestId)
    ) {
        const cleanAnswerCount =
            detail.answers && typeof detail.answers === 'object'
                ? Object.keys(detail.answers).filter((k) => k !== '__cbt_meta').length
                : 0;
        return {
            score: Number.isFinite(Number(detail.score)) ? Number(detail.score) : 0,
            accuracy: Number.isFinite(Number(detail.accuracy)) ? Number(detail.accuracy) : 0,
            timeTakenSeconds:
                detail.time_taken_seconds !== null && detail.time_taken_seconds !== undefined
                    ? Number(detail.time_taken_seconds)
                    : null,
            answeredCount: cleanAnswerCount,
            activityAt: detail.end_time ?? detail.created_at ?? detail.start_time ?? null,
        };
    }

    if (trimmedTestId && trimmedUserId) {
        const attempts = getCachedUserTestAttemptsSnapshot(trimmedTestId, trimmedUserId);
        const match = attempts?.find(
            (a) => a.id === trimmedAttemptId && a.status === 'completed'
        );
        if (match) {
            return {
                score: match.score,
                accuracy: match.accuracy,
                timeTakenSeconds: match.time_taken_seconds,
                answeredCount: null,
                activityAt: match.end_time ?? match.created_at ?? match.start_time ?? null,
            };
        }
    }

    return null;
};

/**
 * Synchronous 0ms cache lookup for an active `in_progress` mock-test session (`DEC-0004`).
 * Checks mode-scoped cache keys (`__mock`, `__instant`) alongside legacy un-suffixed keys.
 */
export const getCachedActivePreparedMockAttempt = (
    testId: string,
    userId?: string | null,
    resumeAttemptId?: string | null,
    preferredMode?: StudentAttemptMode | null
): PreparedMockActiveAttemptState | null => {
    const trimmedTestId = String(testId ?? '').trim();
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedTestId || !trimmedUserId) return null;

    const normalizedPreferredMode = preferredMode
        ? normalizeStudentAttemptMode(preferredMode)
        : null;
    const legacyKey = buildActiveAttemptCacheKey(trimmedTestId, trimmedUserId);
    const candidateKeys = normalizedPreferredMode
        ? [
              buildModeScopedActiveAttemptCacheKey(trimmedTestId, trimmedUserId, normalizedPreferredMode),
              legacyKey,
          ]
        : [
              buildModeScopedActiveAttemptCacheKey(trimmedTestId, trimmedUserId, 'mock'),
              buildModeScopedActiveAttemptCacheKey(trimmedTestId, trimmedUserId, 'instant'),
              legacyKey,
          ];

    const matchesResume = (candidate: PreparedMockActiveAttemptState | null): boolean => {
        if (!candidate || candidate.status !== 'in_progress') return false;
        if (isTestAttemptLocallyCompleted(trimmedTestId, candidate.attemptId, trimmedUserId)) {
            return false;
        }
        if (resumeAttemptId && candidate.attemptId !== resumeAttemptId) return false;
        if (
            !resumeAttemptId &&
            normalizedPreferredMode &&
            normalizeStudentAttemptMode(candidate.attemptMode) !== normalizedPreferredMode
        ) {
            return false;
        }
        return true;
    };

    const candidates: PreparedMockActiveAttemptState[] = [];
    for (const candidateKey of candidateKeys) {
        const mem = memoryActiveAttemptCache.get(candidateKey) ?? null;
        if (matchesResume(mem) && mem) {
            candidates.push(mem);
            continue;
        }
        const stored = normalizeActiveAttemptState(
            safeReadLocalStorage<unknown>(`${MOCK_ACTIVE_ATTEMPT_STORAGE_PREFIX}${candidateKey}`),
            { testId: trimmedTestId, userId: trimmedUserId }
        );
        if (matchesResume(stored) && stored) {
            memoryActiveAttemptCache.set(candidateKey, stored);
            candidates.push(stored);
        }
    }

    if (candidates.length === 0) return null;
    candidates.sort(
        (a, b) =>
            parseContinueLearningTimestampMs(b.updatedAt || b.startedAt) -
            parseContinueLearningTimestampMs(a.updatedAt || a.startedAt)
    );
    return candidates[0];
};

/**
 * Synchronous 0ms lookup returning all active `in_progress` modes (`mock` & `instant`) for a single test.
 */
export const readLocalActiveAttemptsForTest = (
    testId: string,
    userId?: string | null
): PreparedMockActiveAttemptState[] => {
    const trimmedTestId = String(testId ?? '').trim();
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedTestId || !trimmedUserId) return [];

    const byAttemptId = new Map<string, PreparedMockActiveAttemptState>();
    const candidateKeys = [
        buildModeScopedActiveAttemptCacheKey(trimmedTestId, trimmedUserId, 'mock'),
        buildModeScopedActiveAttemptCacheKey(trimmedTestId, trimmedUserId, 'instant'),
        buildActiveAttemptCacheKey(trimmedTestId, trimmedUserId),
    ];

    for (const candidateKey of candidateKeys) {
        const mem = memoryActiveAttemptCache.get(candidateKey) ?? null;
        const stored = !mem
            ? normalizeActiveAttemptState(
                  safeReadLocalStorage<unknown>(`${MOCK_ACTIVE_ATTEMPT_STORAGE_PREFIX}${candidateKey}`),
                  { testId: trimmedTestId, userId: trimmedUserId }
              )
            : null;
        const candidate = mem ?? stored;
        if (
            candidate &&
            candidate.status === 'in_progress' &&
            candidate.userId === trimmedUserId &&
            candidate.testId === trimmedTestId &&
            !isTestAttemptLocallyCompleted(trimmedTestId, candidate.attemptId, trimmedUserId)
        ) {
            if (stored && !mem) {
                memoryActiveAttemptCache.set(candidateKey, stored);
            }
            const existing = byAttemptId.get(candidate.attemptId);
            if (
                !existing ||
                parseContinueLearningTimestampMs(candidate.updatedAt || candidate.startedAt) >=
                    parseContinueLearningTimestampMs(existing.updatedAt || existing.startedAt)
            ) {
                byAttemptId.set(candidate.attemptId, candidate);
            }
        }
    }

    return Array.from(byAttemptId.values());
};

export const parseContinueLearningTimestampMs = (raw?: string | null): number => {
    if (!raw) return 0;
    const ms = Date.parse(String(raw));
    return Number.isFinite(ms) ? ms : 0;
};

/**
 * Reads all active offline `in_progress` mock-test sessions for a user in 0ms
 * from `memoryActiveAttemptCache` and `window.localStorage`.
 */
export const readLocalActiveAttemptsForUser = (
    userId: string
): PreparedMockActiveAttemptState[] => {
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedUserId) return [];

    const prefix = `${trimmedUserId}_`;
    const storagePrefix = `${MOCK_ACTIVE_ATTEMPT_STORAGE_PREFIX}${prefix}`;
    const byAttemptId = new Map<string, PreparedMockActiveAttemptState>();

    const considerCandidate = (raw: unknown, fallbackTestId?: string) => {
        const normalized = normalizeActiveAttemptState(raw, {
            testId: fallbackTestId,
            userId: trimmedUserId,
        });
        if (!normalized) return;
        if (normalized.userId !== trimmedUserId || normalized.status !== 'in_progress') return;
        if (isTestAttemptLocallyCompleted(normalized.testId, normalized.attemptId, trimmedUserId)) {
            return;
        }
        const existing = byAttemptId.get(normalized.attemptId);
        if (!existing) {
            byAttemptId.set(normalized.attemptId, normalized);
            return;
        }
        const existingMs = parseContinueLearningTimestampMs(existing.updatedAt || existing.startedAt);
        const nextMs = parseContinueLearningTimestampMs(normalized.updatedAt || normalized.startedAt);
        if (nextMs >= existingMs) {
            byAttemptId.set(normalized.attemptId, normalized);
        }
    };

    for (const [key, value] of memoryActiveAttemptCache.entries()) {
        if (key.startsWith(prefix) || value?.userId === trimmedUserId) {
            considerCandidate(value, value?.testId);
        }
    }

    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            for (let i = 0; i < window.localStorage.length; i += 1) {
                const storageKey = window.localStorage.key(i);
                if (storageKey && storageKey.startsWith(storagePrefix)) {
                    const fallbackTestId = stripModeSuffixFromActiveCacheKey(
                        storageKey.slice(storagePrefix.length)
                    );
                    considerCandidate(safeReadLocalStorage<unknown>(storageKey), fallbackTestId);
                }
            }
        }
    } catch {
        // Ignore localStorage enumeration errors
    }

    return Array.from(byAttemptId.values());
};

export const sanitizeContinueLearningItem = (raw: any): ContinueLearningItem | null => {
    if (!raw || typeof raw !== 'object') return null;
    const attemptId = String(raw.attemptId ?? '').trim();
    const testId = String(raw.testId ?? '').trim();
    if (!attemptId || !testId) return null;

    const status: ContinueLearningItem['status'] =
        raw.status === 'completed' ? 'completed' : 'in_progress';
    const rawDuration = Number(raw.durationMinutes ?? 0);
    const rawTotalQ = Number(raw.totalQuestions ?? 0);
    const rawAnswered = Number(raw.answeredCount ?? 0);
    const rawScore = Number(raw.score ?? 0);
    const rawTotalMarks = Number(raw.totalMarks ?? 0);
    const rawPassingMarks = Number(raw.passingMarks ?? 0);
    const rawAccuracy = Number(raw.accuracy ?? 0);
    const rawRemaining =
        raw.remainingSeconds !== null && raw.remainingSeconds !== undefined
            ? Number(raw.remainingSeconds)
            : null;
    const rawTimeTaken =
        raw.timeTakenSeconds !== null && raw.timeTakenSeconds !== undefined
            ? Number(raw.timeTakenSeconds)
            : null;

    return {
        attemptId,
        testId,
        seriesId: raw.seriesId ? String(raw.seriesId) : null,
        categoryId: raw.categoryId ? String(raw.categoryId) : null,
        testName: String(raw.testName ?? 'Untitled Mock Test'),
        seriesName: String(raw.seriesName ?? 'Mock Series'),
        categoryName: String(raw.categoryName ?? 'Mock Test'),
        status,
        attemptMode: normalizeStudentAttemptMode(raw.attemptMode ?? raw.attempt_mode),
        ...(raw.testAttemptMode || raw.test_attempt_mode
            ? { testAttemptMode: normalizeMockTestAttemptMode(raw.testAttemptMode ?? raw.test_attempt_mode) }
            : {}),
        ...(() => {
            const policy = normalizeLearningTimerPolicy({
                attempt_mode: raw.testAttemptMode ?? raw.test_attempt_mode,
                learning_timer_mode: raw.learningTimerMode ?? raw.learning_timer_mode,
                learning_question_time_seconds:
                    raw.learningQuestionTimeSeconds ?? raw.learning_question_time_seconds,
            });
            return {
                learningTimerMode: policy.mode,
                learningQuestionTimeSeconds: policy.secondsPerQuestion,
            };
        })(),
        answeredCount: Number.isFinite(rawAnswered) && rawAnswered >= 0 ? Math.trunc(rawAnswered) : 0,
        totalQuestions: Number.isFinite(rawTotalQ) && rawTotalQ >= 0 ? Math.trunc(rawTotalQ) : 0,
        remainingSeconds:
            status === 'in_progress' && rawRemaining !== null && Number.isFinite(rawRemaining)
                ? Math.max(0, Math.trunc(rawRemaining))
                : null,
        durationMinutes: Number.isFinite(rawDuration) && rawDuration >= 0 ? rawDuration : 0,
        score: Number.isFinite(rawScore) ? rawScore : 0,
        totalMarks: Number.isFinite(rawTotalMarks) && rawTotalMarks >= 0 ? rawTotalMarks : 0,
        passingMarks: Number.isFinite(rawPassingMarks) && rawPassingMarks >= 0 ? rawPassingMarks : 0,
        accuracy: Number.isFinite(rawAccuracy) ? rawAccuracy : 0,
        timeTakenSeconds:
            rawTimeTaken !== null && Number.isFinite(rawTimeTaken)
                ? Math.max(0, Math.trunc(rawTimeTaken))
                : null,
        activityAt: String(raw.activityAt ?? new Date(0).toISOString()),
        release_date: raw.release_date ? String(raw.release_date) : null,
        expiry_date: raw.expiry_date ? String(raw.expiry_date) : null,
        is_published: raw.is_published !== false,
        series_is_published: raw.series_is_published !== false,
        category_is_active: raw.category_is_active !== false,
    };
};

export const isContinueLearningItemVisible = (
    item: ContinueLearningItem,
    nowMs: number = Date.now()
): boolean =>
    item.is_published !== false &&
    item.series_is_published !== false &&
    item.category_is_active !== false &&
    isTestWithinScheduleWindow(
        { release_date: item.release_date, expiry_date: item.expiry_date },
        nowMs
    );

export const resolveContinueLearningTestMeta = (
    testId: string,
    row: any,
    catalogTests: any[] | undefined,
    nowMs: number
): ResolvedContinueLearningTestMeta | null => {
    const joinedTest = row?.[DB_TABLES.MOCK.TESTS] ?? row?.mock_tests ?? row?.test ?? null;
    const catalogMatch = Array.isArray(catalogTests)
        ? catalogTests.find((t) => t?.id === testId)
        : undefined;
    const testObj = joinedTest ?? catalogMatch ?? getCachedTestDetailsSnapshot(testId, nowMs);
    if (!testObj) return null;

    const syncCatalog = !joinedTest ? readCatalogFromSyncCache() : null;
    const seriesObj =
        testObj[DB_TABLES.MOCK.SERIES] ??
        testObj.mock_series ??
        testObj.test_series ??
        (testObj.series_id && syncCatalog?.series
            ? syncCatalog.series.find((s) => s?.id === testObj.series_id)
            : null);
    const categoryObj =
        seriesObj?.[DB_TABLES.MOCK.CATEGORIES] ??
        seriesObj?.mock_categories ??
        seriesObj?.exam_categories ??
        (seriesObj?.category_id && syncCatalog?.categories
            ? syncCatalog.categories.find((c) => c?.id === seriesObj.category_id)
            : null);

    const is_published = testObj.is_published !== false;
    const series_is_published = seriesObj
        ? seriesObj.is_published !== false
        : testObj.series_is_published !== false;
    const category_is_active = categoryObj
        ? categoryObj.is_active !== false
        : testObj.category_is_active !== false;
    const release_date = testObj.release_date ?? null;
    const expiry_date = testObj.expiry_date ?? null;

    if (
        !is_published ||
        !series_is_published ||
        !category_is_active ||
        !isTestWithinScheduleWindow({ release_date, expiry_date }, nowMs)
    ) {
        return null;
    }

    const totalQuestions = Array.isArray(testObj.question_ids)
        ? testObj.question_ids.length
        : Math.max(0, Number(testObj.question_count ?? 0) || 0);
    const durationMinutes = Math.max(0, Number(testObj.duration_minutes ?? 0) || 0);
    const totalMarks = resolveEffectiveMeritTotalMarks(testObj) || 0;
    const passingMarks = Number(testObj.passing_marks ?? 0) || 0;

    return {
        seriesId: testObj.series_id ?? seriesObj?.id ?? null,
        categoryId: categoryObj?.id ?? seriesObj?.category_id ?? testObj.category_id ?? null,
        testName: String(testObj.name ?? 'Untitled Mock Test'),
        seriesName: String(seriesObj?.name ?? testObj.series_name ?? 'Mock Series'),
        categoryName: String(categoryObj?.name ?? testObj.category_name ?? 'Mock Test'),
        totalQuestions,
        durationMinutes,
        totalMarks,
        passingMarks,
        testAttemptMode: normalizeMockTestAttemptMode(testObj.attempt_mode ?? testObj.testAttemptMode),
        ...(() => {
            const policy = normalizeLearningTimerPolicy(testObj);
            return {
                learningTimerMode: policy.mode,
                learningQuestionTimeSeconds: policy.secondsPerQuestion,
            };
        })(),
        release_date: release_date ? String(release_date) : null,
        expiry_date: expiry_date ? String(expiry_date) : null,
        is_published,
        series_is_published,
        category_is_active,
    };
};

export const dedupeAndSortContinueLearningItems = (
    items: ContinueLearningItem[],
    limit: number
): ContinueLearningItem[] => {
    const dedupedByTestAndMode = new Map<string, ContinueLearningItem>();
    for (const item of items) {
        const modeKey = `${item.testId}::${normalizeStudentAttemptMode(item.attemptMode)}`;
        const current = dedupedByTestAndMode.get(modeKey);
        if (!current) {
            dedupedByTestAndMode.set(modeKey, item);
            continue;
        }
        if (item.status === 'in_progress' && current.status !== 'in_progress') {
            dedupedByTestAndMode.set(modeKey, item);
            continue;
        }
        if (item.status === current.status) {
            if (
                parseContinueLearningTimestampMs(item.activityAt) >
                parseContinueLearningTimestampMs(current.activityAt)
            ) {
                dedupedByTestAndMode.set(modeKey, item);
            }
        }
    }

    const sorted = Array.from(dedupedByTestAndMode.values()).sort((a, b) => {
        if (a.status !== b.status) {
            return a.status === 'in_progress' ? -1 : 1;
        }
        return (
            parseContinueLearningTimestampMs(b.activityAt) -
            parseContinueLearningTimestampMs(a.activityAt)
        );
    });

    const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.trunc(limit)) : 4;
    return sorted.slice(0, safeLimit);
};

export const syncContinueLearningOnLocalSubmit = (params: {
    userId: string;
    testId: string;
    test: any;
    attempt: UserTestAttemptItem;
    answeredCount: number;
}): void => {
    const trimmedUserId = String(params.userId ?? '').trim();
    const trimmedTestId = String(params.testId ?? '').trim();
    if (!trimmedUserId || !trimmedTestId) return;

    const existingSync =
        memoryContinueLearningCache.get(trimmedUserId) ??
        safeReadLocalStorage<{ items: ContinueLearningItem[]; fetchedAt: number }>(
            `${MOCK_CONTINUE_LEARNING_STORAGE_PREFIX}${trimmedUserId}`
        );

    const existingItems = Array.isArray(existingSync?.items)
        ? existingSync.items
              .map(sanitizeContinueLearningItem)
              .filter((x): x is ContinueLearningItem => Boolean(x))
        : [];

    const existingForTest = existingItems.find((item) => item.testId === trimmedTestId);
    const resolvedMeta = params.test
        ? resolveContinueLearningTestMeta(
              trimmedTestId,
              { [DB_TABLES.MOCK.TESTS]: params.test },
              undefined,
              Date.now()
          )
        : null;

    if (!resolvedMeta && !existingForTest) return;

    const submittedMode = normalizeStudentAttemptMode(params.attempt.attempt_mode);
    const completedEntry: ContinueLearningItem = {
        attemptId: params.attempt.id,
        testId: trimmedTestId,
        seriesId: resolvedMeta?.seriesId ?? existingForTest?.seriesId ?? null,
        categoryId: resolvedMeta?.categoryId ?? existingForTest?.categoryId ?? null,
        testName: resolvedMeta?.testName ?? existingForTest?.testName ?? 'Untitled Mock Test',
        seriesName: resolvedMeta?.seriesName ?? existingForTest?.seriesName ?? 'Mock Series',
        categoryName: resolvedMeta?.categoryName ?? existingForTest?.categoryName ?? 'Mock Test',
        status: 'completed',
        attemptMode: submittedMode,
        ...(resolvedMeta?.testAttemptMode || existingForTest?.testAttemptMode
            ? { testAttemptMode: resolvedMeta?.testAttemptMode ?? existingForTest?.testAttemptMode }
            : {}),
        learningTimerMode:
            resolvedMeta?.learningTimerMode ?? existingForTest?.learningTimerMode ?? 'untimed',
        learningQuestionTimeSeconds:
            resolvedMeta?.learningQuestionTimeSeconds ??
            existingForTest?.learningQuestionTimeSeconds ??
            null,
        answeredCount: params.answeredCount,
        totalQuestions: resolvedMeta?.totalQuestions ?? existingForTest?.totalQuestions ?? 0,
        remainingSeconds: null,
        durationMinutes: resolvedMeta?.durationMinutes ?? existingForTest?.durationMinutes ?? 0,
        score: params.attempt.score,
        totalMarks: resolvedMeta?.totalMarks ?? existingForTest?.totalMarks ?? 0,
        passingMarks: resolvedMeta?.passingMarks ?? existingForTest?.passingMarks ?? 0,
        accuracy: params.attempt.accuracy,
        timeTakenSeconds: params.attempt.time_taken_seconds,
        activityAt:
            params.attempt.end_time ??
            params.attempt.created_at ??
            params.attempt.start_time ??
            new Date().toISOString(),
        release_date: resolvedMeta?.release_date ?? existingForTest?.release_date ?? null,
        expiry_date: resolvedMeta?.expiry_date ?? existingForTest?.expiry_date ?? null,
        is_published: resolvedMeta?.is_published ?? existingForTest?.is_published ?? true,
        series_is_published:
            resolvedMeta?.series_is_published ?? existingForTest?.series_is_published ?? true,
        category_is_active:
            resolvedMeta?.category_is_active ?? existingForTest?.category_is_active ?? true,
    };

    const nextItems = dedupeAndSortContinueLearningItems(
        [
            completedEntry,
            ...existingItems.filter(
                (item) =>
                    !(
                        item.testId === trimmedTestId &&
                        normalizeStudentAttemptMode(item.attemptMode) === submittedMode
                    )
            ),
        ],
        12
    );
    const payload = { items: nextItems, fetchedAt: Date.now() };
    memoryContinueLearningCache.set(trimmedUserId, payload);
    safeWriteLocalStorage(`${MOCK_CONTINUE_LEARNING_STORAGE_PREFIX}${trimmedUserId}`, payload);
    db.setCacheEntry?.(`${MOCK_CONTINUE_LEARNING_IDB_PREFIX}${trimmedUserId}`, payload)?.catch(
        () => {}
    );
};

const purgeCatalogAndQuestionCachesInternal = (options: {
    scope: 'catalog' | 'questions';
    testId?: string;
    seriesId?: string;
    includeLeaderboards: boolean;
}): void => {
    const trimmedTestId = options.testId ? String(options.testId).trim() : '';
    const trimmedSeriesId = options.seriesId ? String(options.seriesId).trim() : '';

    mockMemoryCacheState.catalog = null;
    mockMemoryCacheState.seriesCatalog = null;
    mockMemoryCacheState.home = null;
    mockMemoryCacheState.liveTests = null;
    safeRemoveLocalStorage(MOCK_CATALOG_STORAGE_KEY);
    safeRemoveLocalStorage(MOCK_SERIES_CATALOG_STORAGE_KEY);
    safeRemoveLocalStorage(MOCK_HOME_STORAGE_KEY);
    safeRemoveLocalStorage(MOCK_LIVE_TESTS_STORAGE_KEY);

    const lsPrefixes: string[] = [];
    const idbPrefixes: string[] = [
        MOCK_CATALOG_IDB_KEY,
        MOCK_SERIES_CATALOG_IDB_KEY,
        MOCK_HOME_IDB_KEY,
        MOCK_LIVE_TESTS_IDB_KEY,
    ];

    if (trimmedTestId) {
        memoryTestDetailCache.delete(trimmedTestId);
        memoryTestQuestionsCache.delete(trimmedTestId);
        memoryActiveMockQuestionsCache.delete(trimmedTestId);
        safeRemoveLocalStorage(`${MOCK_TEST_DETAIL_STORAGE_PREFIX}${trimmedTestId}`);
        safeRemoveLocalStorage(`${MOCK_TEST_QUESTIONS_STORAGE_PREFIX}${trimmedTestId}`);
        idbPrefixes.push(
            `${MOCK_TEST_DETAIL_IDB_PREFIX}${trimmedTestId}`,
            `${MOCK_TEST_QUESTIONS_IDB_PREFIX}${trimmedTestId}`,
            `${MOCK_ACTIVE_QUESTIONS_IDB_PREFIX}${trimmedTestId}`
        );
        if (options.includeLeaderboards) {
            memoryLeaderboardCache.delete(trimmedTestId);
            safeRemoveLocalStorage(`${MOCK_LEADERBOARD_STORAGE_PREFIX}${trimmedTestId}`);
            idbPrefixes.push(`${MOCK_LEADERBOARD_IDB_PREFIX}${trimmedTestId}`);
        }
        memoryQuestionStatsCache.delete(trimmedTestId);
        safeRemoveLocalStorage(`${MOCK_QUESTION_STATS_STORAGE_PREFIX}${trimmedTestId}`);
        idbPrefixes.push(`${MOCK_QUESTION_STATS_IDB_PREFIX}${trimmedTestId}`);
    } else {
        memoryTestDetailCache.clear();
        memoryTestQuestionsCache.clear();
        memoryActiveMockQuestionsCache.clear();
        memoryQuestionStatsCache.clear();
        lsPrefixes.push(
            MOCK_TEST_DETAIL_STORAGE_PREFIX,
            MOCK_TEST_QUESTIONS_STORAGE_PREFIX,
            MOCK_QUESTION_STATS_STORAGE_PREFIX
        );
        idbPrefixes.push(
            MOCK_TEST_DETAIL_IDB_PREFIX,
            MOCK_TEST_QUESTIONS_IDB_PREFIX,
            MOCK_ACTIVE_QUESTIONS_IDB_PREFIX,
            MOCK_QUESTION_STATS_IDB_PREFIX
        );
        if (options.includeLeaderboards) {
            memoryLeaderboardCache.clear();
            lsPrefixes.push(MOCK_LEADERBOARD_STORAGE_PREFIX);
            idbPrefixes.push(MOCK_LEADERBOARD_IDB_PREFIX);
        }
    }

    if (trimmedSeriesId) {
        memorySeriesBundleCache.delete(trimmedSeriesId);
        safeRemoveLocalStorage(`${MOCK_SERIES_BUNDLE_STORAGE_PREFIX}${trimmedSeriesId}`);
        idbPrefixes.push(`${MOCK_SERIES_BUNDLE_IDB_PREFIX}${trimmedSeriesId}`);
        if (trimmedTestId) {
            for (const [bundleSeriesId, bundle] of Array.from(memorySeriesBundleCache.entries())) {
                if (
                    Array.isArray(bundle?.tests) &&
                    bundle.tests.some((t) => String(t?.id ?? '') === trimmedTestId)
                ) {
                    memorySeriesBundleCache.delete(bundleSeriesId);
                    safeRemoveLocalStorage(`${MOCK_SERIES_BUNDLE_STORAGE_PREFIX}${bundleSeriesId}`);
                    idbPrefixes.push(`${MOCK_SERIES_BUNDLE_IDB_PREFIX}${bundleSeriesId}`);
                }
            }
        }
    } else {
        memorySeriesBundleCache.clear();
        lsPrefixes.push(MOCK_SERIES_BUNDLE_STORAGE_PREFIX);
        idbPrefixes.push(MOCK_SERIES_BUNDLE_IDB_PREFIX);
    }

    removeLocalStorageKeysByPrefixes(lsPrefixes);
    db.deleteCacheEntriesByPrefix?.(idbPrefixes)?.catch(() => {});

    emitMockCacheInvalidatedEvent({
        scope: options.scope,
        ...(trimmedTestId ? { testId: trimmedTestId } : {}),
        ...(trimmedSeriesId ? { seriesId: trimmedSeriesId } : {}),
    });
};

/**
 * Invalidates admin-controlled mock-test catalog, series-bundle, test-detail, question-payload,
 * and optional leaderboard caches across Memory, `localStorage`, and `MindFlowDB.sync_metadata`,
 * broadcasting an epoch/event notification without disturbing active student attempts or attempt history (`DEC-0004`).
 */
export const invalidateMockTestsCatalogCaches = (options?: {
    testId?: string;
    seriesId?: string;
    includeLeaderboards?: boolean;
}): void => {
    purgeCatalogAndQuestionCachesInternal({
        scope: 'catalog',
        testId: options?.testId,
        seriesId: options?.seriesId,
        includeLeaderboards: options?.includeLeaderboards !== false,
    });
};

/**
 * Invalidates question-payload, test-detail, series-bundle, and catalog caches across
 * Memory, `localStorage`, and `MindFlowDB.sync_metadata` without clearing active student
 * attempt answers or attempt history (`DEC-0004`).
 */
export const invalidatePreparedMockQuestionCaches = (): void => {
    purgeCatalogAndQuestionCachesInternal({
        scope: 'questions',
        includeLeaderboards: false,
    });
};

/**
 * Invalidates user-scoped attempt history, continue-learning, and global leaderboard caches
 * after offline submission queue replay completes, without clearing active attempt or attempt detail caches.
 */
export const invalidatePreparedMockPostReplayCaches = (userId: string): void => {
    const trimmedUserId = String(userId ?? '').trim();

    memoryLeaderboardCache.clear();
    const lsPrefixes: string[] = [MOCK_LEADERBOARD_STORAGE_PREFIX];
    const idbPrefixes: string[] = [MOCK_LEADERBOARD_IDB_PREFIX];

    if (trimmedUserId) {
        memoryAttemptsCache.delete(trimmedUserId);
        safeRemoveLocalStorage(`${MOCK_ATTEMPTS_STORAGE_PREFIX}${trimmedUserId}`);

        memoryContinueLearningCache.delete(trimmedUserId);
        safeRemoveLocalStorage(`${MOCK_CONTINUE_LEARNING_STORAGE_PREFIX}${trimmedUserId}`);

        const userPrefix = `${trimmedUserId}_`;
        for (const key of Array.from(memoryTestAttemptsCache.keys())) {
            if (key.startsWith(userPrefix)) {
                memoryTestAttemptsCache.delete(key);
                safeRemoveLocalStorage(`${MOCK_TEST_ATTEMPTS_STORAGE_PREFIX}${key}`);
            }
        }
        for (const key of Array.from(memorySeriesAttemptsCache.keys())) {
            if (key.startsWith(userPrefix)) {
                memorySeriesAttemptsCache.delete(key);
                safeRemoveLocalStorage(`${MOCK_SERIES_ATTEMPTS_STORAGE_PREFIX}${key}`);
            }
        }

        lsPrefixes.push(
            `${MOCK_TEST_ATTEMPTS_STORAGE_PREFIX}${userPrefix}`,
            `${MOCK_SERIES_ATTEMPTS_STORAGE_PREFIX}${userPrefix}`
        );
        idbPrefixes.push(
            `${MOCK_ATTEMPTS_IDB_PREFIX}${trimmedUserId}`,
            `${MOCK_CONTINUE_LEARNING_IDB_PREFIX}${trimmedUserId}`,
            `${MOCK_TEST_ATTEMPTS_IDB_PREFIX}${userPrefix}`,
            `${MOCK_SERIES_ATTEMPTS_IDB_PREFIX}${userPrefix}`
        );
    }

    removeLocalStorageKeysByPrefixes(lsPrefixes);
    db.deleteCacheEntriesByPrefix?.(idbPrefixes)?.catch(() => {});
    emitMockCacheInvalidatedEvent({ scope: 'attempt_replay' });
};

export const invalidateCoursePurchaseCaches = (userId?: string | null): void => {
    const trimmedUserId = userId ? String(userId).trim() : '';
    if (trimmedUserId) {
        memoryEntitlementsCache.delete(trimmedUserId);
        memoryReceiptsCache.delete(trimmedUserId);
        lastEntitlementReconcileAt.delete(trimmedUserId);
        safeRemoveLocalStorage(`${MOCK_ENTITLEMENTS_STORAGE_PREFIX}${trimmedUserId}`);
        safeRemoveLocalStorage(`${MOCK_RECEIPTS_STORAGE_PREFIX}${trimmedUserId}`);
        db.deleteCacheEntriesByPrefix?.([
            `${MOCK_ENTITLEMENTS_IDB_PREFIX}${trimmedUserId}`,
            `${MOCK_RECEIPTS_IDB_PREFIX}${trimmedUserId}`,
        ])?.catch(() => {});
    } else {
        memoryEntitlementsCache.clear();
        memoryReceiptsCache.clear();
        lastEntitlementReconcileAt.clear();
        removeLocalStorageKeysByPrefixes([
            MOCK_ENTITLEMENTS_STORAGE_PREFIX,
            MOCK_RECEIPTS_STORAGE_PREFIX,
        ]);
        db.deleteCacheEntriesByPrefix?.([
            MOCK_ENTITLEMENTS_IDB_PREFIX,
            MOCK_RECEIPTS_IDB_PREFIX,
        ])?.catch(() => {});
    }
    emitMockCacheInvalidatedEvent({ scope: 'catalog' });
};

/**
 * Clears all in-memory, `localStorage`, and IndexedDB prepared mock-test caches.
 */
export const clearPreparedMockTestsCache = (userId?: string | null): void => {
    mockMemoryCacheState.catalog = null;
    mockMemoryCacheState.seriesCatalog = null;
    mockMemoryCacheState.home = null;
    mockMemoryCacheState.liveTests = null;
    memoryTestDetailCache.clear();
    memoryTestQuestionsCache.clear();
    memorySeriesBundleCache.clear();
    memoryLeaderboardCache.clear();
    memoryQuestionStatsCache.clear();

    const trimmedUserId = userId ? String(userId).trim() : '';
    if (trimmedUserId) {
        memoryAttemptsCache.delete(trimmedUserId);
        safeRemoveLocalStorage(`${MOCK_ATTEMPTS_STORAGE_PREFIX}${trimmedUserId}`);
        memorySavedTestsCache.delete(trimmedUserId);
        safeRemoveLocalStorage(`${MOCK_SAVED_TESTS_STORAGE_PREFIX}${trimmedUserId}`);
        memoryContinueLearningCache.delete(trimmedUserId);
        safeRemoveLocalStorage(`${MOCK_CONTINUE_LEARNING_STORAGE_PREFIX}${trimmedUserId}`);
        memoryEntitlementsCache.delete(trimmedUserId);
        lastEntitlementReconcileAt.delete(trimmedUserId);
        safeRemoveLocalStorage(`${MOCK_ENTITLEMENTS_STORAGE_PREFIX}${trimmedUserId}`);
        memoryReceiptsCache.delete(trimmedUserId);
        safeRemoveLocalStorage(`${MOCK_RECEIPTS_STORAGE_PREFIX}${trimmedUserId}`);
        memorySolutionFeedbackCache.delete(trimmedUserId);
        safeRemoveLocalStorage(`${MOCK_SOLUTION_FEEDBACK_STORAGE_PREFIX}${trimmedUserId}`);

        const userPrefix = `${trimmedUserId}_`;
        for (const key of Array.from(memoryTestAttemptsCache.keys())) {
            if (key.startsWith(userPrefix)) {
                memoryTestAttemptsCache.delete(key);
                safeRemoveLocalStorage(`${MOCK_TEST_ATTEMPTS_STORAGE_PREFIX}${key}`);
            }
        }
        for (const key of Array.from(memoryActiveAttemptCache.keys())) {
            if (key.startsWith(userPrefix)) {
                memoryActiveAttemptCache.delete(key);
                safeRemoveLocalStorage(`${MOCK_ACTIVE_ATTEMPT_STORAGE_PREFIX}${key}`);
            }
        }
        for (const key of Array.from(memorySeriesAttemptsCache.keys())) {
            if (key.startsWith(userPrefix)) {
                memorySeriesAttemptsCache.delete(key);
                safeRemoveLocalStorage(`${MOCK_SERIES_ATTEMPTS_STORAGE_PREFIX}${key}`);
            }
        }

        removeLocalStorageKeysByPrefixes([
            MOCK_TEST_DETAIL_STORAGE_PREFIX,
            MOCK_TEST_QUESTIONS_STORAGE_PREFIX,
            MOCK_SERIES_BUNDLE_STORAGE_PREFIX,
            MOCK_LEADERBOARD_STORAGE_PREFIX,
            MOCK_QUESTION_STATS_STORAGE_PREFIX,
            `${MOCK_TEST_ATTEMPTS_STORAGE_PREFIX}${userPrefix}`,
            `${MOCK_ACTIVE_ATTEMPT_STORAGE_PREFIX}${userPrefix}`,
            `${MOCK_SERIES_ATTEMPTS_STORAGE_PREFIX}${userPrefix}`,
        ]);

        db.deleteCacheEntriesByPrefix?.([
            MOCK_CATALOG_IDB_KEY,
            MOCK_SERIES_CATALOG_IDB_KEY,
            MOCK_HOME_IDB_KEY,
            MOCK_LIVE_TESTS_IDB_KEY,
            MOCK_TEST_DETAIL_IDB_PREFIX,
            MOCK_TEST_QUESTIONS_IDB_PREFIX,
            MOCK_ACTIVE_QUESTIONS_IDB_PREFIX,
            MOCK_SERIES_BUNDLE_IDB_PREFIX,
            MOCK_QUESTION_STATS_IDB_PREFIX,
            `${MOCK_ATTEMPTS_IDB_PREFIX}${trimmedUserId}`,
            `${MOCK_SAVED_TESTS_IDB_PREFIX}${trimmedUserId}`,
            `${MOCK_CONTINUE_LEARNING_IDB_PREFIX}${trimmedUserId}`,
            `${MOCK_ENTITLEMENTS_IDB_PREFIX}${trimmedUserId}`,
            `${MOCK_RECEIPTS_IDB_PREFIX}${trimmedUserId}`,
            `${MOCK_SOLUTION_FEEDBACK_IDB_PREFIX}${trimmedUserId}`,
            `${MOCK_TEST_ATTEMPTS_IDB_PREFIX}${userPrefix}`,
            `${MOCK_ACTIVE_ATTEMPT_IDB_PREFIX}${userPrefix}`,
            `${MOCK_SERIES_ATTEMPTS_IDB_PREFIX}${userPrefix}`,
            MOCK_LEADERBOARD_IDB_PREFIX,
        ])?.catch(() => {});
    } else {
        memoryAttemptsCache.clear();
        memoryTestAttemptsCache.clear();
        memorySavedTestsCache.clear();
        memoryActiveAttemptCache.clear();
        memoryContinueLearningCache.clear();
        memorySeriesAttemptsCache.clear();
        memoryAttemptDetailCache.clear();
        memoryAttemptTimingCache.clear();
        memoryEntitlementsCache.clear();
        memoryReceiptsCache.clear();
        lastEntitlementReconcileAt.clear();
        memorySolutionFeedbackCache.clear();

        removeLocalStorageKeysByPrefixes([
            MOCK_TEST_DETAIL_STORAGE_PREFIX,
            MOCK_TEST_ATTEMPTS_STORAGE_PREFIX,
            MOCK_SAVED_TESTS_STORAGE_PREFIX,
            MOCK_ATTEMPTS_STORAGE_PREFIX,
            MOCK_TEST_QUESTIONS_STORAGE_PREFIX,
            MOCK_ACTIVE_ATTEMPT_STORAGE_PREFIX,
            MOCK_CONTINUE_LEARNING_STORAGE_PREFIX,
            MOCK_ENTITLEMENTS_STORAGE_PREFIX,
            MOCK_RECEIPTS_STORAGE_PREFIX,
            MOCK_SERIES_BUNDLE_STORAGE_PREFIX,
            MOCK_SERIES_ATTEMPTS_STORAGE_PREFIX,
            MOCK_LEADERBOARD_STORAGE_PREFIX,
            MOCK_ATTEMPT_DETAIL_STORAGE_PREFIX,
            MOCK_ATTEMPT_TIMING_STORAGE_PREFIX,
            MOCK_QUESTION_STATS_STORAGE_PREFIX,
            MOCK_SOLUTION_FEEDBACK_STORAGE_PREFIX,
        ]);

        db.deleteCacheEntriesByPrefix?.([
            MOCK_CATALOG_IDB_KEY,
            MOCK_SERIES_CATALOG_IDB_KEY,
            MOCK_HOME_IDB_KEY,
            MOCK_LIVE_TESTS_IDB_KEY,
            MOCK_TEST_DETAIL_IDB_PREFIX,
            MOCK_TEST_ATTEMPTS_IDB_PREFIX,
            MOCK_SAVED_TESTS_IDB_PREFIX,
            MOCK_ATTEMPTS_IDB_PREFIX,
            MOCK_TEST_QUESTIONS_IDB_PREFIX,
            MOCK_ACTIVE_ATTEMPT_IDB_PREFIX,
            MOCK_CONTINUE_LEARNING_IDB_PREFIX,
            MOCK_ENTITLEMENTS_IDB_PREFIX,
            MOCK_RECEIPTS_IDB_PREFIX,
            MOCK_SERIES_BUNDLE_IDB_PREFIX,
            MOCK_SERIES_ATTEMPTS_IDB_PREFIX,
            MOCK_LEADERBOARD_IDB_PREFIX,
            MOCK_ATTEMPT_DETAIL_IDB_PREFIX,
            MOCK_ATTEMPT_TIMING_IDB_PREFIX,
            MOCK_QUESTION_STATS_IDB_PREFIX,
            MOCK_SOLUTION_FEEDBACK_IDB_PREFIX,
        ])?.catch(() => {});
    }
    safeRemoveLocalStorage(MOCK_CATALOG_STORAGE_KEY);
    safeRemoveLocalStorage(MOCK_SERIES_CATALOG_STORAGE_KEY);
    safeRemoveLocalStorage(MOCK_HOME_STORAGE_KEY);
    safeRemoveLocalStorage(MOCK_LIVE_TESTS_STORAGE_KEY);
};
