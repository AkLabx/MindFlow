import { supabase } from '@/lib/supabase';
import { DB_TABLES } from '@/config/dbTables';
import { db } from '@/lib/db';
import {
    ADMIN_TEST_ANALYTICS_IDB_PREFIX,
    ADMIN_TEST_ANALYTICS_STORAGE_PREFIX,
    ATTEMPTS_PAGE_SIZE,
    MAX_ANALYTICS_ATTEMPTS,
    MockTestAnalytics,
    MockTestModeBreakdownSlice,
    MockTestQuestionDiagnostic,
    QUESTION_ID_CHUNK_SIZE,
    ScoreDistributionBucket,
    hasForbiddenPiiKeys,
    memoryTestAnalyticsCache,
    safeReadAnalyticsStorage,
    safeRemoveAnalyticsStorage,
    safeWriteAnalyticsStorage,
    stripHtmlToSnippet,
} from './cmsCacheAndConstants';
import { normalizeStudentAttemptMode } from '@/features/mock-tests/api/mockTestsApi';
import { fetchTestById } from './cmsTestsAndBundlesApi';

const nowMs = (): number =>
    typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();

/**
 * MWG `break-up-long-tasks` cooperative yield helper for long analytics loops.
 */
const yieldToMain = async (): Promise<void> => {
    if (
        typeof globalThis !== 'undefined' &&
        'scheduler' in globalThis &&
        typeof (globalThis as any).scheduler?.yield === 'function'
    ) {
        await (globalThis as any).scheduler.yield();
        return;
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
};

const toRounded = (value: number, decimals: number): number =>
    Number(value.toFixed(decimals));

const sanitizeScoreDistributionBucket = (raw: unknown): ScoreDistributionBucket | null => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    if (hasForbiddenPiiKeys(obj)) return null;

    const validKeys = new Set(['under_40', '40_to_59', '60_to_79', '80_plus']);
    const validTones = new Set(['rose', 'amber', 'indigo', 'emerald']);
    if (
        typeof obj.key !== 'string' ||
        !validKeys.has(obj.key) ||
        typeof obj.label !== 'string' ||
        typeof obj.count !== 'number' ||
        !Number.isFinite(obj.count) ||
        typeof obj.percentage !== 'number' ||
        !Number.isFinite(obj.percentage) ||
        typeof obj.tone !== 'string' ||
        !validTones.has(obj.tone)
    ) {
        return null;
    }

    return {
        key: obj.key as ScoreDistributionBucket['key'],
        label: obj.label,
        count: obj.count,
        percentage: obj.percentage,
        tone: obj.tone as ScoreDistributionBucket['tone'],
    };
};

const sanitizeQuestionDiagnostic = (raw: unknown): MockTestQuestionDiagnostic | null => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    if (hasForbiddenPiiKeys(obj)) return null;

    if (
        typeof obj.questionId !== 'string' ||
        !obj.questionId.trim() ||
        typeof obj.orderIndex !== 'number' ||
        !Number.isFinite(obj.orderIndex) ||
        typeof obj.questionText !== 'string' ||
        typeof obj.correctCount !== 'number' ||
        typeof obj.incorrectCount !== 'number' ||
        typeof obj.skippedCount !== 'number' ||
        typeof obj.attemptedCount !== 'number' ||
        typeof obj.totalEvaluated !== 'number' ||
        typeof obj.accuracyPct !== 'number' ||
        typeof obj.incorrectRatePct !== 'number' ||
        typeof obj.skipRatePct !== 'number'
    ) {
        return null;
    }

    return {
        questionId: obj.questionId,
        orderIndex: obj.orderIndex,
        v1Id: typeof obj.v1Id === 'string' ? obj.v1Id : null,
        questionText: obj.questionText,
        subject: typeof obj.subject === 'string' ? obj.subject : null,
        difficulty: typeof obj.difficulty === 'string' ? obj.difficulty : null,
        correctOption: typeof obj.correctOption === 'string' ? obj.correctOption : null,
        correctCount: obj.correctCount,
        incorrectCount: obj.incorrectCount,
        skippedCount: obj.skippedCount,
        attemptedCount: obj.attemptedCount,
        totalEvaluated: obj.totalEvaluated,
        accuracyPct: obj.accuracyPct,
        incorrectRatePct: obj.incorrectRatePct,
        skipRatePct: obj.skipRatePct,
        isMissingFromBank: Boolean(obj.isMissingFromBank),
    };
};

const toNullableFiniteNumber = (val: unknown): number | null => {
    if (val === null) return null;
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    return null;
};

const sanitizeModeAnalyticsSlice = (raw: unknown): MockTestModeBreakdownSlice | null => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    if (hasForbiddenPiiKeys(obj)) return null;

    if (
        typeof obj.totalAttempts !== 'number' ||
        typeof obj.completedAttempts !== 'number' ||
        typeof obj.inProgressAttempts !== 'number' ||
        typeof obj.abandonedAttempts !== 'number' ||
        typeof obj.uniqueStudents !== 'number' ||
        typeof obj.completionRatePct !== 'number' ||
        typeof obj.passedCount !== 'number' ||
        typeof obj.failedCount !== 'number' ||
        !Array.isArray(obj.scoreDistribution) ||
        !Array.isArray(obj.hardestQuestions) ||
        !Array.isArray(obj.mostSkippedQuestions) ||
        !Array.isArray(obj.allQuestionDiagnostics)
    ) {
        return null;
    }

    const scoreDistribution: ScoreDistributionBucket[] = [];
    for (const item of obj.scoreDistribution) {
        const clean = sanitizeScoreDistributionBucket(item);
        if (!clean) return null;
        scoreDistribution.push(clean);
    }

    const sanitizeDiagArray = (arr: unknown[]): MockTestQuestionDiagnostic[] | null => {
        const out: MockTestQuestionDiagnostic[] = [];
        for (const item of arr) {
            const clean = sanitizeQuestionDiagnostic(item);
            if (!clean) return null;
            out.push(clean);
        }
        return out;
    };

    const hardestQuestions = sanitizeDiagArray(obj.hardestQuestions);
    const mostSkippedQuestions = sanitizeDiagArray(obj.mostSkippedQuestions);
    const allQuestionDiagnostics = sanitizeDiagArray(obj.allQuestionDiagnostics);
    if (!hardestQuestions || !mostSkippedQuestions || !allQuestionDiagnostics) {
        return null;
    }

    return {
        totalAttempts: obj.totalAttempts,
        completedAttempts: obj.completedAttempts,
        inProgressAttempts: obj.inProgressAttempts,
        abandonedAttempts: obj.abandonedAttempts,
        uniqueStudents: obj.uniqueStudents,
        completionRatePct: obj.completionRatePct,
        averageScore: toNullableFiniteNumber(obj.averageScore),
        medianScore: toNullableFiniteNumber(obj.medianScore),
        highestScore: toNullableFiniteNumber(obj.highestScore),
        lowestScore: toNullableFiniteNumber(obj.lowestScore),
        averageAccuracyPct: toNullableFiniteNumber(obj.averageAccuracyPct),
        averageTimeSeconds: toNullableFiniteNumber(obj.averageTimeSeconds),
        hasPassCutoff: Boolean(obj.hasPassCutoff),
        passedCount: obj.passedCount,
        failedCount: obj.failedCount,
        passRatePct: toNullableFiniteNumber(obj.passRatePct),
        scoreDistribution,
        hardestQuestions,
        mostSkippedQuestions,
        allQuestionDiagnostics,
    };
};

const sanitizeCachedMockTestAnalytics = (raw: unknown): MockTestAnalytics | null => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    if (hasForbiddenPiiKeys(obj)) return null;

    if (
        typeof obj.testId !== 'string' ||
        !obj.testId.trim() ||
        typeof obj.testName !== 'string' ||
        typeof obj.seriesName !== 'string' ||
        typeof obj.totalQuestions !== 'number' ||
        typeof obj.totalMarks !== 'number' ||
        typeof obj.passingMarks !== 'number' ||
        typeof obj.negativeMarks !== 'number' ||
        typeof obj.durationMinutes !== 'number' ||
        typeof obj.computedAt !== 'number' ||
        !Number.isFinite(obj.computedAt)
    ) {
        return null;
    }

    const baseSlice = sanitizeModeAnalyticsSlice(obj);
    if (!baseSlice) return null;

    let modeBreakdown: MockTestAnalytics['modeBreakdown'];
    if (obj.modeBreakdown && typeof obj.modeBreakdown === 'object' && !Array.isArray(obj.modeBreakdown)) {
        const mbObj = obj.modeBreakdown as Record<string, unknown>;
        if (hasForbiddenPiiKeys(mbObj)) return null;
        const mockSlice = sanitizeModeAnalyticsSlice(mbObj.mock);
        const instantSlice = sanitizeModeAnalyticsSlice(mbObj.instant);
        if (mockSlice && instantSlice) {
            modeBreakdown = { mock: mockSlice, instant: instantSlice };
        }
    }

    return {
        testId: obj.testId.trim(),
        testName: obj.testName,
        seriesName: obj.seriesName,
        categoryName: typeof obj.categoryName === 'string' ? obj.categoryName : null,
        isPublished: Boolean(obj.isPublished),
        totalQuestions: obj.totalQuestions,
        totalMarks: obj.totalMarks,
        passingMarks: obj.passingMarks,
        negativeMarks: obj.negativeMarks,
        durationMinutes: obj.durationMinutes,
        ...baseSlice,
        ...(modeBreakdown ? { modeBreakdown } : {}),
        computedAt: obj.computedAt,
        isSampled: Boolean(obj.isSampled),
        sampledLimit:
            typeof obj.sampledLimit === 'number' && Number.isFinite(obj.sampledLimit)
                ? obj.sampledLimit
                : MAX_ANALYTICS_ATTEMPTS,
    };
};

interface QuestionAnalyticsMeta {
    qid: string;
    orderIndex: number;
    v1Id: string | null;
    questionText: string;
    subject: string | null;
    difficulty: string | null;
    correctOption: string | null;
    isMissingFromBank: boolean;
}

const aggregateAnalyticsSlice = async ({
    attemptsSlice,
    questionMetaList,
    totalMarks,
    passingMarks,
    respectPassCutoff,
}: {
    attemptsSlice: any[];
    questionMetaList: QuestionAnalyticsMeta[];
    totalMarks: number;
    passingMarks: number;
    respectPassCutoff: boolean;
}): Promise<MockTestModeBreakdownSlice> => {
    const uniqueStudentSet = new Set<string>();
    const completedRows: any[] = [];
    let totalAttempts = 0;
    let completedAttempts = 0;
    let inProgressAttempts = 0;
    let abandonedAttempts = 0;

    const scores: number[] = [];
    let scoreSum = 0;
    let accuracySum = 0;
    let accuracyCount = 0;
    let timeSum = 0;
    let timeCount = 0;

    const hasPassCutoff = respectPassCutoff && passingMarks > 0;
    let passedCount = 0;

    let bucketUnder40 = 0;
    let bucket40To59 = 0;
    let bucket60To79 = 0;
    let bucket80Plus = 0;

    let deadline = nowMs() + 50;

    for (let i = 0; i < attemptsSlice.length; i++) {
        if (nowMs() >= deadline) {
            await yieldToMain();
            deadline = nowMs() + 50;
        }

        const attempt = attemptsSlice[i];
        if (!attempt || typeof attempt !== 'object') continue;
        totalAttempts += 1;

        const uid = typeof attempt.user_id === 'string' ? attempt.user_id.trim() : String(attempt.user_id ?? '').trim();
        if (uid) {
            uniqueStudentSet.add(uid);
        }

        const status = typeof attempt.status === 'string' ? attempt.status.trim() : '';
        if (status === 'in_progress') {
            inProgressAttempts += 1;
            continue;
        }
        if (status === 'abandoned') {
            abandonedAttempts += 1;
            continue;
        }
        if (status !== 'completed') {
            continue;
        }

        completedAttempts += 1;
        completedRows.push(attempt);

        const rawScore = attempt.score;
        const parsedScore =
            rawScore !== null && rawScore !== undefined && rawScore !== '' ? Number(rawScore) : NaN;
        if (Number.isFinite(parsedScore)) {
            scores.push(parsedScore);
            scoreSum += parsedScore;
            if (hasPassCutoff && parsedScore >= passingMarks) {
                passedCount += 1;
            }
            if (totalMarks > 0) {
                const scorePct = (parsedScore / totalMarks) * 100;
                if (scorePct < 40) bucketUnder40 += 1;
                else if (scorePct < 60) bucket40To59 += 1;
                else if (scorePct < 80) bucket60To79 += 1;
                else bucket80Plus += 1;
            }
        }

        const rawAcc = attempt.accuracy;
        const parsedAcc =
            rawAcc !== null && rawAcc !== undefined && rawAcc !== '' ? Number(rawAcc) : NaN;
        if (Number.isFinite(parsedAcc)) {
            accuracySum += parsedAcc;
            accuracyCount += 1;
        }

        const rawTime = attempt.time_taken_seconds;
        const parsedTime =
            rawTime !== null && rawTime !== undefined && rawTime !== '' ? Number(rawTime) : NaN;
        if (Number.isFinite(parsedTime) && parsedTime > 0) {
            timeSum += parsedTime;
            timeCount += 1;
        }
    }

    const uniqueStudents = uniqueStudentSet.size;
    const completionRatePct =
        totalAttempts > 0 ? toRounded((completedAttempts / totalAttempts) * 100, 1) : 0;

    let averageScore: number | null = null;
    let medianScore: number | null = null;
    let highestScore: number | null = null;
    let lowestScore: number | null = null;

    if (scores.length > 0) {
        const sortedScores = [...scores].sort((a, b) => a - b);
        averageScore = toRounded(scoreSum / scores.length, 2);
        lowestScore = sortedScores[0];
        highestScore = sortedScores[sortedScores.length - 1];
        const mid = Math.floor(sortedScores.length / 2);
        const rawMedian =
            sortedScores.length % 2 === 1
                ? sortedScores[mid]
                : (sortedScores[mid - 1] + sortedScores[mid]) / 2;
        medianScore = toRounded(rawMedian, 2);
    }

    const averageAccuracyPct = accuracyCount > 0 ? toRounded(accuracySum / accuracyCount, 1) : null;
    const averageTimeSeconds = timeCount > 0 ? toRounded(timeSum / timeCount, 1) : null;

    const finalPassedCount = hasPassCutoff ? passedCount : completedAttempts;
    const failedCount = hasPassCutoff ? Math.max(0, completedAttempts - passedCount) : 0;
    const passRatePct =
        hasPassCutoff && completedAttempts > 0
            ? toRounded((finalPassedCount / completedAttempts) * 100, 1)
            : null;

    const pctForBucket = (count: number): number =>
        completedAttempts > 0 ? toRounded((count / completedAttempts) * 100, 1) : 0;

    const scoreDistribution: ScoreDistributionBucket[] = [
        {
            key: 'under_40',
            label: '< 40%',
            count: bucketUnder40,
            percentage: pctForBucket(bucketUnder40),
            tone: 'rose',
        },
        {
            key: '40_to_59',
            label: '40% – 59%',
            count: bucket40To59,
            percentage: pctForBucket(bucket40To59),
            tone: 'amber',
        },
        {
            key: '60_to_79',
            label: '60% – 79%',
            count: bucket60To79,
            percentage: pctForBucket(bucket60To79),
            tone: 'indigo',
        },
        {
            key: '80_plus',
            label: '80%+',
            count: bucket80Plus,
            percentage: pctForBucket(bucket80Plus),
            tone: 'emerald',
        },
    ];

    const questionStats = questionMetaList.map(() => ({
        correctCount: 0,
        incorrectCount: 0,
        skippedCount: 0,
    }));

    for (let aIdx = 0; aIdx < completedRows.length; aIdx++) {
        if (nowMs() >= deadline) {
            await yieldToMain();
            deadline = nowMs() + 50;
        }

        const rawAnswers = completedRows[aIdx]?.answers;
        const answersObj =
            rawAnswers && typeof rawAnswers === 'object' && !Array.isArray(rawAnswers)
                ? (rawAnswers as Record<string, unknown>)
                : null;

        for (let qIdx = 0; qIdx < questionMetaList.length; qIdx++) {
            const { qid, correctOption } = questionMetaList[qIdx];
            if (qid === '__cbt_meta') continue;

            const rawSelection = answersObj ? answersObj[qid] : undefined;
            const selected =
                typeof rawSelection === 'string'
                    ? rawSelection.trim()
                    : rawSelection !== null && rawSelection !== undefined && typeof rawSelection !== 'object'
                      ? String(rawSelection).trim()
                      : '';

            if (!selected) {
                questionStats[qIdx].skippedCount += 1;
            } else if (correctOption !== null && selected === correctOption) {
                questionStats[qIdx].correctCount += 1;
            } else {
                questionStats[qIdx].incorrectCount += 1;
            }
        }
    }

    const allQuestionDiagnostics: MockTestQuestionDiagnostic[] = questionMetaList.map((meta, qIdx) => {
        const { correctCount, incorrectCount, skippedCount } = questionStats[qIdx];
        const attemptedCount = correctCount + incorrectCount;
        const totalEvaluated = completedAttempts;

        return {
            questionId: meta.qid,
            orderIndex: meta.orderIndex,
            v1Id: meta.v1Id,
            questionText: meta.questionText,
            subject: meta.subject,
            difficulty: meta.difficulty,
            correctOption: meta.correctOption,
            correctCount,
            incorrectCount,
            skippedCount,
            attemptedCount,
            totalEvaluated,
            accuracyPct: attemptedCount > 0 ? toRounded((correctCount / attemptedCount) * 100, 1) : 0,
            incorrectRatePct: totalEvaluated > 0 ? toRounded((incorrectCount / totalEvaluated) * 100, 1) : 0,
            skipRatePct: totalEvaluated > 0 ? toRounded((skippedCount / totalEvaluated) * 100, 1) : 0,
            isMissingFromBank: meta.isMissingFromBank,
        };
    });

    const hardestQuestions = allQuestionDiagnostics
        .filter((item) => item.attemptedCount > 0)
        .sort((a, b) => {
            if (a.accuracyPct !== b.accuracyPct) return a.accuracyPct - b.accuracyPct;
            if (a.incorrectCount !== b.incorrectCount) return b.incorrectCount - a.incorrectCount;
            return a.orderIndex - b.orderIndex;
        })
        .slice(0, 5);

    const mostSkippedQuestions = allQuestionDiagnostics
        .filter((item) => item.skippedCount > 0)
        .sort((a, b) => {
            if (a.skipRatePct !== b.skipRatePct) return b.skipRatePct - a.skipRatePct;
            if (a.skippedCount !== b.skippedCount) return b.skippedCount - a.skippedCount;
            return a.orderIndex - b.orderIndex;
        })
        .slice(0, 5);

    return {
        totalAttempts,
        completedAttempts,
        inProgressAttempts,
        abandonedAttempts,
        uniqueStudents,
        completionRatePct,
        averageScore,
        medianScore,
        highestScore,
        lowestScore,
        averageAccuracyPct,
        averageTimeSeconds,
        hasPassCutoff,
        passedCount: finalPassedCount,
        failedCount,
        passRatePct,
        scoreDistribution,
        hardestQuestions,
        mostSkippedQuestions,
        allQuestionDiagnostics,
    };
};

/**
 * Pure async analytics aggregator converting raw mock test metadata, attempts, and hydrated questions
 * into a strictly PII-free `MockTestAnalytics` DTO with cooperative 50ms main-thread yielding.
 */
export const computeMockTestAnalytics = async ({
    test,
    attempts,
    questions,
    isSampled = false,
    sampledLimit = MAX_ANALYTICS_ATTEMPTS,
    computedAt = Date.now(),
}: {
    test: any;
    attempts: any[];
    questions: any[];
    isSampled?: boolean;
    sampledLimit?: number;
    computedAt?: number;
}): Promise<MockTestAnalytics> => {
    const testId = String(test?.id ?? '').trim();
    const testName = String(test?.name ?? '').trim() || 'Untitled Test';
    const parentSeries = test?.mock_series ?? test?.test_series;
    const parentCategory = parentSeries?.mock_categories ?? parentSeries?.exam_categories;
    const seriesName = String(parentSeries?.name ?? '').trim() || 'Unassigned Series';
    const categoryName = parentCategory?.name ? String(parentCategory.name).trim() : null;

    const totalMarks = Number.isFinite(Number(test?.total_marks)) ? Number(test.total_marks) : 0;
    const passingMarks = Number.isFinite(Number(test?.passing_marks)) ? Number(test.passing_marks) : 0;
    const negativeMarks = Number.isFinite(Number(test?.negative_marks)) ? Number(test.negative_marks) : 0;
    const durationMinutes = Number.isFinite(Number(test?.duration_minutes)) ? Number(test.duration_minutes) : 0;

    const rawQuestionIds = Array.isArray(test?.question_ids) ? test.question_ids : [];
    const orderedQuestionIds: string[] = [];
    const seenQIds = new Set<string>();
    for (const rawId of rawQuestionIds) {
        const qid = typeof rawId === 'string' ? rawId.trim() : String(rawId ?? '').trim();
        if (!qid || qid === '__cbt_meta' || seenQIds.has(qid)) continue;
        seenQIds.add(qid);
        orderedQuestionIds.push(qid);
    }

    const safeAttempts = Array.isArray(attempts) ? attempts : [];
    const safeQuestions = Array.isArray(questions) ? questions : [];

    const questionMap = new Map<string, any>();
    for (const q of safeQuestions) {
        const qid = typeof q?.id === 'string' ? q.id.trim() : String(q?.id ?? '').trim();
        if (qid) {
            questionMap.set(qid, q);
        }
    }

    const questionMetaList: QuestionAnalyticsMeta[] = orderedQuestionIds.map((qid, orderIndex) => {
        const q = questionMap.get(qid);
        const isMissingFromBank = !q || Boolean(q.deleted_at);
        const correctOption =
            !isMissingFromBank && q?.correct !== null && q?.correct !== undefined
                ? String(q.correct).trim() || null
                : null;
        return {
            qid,
            orderIndex,
            v1Id: !isMissingFromBank && q?.v1_id ? String(q.v1_id).trim() : null,
            questionText: isMissingFromBank
                ? 'Question unavailable or archived in question bank'
                : stripHtmlToSnippet(q?.question) || 'Untitled question',
            subject: !isMissingFromBank && q?.subject ? String(q.subject).trim() : null,
            difficulty: !isMissingFromBank && q?.difficulty ? String(q.difficulty).trim() : null,
            correctOption,
            isMissingFromBank,
        };
    });

    const mockAttempts = safeAttempts.filter(
        (attempt) => normalizeStudentAttemptMode(attempt?.attempt_mode) === 'mock'
    );
    const instantAttempts = safeAttempts.filter(
        (attempt) => normalizeStudentAttemptMode(attempt?.attempt_mode) === 'instant'
    );

    const overallSlice = await aggregateAnalyticsSlice({
        attemptsSlice: safeAttempts,
        questionMetaList,
        totalMarks,
        passingMarks,
        respectPassCutoff: true,
    });

    const mockSlice =
        instantAttempts.length === 0
            ? overallSlice
            : await aggregateAnalyticsSlice({
                  attemptsSlice: mockAttempts,
                  questionMetaList,
                  totalMarks,
                  passingMarks,
                  respectPassCutoff: true,
              });

    const instantSlice =
        instantAttempts.length === 0
            ? await aggregateAnalyticsSlice({
                  attemptsSlice: [],
                  questionMetaList,
                  totalMarks,
                  passingMarks,
                  respectPassCutoff: false,
              })
            : await aggregateAnalyticsSlice({
                  attemptsSlice: instantAttempts,
                  questionMetaList,
                  totalMarks,
                  passingMarks,
                  respectPassCutoff: false,
              });

    return {
        testId,
        testName,
        seriesName,
        categoryName,
        isPublished: Boolean(test?.is_published),
        totalQuestions: orderedQuestionIds.length,
        totalMarks,
        passingMarks,
        negativeMarks,
        durationMinutes,
        ...overallSlice,
        modeBreakdown: {
            mock: mockSlice,
            instant: instantSlice,
        },
        computedAt,
        isSampled,
        sampledLimit,
    };
};

/**
 * Synchronous 0ms cache lookup for PII-free mock test analytics (`DEC-0004`).
 */
export const getCachedMockTestAnalyticsSnapshot = (testId: string): MockTestAnalytics | null => {
    const trimmedTestId = String(testId ?? '').trim();
    if (!trimmedTestId) return null;

    const mem = memoryTestAnalyticsCache.get(trimmedTestId);
    if (mem) {
        const sanitizedMem = sanitizeCachedMockTestAnalytics(mem);
        if (sanitizedMem) return sanitizedMem;
        memoryTestAnalyticsCache.delete(trimmedTestId);
    }

    const storageKey = `${ADMIN_TEST_ANALYTICS_STORAGE_PREFIX}${trimmedTestId}`;
    const stored = safeReadAnalyticsStorage(storageKey);
    if (stored !== null) {
        const sanitized = sanitizeCachedMockTestAnalytics(stored);
        if (sanitized) {
            memoryTestAnalyticsCache.set(trimmedTestId, sanitized);
            return sanitized;
        }
        safeRemoveAnalyticsStorage(storageKey);
    }

    return null;
};

/**
 * Async IndexedDB fallback hydration for PII-free mock test analytics (`MindFlowDB.sync_metadata`).
 */
export const readMockTestAnalyticsIndexedDBCache = async (
    testId: string
): Promise<MockTestAnalytics | null> => {
    const syncSnapshot = getCachedMockTestAnalyticsSnapshot(testId);
    if (syncSnapshot !== null) return syncSnapshot;

    const trimmedTestId = String(testId ?? '').trim();
    if (!trimmedTestId) return null;

    try {
        if (typeof db?.getCacheEntry !== 'function') return null;
        const entry = await db.getCacheEntry<unknown>(`${ADMIN_TEST_ANALYTICS_IDB_PREFIX}${trimmedTestId}`);
        const sanitized = sanitizeCachedMockTestAnalytics(entry?.data);
        if (sanitized) {
            memoryTestAnalyticsCache.set(trimmedTestId, sanitized);
            safeWriteAnalyticsStorage(`${ADMIN_TEST_ANALYTICS_STORAGE_PREFIX}${trimmedTestId}`, sanitized);
            return sanitized;
        }
    } catch {
        // Ignore IndexedDB unavailability
    }

    return null;
};

/**
 * Fetches paginated mock test attempts and chunk-hydrated bank questions, computes a strictly PII-free
 * `MockTestAnalytics` DTO, and writes it across the 3-tier SWR cache (Memory + localStorage + IndexedDB).
 */
export const fetchMockTestAnalytics = async (
    testId: string,
    options?: { testSnapshot?: any }
): Promise<MockTestAnalytics> => {
    const trimmedTestId = String(testId ?? '').trim();
    if (!trimmedTestId) {
        throw new Error('Test ID is required to load analytics.');
    }

    const snap = options?.testSnapshot;
    const hasUsableSnapshot =
        snap &&
        typeof snap === 'object' &&
        String(snap.id ?? '').trim() === trimmedTestId &&
        typeof snap.name === 'string' &&
        Array.isArray(snap.question_ids);

    const test = hasUsableSnapshot ? snap : await fetchTestById(trimmedTestId);
    if (!test) {
        throw new Error('Mock test not found.');
    }

    const allAttempts: any[] = [];
    let offset = 0;
    let isSampled = false;

    while (allAttempts.length < MAX_ANALYTICS_ATTEMPTS) {
        const remaining = MAX_ANALYTICS_ATTEMPTS - allAttempts.length;
        const pageLimit = Math.min(ATTEMPTS_PAGE_SIZE, remaining);
        const { data, error } = await supabase
            .from(DB_TABLES.MOCK.ATTEMPTS)
            .select('id, user_id, status, attempt_mode, score, accuracy, time_taken_seconds, answers, end_time, created_at')
            .eq('test_id', trimmedTestId)
            .order('created_at', { ascending: false })
            .range(offset, offset + pageLimit - 1);

        if (error) throw error;
        const rows = Array.isArray(data) ? data : [];
        allAttempts.push(...rows);

        if (rows.length < pageLimit) {
            break;
        }

        offset += rows.length;
        if (allAttempts.length >= MAX_ANALYTICS_ATTEMPTS) {
            isSampled = true;
            break;
        }
    }

    const rawQIds = Array.isArray(test?.question_ids) ? test.question_ids : [];
    const uniqueQuestionIds = Array.from(
        new Set(
            rawQIds
                .map((id: unknown) => (typeof id === 'string' ? id.trim() : String(id ?? '').trim()))
                .filter((id: string) => Boolean(id) && id !== '__cbt_meta')
        )
    );

    const hydratedQuestions: any[] = [];
    for (let i = 0; i < uniqueQuestionIds.length; i += QUESTION_ID_CHUNK_SIZE) {
        const chunk = uniqueQuestionIds.slice(i, i + QUESTION_ID_CHUNK_SIZE);
        const { data: qRows, error: qError } = await supabase
            .from(DB_TABLES.BANK.QUESTIONS)
            .select('id, v1_id, question, subject, difficulty, correct')
            .is('deleted_at', null)
            .in('id', chunk);

        if (qError) throw qError;
        if (Array.isArray(qRows)) {
            hydratedQuestions.push(...qRows);
        }
    }

    const analytics = await computeMockTestAnalytics({
        test,
        attempts: allAttempts,
        questions: hydratedQuestions,
        isSampled,
        sampledLimit: MAX_ANALYTICS_ATTEMPTS,
    });

    memoryTestAnalyticsCache.set(trimmedTestId, analytics);
    safeWriteAnalyticsStorage(`${ADMIN_TEST_ANALYTICS_STORAGE_PREFIX}${trimmedTestId}`, analytics);
    if (typeof db?.setCacheEntry === 'function') {
        db.setCacheEntry(`${ADMIN_TEST_ANALYTICS_IDB_PREFIX}${trimmedTestId}`, analytics).catch(() => {});
    }

    return analytics;
};
