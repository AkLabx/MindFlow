import { db } from '@/lib/db';

/**
 * SOTA #2: Offline-First FSRS v5 Cognitive Digital Twin & Forgetting-Curve Mastery Engine.
 *
 * Computes per-subject/topic memory stability (S), retrievability R(t) = (1 + F * t / S)^C,
 * negative-mark trap vulnerability, and "Mindy's Smart Daily 15" adaptive drill targets
 * strictly from local MindFlowDB telemetry (0ms network latency, zero mock stubs).
 */

const FSRS_FACTOR = 19 / 81;
const FSRS_DECAY = -0.5;
const MASTERY_CACHE_PREFIX = 'fsrs_mastery_twin_v1_';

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

/**
 * FSRS v5 Power-Law Forgetting Curve Retrievability R(t) in [0, 1].
 */
export function computeFsrsRetrievability(elapsedDays: number, stabilityDays: number): number {
  const safeElapsed = Math.max(0, Number.isFinite(elapsedDays) ? elapsedDays : 0);
  const safeStability = Math.max(0.25, Number.isFinite(stabilityDays) ? stabilityDays : 1);
  const r = Math.pow(1 + FSRS_FACTOR * (safeElapsed / safeStability), FSRS_DECAY);
  return Math.max(0, Math.min(1, r));
}

interface RawSubjectAccumulator {
  attempts: number;
  correct: number;
  wrong: number;
  lastTimestampMs: number;
  consecutiveStrength: number;
}

/**
 * Builds an offline Cognitive Digital Twin snapshot directly from MindFlowDB history & bookmarks.
 */
export async function computeCognitiveTwinSnapshot(
  userId?: string | null,
  nowMs: number = Date.now()
): Promise<CognitiveTwinSnapshot> {
  const [historyList, bookmarkList] = await Promise.all([
    db.getQuizHistory().catch(() => []),
    db.getAllBookmarks().catch(() => []),
  ]);

  const bySubject = new Map<string, RawSubjectAccumulator>();

  for (const entry of historyList || []) {
    const entryAny = entry as Record<string, unknown>;
    const rawTs = Number(entryAny.timestamp ?? entryAny.completedAt ?? entryAny.createdAt ?? nowMs);
    const tsMs = Number.isFinite(rawTs) && rawTs > 0 ? rawTs : nowMs;

    const subjectBreakdown =
      (entryAny.subjectBreakdown as Record<string, { correct?: number; total?: number; wrong?: number }> | undefined) ??
      undefined;

    if (subjectBreakdown && typeof subjectBreakdown === 'object') {
      for (const [subj, stat] of Object.entries(subjectBreakdown)) {
        const cleanSubj = subj.trim();
        if (!cleanSubj) continue;
        const total = Math.max(0, Number(stat?.total ?? 0));
        const correct = Math.max(0, Number(stat?.correct ?? 0));
        const wrong = Math.max(0, Number(stat?.wrong ?? Math.max(0, total - correct)));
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

    // Fallback: aggregate from session filters / questions array
    const filters = (entryAny.filters as Record<string, unknown> | undefined) ?? {};
    const rawSubjects = Array.isArray(filters.subject)
      ? (filters.subject as string[])
      : typeof filters.subject === 'string' && filters.subject.trim()
        ? [filters.subject]
        : ['General Awareness'];

    const totalQ = Math.max(1, Number(entryAny.totalQuestions ?? entryAny.total ?? 10));
    const scoreCorrect = Math.max(0, Math.min(totalQ, Number(entryAny.correctCount ?? entryAny.score ?? 0)));
    const scoreWrong = Math.max(0, Number(entryAny.wrongCount ?? Math.max(0, totalQ - scoreCorrect)));
    const split = Math.max(1, rawSubjects.length);

    for (const rawSubj of rawSubjects) {
      const cleanSubj = String(rawSubj || '').trim();
      if (!cleanSubj) continue;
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

  // Also inspect saved bookmarks to boost priority on subjects the learner explicitly flagged
  for (const bm of bookmarkList || []) {
    const bmAny = bm as Record<string, unknown>;
    const subj = String(
      (bmAny.classification as Record<string, unknown> | undefined)?.subject ??
        bmAny.subject ??
        ''
    ).trim();
    if (!subj) continue;
    const acc = bySubject.get(subj) ?? {
      attempts: 1,
      correct: 0,
      wrong: 1,
      lastTimestampMs: nowMs - 3 * 86400_000,
      consecutiveStrength: 0,
    };
    acc.wrong += 1;
    acc.attempts += 1;
    bySubject.set(subj, acc);
  }

  const allNodes: SubjectMemoryNode[] = [];
  let totalAnalyzedAttempts = 0;

  for (const [subject, acc] of bySubject.entries()) {
    const attempts = Math.max(1, acc.attempts);
    totalAnalyzedAttempts += attempts;
    const accuracyRatio = Math.max(0, Math.min(1, acc.correct / attempts));
    const wrongRatio = Math.max(0, Math.min(1, acc.wrong / attempts));

    // Stability grows with accuracy and repeated mastery streaks; shrinks sharply on high wrong ratios
    const baseStability = 1.5 + accuracyRatio * 9.5 + acc.consecutiveStrength * 2.2 - wrongRatio * 3.0;
    const stabilityDays = Math.max(0.5, Number(baseStability.toFixed(2)));
    const daysSinceLastSeen = Math.max(0, (nowMs - acc.lastTimestampMs) / 86400_000);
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
    focusSubjects.length > 0
      ? `Refresh ${focusSubjects.slice(0, 2).join(' & ')} before memory decay`
      : 'Start your first 15-Q Smart Baseline Drill with Mindy';

  const snapshot: CognitiveTwinSnapshot = {
    computedAt: nowMs,
    readinessScore,
    totalAnalyzedAttempts,
    bookmarkCount: bookmarkList?.length ?? 0,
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
