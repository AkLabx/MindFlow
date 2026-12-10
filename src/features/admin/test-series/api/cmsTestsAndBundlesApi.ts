import { supabase } from '@/lib/supabase';
import { DB_TABLES } from '@/config/dbTables';
import { isMockCacheFresh, normalizeMockTestAttemptMode } from '@/features/mock-tests/api/mockTestsApi';
import {
    LEARNING_TIMER_MAX_SECONDS,
    LEARNING_TIMER_MIN_SECONDS,
    normalizeLearningTimerMode,
    normalizeLearningTimerPolicy,
    resolveValidatedLearningTimerDbFields,
} from '@/features/mock-tests/utils/learningTimerPolicy';
import { normalizeShiftSlot } from '@/features/mock-tests/utils/shiftMetadata';
import { normalizeMockTestSections } from '@/features/mock-tests/utils/testBlueprint';
import {
    ADMIN_CMS_STALE_TIME_MS,
    ADMIN_CMS_TESTS_IDB_PREFIX,
    ADMIN_CMS_TESTS_STORAGE_PREFIX,
    QUESTION_ID_CHUNK_SIZE,
    TEST_SELECT_QUERY,
    TestMutationPayload,
    invalidateAdminCmsCatalogCaches,
    memoryAdminTestsCache,
    normalizeCmsScopeKey,
    readAdminCmsListIdb,
    readAdminCmsListSync,
    writeAdminCmsListCache,
} from './cmsCacheAndConstants';

export const fetchTests = async (
    seriesId?: string,
    options?: { forceRefresh?: boolean }
) => {
    const trimmedSeriesId = typeof seriesId === 'string' ? seriesId.trim() : '';
    const scopeKey = normalizeCmsScopeKey(trimmedSeriesId);

    if (!options?.forceRefresh) {
        const syncCached = readAdminCmsListSync(
            memoryAdminTestsCache,
            scopeKey,
            ADMIN_CMS_TESTS_STORAGE_PREFIX
        );
        if (syncCached && isMockCacheFresh(syncCached.fetchedAt, ADMIN_CMS_STALE_TIME_MS)) {
            return [...syncCached.items];
        }

        const idbCached = await readAdminCmsListIdb(
            memoryAdminTestsCache,
            scopeKey,
            ADMIN_CMS_TESTS_STORAGE_PREFIX,
            ADMIN_CMS_TESTS_IDB_PREFIX
        );
        if (idbCached && isMockCacheFresh(idbCached.fetchedAt, ADMIN_CMS_STALE_TIME_MS)) {
            return [...idbCached.items];
        }
    }

    let query = supabase
        .from(DB_TABLES.MOCK.TESTS)
        .select(TEST_SELECT_QUERY)
        .order('display_order', { ascending: true })
        .order('created_at', { ascending: false });

    if (trimmedSeriesId) {
        query = query.eq('series_id', trimmedSeriesId);
    }

    const { data, error } = await query;
    if (error) throw error;
    const rows = Array.isArray(data) ? data : [];
    writeAdminCmsListCache(
        memoryAdminTestsCache,
        scopeKey,
        ADMIN_CMS_TESTS_STORAGE_PREFIX,
        ADMIN_CMS_TESTS_IDB_PREFIX,
        rows
    );
    return rows;
};

export const fetchTestById = async (id: string) => {
    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.TESTS)
        .select(TEST_SELECT_QUERY)
        .eq('id', id)
        .single();

    if (error) throw error;
    return data;
};

const normalizeTestShiftFields = <T extends Partial<TestMutationPayload>>(payload: T): T => {
    const next: Record<string, any> = { ...payload };
    if (Object.prototype.hasOwnProperty.call(payload, 'shift_slot')) {
        next.shift_slot = normalizeShiftSlot(payload.shift_slot);
    }
    if (Object.prototype.hasOwnProperty.call(payload, 'shift_timing')) {
        next.shift_timing =
            typeof payload.shift_timing === 'string' && payload.shift_timing.trim()
                ? payload.shift_timing.trim()
                : null;
    }
    if (Object.prototype.hasOwnProperty.call(payload, 'attempt_mode')) {
        next.attempt_mode = normalizeMockTestAttemptMode(payload.attempt_mode);
    }

    const hasExplicitAttemptMode = Object.prototype.hasOwnProperty.call(payload, 'attempt_mode');
    const resolvedAttemptMode = hasExplicitAttemptMode
        ? normalizeMockTestAttemptMode(payload.attempt_mode)
        : null;
    const hasLearningTimerFields =
        Object.prototype.hasOwnProperty.call(payload, 'learning_timer_mode') ||
        Object.prototype.hasOwnProperty.call(payload, 'learning_question_time_seconds');

    if (resolvedAttemptMode === 'mock_only' || hasLearningTimerFields) {
        const resolved = resolveValidatedLearningTimerDbFields({
            attemptMode: resolvedAttemptMode,
            rawTimerMode: payload.learning_timer_mode,
            rawSeconds: payload.learning_question_time_seconds,
        });
        next.learning_timer_mode = resolved.mode;
        next.learning_question_time_seconds = resolved.secondsPerQuestion;
    }

    return next as T;
};

/**
 * Validates whether a mock test meets all publish readiness rules matching AdminTestBuilderPage.
 */
export const validateTestForPublish = (test: any): { canPublish: boolean; reasons: string[] } => {
    const reasons: string[] = [];

    if (!String(test?.name ?? '').trim()) {
        reasons.push('Test name is required before publishing.');
    }

    if (!test?.series_id) {
        reasons.push('Assign a Test Series before publishing.');
    }

    const qIds = Array.isArray(test?.question_ids) ? test.question_ids : [];
    if (qIds.length === 0) {
        reasons.push('Add at least one question before publishing.');
    } else {
        if (qIds.some((id: unknown) => typeof id !== 'string' || !id.trim())) {
            reasons.push('All question IDs must be valid non-empty strings.');
        }
        const trimmedIds = qIds.map((id: unknown) => (typeof id === 'string' ? id.trim() : ''));
        if (new Set(trimmedIds).size < trimmedIds.length) {
            reasons.push('Remove duplicate questions before publishing.');
        }
    }

    const attemptMode = normalizeMockTestAttemptMode(test?.attempt_mode);
    const isInstantOnly = attemptMode === 'instant_only';
    const rawDuration = test?.duration_minutes;
    const duration =
        isInstantOnly && (rawDuration === null || rawDuration === undefined || rawDuration === '')
            ? 0
            : Number(rawDuration);
    if (isInstantOnly) {
        if (!Number.isFinite(duration) || !Number.isInteger(duration) || duration < 0) {
            reasons.push('Duration must be 0 or a whole number of minutes.');
        }
    } else if (!Number.isFinite(duration) || !Number.isInteger(duration) || duration <= 0) {
        reasons.push('Duration must be a whole number greater than 0 minutes.');
    }

    if (attemptMode === 'instant_only' || attemptMode === 'both') {
        const learningMode = normalizeLearningTimerMode(test?.learning_timer_mode);
        if (learningMode === 'per_question') {
            const rawSeconds = Number(test?.learning_question_time_seconds);
            if (
                !Number.isFinite(rawSeconds) ||
                !Number.isInteger(rawSeconds) ||
                rawSeconds < LEARNING_TIMER_MIN_SECONDS ||
                rawSeconds > LEARNING_TIMER_MAX_SECONDS
            ) {
                reasons.push(
                    'Learning Mode per-question timer must be between 0.25 mins (15s) and 30 mins (1800s).'
                );
            }
        }
    }

    const totalMarks = Number(test?.total_marks);
    if (!Number.isFinite(totalMarks) || totalMarks <= 0) {
        reasons.push('Total marks must be greater than 0.');
    }

    const passingMarks = Number(test?.passing_marks ?? 0);
    if (
        !Number.isFinite(passingMarks) ||
        passingMarks < 0 ||
        (Number.isFinite(totalMarks) && passingMarks > totalMarks)
    ) {
        reasons.push('Passing marks must be between 0 and Total Marks.');
    }

    const negativeMarks = Number(test?.negative_marks ?? 0);
    if (!Number.isFinite(negativeMarks) || negativeMarks < 0) {
        reasons.push('Negative marks must be 0 or greater.');
    }

    const rel = test?.release_date ? new Date(test.release_date) : null;
    const exp = test?.expiry_date ? new Date(test.expiry_date) : null;
    if (rel && Number.isNaN(rel.getTime())) {
        reasons.push('Release date is invalid.');
    }
    if (exp && Number.isNaN(exp.getTime())) {
        reasons.push('Expiry date is invalid.');
    }
    if (rel && exp && !Number.isNaN(rel.getTime()) && !Number.isNaN(exp.getTime()) && exp <= rel) {
        reasons.push('Expiry date must be after Release date.');
    }

    return { canPublish: reasons.length === 0, reasons };
};

export const createTest = async (payload: TestMutationPayload) => {
    const normalizedPayload = normalizeTestShiftFields(payload);
    if (normalizedPayload.is_published === true) {
        const validation = validateTestForPublish(normalizedPayload);
        if (!validation.canPublish) {
            throw new Error(validation.reasons[0] || 'Test does not meet publish integrity requirements.');
        }
    }

    if (normalizedPayload.sections !== undefined) {
        (normalizedPayload as any).sections = normalizeMockTestSections(normalizedPayload.sections);
    }
    if (normalizedPayload.scoring_mode === 'qualifying_plus_merit') {
        normalizedPayload.scoring_mode = 'qualifying_plus_merit';
    } else if (normalizedPayload.scoring_mode !== undefined) {
        normalizedPayload.scoring_mode = 'standard';
    }

    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.TESTS)
        .insert([normalizedPayload])
        .select(TEST_SELECT_QUERY)
        .single();

    if (error) throw error;
    invalidateAdminCmsCatalogCaches({
        testId: data?.id,
        seriesId: data?.series_id ?? normalizedPayload.series_id,
        includeAnalytics: true,
    });
    return data;
};

export const updateTest = async (id: string, payload: Partial<TestMutationPayload>) => {
    const normalizedPayload = normalizeTestShiftFields(payload);
    if (normalizedPayload.question_ids !== undefined) {
        if (
            normalizedPayload.is_published === true &&
            (!Array.isArray(normalizedPayload.question_ids) || normalizedPayload.question_ids.length === 0)
        ) {
            throw new Error('Add at least one question before publishing.');
        }
        if (Array.isArray(normalizedPayload.question_ids) && normalizedPayload.question_ids.length > 0) {
            if (normalizedPayload.question_ids.some((q) => typeof q !== 'string' || !q.trim())) {
                throw new Error('All question IDs must be valid non-empty strings.');
            }
            if (new Set(normalizedPayload.question_ids.map((q) => q.trim())).size < normalizedPayload.question_ids.length) {
                throw new Error('Remove duplicate questions before publishing.');
            }
        }
    }

    const rel = normalizedPayload.release_date ? new Date(normalizedPayload.release_date) : null;
    const exp = normalizedPayload.expiry_date ? new Date(normalizedPayload.expiry_date) : null;
    if (rel && Number.isNaN(rel.getTime())) {
        throw new Error('Release date is invalid.');
    }
    if (exp && Number.isNaN(exp.getTime())) {
        throw new Error('Expiry date is invalid.');
    }
    if (rel && exp && exp <= rel) {
        throw new Error('Expiry date must be after Release date.');
    }

    if (normalizedPayload.is_published === true) {
        if (normalizedPayload.name !== undefined && !String(normalizedPayload.name ?? '').trim()) {
            throw new Error('Test name is required before publishing.');
        }
        if (normalizedPayload.series_id !== undefined && !normalizedPayload.series_id) {
            throw new Error('Assign a Test Series before publishing.');
        }
        const updateIsInstantOnly =
            normalizedPayload.attempt_mode !== undefined &&
            normalizeMockTestAttemptMode(normalizedPayload.attempt_mode) === 'instant_only';
        if (normalizedPayload.duration_minutes !== undefined) {
            const duration = Number(normalizedPayload.duration_minutes);
            if (updateIsInstantOnly) {
                if (!Number.isFinite(duration) || !Number.isInteger(duration) || duration < 0) {
                    throw new Error('Duration must be 0 or a whole number of minutes.');
                }
            } else if (!Number.isFinite(duration) || !Number.isInteger(duration) || duration <= 0) {
                throw new Error('Duration must be a whole number greater than 0 minutes.');
            }
        }
        if (normalizedPayload.total_marks !== undefined) {
            const totalMarks = Number(normalizedPayload.total_marks);
            if (!Number.isFinite(totalMarks) || totalMarks <= 0) {
                throw new Error('Total marks must be greater than 0.');
            }
        }
        if (normalizedPayload.passing_marks !== undefined) {
            const passingMarks = Number(normalizedPayload.passing_marks);
            const totalMarks = normalizedPayload.total_marks !== undefined ? Number(normalizedPayload.total_marks) : undefined;
            if (
                !Number.isFinite(passingMarks) ||
                passingMarks < 0 ||
                (totalMarks !== undefined && Number.isFinite(totalMarks) && passingMarks > totalMarks)
            ) {
                throw new Error('Passing marks must be between 0 and Total Marks.');
            }
        }
        if (normalizedPayload.negative_marks !== undefined) {
            const negativeMarks = Number(normalizedPayload.negative_marks);
            if (!Number.isFinite(negativeMarks) || negativeMarks < 0) {
                throw new Error('Negative marks must be 0 or greater.');
            }
        }

        if (
            normalizedPayload.name !== undefined &&
            normalizedPayload.series_id !== undefined &&
            normalizedPayload.question_ids !== undefined &&
            normalizedPayload.duration_minutes !== undefined &&
            normalizedPayload.total_marks !== undefined
        ) {
            const validation = validateTestForPublish(normalizedPayload);
            if (!validation.canPublish) {
                throw new Error(validation.reasons[0] || 'Test does not meet publish integrity requirements.');
            }
        }
    }

    if (normalizedPayload.sections !== undefined) {
        (normalizedPayload as any).sections = normalizeMockTestSections(normalizedPayload.sections);
    }
    if (normalizedPayload.scoring_mode === 'qualifying_plus_merit') {
        normalizedPayload.scoring_mode = 'qualifying_plus_merit';
    } else if (normalizedPayload.scoring_mode !== undefined) {
        normalizedPayload.scoring_mode = 'standard';
    }

    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.TESTS)
        .update(normalizedPayload)
        .eq('id', id)
        .select(TEST_SELECT_QUERY)
        .single();

    if (error) throw error;
    invalidateAdminCmsCatalogCaches({
        testId: id,
        seriesId: data?.series_id ?? normalizedPayload.series_id,
        includeAnalytics: true,
    });
    return data;
};

export const deleteTest = async (id: string) => {
    const { error } = await supabase
        .from(DB_TABLES.MOCK.TESTS)
        .delete()
        .eq('id', id);

    if (error) throw error;
    invalidateAdminCmsCatalogCaches({ testId: id, includeAnalytics: true });
};

/**
 * Builds a collision-free cloned test name using `(Copy)` / `(Copy N)` suffixes.
 */
export const buildClonedTestName = (sourceName: string, existingNames?: string[]): string => {
    const trimmed = String(sourceName ?? '').trim() || 'Untitled Test';
    const copyMatch = trimmed.match(/\s+\(Copy(?:\s+(\d+))?\)$/i);
    const baseName = copyMatch
        ? trimmed.slice(0, copyMatch.index).trim() || 'Untitled Test'
        : trimmed;

    if (existingNames !== undefined) {
        const normalizedExisting = new Set(
            existingNames.map((n) => String(n ?? '').trim().toLowerCase()).filter(Boolean)
        );
        const firstCandidate = `${baseName} (Copy)`;
        if (!normalizedExisting.has(firstCandidate.toLowerCase())) {
            return firstCandidate;
        }
        let counter = 2;
        while (normalizedExisting.has(`${baseName} (Copy ${counter})`.toLowerCase())) {
            counter += 1;
        }
        return `${baseName} (Copy ${counter})`;
    }

    if (copyMatch) {
        const existingCopyNum = copyMatch[1] ? Number(copyMatch[1]) : null;
        return existingCopyNum !== null && Number.isFinite(existingCopyNum)
            ? `${baseName} (Copy ${existingCopyNum + 1})`
            : `${baseName} (Copy 2)`;
    }

    return `${baseName} (Copy)`;
};

/**
 * Clones an existing mock test as an unpublished Draft with a deduplicated `(Copy)` name.
 */
export const cloneTest = async (sourceTest: any, existingNames?: string[]) => {
    const questionIds = Array.isArray(sourceTest?.question_ids)
        ? [...sourceTest.question_ids]
        : [];

    const clonedShiftSlot = normalizeShiftSlot(sourceTest?.shift_slot);
    const clonedShiftTiming =
        typeof sourceTest?.shift_timing === 'string' && sourceTest.shift_timing.trim()
            ? sourceTest.shift_timing.trim()
            : null;

    const payload: TestMutationPayload = {
        series_id: sourceTest.series_id,
        name: buildClonedTestName(sourceTest?.name ?? '', existingNames),
        description: sourceTest?.description ?? '',
        test_type: sourceTest?.test_type === 'PYQ' ? 'PYQ' : 'MOCK',
        ...(sourceTest?.attempt_mode
            ? { attempt_mode: normalizeMockTestAttemptMode(sourceTest.attempt_mode) }
            : {}),
        ...(sourceTest?.learning_timer_mode !== undefined ||
        sourceTest?.learning_question_time_seconds !== undefined
            ? (() => {
                  const clonedPolicy = normalizeLearningTimerPolicy(sourceTest);
                  return {
                      learning_timer_mode: clonedPolicy.mode,
                      learning_question_time_seconds: clonedPolicy.secondsPerQuestion,
                  };
              })()
            : {}),
        ...(clonedShiftSlot !== null ? { shift_slot: clonedShiftSlot } : {}),
        ...(clonedShiftTiming !== null ? { shift_timing: clonedShiftTiming } : {}),
        duration_minutes: Number(sourceTest?.duration_minutes ?? 60),
        total_marks: Number(sourceTest?.total_marks ?? 0),
        passing_marks: Number(sourceTest?.passing_marks ?? 0),
        negative_marks: Number(sourceTest?.negative_marks ?? 0),
        ...(Array.isArray(sourceTest?.sections)
            ? { sections: normalizeMockTestSections(sourceTest.sections) }
            : {}),
        ...(sourceTest?.scoring_mode
            ? {
                  scoring_mode:
                      sourceTest.scoring_mode === 'qualifying_plus_merit'
                          ? 'qualifying_plus_merit'
                          : 'standard',
              }
            : {}),
        ...(sourceTest?.merit_total_marks !== undefined
            ? { merit_total_marks: sourceTest.merit_total_marks ?? null }
            : {}),
        question_ids: questionIds,
        is_published: false,
        display_order: (Number(sourceTest?.display_order) || 0) + 1,
        release_date: null,
        expiry_date: null,
    };

    return await createTest(payload);
};

export const validateQuestionIds = async (
    ids: string[],
    options?: { throwOnError?: boolean }
) => {
    if (!ids || ids.length === 0) return { valid: [], invalid: [] };

    const uniqueIds = Array.from(
        new Set(
            ids
                .map((id) => (typeof id === 'string' ? id.trim() : String(id ?? '').trim()))
                .filter(Boolean)
        )
    );
    if (uniqueIds.length === 0) return { valid: [], invalid: [] };

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const formatValidIds = uniqueIds.filter((id) => uuidRegex.test(id));

    if (formatValidIds.length === 0) {
        return { valid: [], invalid: uniqueIds };
    }

    if (options?.throwOnError && typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error('You appear to be offline. Connect to verify question bank availability.');
    }

    const existingIdSet = new Set<string>();
    for (let i = 0; i < formatValidIds.length; i += QUESTION_ID_CHUNK_SIZE) {
        const chunk = formatValidIds.slice(i, i + QUESTION_ID_CHUNK_SIZE);
        const { data, error } = await supabase
            .from(DB_TABLES.BANK.QUESTIONS)
            .select('id')
            .is('deleted_at', null)
            .in('id', chunk);

        if (error) {
            console.error('Error validating questions:', error);
            if (options?.throwOnError) {
                throw error;
            }
            return { valid: [], invalid: uniqueIds };
        }

        for (const row of data || []) {
            if (row?.id) existingIdSet.add(row.id);
        }
    }

    const valid = formatValidIds.filter((id) => existingIdSet.has(id));
    const invalid = uniqueIds.filter((id) => !existingIdSet.has(id));

    return { valid, invalid };
};
