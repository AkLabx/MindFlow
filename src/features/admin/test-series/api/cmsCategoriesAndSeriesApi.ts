import { supabase } from '@/lib/supabase';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import {
    isMockCacheFresh,
    normalizeIncludedSeriesIds,
    normalizeSeriesDefaultAttemptMode,
    sanitizeTargetRoute,
    type MockTestAttemptMode,
} from '@/features/mock-tests/api/mockTestsApi';
import {
    normalizeLearningTimerPolicy,
    resolveValidatedLearningTimerDbFields,
    type LearningTimerMode,
} from '@/features/mock-tests/utils/learningTimerPolicy';
import {
    ADMIN_CMS_ALL_SCOPE_KEY,
    ADMIN_CMS_CATEGORIES_IDB_PREFIX,
    ADMIN_CMS_CATEGORIES_STORAGE_PREFIX,
    ADMIN_CMS_SERIES_IDB_PREFIX,
    ADMIN_CMS_SERIES_STORAGE_PREFIX,
    ADMIN_CMS_STALE_TIME_MS,
    SERIES_SELECT_QUERY,
    invalidateAdminCmsCatalogCaches,
    memoryAdminCategoriesCache,
    memoryAdminSeriesCache,
    normalizeCmsScopeKey,
    readAdminCmsListIdb,
    readAdminCmsListSync,
    writeAdminCmsListCache,
} from './cmsCacheAndConstants';

// EXAM CATEGORIES

export const fetchExamCategories = async (options?: { forceRefresh?: boolean }) => {
    if (!options?.forceRefresh) {
        const syncCached = readAdminCmsListSync(
            memoryAdminCategoriesCache,
            ADMIN_CMS_ALL_SCOPE_KEY,
            ADMIN_CMS_CATEGORIES_STORAGE_PREFIX
        );
        if (syncCached && isMockCacheFresh(syncCached.fetchedAt, ADMIN_CMS_STALE_TIME_MS)) {
            return [...syncCached.items];
        }

        const idbCached = await readAdminCmsListIdb(
            memoryAdminCategoriesCache,
            ADMIN_CMS_ALL_SCOPE_KEY,
            ADMIN_CMS_CATEGORIES_STORAGE_PREFIX,
            ADMIN_CMS_CATEGORIES_IDB_PREFIX
        );
        if (idbCached && isMockCacheFresh(idbCached.fetchedAt, ADMIN_CMS_STALE_TIME_MS)) {
            return [...idbCached.items];
        }
    }

    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.CATEGORIES)
        .select('*')
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: false });

    if (error) throw error;
    const rows = Array.isArray(data) ? data : [];
    writeAdminCmsListCache(
        memoryAdminCategoriesCache,
        ADMIN_CMS_ALL_SCOPE_KEY,
        ADMIN_CMS_CATEGORIES_STORAGE_PREFIX,
        ADMIN_CMS_CATEGORIES_IDB_PREFIX,
        rows
    );
    return rows;
};

export const createExamCategory = async (payload: {
    name: string;
    description?: string;
    image_url?: string | null;
    is_active?: boolean;
    display_order?: number;
}) => {
    const { image_url, ...restPayload } = payload;
    const dbInsertPayload: Record<string, any> = { ...restPayload };
    if (image_url !== undefined) {
        dbInsertPayload.image_url = sanitizeSeriesThumbnailUrl(image_url);
    }

    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.CATEGORIES)
        .insert([dbInsertPayload])
        .select()
        .single();

    if (error) throw error;
    invalidateAdminCmsCatalogCaches({ includeAnalytics: true });
    return data;
};

export const updateExamCategory = async (id: string, payload: any) => {
    const { image_url, ...restPayload } = payload ?? {};
    const dbUpdatePayload: Record<string, any> = { ...restPayload };
    if (Object.prototype.hasOwnProperty.call(payload ?? {}, 'image_url')) {
        dbUpdatePayload.image_url = sanitizeSeriesThumbnailUrl(image_url);
    }

    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.CATEGORIES)
        .update(dbUpdatePayload)
        .eq('id', id)
        .select()
        .single();

    if (error) throw error;
    invalidateAdminCmsCatalogCaches({ includeAnalytics: true });
    return data;
};

export const deleteExamCategory = async (id: string) => {
    const { error } = await supabase
        .from(DB_TABLES.MOCK.CATEGORIES)
        .delete()
        .eq('id', id);

    if (error) throw error;
    invalidateAdminCmsCatalogCaches({ includeAnalytics: true });
};

// TEST SERIES

const fetchAdminBundleItemsMap = async (
    bundleSeriesIds: string[]
): Promise<Record<string, string[]>> => {
    if (!bundleSeriesIds.length) return {};
    try {
        const { data, error } = await supabase
            .from(DB_TABLES.MOCK.BUNDLE_ITEMS)
            .select('bundle_series_id, child_series_id, display_order')
            .in('bundle_series_id', bundleSeriesIds)
            .order('display_order', { ascending: true });

        if (error || !Array.isArray(data)) return {};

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

const hydrateAdminSeriesRows = async (rows: any[]): Promise<any[]> => {
    const bundleIds = rows
        .filter((row) => row?.course_type === 'bundle' && row?.id)
        .map((row) => String(row.id).trim())
        .filter(Boolean);

    const bundleMap = await fetchAdminBundleItemsMap(bundleIds);

    return rows.map((row) => {
        const id = String(row?.id ?? '').trim();
        const hydratedBundleIds =
            id && bundleMap[id] !== undefined
                ? bundleMap[id]
                : normalizeIncludedSeriesIds(row);
        return {
            ...row,
            target_route: sanitizeTargetRoute(row?.target_route),
            included_series_ids: hydratedBundleIds,
        };
    });
};

const validateAndNormalizeTargetRoute = (raw: unknown): string | null => {
    if (raw === null || raw === undefined) return null;
    const trimmed = String(raw).trim();
    if (!trimmed) return null;
    if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
        throw new Error('Target App Route must start with "/" and cannot start with "//".');
    }
    return trimmed;
};

const normalizeBundleChildIds = (bundleSeriesId: string, rawIds: unknown): string[] => {
    if (!Array.isArray(rawIds)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const rawId of rawIds) {
        const clean = typeof rawId === 'string' ? rawId.trim() : '';
        if (!clean || clean === bundleSeriesId || seen.has(clean)) continue;
        seen.add(clean);
        out.push(clean);
    }
    return out;
};

const syncBundleItems = async (
    bundleSeriesId: string,
    courseType: string | undefined,
    includedSeriesIds: unknown,
    options?: { clearIfNonBundle?: boolean }
): Promise<string[]> => {
    if (courseType === 'bundle') {
        const cleanIds = normalizeBundleChildIds(bundleSeriesId, includedSeriesIds);
        const { error: deleteError } = await supabase
            .from(DB_TABLES.MOCK.BUNDLE_ITEMS)
            .delete()
            .eq('bundle_series_id', bundleSeriesId);
        if (deleteError) throw deleteError;

        if (cleanIds.length > 0) {
            const rowsToInsert = cleanIds.map((childId, idx) => ({
                bundle_series_id: bundleSeriesId,
                child_series_id: childId,
                display_order: idx,
            }));
            const { error: insertError } = await supabase
                .from(DB_TABLES.MOCK.BUNDLE_ITEMS)
                .insert(rowsToInsert);
            if (insertError) throw insertError;
        }
        return cleanIds;
    }

    if (options?.clearIfNonBundle && courseType !== undefined) {
        const { error: deleteError } = await supabase
            .from(DB_TABLES.MOCK.BUNDLE_ITEMS)
            .delete()
            .eq('bundle_series_id', bundleSeriesId);
        if (deleteError) throw deleteError;
    }

    return [];
};

export const fetchTestSeries = async (
    categoryId?: string,
    options?: { forceRefresh?: boolean }
) => {
    const trimmedCategoryId = typeof categoryId === 'string' ? categoryId.trim() : '';
    const scopeKey = normalizeCmsScopeKey(trimmedCategoryId);

    if (!options?.forceRefresh) {
        const syncCached = readAdminCmsListSync(
            memoryAdminSeriesCache,
            scopeKey,
            ADMIN_CMS_SERIES_STORAGE_PREFIX
        );
        if (syncCached && isMockCacheFresh(syncCached.fetchedAt, ADMIN_CMS_STALE_TIME_MS)) {
            return [...syncCached.items];
        }

        const idbCached = await readAdminCmsListIdb(
            memoryAdminSeriesCache,
            scopeKey,
            ADMIN_CMS_SERIES_STORAGE_PREFIX,
            ADMIN_CMS_SERIES_IDB_PREFIX
        );
        if (idbCached && isMockCacheFresh(idbCached.fetchedAt, ADMIN_CMS_STALE_TIME_MS)) {
            return [...idbCached.items];
        }
    }

    let query = supabase
        .from(DB_TABLES.MOCK.SERIES)
        .select(SERIES_SELECT_QUERY)
        .order('created_at', { ascending: false });

    if (trimmedCategoryId) {
        query = query.eq('category_id', trimmedCategoryId);
    }

    const { data, error } = await query;
    if (error) throw error;
    const rawRows = Array.isArray(data) ? data : [];
    const rows = await hydrateAdminSeriesRows(rawRows);
    writeAdminCmsListCache(
        memoryAdminSeriesCache,
        scopeKey,
        ADMIN_CMS_SERIES_STORAGE_PREFIX,
        ADMIN_CMS_SERIES_IDB_PREFIX,
        rows
    );
    return rows;
};

export const SERIES_COVER_CLOUDINARY_FOLDER = 'mindflow/mock-series' as const;
export const SERIES_COVER_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const SERIES_COVER_ALLOWED_MIME_TYPES = new Set([
    'image/webp',
    'image/jpeg',
    'image/png',
]);
const SERIES_COVER_ALLOWED_EXTENSIONS = /\.(webp|jpe?g|png)$/i;

/**
 * Validates a Mock Test Series cover image file before Cloudinary upload.
 * Enforces <= 2 MB and .webp / .jpg / .jpeg / .png formats.
 */
export const validateSeriesCoverFile = (file: File | null | undefined): string | null => {
    if (!file) return 'Please choose an image file.';
    const mimeOk = file.type ? SERIES_COVER_ALLOWED_MIME_TYPES.has(file.type.toLowerCase()) : false;
    const extOk = SERIES_COVER_ALLOWED_EXTENSIONS.test(file.name || '');
    if (!mimeOk && !extOk) {
        return 'Only WebP, JPG, and PNG images are supported.';
    }
    if (file.type && !mimeOk) {
        return 'Only WebP, JPG, and PNG images are supported.';
    }
    if (file.size > SERIES_COVER_MAX_BYTES) {
        return 'Cover image must be 2 MB or smaller (recommended 1280×720 16:9).';
    }
    return null;
};

/**
 * Injects Cloudinary `f_auto,q_auto,w_800` optimization into `res.cloudinary.com`
 * delivery URLs without duplicating existing transformations.
 */
export const optimizeSeriesCoverUrl = (rawUrl: string): string => {
    const trimmed = rawUrl.trim();
    if (!trimmed) return '';
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            return '';
        }
        if (parsed.hostname.endsWith('res.cloudinary.com')) {
            const uploadMarker = '/upload/';
            const idx = parsed.pathname.indexOf(uploadMarker);
            if (idx !== -1) {
                const afterUpload = parsed.pathname.slice(idx + uploadMarker.length);
                if (!afterUpload.startsWith('f_auto,q_auto,w_800/')) {
                    parsed.pathname = `${parsed.pathname.slice(0, idx + uploadMarker.length)}f_auto,q_auto,w_800/${afterUpload}`;
                }
            }
        }
        return parsed.toString();
    } catch {
        return '';
    }
};

export const sanitizeSeriesThumbnailUrl = (raw: unknown): string | null => {
    if (raw === null || raw === undefined) return null;
    const trimmed = String(raw).trim();
    if (!trimmed) return null;
    const optimized = optimizeSeriesCoverUrl(trimmed);
    if (!optimized) {
        throw new Error('Cover image URL must be a valid HTTP(S) image URL.');
    }
    return optimized;
};

export const createTestSeries = async (payload: {
    category_id: string;
    name: string;
    slug: string;
    description?: string;
    thumbnail_url?: string | null;
    series_type?: 'MOCK' | 'PYQ';
    default_attempt_mode?: MockTestAttemptMode;
    default_learning_timer_mode?: LearningTimerMode;
    default_learning_question_time_seconds?: number | null;
    is_premium?: boolean;
    is_published?: boolean;
    price_inr?: number;
    mrp_inr?: number | null;
    validity_days?: number;
    free_demo_count?: number;
    course_type?: 'mock_series' | 'bundle' | 'video' | 'pdf';
    target_route?: string | null;
    included_series_ids?: string[];
}) => {
    const { included_series_ids, target_route, thumbnail_url, ...seriesPayload } = payload;
    const courseType = seriesPayload.course_type ?? 'mock_series';
    const dbInsertPayload: Record<string, any> = { ...seriesPayload };

    if (thumbnail_url !== undefined) {
        dbInsertPayload.thumbnail_url = sanitizeSeriesThumbnailUrl(thumbnail_url);
    }

    if (seriesPayload.default_attempt_mode !== undefined) {
        dbInsertPayload.default_attempt_mode = normalizeSeriesDefaultAttemptMode(
            seriesPayload.default_attempt_mode
        );
    }

    const effectiveInsertAttemptMode =
        dbInsertPayload.default_attempt_mode !== undefined
            ? dbInsertPayload.default_attempt_mode
            : 'both';

    if (
        seriesPayload.default_learning_timer_mode !== undefined ||
        seriesPayload.default_learning_question_time_seconds !== undefined
    ) {
        const resolved = resolveValidatedLearningTimerDbFields({
            attemptMode: effectiveInsertAttemptMode,
            rawTimerMode: seriesPayload.default_learning_timer_mode,
            rawSeconds: seriesPayload.default_learning_question_time_seconds,
            errorMessage:
                'Default Learning Mode per-question timer must be between 0.25 mins (15s) and 30 mins (1800s).',
        });
        dbInsertPayload.default_learning_timer_mode = resolved.mode;
        dbInsertPayload.default_learning_question_time_seconds = resolved.secondsPerQuestion;
    }

    if (courseType === 'video' || courseType === 'pdf') {
        dbInsertPayload.target_route = validateAndNormalizeTargetRoute(target_route);
    } else if (target_route !== undefined) {
        validateAndNormalizeTargetRoute(target_route);
        dbInsertPayload.target_route = null;
    }

    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.SERIES)
        .insert([dbInsertPayload])
        .select(SERIES_SELECT_QUERY)
        .single();

    if (error) throw error;

    const syncedIds = data?.id
        ? await syncBundleItems(String(data.id), courseType, included_series_ids)
        : [];

    invalidateAdminCmsCatalogCaches({ seriesId: data?.id, includeAnalytics: true });
    return {
        ...data,
        target_route: sanitizeTargetRoute(data?.target_route),
        included_series_ids: syncedIds,
    };
};

export const updateTestSeries = async (id: string, payload: any) => {
    const {
        included_series_ids,
        target_route,
        thumbnail_url,
        apply_mode_to_existing_tests,
        ...seriesPayload
    } = payload ?? {};
    const dbUpdatePayload: Record<string, any> = { ...seriesPayload };
    const hasTargetRoute = Object.prototype.hasOwnProperty.call(payload ?? {}, 'target_route');
    const hasThumbnailUrl = Object.prototype.hasOwnProperty.call(payload ?? {}, 'thumbnail_url');

    if (seriesPayload.default_attempt_mode !== undefined) {
        dbUpdatePayload.default_attempt_mode = normalizeSeriesDefaultAttemptMode(
            seriesPayload.default_attempt_mode
        );
    }

    if (
        seriesPayload.default_learning_timer_mode !== undefined ||
        seriesPayload.default_learning_question_time_seconds !== undefined
    ) {
        const resolved = resolveValidatedLearningTimerDbFields({
            attemptMode: dbUpdatePayload.default_attempt_mode,
            rawTimerMode: seriesPayload.default_learning_timer_mode,
            rawSeconds: seriesPayload.default_learning_question_time_seconds,
            errorMessage:
                'Default Learning Mode per-question timer must be between 0.25 mins (15s) and 30 mins (1800s).',
        });
        dbUpdatePayload.default_learning_timer_mode = resolved.mode;
        dbUpdatePayload.default_learning_question_time_seconds = resolved.secondsPerQuestion;
    }

    if (hasThumbnailUrl) {
        dbUpdatePayload.thumbnail_url = sanitizeSeriesThumbnailUrl(thumbnail_url);
    }

    if (
        seriesPayload.course_type === 'mock_series' ||
        seriesPayload.course_type === 'bundle'
    ) {
        if (hasTargetRoute) {
            validateAndNormalizeTargetRoute(target_route);
        }
        dbUpdatePayload.target_route = null;
    } else if (hasTargetRoute) {
        dbUpdatePayload.target_route = validateAndNormalizeTargetRoute(target_route);
    }

    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.SERIES)
        .update(dbUpdatePayload)
        .eq('id', id)
        .select(SERIES_SELECT_QUERY)
        .single();

    if (error) throw error;

    const effectiveCourseType = seriesPayload.course_type ?? data?.course_type;
    let syncedIds: string[] = [];
    if (
        seriesPayload.course_type === 'bundle' ||
        (effectiveCourseType === 'bundle' && included_series_ids !== undefined)
    ) {
        syncedIds = await syncBundleItems(id, 'bundle', included_series_ids ?? []);
    } else if (seriesPayload.course_type !== undefined && seriesPayload.course_type !== 'bundle') {
        syncedIds = await syncBundleItems(id, seriesPayload.course_type, [], {
            clearIfNonBundle: true,
        });
    } else {
        syncedIds = normalizeIncludedSeriesIds(data);
    }

    invalidateAdminCmsCatalogCaches({ seriesId: id, includeAnalytics: true });
    if (apply_mode_to_existing_tests === true && id) {
        const appliedMode = normalizeSeriesDefaultAttemptMode(
            dbUpdatePayload.default_attempt_mode ?? data?.default_attempt_mode
        );
        const rpcParams: Record<string, any> = {
            p_series_id: id,
            p_attempt_mode: appliedMode,
        };
        if (
            seriesPayload.default_learning_timer_mode !== undefined ||
            seriesPayload.default_learning_question_time_seconds !== undefined
        ) {
            const appliedTimerPolicy = normalizeLearningTimerPolicy(
                {
                    attempt_mode: appliedMode,
                    default_learning_timer_mode:
                        dbUpdatePayload.default_learning_timer_mode ??
                        data?.default_learning_timer_mode,
                    default_learning_question_time_seconds:
                        dbUpdatePayload.default_learning_question_time_seconds ??
                        data?.default_learning_question_time_seconds,
                },
                { fromSeriesDefaults: true }
            );
            rpcParams.p_learning_timer_mode = appliedTimerPolicy.mode;
            rpcParams.p_learning_question_time_seconds = appliedTimerPolicy.secondsPerQuestion;
        }
        const { error: applyModeError } = await supabase.rpc(
            DB_RPCS.APPLY_SERIES_ATTEMPT_MODE_TO_TESTS,
            rpcParams
        );
        if (applyModeError) throw applyModeError;
        invalidateAdminCmsCatalogCaches({ seriesId: id, includeAnalytics: true });
    }
    return {
        ...data,
        target_route: sanitizeTargetRoute(data?.target_route),
        included_series_ids: syncedIds,
    };
};

export const deleteTestSeries = async (id: string) => {
    const { error } = await supabase
        .from(DB_TABLES.MOCK.SERIES)
        .delete()
        .eq('id', id);

    if (error) throw error;
    invalidateAdminCmsCatalogCaches({ seriesId: id, includeAnalytics: true });
};
