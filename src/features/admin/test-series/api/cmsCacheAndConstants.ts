import { DB_TABLES } from '@/config/dbTables';
import { db } from '@/lib/db';
import {
    MOCK_SWR_STALE_TIMES_MS,
    invalidateMockTestsCatalogCaches,
    type MockTestAttemptMode,
} from '@/features/mock-tests/api/mockTestsApi';
import type { ShiftSlot } from '@/features/mock-tests/utils/shiftMetadata';
import type { LearningTimerMode } from '@/features/mock-tests/utils/learningTimerPolicy';
import type {
    MockTestSectionConfig,
    TestScoringMode,
} from '@/features/mock-tests/utils/testBlueprint';

export const SERIES_SELECT_QUERY = `*, ${DB_TABLES.MOCK.CATEGORIES}(id, name)` as const;
export const TEST_SELECT_QUERY = `*, ${DB_TABLES.MOCK.SERIES}(id, name, category_id, is_published, ${DB_TABLES.MOCK.CATEGORIES}(id, name))` as const;

export const ADMIN_CMS_STALE_TIME_MS = MOCK_SWR_STALE_TIMES_MS.ATTEMPTS; // 2 * 60 * 1000 (non-PII CMS catalog metadata only, DEC-0024)
export const ADMIN_CMS_CATEGORIES_STORAGE_PREFIX = 'ADMIN_CMS_CATEGORIES_';
export const ADMIN_CMS_SERIES_STORAGE_PREFIX = 'ADMIN_CMS_SERIES_';
export const ADMIN_CMS_TESTS_STORAGE_PREFIX = 'ADMIN_CMS_TESTS_';
export const ADMIN_CMS_CATEGORIES_IDB_PREFIX = 'ADMIN_CMS_CATEGORIES_';
export const ADMIN_CMS_SERIES_IDB_PREFIX = 'ADMIN_CMS_SERIES_';
export const ADMIN_CMS_TESTS_IDB_PREFIX = 'ADMIN_CMS_TESTS_';

export const ADMIN_CMS_ALL_SCOPE_KEY = 'all';
export const QUESTION_ID_CHUNK_SIZE = 100;

export const ADMIN_TEST_ANALYTICS_STORAGE_PREFIX = 'mindflow_admin_test_analytics_v1_';
export const ADMIN_TEST_ANALYTICS_IDB_PREFIX = 'admin_mock_test_analytics_v1:';
export const ATTEMPTS_PAGE_SIZE = 500;
export const MAX_ANALYTICS_ATTEMPTS = 5000;

export interface TestMutationPayload {
    series_id: string;
    name: string;
    description?: string;
    test_type?: 'MOCK' | 'PYQ';
    attempt_mode?: MockTestAttemptMode;
    learning_timer_mode?: LearningTimerMode;
    learning_question_time_seconds?: number | null;
    shift_slot?: ShiftSlot | null;
    shift_timing?: string | null;
    duration_minutes: number;
    total_marks: number;
    passing_marks: number;
    negative_marks: number;
    sections?: MockTestSectionConfig[];
    scoring_mode?: TestScoringMode;
    merit_total_marks?: number | null;
    question_ids: string[];
    is_published?: boolean;
    is_free_demo?: boolean;
    is_live?: boolean;
    live_start_at?: string | null;
    live_end_at?: string | null;
    display_order?: number;
    release_date?: string | null;
    expiry_date?: string | null;
}

export interface ScoreDistributionBucket {
    key: 'under_40' | '40_to_59' | '60_to_79' | '80_plus';
    label: string;
    count: number;
    percentage: number;
    tone: 'rose' | 'amber' | 'indigo' | 'emerald';
}

export interface MockTestQuestionDiagnostic {
    questionId: string;
    orderIndex: number;
    v1Id: string | null;
    questionText: string;
    subject: string | null;
    difficulty: string | null;
    correctOption: string | null;
    correctCount: number;
    incorrectCount: number;
    skippedCount: number;
    attemptedCount: number;
    totalEvaluated: number;
    accuracyPct: number;
    incorrectRatePct: number;
    skipRatePct: number;
    isMissingFromBank: boolean;
}

export interface MockTestModeBreakdownSlice {
    totalAttempts: number;
    completedAttempts: number;
    inProgressAttempts: number;
    abandonedAttempts: number;
    uniqueStudents: number;
    completionRatePct: number;
    averageScore: number | null;
    medianScore: number | null;
    highestScore: number | null;
    lowestScore: number | null;
    averageAccuracyPct: number | null;
    averageTimeSeconds: number | null;
    hasPassCutoff: boolean;
    passedCount: number;
    failedCount: number;
    passRatePct: number | null;
    scoreDistribution: ScoreDistributionBucket[];
    hardestQuestions: MockTestQuestionDiagnostic[];
    mostSkippedQuestions: MockTestQuestionDiagnostic[];
    allQuestionDiagnostics: MockTestQuestionDiagnostic[];
}

export interface MockTestAnalytics extends MockTestModeBreakdownSlice {
    testId: string;
    testName: string;
    seriesName: string;
    categoryName: string | null;
    isPublished: boolean;
    totalQuestions: number;
    totalMarks: number;
    passingMarks: number;
    negativeMarks: number;
    durationMinutes: number;
    computedAt: number;
    isSampled: boolean;
    sampledLimit: number;
    modeBreakdown?: {
        mock: MockTestModeBreakdownSlice;
        instant: MockTestModeBreakdownSlice;
    };
}

export interface AdminCmsListCachePayload {
    items: any[];
    fetchedAt: number;
}

export const memoryAdminCategoriesCache = new Map<string, AdminCmsListCachePayload>();
export const memoryAdminSeriesCache = new Map<string, AdminCmsListCachePayload>();
export const memoryAdminTestsCache = new Map<string, AdminCmsListCachePayload>();
export const memoryTestAnalyticsCache = new Map<string, MockTestAnalytics>();

const FORBIDDEN_ANALYTICS_PII_KEYS = new Set([
    'user_id',
    'userid',
    'email',
    'display_name',
    'displayname',
    'full_name',
    'fullname',
    'avatar_url',
    'answers',
    'attempts',
    'students',
    'profiles',
]);

export const hasForbiddenPiiKeys = (record: Record<string, unknown>): boolean =>
    Object.keys(record).some((key) => FORBIDDEN_ANALYTICS_PII_KEYS.has(key.toLowerCase()));

/**
 * Strips HTML tags, decodes common HTML entities, and collapses whitespace into a plain-text snippet.
 */
export const stripHtmlToSnippet = (raw: unknown, maxLen = 180): string => {
    if (raw === null || raw === undefined) return '';
    const stripped = String(raw).replace(/<[^>]*>/g, ' ');
    const decoded = stripped
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'");
    const collapsed = decoded.replace(/\s+/g, ' ').trim();
    if (!collapsed || maxLen <= 0 || collapsed.length <= maxLen) {
        return collapsed;
    }
    return `${collapsed.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
};

export const normalizeCmsScopeKey = (scopeId?: string): string => {
    const trimmed = typeof scopeId === 'string' ? scopeId.trim() : '';
    return trimmed || ADMIN_CMS_ALL_SCOPE_KEY;
};

const safeReadCmsStorage = (key: string): unknown => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return null;
        const raw = window.localStorage.getItem(key);
        if (!raw) return null;
        return JSON.parse(raw);
    } catch {
        return null;
    }
};

const safeWriteCmsStorage = (key: string, value: AdminCmsListCachePayload): void => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Ignore storage quota or private-browsing errors
    }
};

const safeRemoveCmsStorage = (key: string): void => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.removeItem(key);
    } catch {
        // Ignore storage removal errors
    }
};

export const safeReadAnalyticsStorage = (key: string): unknown => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return null;
        const raw = window.localStorage.getItem(key);
        if (!raw) return null;
        return JSON.parse(raw);
    } catch {
        return null;
    }
};

export const safeWriteAnalyticsStorage = (key: string, value: MockTestAnalytics): void => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Ignore storage quota or private browsing errors
    }
};

export const safeRemoveAnalyticsStorage = (key: string): void => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.removeItem(key);
    } catch {
        // Ignore storage removal errors
    }
};

const sanitizeAdminCmsListPayload = (raw: unknown): AdminCmsListCachePayload | null => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    if (hasForbiddenPiiKeys(obj)) return null;
    if (!Array.isArray(obj.items)) return null;
    if (typeof obj.fetchedAt !== 'number' || !Number.isFinite(obj.fetchedAt) || obj.fetchedAt <= 0) {
        return null;
    }
    for (const item of obj.items) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
        if (hasForbiddenPiiKeys(item as Record<string, unknown>)) return null;
    }
    return {
        items: obj.items,
        fetchedAt: obj.fetchedAt,
    };
};

export const readAdminCmsListSync = (
    memoryCache: Map<string, AdminCmsListCachePayload>,
    scopeKey: string,
    storagePrefix: string
): AdminCmsListCachePayload | null => {
    const mem = memoryCache.get(scopeKey);
    if (mem) {
        const sanitized = sanitizeAdminCmsListPayload(mem);
        if (sanitized) return sanitized;
        memoryCache.delete(scopeKey);
    }

    const storageKey = `${storagePrefix}${scopeKey}`;
    const stored = safeReadCmsStorage(storageKey);
    if (stored !== null) {
        const sanitized = sanitizeAdminCmsListPayload(stored);
        if (sanitized) {
            memoryCache.set(scopeKey, sanitized);
            return sanitized;
        }
        safeRemoveCmsStorage(storageKey);
    }

    return null;
};

export const readAdminCmsListIdb = async (
    memoryCache: Map<string, AdminCmsListCachePayload>,
    scopeKey: string,
    storagePrefix: string,
    idbPrefix: string
): Promise<AdminCmsListCachePayload | null> => {
    const syncEntry = readAdminCmsListSync(memoryCache, scopeKey, storagePrefix);
    if (syncEntry) return syncEntry;

    try {
        if (typeof db?.getCacheEntry !== 'function') return null;
        const entry = await db.getCacheEntry<unknown>(`${idbPrefix}${scopeKey}`);
        const sanitized = sanitizeAdminCmsListPayload(entry?.data);
        if (sanitized) {
            memoryCache.set(scopeKey, sanitized);
            safeWriteCmsStorage(`${storagePrefix}${scopeKey}`, sanitized);
            return sanitized;
        }
    } catch {
        // Ignore IndexedDB unavailability
    }

    return null;
};

export const writeAdminCmsListCache = (
    memoryCache: Map<string, AdminCmsListCachePayload>,
    scopeKey: string,
    storagePrefix: string,
    idbPrefix: string,
    items: any[]
): void => {
    const payload: AdminCmsListCachePayload = {
        items: Array.isArray(items) ? items : [],
        fetchedAt: Date.now(),
    };
    const sanitized = sanitizeAdminCmsListPayload(payload);
    if (!sanitized) return;
    memoryCache.set(scopeKey, sanitized);
    safeWriteCmsStorage(`${storagePrefix}${scopeKey}`, sanitized);
    if (typeof db?.setCacheEntry === 'function') {
        db.setCacheEntry(`${idbPrefix}${scopeKey}`, sanitized).catch(() => {});
    }
};

/**
 * Synchronous 0ms cache lookup for Admin exam categories (`DEC-0004`, `DEC-0024`).
 */
export const getCachedAdminCategoriesSnapshot = (): any[] | null => {
    const entry = readAdminCmsListSync(
        memoryAdminCategoriesCache,
        ADMIN_CMS_ALL_SCOPE_KEY,
        ADMIN_CMS_CATEGORIES_STORAGE_PREFIX
    );
    return entry ? [...entry.items] : null;
};

/**
 * Synchronous 0ms cache lookup for Admin test series (`DEC-0004`, `DEC-0024`).
 */
export const getCachedAdminSeriesSnapshot = (categoryId?: string): any[] | null => {
    const scopeKey = normalizeCmsScopeKey(categoryId);
    const exact = readAdminCmsListSync(
        memoryAdminSeriesCache,
        scopeKey,
        ADMIN_CMS_SERIES_STORAGE_PREFIX
    );
    if (exact) return [...exact.items];

    if (scopeKey !== ADMIN_CMS_ALL_SCOPE_KEY) {
        const allSeries = readAdminCmsListSync(
            memoryAdminSeriesCache,
            ADMIN_CMS_ALL_SCOPE_KEY,
            ADMIN_CMS_SERIES_STORAGE_PREFIX
        );
        if (allSeries) {
            return allSeries.items.filter(
                (item) => String(item?.category_id ?? '').trim() === scopeKey
            );
        }
    }

    return null;
};

/**
 * Synchronous 0ms cache lookup for Admin mock tests (`DEC-0004`, `DEC-0024`).
 */
export const getCachedAdminTestsSnapshot = (seriesId?: string): any[] | null => {
    const scopeKey = normalizeCmsScopeKey(seriesId);
    const exact = readAdminCmsListSync(
        memoryAdminTestsCache,
        scopeKey,
        ADMIN_CMS_TESTS_STORAGE_PREFIX
    );
    if (exact) return [...exact.items];

    if (scopeKey !== ADMIN_CMS_ALL_SCOPE_KEY) {
        const allTests = readAdminCmsListSync(
            memoryAdminTestsCache,
            ADMIN_CMS_ALL_SCOPE_KEY,
            ADMIN_CMS_TESTS_STORAGE_PREFIX
        );
        if (allTests) {
            return allTests.items.filter(
                (item) => String(item?.series_id ?? '').trim() === scopeKey
            );
        }
    }

    return null;
};

/**
 * Invalidates cached mock test analytics across memory, localStorage, and IndexedDB.
 */
export const invalidateMockTestAnalyticsCache = (testId?: string): void => {
    const trimmedTestId = typeof testId === 'string' ? testId.trim() : '';
    if (trimmedTestId) {
        memoryTestAnalyticsCache.delete(trimmedTestId);
        safeRemoveAnalyticsStorage(`${ADMIN_TEST_ANALYTICS_STORAGE_PREFIX}${trimmedTestId}`);
        if (typeof db?.setCacheEntry === 'function') {
            db.setCacheEntry(`${ADMIN_TEST_ANALYTICS_IDB_PREFIX}${trimmedTestId}`, null).catch(() => {});
        }
        return;
    }

    const knownIds = new Set<string>(memoryTestAnalyticsCache.keys());
    memoryTestAnalyticsCache.clear();

    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            const keysToRemove: string[] = [];
            for (let i = 0; i < window.localStorage.length; i++) {
                const key = window.localStorage.key(i);
                if (key && key.startsWith(ADMIN_TEST_ANALYTICS_STORAGE_PREFIX)) {
                    keysToRemove.push(key);
                    const idPart = key.slice(ADMIN_TEST_ANALYTICS_STORAGE_PREFIX.length);
                    if (idPart) knownIds.add(idPart);
                }
            }
            for (const key of keysToRemove) {
                window.localStorage.removeItem(key);
            }
        }
    } catch {
        // Ignore storage errors
    }

    if (typeof db?.setCacheEntry === 'function') {
        for (const id of knownIds) {
            db.setCacheEntry(`${ADMIN_TEST_ANALYTICS_IDB_PREFIX}${id}`, null).catch(() => {});
        }
    }
};

/**
 * Invalidates Admin CMS Memory, `localStorage`, and `MindFlowDB.sync_metadata` caches,
 * and propagates cross-feature invalidation to test analytics and student mock test catalog caches.
 */
export const invalidateAdminCmsCatalogCaches = (options?: {
    testId?: string;
    seriesId?: string;
    includeAnalytics?: boolean;
}): void => {
    const knownIdbKeys = new Set<string>([
        `${ADMIN_CMS_CATEGORIES_IDB_PREFIX}${ADMIN_CMS_ALL_SCOPE_KEY}`,
        `${ADMIN_CMS_SERIES_IDB_PREFIX}${ADMIN_CMS_ALL_SCOPE_KEY}`,
        `${ADMIN_CMS_TESTS_IDB_PREFIX}${ADMIN_CMS_ALL_SCOPE_KEY}`,
    ]);

    for (const key of memoryAdminCategoriesCache.keys()) {
        knownIdbKeys.add(`${ADMIN_CMS_CATEGORIES_IDB_PREFIX}${key}`);
    }
    for (const key of memoryAdminSeriesCache.keys()) {
        knownIdbKeys.add(`${ADMIN_CMS_SERIES_IDB_PREFIX}${key}`);
    }
    for (const key of memoryAdminTestsCache.keys()) {
        knownIdbKeys.add(`${ADMIN_CMS_TESTS_IDB_PREFIX}${key}`);
    }

    memoryAdminCategoriesCache.clear();
    memoryAdminSeriesCache.clear();
    memoryAdminTestsCache.clear();

    const adminStoragePrefixes = [
        ADMIN_CMS_CATEGORIES_STORAGE_PREFIX,
        ADMIN_CMS_SERIES_STORAGE_PREFIX,
        ADMIN_CMS_TESTS_STORAGE_PREFIX,
    ];

    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
                const storageKey = window.localStorage.key(i);
                if (
                    storageKey &&
                    adminStoragePrefixes.some((prefix) => storageKey.startsWith(prefix))
                ) {
                    knownIdbKeys.add(storageKey);
                    window.localStorage.removeItem(storageKey);
                }
            }
        }
    } catch {
        // Ignore storage enumeration errors
    }

    const adminIdbPrefixes = [
        ADMIN_CMS_CATEGORIES_IDB_PREFIX,
        ADMIN_CMS_SERIES_IDB_PREFIX,
        ADMIN_CMS_TESTS_IDB_PREFIX,
    ];

    if (typeof db?.deleteCacheEntriesByPrefix === 'function') {
        db.deleteCacheEntriesByPrefix(adminIdbPrefixes).catch(() => {});
    } else if (typeof db?.setCacheEntry === 'function') {
        for (const idbKey of knownIdbKeys) {
            db.setCacheEntry(idbKey, null).catch(() => {});
        }
    }

    if (options?.includeAnalytics !== false) {
        invalidateMockTestAnalyticsCache(options?.testId);
    }

    invalidateMockTestsCatalogCaches({
        testId: options?.testId,
        seriesId: options?.seriesId,
        includeLeaderboards: true,
    });
};
