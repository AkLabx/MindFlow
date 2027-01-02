import { supabase } from '@/lib/supabase';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import { db } from '@/lib/db';
import {
    MOCK_QUESTION_STATS_IDB_PREFIX,
    MOCK_QUESTION_STATS_STORAGE_PREFIX,
    MOCK_SOLUTION_FEEDBACK_IDB_PREFIX,
    MOCK_SOLUTION_FEEDBACK_STORAGE_PREFIX,
    MOCK_SWR_STALE_TIMES_MS,
    MockQuestionPeerStat,
    PreparedMockCompletedAttemptDetail,
    QuestionPaceCategory,
    UUID_CHUNK_SIZE,
    UUID_PATTERN,
    cachePreparedMockAttemptDetail,
    getCachedPreparedMockAttemptByIdSnapshot,
    isMockCacheFresh,
    memoryQuestionStatsCache,
    memorySolutionFeedbackCache,
    normalizeStudentAttemptMode,
    readPreparedMockAttemptByIdIndexedDBCache,
    readPreparedMockAttemptTimingIndexedDBCache,
    safeReadLocalStorage,
    safeWriteLocalStorage,
    sanitizeTimeSpentMap,
} from './mockCacheAndSync';

/**
 * Fetches a student's own completed mock test attempt including answers JSONB (`DEC-0017`).
 * Reads 0ms local snapshot first, then hydrates from Supabase if online.
 */
export const fetchPreparedMockAttemptById = async (
    testId: string,
    attemptId: string,
    userId: string
): Promise<PreparedMockCompletedAttemptDetail> => {
    const trimmedTestId = String(testId ?? '').trim();
    const trimmedAttemptId = String(attemptId ?? '').trim();
    const trimmedUserId = String(userId ?? '').trim();

    if (!trimmedAttemptId) {
        throw new Error('Attempt ID is required');
    }

    const syncSnapshot = getCachedPreparedMockAttemptByIdSnapshot(trimmedAttemptId);
    if (syncSnapshot && (!trimmedUserId || syncSnapshot.user_id === trimmedUserId)) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            return syncSnapshot;
        }
    }

    const idbSnapshot = await readPreparedMockAttemptByIdIndexedDBCache(trimmedAttemptId);
    if (idbSnapshot && (!trimmedUserId || idbSnapshot.user_id === trimmedUserId)) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            return idbSnapshot;
        }
    }

    let query = supabase
        .from(DB_TABLES.MOCK.ATTEMPTS)
        .select('id, test_id, user_id, start_time, end_time, time_taken_seconds, score, accuracy, status, attempt_mode, is_qualified, selected_language_track, section_results, answers, question_times, integrity_flagged, tab_switch_count, created_at')
        .eq('id', trimmedAttemptId);

    if (trimmedUserId) {
        query = query.eq('user_id', trimmedUserId);
    }
    if (trimmedTestId) {
        query = query.eq('test_id', trimmedTestId);
    }

    const { data, error } = await query.maybeSingle();

    if (error) {
        if (syncSnapshot) return syncSnapshot;
        if (idbSnapshot) return idbSnapshot;
        throw error;
    }

    if (!data) {
        if (syncSnapshot) return syncSnapshot;
        if (idbSnapshot) return idbSnapshot;
        throw new Error('Mock test attempt not found.');
    }

    const rawAnswers = data.answers && typeof data.answers === 'object' ? data.answers : {};
    const cleanAnswers: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawAnswers)) {
        if (k !== '__cbt_meta' && typeof v === 'string') {
            cleanAnswers[k] = v;
        }
    }

    const remoteTiming = sanitizeTimeSpentMap((data as any).question_times);
    const cachedTiming =
        (await readPreparedMockAttemptTimingIndexedDBCache(String(data.id))) ??
        syncSnapshot?.time_spent_by_question ??
        idbSnapshot?.time_spent_by_question ??
        null;
    const resolvedTiming = cachedTiming
        ? { ...(remoteTiming ?? {}), ...cachedTiming }
        : remoteTiming;

    const detail: PreparedMockCompletedAttemptDetail = {
        id: String(data.id),
        test_id: String(data.test_id),
        user_id: String(data.user_id),
        start_time: data.start_time ?? null,
        end_time: data.end_time ?? null,
        time_taken_seconds: data.time_taken_seconds !== null ? Number(data.time_taken_seconds) : null,
        score: Number(data.score ?? 0),
        accuracy: Number(data.accuracy ?? 0),
        status: (data.status as PreparedMockCompletedAttemptDetail['status']) || 'completed',
        attempt_mode: normalizeStudentAttemptMode((data as any).attempt_mode),
        is_qualified: typeof (data as any).is_qualified === 'boolean' ? (data as any).is_qualified : true,
        selected_language_track:
            typeof (data as any).selected_language_track === 'string' && (data as any).selected_language_track.trim()
                ? (data as any).selected_language_track.trim().toLowerCase()
                : null,
        section_results: Array.isArray((data as any).section_results) ? (data as any).section_results : null,
        answers: cleanAnswers,
        time_spent_by_question: resolvedTiming,
        pending_server_score: false,
        integrity_flagged: Boolean((data as any).integrity_flagged),
        tab_switch_count:
            Number.isFinite(Number((data as any).tab_switch_count))
                ? Math.max(0, Math.trunc(Number((data as any).tab_switch_count)))
                : 0,
        created_at: data.created_at ?? null,
    };

    cachePreparedMockAttemptDetail(detail);
    return detail;
};

export const isQuestionOvertime = (
    userSeconds: number | null | undefined,
    avgSeconds: number | null | undefined
): boolean => {
    const userVal = Number(userSeconds);
    const avgVal = Number(avgSeconds);
    if (
        userSeconds === null ||
        userSeconds === undefined ||
        avgSeconds === null ||
        avgSeconds === undefined
    ) {
        return false;
    }
    if (!Number.isFinite(userVal) || userVal <= 0) return false;
    if (!Number.isFinite(avgVal) || avgVal <= 0) return false;
    return userVal > avgVal;
};

/**
 * Resolves the compact stopwatch smiley pace indicator (`fast` | `slow` | `neutral`).
 * Returns `'neutral'` whenever the question is unanswered, user time is missing/zero,
 * or the peer average baseline (`avgSeconds`) is unavailable (`null`/`undefined`/<=0).
 */
export const resolvePaceSmileyStatus = (params: {
    userSeconds?: number | null;
    avgSeconds?: number | null;
    isAnswered: boolean;
}): 'fast' | 'slow' | 'neutral' => {
    if (!params.isAnswered) return 'neutral';
    const userVal = Number(params.userSeconds);
    const avgVal = Number(params.avgSeconds);
    if (
        params.userSeconds === null ||
        params.userSeconds === undefined ||
        params.avgSeconds === null ||
        params.avgSeconds === undefined
    ) {
        return 'neutral';
    }
    if (!Number.isFinite(userVal) || userVal <= 0) return 'neutral';
    if (!Number.isFinite(avgVal) || avgVal <= 0) return 'neutral';
    return userVal > avgVal ? 'slow' : 'fast';
};

export const classifyQuestionPace = (params: {
    selectedAnswer?: string | null;
    correctAnswer?: string | null;
    userSeconds?: number | null;
    avgSeconds?: number | null;
    isCorrectOverride?: boolean;
    isDeleted?: boolean;
}): QuestionPaceCategory => {
    if (params.isDeleted) return 'unmeasured';
    const selected = String(params.selectedAnswer ?? '').trim();
    if (!selected) return 'unattempted';
    // UX-20: Never label untimed/baseline-missing attempts as "Rushed & Wrong" or "Fast & Accurate".
    const userVal = Number(params.userSeconds);
    const avgVal = Number(params.avgSeconds);
    if (
        params.userSeconds === null ||
        params.userSeconds === undefined ||
        params.avgSeconds === null ||
        params.avgSeconds === undefined ||
        !Number.isFinite(userVal) ||
        userVal <= 0 ||
        !Number.isFinite(avgVal) ||
        avgVal <= 0
    ) {
        return 'unmeasured';
    }
    const isCorrect =
        typeof params.isCorrectOverride === 'boolean'
            ? params.isCorrectOverride
            : selected.toLowerCase() === String(params.correctAnswer ?? '').trim().toLowerCase();
    const overtime = userVal > avgVal;
    if (isCorrect) return overtime ? 'slow_correct' : 'fast_correct';
    return overtime ? 'slow_wrong' : 'fast_wrong';
};

const normalizePeerStatMap = (raw: unknown): Record<string, MockQuestionPeerStat> => {
    const out: Record<string, MockQuestionPeerStat> = {};
    if (!raw) return out;
    const rows = Array.isArray(raw)
        ? raw
        : typeof raw === 'object'
          ? Object.values(raw as Record<string, any>)
          : [];

    for (const row of rows) {
        if (!row || typeof row !== 'object') continue;
        const qId = String(row.question_id ?? '').trim();
        if (!qId) continue;
        const totalParticipants = Math.max(0, Math.trunc(Number(row.total_participants ?? 0)));
        const answeredCount = Math.max(0, Math.trunc(Number(row.answered_count ?? 0)));
        const correctCount = Math.max(0, Math.trunc(Number(row.correct_count ?? 0)));
        const correctPctRaw = Number(row.correct_percentage ?? 0);
        const correctPct = Number.isFinite(correctPctRaw)
            ? Math.min(100, Math.max(0, Math.round(correctPctRaw)))
            : 0;
        const avgRaw =
            row.avg_time_seconds !== null && row.avg_time_seconds !== undefined
                ? Number(row.avg_time_seconds)
                : null;
        const avgTimeSeconds =
            avgRaw !== null && Number.isFinite(avgRaw) && avgRaw >= 0
                ? Math.round(avgRaw)
                : null;
        out[qId] = {
            question_id: qId,
            total_participants: totalParticipants,
            answered_count: answeredCount,
            correct_count: correctCount,
            correct_percentage: correctPct,
            avg_time_seconds: avgTimeSeconds,
        };
    }
    return out;
};

export const getCachedMockTestQuestionStatsSnapshot = (
    testId?: string | null
): Record<string, MockQuestionPeerStat> | null => {
    const trimmedTestId = String(testId ?? '').trim();
    if (!trimmedTestId) return null;

    const mem = memoryQuestionStatsCache.get(trimmedTestId);
    if (mem?.statsByQuestionId) return mem.statsByQuestionId;

    const stored = safeReadLocalStorage<{
        statsByQuestionId?: Record<string, MockQuestionPeerStat>;
        fetchedAt?: number;
    }>(`${MOCK_QUESTION_STATS_STORAGE_PREFIX}${trimmedTestId}`);
    if (stored?.statsByQuestionId && typeof stored.statsByQuestionId === 'object') {
        const normalized = normalizePeerStatMap(stored.statsByQuestionId);
        memoryQuestionStatsCache.set(trimmedTestId, {
            statsByQuestionId: normalized,
            fetchedAt: Number(stored.fetchedAt ?? Date.now()),
        });
        return normalized;
    }

    return null;
};

export const readMockTestQuestionStatsIndexedDBCache = async (
    testId: string
): Promise<Record<string, MockQuestionPeerStat> | null> => {
    const syncSnapshot = getCachedMockTestQuestionStatsSnapshot(testId);
    if (syncSnapshot) return syncSnapshot;

    const trimmedTestId = String(testId ?? '').trim();
    if (!trimmedTestId) return null;

    try {
        const entry = await db.getCacheEntry<{
            statsByQuestionId?: Record<string, MockQuestionPeerStat>;
            fetchedAt?: number;
        }>(`${MOCK_QUESTION_STATS_IDB_PREFIX}${trimmedTestId}`);
        if (entry?.data?.statsByQuestionId) {
            const normalized = normalizePeerStatMap(entry.data.statsByQuestionId);
            const payload = {
                statsByQuestionId: normalized,
                fetchedAt: Number(entry.data.fetchedAt ?? Date.now()),
            };
            memoryQuestionStatsCache.set(trimmedTestId, payload);
            safeWriteLocalStorage(`${MOCK_QUESTION_STATS_STORAGE_PREFIX}${trimmedTestId}`, payload);
            return normalized;
        }
    } catch {
        // Ignore IndexedDB unavailability
    }

    return null;
};

export const fetchMockTestQuestionStats = async (
    testId: string,
    options?: { forceRefresh?: boolean }
): Promise<Record<string, MockQuestionPeerStat>> => {
    const trimmedTestId = String(testId ?? '').trim();
    if (!trimmedTestId) return {};

    const syncSnapshot = getCachedMockTestQuestionStatsSnapshot(trimmedTestId);
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return syncSnapshot ?? (await readMockTestQuestionStatsIndexedDBCache(trimmedTestId)) ?? {};
    }

    if (!options?.forceRefresh) {
        const mem = memoryQuestionStatsCache.get(trimmedTestId);
        if (
            mem &&
            isMockCacheFresh(mem.fetchedAt, MOCK_SWR_STALE_TIMES_MS.QUESTION_STATS)
        ) {
            return mem.statsByQuestionId;
        }

        const stored = safeReadLocalStorage<{
            statsByQuestionId?: Record<string, MockQuestionPeerStat>;
            fetchedAt?: number;
        }>(`${MOCK_QUESTION_STATS_STORAGE_PREFIX}${trimmedTestId}`);
        if (
            stored?.statsByQuestionId &&
            isMockCacheFresh(stored.fetchedAt, MOCK_SWR_STALE_TIMES_MS.QUESTION_STATS)
        ) {
            const normalized = normalizePeerStatMap(stored.statsByQuestionId);
            memoryQuestionStatsCache.set(trimmedTestId, {
                statsByQuestionId: normalized,
                fetchedAt: Number(stored.fetchedAt ?? Date.now()),
            });
            return normalized;
        }
    }

    if (!UUID_PATTERN.test(trimmedTestId) || typeof (supabase as any)?.rpc !== 'function') {
        return syncSnapshot ?? {};
    }

    try {
        const { data, error } = await supabase.rpc(DB_RPCS.GET_MOCK_TEST_QUESTION_STATS, {
            p_test_id: trimmedTestId,
        });
        if (error) throw error;

        const normalized = normalizePeerStatMap(data);
        const payload = {
            statsByQuestionId: normalized,
            fetchedAt: Date.now(),
        };
        memoryQuestionStatsCache.set(trimmedTestId, payload);
        safeWriteLocalStorage(`${MOCK_QUESTION_STATS_STORAGE_PREFIX}${trimmedTestId}`, payload);
        db.setCacheEntry(`${MOCK_QUESTION_STATS_IDB_PREFIX}${trimmedTestId}`, payload).catch(() => {});
        return normalized;
    } catch {
        return syncSnapshot ?? (await readMockTestQuestionStatsIndexedDBCache(trimmedTestId)) ?? {};
    }
};

export const getCachedQuestionSolutionFeedbackSnapshot = (
    userId?: string | null
): Record<string, boolean> => {
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedUserId) return {};

    const mem = memorySolutionFeedbackCache.get(trimmedUserId);
    if (mem) return { ...mem };

    const stored = safeReadLocalStorage<Record<string, boolean>>(
        `${MOCK_SOLUTION_FEEDBACK_STORAGE_PREFIX}${trimmedUserId}`
    );
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
        const cleaned: Record<string, boolean> = {};
        for (const [k, v] of Object.entries(stored)) {
            if (typeof v === 'boolean' && k.trim()) {
                cleaned[k.trim()] = v;
            }
        }
        memorySolutionFeedbackCache.set(trimmedUserId, cleaned);
        return { ...cleaned };
    }

    return {};
};

const writeSolutionFeedbackLocalCache = (
    userId: string,
    feedbackMap: Record<string, boolean>
): void => {
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedUserId) return;
    memorySolutionFeedbackCache.set(trimmedUserId, { ...feedbackMap });
    safeWriteLocalStorage(`${MOCK_SOLUTION_FEEDBACK_STORAGE_PREFIX}${trimmedUserId}`, feedbackMap);
    db.setCacheEntry(`${MOCK_SOLUTION_FEEDBACK_IDB_PREFIX}${trimmedUserId}`, feedbackMap).catch(() => {});
};

export const fetchQuestionSolutionFeedback = async (
    userId: string,
    questionIds: string[]
): Promise<Record<string, boolean>> => {
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedUserId) return {};

    const existing = getCachedQuestionSolutionFeedbackSnapshot(trimmedUserId);
    const merged: Record<string, boolean> = { ...existing };

    try {
        const idbEntry = await db.getCacheEntry<Record<string, boolean>>(
            `${MOCK_SOLUTION_FEEDBACK_IDB_PREFIX}${trimmedUserId}`
        );
        if (idbEntry?.data && typeof idbEntry.data === 'object') {
            for (const [k, v] of Object.entries(idbEntry.data)) {
                if (typeof v === 'boolean' && !(k in merged)) {
                    merged[k] = v;
                }
            }
        }
    } catch {
        // Ignore IndexedDB errors
    }

    const validQuestionIds = Array.from(
        new Set(
            (Array.isArray(questionIds) ? questionIds : [])
                .map((id) => String(id ?? '').trim())
                .filter((id) => UUID_PATTERN.test(id))
        )
    );

    if (
        validQuestionIds.length === 0 ||
        (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        typeof (supabase as any)?.from !== 'function'
    ) {
        writeSolutionFeedbackLocalCache(trimmedUserId, merged);
        return merged;
    }

    try {
        for (let i = 0; i < validQuestionIds.length; i += UUID_CHUNK_SIZE) {
            const chunk = validQuestionIds.slice(i, i + UUID_CHUNK_SIZE);
            const { data, error } = await supabase
                .from(DB_TABLES.BANK.SOLUTION_FEEDBACK)
                .select('question_id, is_helpful')
                .eq('user_id', trimmedUserId)
                .in('question_id', chunk);
            if (error) throw error;
            for (const row of data || []) {
                const qId = String((row as any)?.question_id ?? '').trim();
                if (qId && typeof (row as any)?.is_helpful === 'boolean') {
                    merged[qId] = Boolean((row as any).is_helpful);
                }
            }
        }
        writeSolutionFeedbackLocalCache(trimmedUserId, merged);
    } catch {
        // Fallback safely to cached snapshot
    }

    return merged;
};

export const upsertQuestionSolutionFeedback = async (params: {
    userId: string;
    questionId: string;
    isHelpful: boolean;
}): Promise<{ synced: boolean; feedbackMap: Record<string, boolean> }> => {
    const trimmedUserId = String(params.userId ?? '').trim();
    const trimmedQuestionId = String(params.questionId ?? '').trim();
    if (!trimmedUserId || !trimmedQuestionId) {
        throw new Error('User and question identifiers are required to rate a solution.');
    }

    const prevMap = getCachedQuestionSolutionFeedbackSnapshot(trimmedUserId);
    const nextMap: Record<string, boolean> = {
        ...prevMap,
        [trimmedQuestionId]: Boolean(params.isHelpful),
    };
    writeSolutionFeedbackLocalCache(trimmedUserId, nextMap);

    if (
        !UUID_PATTERN.test(trimmedQuestionId) ||
        (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        typeof (supabase as any)?.from !== 'function'
    ) {
        return { synced: false, feedbackMap: nextMap };
    }

    const { error } = await supabase.from(DB_TABLES.BANK.SOLUTION_FEEDBACK).upsert(
        {
            user_id: trimmedUserId,
            question_id: trimmedQuestionId,
            is_helpful: Boolean(params.isHelpful),
            updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,question_id' }
    );

    if (error) {
        writeSolutionFeedbackLocalCache(trimmedUserId, prevMap);
        throw error;
    }

    return { synced: true, feedbackMap: nextMap };
};

export const QUESTION_REPORT_REASONS = [
    'No Solution',
    'Question / Option Not Visible',
    'Blinking Screen Issue',
    'Formatting / Math Issue',
    'Question Not Visible (Options Visible)',
    'Wrong Answer / Key',
    'Wrong Translation',
    'Scroll Not Working',
    'Out of Syllabus',
    'Other',
] as const;

export type QuestionReportReason = (typeof QUESTION_REPORT_REASONS)[number];

export interface SubmitQuestionReportInput {
    questionId: string;
    reason: string;
    customNote?: string | null;
    testId?: string | null;
    attemptId?: string | null;
    questionNumber?: number | null;
}

export interface SubmitQuestionReportResult {
    id: string;
    deduplicated: boolean;
    status: string;
}

export const submitQuestionReport = async (
    input: SubmitQuestionReportInput
): Promise<SubmitQuestionReportResult> => {
    const questionId = String(input.questionId ?? '').trim();
    const reason = String(input.reason ?? '').trim();
    if (!UUID_PATTERN.test(questionId)) {
        throw new Error('This question is not linked to a verified server record yet.');
    }
    if (reason.length < 2) {
        throw new Error('Please choose a valid issue reason.');
    }

    const cleanNote = String(input.customNote ?? '')
        .trim()
        .slice(0, 500);
    const cleanTestId =
        input.testId && UUID_PATTERN.test(String(input.testId).trim())
            ? String(input.testId).trim()
            : null;
    const cleanAttemptId =
        input.attemptId && UUID_PATTERN.test(String(input.attemptId).trim())
            ? String(input.attemptId).trim()
            : null;
    const cleanQNum =
        input.questionNumber !== null &&
        input.questionNumber !== undefined &&
        Number.isFinite(Number(input.questionNumber))
            ? Math.max(1, Math.trunc(Number(input.questionNumber)))
            : null;

    if (typeof (supabase as any)?.rpc !== 'function') {
        throw new Error('Reporting is currently unavailable offline.');
    }

    const { data, error } = await supabase.rpc(DB_RPCS.SUBMIT_QUESTION_REPORT, {
        p_question_id: questionId,
        p_reason: reason,
        p_custom_note: cleanNote || null,
        p_test_id: cleanTestId,
        p_attempt_id: cleanAttemptId,
        p_question_number: cleanQNum,
    });

    if (error) throw error;

    const payload = (data && typeof data === 'object' ? data : {}) as Record<string, any>;
    return {
        id: String(payload.id ?? ''),
        deduplicated: Boolean(payload.deduplicated),
        status: String(payload.status ?? 'pending'),
    };
};
