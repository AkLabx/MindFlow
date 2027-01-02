import { supabase } from '@/lib/supabase';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import { db } from '@/lib/db';
import type { Question } from '@/types/models';
import {
    ContinueLearningItem,
    MOCK_CONTINUE_LEARNING_IDB_PREFIX,
    MOCK_CONTINUE_LEARNING_STORAGE_PREFIX,
    MOCK_LEADERBOARD_IDB_PREFIX,
    MOCK_LEADERBOARD_STORAGE_PREFIX,
    MOCK_SERIES_ATTEMPTS_IDB_PREFIX,
    MOCK_SERIES_ATTEMPTS_STORAGE_PREFIX,
    MOCK_SWR_STALE_TIMES_MS,
    MOCK_TEST_ATTEMPTS_IDB_PREFIX,
    MOCK_TEST_ATTEMPTS_STORAGE_PREFIX,
    PreparedMockActiveAttemptState,
    PreparedMockScoreSummary,
    PreparedMockSubjectBreakdown,
    SeriesProgressStats,
    StudentAttemptMode,
    TestLeaderboardEntry,
    UserTestAttemptItem,
    dedupeAndSortContinueLearningItems,
    extractAttemptAnswersAndMeta,
    findLocallyCompletedAttemptSnapshot,
    getCachedUserTestAttemptsSnapshot,
    isContinueLearningItemVisible,
    isMockCacheFresh,
    isTestAttemptLocallyCompleted,
    memoryContinueLearningCache,
    memoryLeaderboardCache,
    memorySeriesAttemptsCache,
    memoryTestAttemptsCache,
    normalizeStudentAttemptMode,
    parseContinueLearningTimestampMs,
    readCatalogFromSyncCache,
    readLocalActiveAttemptsForTest,
    readLocalActiveAttemptsForUser,
    resolveContinueLearningTestMeta,
    safeReadLocalStorage,
    safeWriteLocalStorage,
    sanitizeContinueLearningItem,
    sanitizeTimeSpentMap,
    sanitizeUserTestAttempt,
} from './mockCacheAndSync';
import { getCachedSeriesBundleSnapshot } from './catalogAndBundles';
import {
    resolveActiveTestPaperSlice,
    resolveEffectiveMeritTotalMarks,
    type MockTestSectionConfig,
    type ResolvedExamSection,
    type SectionScoreResult,
    type TestScoringMode,
} from '../utils/testBlueprint';

/**
 * Projects a raw leaderboard RPC row onto a strict non-sensitive DTO, stripping extraneous payloads such as `answers`.
 */
export const sanitizeLeaderboardEntry = (row: any, index: number): TestLeaderboardEntry => ({
    rank: Number(row?.rank ?? index + 1),
    user_id: String(row?.user_id ?? ''),
    display_name: String(row?.display_name ?? '').trim() || 'MindFlow Aspirant',
    avatar_url: row?.avatar_url ? String(row.avatar_url) : null,
    score: Number(row?.score ?? 0),
    accuracy: Number(row?.accuracy ?? 0),
    time_taken_seconds:
        row?.time_taken_seconds !== null && row?.time_taken_seconds !== undefined
            ? Number(row.time_taken_seconds)
            : null,
    completed_at: row?.completed_at ? String(row.completed_at) : null,
    is_current_user: Boolean(row?.is_current_user),
});

/**
 * Synchronous 0ms cache lookup for privacy-safe mock test leaderboard entries (`DEC-0004`, `DEC-0018`),
 * always re-running `sanitizeLeaderboardEntry` to guarantee `answers` is never exposed.
 */
export const getCachedTestLeaderboardSnapshot = (testId: string): TestLeaderboardEntry[] | null => {
    const trimmedTestId = String(testId ?? '').trim();
    if (!trimmedTestId) return null;

    const mem = memoryLeaderboardCache.get(trimmedTestId);
    if (mem && Array.isArray(mem.entries)) {
        return mem.entries.map((row, idx) => sanitizeLeaderboardEntry(row, idx));
    }

    const stored = safeReadLocalStorage<{ entries: any[]; fetchedAt: number }>(
        `${MOCK_LEADERBOARD_STORAGE_PREFIX}${trimmedTestId}`
    );
    if (stored && Array.isArray(stored.entries)) {
        const sanitized = stored.entries.map((row, idx) => sanitizeLeaderboardEntry(row, idx));
        memoryLeaderboardCache.set(trimmedTestId, {
            entries: sanitized,
            fetchedAt: stored.fetchedAt ?? Date.now(),
        });
        return sanitized;
    }

    return null;
};

/**
 * Async IndexedDB fallback hydration for privacy-safe mock test leaderboard entries (`MindFlowDB.sync_metadata`).
 */
export const readTestLeaderboardIndexedDBCache = async (
    testId: string
): Promise<TestLeaderboardEntry[] | null> => {
    const syncSnapshot = getCachedTestLeaderboardSnapshot(testId);
    if (syncSnapshot !== null) return syncSnapshot;

    const trimmedTestId = String(testId ?? '').trim();
    if (!trimmedTestId) return null;

    try {
        const entry = await db.getCacheEntry<{ entries: any[]; fetchedAt: number }>(
            `${MOCK_LEADERBOARD_IDB_PREFIX}${trimmedTestId}`
        );
        if (entry?.data && Array.isArray(entry.data.entries)) {
            const sanitized = entry.data.entries.map((row, idx) => sanitizeLeaderboardEntry(row, idx));
            const payload = {
                entries: sanitized,
                fetchedAt: entry.data.fetchedAt ?? Date.now(),
            };
            memoryLeaderboardCache.set(trimmedTestId, payload);
            safeWriteLocalStorage(`${MOCK_LEADERBOARD_STORAGE_PREFIX}${trimmedTestId}`, payload);
            return sanitized;
        }
    } catch {
        // Ignore IndexedDB unavailability
    }

    return null;
};

/**
 * Fetches anonymized, privacy-safe rankings for a published mock test via `get_test_leaderboard`.
 */
export const fetchTestLeaderboard = async (
    testId: string,
    limit: number = 50,
    options?: { forceRefresh?: boolean }
): Promise<TestLeaderboardEntry[]> => {
    const trimmedTestId = String(testId ?? '').trim();
    if (!trimmedTestId) return [];

    const safeLimit = Math.max(1, Math.min(Number.isFinite(limit) ? Math.trunc(limit) : 50, 100));

    if (!options?.forceRefresh) {
        const mem = memoryLeaderboardCache.get(trimmedTestId);
        const stored = !mem
            ? safeReadLocalStorage<{ entries: any[]; fetchedAt: number; limit?: number }>(
                  `${MOCK_LEADERBOARD_STORAGE_PREFIX}${trimmedTestId}`
              )
            : null;
        const candidate = mem ?? stored;
        if (
            candidate &&
            Array.isArray(candidate.entries) &&
            isMockCacheFresh(candidate.fetchedAt, MOCK_SWR_STALE_TIMES_MS.LEADERBOARD)
        ) {
            const cachedLimit = (candidate as { limit?: number }).limit;
            if (cachedLimit === undefined || cachedLimit >= safeLimit) {
                const sanitized = candidate.entries
                    .map((row, idx) => sanitizeLeaderboardEntry(row, idx))
                    .slice(0, safeLimit);
                if (!mem) {
                    memoryLeaderboardCache.set(trimmedTestId, {
                        entries: sanitized,
                        fetchedAt: candidate.fetchedAt,
                        limit: cachedLimit,
                    });
                }
                return sanitized;
            }
        }
    }

    if (typeof (supabase as { rpc?: unknown })?.rpc !== 'function') return [];

    const { data, error } = await supabase.rpc(DB_RPCS.MOCK_LEADERBOARD, {
        p_test_id: trimmedTestId,
        p_limit: safeLimit,
    });

    if (error) throw error;
    const entries = (Array.isArray(data) ? data : []).map((row, idx) =>
        sanitizeLeaderboardEntry(row, idx)
    );
    const payload = { entries, fetchedAt: Date.now(), limit: safeLimit };
    memoryLeaderboardCache.set(trimmedTestId, payload);
    safeWriteLocalStorage(`${MOCK_LEADERBOARD_STORAGE_PREFIX}${trimmedTestId}`, payload);
    db.setCacheEntry(`${MOCK_LEADERBOARD_IDB_PREFIX}${trimmedTestId}`, payload).catch(() => {});
    return entries;
};

/**
 * Async IndexedDB fallback hydration for user-scoped attempt history (`MindFlowDB.sync_metadata`).
 */
export const readUserTestAttemptsIndexedDBCache = async (
    testId: string,
    userId?: string | null
): Promise<UserTestAttemptItem[] | null> => {
    const syncSnapshot = getCachedUserTestAttemptsSnapshot(testId, userId);
    if (syncSnapshot !== null) return syncSnapshot;

    const trimmedTestId = String(testId ?? '').trim();
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedTestId || !trimmedUserId) return null;

    const cacheKey = `${trimmedUserId}_${trimmedTestId}`;
    try {
        const entry = await db.getCacheEntry<{ attempts: any[]; fetchedAt: number }>(
            `${MOCK_TEST_ATTEMPTS_IDB_PREFIX}${cacheKey}`
        );
        if (entry?.data && Array.isArray(entry.data.attempts)) {
            const sanitized = entry.data.attempts.map(sanitizeUserTestAttempt);
            const payload = { attempts: sanitized, fetchedAt: entry.data.fetchedAt ?? Date.now() };
            memoryTestAttemptsCache.set(cacheKey, payload);
            safeWriteLocalStorage(`${MOCK_TEST_ATTEMPTS_STORAGE_PREFIX}${cacheKey}`, payload);
            return sanitized;
        }
    } catch {
        // Ignore IndexedDB unavailability
    }

    return null;
};

/**
 * Fetches real `mock_test_attempts` history for the authenticated student (`DEC-0018`),
 * stripping `answers` JSONB and hydrating 0ms local caches (`DEC-0004`).
 */
export const fetchUserTestAttempts = async (
    testId: string,
    userId?: string | null,
    options?: { forceRefresh?: boolean }
): Promise<UserTestAttemptItem[]> => {
    const trimmedTestId = String(testId ?? '').trim();
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedTestId || !trimmedUserId) return [];

    const cacheKey = `${trimmedUserId}_${trimmedTestId}`;
    if (!options?.forceRefresh) {
        const mem = memoryTestAttemptsCache.get(cacheKey);
        const stored = !mem
            ? safeReadLocalStorage<{ attempts: any[]; fetchedAt: number }>(
                  `${MOCK_TEST_ATTEMPTS_STORAGE_PREFIX}${cacheKey}`
              )
            : null;
        const candidate = mem ?? stored;
        if (
            candidate &&
            Array.isArray(candidate.attempts) &&
            isMockCacheFresh(candidate.fetchedAt, MOCK_SWR_STALE_TIMES_MS.ATTEMPTS)
        ) {
            const sanitized = candidate.attempts.map(sanitizeUserTestAttempt);
            if (!mem) {
                memoryTestAttemptsCache.set(cacheKey, {
                    attempts: sanitized,
                    fetchedAt: candidate.fetchedAt,
                });
            }
            return sanitized;
        }
    }

    const { data, error } = await supabase
        .from(DB_TABLES.MOCK.ATTEMPTS)
        .select('id, test_id, start_time, end_time, time_taken_seconds, score, accuracy, status, attempt_mode, is_qualified, selected_language_track, section_results, created_at')
        .eq('test_id', trimmedTestId)
        .eq('user_id', trimmedUserId)
        .order('created_at', { ascending: false });

    if (error) throw error;

    const attempts = (Array.isArray(data) ? data : []).map(sanitizeUserTestAttempt);
    const payload = { attempts, fetchedAt: Date.now() };
    memoryTestAttemptsCache.set(cacheKey, payload);
    safeWriteLocalStorage(`${MOCK_TEST_ATTEMPTS_STORAGE_PREFIX}${cacheKey}`, payload);
    db.setCacheEntry(`${MOCK_TEST_ATTEMPTS_IDB_PREFIX}${cacheKey}`, payload).catch(() => {});

    return attempts;
};

const getAttemptSortTimestampMs = (attempt: UserTestAttemptItem): number => {
    const raw = attempt.end_time || attempt.created_at || attempt.start_time || '';
    const parsed = raw ? Date.parse(raw) : NaN;
    return Number.isFinite(parsed) ? parsed : 0;
};

const isBetterCompletedAttempt = (
    candidate: UserTestAttemptItem,
    currentBest: UserTestAttemptItem
): boolean => {
    const candQualified = candidate.is_qualified !== false;
    const currQualified = currentBest.is_qualified !== false;
    if (candQualified !== currQualified) {
        return candQualified;
    }
    if (candidate.score !== currentBest.score) {
        return candidate.score > currentBest.score;
    }
    const candTime = candidate.time_taken_seconds;
    const currTime = currentBest.time_taken_seconds;
    if (candTime !== currTime) {
        if (candTime !== null && currTime === null) return true;
        if (candTime === null && currTime !== null) return false;
        if (candTime !== null && currTime !== null && candTime !== currTime) {
            return candTime < currTime;
        }
    }
    return getAttemptSortTimestampMs(candidate) > getAttemptSortTimestampMs(currentBest);
};

/**
 * Pure aggregation computing completion rate, best score, average score, accuracy,
 * time spent, and resume targets across a mock test series (`DEC-0018`).
 */
const summarizeBestAttemptsByTest = (
    bestByTestId: Record<string, UserTestAttemptItem>,
    testById: Map<string, any>
) => {
    const completedTestIds = Object.keys(bestByTestId);
    const completedTestsCount = completedTestIds.length;
    let bestScoreMarks: number | null = null;
    let bestScoreTotalMarks: number | null = null;
    let bestScorePercent: number | null = null;
    let averageScorePercent: number | null = null;
    let averageScoreMarks: number | null = null;
    let uniformTotalMarks: number | null = null;
    let overallAccuracyPercent: number | null = null;

    if (completedTestsCount > 0) {
        let sumPercent = 0;
        let sumAccuracy = 0;
        let sumScores = 0;
        let topPercent = -Infinity;
        let topBestAttempt: UserTestAttemptItem | null = null;
        let topTotalMarks = 0;
        const completedTotalMarksSet = new Set<number>();

        for (const testId of completedTestIds) {
            const best = bestByTestId[testId];
            const testMeta = testById.get(testId);
            const rawTotalMarks = resolveEffectiveMeritTotalMarks(testMeta);
            const totalMarks = Number.isFinite(rawTotalMarks) && rawTotalMarks > 0 ? rawTotalMarks : 0;
            completedTotalMarksSet.add(totalMarks);

            const normalizedPct =
                totalMarks > 0 ? (best.score / totalMarks) * 100 : best.accuracy;

            sumPercent += normalizedPct;
            sumAccuracy += best.accuracy;
            sumScores += best.score;

            if (
                !topBestAttempt ||
                normalizedPct > topPercent ||
                (normalizedPct === topPercent && isBetterCompletedAttempt(best, topBestAttempt))
            ) {
                topPercent = normalizedPct;
                topBestAttempt = best;
                topTotalMarks = totalMarks;
            }
        }

        if (topBestAttempt) {
            bestScoreMarks = topBestAttempt.score;
            bestScoreTotalMarks = topTotalMarks > 0 ? topTotalMarks : null;
            bestScorePercent = Number(topPercent.toFixed(1));
        }

        averageScorePercent = Number((sumPercent / completedTestsCount).toFixed(1));
        overallAccuracyPercent = Number((sumAccuracy / completedTestsCount).toFixed(1));

        if (completedTotalMarksSet.size === 1) {
            const [onlyTotalMarks] = Array.from(completedTotalMarksSet);
            if (onlyTotalMarks > 0) {
                uniformTotalMarks = onlyTotalMarks;
                averageScoreMarks = Number((sumScores / completedTestsCount).toFixed(2));
            }
        }
    }

    return {
        completedTestsCount,
        bestScoreMarks,
        bestScoreTotalMarks,
        bestScorePercent,
        averageScorePercent,
        averageScoreMarks,
        uniformTotalMarks,
        overallAccuracyPercent,
    };
};

export const computeSeriesProgressStats = (
    tests: any[],
    attempts: UserTestAttemptItem[],
    options?: { modeFilter?: 'all' | StudentAttemptMode }
): SeriesProgressStats => {
    const validTests = Array.isArray(tests) ? tests.filter((t) => t && t.id) : [];
    const testById = new Map<string, any>();
    for (const test of validTests) {
        testById.set(String(test.id), test);
    }

    const totalTests = validTests.length;
    const allSeriesAttempts = (Array.isArray(attempts) ? attempts : []).filter(
        (attempt) => attempt && attempt.test_id && testById.has(String(attempt.test_id))
    );

    const mockBestByTestId: Record<string, UserTestAttemptItem> = {};
    const instantBestByTestId: Record<string, UserTestAttemptItem> = {};
    const completedByTestIdAndMode: Record<string, { mock?: UserTestAttemptItem; instant?: UserTestAttemptItem }> = {};
    const inProgressModeMap = new Map<string, { mock?: UserTestAttemptItem; instant?: UserTestAttemptItem }>();

    for (const attempt of allSeriesAttempts) {
        const testId = String(attempt.test_id);
        const mode = normalizeStudentAttemptMode(attempt.attempt_mode);
        if (attempt.status === 'completed') {
            if (!completedByTestIdAndMode[testId]) completedByTestIdAndMode[testId] = {};
            const targetBestMap = mode === 'instant' ? instantBestByTestId : mockBestByTestId;
            const prevBest = targetBestMap[testId];
            if (!prevBest || isBetterCompletedAttempt(attempt, prevBest)) {
                targetBestMap[testId] = attempt;
                completedByTestIdAndMode[testId][mode] = attempt;
            }
        } else if (attempt.status === 'in_progress') {
            const currentEntry = inProgressModeMap.get(testId) ?? {};
            const existing = currentEntry[mode];
            if (
                !existing ||
                (Date.parse(attempt.created_at || attempt.start_time || '') || 0) >=
                    (Date.parse(existing.created_at || existing.start_time || '') || 0)
            ) {
                currentEntry[mode] = attempt;
                inProgressModeMap.set(testId, currentEntry);
            }
        }
    }

    const inProgressByTestIdAndMode: Record<string, { mock?: string; instant?: string }> = {};
    for (const [testId, entry] of inProgressModeMap.entries()) {
        inProgressByTestIdAndMode[testId] = {
            ...(entry.mock ? { mock: entry.mock.id } : {}),
            ...(entry.instant ? { instant: entry.instant.id } : {}),
        };
    }

    const modeFilter = options?.modeFilter ?? 'all';
    const filteredAttempts =
        modeFilter === 'all'
            ? allSeriesAttempts
            : allSeriesAttempts.filter(
                  (attempt) => normalizeStudentAttemptMode(attempt.attempt_mode) === modeFilter
              );

    const bestAttemptByTestId: Record<string, UserTestAttemptItem> = {};
    const inProgressAttempts: UserTestAttemptItem[] = [];
    const completedAttempts: UserTestAttemptItem[] = [];
    let totalTimeSpentSeconds = 0;

    for (const attempt of filteredAttempts) {
        const rawTime = Number(attempt.time_taken_seconds ?? 0);
        if (Number.isFinite(rawTime) && rawTime > 0) {
            totalTimeSpentSeconds += rawTime;
        }

        if (attempt.status === 'completed') {
            completedAttempts.push(attempt);
            const testId = String(attempt.test_id);
            const currentBest = bestAttemptByTestId[testId];
            if (!currentBest || isBetterCompletedAttempt(attempt, currentBest)) {
                bestAttemptByTestId[testId] = attempt;
            }
        } else if (attempt.status === 'in_progress') {
            inProgressAttempts.push(attempt);
        }
    }

    inProgressAttempts.sort(
        (a, b) =>
            (Date.parse(b.created_at || b.start_time || '') || 0) -
            (Date.parse(a.created_at || a.start_time || '') || 0)
    );
    const inProgressTestIds = Array.from(
        new Set(inProgressAttempts.map((attempt) => String(attempt.test_id)))
    );
    const activeInProgressAttempt =
        inProgressAttempts.length > 0
            ? {
                  testId: String(inProgressAttempts[0].test_id),
                  attemptId: String(inProgressAttempts[0].id),
              }
            : null;

    completedAttempts.sort(
        (a, b) => getAttemptSortTimestampMs(b) - getAttemptSortTimestampMs(a)
    );
    const latestCompletedTestId =
        completedAttempts.length > 0 ? String(completedAttempts[0].test_id) : null;

    const primarySummary = summarizeBestAttemptsByTest(bestAttemptByTestId, testById);
    const mockSummary = summarizeBestAttemptsByTest(mockBestByTestId, testById);
    const instantCompletedTestsCount = Object.keys(instantBestByTestId).length;
    const completionPercent =
        totalTests > 0 ? Math.round((primarySummary.completedTestsCount / totalTests) * 100) : 0;

    return {
        totalTests,
        completedTestsCount: primarySummary.completedTestsCount,
        inProgressTestIds,
        completionPercent,
        bestScoreMarks: primarySummary.bestScoreMarks,
        bestScoreTotalMarks: primarySummary.bestScoreTotalMarks,
        bestScorePercent: primarySummary.bestScorePercent,
        averageScorePercent: primarySummary.averageScorePercent,
        averageScoreMarks: primarySummary.averageScoreMarks,
        uniformTotalMarks: primarySummary.uniformTotalMarks,
        overallAccuracyPercent: primarySummary.overallAccuracyPercent,
        totalTimeSpentSeconds,
        latestCompletedTestId,
        activeInProgressAttempt,
        bestAttemptByTestId,
        mockCompletedTestsCount: mockSummary.completedTestsCount,
        instantCompletedTestsCount,
        mockBestScoreMarks: mockSummary.bestScoreMarks,
        mockAverageScorePercent: mockSummary.averageScorePercent,
        mockOverallAccuracyPercent: mockSummary.overallAccuracyPercent,
        inProgressByTestIdAndMode,
        completedByTestIdAndMode,
    };
};

const mergeLocalTestAttemptsIntoSeriesList = (
    baseAttempts: UserTestAttemptItem[],
    testIds: string[],
    userId: string
): UserTestAttemptItem[] => {
    const trimmedUserId = String(userId ?? '').trim();
    const byAttemptId = new Map<string, UserTestAttemptItem>();

    for (const rawAttempt of baseAttempts || []) {
        const sanitized = sanitizeUserTestAttempt(rawAttempt);
        if (!sanitized.id || !sanitized.test_id) continue;
        byAttemptId.set(sanitized.id, sanitized);
    }

    const allKnownTestIds = Array.from(
        new Set([
            ...testIds.map((id) => String(id ?? '').trim()).filter(Boolean),
            ...Array.from(byAttemptId.values()).map((a) => a.test_id),
        ])
    );

    if (trimmedUserId) {
        for (const testId of allKnownTestIds) {
            const localAttempts = getCachedUserTestAttemptsSnapshot(testId, trimmedUserId) ?? [];
            for (const localItem of localAttempts) {
                if (!localItem.id) continue;
                const existing = byAttemptId.get(localItem.id);
                if (!existing) {
                    if (
                        localItem.status !== 'in_progress' ||
                        !isTestAttemptLocallyCompleted(testId, localItem.id, trimmedUserId)
                    ) {
                        byAttemptId.set(localItem.id, localItem);
                    }
                    continue;
                }
                if (localItem.status === 'completed' && existing.status !== 'completed') {
                    byAttemptId.set(localItem.id, localItem);
                    continue;
                }
                if (localItem.status === 'in_progress' && existing.status === 'in_progress') {
                    const localTime = localItem.time_taken_seconds ?? 0;
                    const existingTime = existing.time_taken_seconds ?? 0;
                    if (
                        localTime > existingTime ||
                        getAttemptSortTimestampMs(localItem) > getAttemptSortTimestampMs(existing)
                    ) {
                        byAttemptId.set(localItem.id, localItem);
                    }
                }
            }

            for (const localActive of readLocalActiveAttemptsForTest(testId, trimmedUserId)) {
                const existing = byAttemptId.get(localActive.attemptId);
                const localUpdatedMs = Date.parse(localActive.updatedAt || localActive.startedAt || '') || 0;
                const existingMs = existing ? getAttemptSortTimestampMs(existing) : 0;
                if (
                    !existing ||
                    (existing.status === 'in_progress' &&
                        (localUpdatedMs >= existingMs ||
                            localActive.elapsedSeconds >= (existing.time_taken_seconds ?? 0)))
                ) {
                    byAttemptId.set(localActive.attemptId, {
                        id: localActive.attemptId,
                        test_id: localActive.testId,
                        start_time: localActive.startedAt,
                        end_time: null,
                        time_taken_seconds: localActive.elapsedSeconds,
                        score: 0,
                        accuracy: 0,
                        status: 'in_progress',
                        attempt_mode: normalizeStudentAttemptMode(localActive.attemptMode),
                        created_at: localActive.startedAt,
                    });
                }
            }
        }
    }

    return Array.from(byAttemptId.values()).sort(
        (a, b) =>
            (Date.parse(b.created_at || b.start_time || b.end_time || '') || 0) -
            (Date.parse(a.created_at || a.start_time || a.end_time || '') || 0)
    );
};

/**
 * Synchronous 0ms cache lookup for user-scoped attempt history across an entire mock series (`DEC-0004`, `DEC-0018`).
 */
export const getCachedUserSeriesAttemptsSnapshot = (
    seriesId: string,
    userId?: string | null
): UserTestAttemptItem[] | null => {
    const trimmedSeriesId = String(seriesId ?? '').trim();
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedSeriesId || !trimmedUserId) return null;

    const cacheKey = `${trimmedUserId}_${trimmedSeriesId}`;
    const bundleTestIds =
        getCachedSeriesBundleSnapshot(trimmedSeriesId)?.tests.map((t) => String(t?.id ?? '')) ?? [];

    const mem = memorySeriesAttemptsCache.get(cacheKey);
    if (mem && Array.isArray(mem.attempts)) {
        return mergeLocalTestAttemptsIntoSeriesList(
            mem.attempts.map(sanitizeUserTestAttempt),
            bundleTestIds,
            trimmedUserId
        );
    }

    const stored = safeReadLocalStorage<{ attempts: any[]; fetchedAt: number }>(
        `${MOCK_SERIES_ATTEMPTS_STORAGE_PREFIX}${cacheKey}`
    );
    if (stored && Array.isArray(stored.attempts)) {
        const sanitized = stored.attempts.map(sanitizeUserTestAttempt);
        memorySeriesAttemptsCache.set(cacheKey, {
            attempts: sanitized,
            fetchedAt: stored.fetchedAt ?? Date.now(),
        });
        return mergeLocalTestAttemptsIntoSeriesList(sanitized, bundleTestIds, trimmedUserId);
    }

    return null;
};

/**
 * Async IndexedDB fallback hydration for user-scoped series attempts (`MindFlowDB.sync_metadata`).
 */
export const readUserSeriesAttemptsIndexedDBCache = async (
    seriesId: string,
    userId?: string | null
): Promise<UserTestAttemptItem[] | null> => {
    const syncSnapshot = getCachedUserSeriesAttemptsSnapshot(seriesId, userId);
    if (syncSnapshot !== null) return syncSnapshot;

    const trimmedSeriesId = String(seriesId ?? '').trim();
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedSeriesId || !trimmedUserId) return null;

    const cacheKey = `${trimmedUserId}_${trimmedSeriesId}`;
    const bundleTestIds =
        getCachedSeriesBundleSnapshot(trimmedSeriesId)?.tests.map((t) => String(t?.id ?? '')) ?? [];

    try {
        const entry = await db.getCacheEntry<{ attempts: any[]; fetchedAt: number }>(
            `${MOCK_SERIES_ATTEMPTS_IDB_PREFIX}${cacheKey}`
        );
        if (entry?.data && Array.isArray(entry.data.attempts)) {
            const sanitized = entry.data.attempts.map(sanitizeUserTestAttempt);
            const payload = {
                attempts: sanitized,
                fetchedAt: entry.data.fetchedAt ?? Date.now(),
            };
            memorySeriesAttemptsCache.set(cacheKey, payload);
            safeWriteLocalStorage(`${MOCK_SERIES_ATTEMPTS_STORAGE_PREFIX}${cacheKey}`, payload);
            return mergeLocalTestAttemptsIntoSeriesList(sanitized, bundleTestIds, trimmedUserId);
        }
    } catch {
        // Ignore IndexedDB unavailability
    }

    return null;
};

/**
 * Fetches user-scoped attempt summaries across all tests in a series (`DEC-0018`: zero `answers` JSONB),
 * merging offline local attempts and hydrating 0ms Memory/localStorage/IDB caches (`DEC-0004`).
 */
export const fetchUserSeriesAttempts = async (
    seriesId: string,
    testIds: string[],
    userId?: string | null
): Promise<UserTestAttemptItem[]> => {
    const trimmedSeriesId = String(seriesId ?? '').trim();
    const trimmedUserId = String(userId ?? '').trim();
    const cleanTestIds = Array.from(
        new Set((Array.isArray(testIds) ? testIds : []).map((id) => String(id ?? '').trim()).filter(Boolean))
    );
    if (!trimmedSeriesId || !trimmedUserId || cleanTestIds.length === 0) return [];

    let query: any = supabase
        .from(DB_TABLES.MOCK.ATTEMPTS)
        .select('id, test_id, start_time, end_time, time_taken_seconds, score, accuracy, status, attempt_mode, is_qualified, selected_language_track, section_results, created_at')
        .eq('user_id', trimmedUserId);
    if (typeof query.in === 'function') {
        query = query.in('test_id', cleanTestIds);
    }
    if (typeof query.order === 'function') {
        query = query.order('created_at', { ascending: false });
    }

    const { data, error } = await query;
    if (error) throw error;

    const testIdSet = new Set(cleanTestIds);
    const remoteAttempts = (Array.isArray(data) ? data : [])
        .filter((row) => row?.test_id && testIdSet.has(String(row.test_id)))
        .map(sanitizeUserTestAttempt);

    const merged = mergeLocalTestAttemptsIntoSeriesList(
        remoteAttempts,
        cleanTestIds,
        trimmedUserId
    );
    const cacheKey = `${trimmedUserId}_${trimmedSeriesId}`;
    const payload = { attempts: merged, fetchedAt: Date.now() };
    memorySeriesAttemptsCache.set(cacheKey, payload);
    safeWriteLocalStorage(`${MOCK_SERIES_ATTEMPTS_STORAGE_PREFIX}${cacheKey}`, payload);
    db.setCacheEntry?.(`${MOCK_SERIES_ATTEMPTS_IDB_PREFIX}${cacheKey}`, payload)?.catch(() => {});

    return merged;
};

/**
 * Resolves a question's official exam-board key status (`STANDARD | MULTIPLE_ACCEPTED | DELETED_BY_BOARD`),
 * falling back cleanly to legacy `correct` text prefixes for older cached IndexedDB records.
 */
export const resolveOfficialKeyStatus = (
    question?: Partial<Question> | null
): 'STANDARD' | 'MULTIPLE_ACCEPTED' | 'DELETED_BY_BOARD' => {
    if (
        question?.official_key_status === 'DELETED_BY_BOARD' ||
        question?.official_key_status === 'MULTIPLE_ACCEPTED' ||
        question?.official_key_status === 'STANDARD'
    ) {
        return question.official_key_status;
    }
    const rawCorrect = String(question?.correct ?? '').trim();
    if (/^deleted(?:\s|$)/i.test(rawCorrect)) return 'DELETED_BY_BOARD';
    if (/^multiple accepted/i.test(rawCorrect)) return 'MULTIPLE_ACCEPTED';
    return 'STANDARD';
};

/**
 * Pure deterministic answer matcher mirroring PostgreSQL `public._is_question_answer_correct`.
 * - Returns `false` for blank answers and `DELETED_BY_BOARD` questions (callers exclude deleted Qs first).
 * - Checks literal option text BEFORE option-ID (`'a'..'f'`) matching so single-letter option MCQs
 *   (e.g. `["B", "A", "C", "D"]`) never mis-route as option IDs.
 * - Supports `correct_ids[]`, `MULTIPLE_ACCEPTED` pipe-delimited fallback, and legacy `correct` text.
 */
export const isQuestionAnswerCorrect = (
    question: Partial<Question> | null | undefined,
    selectedAnswer: string | null | undefined
): boolean => {
    if (!question) return false;
    const ans = String(selectedAnswer ?? '').trim().toLowerCase();
    if (!ans) return false;

    const status = resolveOfficialKeyStatus(question);
    if (status === 'DELETED_BY_BOARD') return false;

    const options = Array.isArray(question.options)
        ? question.options.map((opt) => String(opt ?? '').trim().toLowerCase())
        : [];
    const correctIds = Array.isArray(question.correct_ids)
        ? question.correct_ids.map((cid) => String(cid ?? '').trim().toLowerCase()).filter(Boolean)
        : [];

    if (correctIds.length > 0) {
        const matchesLiteralOption = options.length > 0 && options.includes(ans);
        if (matchesLiteralOption) {
            return correctIds.some((cid) => {
                if (cid.length !== 1) return false;
                const idx = cid.charCodeAt(0) - 97;
                return idx >= 0 && idx < options.length && options[idx] === ans;
            });
        }
        if (/^[a-f]$/.test(ans)) {
            return correctIds.includes(ans);
        }
        return false;
    }

    const rawCorrect = String(question.correct ?? '').trim();
    if (status === 'MULTIPLE_ACCEPTED' || /^multiple accepted/i.test(rawCorrect)) {
        const colonIdx = rawCorrect.indexOf(':');
        const payload = colonIdx >= 0 ? rawCorrect.slice(colonIdx + 1) : rawCorrect;
        return payload
            .split('|')
            .map((tok) => tok.trim().toLowerCase())
            .filter(Boolean)
            .includes(ans);
    }

    return rawCorrect !== '' && ans === rawCorrect.toLowerCase();
};

/**
 * Pure scoring helper supporting positive marks per question, negative marking (e.g. BPSC -0.33),
 * UPSC/UPPSC/BPSC Pro-Rata Scaling for `DELETED_BY_BOARD`, `MULTIPLE_ACCEPTED` multi-key grading,
 * dual ID/text matching, and structured multi-part Qualifying + Merit scoring.
 */
export const computePreparedMockScore = (params: {
    questions: Question[];
    answers: Record<string, string>;
    totalMarks: number;
    negativeMarks: number;
    passingMarks: number;
    test?: {
        sections?: MockTestSectionConfig[] | null;
        scoring_mode?: TestScoringMode | null;
        merit_total_marks?: number | null;
        total_marks?: number | null;
        question_ids?: string[] | null;
    } | null;
    selectedLanguageTrack?: string | null;
    timeSpentByQuestion?: Record<string, number> | null;
}): PreparedMockScoreSummary => {
    const scoringMode: TestScoringMode =
        params.test?.scoring_mode === 'qualifying_plus_merit' ? 'qualifying_plus_merit' : 'standard';
    const hasBlueprintSections =
        Array.isArray(params.test?.sections) && params.test!.sections.length > 0;

    const resolvedPaper = hasBlueprintSections
        ? resolveActiveTestPaperSlice(params.test, params.questions, params.selectedLanguageTrack)
        : null;
    const activeQuestions =
        resolvedPaper && resolvedPaper.activeQuestions.length > 0
            ? resolvedPaper.activeQuestions
            : params.questions;

    const totalQuestions = activeQuestions.length;
    const paperTotalMarks = Number(params.test?.total_marks ?? params.totalMarks ?? 0);
    const totalMarks = Number(params.totalMarks ?? paperTotalMarks ?? 0);
    const passingMarks = Number(params.passingMarks ?? 0);
    const negativeMarks = Math.abs(Number(params.negativeMarks ?? 0));
    const defaultMarksPerQuestion =
        totalQuestions > 0 && paperTotalMarks > 0
            ? paperTotalMarks / totalQuestions
            : totalQuestions > 0 && totalMarks > 0
              ? totalMarks / totalQuestions
              : 1;

    const sanitizedTiming = sanitizeTimeSpentMap(params.timeSpentByQuestion);

    const evaluateQuestionSlice = (
        qs: Question[],
        baseMarksPerQ: number,
        baseNegPerQ: number
    ) => {
        let deletedCount = 0;
        let correctCount = 0;
        let wrongCount = 0;
        let unansweredCount = 0;
        let timeSpentSeconds = 0;
        for (const q of qs) {
            if (sanitizedTiming && Object.prototype.hasOwnProperty.call(sanitizedTiming, q.id)) {
                timeSpentSeconds += sanitizedTiming[q.id] ?? 0;
            }
            if (resolveOfficialKeyStatus(q) === 'DELETED_BY_BOARD') {
                deletedCount += 1;
                continue;
            }
            const selected = params.answers[q.id];
            if (!selected || String(selected).trim() === '') {
                unansweredCount += 1;
                continue;
            }
            if (isQuestionAnswerCorrect(q, selected)) {
                correctCount += 1;
            } else {
                wrongCount += 1;
            }
        }
        const totalSliceQuestions = qs.length;
        const validQuestions = Math.max(0, totalSliceQuestions - deletedCount);
        const fixedMaxMarks = totalSliceQuestions * baseMarksPerQ;
        const effMarksPerQ = validQuestions > 0 ? fixedMaxMarks / validQuestions : 0;
        const effNegPerQ =
            validQuestions > 0 ? baseNegPerQ * (totalSliceQuestions / validQuestions) : 0;
        const attemptedCount = correctCount + wrongCount;
        const positiveMarks = Number((correctCount * effMarksPerQ).toFixed(2));
        const negativeDeduction = Number((wrongCount * effNegPerQ).toFixed(2));
        const maxPossibleMarks = Number(fixedMaxMarks.toFixed(2));
        const score =
            validQuestions > 0
                ? Number((correctCount * effMarksPerQ - wrongCount * effNegPerQ).toFixed(2))
                : 0;
        const accuracy =
            attemptedCount > 0 ? Number(((correctCount / attemptedCount) * 100).toFixed(2)) : 0;
        return {
            validQuestions,
            deletedCount,
            effectiveMarksPerQuestion: Number(effMarksPerQ.toFixed(4)),
            effectiveNegativeMarks: Number(effNegPerQ.toFixed(4)),
            correctCount,
            wrongCount,
            unansweredCount,
            attemptedCount,
            positiveMarks,
            negativeDeduction,
            maxPossibleMarks,
            score,
            accuracy,
            timeSpentSeconds,
        };
    };

    if (resolvedPaper && resolvedPaper.sections.length > 0) {
        const qMap = new Map(activeQuestions.map((q) => [q.id, q]));
        const sectionResults: SectionScoreResult[] = [];
        let overallCorrect = 0;
        let overallWrong = 0;
        let overallUnanswered = 0;
        let overallDeleted = 0;
        let overallValid = 0;
        let overallPositive = 0;
        let overallNegativeDeduction = 0;
        let overallRawMax = 0;
        let overallRawScore = 0;
        let meritCorrect = 0;
        let meritWrong = 0;
        let meritUnanswered = 0;
        let meritPositive = 0;
        let meritNegativeDeduction = 0;
        let meritScoreSum = 0;
        let meritMaxSum = 0;

        for (const sec of resolvedPaper.sections) {
            const secQuestions = sec.questionIds
                .map((id) => qMap.get(id))
                .filter((q): q is Question => Boolean(q));
            const secMarksPerQ =
                typeof sec.marksPerQuestion === 'number' && sec.marksPerQuestion > 0
                    ? sec.marksPerQuestion
                    : defaultMarksPerQuestion;
            const secNegMarks =
                typeof sec.negativeMarks === 'number' && sec.negativeMarks >= 0
                    ? sec.negativeMarks
                    : negativeMarks;
            const evalRes = evaluateQuestionSlice(secQuestions, secMarksPerQ, secNegMarks);
            const qualifyingMin =
                sec.role === 'qualifying'
                    ? typeof sec.qualifyingMinMarks === 'number' && sec.qualifyingMinMarks > 0
                        ? sec.qualifyingMinMarks
                        : typeof sec.qualifyingMinPercent === 'number' && sec.qualifyingMinPercent > 0
                          ? Math.ceil(evalRes.maxPossibleMarks * (sec.qualifyingMinPercent / 100))
                          : passingMarks > 0
                            ? passingMarks
                            : 0
                    : null;
            const qualified =
                sec.role === 'qualifying' && qualifyingMin !== null
                    ? evalRes.score >= qualifyingMin
                    : true;

            sectionResults.push({
                sectionId: sec.id,
                title: sec.title,
                shortTitle: sec.shortTitle,
                role: sec.role,
                score: evalRes.score,
                maxMarks: evalRes.maxPossibleMarks,
                totalQuestions: secQuestions.length,
                validQuestions: evalRes.validQuestions,
                deletedCount: evalRes.deletedCount,
                effectiveMarksPerQuestion: evalRes.effectiveMarksPerQuestion,
                effectiveNegativeMarks: evalRes.effectiveNegativeMarks,
                correctCount: evalRes.correctCount,
                wrongCount: evalRes.wrongCount,
                unansweredCount: evalRes.unansweredCount,
                accuracy: evalRes.accuracy,
                timeSpentSeconds: evalRes.timeSpentSeconds,
                qualified,
                qualifyingMinMarks: qualifyingMin,
            });

            overallCorrect += evalRes.correctCount;
            overallWrong += evalRes.wrongCount;
            overallUnanswered += evalRes.unansweredCount;
            overallDeleted += evalRes.deletedCount;
            overallValid += evalRes.validQuestions;
            overallPositive += evalRes.positiveMarks;
            overallNegativeDeduction += evalRes.negativeDeduction;
            overallRawMax += evalRes.maxPossibleMarks;
            overallRawScore += evalRes.score;

            if (sec.role === 'merit') {
                meritCorrect += evalRes.correctCount;
                meritWrong += evalRes.wrongCount;
                meritUnanswered += evalRes.unansweredCount;
                meritPositive += evalRes.positiveMarks;
                meritNegativeDeduction += evalRes.negativeDeduction;
                meritScoreSum += evalRes.score;
                meritMaxSum += evalRes.maxPossibleMarks;
            }
        }

        const qualifyingSections = sectionResults.filter((s) => s.role === 'qualifying');
        const meritSections = sectionResults.filter((s) => s.role === 'merit');
        const isQualified =
            qualifyingSections.length === 0 || qualifyingSections.every((s) => s.qualified);
        const attemptedCount = overallCorrect + overallWrong;
        const overallAccuracy =
            attemptedCount > 0 ? Number(((overallCorrect / attemptedCount) * 100).toFixed(2)) : 0;

        if (scoringMode === 'qualifying_plus_merit' && meritSections.length > 0) {
            const resolvedMeritTotal =
                resolveEffectiveMeritTotalMarks(params.test) || Number(meritMaxSum.toFixed(2));
            const meritAttempted = meritCorrect + meritWrong;
            const meritAccuracy =
                meritAttempted > 0
                    ? Number(((meritCorrect / meritAttempted) * 100).toFixed(2))
                    : overallAccuracy;
            const score = Number(meritScoreSum.toFixed(2));
            const rawTotalScore = Number(overallRawScore.toFixed(2));
            const rawTotalMarks = Number(
                (paperTotalMarks > 0 ? paperTotalMarks : overallRawMax).toFixed(2)
            );
            return {
                score,
                accuracy: meritAccuracy,
                correctCount: overallCorrect,
                wrongCount: overallWrong,
                unansweredCount: overallUnanswered,
                attemptedCount,
                totalQuestions,
                validQuestions: overallValid,
                deletedCount: overallDeleted,
                effectiveMarksPerQuestion: Number(defaultMarksPerQuestion.toFixed(4)),
                effectiveNegativeMarks: Number(negativeMarks.toFixed(4)),
                totalMarks: resolvedMeritTotal,
                passingMarks,
                negativeMarks,
                marksPerQuestion: defaultMarksPerQuestion,
                positiveMarks: Number(meritPositive.toFixed(2)),
                negativeDeduction: Number(meritNegativeDeduction.toFixed(2)),
                maxPossibleMarks: resolvedMeritTotal,
                passed: isQualified,
                scoringMode,
                meritScore: score,
                meritTotalMarks: resolvedMeritTotal,
                rawTotalScore,
                rawTotalMarks,
                isQualified,
                qualifyingSections,
                meritSections,
                sectionResults,
            };
        }

        const standardScore = Number(overallRawScore.toFixed(2));
        const passed = passingMarks > 0 ? isQualified && standardScore >= passingMarks : isQualified;
        return {
            score: standardScore,
            accuracy: overallAccuracy,
            correctCount: overallCorrect,
            wrongCount: overallWrong,
            unansweredCount: overallUnanswered,
            attemptedCount,
            totalQuestions,
            validQuestions: overallValid,
            deletedCount: overallDeleted,
            effectiveMarksPerQuestion: Number(defaultMarksPerQuestion.toFixed(4)),
            effectiveNegativeMarks: Number(negativeMarks.toFixed(4)),
            totalMarks,
            passingMarks,
            negativeMarks,
            marksPerQuestion: defaultMarksPerQuestion,
            positiveMarks: Number(overallPositive.toFixed(2)),
            negativeDeduction: Number(overallNegativeDeduction.toFixed(2)),
            maxPossibleMarks: Number(overallRawMax.toFixed(2)),
            passed,
            scoringMode,
            rawTotalScore: standardScore,
            rawTotalMarks: Number(overallRawMax.toFixed(2)),
            isQualified,
            qualifyingSections,
            meritSections,
            sectionResults,
        };
    }

    const flatEval = evaluateQuestionSlice(activeQuestions, defaultMarksPerQuestion, negativeMarks);
    const passed = passingMarks > 0 ? flatEval.score >= passingMarks : true;

    return {
        score: flatEval.score,
        accuracy: flatEval.accuracy,
        correctCount: flatEval.correctCount,
        wrongCount: flatEval.wrongCount,
        unansweredCount: flatEval.unansweredCount,
        attemptedCount: flatEval.attemptedCount,
        totalQuestions,
        validQuestions: flatEval.validQuestions,
        deletedCount: flatEval.deletedCount,
        effectiveMarksPerQuestion: flatEval.effectiveMarksPerQuestion,
        effectiveNegativeMarks: flatEval.effectiveNegativeMarks,
        totalMarks,
        passingMarks,
        negativeMarks,
        marksPerQuestion: defaultMarksPerQuestion,
        positiveMarks: flatEval.positiveMarks,
        negativeDeduction: flatEval.negativeDeduction,
        maxPossibleMarks: flatEval.maxPossibleMarks,
        passed,
        scoringMode,
        isQualified: true,
    };
};

/**
 * Computes subject-wise (or blueprint Part-wise with nested sub-subject rows) breakdown of scores,
 * negative-marking deductions, accuracy, and optional time-spent metrics.
 */
export const computePreparedMockSubjectBreakdown = (
    questions: Question[],
    answers: Record<string, string>,
    marksPerQuestion: number,
    negativeMarks: number,
    timeSpentByQuestion?: Record<string, number> | null,
    resolvedSections?: ResolvedExamSection[] | null
): PreparedMockSubjectBreakdown[] => {
    const parsedNeg = Math.abs(Number(negativeMarks ?? 0));
    const safeNegativeMarks = Number.isFinite(parsedNeg) ? parsedNeg : 0;
    const sanitizedTiming = sanitizeTimeSpentMap(timeSpentByQuestion);

    const buildGroupRows = (
        subsetQuestions: Question[],
        mpq: number,
        neg: number
    ): PreparedMockSubjectBreakdown[] => {
        const hasAnyTiming = Boolean(
            sanitizedTiming &&
                subsetQuestions.some((q) => Object.prototype.hasOwnProperty.call(sanitizedTiming, q.id))
        );
        const subjectMap = new Map<
            string,
            { total: number; correct: number; wrong: number; unanswered: number; timeSeconds: number }
        >();
        let totalTrackedSeconds = 0;

        for (const q of subsetQuestions) {
            const subject =
                (
                    q.subject ||
                    q.classification?.subject ||
                    (q as any)?.properties?.subject ||
                    'General'
                ).trim() || 'General';
            let stats = subjectMap.get(subject);
            if (!stats) {
                stats = { total: 0, correct: 0, wrong: 0, unanswered: 0, timeSeconds: 0 };
                subjectMap.set(subject, stats);
            }
            stats.total += 1;

            if (hasAnyTiming && sanitizedTiming) {
                const qSecs = sanitizedTiming[q.id] ?? 0;
                stats.timeSeconds += qSecs;
                totalTrackedSeconds += qSecs;
            }

            if (resolveOfficialKeyStatus(q) === 'DELETED_BY_BOARD') {
                continue;
            }

            const selected = answers[q.id];
            if (!selected || String(selected).trim() === '') {
                stats.unanswered += 1;
            } else if (isQuestionAnswerCorrect(q, selected)) {
                stats.correct += 1;
            } else {
                stats.wrong += 1;
            }
        }

        const result: PreparedMockSubjectBreakdown[] = [];
        for (const [subject, stats] of subjectMap.entries()) {
            const attempted = stats.correct + stats.wrong;
            const positiveMarks = Number((stats.correct * mpq).toFixed(2));
            const negativeDeduction = Number((stats.wrong * neg).toFixed(2));
            const maxMarks = Number((stats.total * mpq).toFixed(2));
            const marks = Number((stats.correct * mpq - stats.wrong * neg).toFixed(2));
            const accuracy = attempted > 0 ? Number(((stats.correct / attempted) * 100).toFixed(1)) : 0;
            const timeSpentSeconds = hasAnyTiming ? stats.timeSeconds : null;
            const avgSecondsPerQuestion =
                hasAnyTiming && stats.total > 0
                    ? Number((stats.timeSeconds / stats.total).toFixed(1))
                    : null;
            const timeSharePercent =
                hasAnyTiming && totalTrackedSeconds > 0
                    ? Number(((stats.timeSeconds / totalTrackedSeconds) * 100).toFixed(1))
                    : null;

            result.push({
                subject,
                totalQuestions: stats.total,
                attemptedCount: attempted,
                correctCount: stats.correct,
                wrongCount: stats.wrong,
                unansweredCount: stats.unanswered,
                marks,
                positiveMarks,
                negativeDeduction,
                maxMarks,
                accuracy,
                timeSpentSeconds,
                avgSecondsPerQuestion,
                timeSharePercent,
            });
        }

        return result.sort((a, b) => b.totalQuestions - a.totalQuestions || a.subject.localeCompare(b.subject));
    };

    if (Array.isArray(resolvedSections) && resolvedSections.length > 0) {
        const qById = new Map(questions.map((q) => [q.id, q]));
        const hasAnyTimingOverall = Boolean(
            sanitizedTiming &&
                questions.some((q) => Object.prototype.hasOwnProperty.call(sanitizedTiming, q.id))
        );
        const totalTrackedOverall =
            hasAnyTimingOverall && sanitizedTiming
                ? questions.reduce((sum, q) => sum + (sanitizedTiming[q.id] ?? 0), 0)
                : 0;

        const partRows: PreparedMockSubjectBreakdown[] = [];
        for (const sec of resolvedSections) {
            const secQuestions = sec.questionIds
                .map((id) => qById.get(id))
                .filter((q): q is Question => Boolean(q));
            if (secQuestions.length === 0) continue;

            const secMpq =
                typeof sec.marksPerQuestion === 'number' && sec.marksPerQuestion > 0
                    ? sec.marksPerQuestion
                    : marksPerQuestion;
            const secNeg =
                typeof sec.negativeMarks === 'number' && sec.negativeMarks >= 0
                    ? sec.negativeMarks
                    : safeNegativeMarks;

            let correct = 0;
            let wrong = 0;
            let unanswered = 0;
            let deletedCount = 0;
            let secTime = 0;
            for (const q of secQuestions) {
                if (hasAnyTimingOverall && sanitizedTiming) {
                    secTime += sanitizedTiming[q.id] ?? 0;
                }
                if (resolveOfficialKeyStatus(q) === 'DELETED_BY_BOARD') {
                    deletedCount += 1;
                    continue;
                }
                const selected = answers[q.id];
                if (!selected || String(selected).trim() === '') {
                    unanswered += 1;
                } else if (isQuestionAnswerCorrect(q, selected)) {
                    correct += 1;
                } else {
                    wrong += 1;
                }
            }
            const evaluableCount = Math.max(0, secQuestions.length - deletedCount);
            const maxMarks = Number((secQuestions.length * secMpq).toFixed(2));
            const effectiveSecMpq =
                deletedCount > 0 && evaluableCount > 0 ? maxMarks / evaluableCount : secMpq;
            const effectiveSecNeg =
                deletedCount > 0 && evaluableCount > 0 && secMpq > 0
                    ? secNeg * (effectiveSecMpq / secMpq)
                    : secNeg;
            const attempted = correct + wrong;
            const positiveMarks = Number((correct * effectiveSecMpq).toFixed(2));
            const negativeDeduction = Number((wrong * effectiveSecNeg).toFixed(2));
            const marks = Number((correct * effectiveSecMpq - wrong * effectiveSecNeg).toFixed(2));
            const accuracy = attempted > 0 ? Number(((correct / attempted) * 100).toFixed(1)) : 0;
            const qualifyingMinMarks =
                sec.role === 'qualifying'
                    ? typeof sec.qualifyingMinMarks === 'number' && sec.qualifyingMinMarks > 0
                        ? sec.qualifyingMinMarks
                        : typeof sec.qualifyingMinPercent === 'number' && sec.qualifyingMinPercent > 0
                          ? Math.ceil(maxMarks * (sec.qualifyingMinPercent / 100))
                          : null
                    : null;
            const qualified =
                sec.role === 'qualifying' && qualifyingMinMarks !== null
                    ? marks >= qualifyingMinMarks
                    : true;

            const subRows = buildGroupRows(secQuestions, secMpq, secNeg);

            partRows.push({
                subject: sec.title,
                totalQuestions: secQuestions.length,
                attemptedCount: attempted,
                correctCount: correct,
                wrongCount: wrong,
                unansweredCount: unanswered,
                marks,
                positiveMarks,
                negativeDeduction,
                maxMarks,
                accuracy,
                timeSpentSeconds: hasAnyTimingOverall ? secTime : null,
                avgSecondsPerQuestion:
                    hasAnyTimingOverall && secQuestions.length > 0
                        ? Number((secTime / secQuestions.length).toFixed(1))
                        : null,
                timeSharePercent:
                    hasAnyTimingOverall && totalTrackedOverall > 0
                        ? Number(((secTime / totalTrackedOverall) * 100).toFixed(1))
                        : null,
                sectionId: sec.id,
                sectionRole: sec.role,
                qualified,
                qualifyingMinMarks,
                subRows: subRows.length > 1 ? subRows : undefined,
            });
        }
        if (partRows.length > 0) {
            return partRows;
        }
    }

    return buildGroupRows(questions, marksPerQuestion, safeNegativeMarks);
};

/**
 * Pure projection builder for Continue Learning cards (`DEC-0017`, `DEC-0018`):
 * strips raw `answers` JSONB, reconciles offline active/completed attempts,
 * deduplicates to 1 card per `testId` (`in_progress` preferred), pins `in_progress` first,
 * and sorts newest `activityAt` DESC.
 */
export const buildContinueLearningItems = (params: {
    rows: any[];
    userId: string;
    localActiveAttempts?: PreparedMockActiveAttemptState[];
    catalogTests?: any[];
    limit?: number;
    nowMs?: number;
}): ContinueLearningItem[] => {
    const trimmedUserId = String(params.userId ?? '').trim();
    const nowMs = params.nowMs ?? Date.now();
    const limit = params.limit !== undefined ? params.limit : 4;
    const itemsByAttemptId = new Map<string, ContinueLearningItem>();

    for (const row of params.rows || []) {
        const attemptId = String(row?.id ?? '').trim();
        const testId = String(row?.test_id ?? '').trim();
        if (!attemptId || !testId) continue;

        const rawStatus = String(row?.status ?? '').trim();
        if (rawStatus === 'abandoned') continue;
        if (rawStatus !== 'in_progress' && rawStatus !== 'completed') continue;

        const meta = resolveContinueLearningTestMeta(testId, row, params.catalogTests, nowMs);
        if (!meta) continue;

        let status: 'in_progress' | 'completed' = rawStatus;
        const extracted = extractAttemptAnswersAndMeta(row?.answers);
        let answeredCount = Object.keys(extracted.answers).length;
        const totalDurationSeconds =
            meta.durationMinutes > 0 ? Math.round(meta.durationMinutes * 60) : 3600;

        const rawTimeTaken =
            row?.time_taken_seconds !== null && row?.time_taken_seconds !== undefined
                ? Number(row.time_taken_seconds)
                : null;
        let timeTakenSeconds =
            rawTimeTaken !== null && Number.isFinite(rawTimeTaken)
                ? Math.max(0, Math.trunc(rawTimeTaken))
                : null;

        let remainingSeconds: number | null = null;
        if (status === 'in_progress') {
            if (extracted.meta.remainingSeconds !== null) {
                remainingSeconds =
                    meta.durationMinutes > 0
                        ? Math.max(0, Math.min(totalDurationSeconds, extracted.meta.remainingSeconds))
                        : Math.max(0, extracted.meta.remainingSeconds);
            } else if (timeTakenSeconds !== null && meta.durationMinutes > 0) {
                remainingSeconds = Math.max(0, totalDurationSeconds - timeTakenSeconds);
            } else if (meta.durationMinutes > 0) {
                remainingSeconds = totalDurationSeconds;
            }
        }

        let score = Number.isFinite(Number(row?.score)) ? Number(row.score) : 0;
        let accuracy = Number.isFinite(Number(row?.accuracy)) ? Number(row.accuracy) : 0;
        let activityAt =
            status === 'completed'
                ? String(
                      row?.end_time ??
                          row?.created_at ??
                          row?.start_time ??
                          new Date(nowMs).toISOString()
                  )
                : String(
                      extracted.meta.updatedAt ??
                          row?.start_time ??
                          row?.created_at ??
                          new Date(nowMs).toISOString()
                  );

        if (
            status === 'in_progress' &&
            isTestAttemptLocallyCompleted(testId, attemptId, trimmedUserId)
        ) {
            status = 'completed';
            remainingSeconds = null;
            const localCompleted = findLocallyCompletedAttemptSnapshot(
                testId,
                attemptId,
                trimmedUserId
            );
            if (localCompleted) {
                score = localCompleted.score;
                accuracy = localCompleted.accuracy;
                timeTakenSeconds = localCompleted.timeTakenSeconds ?? timeTakenSeconds;
                if (localCompleted.answeredCount !== null) {
                    answeredCount = localCompleted.answeredCount;
                }
                if (localCompleted.activityAt) {
                    activityAt = localCompleted.activityAt;
                }
            }
        }

        itemsByAttemptId.set(attemptId, {
            attemptId,
            testId,
            seriesId: meta.seriesId,
            categoryId: meta.categoryId,
            testName: meta.testName,
            seriesName: meta.seriesName,
            categoryName: meta.categoryName,
            status,
            attemptMode: row?.attempt_mode
                ? normalizeStudentAttemptMode(row.attempt_mode)
                : extracted.meta.attemptMode,
            testAttemptMode: meta.testAttemptMode,
            learningTimerMode: meta.learningTimerMode ?? 'untimed',
            learningQuestionTimeSeconds: meta.learningQuestionTimeSeconds ?? null,
            answeredCount,
            totalQuestions: meta.totalQuestions,
            remainingSeconds,
            durationMinutes: meta.durationMinutes,
            score,
            totalMarks: meta.totalMarks,
            passingMarks: meta.passingMarks,
            accuracy,
            timeTakenSeconds,
            activityAt,
            release_date: meta.release_date,
            expiry_date: meta.expiry_date,
            is_published: meta.is_published,
            series_is_published: meta.series_is_published,
            category_is_active: meta.category_is_active,
        });
    }

    for (const local of params.localActiveAttempts ?? []) {
        if (!local || !local.attemptId || !local.testId || local.status !== 'in_progress') continue;
        if (trimmedUserId && local.userId && local.userId !== trimmedUserId) continue;
        if (isTestAttemptLocallyCompleted(local.testId, local.attemptId, trimmedUserId)) {
            continue;
        }

        const localAnsweredCount =
            local.answers && typeof local.answers === 'object'
                ? Object.keys(local.answers).filter((k) => k !== '__cbt_meta').length
                : 0;
        const localActivityAt = String(
            local.updatedAt || local.startedAt || new Date(nowMs).toISOString()
        );
        const existing = itemsByAttemptId.get(local.attemptId);

        if (existing) {
            if (existing.status === 'completed') continue;
            if (
                parseContinueLearningTimestampMs(localActivityAt) >=
                parseContinueLearningTimestampMs(existing.activityAt)
            ) {
                existing.answeredCount = localAnsweredCount;
                existing.remainingSeconds = local.remainingSeconds;
                existing.timeTakenSeconds = local.elapsedSeconds;
                existing.activityAt = localActivityAt;
            }
            continue;
        }

        const meta = resolveContinueLearningTestMeta(
            local.testId,
            null,
            params.catalogTests,
            nowMs
        );
        if (!meta) continue;

        itemsByAttemptId.set(local.attemptId, {
            attemptId: local.attemptId,
            testId: local.testId,
            seriesId: meta.seriesId,
            categoryId: meta.categoryId,
            testName: meta.testName,
            seriesName: meta.seriesName,
            categoryName: meta.categoryName,
            status: 'in_progress',
            attemptMode: normalizeStudentAttemptMode(local.attemptMode),
            testAttemptMode: meta.testAttemptMode,
            learningTimerMode: meta.learningTimerMode ?? 'untimed',
            learningQuestionTimeSeconds: meta.learningQuestionTimeSeconds ?? null,
            answeredCount: localAnsweredCount,
            totalQuestions: meta.totalQuestions,
            remainingSeconds: local.remainingSeconds,
            durationMinutes: meta.durationMinutes,
            score: 0,
            totalMarks: meta.totalMarks,
            passingMarks: meta.passingMarks,
            accuracy: 0,
            timeTakenSeconds: local.elapsedSeconds,
            activityAt: localActivityAt,
            release_date: meta.release_date,
            expiry_date: meta.expiry_date,
            is_published: meta.is_published,
            series_is_published: meta.series_is_published,
            category_is_active: meta.category_is_active,
        });
    }

    return dedupeAndSortContinueLearningItems(Array.from(itemsByAttemptId.values()), limit);
};

const reconcileCachedContinueLearningItems = (
    rawItems: ContinueLearningItem[],
    userId: string,
    nowMs: number,
    limit: number
): ContinueLearningItem[] => {
    const itemsByAttemptId = new Map<string, ContinueLearningItem>();
    const metaFallbackByTestId = new Map<string, ContinueLearningItem>();

    for (const rawItem of rawItems) {
        const item = sanitizeContinueLearningItem(rawItem);
        if (!item || !isContinueLearningItemVisible(item, nowMs)) continue;
        metaFallbackByTestId.set(item.testId, item);

        if (
            item.status === 'in_progress' &&
            isTestAttemptLocallyCompleted(item.testId, item.attemptId, userId)
        ) {
            const localCompleted = findLocallyCompletedAttemptSnapshot(
                item.testId,
                item.attemptId,
                userId
            );
            item.status = 'completed';
            item.remainingSeconds = null;
            if (localCompleted) {
                item.score = localCompleted.score;
                item.accuracy = localCompleted.accuracy;
                item.timeTakenSeconds = localCompleted.timeTakenSeconds ?? item.timeTakenSeconds;
                if (localCompleted.answeredCount !== null) {
                    item.answeredCount = localCompleted.answeredCount;
                }
                if (localCompleted.activityAt) {
                    item.activityAt = localCompleted.activityAt;
                }
            }
        }

        itemsByAttemptId.set(item.attemptId, item);
    }

    for (const local of readLocalActiveAttemptsForUser(userId)) {
        const localAnsweredCount =
            local.answers && typeof local.answers === 'object'
                ? Object.keys(local.answers).filter((k) => k !== '__cbt_meta').length
                : 0;
        const localActivityAt = String(
            local.updatedAt || local.startedAt || new Date(nowMs).toISOString()
        );
        const existing = itemsByAttemptId.get(local.attemptId);

        if (existing) {
            if (existing.status === 'completed') continue;
            if (
                parseContinueLearningTimestampMs(localActivityAt) >=
                parseContinueLearningTimestampMs(existing.activityAt)
            ) {
                existing.answeredCount = localAnsweredCount;
                existing.remainingSeconds = local.remainingSeconds;
                existing.timeTakenSeconds = local.elapsedSeconds;
                existing.activityAt = localActivityAt;
            }
            continue;
        }

        const meta = resolveContinueLearningTestMeta(local.testId, null, undefined, nowMs);
        const cachedMeta = metaFallbackByTestId.get(local.testId);
        if (!meta && !cachedMeta) continue;

        itemsByAttemptId.set(local.attemptId, {
            attemptId: local.attemptId,
            testId: local.testId,
            seriesId: meta?.seriesId ?? cachedMeta?.seriesId ?? null,
            categoryId: meta?.categoryId ?? cachedMeta?.categoryId ?? null,
            testName: meta?.testName ?? cachedMeta?.testName ?? 'Untitled Mock Test',
            seriesName: meta?.seriesName ?? cachedMeta?.seriesName ?? 'Mock Series',
            categoryName: meta?.categoryName ?? cachedMeta?.categoryName ?? 'Mock Test',
            status: 'in_progress',
            attemptMode: normalizeStudentAttemptMode(local.attemptMode),
            ...(meta?.testAttemptMode || cachedMeta?.testAttemptMode
                ? { testAttemptMode: meta?.testAttemptMode ?? cachedMeta?.testAttemptMode }
                : {}),
            learningTimerMode:
                meta?.learningTimerMode ?? cachedMeta?.learningTimerMode ?? 'untimed',
            learningQuestionTimeSeconds:
                meta?.learningQuestionTimeSeconds ??
                cachedMeta?.learningQuestionTimeSeconds ??
                null,
            answeredCount: localAnsweredCount,
            totalQuestions: meta?.totalQuestions ?? cachedMeta?.totalQuestions ?? 0,
            remainingSeconds: local.remainingSeconds,
            durationMinutes: meta?.durationMinutes ?? cachedMeta?.durationMinutes ?? 0,
            score: 0,
            totalMarks: meta?.totalMarks ?? cachedMeta?.totalMarks ?? 0,
            passingMarks: meta?.passingMarks ?? cachedMeta?.passingMarks ?? 0,
            accuracy: 0,
            timeTakenSeconds: local.elapsedSeconds,
            activityAt: localActivityAt,
            release_date: meta?.release_date ?? cachedMeta?.release_date ?? null,
            expiry_date: meta?.expiry_date ?? cachedMeta?.expiry_date ?? null,
            is_published: meta?.is_published ?? cachedMeta?.is_published ?? true,
            series_is_published:
                meta?.series_is_published ?? cachedMeta?.series_is_published ?? true,
            category_is_active: meta?.category_is_active ?? cachedMeta?.category_is_active ?? true,
        });
    }

    return dedupeAndSortContinueLearningItems(Array.from(itemsByAttemptId.values()), limit);
};

/**
 * Synchronous 0ms cache lookup for Continue Learning items (`DEC-0004`, `DEC-0017`, `DEC-0018`),
 * re-validating visibility & schedule window and overlaying active offline attempts in 0ms.
 */
export const getCachedContinueLearningSnapshot = (
    userId?: string | null,
    nowMs: number = Date.now(),
    limit: number = 4
): ContinueLearningItem[] | null => {
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedUserId) return null;

    const mem = memoryContinueLearningCache.get(trimmedUserId);
    if (mem && Array.isArray(mem.items)) {
        return reconcileCachedContinueLearningItems(mem.items, trimmedUserId, nowMs, limit);
    }

    const stored = safeReadLocalStorage<{ items: ContinueLearningItem[]; fetchedAt: number }>(
        `${MOCK_CONTINUE_LEARNING_STORAGE_PREFIX}${trimmedUserId}`
    );
    if (stored && Array.isArray(stored.items)) {
        const sanitized = stored.items
            .map(sanitizeContinueLearningItem)
            .filter((item): item is ContinueLearningItem => Boolean(item));
        memoryContinueLearningCache.set(trimmedUserId, {
            items: sanitized,
            fetchedAt: stored.fetchedAt ?? Date.now(),
        });
        return reconcileCachedContinueLearningItems(sanitized, trimmedUserId, nowMs, limit);
    }

    const localActive = readLocalActiveAttemptsForUser(trimmedUserId);
    if (localActive.length > 0) {
        const projected = buildContinueLearningItems({
            rows: [],
            userId: trimmedUserId,
            localActiveAttempts: localActive,
            catalogTests: readCatalogFromSyncCache()?.tests,
            limit,
            nowMs,
        });
        if (projected.length > 0) {
            return projected;
        }
    }

    return null;
};

/**
 * Async IndexedDB fallback hydration for Continue Learning items (`MindFlowDB.sync_metadata`).
 */
export const readContinueLearningIndexedDBCache = async (
    userId?: string | null,
    nowMs: number = Date.now(),
    limit: number = 4
): Promise<ContinueLearningItem[] | null> => {
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedUserId) return null;

    const hasSyncCache =
        memoryContinueLearningCache.has(trimmedUserId) ||
        safeReadLocalStorage<unknown>(`${MOCK_CONTINUE_LEARNING_STORAGE_PREFIX}${trimmedUserId}`) !==
            null;

    if (hasSyncCache) {
        return getCachedContinueLearningSnapshot(trimmedUserId, nowMs, limit);
    }

    try {
        const entry = await db.getCacheEntry<{
            items: ContinueLearningItem[];
            fetchedAt: number;
        }>(`${MOCK_CONTINUE_LEARNING_IDB_PREFIX}${trimmedUserId}`);
        if (entry?.data && Array.isArray(entry.data.items)) {
            const sanitized = entry.data.items
                .map(sanitizeContinueLearningItem)
                .filter((item): item is ContinueLearningItem => Boolean(item));
            const payload = {
                items: sanitized,
                fetchedAt: entry.data.fetchedAt ?? Date.now(),
            };
            memoryContinueLearningCache.set(trimmedUserId, payload);
            safeWriteLocalStorage(
                `${MOCK_CONTINUE_LEARNING_STORAGE_PREFIX}${trimmedUserId}`,
                payload
            );
            return reconcileCachedContinueLearningItems(sanitized, trimmedUserId, nowMs, limit);
        }
    } catch {
        // Ignore IndexedDB unavailability
    }

    return getCachedContinueLearningSnapshot(trimmedUserId, nowMs, limit);
};

/**
 * Fetches recent `in_progress` and `completed` prepared mock-test attempts for the authenticated student,
 * reconciles offline local sessions, persists a 12-item privacy-safe cache (`DEC-0018`),
 * and returns up to `options?.limit ?? 4` sorted items (`DEC-0004`, `DEC-0017`).
 */
export const fetchContinueLearningItems = async (
    userId?: string | null,
    options?: { limit?: number; nowMs?: number }
): Promise<ContinueLearningItem[]> => {
    const trimmedUserId = String(userId ?? '').trim();
    if (!trimmedUserId) return [];

    const nowMs = options?.nowMs ?? Date.now();
    const requestedLimit =
        options?.limit !== undefined && Number.isFinite(options.limit)
            ? Math.max(0, Math.trunc(options.limit))
            : 4;
    const cacheLimit = Math.max(12, requestedLimit);

    let query: any = supabase
        .from(DB_TABLES.MOCK.ATTEMPTS)
        .select(
            `id, test_id, user_id, start_time, end_time, time_taken_seconds, score, accuracy, status, attempt_mode, is_qualified, selected_language_track, answers, created_at, ${DB_TABLES.MOCK.TESTS}!inner(id, series_id, name, attempt_mode, learning_timer_mode, learning_question_time_seconds, duration_minutes, total_marks, passing_marks, negative_marks, sections, scoring_mode, merit_total_marks, question_ids, is_published, release_date, expiry_date, ${DB_TABLES.MOCK.SERIES}!inner(id, category_id, name, is_published, ${DB_TABLES.MOCK.CATEGORIES}!inner(id, name, is_active)))`
        )
        .eq('user_id', trimmedUserId);
    if (typeof query.in === 'function') {
        query = query.in('status', ['in_progress', 'completed']);
    }
    if (typeof query.order === 'function') {
        query = query.order('created_at', { ascending: false });
    }
    if (typeof query.limit === 'function') {
        query = query.limit(25);
    }

    const { data, error } = await query;
    if (error) throw error;

    const fullItems = buildContinueLearningItems({
        rows: Array.isArray(data) ? data : [],
        userId: trimmedUserId,
        localActiveAttempts: readLocalActiveAttemptsForUser(trimmedUserId),
        catalogTests: readCatalogFromSyncCache()?.tests,
        limit: cacheLimit,
        nowMs,
    });

    const payload = { items: fullItems, fetchedAt: Date.now() };
    memoryContinueLearningCache.set(trimmedUserId, payload);
    safeWriteLocalStorage(`${MOCK_CONTINUE_LEARNING_STORAGE_PREFIX}${trimmedUserId}`, payload);
    db.setCacheEntry?.(`${MOCK_CONTINUE_LEARNING_IDB_PREFIX}${trimmedUserId}`, payload)?.catch(
        () => {}
    );

    return fullItems.slice(0, requestedLimit);
};
