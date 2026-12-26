import { db } from '@/lib/db';
import { resolveCanonicalSubject } from '@/features/quiz/services/questionTaxonomyService';
import type { UserQuestionMasteryRecord } from '@/features/quiz/services/masteryService';

/**
 * SOTA #2: Offline-First FSRS v5 Cognitive Digital Twin & Forgetting-Curve Mastery Engine.
 *
 * Computes per-subject/topic memory stability (S), retrievability R(t) = (1 + F * t / S)^C,
 * forgetting-curve decay projections, negative-mark trap vulnerability, and "Mindy's Smart Daily 15"
 * adaptive drill targets strictly from local MindFlowDB telemetry + cached `user_question_mastery`
 * (0ms network latency, zero mock stubs, canonical 15-subject taxonomy).
 */

const FSRS_FACTOR = 19 / 81;
const FSRS_DECAY = -0.5;
const MASTERY_CACHE_PREFIX = 'fsrs_mastery_twin_v1_';
const USER_MASTERY_CACHE_PREFIX = 'user_mastery_cache_v1_';
const ONE_DAY_MS = 86400_000;

export interface RetentionCurvePoint {
  day: number;
  label: string;
  retrievabilityPct: number;
}

export interface SubjectMemoryNode {
  subject: string;
  attempts: number;
  correct: number;
  wrong: number;
  accuracyPct: number;
  stabilityDays: number;
  retrievabilityPct: number;
  daysSinceLastSeen: number;
  trapScore: number; // Higher = more negative-mark prone
  status: 'decaying' | 'trap' | 'strong';
}

export interface CognitiveTwinSnapshot {
  computedAt: number;
  readinessScore: number;
  totalAnalyzedAttempts: number;
  bookmarkCount: number;
  masteryTrackedCount: number;
  dueNowCount: number;
  overdueCount: number;
  avgStabilityDays: number;
  retentionCurve: RetentionCurvePoint[];
  activeExamId?: string | null;
  decayingNodes: SubjectMemoryNode[];
  trapNodes: SubjectMemoryNode[];
  allNodes: SubjectMemoryNode[];
  smartDaily15: {
    questionCount: number;
    focusSubjects: string[];
    decayingSlots: number;
    trapSlots: number;
    speedSlots: number;
    headline: string;
    estimatedGainMarks: number;
  };
}

export interface ComputeCognitiveTwinOptions {
  activeExamId?: string | null;
  masteryRecords?: UserQuestionMasteryRecord[];
}

/**
 * FSRS v5 Power-Law Forgetting Curve Retrievability R(t) in [0, 1].
 */
export function computeFsrsRetrievability(elapsedDays: number, stabilityDays: number): number {
  const safeElapsed = Math.max(0, Number.isFinite(elapsedDays) ? elapsedDays : 0);
  const safeStability = Math.max(0.25, Number.isFinite(stabilityDays) ? stabilityDays : 1);
  const r = Math.pow(1 + FSRS_FACTOR * (safeElapsed / safeStability), FSRS_DECAY);
  return Math.max(0, Math.min(1, r));
}

/**
 * Computes canonical forgetting-curve retention projections across key review horizons.
 */
export function computeRetentionCurve(stabilityDays: number): RetentionCurvePoint[] {
  const safeStability = Math.max(0.5, Number.isFinite(stabilityDays) ? stabilityDays : 3);
  const days = [0, 1, 3, 7, 14, 30];
  return days.map((day) => ({
    day,
    label: day === 0 ? 'Now' : `${day}d`,
    retrievabilityPct: Math.round(computeFsrsRetrievability(day, safeStability) * 100),
  }));
}

interface RawSubjectAccumulator {
  attempts: number;
  correct: number;
  wrong: number;
  lastTimestampMs: number;
  consecutiveStrength: number;
}

const normalizeSubjectName = (raw: unknown): string => {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  return resolveCanonicalSubject(text) || text;
};

/**
 * Builds an offline Cognitive Digital Twin snapshot directly from MindFlowDB history,
 * bookmarks, and cached `user_question_mastery` rows (supporting both current `QuizHistoryRecord`
 * fields and legacy snapshot shapes).
 */
export async function computeCognitiveTwinSnapshot(
  userId?: string | null,
  nowMs: number = Date.now(),
  options?: ComputeCognitiveTwinOptions
): Promise<CognitiveTwinSnapshot> {
  const [historyList, bookmarkList, cachedMasteryEntry] = await Promise.all([
    db.getQuizHistory().catch(() => []),
    db.getAllBookmarks().catch(() => []),
    options?.masteryRecords
      ? Promise.resolve(null)
      : userId
        ? db.getCacheEntry<UserQuestionMasteryRecord[]>(`${USER_MASTERY_CACHE_PREFIX}${userId}`).catch(() => null)
        : Promise.resolve(null),
  ]);

  const masteryRecords: UserQuestionMasteryRecord[] =
    options?.masteryRecords ??
    (Array.isArray(cachedMasteryEntry?.data) ? cachedMasteryEntry.data : []);

  const bySubject = new Map<string, RawSubjectAccumulator>();

  let dueNowCount = 0;
  let overdueCount = 0;
  const masterySubjectsSeen = new Set<string>();

  // 1. Ingest authoritative FSRS `user_question_mastery` records first
  for (const row of masteryRecords) {
    if (!row || !row.question_id) continue;
    const cleanSubj = normalizeSubjectName(row.subject) || 'Static GK';
    masterySubjectsSeen.add(cleanSubj);

    const attempted = Math.max(0, Number(row.times_attempted ?? 0));
    const correct = Math.max(0, Number(row.times_correct ?? 0));
    const wrong = Math.max(0, Number(row.times_incorrect ?? 0));
    const lastTs = Date.parse(row.last_attempted_at || '') || nowMs;
    const dueTs = Date.parse(row.next_review_due_at || '') || 0;

    if (dueTs > 0 && dueTs <= nowMs) {
      dueNowCount += 1;
      if (nowMs - dueTs > ONE_DAY_MS) {
        overdueCount += 1;
      }
    }

    const acc = bySubject.get(cleanSubj) ?? {
      attempts: 0,
      correct: 0,
      wrong: 0,
      lastTimestampMs: 0,
      consecutiveStrength: 0,
    };
    acc.attempts += attempted > 0 ? attempted : 1;
    acc.correct += correct;
    acc.wrong += wrong;
    if (lastTs > acc.lastTimestampMs) acc.lastTimestampMs = lastTs;
    if ((row.consecutive_correct ?? 0) >= 2 || row.mastery_tier === 'MASTERED') {
      acc.consecutiveStrength += 1;
    }
    bySubject.set(cleanSubj, acc);
  }

  // 2. Ingest local QuizHistoryRecord entries (supports `subjectStats` & legacy `subjectBreakdown`)
  for (const entry of historyList || []) {
    const entryAny = entry as Record<string, unknown>;
    const rawTs = Number(entryAny.date ?? entryAny.timestamp ?? entryAny.completedAt ?? entryAny.createdAt ?? nowMs);
    const tsMs = Number.isFinite(rawTs) && rawTs > 0 ? rawTs : nowMs;

    const subjectStats =
      (entryAny.subjectStats as
        | Record<string, { correct?: number; incorrect?: number; attempted?: number; total?: number; wrong?: number }>
        | undefined) ??
      (entryAny.subjectBreakdown as
        | Record<string, { correct?: number; incorrect?: number; attempted?: number; total?: number; wrong?: number }>
        | undefined);

    if (subjectStats && typeof subjectStats === 'object' && Object.keys(subjectStats).length > 0) {
      for (const [subj, stat] of Object.entries(subjectStats)) {
        const cleanSubj = normalizeSubjectName(subj);
        if (!cleanSubj) continue;
        // Avoid double-counting when mastery rows already track the same subject densely
        if (masteryRecords.length >= 25 && masterySubjectsSeen.has(cleanSubj)) {
          const existingAcc = bySubject.get(cleanSubj);
          if (existingAcc && tsMs > existingAcc.lastTimestampMs) {
            existingAcc.lastTimestampMs = tsMs;
          }
          continue;
        }
        const correct = Math.max(0, Number(stat?.correct ?? 0));
        const rawWrong = stat?.incorrect ?? stat?.wrong;
        const rawTotal = stat?.attempted ?? stat?.total;
        const total = Math.max(0, Number(rawTotal ?? correct + Number(rawWrong ?? 0)));
        const wrong = Math.max(0, Number(rawWrong ?? Math.max(0, total - correct)));
        if (total === 0 && correct === 0 && wrong === 0) continue;

        const acc = bySubject.get(cleanSubj) ?? {
          attempts: 0,
          correct: 0,
          wrong: 0,
          lastTimestampMs: 0,
          consecutiveStrength: 0,
        };
        acc.attempts += total;
        acc.correct += correct;
        acc.wrong += wrong;
        if (tsMs > acc.lastTimestampMs) acc.lastTimestampMs = tsMs;
        if (total > 0 && correct / total >= 0.75) acc.consecutiveStrength += 1;
        bySubject.set(cleanSubj, acc);
      }
      continue;
    }

    // Fallback: aggregate from session filters when neither subjectStats nor subjectBreakdown exists
    const filters = (entryAny.filters as Record<string, unknown> | undefined) ?? {};
    const rawSubjects = Array.isArray(filters.subject)
      ? (filters.subject as string[])
      : typeof filters.subject === 'string' && filters.subject.trim()
        ? [filters.subject]
        : ['Static GK'];

    const totalQ = Math.max(1, Number(entryAny.totalQuestions ?? entryAny.total ?? 10));
    const scoreCorrect = Math.max(
      0,
      Math.min(totalQ, Number(entryAny.totalCorrect ?? entryAny.correctCount ?? entryAny.score ?? 0))
    );
    const scoreWrong = Math.max(
      0,
      Number(entryAny.totalIncorrect ?? entryAny.wrongCount ?? Math.max(0, totalQ - scoreCorrect))
    );
    const split = Math.max(1, rawSubjects.length);

    for (const rawSubj of rawSubjects) {
      const cleanSubj = normalizeSubjectName(rawSubj) || 'Static GK';
      if (masteryRecords.length >= 25 && masterySubjectsSeen.has(cleanSubj)) continue;
      const acc = bySubject.get(cleanSubj) ?? {
        attempts: 0,
        correct: 0,
        wrong: 0,
        lastTimestampMs: 0,
        consecutiveStrength: 0,
      };
      acc.attempts += Math.round(totalQ / split);
      acc.correct += Math.round(scoreCorrect / split);
      acc.wrong += Math.round(scoreWrong / split);
      if (tsMs > acc.lastTimestampMs) acc.lastTimestampMs = tsMs;
      if (scoreCorrect / totalQ >= 0.75) acc.consecutiveStrength += 1;
      bySubject.set(cleanSubj, acc);
    }
  }

  // 3. Inspect saved bookmarks to boost priority on subjects the learner explicitly flagged
  for (const bm of bookmarkList || []) {
    const bmAny = bm as Record<string, unknown>;
    const subj = normalizeSubjectName(
      (bmAny.classification as Record<string, unknown> | undefined)?.subject ?? bmAny.subject ?? ''
    );
    if (!subj) continue;
    const acc = bySubject.get(subj) ?? {
      attempts: 1,
      correct: 0,
      wrong: 1,
      lastTimestampMs: nowMs - 3 * ONE_DAY_MS,
      consecutiveStrength: 0,
    };
    acc.wrong += 1;
    acc.attempts += 1;
    bySubject.set(subj, acc);
  }

  const allNodes: SubjectMemoryNode[] = [];
  let totalAnalyzedAttempts = 0;
  let stabilitySum = 0;

  for (const [subject, acc] of bySubject.entries()) {
    const attempts = Math.max(1, acc.attempts);
    totalAnalyzedAttempts += attempts;
    const accuracyRatio = Math.max(0, Math.min(1, acc.correct / attempts));
    const wrongRatio = Math.max(0, Math.min(1, acc.wrong / attempts));

    const baseStability = 1.5 + accuracyRatio * 9.5 + acc.consecutiveStrength * 2.2 - wrongRatio * 3.0;
    const stabilityDays = Math.max(0.5, Number(baseStability.toFixed(2)));
    stabilitySum += stabilityDays;
    const daysSinceLastSeen = Math.max(0, (nowMs - acc.lastTimestampMs) / ONE_DAY_MS);
    const retrievability = computeFsrsRetrievability(daysSinceLastSeen, stabilityDays);
    const retrievabilityPct = Math.round(retrievability * 100);
    const accuracyPct = Math.round(accuracyRatio * 100);
    const trapScore = Math.round(wrongRatio * 70 + (1 - retrievability) * 30);

    const status: SubjectMemoryNode['status'] =
      wrongRatio >= 0.35 ? 'trap' : retrievabilityPct <= 85 ? 'decaying' : 'strong';

    allNodes.push({
      subject,
      attempts,
      correct: acc.correct,
      wrong: acc.wrong,
      accuracyPct,
      stabilityDays,
      retrievabilityPct,
      daysSinceLastSeen: Number(daysSinceLastSeen.toFixed(1)),
      trapScore,
      status,
    });
  }

  allNodes.sort((a, b) => a.retrievabilityPct - b.retrievabilityPct || b.trapScore - a.trapScore);

  const avgStabilityDays =
    allNodes.length > 0 ? Number((stabilitySum / allNodes.length).toFixed(2)) : 3.0;
  const retentionCurve = computeRetentionCurve(avgStabilityDays);

  const decayingNodes = allNodes.filter((n) => n.status === 'decaying').slice(0, 4);
  const trapNodes = allNodes
    .filter((n) => n.status === 'trap')
    .sort((a, b) => b.trapScore - a.trapScore)
    .slice(0, 4);

  const readinessScore =
    allNodes.length === 0
      ? 0
      : Math.round(
          allNodes.reduce((sum, n) => sum + n.accuracyPct * 0.65 + n.retrievabilityPct * 0.35, 0) /
            allNodes.length
        );

  const focusSubjects = Array.from(
    new Set([
      ...trapNodes.slice(0, 2).map((n) => n.subject),
      ...decayingNodes.slice(0, 2).map((n) => n.subject),
    ])
  ).slice(0, 3);

  const decayingSlots = decayingNodes.length > 0 ? 6 : 5;
  const trapSlots = trapNodes.length > 0 ? 5 : 5;
  const speedSlots = 15 - decayingSlots - trapSlots;
  const estimatedGainMarks = Number(
    Math.min(12.5, Math.max(2.0, trapNodes.length * 1.8 + decayingNodes.length * 1.2)).toFixed(1)
  );

  const headline =
    dueNowCount > 0 && focusSubjects.length > 0
      ? `${dueNowCount} due · Refresh ${focusSubjects.slice(0, 2).join(' & ')}`
      : focusSubjects.length > 0
        ? `Refresh ${focusSubjects.slice(0, 2).join(' & ')} before memory decay`
        : 'Start your first 15-Q Smart Baseline Drill with Mindy';

  const snapshot: CognitiveTwinSnapshot = {
    computedAt: nowMs,
    readinessScore,
    totalAnalyzedAttempts,
    bookmarkCount: bookmarkList?.length ?? 0,
    masteryTrackedCount: masteryRecords.length,
    dueNowCount,
    overdueCount,
    avgStabilityDays,
    retentionCurve,
    activeExamId: options?.activeExamId ?? null,
    decayingNodes,
    trapNodes,
    allNodes,
    smartDaily15: {
      questionCount: 15,
      focusSubjects,
      decayingSlots,
      trapSlots,
      speedSlots,
      headline,
      estimatedGainMarks,
    },
  };

  if (userId) {
    db.setCacheEntry(`${MASTERY_CACHE_PREFIX}${userId}`, snapshot).catch(() => {});
  }

  return snapshot;
}

export async function readCachedCognitiveTwin(userId?: string | null): Promise<CognitiveTwinSnapshot | null> {
  if (!userId) return null;
  try {
    const cached = await db.getCacheEntry<CognitiveTwinSnapshot>(`${MASTERY_CACHE_PREFIX}${userId}`);
    return cached?.data ?? null;
  } catch {
    return null;
  }
}
