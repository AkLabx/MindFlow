import { supabase } from '@/lib/supabase';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import { db } from '@/lib/db';
import { useSyncStore } from '@/features/quiz/stores/useSyncStore';
import type { Question } from '@/types/models';
import {
    MOCK_ACTIVE_ATTEMPT_IDB_PREFIX,
    MOCK_ACTIVE_ATTEMPT_STORAGE_PREFIX,
    MOCK_ACTIVE_QUESTIONS_IDB_PREFIX,
    MOCK_SWR_STALE_TIMES_MS,
    MOCK_TEST_QUESTIONS_IDB_PREFIX,
    MOCK_TEST_QUESTIONS_STORAGE_PREFIX,
    PreparedMockActiveAttemptState,
    PreparedMockPaletteStatus,
    PreparedMockSubmitResult,
    StudentAttemptMode,
    UUID_CHUNK_SIZE,
    UUID_PATTERN,
    UserTestAttemptItem,
    buildActiveAttemptCacheKey,
    buildModeScopedActiveAttemptCacheKey,
    cachePreparedMockAttemptDetail,
    cachePreparedMockAttemptTiming,
    extractAttemptAnswersAndMeta,
    getCachedActivePreparedMockAttempt,
    isMockCacheFresh,
    isTestAttemptLocallyCompleted,
    memoryActiveAttemptCache,
    memoryActiveMockQuestionsCache,
    memoryTestQuestionsCache,
    normalizeActiveAttemptState,
    normalizeMockTestAttemptMode,
    normalizeQuestionIdsList,
    normalizeStudentAttemptMode,
    parseContinueLearningTimestampMs,
    pruneLegacyQuestionLocalStorage,
    resolveAllowedStudentAttemptMode,
    safeReadLocalStorage,
    safeRemoveLocalStorage,
    safeWriteLocalStorage,
    sanitizeTimeSpentMap,
    syncContinueLearningOnLocalSubmit,
    touchMockQuestionsCacheLru,
    upsertCachedUserAttemptSummary,
} from './mockCacheAndSync';
import { computePreparedMockScore } from './scoringAndAnalytics';
import { resolveActiveTestPaperSlice } from '../utils/testBlueprint';

const ACTIVE_ATTEMPT_IDB_DEBOUNCE_MS = 450;
const pendingAttemptIdbTimers = new Map<string, ReturnType<typeof setTimeout>>();

const writeActiveAttemptToIndexedDB = async (
    cacheKey: string,
    state: PreparedMockActiveAttemptState
): Promise<void> => {
    await Promise.allSettled([
        Promise.resolve(db.saveActiveSession?.(`mock_exam_${cacheKey}`, state)),
        Promise.resolve(db.setCacheEntry?.(`${MOCK_ACTIVE_ATTEMPT_IDB_PREFIX}${cacheKey}`, state)),
    ]);
};

const cancelPendingAttemptIdbWrite = (cacheKey: string): void => {
    const existingTimer = pendingAttemptIdbTimers.get(cacheKey);
    if (existingTimer !== undefined) {
        clearTimeout(existingTimer);
        pendingAttemptIdbTimers.delete(cacheKey);
    }
};

const generateAttemptUuid = (): string => {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    const hex = () => Math.floor((1 + Math.random()) * 0x10000).toString(16).slice(1);
    return `${hex()}${hex()}-${hex()}-4${hex().slice(1)}-8${hex().slice(1)}-${hex()}${hex()}${hex()}`;
};

export const normalizePreparedMockQuestion = (row: any, index: number = 0): Question => {
    const options = Array.isArray(row?.options)
        ? row.options.map((opt: unknown) => String(opt ?? ''))
        : [];
    const optionsHi = Array.isArray(row?.options_hi)
        ? row.options_hi.map((opt: unknown) => String(opt ?? ''))
        : undefined;
    const subject = String(row?.subject ?? row?.classification?.subject ?? 'General Studies');
    const topic = String(row?.topic ?? row?.classification?.topic ?? 'General');
    const subTopic = row?.subTopic ?? row?.classification?.subTopic ?? undefined;
    const examName = String(row?.examName ?? row?.sourceInfo?.examName ?? 'BPSC');
    const parsedYear = Number(row?.examYear ?? row?.sourceInfo?.examYear ?? 0);
    const examYear = Number.isFinite(parsedYear) ? parsedYear : 0;
    const examDateShift = row?.examDateShift ?? row?.sourceInfo?.examDateShift ?? undefined;
    const difficulty = String(row?.properties?.difficulty ?? row?.difficulty ?? 'Medium');
    const questionType = String(row?.properties?.questionType ?? row?.questionType ?? 'MCQ');

    return {
        id: String(row?.id ?? `q-${index + 1}`),
        v1_id: row?.v1_id ? String(row.v1_id) : undefined,
        paper_part: row?.paper_part ? String(row.paper_part) : undefined,
        paper_question_no:
            row?.paper_question_no !== null &&
            row?.paper_question_no !== undefined &&
            Number.isFinite(Number(row.paper_question_no))
                ? Math.trunc(Number(row.paper_question_no))
                : undefined,
        paper_label: row?.paper_label ? String(row.paper_label) : undefined,
        subject,
        topic,
        subTopic: subTopic ? String(subTopic) : undefined,
        examName,
        examYear,
        examDateShift: examDateShift ? String(examDateShift) : undefined,
        question: String(row?.question ?? ''),
        question_hi: row?.question_hi ? String(row.question_hi) : undefined,
        options,
        options_hi: optionsHi,
        correct: String(row?.correct ?? ''),
        correct_ids: Array.isArray(row?.correct_ids)
            ? row.correct_ids.map((cid: unknown) => String(cid ?? '').trim().toLowerCase()).filter(Boolean)
            : row?.correct_ids === null
              ? null
              : undefined,
        official_key_status:
            row?.official_key_status === 'MULTIPLE_ACCEPTED' ||
            row?.official_key_status === 'DELETED_BY_BOARD' ||
            row?.official_key_status === 'STANDARD'
                ? row.official_key_status
                : undefined,
        explanation:
            row?.explanation && typeof row.explanation === 'object' ? row.explanation : {},
        question_image_url: row?.question_image_url ? String(row.question_image_url) : undefined,
        explanation_image_url: row?.explanation_image_url
            ? String(row.explanation_image_url)
            : undefined,
        tags: Array.isArray(row?.tags) ? row.tags.map((tag: unknown) => String(tag)) : [],
        sourceInfo: {
            examName,
            examYear,
            examDateShift: examDateShift ? String(examDateShift) : undefined,
        },
        classification: {
            subject,
            topic,
            subTopic: subTopic ? String(subTopic) : undefined,
        },
        properties: {
            difficulty,
            questionType,
        },
        ...(row?.ask_ai_explanation ? { ask_ai_explanation: row.ask_ai_explanation } : {}),
    } as Question & { ask_ai_explanation?: unknown };
};

/**
 * Synchronous 0ms cache lookup for hydrated prepared mock-test questions (`DEC-0004`).
 * When `requireSolutions` is `false` (active mock exam), falls back to stripped
 * `memoryActiveMockQuestionsCache` so active exams work offline without exposing answer keys.
 * When `requireSolutions` is `true` (default), stripped active-mock payloads are NEVER returned.
 */
export const getCachedPreparedTestQuestionsSnapshot = (
    testId: string,
    expectedQuestionIds?: string[],
    options?: { requireSolutions?: boolean }
): Question[] | null => {
    const trimmedTestId = String(testId ?? '').trim();
    if (!trimmedTestId) return null;

    const requireSolutions = options?.requireSolutions !== false;
    const normalizedExpected = normalizeQuestionIdsList(expectedQuestionIds);
    const expectedKey = normalizedExpected.join(',');

    const mem = memoryTestQuestionsCache.get(trimmedTestId);
    if (
        mem &&
        mem.hasSolutions !== false &&
        Array.isArray(mem.questions) &&
        mem.questions.length > 0 &&
        (!expectedKey || mem.questionIdsKey === expectedKey)
    ) {
        return mem.questions;
    }

    if (!requireSolutions) {
        const activeMem = memoryActiveMockQuestionsCache.get(trimmedTestId);
        if (
            activeMem &&
            Array.isArray(activeMem.questions) &&
            activeMem.questions.length > 0 &&
            (!expectedKey || activeMem.questionIdsKey === expectedKey)
        ) {
            return activeMem.questions;
        }
    }

    return null;
};

/**
 * Async IndexedDB hydration for prepared mock-test questions (`MindFlowDB.sync_metadata`).
 * Heavy question banks are stored exclusively in IndexedDB (`PERF-02`) to prevent `localStorage` quota bloat.
 * Keeps stripped active-mock banks isolated from full solution banks (`SEC-01`).
 */
export const readPreparedTestQuestionsIndexedDBCache = async (
    testId: string,
    expectedQuestionIds?: string[],
    options?: { requireSolutions?: boolean }
): Promise<Question[] | null> => {
    const requireSolutions = options?.requireSolutions !== false;
    const syncSnapshot = getCachedPreparedTestQuestionsSnapshot(
        testId,
        expectedQuestionIds,
        { requireSolutions }
    );
    if (syncSnapshot) return syncSnapshot;

    const trimmedTestId = String(testId ?? '').trim();
    if (!trimmedTestId) return null;

    const normalizedExpected = normalizeQuestionIdsList(expectedQuestionIds);
    const expectedKey = normalizedExpected.join(',');

    try {
        const entry = await db.getCacheEntry<{
            questions: any[];
            questionIdsKey: string;
            fetchedAt: number;
            hasSolutions?: boolean;
        }>(`${MOCK_TEST_QUESTIONS_IDB_PREFIX}${trimmedTestId}`);
        if (
            entry?.data &&
            entry.data.hasSolutions !== false &&
            Array.isArray(entry.data.questions) &&
            entry.data.questions.length > 0 &&
            (!expectedKey || entry.data.questionIdsKey === expectedKey)
        ) {
            const normalized = entry.data.questions.map((q, idx) =>
                normalizePreparedMockQuestion(q, idx)
            );
            const payload = {
                questions: normalized,
                questionIdsKey: entry.data.questionIdsKey || expectedKey,
                fetchedAt: entry.data.fetchedAt ?? Date.now(),
                hasSolutions: true,
            };
            memoryTestQuestionsCache.set(trimmedTestId, payload);
            void touchMockQuestionsCacheLru(trimmedTestId);
            return normalized;
        }
    } catch {
        // Ignore IndexedDB unavailability
    }

    if (!requireSolutions) {
        try {
            const activeEntry = await db.getCacheEntry<{
                questions: any[];
                questionIdsKey: string;
                fetchedAt: number;
            }>(`${MOCK_ACTIVE_QUESTIONS_IDB_PREFIX}${trimmedTestId}`);
            if (
                activeEntry?.data &&
                Array.isArray(activeEntry.data.questions) &&
                activeEntry.data.questions.length > 0 &&
                (!expectedKey || activeEntry.data.questionIdsKey === expectedKey)
            ) {
                const normalized = activeEntry.data.questions.map((q, idx) =>
                    normalizePreparedMockQuestion(q, idx)
                );
                const payload = {
                    questions: normalized,
                    questionIdsKey: activeEntry.data.questionIdsKey || expectedKey,
                    fetchedAt: activeEntry.data.fetchedAt ?? Date.now(),
                };
                memoryActiveMockQuestionsCache.set(trimmedTestId, payload);
                void touchMockQuestionsCacheLru(trimmedTestId);
                return normalized;
            }
        } catch {
            // Ignore IndexedDB unavailability
        }
    }

    return null;
};

const isHardSecurityRpcError = (err: unknown): boolean => {
    const msg = String((err as any)?.message ?? '').toLowerCase();
    return (
        msg.includes('purchase required') ||
        msg.includes('solutions are locked') ||
        msg.includes('forbidden') ||
        msg.includes('scheduled window') ||
        msg.includes('authentication required') ||
        msg.includes('attempt belongs to another user') ||
        msg.includes('mock test not found')
    );
};

/**
 * Fetches ordered questions for a prepared mock test:
 * - Active `mock` attempts call `get_exam_questions_for_attempt` (omits `correct` and `explanation*`, ~60% smaller).
 * - Completed attempts, `instant` mode, and Admins call `get_exam_solutions_for_attempt`.
 * - Falls back cleanly to chunked `DB_TABLES.BANK.QUESTIONS` only when `supabase.rpc` is unavailable (unit stubs),
 *   never bypassing real server lock/entitlement errors (`SEC-01`).
 */
export const fetchPreparedMockTestQuestions = async (
    testId: string,
    questionIds: string[],
    options?: {
        forceRefresh?: boolean;
        attemptId?: string | null;
        attemptMode?: StudentAttemptMode | null;
        requireSolutions?: boolean;
        isAdmin?: boolean;
    }
): Promise<Question[]> => {
    const trimmedTestId = String(testId ?? '').trim();
    const orderedIds = normalizeQuestionIdsList(questionIds);
    if (!trimmedTestId || orderedIds.length === 0) return [];

    const wantsSolutions =
        options?.requireSolutions !== undefined
            ? options.requireSolutions
            : options?.attemptMode === 'mock'
              ? false
              : true;

    const cacheKeyExpected = orderedIds.join(',');

    if (!options?.forceRefresh) {
        const memSol = memoryTestQuestionsCache.get(trimmedTestId);
        if (
            memSol &&
            memSol.hasSolutions !== false &&
            Array.isArray(memSol.questions) &&
            memSol.questions.length > 0 &&
            memSol.questionIdsKey === cacheKeyExpected &&
            isMockCacheFresh(memSol.fetchedAt, MOCK_SWR_STALE_TIMES_MS.QUESTIONS)
        ) {
            void touchMockQuestionsCacheLru(trimmedTestId);
            return memSol.questions;
        }
        if (!wantsSolutions) {
            const memActive = memoryActiveMockQuestionsCache.get(trimmedTestId);
            if (
                memActive &&
                Array.isArray(memActive.questions) &&
                memActive.questions.length > 0 &&
                memActive.questionIdsKey === cacheKeyExpected &&
                isMockCacheFresh(memActive.fetchedAt, MOCK_SWR_STALE_TIMES_MS.QUESTIONS)
            ) {
                void touchMockQuestionsCacheLru(trimmedTestId);
                return memActive.questions;
            }
        }
    }

    const persistNormalizedQuestions = (rows: Question[], hasSolutions: boolean) => {
        if (rows.length === 0) return;
        pruneLegacyQuestionLocalStorage();
        const fetchedAt = Date.now();
        if (hasSolutions) {
            const payload = {
                questions: rows,
                questionIdsKey: cacheKeyExpected,
                fetchedAt,
                hasSolutions: true,
            };
            memoryTestQuestionsCache.set(trimmedTestId, payload);
            db.setCacheEntry(`${MOCK_TEST_QUESTIONS_IDB_PREFIX}${trimmedTestId}`, payload).catch(
                () => {}
            );
        } else {
            const payload = {
                questions: rows,
                questionIdsKey: cacheKeyExpected,
                fetchedAt,
            };
            memoryActiveMockQuestionsCache.set(trimmedTestId, payload);
            db.setCacheEntry(`${MOCK_ACTIVE_QUESTIONS_IDB_PREFIX}${trimmedTestId}`, payload).catch(
                () => {}
            );
        }
        void touchMockQuestionsCacheLru(trimmedTestId);
    };

    try {
        if (typeof (supabase as { rpc?: unknown })?.rpc === 'function') {
            const rpcName = wantsSolutions
                ? DB_RPCS.GET_EXAM_SOLUTIONS_FOR_ATTEMPT
                : DB_RPCS.GET_EXAM_QUESTIONS_FOR_ATTEMPT;
            const rpcRes = await supabase.rpc(rpcName, {
                p_test_id: trimmedTestId,
                p_attempt_id: options?.attemptId ? String(options.attemptId).trim() : null,
            });
            if (rpcRes && typeof rpcRes === 'object' && ('error' in rpcRes || 'data' in rpcRes)) {
                if (rpcRes.error) throw rpcRes.error;
                if (Array.isArray(rpcRes.data)) {
                    const normalizedRpcQuestions = rpcRes.data.map((row: any, idx: number) =>
                        normalizePreparedMockQuestion(row, idx)
                    );
                    if (normalizedRpcQuestions.length > 0) {
                        persistNormalizedQuestions(normalizedRpcQuestions, wantsSolutions);
                    }
                    return normalizedRpcQuestions;
                }
            }
        }

        const uuidIds = orderedIds.filter((id) => UUID_PATTERN.test(id));
        const legacyIds = orderedIds.filter((id) => !UUID_PATTERN.test(id));

        const chunkList = (ids: string[]): string[][] => {
            const chunks: string[][] = [];
            for (let i = 0; i < ids.length; i += UUID_CHUNK_SIZE) {
                chunks.push(ids.slice(i, i + UUID_CHUNK_SIZE));
            }
            return chunks;
        };

        const chunkPromises: Promise<any[]>[] = [];

        for (const chunk of chunkList(uuidIds)) {
            chunkPromises.push(
                (async () => {
                    const { data, error } = await supabase
                        .from(DB_TABLES.BANK.QUESTIONS)
                        .select('*')
                        .in('id', chunk)
                        .is('deleted_at', null);
                    if (error) throw error;
                    return Array.isArray(data) ? data : [];
                })()
            );
        }

        for (const chunk of chunkList(legacyIds)) {
            chunkPromises.push(
                (async () => {
                    const { data, error } = await supabase
                        .from(DB_TABLES.BANK.QUESTIONS)
                        .select('*')
                        .in('v1_id', chunk)
                        .is('deleted_at', null);
                    if (error) throw error;
                    return Array.isArray(data) ? data : [];
                })()
            );
        }

        const chunkResults = await Promise.all(chunkPromises);
        const byIdMap = new Map<string, Question>();
        const byLegacyIdMap = new Map<string, Question>();

        chunkResults.flat().forEach((row, idx) => {
            const normalized = normalizePreparedMockQuestion(row, idx);
            if (normalized.id) {
                byIdMap.set(normalized.id, normalized);
            }
            if (normalized.v1_id) {
                byLegacyIdMap.set(normalized.v1_id, normalized);
            }
        });

        const orderedQuestions: Question[] = [];
        for (const reqId of orderedIds) {
            const found = byIdMap.get(reqId) ?? byLegacyIdMap.get(reqId);
            if (found) {
                orderedQuestions.push(found);
            }
        }

        if (orderedQuestions.length > 0) {
            persistNormalizedQuestions(orderedQuestions, wantsSolutions);
        }

        return orderedQuestions;
    } catch (err) {
        if (isHardSecurityRpcError(err)) {
            throw err;
        }
        const cached = await readPreparedTestQuestionsIndexedDBCache(trimmedTestId, orderedIds, {
            requireSolutions: wantsSolutions,
        });
        if (cached && cached.length > 0) {
            return cached;
        }
        throw err;
    }
};

/**
 * Pure palette state projection for CBT question tiles.
 */
export const resolveQuestionPaletteStatus = (
    questionId: string,
    state: Pick<
        PreparedMockActiveAttemptState,
        'answers' | 'markedForReview' | 'visitedQuestionIds'
    >,
    lookupSets?: {
        markedSet?: ReadonlySet<string>;
        visitedSet?: ReadonlySet<string>;
    }
): PreparedMockPaletteStatus => {
    const selected = state.answers[questionId];
    const hasAnswer = selected !== undefined && selected !== null && String(selected).trim() !== '';
    const isMarked = lookupSets?.markedSet
        ? lookupSets.markedSet.has(questionId)
        : state.markedForReview.includes(questionId);
    const isVisited = lookupSets?.visitedSet
        ? lookupSets.visitedSet.has(questionId)
        : state.visitedQuestionIds.includes(questionId);

    if (hasAnswer && isMarked) return 'answered_and_marked';
    if (hasAnswer) return 'answered';
    if (isMarked) return 'marked_for_review';
    if (isVisited) return 'not_answered';
    return 'not_visited';
};

/**
 * Async IndexedDB fallback lookup for an active `in_progress` mock-test session.
 */
export const readActivePreparedMockAttemptIndexedDB = async (
    testId: string,
    userId?: string | null,
    resumeAttemptId?: string | null,
    preferredMode?: StudentAttemptMode | null
): Promise<PreparedMockActiveAttemptState | null> => {
    const syncSnapshot = getCachedActivePreparedMockAttempt(
        testId,
        userId,
        resumeAttemptId,
        preferredMode
    );
    if (syncSnapshot) return syncSnapshot;

    const trimmedTestId = String(testId ?? '').trim();
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedTestId || !trimmedUserId) return null;

    const normalizedPreferredMode = preferredMode
        ? normalizeStudentAttemptMode(preferredMode)
        : null;
    const legacyKey = buildActiveAttemptCacheKey(trimmedTestId, trimmedUserId);
    const candidateKeys = normalizedPreferredMode
        ? [
              buildModeScopedActiveAttemptCacheKey(
                  trimmedTestId,
                  trimmedUserId,
                  normalizedPreferredMode
              ),
              legacyKey,
          ]
        : [
              buildModeScopedActiveAttemptCacheKey(trimmedTestId, trimmedUserId, 'mock'),
              buildModeScopedActiveAttemptCacheKey(trimmedTestId, trimmedUserId, 'instant'),
              legacyKey,
          ];

    const matchesFilter = (candidate: PreparedMockActiveAttemptState | null): boolean => {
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

    const hydratedCandidates: PreparedMockActiveAttemptState[] = [];

    for (const candidateKey of candidateKeys) {
        try {
            const activeSessionRaw = await db.getActiveSession?.(`mock_exam_${candidateKey}`);
            const fromActiveStore = normalizeActiveAttemptState(activeSessionRaw, {
                testId: trimmedTestId,
                userId: trimmedUserId,
            });
            if (matchesFilter(fromActiveStore) && fromActiveStore) {
                const scopedKey = buildModeScopedActiveAttemptCacheKey(
                    trimmedTestId,
                    trimmedUserId,
                    normalizeStudentAttemptMode(fromActiveStore.attemptMode)
                );
                memoryActiveAttemptCache.set(scopedKey, fromActiveStore);
                safeWriteLocalStorage(`${MOCK_ACTIVE_ATTEMPT_STORAGE_PREFIX}${scopedKey}`, fromActiveStore);
                hydratedCandidates.push(fromActiveStore);
                continue;
            }
        } catch {
            // Ignore active_test_session lookup errors
        }

        try {
            const idbEntry = await db.getCacheEntry<unknown>(
                `${MOCK_ACTIVE_ATTEMPT_IDB_PREFIX}${candidateKey}`
            );
            const fromCacheStore = normalizeActiveAttemptState(idbEntry?.data, {
                testId: trimmedTestId,
                userId: trimmedUserId,
            });
            if (matchesFilter(fromCacheStore) && fromCacheStore) {
                const scopedKey = buildModeScopedActiveAttemptCacheKey(
                    trimmedTestId,
                    trimmedUserId,
                    normalizeStudentAttemptMode(fromCacheStore.attemptMode)
                );
                memoryActiveAttemptCache.set(scopedKey, fromCacheStore);
                safeWriteLocalStorage(`${MOCK_ACTIVE_ATTEMPT_STORAGE_PREFIX}${scopedKey}`, fromCacheStore);
                hydratedCandidates.push(fromCacheStore);
            }
        } catch {
            // Ignore IndexedDB unavailability
        }
    }

    if (hydratedCandidates.length === 0) return null;
    hydratedCandidates.sort(
        (a, b) =>
            parseContinueLearningTimestampMs(b.updatedAt || b.startedAt) -
            parseContinueLearningTimestampMs(a.updatedAt || a.startedAt)
    );
    return hydratedCandidates[0];
};

const clearActiveCacheKeyEverywhere = async (cacheKey: string): Promise<void> => {
    cancelPendingAttemptIdbWrite(cacheKey);
    memoryActiveAttemptCache.delete(cacheKey);
    safeRemoveLocalStorage(`${MOCK_ACTIVE_ATTEMPT_STORAGE_PREFIX}${cacheKey}`);
    await Promise.allSettled([
        db.clearActiveSession?.(`mock_exam_${cacheKey}`) ?? Promise.resolve(),
        db.deleteCacheEntriesByPrefix?.([`${MOCK_ACTIVE_ATTEMPT_IDB_PREFIX}${cacheKey}`]) ??
            Promise.resolve(),
    ]);
};

const clearActivePreparedMockAttemptCache = async (
    testId: string,
    userId: string,
    attemptMode?: StudentAttemptMode,
    targetAttemptId?: string | null
): Promise<void> => {
    const legacyKey = buildActiveAttemptCacheKey(testId, userId);

    if (!attemptMode) {
        await Promise.all([
            clearActiveCacheKeyEverywhere(legacyKey),
            clearActiveCacheKeyEverywhere(buildModeScopedActiveAttemptCacheKey(testId, userId, 'mock')),
            clearActiveCacheKeyEverywhere(buildModeScopedActiveAttemptCacheKey(testId, userId, 'instant')),
        ]);
        return;
    }

    const normalizedMode = normalizeStudentAttemptMode(attemptMode);
    const scopedKey = buildModeScopedActiveAttemptCacheKey(testId, userId, normalizedMode);
    const promises: Promise<void>[] = [clearActiveCacheKeyEverywhere(scopedKey)];

    // Remove legacy un-suffixed entry only when it belongs to this same attempt or mode
    const legacyMem = memoryActiveAttemptCache.get(legacyKey) ?? null;
    const legacyStored = !legacyMem
        ? normalizeActiveAttemptState(
              safeReadLocalStorage<unknown>(`${MOCK_ACTIVE_ATTEMPT_STORAGE_PREFIX}${legacyKey}`),
              { testId, userId }
          )
        : null;
    const legacyCandidate = legacyMem ?? legacyStored;
    if (
        !legacyCandidate ||
        (targetAttemptId && legacyCandidate.attemptId === targetAttemptId) ||
        normalizeStudentAttemptMode(legacyCandidate.attemptMode) === normalizedMode
    ) {
        promises.push(clearActiveCacheKeyEverywhere(legacyKey));
    }

    await Promise.all(promises);
};

const buildRemoteAttemptPayloadAnswers = (state: PreparedMockActiveAttemptState) => ({
    ...state.answers,
    __cbt_meta: {
        markedForReview: state.markedForReview,
        visitedQuestionIds: state.visitedQuestionIds,
        currentIndex: state.currentIndex,
        remainingSeconds: state.remainingSeconds,
        timeSpentByQuestion: state.timeSpentByQuestion,
        learningRemainingTimes: state.learningRemainingTimes ?? {},
        timedOutQuestionIds: state.timedOutQuestionIds ?? {},
        attemptMode: normalizeStudentAttemptMode(state.attemptMode),
        selectedLanguageTrack: state.selectedLanguageTrack ?? null,
        updatedAt: state.updatedAt,
    },
});

const enqueueMockAttemptProgressRetry = (state: PreparedMockActiveAttemptState): void => {
    try {
        useSyncStore.getState().addEvent({
            type: 'mock_test_attempt_progress',
            payload: {
                id: state.attemptId,
                user_id: state.userId,
                test_id: state.testId,
                start_time: state.startedAt,
                time_taken_seconds: state.elapsedSeconds,
                status: 'in_progress',
                attempt_mode: normalizeStudentAttemptMode(state.attemptMode),
                selected_language_track: state.selectedLanguageTrack ?? null,
                answers: buildRemoteAttemptPayloadAnswers(state),
                remotePersisted: Boolean(state.remotePersisted),
            },
        });
    } catch {
        // Ignore sync store unavailability in isolated unit tests
    }
};

const syncPreparedMockAttemptProgressRemote = async (
    nextState: PreparedMockActiveAttemptState,
    cacheKey: string
): Promise<PreparedMockActiveAttemptState> => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        enqueueMockAttemptProgressRetry(nextState);
        return nextState;
    }

    try {
        const payloadAnswers = buildRemoteAttemptPayloadAnswers(nextState);
        if (nextState.remotePersisted) {
            const { error } = await supabase
                .from(DB_TABLES.MOCK.ATTEMPTS)
                .update({
                    time_taken_seconds: nextState.elapsedSeconds,
                    status: 'in_progress',
                    selected_language_track: nextState.selectedLanguageTrack ?? null,
                    answers: payloadAnswers,
                })
                .eq('id', nextState.attemptId)
                .eq('user_id', nextState.userId)
                .eq('status', 'in_progress');
            if (error) throw error;
        } else {
            const { error } = await supabase.from(DB_TABLES.MOCK.ATTEMPTS).upsert(
                {
                    id: nextState.attemptId,
                    user_id: nextState.userId,
                    test_id: nextState.testId,
                    start_time: nextState.startedAt,
                    time_taken_seconds: nextState.elapsedSeconds,
                    score: 0,
                    accuracy: 0,
                    status: 'in_progress',
                    attempt_mode: normalizeStudentAttemptMode(nextState.attemptMode),
                    selected_language_track: nextState.selectedLanguageTrack ?? null,
                    answers: payloadAnswers,
                },
                { onConflict: 'id' }
            );
            if (error) throw error;
            nextState.remotePersisted = true;
            memoryActiveAttemptCache.set(cacheKey, nextState);
            safeWriteLocalStorage(
                `${MOCK_ACTIVE_ATTEMPT_STORAGE_PREFIX}${cacheKey}`,
                nextState
            );
        }
    } catch {
        // Queue failed progress write for automatic reconnect retry instead of dropping it silently
        enqueueMockAttemptProgressRetry(nextState);
    }

    return nextState;
};

/**
 * Crash-safely persists active CBT attempt progress to Memory, `localStorage`, IndexedDB
 * (`active_test_session` + `sync_metadata`), and optionally Supabase `DB_TABLES.MOCK.ATTEMPTS`.
 *
 * When `backgroundRemoteSync` is true (e.g., Instant Pause & Exit), this awaits only fast local
 * durability (`localStorage` + IndexedDB ~2-8ms) and runs the Supabase network push in the
 * background with automatic `useSyncStore` retry queueing on failure/offline.
 */
export const savePreparedMockAttemptProgress = async (
    state: PreparedMockActiveAttemptState,
    options?: { syncRemote?: boolean; backgroundRemoteSync?: boolean; immediate?: boolean }
): Promise<PreparedMockActiveAttemptState> => {
    const normalizedMode = normalizeStudentAttemptMode(state.attemptMode);
    const nextState: PreparedMockActiveAttemptState = {
        ...state,
        attemptMode: normalizedMode,
        updatedAt: new Date().toISOString(),
    };

    const cacheKey = buildModeScopedActiveAttemptCacheKey(
        nextState.testId,
        nextState.userId,
        normalizedMode
    );
    // PERF-02: Write strictly to mode-scoped key (drop redundant legacy un-suffixed mirror writes).
    memoryActiveAttemptCache.set(cacheKey, nextState);
    safeWriteLocalStorage(`${MOCK_ACTIVE_ATTEMPT_STORAGE_PREFIX}${cacheKey}`, nextState);

    upsertCachedUserAttemptSummary(nextState.userId, nextState.testId, {
        id: nextState.attemptId,
        test_id: nextState.testId,
        start_time: nextState.startedAt,
        end_time: null,
        time_taken_seconds: nextState.elapsedSeconds,
        score: 0,
        accuracy: 0,
        status: 'in_progress',
        attempt_mode: normalizedMode,
        created_at: nextState.startedAt,
    });

    const flushImmediate =
        options?.immediate !== false ||
        Boolean(options?.syncRemote || options?.backgroundRemoteSync);

    if (flushImmediate) {
        cancelPendingAttemptIdbWrite(cacheKey);
        await writeActiveAttemptToIndexedDB(cacheKey, nextState);
    } else {
        cancelPendingAttemptIdbWrite(cacheKey);
        const timer = setTimeout(() => {
            pendingAttemptIdbTimers.delete(cacheKey);
            const latest = memoryActiveAttemptCache.get(cacheKey) ?? nextState;
            void writeActiveAttemptToIndexedDB(cacheKey, latest);
        }, ACTIVE_ATTEMPT_IDB_DEBOUNCE_MS);
        pendingAttemptIdbTimers.set(cacheKey, timer);
    }

    if (options?.syncRemote) {
        if (options.backgroundRemoteSync) {
            void syncPreparedMockAttemptProgressRemote(nextState, cacheKey);
            return nextState;
        }
        return syncPreparedMockAttemptProgressRemote(nextState, cacheKey);
    }

    return nextState;
};

/**
 * Starts a fresh `in_progress` attempt or resumes an existing crash-saved / `resumeAttemptId`
 * attempt, reconciling local IndexedDB and remote `DB_TABLES.MOCK.ATTEMPTS`.
 */
export const startOrResumePreparedMockAttempt = async (params: {
    test: any;
    questions: Question[];
    userId: string;
    resumeAttemptId?: string | null;
    preferredAttemptMode?: StudentAttemptMode | null;
    preferredLanguageTrack?: string | null;
}): Promise<PreparedMockActiveAttemptState> => {
    const testId = String(params.test?.id ?? '').trim();
    const userId = String(params.userId ?? '').trim();
    if (!testId || !userId) {
        throw new Error('Authenticated user and valid test ID are required to launch the exam.');
    }

    const totalDurationSeconds = Math.max(60, Math.round(Number(params.test?.duration_minutes ?? 60) * 60));
    const maxQuestionIndex = Math.max(0, params.questions.length - 1);
    const firstQuestionId = params.questions[0]?.id;
    const requestedResumeId = params.resumeAttemptId ? String(params.resumeAttemptId).trim() : null;
    const testPolicyMode = normalizeMockTestAttemptMode(params.test?.attempt_mode);
    const desiredAttemptMode = resolveAllowedStudentAttemptMode(
        testPolicyMode,
        params.preferredAttemptMode
    );

    const explicitModeRequested = Boolean(params.preferredAttemptMode);
    let localCandidate = await readActivePreparedMockAttemptIndexedDB(
        testId,
        userId,
        requestedResumeId,
        requestedResumeId ? undefined : params.preferredAttemptMode ?? undefined
    );
    if (localCandidate && isTestAttemptLocallyCompleted(testId, localCandidate.attemptId, userId)) {
        await clearActivePreparedMockAttemptCache(
            testId,
            userId,
            localCandidate.attemptMode,
            localCandidate.attemptId
        );
        localCandidate = null;
    }

    let remoteRow: any = null;
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        try {
            if (requestedResumeId) {
                const { data, error } = await supabase
                    .from(DB_TABLES.MOCK.ATTEMPTS)
                    .select('id, test_id, start_time, end_time, time_taken_seconds, score, accuracy, status, attempt_mode, selected_language_track, answers, created_at')
                    .eq('id', requestedResumeId)
                    .eq('user_id', userId)
                    .maybeSingle();
                if (!error && data) {
                    if (data.status === 'in_progress') {
                        remoteRow = data;
                    } else if (localCandidate?.attemptId === requestedResumeId) {
                        await clearActivePreparedMockAttemptCache(
                            testId,
                            userId,
                            localCandidate.attemptMode,
                            localCandidate.attemptId
                        );
                        localCandidate = null;
                    }
                }
            } else {
                if (localCandidate?.attemptId) {
                    const { data: localStatusRow, error: localStatusErr } = await supabase
                        .from(DB_TABLES.MOCK.ATTEMPTS)
                        .select('id, status')
                        .eq('id', localCandidate.attemptId)
                        .eq('user_id', userId)
                        .maybeSingle();
                    if (!localStatusErr && localStatusRow && localStatusRow.status !== 'in_progress') {
                        await clearActivePreparedMockAttemptCache(
                            testId,
                            userId,
                            localCandidate.attemptMode,
                            localCandidate.attemptId
                        );
                        localCandidate = null;
                    }
                }
                let activeRemoteQuery: any = supabase
                    .from(DB_TABLES.MOCK.ATTEMPTS)
                    .select('id, test_id, start_time, end_time, time_taken_seconds, score, accuracy, status, attempt_mode, selected_language_track, answers, created_at')
                    .eq('test_id', testId)
                    .eq('user_id', userId)
                    .eq('status', 'in_progress');
                if (explicitModeRequested || testPolicyMode !== 'both') {
                    activeRemoteQuery = activeRemoteQuery.eq('attempt_mode', desiredAttemptMode);
                }
                const { data, error } = await activeRemoteQuery
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .maybeSingle();
                if (!error && data) {
                    remoteRow = data;
                }
            }
        } catch {
            // Network unavailable; rely on local IndexedDB candidate if present
        }
    }

    let remoteCandidate: PreparedMockActiveAttemptState | null = null;
    if (remoteRow) {
        const extracted = extractAttemptAnswersAndMeta(remoteRow.answers);
        const remoteElapsed = Math.max(0, Number(remoteRow.time_taken_seconds ?? 0));
        const derivedRemaining =
            extracted.meta.remainingSeconds !== null
                ? Math.max(0, Math.min(totalDurationSeconds, extracted.meta.remainingSeconds))
                : Math.max(1, totalDurationSeconds - remoteElapsed);

        remoteCandidate = {
            attemptId: String(remoteRow.id),
            testId,
            userId,
            status: 'in_progress',
            attemptMode: remoteRow.attempt_mode
                ? normalizeStudentAttemptMode(remoteRow.attempt_mode)
                : extracted.meta.attemptMode,
            startedAt: String(remoteRow.start_time ?? remoteRow.created_at ?? new Date().toISOString()),
            updatedAt: String(
                extracted.meta.updatedAt ??
                    remoteRow.created_at ??
                    remoteRow.start_time ??
                    new Date().toISOString()
            ),
            totalDurationSeconds,
            remainingSeconds: derivedRemaining,
            elapsedSeconds: remoteElapsed,
            currentIndex: Math.min(maxQuestionIndex, Math.max(0, extracted.meta.currentIndex)),
            answers: extracted.answers,
            markedForReview: extracted.meta.markedForReview,
            visitedQuestionIds: extracted.meta.visitedQuestionIds,
            timeSpentByQuestion: extracted.meta.timeSpentByQuestion,
            learningRemainingTimes: extracted.meta.learningRemainingTimes,
            timedOutQuestionIds: extracted.meta.timedOutQuestionIds,
            selectedLanguageTrack:
                typeof remoteRow.selected_language_track === 'string' &&
                remoteRow.selected_language_track.trim()
                    ? remoteRow.selected_language_track.trim().toLowerCase()
                    : extracted.meta.selectedLanguageTrack,
            remotePersisted: true,
        };
    }

    let resolved: PreparedMockActiveAttemptState | null = null;
    if (localCandidate && remoteCandidate) {
        const localUpdatedMs = Date.parse(localCandidate.updatedAt) || 0;
        const remoteUpdatedMs = Date.parse(remoteCandidate.updatedAt) || 0;
        const primary =
            localCandidate.attemptId === remoteCandidate.attemptId && localUpdatedMs >= remoteUpdatedMs
                ? localCandidate
                : remoteUpdatedMs > localUpdatedMs
                  ? remoteCandidate
                  : localCandidate;
        const secondary = primary === localCandidate ? remoteCandidate : localCandidate;

        resolved = {
            ...primary,
            remotePersisted: true,
            currentIndex: Math.min(maxQuestionIndex, Math.max(0, primary.currentIndex)),
            remainingSeconds:
                primary.attemptId === secondary.attemptId
                    ? Math.min(primary.remainingSeconds, secondary.remainingSeconds)
                    : primary.remainingSeconds,
            elapsedSeconds:
                primary.attemptId === secondary.attemptId
                    ? Math.max(primary.elapsedSeconds, secondary.elapsedSeconds)
                    : primary.elapsedSeconds,
            visitedQuestionIds: Array.from(
                new Set([
                    ...primary.visitedQuestionIds,
                    ...(primary.attemptId === secondary.attemptId
                        ? secondary.visitedQuestionIds
                        : []),
                ])
            ),
            learningRemainingTimes: (() => {
                const merged: Record<string, number> = {
                    ...(primary.learningRemainingTimes ?? {}),
                };
                if (primary.attemptId === secondary.attemptId && secondary.learningRemainingTimes) {
                    for (const [qId, secs] of Object.entries(secondary.learningRemainingTimes)) {
                        merged[qId] =
                            merged[qId] !== undefined ? Math.min(merged[qId], secs) : secs;
                    }
                }
                return merged;
            })(),
            timedOutQuestionIds: {
                ...(primary.timedOutQuestionIds ?? {}),
                ...(primary.attemptId === secondary.attemptId
                    ? (secondary.timedOutQuestionIds ?? {})
                    : {}),
            },
        };
    } else if (localCandidate) {
        resolved = {
            ...localCandidate,
            currentIndex: Math.min(maxQuestionIndex, Math.max(0, localCandidate.currentIndex)),
        };
    } else if (remoteCandidate) {
        resolved = remoteCandidate;
    }

    if (resolved) {
        const effectiveMode: StudentAttemptMode =
            testPolicyMode === 'mock_only'
                ? 'mock'
                : testPolicyMode === 'instant_only'
                  ? 'instant'
                  : normalizeStudentAttemptMode(resolved.attemptMode);

        if (
            !requestedResumeId &&
            params.preferredAttemptMode &&
            testPolicyMode === 'both' &&
            effectiveMode !== desiredAttemptMode
        ) {
            resolved = null;
        } else {
            const activeQId = params.questions[resolved.currentIndex]?.id;
            if (activeQId && !resolved.visitedQuestionIds.includes(activeQId)) {
                resolved.visitedQuestionIds = [...resolved.visitedQuestionIds, activeQId];
            }
            const nextTrack = params.preferredLanguageTrack
                ? params.preferredLanguageTrack.trim().toLowerCase()
                : resolved.selectedLanguageTrack ?? null;
            resolved = {
                ...resolved,
                attemptMode: effectiveMode,
                selectedLanguageTrack: nextTrack,
            };
            return savePreparedMockAttemptProgress(resolved, { syncRemote: false });
        }
    }

    const nowIso = new Date().toISOString();
    const freshAttemptId = generateAttemptUuid();
    let remotePersisted = false;
    const initialPaperSlice = resolveActiveTestPaperSlice(
        params.test,
        params.questions,
        params.preferredLanguageTrack
    );
    const resolvedTrack =
        (params.preferredLanguageTrack ? params.preferredLanguageTrack.trim().toLowerCase() : null) ??
        initialPaperSlice.selectedTrackId ??
        null;
    const resolvedFirstQuestionId = initialPaperSlice.activeQuestions[0]?.id ?? firstQuestionId;

    const initialMeta = {
        markedForReview: [],
        visitedQuestionIds: resolvedFirstQuestionId ? [resolvedFirstQuestionId] : [],
        currentIndex: 0,
        remainingSeconds: totalDurationSeconds,
        timeSpentByQuestion: {},
        learningRemainingTimes: {},
        timedOutQuestionIds: {},
        attemptMode: desiredAttemptMode,
        selectedLanguageTrack: resolvedTrack,
        updatedAt: nowIso,
    };

    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        try {
            const { data, error } = await supabase
                .from(DB_TABLES.MOCK.ATTEMPTS)
                .insert({
                    id: freshAttemptId,
                    user_id: userId,
                    test_id: testId,
                    start_time: nowIso,
                    time_taken_seconds: 0,
                    score: 0,
                    accuracy: 0,
                    status: 'in_progress',
                    attempt_mode: desiredAttemptMode,
                    selected_language_track: resolvedTrack,
                    answers: { __cbt_meta: initialMeta },
                })
                .select('id, start_time')
                .maybeSingle();

            if (!error && data?.id) {
                remotePersisted = true;
            }
        } catch {
            // Offline fallback keeps generated UUID in local IndexedDB
        }
    }

    const created: PreparedMockActiveAttemptState = {
        attemptId: freshAttemptId,
        testId,
        userId,
        status: 'in_progress',
        attemptMode: desiredAttemptMode,
        startedAt: nowIso,
        updatedAt: nowIso,
        totalDurationSeconds,
        remainingSeconds: totalDurationSeconds,
        elapsedSeconds: 0,
        currentIndex: 0,
        answers: {},
        markedForReview: [],
        visitedQuestionIds: resolvedFirstQuestionId ? [resolvedFirstQuestionId] : [],
        timeSpentByQuestion: {},
        learningRemainingTimes: {},
        timedOutQuestionIds: {},
        selectedLanguageTrack: resolvedTrack,
        remotePersisted,
    };

    return savePreparedMockAttemptProgress(created, { syncRemote: false });
};

/**
 * Finalizes and submits an active prepared mock attempt to `DB_TABLES.MOCK.ATTEMPTS` (`status = 'completed'`),
 * clears the in-flight crash-recovery snapshot, and updates `userId`-scoped attempt history caches (`DEC-0020`).
 */
export const submitPreparedMockAttempt = async (params: {
    state: PreparedMockActiveAttemptState;
    test: any;
    questions: Question[];
    tabSwitchCount?: number;
}): Promise<PreparedMockSubmitResult> => {
    const { state, test, questions } = params;
    const sanitizedTiming = sanitizeTimeSpentMap(state.timeSpentByQuestion);
    const activePaper = resolveActiveTestPaperSlice(test, questions, state.selectedLanguageTrack);
    const resolvedTrack = activePaper.selectedTrackId ?? state.selectedLanguageTrack ?? null;
    const hasClientAnswerKeys = activePaper.activeQuestions.some(
        (q) => typeof q?.correct === 'string' && q.correct.trim() !== ''
    );

    let summary = computePreparedMockScore({
        questions: activePaper.activeQuestions,
        answers: state.answers,
        totalMarks: Number(test?.total_marks ?? activePaper.activeQuestions.length),
        negativeMarks: Number(test?.negative_marks ?? 0),
        passingMarks: Number(test?.passing_marks ?? 0),
        test,
        selectedLanguageTrack: resolvedTrack,
        timeSpentByQuestion: sanitizedTiming,
    });

    const cleanAnswers: Record<string, string> = {};
    for (const [qId, opt] of Object.entries(state.answers)) {
        if (qId !== '__cbt_meta' && typeof opt === 'string' && opt.trim() !== '') {
            cleanAnswers[qId] = opt;
        }
    }

    const nowIso = new Date().toISOString();
    const clientElapsedSeconds = Math.max(1, Math.trunc(state.elapsedSeconds));
    const questionTimesPayload = sanitizedTiming ?? {};
    const attemptMode = normalizeStudentAttemptMode(state.attemptMode);
    const rawTabSwitches = Number(params.tabSwitchCount ?? state.tabSwitchCount ?? 0);
    const safeTabSwitchCount =
        Number.isFinite(rawTabSwitches) && rawTabSwitches >= 0
            ? Math.min(10000, Math.trunc(rawTabSwitches))
            : 0;
    let remoteSynced = false;
    let serverScoredPayload: Record<string, any> | null = null;

    const upsertPayload = {
        id: state.attemptId,
        user_id: state.userId,
        test_id: state.testId,
        start_time: state.startedAt,
        end_time: nowIso,
        time_taken_seconds: clientElapsedSeconds,
        score: hasClientAnswerKeys ? summary.score : 0,
        accuracy: hasClientAnswerKeys ? summary.accuracy : 0,
        status: 'completed' as const,
        attempt_mode: attemptMode,
        is_qualified: hasClientAnswerKeys ? (summary.isQualified ?? true) : true,
        selected_language_track: resolvedTrack,
        section_results: hasClientAnswerKeys ? (summary.sectionResults ?? null) : null,
        answers: cleanAnswers,
        question_times: questionTimesPayload,
        tab_switch_count: safeTabSwitchCount,
    };

    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        try {
            let handledByRpc = false;
            if (typeof (supabase as { rpc?: unknown })?.rpc === 'function') {
                const rpcRes = await supabase.rpc(DB_RPCS.SUBMIT_MOCK_TEST_ATTEMPT, {
                    p_attempt_id: state.attemptId,
                    p_answers: cleanAnswers,
                    p_question_times: questionTimesPayload,
                    p_test_id: state.testId,
                    p_attempt_mode: attemptMode,
                    p_selected_language_track: resolvedTrack,
                    p_client_elapsed_seconds: clientElapsedSeconds,
                    p_started_at: state.startedAt,
                    p_tab_switch_count: safeTabSwitchCount,
                });

                if (rpcRes && typeof rpcRes === 'object' && ('error' in rpcRes || 'data' in rpcRes)) {
                    handledByRpc = true;
                    if (rpcRes.error) throw rpcRes.error;
                    if (rpcRes.data && typeof rpcRes.data === 'object') {
                        serverScoredPayload = rpcRes.data as Record<string, any>;
                        remoteSynced = true;
                    }
                }
            }

            if (!handledByRpc) {
                if (state.remotePersisted) {
                    const updateQuery = supabase
                        .from(DB_TABLES.MOCK.ATTEMPTS)
                        .update({
                            status: 'completed',
                            score: upsertPayload.score,
                            accuracy: upsertPayload.accuracy,
                            time_taken_seconds: clientElapsedSeconds,
                            end_time: nowIso,
                            is_qualified: upsertPayload.is_qualified,
                            selected_language_track: resolvedTrack,
                            section_results: upsertPayload.section_results,
                            answers: cleanAnswers,
                            question_times: questionTimesPayload,
                        })
                        .eq('id', state.attemptId)
                        .eq('user_id', state.userId);

                    if (typeof (updateQuery as any)?.select === 'function') {
                        const { data: updatedRow, error: updateError } = await (updateQuery as any)
                            .select('id')
                            .maybeSingle();
                        if (updateError) throw updateError;
                        if (updatedRow?.id) {
                            remoteSynced = true;
                        } else {
                            const { error: upsertFallbackError } = await supabase
                                .from(DB_TABLES.MOCK.ATTEMPTS)
                                .upsert(upsertPayload, { onConflict: 'id' });
                            if (upsertFallbackError) throw upsertFallbackError;
                            remoteSynced = true;
                        }
                    } else {
                        const { error } = await updateQuery;
                        if (error) throw error;
                        remoteSynced = true;
                    }
                } else {
                    const { error } = await supabase
                        .from(DB_TABLES.MOCK.ATTEMPTS)
                        .upsert(upsertPayload, { onConflict: 'id' });
                    if (error) throw error;
                    remoteSynced = true;
                }
            }
        } catch {
            remoteSynced = false;
        }
    }

    if (!remoteSynced) {
        useSyncStore.getState().addEvent({
            type: 'mock_test_attempt_submit',
            payload: upsertPayload,
        });
    }

    const authoritativeScore =
        serverScoredPayload && Number.isFinite(Number(serverScoredPayload.score))
            ? Number(serverScoredPayload.score)
            : hasClientAnswerKeys
              ? summary.score
              : 0;
    const authoritativeAccuracy =
        serverScoredPayload && Number.isFinite(Number(serverScoredPayload.accuracy))
            ? Number(serverScoredPayload.accuracy)
            : hasClientAnswerKeys
              ? summary.accuracy
              : 0;
    const authoritativeQualified =
        typeof serverScoredPayload?.is_qualified === 'boolean'
            ? serverScoredPayload.is_qualified
            : hasClientAnswerKeys
              ? (summary.isQualified ?? true)
              : true;
    const authoritativeSections = Array.isArray(serverScoredPayload?.section_results)
        ? serverScoredPayload.section_results
        : hasClientAnswerKeys
          ? (summary.sectionResults ?? null)
          : null;
    const authoritativeTimeTaken =
        serverScoredPayload && Number.isFinite(Number(serverScoredPayload.time_taken_seconds))
            ? Number(serverScoredPayload.time_taken_seconds)
            : clientElapsedSeconds;
    const authoritativeEndTime =
        typeof serverScoredPayload?.end_time === 'string' && serverScoredPayload.end_time
            ? serverScoredPayload.end_time
            : nowIso;
    const pendingServerScore = Boolean(!remoteSynced && !hasClientAnswerKeys);

    if (serverScoredPayload) {
        summary = {
            ...summary,
            score: authoritativeScore,
            accuracy: authoritativeAccuracy,
            isQualified: authoritativeQualified,
            ...(typeof serverScoredPayload.correct_count === 'number'
                ? { correctCount: serverScoredPayload.correct_count }
                : {}),
            ...(typeof serverScoredPayload.wrong_count === 'number'
                ? { wrongCount: serverScoredPayload.wrong_count }
                : {}),
            ...(typeof serverScoredPayload.unanswered_count === 'number'
                ? { unansweredCount: serverScoredPayload.unanswered_count }
                : {}),
            ...(authoritativeSections ? { sectionResults: authoritativeSections } : {}),
        };
    }

    await clearActivePreparedMockAttemptCache(
        state.testId,
        state.userId,
        attemptMode,
        state.attemptId
    );

    const completedAttempt: UserTestAttemptItem = {
        id: state.attemptId,
        test_id: state.testId,
        start_time: state.startedAt,
        end_time: authoritativeEndTime,
        time_taken_seconds: authoritativeTimeTaken,
        score: authoritativeScore,
        accuracy: authoritativeAccuracy,
        status: 'completed',
        attempt_mode: attemptMode,
        is_qualified: authoritativeQualified,
        selected_language_track: resolvedTrack,
        section_results: authoritativeSections,
        created_at: state.startedAt,
    };

    upsertCachedUserAttemptSummary(state.userId, state.testId, completedAttempt);

    if (sanitizedTiming) {
        cachePreparedMockAttemptTiming(state.attemptId, sanitizedTiming);
    }
    cachePreparedMockAttemptDetail({
        ...upsertPayload,
        end_time: authoritativeEndTime,
        time_taken_seconds: authoritativeTimeTaken,
        score: authoritativeScore,
        accuracy: authoritativeAccuracy,
        is_qualified: authoritativeQualified,
        section_results: authoritativeSections,
        time_spent_by_question: sanitizedTiming,
        pending_server_score: pendingServerScore,
        integrity_flagged: Boolean(serverScoredPayload?.integrity_flagged),
        tab_switch_count: Number(serverScoredPayload?.tab_switch_count ?? safeTabSwitchCount),
        created_at: state.startedAt,
    });

    syncContinueLearningOnLocalSubmit({
        userId: state.userId,
        testId: state.testId,
        test,
        attempt: completedAttempt,
        answeredCount: Object.keys(cleanAnswers).length,
    });

    return {
        attempt: completedAttempt,
        summary,
        remoteSynced,
    };
};
