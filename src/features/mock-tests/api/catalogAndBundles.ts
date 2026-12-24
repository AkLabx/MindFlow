import { supabase } from '@/lib/supabase';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import { db } from '@/lib/db';
import {
    CANONICAL_EXAMS,
    CanonicalExam,
    getCanonicalExamById,
    matchesCanonicalExam,
    resolveCanonicalExamNames,
} from '@/features/dashboard/constants/examRegistry';
import { extractShiftBadgeInfo, normalizeShiftSlot } from '../utils/shiftMetadata';
import { normalizeMockTestSections } from '../utils/testBlueprint';
import { normalizeLearningTimerPolicy } from '../utils/learningTimerPolicy';
import {
    AttemptStatusLookupEntry,
    MOCK_ATTEMPTS_STORAGE_PREFIX,
    MOCK_CATALOG_IDB_KEY,
    MOCK_CATALOG_STORAGE_KEY,
    MOCK_LIVE_TESTS_IDB_KEY,
    MOCK_LIVE_TESTS_STORAGE_KEY,
    MOCK_SAVED_TESTS_IDB_PREFIX,
    MOCK_SAVED_TESTS_STORAGE_PREFIX,
    MOCK_SERIES_BUNDLE_IDB_PREFIX,
    MOCK_SERIES_BUNDLE_STORAGE_PREFIX,
    MOCK_SERIES_CATALOG_IDB_KEY,
    MOCK_SERIES_CATALOG_STORAGE_KEY,
    MOCK_SWR_STALE_TIMES_MS,
    MOCK_TEST_DETAIL_IDB_PREFIX,
    MOCK_TEST_DETAIL_STORAGE_PREFIX,
    MockCatalogCachePayload,
    PreparedMockSeriesItem,
    PreparedMockTestItem,
    PreparedMockTestsResult,
    PublishedMockSeriesCatalogItem,
    PublishedMockSeriesCatalogResult,
    buildAttemptLookupFromRows,
    cacheActiveExamCategoriesSnapshot,
    escapeRegex,
    isCachedTestDetailVisible,
    isMockCacheFresh,
    isTestWithinScheduleWindow,
    memoryAttemptsCache,
    memorySavedTestsCache,
    memorySeriesBundleCache,
    memoryTestDetailCache,
    mockMemoryCacheState,
    normalizeCourseType,
    normalizeIncludedSeriesIds,
    normalizeMockSeriesType,
    normalizeMockTestAttemptMode,
    normalizeSeriesDefaultAttemptMode,
    normalizeMockTestType,
    normalizeSeriesRecord,
    normalizeTestRecord,
    readAttemptsPayloadFromIndexedDB,
    readAttemptsPayloadFromSyncCache,
    readCatalogFromSyncCache,
    safeReadLocalStorage,
    safeRemoveLocalStorage,
    safeWriteLocalStorage,
    sanitizeTargetRoute,
    writeAttemptsToCache,
    writeCatalogToCache,
    writeHomeCacheSnapshot,
} from './mockCacheAndSync';

const isCachedSeriesBundleVisible = (series: any): boolean => {
    if (!series || series.is_published === false) {
        return false;
    }
    const category =
        series[DB_TABLES.MOCK.CATEGORIES] ??
        series.mock_categories ??
        series.exam_categories;
    if (category && category.is_active === false) {
        return false;
    }
    return true;
};

const readSeriesBundleSyncRaw = (
    seriesId: string
): { series: any; tests: any[]; fetchedAt: number; testsLoaded?: boolean } | null => {
    const trimmedSeriesId = String(seriesId ?? '').trim();
    if (!trimmedSeriesId) return null;

    const mem = memorySeriesBundleCache.get(trimmedSeriesId);
    if (mem) return mem;

    const stored = safeReadLocalStorage<{
        series: any;
        tests: any[];
        fetchedAt: number;
        testsLoaded?: boolean;
    }>(`${MOCK_SERIES_BUNDLE_STORAGE_PREFIX}${trimmedSeriesId}`);
    if (stored && typeof stored === 'object') {
        memorySeriesBundleCache.set(trimmedSeriesId, stored);
        return stored;
    }

    return null;
};

const writeSeriesBundleCache = (
    seriesId: string,
    payload: { series: any; tests: any[]; fetchedAt: number; testsLoaded?: boolean }
): void => {
    const trimmedSeriesId = String(seriesId ?? '').trim();
    if (!trimmedSeriesId) return;
    memorySeriesBundleCache.set(trimmedSeriesId, payload);
    safeWriteLocalStorage(`${MOCK_SERIES_BUNDLE_STORAGE_PREFIX}${trimmedSeriesId}`, payload);
    db.setCacheEntry?.(`${MOCK_SERIES_BUNDLE_IDB_PREFIX}${trimmedSeriesId}`, payload)?.catch(() => {});
};

export const fetchBundleItemsBySeriesMapSafe = async (
    bundleSeriesIds?: string[]
): Promise<Record<string, string[]>> => {
    try {
        if (typeof (supabase as any)?.from !== 'function') {
            return {};
        }
        let query = supabase
            .from(DB_TABLES.MOCK.BUNDLE_ITEMS)
            .select('bundle_series_id, child_series_id, display_order');
        if (Array.isArray(bundleSeriesIds) && bundleSeriesIds.length > 0) {
            query = query.in('bundle_series_id', bundleSeriesIds);
        }
        const { data, error } = await query.order('display_order', { ascending: true });
        if (error || !Array.isArray(data)) {
            return {};
        }
        const grouped: Record<string, string[]> = {};
        for (const row of data) {
            const parentId = String((row as any)?.bundle_series_id ?? '').trim();
            const childId = String((row as any)?.child_series_id ?? '').trim();
            if (!parentId || !childId || parentId === childId) continue;
            if (!grouped[parentId]) grouped[parentId] = [];
            if (!grouped[parentId].includes(childId)) {
                grouped[parentId].push(childId);
            }
        }
        return grouped;
    } catch {
        return {};
    }
};

export const fetchActiveExamCategories = async () => {
    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.CATEGORIES)
        .select('*')
        .eq('is_active', true)
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: false });

    if (error) throw error;
    cacheActiveExamCategoriesSnapshot(data || []);
    return data;
};

export const fetchPublishedTestSeries = async (categoryId: string) => {
    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.SERIES)
        .select(`*, ${DB_TABLES.MOCK.CATEGORIES}!inner(is_active)`)
        .eq('category_id', categoryId)
        .eq('is_published', true)
        .eq(`${DB_TABLES.MOCK.CATEGORIES}.is_active`, true)
        .order('created_at', { ascending: false });

    if (error) throw error;
    return (data || []).map((row) => normalizeSeriesRecord(row));
};

/**
 * Synchronous 0ms cache lookup for a mock test series bundle (`series` + `tests`),
 * always validating `is_published`, parent category `is_active`, and `DEC-0017` schedule window.
 */
export const getCachedSeriesBundleSnapshot = (
    seriesId: string,
    nowMs: number = Date.now(),
    options?: { includeScheduled?: boolean }
): { series: any; tests: any[] } | null => {
    const raw = readSeriesBundleSyncRaw(seriesId);
    if (
        !raw ||
        !raw.series ||
        !isCachedSeriesBundleVisible(raw.series) ||
        raw.testsLoaded === false ||
        !Array.isArray(raw.tests)
    ) {
        return null;
    }

    const validTests = raw.tests
        .filter((test) => isCachedTestDetailVisible(test, nowMs, options))
        .map((test) => normalizeTestRecord(test));
    return {
        series: normalizeSeriesRecord(raw.series),
        tests: validTests,
    };
};

/**
 * Async IndexedDB fallback hydration for a mock test series bundle (`MindFlowDB.sync_metadata`).
 */
export const readSeriesBundleIndexedDBCache = async (
    seriesId: string,
    nowMs: number = Date.now(),
    options?: { includeScheduled?: boolean }
): Promise<{ series: any; tests: any[] } | null> => {
    const syncSnapshot = getCachedSeriesBundleSnapshot(seriesId, nowMs, options);
    if (syncSnapshot) return syncSnapshot;

    const trimmedSeriesId = String(seriesId ?? '').trim();
    if (!trimmedSeriesId) return null;

    try {
        const entry = await db.getCacheEntry<{
            series: any;
            tests: any[];
            fetchedAt: number;
            testsLoaded?: boolean;
        }>(`${MOCK_SERIES_BUNDLE_IDB_PREFIX}${trimmedSeriesId}`);
        const data = entry?.data;
        if (
            data &&
            data.series &&
            isCachedSeriesBundleVisible(data.series) &&
            data.testsLoaded !== false &&
            Array.isArray(data.tests)
        ) {
            const normalizedData = {
                ...data,
                series: normalizeSeriesRecord(data.series),
                tests: data.tests.map((test) => normalizeTestRecord(test)),
            };
            memorySeriesBundleCache.set(trimmedSeriesId, normalizedData);
            safeWriteLocalStorage(`${MOCK_SERIES_BUNDLE_STORAGE_PREFIX}${trimmedSeriesId}`, normalizedData);
            return {
                series: normalizedData.series,
                tests: normalizedData.tests.filter((test) =>
                    isCachedTestDetailVisible(test, nowMs, options)
                ),
            };
        }
    } catch {
        // Ignore IndexedDB unavailability
    }

    return null;
};

/**
 * Light-payload series listing query via `SECURITY INVOKER` RPC
 * `get_series_published_tests_summary` (omits `question_ids` & `sections` UUID arrays).
 * Falls back cleanly to `fetchPublishedTests()` if the RPC is unavailable.
 */
export const fetchSeriesPublishedTestsSummary = async (
    seriesId: string,
    nowMs: number = Date.now(),
    options?: { includeScheduled?: boolean }
) => {
    const trimmedSeriesId = String(seriesId ?? '').trim();
    if (!trimmedSeriesId) return [];

    if (typeof (supabase as any)?.rpc === 'function') {
        try {
            const { data, error } = await supabase.rpc(DB_RPCS.GET_SERIES_PUBLISHED_TESTS_SUMMARY, {
                p_series_id: trimmedSeriesId,
            });
            if (!error && Array.isArray(data) && data.length > 0) {
                const filtered = data
                    .filter((row: any) => row && row.id)
                    .filter((test: any) => options?.includeScheduled || isTestWithinScheduleWindow(test, nowMs))
                    .map((row: any) =>
                        normalizeTestRecord({
                            ...row,
                            question_ids: [],
                            question_count: Math.max(0, Number(row.question_count ?? 0)),
                            sections: [],
                        })
                    );
                const existing = readSeriesBundleSyncRaw(trimmedSeriesId);
                writeSeriesBundleCache(trimmedSeriesId, {
                    series: existing?.series ? normalizeSeriesRecord(existing.series) : null,
                    tests: filtered,
                    fetchedAt: Date.now(),
                    testsLoaded: true,
                });
                return filtered;
            }
        } catch {
            // Fall through to table query fallback
        }
    }

    return fetchPublishedTests(trimmedSeriesId, nowMs, options);
};

export const fetchPublishedTests = async (
    seriesId: string,
    nowMs: number = Date.now(),
    options?: { includeScheduled?: boolean }
) => {
    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.TESTS)
        .select(`*, ${DB_TABLES.MOCK.SERIES}!inner(id, name, is_premium, is_published, series_type, default_attempt_mode, default_learning_timer_mode, default_learning_question_time_seconds, price_inr, mrp_inr, validity_days, free_demo_count, course_type, ${DB_TABLES.MOCK.CATEGORIES}!inner(is_active))`)
        .eq('series_id', seriesId)
        .eq('is_published', true)
        .eq(`${DB_TABLES.MOCK.SERIES}.is_published`, true)
        .eq(`${DB_TABLES.MOCK.SERIES}.${DB_TABLES.MOCK.CATEGORIES}.is_active`, true)
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: false });

    if (error) throw error;
    const filtered = (data || [])
        .filter((test) => options?.includeScheduled || isTestWithinScheduleWindow(test, nowMs))
        .map((test) => normalizeTestRecord(test));
    const trimmedSeriesId = String(seriesId ?? '').trim();
    if (trimmedSeriesId) {
        const existing = readSeriesBundleSyncRaw(trimmedSeriesId);
        writeSeriesBundleCache(trimmedSeriesId, {
            series: existing?.series ? normalizeSeriesRecord(existing.series) : null,
            tests: filtered,
            fetchedAt: Date.now(),
            testsLoaded: true,
        });
    }
    return filtered;
};

export const fetchCategoryDetails = async (categoryId: string) => {
    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.CATEGORIES)
        .select('*')
        .eq('id', categoryId)
        .eq('is_active', true)
        .single();
    if (error) throw error;
    return data;
};

export const fetchSeriesDetails = async (seriesId: string) => {
    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.SERIES)
        .select(`*, ${DB_TABLES.MOCK.CATEGORIES}!inner(id, name, is_active)`)
        .eq('id', seriesId)
        .eq('is_published', true)
        .eq(`${DB_TABLES.MOCK.CATEGORIES}.is_active`, true)
        .single();
    if (error) throw error;
    let normalized = data ? normalizeSeriesRecord(data) : data;
    const trimmedSeriesId = String(seriesId ?? '').trim();
    if (normalized && normalized.course_type === 'bundle' && trimmedSeriesId) {
        const bundleMap = await fetchBundleItemsBySeriesMapSafe([trimmedSeriesId]);
        if (bundleMap[trimmedSeriesId]?.length) {
            normalized = {
                ...normalized,
                included_series_ids: bundleMap[trimmedSeriesId],
            };
        }
    }
    if (trimmedSeriesId && normalized && isCachedSeriesBundleVisible(normalized)) {
        const existing = readSeriesBundleSyncRaw(trimmedSeriesId);
        writeSeriesBundleCache(trimmedSeriesId, {
            series: normalized,
            tests: Array.isArray(existing?.tests) ? existing.tests.map((t) => normalizeTestRecord(t)) : [],
            fetchedAt: Date.now(),
            testsLoaded: existing?.testsLoaded ?? false,
        });
    }
    return normalized;
};

export const fetchTestDetails = async (
    testId: string,
    nowMs: number = Date.now(),
    options?: { forceRefresh?: boolean; includeScheduled?: boolean }
) => {
    const trimmedId = String(testId ?? '').trim();
    if (!trimmedId) {
        throw new Error('This mock test is not currently available outside its scheduled window.');
    }

    if (!options?.forceRefresh) {
        const mem = memoryTestDetailCache.get(trimmedId);
        const stored = !mem
            ? safeReadLocalStorage<{ test: any; fetchedAt: number }>(
                  `${MOCK_TEST_DETAIL_STORAGE_PREFIX}${trimmedId}`
              )
            : null;
        const candidate = mem ?? stored;
        if (
            candidate?.test &&
            isMockCacheFresh(candidate.fetchedAt, MOCK_SWR_STALE_TIMES_MS.TEST_DETAILS) &&
            isCachedTestDetailVisible(candidate.test, nowMs, options)
        ) {
            const normalizedTest = normalizeTestRecord(candidate.test);
            if (!mem) {
                memoryTestDetailCache.set(trimmedId, { test: normalizedTest, fetchedAt: candidate.fetchedAt });
            }
            return normalizedTest;
        }
    }

    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.TESTS)
        .select(`*, ${DB_TABLES.MOCK.SERIES}!inner(id, name, is_premium, is_published, series_type, default_attempt_mode, default_learning_timer_mode, default_learning_question_time_seconds, price_inr, mrp_inr, validity_days, free_demo_count, course_type, ${DB_TABLES.MOCK.CATEGORIES}!inner(id, name, is_active))`)
        .eq('id', trimmedId)
        .eq('is_published', true)
        .eq(`${DB_TABLES.MOCK.SERIES}.is_published`, true)
        .eq(`${DB_TABLES.MOCK.SERIES}.${DB_TABLES.MOCK.CATEGORIES}.is_active`, true)
        .maybeSingle();
    if (error) throw error;
    if (!data) {
        // SEC-03: Locked paid mock_tests rows are filtered out by RLS for unentitled students.
        // Return summary metadata from cached series bundle (no question_ids/sections) so the Unlock UI renders cleanly.
        if (!options?.includeScheduled) {
            for (const bundle of Array.from(memorySeriesBundleCache.values())) {
                const matched = Array.isArray(bundle?.tests)
                    ? bundle.tests.find((t: any) => String(t?.id ?? '') === trimmedId)
                    : null;
                if (matched && isTestWithinScheduleWindow(matched, nowMs)) {
                    return normalizeTestRecord({
                        ...matched,
                        ...(bundle?.series
                            ? {
                                  [DB_TABLES.MOCK.SERIES]: bundle.series,
                                  series_is_premium: bundle.series.is_premium,
                                  series_price_inr: bundle.series.price_inr,
                              }
                            : {}),
                        question_ids: [],
                        sections: [],
                    });
                }
            }
        }
        memoryTestDetailCache.delete(trimmedId);
        safeRemoveLocalStorage(`${MOCK_TEST_DETAIL_STORAGE_PREFIX}${trimmedId}`);
        db.deleteCacheEntriesByPrefix?.([`${MOCK_TEST_DETAIL_IDB_PREFIX}${trimmedId}`])?.catch(() => {});
        throw new Error('This mock test is not currently available outside its scheduled window.');
    }
    if (
        (!options?.includeScheduled && !isTestWithinScheduleWindow(data, nowMs)) ||
        !isCachedTestDetailVisible(data, nowMs, options)
    ) {
        memoryTestDetailCache.delete(trimmedId);
        safeRemoveLocalStorage(`${MOCK_TEST_DETAIL_STORAGE_PREFIX}${trimmedId}`);
        db.deleteCacheEntriesByPrefix?.([`${MOCK_TEST_DETAIL_IDB_PREFIX}${trimmedId}`])?.catch(() => {});
        throw new Error('This mock test is not currently available outside its scheduled window.');
    }
    const normalized = normalizeTestRecord(data);
    const payload = { test: normalized, fetchedAt: Date.now() };
    memoryTestDetailCache.set(trimmedId, payload);
    safeWriteLocalStorage(`${MOCK_TEST_DETAIL_STORAGE_PREFIX}${trimmedId}`, payload);
    db.setCacheEntry(`${MOCK_TEST_DETAIL_IDB_PREFIX}${trimmedId}`, payload).catch(() => {});
    return normalized;
};

/**
 * Async IndexedDB fallback hydration for single mock test details (`MindFlowDB.sync_metadata`).
 */
export const readTestDetailsIndexedDBCache = async (
    testId: string,
    nowMs: number = Date.now(),
    options?: { includeScheduled?: boolean }
): Promise<any | null> => {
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

    try {
        const entry = await db.getCacheEntry<{ test: any; fetchedAt: number }>(
            `${MOCK_TEST_DETAIL_IDB_PREFIX}${trimmedId}`
        );
        if (entry?.data?.test && isCachedTestDetailVisible(entry.data.test, nowMs, options)) {
            const normalized = { ...entry.data, test: normalizeTestRecord(entry.data.test) };
            memoryTestDetailCache.set(trimmedId, normalized);
            safeWriteLocalStorage(`${MOCK_TEST_DETAIL_STORAGE_PREFIX}${trimmedId}`, normalized);
            return normalized.test;
        }

        const catalogEntry = await db.getCacheEntry<MockCatalogCachePayload>(MOCK_CATALOG_IDB_KEY);
        const idbCatalogTest = catalogEntry?.data?.tests?.find((t) => t?.id === trimmedId);
        if (idbCatalogTest && isCachedTestDetailVisible(idbCatalogTest, nowMs, options)) {
            return normalizeTestRecord(idbCatalogTest);
        }
    } catch {
        // Ignore IndexedDB unavailability
    }

    return null;
};

export const searchCategoriesApi = async (query: string) => {
    if (!query) return [];
    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.CATEGORIES)
        .select('*')
        .eq('is_active', true)
        .ilike('name', `%${query}%`)
        .order('created_at', { ascending: false })
        .limit(5);
    if (error) throw error;
    return data;
};

export const searchSeriesApi = async (query: string) => {
    if (!query) return [];
    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.SERIES)
        .select(`*, ${DB_TABLES.MOCK.CATEGORIES}!inner(id, name, is_active)`)
        .eq('is_published', true)
        .eq(`${DB_TABLES.MOCK.CATEGORIES}.is_active`, true)
        .ilike('name', `%${query}%`)
        .order('created_at', { ascending: false })
        .limit(5);
    if (error) throw error;
    return (data || []).map((row) => normalizeSeriesRecord(row));
};

export const searchTestsApi = async (query: string, nowMs: number = Date.now()) => {
    if (!query) return [];
    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.TESTS)
        .select(
            `*, ${DB_TABLES.MOCK.SERIES}!inner(id, name, is_premium, is_published, series_type, default_attempt_mode, default_learning_timer_mode, default_learning_question_time_seconds, price_inr, mrp_inr, validity_days, free_demo_count, course_type, ${DB_TABLES.MOCK.CATEGORIES}!inner(id, name, is_active))`
        )
        .eq('is_published', true)
        .eq(`${DB_TABLES.MOCK.SERIES}.is_published`, true)
        .eq(`${DB_TABLES.MOCK.SERIES}.${DB_TABLES.MOCK.CATEGORIES}.is_active`, true)
        .ilike('name', `%${query}%`)
        .order('created_at', { ascending: false })
        .limit(5);
    if (error) throw error;
    return (data || [])
        .filter((test) => isTestWithinScheduleWindow(test, nowMs))
        .map((test) => normalizeTestRecord(test));
};

export const fetchRecommendedSeries = async () => {
    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.SERIES)
        .select(`*, ${DB_TABLES.MOCK.CATEGORIES}!inner(is_active)`)
        .eq('is_published', true)
        .eq(`${DB_TABLES.MOCK.CATEGORIES}.is_active`, true)
        .order('created_at', { ascending: false })
        .limit(4);
    if (error) throw error;
    const normalized = (data || []).map((row) => normalizeSeriesRecord(row));
    writeHomeCacheSnapshot({ recommendedSeries: normalized });
    return normalized;
};

const normalizeSavedTestIds = (raw: unknown): string[] => {
    const list = Array.isArray(raw)
        ? raw
        : raw && typeof raw === 'object' && Array.isArray((raw as { ids?: unknown }).ids)
          ? (raw as { ids: unknown[] }).ids
          : [];
    const unique = new Set<string>();
    for (const item of list) {
        const id = String(item ?? '').trim();
        if (id) unique.add(id);
    }
    return Array.from(unique);
};

/**
 * Synchronous 0ms read of user-scoped saved/bookmarked mock test IDs (Memory -> `localStorage`).
 */
export const getSavedMockTestIds = (userId?: string | null): string[] => {
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedUserId) return [];

    const mem = memorySavedTestsCache.get(trimmedUserId);
    if (mem) return [...mem];

    const stored = safeReadLocalStorage<unknown>(`${MOCK_SAVED_TESTS_STORAGE_PREFIX}${trimmedUserId}`);
    if (stored !== null) {
        const ids = normalizeSavedTestIds(stored);
        memorySavedTestsCache.set(trimmedUserId, ids);
        return [...ids];
    }

    return [];
};

export const isMockTestSaved = (testId: string, userId?: string | null): boolean => {
    const trimmedTestId = String(testId ?? '').trim();
    if (!trimmedTestId || !userId) return false;
    return getSavedMockTestIds(userId).includes(trimmedTestId);
};

/**
 * Async IndexedDB fallback hydration for user-scoped saved/bookmarked mock test IDs.
 */
export const readSavedMockTestsIndexedDB = async (userId?: string | null): Promise<string[]> => {
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedUserId) return [];

    const hasSync =
        memorySavedTestsCache.has(trimmedUserId) ||
        safeReadLocalStorage<unknown>(`${MOCK_SAVED_TESTS_STORAGE_PREFIX}${trimmedUserId}`) !== null;
    if (hasSync) {
        return getSavedMockTestIds(trimmedUserId);
    }

    try {
        const entry = await db.getCacheEntry<unknown>(`${MOCK_SAVED_TESTS_IDB_PREFIX}${trimmedUserId}`);
        if (entry?.data !== undefined && entry?.data !== null) {
            const ids = normalizeSavedTestIds(entry.data);
            memorySavedTestsCache.set(trimmedUserId, ids);
            safeWriteLocalStorage(`${MOCK_SAVED_TESTS_STORAGE_PREFIX}${trimmedUserId}`, ids);
            return [...ids];
        }
    } catch {
        // Ignore IndexedDB unavailability
    }

    return [];
};

/**
 * Toggles a mock test's saved/bookmarked status across Memory, `localStorage`, and `MindFlowDB.sync_metadata`.
 */
export const toggleSavedMockTest = (
    testId: string,
    userId: string
): { saved: boolean; ids: string[] } => {
    const trimmedTestId = String(testId ?? '').trim();
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedTestId || !trimmedUserId) {
        return { saved: false, ids: [] };
    }

    const currentIds = getSavedMockTestIds(trimmedUserId);
    const exists = currentIds.includes(trimmedTestId);
    const nextIds = exists
        ? currentIds.filter((id) => id !== trimmedTestId)
        : Array.from(new Set([trimmedTestId, ...currentIds]));

    memorySavedTestsCache.set(trimmedUserId, nextIds);
    safeWriteLocalStorage(`${MOCK_SAVED_TESTS_STORAGE_PREFIX}${trimmedUserId}`, nextIds);
    db.setCacheEntry(`${MOCK_SAVED_TESTS_IDB_PREFIX}${trimmedUserId}`, nextIds).catch(() => {});

    return { saved: !exists, ids: nextIds };
};

/**
 * Resolves a canonical exam from an ID, URL slug (with `-` or `_`), display name, or short code.
 */
export const resolveCanonicalExamSlug = (rawExamSlug?: string | null): CanonicalExam | undefined => {
    const trimmed = String(rawExamSlug ?? '').trim().toLowerCase();
    if (!trimmed) return undefined;

    const direct = getCanonicalExamById(trimmed) || getCanonicalExamById(trimmed.replace(/-/g, '_'));
    if (direct) return direct;

    return CANONICAL_EXAMS.find((exam) => {
        const displayLower = exam.displayName.toLowerCase();
        const shortLower = exam.shortCode.toLowerCase();
        const slugHyphen = exam.id.toLowerCase().replace(/_/g, '-');
        return (
            trimmed === displayLower ||
            trimmed === shortLower ||
            trimmed === slugHyphen ||
            exam.dbExamNames.some((alias) => alias.toLowerCase() === trimmed)
        );
    });
};

/**
 * Checks whether a category/series/test title or slug belongs to a canonical exam using
 * `examRegistry.ts` (`DEC-0001`) plus word-boundary token matching (e.g. `"70th BPSC Prelims"`).
 */
export const doesTextMatchCanonicalExam = (
    exam: CanonicalExam,
    rawText: string | null | undefined
): boolean => {
    if (!rawText) return false;
    const trimmed = String(rawText).trim();
    if (!trimmed) return false;

    if (matchesCanonicalExam(exam, trimmed)) {
        return true;
    }

    const canonicalAliases = resolveCanonicalExamNames(exam);
    const lower = trimmed.toLowerCase();
    if (canonicalAliases.some((alias) => alias.toLowerCase() === lower)) {
        return true;
    }

    const tokenCandidates = [
        exam.shortCode,
        exam.displayName,
        exam.id.replace(/_/g, ' '),
        exam.id.replace(/_/g, '-'),
    ].filter((token) => Boolean(token && token.trim().length >= 2));

    for (const token of tokenCandidates) {
        const pattern = new RegExp(`\\b${escapeRegex(token.trim())}\\b`, 'i');
        if (pattern.test(trimmed)) {
            return true;
        }
    }

    if (exam.id === 'bpsc' && /\bbihar\s+psc\b/i.test(trimmed)) {
        return true;
    }

    return false;
};

/**
 * Classifies whether a prepared mock test is a full-length mock test based on its
 * duration, question count, or standard full-length naming conventions.
 */
export const isFullLengthMockTest = (test: {
    name?: string | null;
    duration_minutes?: number | null;
    question_ids?: unknown[] | null;
}): boolean => {
    const duration = Number(test?.duration_minutes ?? 0);
    const questionCount = Array.isArray(test?.question_ids) ? test.question_ids.length : 0;
    const name = String(test?.name ?? '');

    if (duration >= 90 || questionCount >= 100) {
        return true;
    }

    return /\b(full[\s-]*length|flt|prelims?\s*(mock|full)|grand\s*test)\b/i.test(name);
};

/**
 * Pure projection helper shared by 0ms cached snapshots and live Supabase fetches so
 * canonical exam matching and `DEC-0017` schedule-window guards never diverge.
 */
export const materializePreparedMockTests = (
    exam: CanonicalExam,
    rawCategories: any[],
    rawSeries: any[],
    rawTests: any[],
    attemptedTestIds: string[],
    nowMs: number = Date.now(),
    source: 'cache' | 'network' = 'network',
    fetchedAt: number = nowMs,
    attemptLookup?: Record<string, AttemptStatusLookupEntry>
): PreparedMockTestsResult => {
    const activeCategories = (rawCategories || []).filter((c) => c && c.is_active !== false);
    const activeCategoryMap = new Map<string, any>();
    for (const cat of activeCategories) {
        activeCategoryMap.set(cat.id, cat);
    }

    const activePublishedSeries = (rawSeries || []).filter((s) => {
        if (!s || s.is_published === false) return false;
        const embeddedCat = s[DB_TABLES.MOCK.CATEGORIES] ?? s.mock_categories ?? s.exam_categories;
        if (embeddedCat && embeddedCat.is_active === false) return false;
        if (activeCategoryMap.size > 0 && s.category_id && !activeCategoryMap.has(s.category_id) && !embeddedCat) {
            return false;
        }
        return true;
    });

    const matchedCategoryIds = new Set(
        activeCategories
            .filter((c) => doesTextMatchCanonicalExam(exam, c.name))
            .map((c) => c.id)
    );

    const matchedSeriesMap = new Map<string, any>();
    for (const s of activePublishedSeries) {
        const embeddedCat = s[DB_TABLES.MOCK.CATEGORIES] ?? s.mock_categories ?? s.exam_categories;
        const catObj = embeddedCat ?? activeCategoryMap.get(s.category_id);
        const categoryName = catObj?.name ?? '';
        if (
            matchedCategoryIds.has(s.category_id) ||
            doesTextMatchCanonicalExam(exam, s.name) ||
            doesTextMatchCanonicalExam(exam, s.slug) ||
            doesTextMatchCanonicalExam(exam, categoryName)
        ) {
            matchedSeriesMap.set(s.id, { ...s, _categoryName: categoryName });
        }
    }

    const attemptedSet = new Set(attemptedTestIds);
    const seriesById = new Map<string, any>();
    for (const s of activePublishedSeries) {
        const embeddedCat = s[DB_TABLES.MOCK.CATEGORIES] ?? s.mock_categories ?? s.exam_categories;
        const catObj = embeddedCat ?? activeCategoryMap.get(s.category_id);
        seriesById.set(s.id, { ...s, _categoryName: catObj?.name ?? '' });
    }

    const matchedTests: PreparedMockTestItem[] = [];
    const testCountBySeries = new Map<string, number>();

    for (const t of rawTests || []) {
        if (!t || t.is_published === false) continue;
        if (!isTestWithinScheduleWindow(t, nowMs)) continue;

        const embeddedSeries = t[DB_TABLES.MOCK.SERIES] ?? t.mock_series ?? t.test_series;
        const catalogSeries = seriesById.get(t.series_id);
        const seriesObj =
            catalogSeries && embeddedSeries
                ? {
                      ...catalogSeries,
                      ...Object.fromEntries(
                          Object.entries(embeddedSeries).filter(([, value]) => value !== undefined)
                      ),
                  }
                : (embeddedSeries ?? catalogSeries);
        if (!seriesObj || seriesObj.is_published === false) continue;

        const embeddedCat =
            seriesObj[DB_TABLES.MOCK.CATEGORIES] ??
            seriesObj.mock_categories ??
            seriesObj.exam_categories ??
            activeCategoryMap.get(seriesObj.category_id);

        if (embeddedCat && embeddedCat.is_active === false) continue;

        const categoryName = embeddedCat?.name ?? seriesObj._categoryName ?? '';
        const seriesMatched = matchedSeriesMap.has(t.series_id);
        const testMatched =
            seriesMatched ||
            doesTextMatchCanonicalExam(exam, t.name) ||
            doesTextMatchCanonicalExam(exam, seriesObj.name) ||
            doesTextMatchCanonicalExam(exam, categoryName);

        if (!testMatched) continue;

        if (!matchedSeriesMap.has(t.series_id) && seriesObj?.id) {
            matchedSeriesMap.set(seriesObj.id, { ...seriesObj, _categoryName: categoryName });
        }

        const questionIds = Array.isArray(t.question_ids) ? t.question_ids : [];
        const seriesPriceInr = Math.max(0, Number(seriesObj.price_inr ?? 0));
        const isPremiumSeries = Boolean(seriesObj.is_premium) || seriesPriceInr > 0;
        const attemptInfo = attemptLookup?.[t.id];
        const latestCompletedAttemptId =
            attemptInfo?.latestCompletedAttemptId ??
            (t.latest_completed_attempt_id ? String(t.latest_completed_attempt_id) : null);
        const activeInProgressAttemptId =
            attemptInfo?.activeInProgressAttemptId ??
            (t.active_in_progress_attempt_id ? String(t.active_in_progress_attempt_id) : null);
        const activeInProgressMode =
            attemptInfo?.activeInProgressMode ?? (t.active_in_progress_mode ?? null);
        const mockInProgressAttemptId =
            attemptInfo?.mockInProgressAttemptId ??
            (t.mock_in_progress_attempt_id ? String(t.mock_in_progress_attempt_id) : null);
        const instantInProgressAttemptId =
            attemptInfo?.instantInProgressAttemptId ??
            (t.instant_in_progress_attempt_id ? String(t.instant_in_progress_attempt_id) : null);
        const mockCompletedAttemptId =
            attemptInfo?.mockCompletedAttemptId ??
            (t.mock_completed_attempt_id ? String(t.mock_completed_attempt_id) : null);
        const instantCompletedAttemptId =
            attemptInfo?.instantCompletedAttemptId ??
            (t.instant_completed_attempt_id ? String(t.instant_completed_attempt_id) : null);
        const isAttempted =
            attemptedSet.has(t.id) ||
            Boolean(latestCompletedAttemptId || activeInProgressAttemptId);

        const explicitShiftSlot = normalizeShiftSlot(t.shift_slot);
        const explicitShiftTiming =
            typeof t.shift_timing === 'string' && t.shift_timing.trim()
                ? t.shift_timing.trim()
                : null;
        const inferredShift =
            explicitShiftSlot && explicitShiftTiming
                ? null
                : extractShiftBadgeInfo({
                      shift_slot: explicitShiftSlot,
                      shift_timing: explicitShiftTiming,
                      name: t.name,
                      description: t.description,
                  });

        const learningPolicy = normalizeLearningTimerPolicy(t);
        const projected: PreparedMockTestItem = {
            id: t.id,
            series_id: t.series_id,
            name: String(t.name ?? 'Untitled Mock Test'),
            description: t.description ?? null,
            test_type: normalizeMockTestType(t.test_type),
            attempt_mode: normalizeMockTestAttemptMode(t.attempt_mode),
            learning_timer_mode: learningPolicy.mode,
            learning_question_time_seconds: learningPolicy.secondsPerQuestion,
            display_order: Number(t.display_order ?? 0),
            duration_minutes: Number(t.duration_minutes ?? 0),
            total_marks: Number(t.total_marks ?? 0),
            passing_marks: Number(t.passing_marks ?? 0),
            negative_marks: Number(t.negative_marks ?? 0),
            sections: normalizeMockTestSections(t.sections),
            scoring_mode:
                t.scoring_mode === 'qualifying_plus_merit' ? 'qualifying_plus_merit' : 'standard',
            merit_total_marks:
                t.merit_total_marks !== null &&
                t.merit_total_marks !== undefined &&
                Number.isFinite(Number(t.merit_total_marks))
                    ? Number(t.merit_total_marks)
                    : null,
            question_ids: questionIds,
            question_count: questionIds.length,
            is_published: Boolean(t.is_published),
            is_free_demo: Boolean(t.is_free_demo),
            is_live: Boolean(t.is_live),
            live_start_at: t.live_start_at ?? null,
            live_end_at: t.live_end_at ?? null,
            release_date: t.release_date ?? null,
            expiry_date: t.expiry_date ?? null,
            created_at: t.created_at ?? null,
            shift_slot: explicitShiftSlot ?? inferredShift?.slot ?? null,
            shift_timing: explicitShiftTiming ?? inferredShift?.timing ?? null,
            latest_completed_attempt_id: latestCompletedAttemptId,
            active_in_progress_attempt_id: activeInProgressAttemptId,
            active_in_progress_mode: activeInProgressMode,
            mock_in_progress_attempt_id: mockInProgressAttemptId,
            instant_in_progress_attempt_id: instantInProgressAttemptId,
            mock_completed_attempt_id: mockCompletedAttemptId,
            instant_completed_attempt_id: instantCompletedAttemptId,
            series_name: String(seriesObj.name ?? 'Prepared Series'),
            series_is_premium: isPremiumSeries,
            series_price_inr: seriesPriceInr,
            category_id: embeddedCat?.id ?? seriesObj.category_id ?? null,
            category_name: String(categoryName || exam.displayName),
            is_full_length: isFullLengthMockTest(t),
            is_free: !isPremiumSeries || Boolean(t.is_free_demo),
            is_attempted: isAttempted,
        };

        matchedTests.push(projected);
        testCountBySeries.set(t.series_id, (testCountBySeries.get(t.series_id) || 0) + 1);
    }

    matchedTests.sort((a, b) => {
        const orderDiff = a.display_order - b.display_order;
        if (orderDiff !== 0) return orderDiff;
        const aTime = a.created_at ? Date.parse(a.created_at) : 0;
        const bTime = b.created_at ? Date.parse(b.created_at) : 0;
        return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0);
    });

    const matchedSeries: PreparedMockSeriesItem[] = Array.from(matchedSeriesMap.values()).map((s) => {
        const priceInr = Math.max(0, Number(s.price_inr ?? 0));
        const defaultLearningPolicy = normalizeLearningTimerPolicy(s, { fromSeriesDefaults: true });
        return {
            id: s.id,
            category_id: s.category_id,
            name: String(s.name ?? 'Prepared Series'),
            slug: s.slug,
            description: s.description ?? null,
            thumbnail_url: s.thumbnail_url ?? null,
            series_type: normalizeMockSeriesType(s.series_type),
            default_attempt_mode: normalizeSeriesDefaultAttemptMode(s.default_attempt_mode),
            default_learning_timer_mode: defaultLearningPolicy.mode,
            default_learning_question_time_seconds: defaultLearningPolicy.secondsPerQuestion,
            course_type: normalizeCourseType(s.course_type),
            price_inr: priceInr,
            mrp_inr: s.mrp_inr != null ? Number(s.mrp_inr) : null,
            validity_days: Number(s.validity_days ?? 365),
            free_demo_count: Number(s.free_demo_count ?? 1),
            is_premium: Boolean(s.is_premium) || priceInr > 0,
            is_published: Boolean(s.is_published),
            category_name: String(s._categoryName || exam.displayName),
            test_count: testCountBySeries.get(s.id) || 0,
            target_route: sanitizeTargetRoute(s.target_route),
            included_series_ids: normalizeIncludedSeriesIds(s),
        };
    });

    const matchedCategories = activeCategories.filter((c) => matchedCategoryIds.has(c.id));

    return {
        exam,
        categories: matchedCategories,
        series: matchedSeries,
        tests: matchedTests,
        attemptedTestIds,
        fetchedAt,
        source,
    };
};

/**
 * Synchronous 0ms cache read (Memory -> `localStorage`) for instant first paint,
 * re-evaluating `isTestWithinScheduleWindow` against current time on every read.
 */
export const getCachedPreparedMockTestsSnapshot = (
    examIdOrSlug: string,
    options?: { userId?: string | null; nowMs?: number }
): PreparedMockTestsResult | null => {
    const exam = resolveCanonicalExamSlug(examIdOrSlug);
    if (!exam) return null;

    const catalog = readCatalogFromSyncCache();
    if (!catalog) return null;

    const nowMs = options?.nowMs ?? Date.now();
    const attemptsPayload = readAttemptsPayloadFromSyncCache(options?.userId);

    return materializePreparedMockTests(
        exam,
        catalog.categories,
        catalog.series,
        catalog.tests,
        attemptsPayload?.ids ?? [],
        nowMs,
        'cache',
        catalog.fetchedAt,
        attemptsPayload?.attemptLookup
    );
};

/**
 * Asynchronous IndexedDB fallback hydration (`MindFlowDB.sync_metadata`) when synchronous
 * memory/`localStorage` caches are cold (e.g. fresh Android WebView process).
 */
export const readPreparedMockTestsIndexedDBCache = async (
    examIdOrSlug: string,
    options?: { userId?: string | null; nowMs?: number }
): Promise<PreparedMockTestsResult | null> => {
    const exam = resolveCanonicalExamSlug(examIdOrSlug);
    if (!exam) return null;

    const nowMs = options?.nowMs ?? Date.now();
    const syncSnapshot = getCachedPreparedMockTestsSnapshot(examIdOrSlug, options);
    if (syncSnapshot) return syncSnapshot;

    try {
        const [catalogEntry, attemptsPayload] = await Promise.all([
            db.getCacheEntry<MockCatalogCachePayload>(MOCK_CATALOG_IDB_KEY),
            readAttemptsPayloadFromIndexedDB(options?.userId),
        ]);

        const catalog = catalogEntry?.data;
        if (
            !catalog ||
            !Array.isArray(catalog.categories) ||
            !Array.isArray(catalog.series) ||
            !Array.isArray(catalog.tests)
        ) {
            return null;
        }

        mockMemoryCacheState.catalog = catalog;
        safeWriteLocalStorage(MOCK_CATALOG_STORAGE_KEY, catalog);

        return materializePreparedMockTests(
            exam,
            catalog.categories,
            catalog.series,
            catalog.tests,
            attemptsPayload?.ids ?? [],
            nowMs,
            'cache',
            catalog.fetchedAt,
            attemptsPayload?.attemptLookup
        );
    } catch {
        return null;
    }
};

/**
 * Fetches active categories, published series, schedule-valid published mock tests, and user
 * attempt statuses from `DB_TABLES.MOCK.*`, projecting matches for the given canonical exam
 * (`DEC-0001`, `DEC-0017`, `DEC-0018`) and updating 0ms SWR/IndexedDB caches (`DEC-0004`).
 */
export const fetchPreparedMockTestsByExam = async (
    examIdOrSlug: string,
    options?: { userId?: string | null; nowMs?: number; forceRefresh?: boolean }
): Promise<PreparedMockTestsResult> => {
    const exam = resolveCanonicalExamSlug(examIdOrSlug);
    if (!exam) {
        throw new Error(`Unknown exam identifier: ${examIdOrSlug}`);
    }

    const nowMs = options?.nowMs ?? Date.now();
    const userId = options?.userId ? String(options.userId).trim() : null;

    if (!options?.forceRefresh) {
        const cachedCatalog = readCatalogFromSyncCache();
        if (
            cachedCatalog &&
            isMockCacheFresh(cachedCatalog.fetchedAt, MOCK_SWR_STALE_TIMES_MS.CATALOG)
        ) {
            let attemptsFresh = !userId;
            let cachedAttemptIds: string[] = [];
            let cachedAttemptLookup: Record<string, AttemptStatusLookupEntry> | undefined;

            if (userId) {
                const syncAttempts = readAttemptsPayloadFromSyncCache(userId);
                if (
                    syncAttempts &&
                    Array.isArray(syncAttempts.ids) &&
                    isMockCacheFresh(syncAttempts.fetchedAt, MOCK_SWR_STALE_TIMES_MS.ATTEMPTS)
                ) {
                    cachedAttemptIds = syncAttempts.ids;
                    cachedAttemptLookup = syncAttempts.attemptLookup;
                    attemptsFresh = true;
                }
            }

            if (attemptsFresh) {
                return materializePreparedMockTests(
                    exam,
                    cachedCatalog.categories,
                    cachedCatalog.series,
                    cachedCatalog.tests,
                    cachedAttemptIds,
                    nowMs,
                    'cache',
                    cachedCatalog.fetchedAt,
                    cachedAttemptLookup
                );
            }
        }
    }

    const categoriesPromise = supabase
        .from(DB_TABLES.MOCK.CATEGORIES)
        .select('*')
        .eq('is_active', true)
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: false });

    const seriesPromise = supabase
        .from(DB_TABLES.MOCK.SERIES)
        .select(`*, ${DB_TABLES.MOCK.CATEGORIES}!inner(id, name, description, image_url, is_active)`)
        .eq('is_published', true)
        .eq(`${DB_TABLES.MOCK.CATEGORIES}.is_active`, true)
        .order('created_at', { ascending: false });

    const testsPromise = supabase
        .from(DB_TABLES.MOCK.TESTS)
        .select(
            `*, ${DB_TABLES.MOCK.SERIES}!inner(id, category_id, name, slug, description, thumbnail_url, is_premium, is_published, series_type, default_attempt_mode, default_learning_timer_mode, default_learning_question_time_seconds, price_inr, mrp_inr, validity_days, free_demo_count, course_type, ${DB_TABLES.MOCK.CATEGORIES}!inner(id, name, is_active))`
        )
        .eq('is_published', true)
        .eq(`${DB_TABLES.MOCK.SERIES}.is_published`, true)
        .eq(`${DB_TABLES.MOCK.SERIES}.${DB_TABLES.MOCK.CATEGORIES}.is_active`, true)
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: false });

    const attemptsPromise = userId
        ? supabase
              .from(DB_TABLES.MOCK.ATTEMPTS)
              .select('id, test_id, status, attempt_mode, created_at, end_time')
              .eq('user_id', userId)
              .order('created_at', { ascending: false })
        : Promise.resolve({ data: [] as any[], error: null });

    const [categoriesRes, seriesRes, testsRes] = await Promise.all([
        categoriesPromise,
        seriesPromise,
        testsPromise,
    ]);

    if (categoriesRes.error) throw categoriesRes.error;
    if (seriesRes.error) throw seriesRes.error;
    if (testsRes.error) throw testsRes.error;

    let attemptedIds: string[] = [];
    let attemptLookup: Record<string, AttemptStatusLookupEntry> | undefined;
    if (userId) {
        try {
            const attemptsRes = await attemptsPromise;
            if (!attemptsRes.error && Array.isArray(attemptsRes.data)) {
                const parsed = buildAttemptLookupFromRows(attemptsRes.data);
                attemptedIds = parsed.ids;
                attemptLookup = parsed.attemptLookup;
                writeAttemptsToCache(userId, attemptedIds, attemptLookup);
            } else {
                const fallback = readAttemptsPayloadFromSyncCache(userId);
                attemptedIds = fallback?.ids ?? [];
                attemptLookup = fallback?.attemptLookup;
            }
        } catch {
            const fallback = readAttemptsPayloadFromSyncCache(userId);
            attemptedIds = fallback?.ids ?? [];
            attemptLookup = fallback?.attemptLookup;
        }
    }

    const categoriesData = categoriesRes.data || [];
    const seriesData = seriesRes.data || [];
    const testsData = (testsRes.data || []).filter((t) => isTestWithinScheduleWindow(t, nowMs));

    const fetchedAt = Date.now();
    writeCatalogToCache({
        categories: categoriesData,
        series: seriesData,
        tests: testsData,
        fetchedAt,
    });
    writeHomeCacheSnapshot({ categories: categoriesData });

    return materializePreparedMockTests(
        exam,
        categoriesData,
        seriesData,
        testsData,
        attemptedIds,
        nowMs,
        'network',
        fetchedAt,
        attemptLookup
    );
};

const readSeriesCatalogFromSyncCache = (): MockCatalogCachePayload | null => {
    if (mockMemoryCacheState.seriesCatalog) return mockMemoryCacheState.seriesCatalog;

    const stored = safeReadLocalStorage<MockCatalogCachePayload>(MOCK_SERIES_CATALOG_STORAGE_KEY);
    if (
        stored &&
        Array.isArray(stored.categories) &&
        Array.isArray(stored.series) &&
        Array.isArray(stored.tests)
    ) {
        mockMemoryCacheState.seriesCatalog = stored;
        return stored;
    }

    return null;
};

const writeSeriesCatalogToCache = (payload: MockCatalogCachePayload): void => {
    mockMemoryCacheState.seriesCatalog = payload;
    safeWriteLocalStorage(MOCK_SERIES_CATALOG_STORAGE_KEY, payload);
    db.setCacheEntry?.(MOCK_SERIES_CATALOG_IDB_KEY, payload)?.catch(() => {});
};

/**
 * Pure projection helper for the published Mock Test Series catalog (`DEC-0017`, `DEC-0018`),
 * joining active categories and counting only published tests within their active schedule window.
 */
export const materializePublishedMockSeriesCatalog = (
    rawCategories: any[],
    rawSeries: any[],
    rawTests: any[],
    nowMs: number = Date.now(),
    source: 'cache' | 'network' = 'network',
    fetchedAt: number = nowMs,
    bundleItemsBySeries?: Record<string, string[]>
): PublishedMockSeriesCatalogResult => {
    const activeCategories = (rawCategories || [])
        .filter((c) => c && c.is_active !== false)
        .sort((a, b) => {
            const orderA = Number(a.display_order ?? Number.MAX_SAFE_INTEGER);
            const orderB = Number(b.display_order ?? Number.MAX_SAFE_INTEGER);
            if (orderA !== orderB) return orderA - orderB;
            const timeA = a.created_at ? Date.parse(String(a.created_at)) : 0;
            const timeB = b.created_at ? Date.parse(String(b.created_at)) : 0;
            return (Number.isFinite(timeB) ? timeB : 0) - (Number.isFinite(timeA) ? timeA : 0);
        });

    const activeCategoryMap = new Map<string, any>();
    for (const cat of activeCategories) {
        if (cat?.id) {
            activeCategoryMap.set(String(cat.id), cat);
        }
    }

    const activeSeriesIds = new Set<string>();
    const visibleSeriesRaw: Array<{ raw: any; categoryName: string; categoryObj: any }> = [];

    for (const s of rawSeries || []) {
        if (!s || !s.id || s.is_published === false) continue;
        const embeddedCat =
            s[DB_TABLES.MOCK.CATEGORIES] ?? s.mock_categories ?? s.exam_categories ?? null;
        if (embeddedCat && embeddedCat.is_active === false) continue;

        const mappedCat = s.category_id ? activeCategoryMap.get(String(s.category_id)) : null;
        if (activeCategoryMap.size > 0 && s.category_id && !mappedCat && !embeddedCat) {
            continue;
        }
        const catObj = embeddedCat ?? mappedCat ?? null;
        const categoryName = String(catObj?.name ?? 'Mock Series');
        activeSeriesIds.add(String(s.id));
        visibleSeriesRaw.push({
            raw: s,
            categoryName,
            categoryObj: catObj
                ? {
                      id: String(catObj.id ?? s.category_id ?? ''),
                      name: categoryName,
                      is_active: catObj.is_active !== false,
                  }
                : null,
        });
    }

    const testCountBySeries = new Map<string, number>();
    for (const t of rawTests || []) {
        if (!t || t.is_published === false) continue;
        if (!isTestWithinScheduleWindow(t, nowMs)) continue;
        const seriesId = String(t.series_id ?? '').trim();
        if (!seriesId || !activeSeriesIds.has(seriesId)) continue;
        testCountBySeries.set(seriesId, (testCountBySeries.get(seriesId) || 0) + 1);
    }

    const series: PublishedMockSeriesCatalogItem[] = visibleSeriesRaw.map(
        ({ raw, categoryName, categoryObj }) => {
            const rawPrice = raw.price_inr != null ? Number(raw.price_inr) : 0;
            const priceInr = Number.isFinite(rawPrice) ? Math.max(0, Math.round(rawPrice)) : 0;
            const rawMrp = raw.mrp_inr != null ? Number(raw.mrp_inr) : null;
            const mrpInr = rawMrp !== null && Number.isFinite(rawMrp) ? Math.max(priceInr, Math.round(rawMrp)) : null;
            const rawValidity = raw.validity_days != null ? Number(raw.validity_days) : 365;
            const validityDays = Number.isFinite(rawValidity) ? Math.min(3650, Math.max(1, Math.round(rawValidity))) : 365;
            const rawDemo = raw.free_demo_count != null ? Number(raw.free_demo_count) : 1;
            const freeDemoCount = Number.isFinite(rawDemo) ? Math.min(50, Math.max(0, Math.round(rawDemo))) : 1;
            const seriesId = String(raw.id);
            const mapIncluded = bundleItemsBySeries?.[seriesId];
            const includedSeriesIds =
                Array.isArray(mapIncluded) && mapIncluded.length > 0
                    ? normalizeIncludedSeriesIds(mapIncluded)
                    : normalizeIncludedSeriesIds(raw);
            const seriesLearningPolicy = normalizeLearningTimerPolicy(raw, { fromSeriesDefaults: true });
            return {
                id: seriesId,
                category_id: String(raw.category_id ?? categoryObj?.id ?? ''),
                name: String(raw.name ?? 'Untitled Series'),
                slug: raw.slug ? String(raw.slug) : undefined,
                description: raw.description ?? null,
                thumbnail_url: raw.thumbnail_url ?? null,
                series_type: normalizeMockSeriesType(raw?.series_type),
                default_attempt_mode: normalizeSeriesDefaultAttemptMode(raw?.default_attempt_mode),
                default_learning_timer_mode: seriesLearningPolicy.mode,
                default_learning_question_time_seconds: seriesLearningPolicy.secondsPerQuestion,
                course_type: normalizeCourseType(raw?.course_type),
                price_inr: priceInr,
                mrp_inr: mrpInr,
                validity_days: validityDays,
                free_demo_count: freeDemoCount,
                is_premium: Boolean(raw.is_premium) || priceInr > 0,
                is_published: Boolean(raw.is_published),
                created_at: raw.created_at ?? null,
                category_name: categoryName,
                published_test_count: testCountBySeries.get(seriesId) || 0,
                target_route: sanitizeTargetRoute(raw.target_route),
                included_series_ids: includedSeriesIds,
                ...(categoryObj ? { [DB_TABLES.MOCK.CATEGORIES]: categoryObj } : {}),
            };
        }
    );

    return {
        categories: activeCategories,
        series,
        fetchedAt,
        source,
    };
};

/**
 * Synchronous 0ms cache lookup for the published Mock Test Series catalog (Memory -> `localStorage`),
 * re-evaluating `DEC-0017` schedule windows on read.
 */
export const getCachedAllPublishedMockSeriesCatalogSnapshot = (
    nowMs: number = Date.now()
): PublishedMockSeriesCatalogResult | null => {
    const cached = readSeriesCatalogFromSyncCache();
    if (!cached) return null;

    return materializePublishedMockSeriesCatalog(
        cached.categories,
        cached.series,
        cached.tests,
        nowMs,
        'cache',
        cached.fetchedAt,
        cached.bundleItemsBySeries
    );
};

/**
 * Async IndexedDB fallback hydration for the published Mock Test Series catalog (`MindFlowDB.sync_metadata`).
 */
export const readAllPublishedMockSeriesCatalogIndexedDBCache = async (
    nowMs: number = Date.now()
): Promise<PublishedMockSeriesCatalogResult | null> => {
    const syncSnapshot = getCachedAllPublishedMockSeriesCatalogSnapshot(nowMs);
    if (syncSnapshot) return syncSnapshot;

    try {
        const entry = await db.getCacheEntry<MockCatalogCachePayload>(MOCK_SERIES_CATALOG_IDB_KEY);
        const data = entry?.data;
        if (
            data &&
            Array.isArray(data.categories) &&
            Array.isArray(data.series) &&
            Array.isArray(data.tests)
        ) {
            mockMemoryCacheState.seriesCatalog = data;
            safeWriteLocalStorage(MOCK_SERIES_CATALOG_STORAGE_KEY, data);
            return materializePublishedMockSeriesCatalog(
                data.categories,
                data.series,
                data.tests,
                nowMs,
                'cache',
                data.fetchedAt,
                data.bundleItemsBySeries
            );
        }
    } catch {
        // Ignore IndexedDB unavailability
    }

    return null;
};

/**
 * Fetches all published `mock_series` joined with active `mock_categories` (`DEC-0017`, `DEC-0018`)
 * plus live `published_test_count` per series, backed by 3-tier Memory/`localStorage`/IndexedDB
 * SWR cache (`MOCK_SWR_STALE_TIMES_MS.CATALOG`) and cleared by `invalidateMockTestsCatalogCaches()`.
 */
export const fetchAllPublishedMockSeriesCatalog = async (options?: {
    forceRefresh?: boolean;
    nowMs?: number;
}): Promise<PublishedMockSeriesCatalogResult> => {
    const nowMs = options?.nowMs ?? Date.now();

    if (!options?.forceRefresh) {
        const syncCached = readSeriesCatalogFromSyncCache();
        if (
            syncCached &&
            isMockCacheFresh(syncCached.fetchedAt, MOCK_SWR_STALE_TIMES_MS.CATALOG)
        ) {
            return materializePublishedMockSeriesCatalog(
                syncCached.categories,
                syncCached.series,
                syncCached.tests,
                nowMs,
                'cache',
                syncCached.fetchedAt,
                syncCached.bundleItemsBySeries
            );
        }

        try {
            const idbEntry = await db.getCacheEntry<MockCatalogCachePayload>(
                MOCK_SERIES_CATALOG_IDB_KEY
            );
            const idbData = idbEntry?.data;
            if (
                idbData &&
                Array.isArray(idbData.categories) &&
                Array.isArray(idbData.series) &&
                Array.isArray(idbData.tests) &&
                isMockCacheFresh(idbData.fetchedAt, MOCK_SWR_STALE_TIMES_MS.CATALOG)
            ) {
                mockMemoryCacheState.seriesCatalog = idbData;
                safeWriteLocalStorage(MOCK_SERIES_CATALOG_STORAGE_KEY, idbData);
                return materializePublishedMockSeriesCatalog(
                    idbData.categories,
                    idbData.series,
                    idbData.tests,
                    nowMs,
                    'cache',
                    idbData.fetchedAt,
                    idbData.bundleItemsBySeries
                );
            }
        } catch {
            // Ignore IndexedDB unavailability and fall through to Supabase
        }
    }

    const categoriesPromise = supabase
        .from(DB_TABLES.MOCK.CATEGORIES)
        .select('*')
        .eq('is_active', true)
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: false });

    const seriesPromise = supabase
        .from(DB_TABLES.MOCK.SERIES)
        .select(`*, ${DB_TABLES.MOCK.CATEGORIES}!inner(id, name, description, image_url, is_active)`)
        .eq('is_published', true)
        .eq(`${DB_TABLES.MOCK.CATEGORIES}.is_active`, true)
        .order('created_at', { ascending: false });

    const testsPromise = supabase
        .from(DB_TABLES.MOCK.TESTS)
        .select('id, series_id, is_published, release_date, expiry_date')
        .eq('is_published', true);

    const bundleItemsPromise = fetchBundleItemsBySeriesMapSafe();

    const [categoriesRes, seriesRes, testsRes, bundleItemsBySeries] = await Promise.all([
        categoriesPromise,
        seriesPromise,
        testsPromise,
        bundleItemsPromise,
    ]);

    if (categoriesRes.error) throw categoriesRes.error;
    if (seriesRes.error) throw seriesRes.error;
    if (testsRes.error) throw testsRes.error;

    const categoriesData = categoriesRes.data || [];
    const seriesData = seriesRes.data || [];
    const testsData = (testsRes.data || []).filter((t: any) => t && t.is_published !== false);

    const fetchedAt = Date.now();
    writeSeriesCatalogToCache({
        categories: categoriesData,
        series: seriesData,
        tests: testsData,
        bundleItemsBySeries,
        fetchedAt,
    });
    writeHomeCacheSnapshot({ categories: categoriesData });

    return materializePublishedMockSeriesCatalog(
        categoriesData,
        seriesData,
        testsData,
        nowMs,
        'network',
        fetchedAt,
        bundleItemsBySeries
    );
};

export const isTestCurrentlyLive = (
    test: {
        is_published?: boolean | null;
        is_live?: boolean | null;
        release_date?: string | null;
        expiry_date?: string | null;
        live_start_at?: string | null;
        live_end_at?: string | null;
    } | null | undefined,
    nowMs: number = Date.now()
): boolean => {
    if (!test || test.is_published === false || !test.is_live) return false;
    if (!isTestWithinScheduleWindow(test, nowMs)) return false;

    if (test.live_end_at) {
        const endMs = Date.parse(String(test.live_end_at));
        if (!Number.isFinite(endMs) || endMs <= nowMs) return false;
    }

    return true;
};

export const getCachedLiveMockTestsSnapshot = (
    nowMs: number = Date.now()
): PreparedMockTestItem[] | null => {
    const candidate =
        mockMemoryCacheState.liveTests ??
        safeReadLocalStorage<{ tests: PreparedMockTestItem[]; fetchedAt: number }>(
            MOCK_LIVE_TESTS_STORAGE_KEY
        );
    if (!candidate || !Array.isArray(candidate.tests)) return null;
    mockMemoryCacheState.liveTests = candidate;
    return candidate.tests.filter((t) => isTestCurrentlyLive(t, nowMs));
};

export const readLiveMockTestsIndexedDBCache = async (
    nowMs: number = Date.now()
): Promise<PreparedMockTestItem[] | null> => {
    const sync = getCachedLiveMockTestsSnapshot(nowMs);
    if (sync) return sync;

    try {
        const entry = await db.getCacheEntry<{
            tests: PreparedMockTestItem[];
            fetchedAt: number;
        }>(MOCK_LIVE_TESTS_IDB_KEY);
        if (entry?.data && Array.isArray(entry.data.tests)) {
            mockMemoryCacheState.liveTests = entry.data;
            safeWriteLocalStorage(MOCK_LIVE_TESTS_STORAGE_KEY, entry.data);
            return entry.data.tests.filter((t) => isTestCurrentlyLive(t, nowMs));
        }
    } catch {
        // Ignore IDB errors
    }
    return null;
};

export const fetchLiveMockTests = async (options?: {
    userId?: string | null;
    forceRefresh?: boolean;
    nowMs?: number;
}): Promise<PreparedMockTestItem[]> => {
    const nowMs = options?.nowMs ?? Date.now();
    const userId = options?.userId ? String(options.userId).trim() : null;

    if (!options?.forceRefresh) {
        const cached =
            mockMemoryCacheState.liveTests ??
            safeReadLocalStorage<{ tests: PreparedMockTestItem[]; fetchedAt: number }>(
                MOCK_LIVE_TESTS_STORAGE_KEY
            );
        if (
            cached &&
            Array.isArray(cached.tests) &&
            isMockCacheFresh(cached.fetchedAt, MOCK_SWR_STALE_TIMES_MS.LIVE_TESTS, nowMs)
        ) {
            mockMemoryCacheState.liveTests = cached;
            return cached.tests.filter((t) => isTestCurrentlyLive(t, nowMs));
        }
    }

    if (typeof (supabase as any)?.from !== 'function') {
        return getCachedLiveMockTestsSnapshot(nowMs) ?? [];
    }

    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.TESTS)
        .select(
            `*, ${DB_TABLES.MOCK.SERIES}!inner(id, name, category_id, is_premium, is_published, series_type, default_attempt_mode, default_learning_timer_mode, default_learning_question_time_seconds, price_inr, mrp_inr, validity_days, free_demo_count, course_type, ${DB_TABLES.MOCK.CATEGORIES}!inner(id, name, is_active))`
        )
        .eq('is_published', true)
        .eq('is_live', true)
        .eq(`${DB_TABLES.MOCK.SERIES}.is_published`, true)
        .eq(`${DB_TABLES.MOCK.SERIES}.${DB_TABLES.MOCK.CATEGORIES}.is_active`, true)
        .order('live_start_at', { ascending: true, nullsFirst: false })
        .order('display_order', { ascending: true });

    if (error) throw error;

    let attemptedIds = new Set<string>();
    if (userId) {
        const memAttempted = memoryAttemptsCache.get(userId)?.ids;
        const storedAttempted = !memAttempted
            ? safeReadLocalStorage<{ ids?: string[] }>(`${MOCK_ATTEMPTS_STORAGE_PREFIX}${userId}`)?.ids
            : undefined;
        const cachedAttempts = memAttempted ?? storedAttempted;
        if (Array.isArray(cachedAttempts)) {
            attemptedIds = new Set(cachedAttempts);
        }
    }

    const projected: PreparedMockTestItem[] = (data || [])
        .map((row: any) => normalizeTestRecord(row))
        .filter((t: any) => isTestCurrentlyLive(t, nowMs))
        .map((t: any) => {
            const seriesObj = t[DB_TABLES.MOCK.SERIES] ?? t.mock_series ?? {};
            const catObj =
                seriesObj[DB_TABLES.MOCK.CATEGORIES] ?? seriesObj.mock_categories ?? {};
            const questionIds = Array.isArray(t.question_ids) ? t.question_ids : [];
            const seriesPriceInr = Math.max(0, Number(seriesObj?.price_inr ?? 0));
            const seriesIsPremium = Boolean(seriesObj?.is_premium) || seriesPriceInr > 0;
            const liveLearningPolicy = normalizeLearningTimerPolicy(t);
            return {
                id: String(t.id),
                series_id: String(t.series_id ?? seriesObj?.id ?? ''),
                name: String(t.name ?? 'Live Mock Test'),
                description: t.description ?? null,
                test_type: normalizeMockTestType(t.test_type),
                attempt_mode: normalizeMockTestAttemptMode(t.attempt_mode),
                learning_timer_mode: liveLearningPolicy.mode,
                learning_question_time_seconds: liveLearningPolicy.secondsPerQuestion,
                display_order: Number(t.display_order ?? 0),
                duration_minutes: Number(t.duration_minutes ?? 0),
                total_marks: Number(t.total_marks ?? 0),
                passing_marks: Number(t.passing_marks ?? 0),
                negative_marks: Number(t.negative_marks ?? 0),
                question_ids: questionIds,
                question_count: questionIds.length,
                is_published: Boolean(t.is_published),
                is_free_demo: Boolean(t.is_free_demo),
                is_live: true,
                live_start_at: t.live_start_at ?? null,
                live_end_at: t.live_end_at ?? null,
                release_date: t.release_date ?? null,
                expiry_date: t.expiry_date ?? null,
                created_at: t.created_at ?? null,
                shift_slot: normalizeShiftSlot(t.shift_slot),
                shift_timing: t.shift_timing ? String(t.shift_timing) : null,
                latest_completed_attempt_id: t.latest_completed_attempt_id
                    ? String(t.latest_completed_attempt_id)
                    : null,
                active_in_progress_attempt_id: t.active_in_progress_attempt_id
                    ? String(t.active_in_progress_attempt_id)
                    : null,
                series_name: String(seriesObj?.name ?? 'Mock Series'),
                series_is_premium: seriesIsPremium,
                series_price_inr: seriesPriceInr,
                category_id: catObj?.id ?? seriesObj?.category_id ?? null,
                category_name: String(catObj?.name ?? 'Live Assessment'),
                is_full_length: isFullLengthMockTest(t),
                is_free: !seriesIsPremium || Boolean(t.is_free_demo),
                is_attempted: attemptedIds.has(String(t.id)),
            };
        });

    const payload = { tests: projected, fetchedAt: Date.now() };
    mockMemoryCacheState.liveTests = payload;
    safeWriteLocalStorage(MOCK_LIVE_TESTS_STORAGE_KEY, payload);
    db.setCacheEntry(MOCK_LIVE_TESTS_IDB_KEY, payload).catch(() => {});

    return projected;
};

/**
 * Fetches read-only schedule metadata for upcoming published tests (`release_date > now()`)
 * via the hardened `get_series_upcoming_tests_preview` RPC without exposing `question_ids` or `sections`.
 */
export const fetchSeriesUpcomingTestsPreview = async (
    seriesId?: string
): Promise<PreparedMockTestItem[]> => {
    const trimmedSeriesId = String(seriesId ?? '').trim();
    try {
        if (typeof (supabase as any)?.rpc !== 'function') {
            return [];
        }
        const { data, error } = await supabase.rpc(DB_RPCS.GET_SERIES_UPCOMING_TESTS_PREVIEW, {
            p_series_id: trimmedSeriesId || null,
        });
        if (error || !Array.isArray(data)) {
            return [];
        }
        return data
            .filter((row: any) => row && row.id)
            .map((row: any): PreparedMockTestItem => {
                const learningPolicy = normalizeLearningTimerPolicy(row);
                const explicitShiftSlot = normalizeShiftSlot(row.shift_slot);
                const explicitShiftTiming =
                    typeof row.shift_timing === 'string' && row.shift_timing.trim()
                        ? row.shift_timing.trim()
                        : null;
                const inferredShift =
                    explicitShiftSlot && explicitShiftTiming
                        ? null
                        : extractShiftBadgeInfo({
                              shift_slot: explicitShiftSlot,
                              shift_timing: explicitShiftTiming,
                              name: row.name,
                              description: row.description,
                          });
                const isFreeDemo = Boolean(row.is_free_demo);
                return {
                    id: String(row.id),
                    series_id: String(row.series_id ?? trimmedSeriesId),
                    name: String(row.name ?? 'Upcoming Test'),
                    description: row.description ?? null,
                    test_type: normalizeMockTestType(row.test_type),
                    attempt_mode: normalizeMockTestAttemptMode(row.attempt_mode),
                    learning_timer_mode: learningPolicy.mode,
                    learning_question_time_seconds: learningPolicy.secondsPerQuestion,
                    display_order: Number(row.display_order ?? 0),
                    duration_minutes: Number(row.duration_minutes ?? 0),
                    total_marks: Number(row.total_marks ?? 0),
                    passing_marks: Number(row.passing_marks ?? 0),
                    negative_marks: Number(row.negative_marks ?? 0),
                    question_ids: [],
                    question_count: Math.max(0, Number(row.question_count ?? 0)),
                    is_published: true,
                    is_free_demo: isFreeDemo,
                    release_date: row.release_date ?? null,
                    expiry_date: row.expiry_date ?? null,
                    is_upcoming_locked: true,
                    shift_slot: explicitShiftSlot ?? inferredShift?.slot ?? null,
                    shift_timing: explicitShiftTiming ?? inferredShift?.timing ?? null,
                    track_key:
                        typeof row.track_key === 'string' && row.track_key.trim()
                            ? row.track_key.trim().toLowerCase()
                            : null,
                    schedule_day:
                        row.schedule_day !== null &&
                        row.schedule_day !== undefined &&
                        Number.isFinite(Number(row.schedule_day))
                            ? Number(row.schedule_day)
                            : null,
                    series_name: '',
                    series_is_premium: false,
                    category_id: null,
                    category_name: '',
                    is_full_length: false,
                    is_free: isFreeDemo,
                    is_attempted: false,
                };
            });
    } catch {
        return [];
    }
};
