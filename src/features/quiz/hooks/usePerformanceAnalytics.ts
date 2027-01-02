import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../../lib/supabase';
import { db } from '../../../lib/db';
import { DB_TABLES, DB_RPCS } from '../../../config/dbTables';
import { ROUTES } from '../../../config/routes';
import { useAuth } from '@/features/auth';
import {
  ContinueLearningItem,
  MOCK_CACHE_INVALIDATED_EVENT,
  getCachedContinueLearningSnapshot,
  readContinueLearningIndexedDBCache,
} from '@/features/mock-tests/api/mockTestsApi';
import type { SavedQuiz } from '../types';
import { resolveQuestionOptionKeyV4 } from '../utils/quizV4Adapter';

export type ProgressModeFilter = 'all' | 'mock' | 'learning';

export interface SubjectPerformanceStat {
  attempted: number;
  correct: number;
  incorrect: number;
  skipped: number;
}

export interface WeakTopicRecommendation {
  key: string;
  subject: string;
  topic?: string;
  attempted: number;
  correct: number;
  incorrect: number;
  accuracy: number;
}

export interface DailyActivityPoint {
  dateKey: string;
  label: string;
  sessions: number;
  timeSeconds: number;
  isToday: boolean;
}

export interface LifetimeSessionEntry {
  id: string;
  title: string;
  subtitle?: string;
  source: 'custom' | 'mock';
  mode: 'mock' | 'learning';
  timestamp: number;
  shortDate: string;
  totalQuestions: number;
  attempted: number;
  correct: number;
  incorrect: number;
  skipped: number;
  accuracy: number;
  timeSeconds: number;
  score?: number | null;
  totalMarks?: number | null;
  isQualified?: boolean | null;
  route: string;
}

export interface ModeSliceMetrics {
  total_quizzes: number;
  custom_quizzes_count: number;
  prepared_mocks_count: number;
  total_correct: number;
  total_incorrect: number;
  total_skipped: number;
  total_attempted: number;
  total_time_spent: number;
  total_questions: number;
  average_accuracy: number;
  subject_stats: Record<string, SubjectPerformanceStat>;
  accuracy_trend: LifetimeSessionEntry[];
  recent_sessions: LifetimeSessionEntry[];
  weak_topics: WeakTopicRecommendation[];
}

export interface PerformanceMetrics {
  total_quizzes: number;
  total_correct: number;
  total_incorrect: number;
  total_skipped: number;
  total_time_spent: number;
  total_questions: number;
  average_accuracy: number;
  subject_stats: Record<string, SubjectPerformanceStat>;
  // Additive v1.0.386.9.7.8.3 lifetime analytics fields
  total_attempted?: number;
  custom_quizzes_count?: number;
  prepared_mocks_count?: number;
  current_streak_days?: number;
  best_streak_days?: number;
  studied_today?: boolean;
  active_days_last_7?: DailyActivityPoint[];
  accuracy_trend?: LifetimeSessionEntry[];
  recent_sessions?: LifetimeSessionEntry[];
  weak_topics?: WeakTopicRecommendation[];
  by_mode?: Record<ProgressModeFilter, ModeSliceMetrics>;
  source?: 'cache' | 'network';
}

const LIFETIME_PROGRESS_IDB_PREFIX = 'lifetime_progress_analytics_v1_';

const TRACK_KEY_TO_SUBJECT: Record<string, string> = {
  rc: 'English',
  lit: 'English',
  grammar: 'English',
  english: 'English',
  gs: 'General Studies',
  science: 'Science',
  math: 'Mathematics',
  maths: 'Mathematics',
  mathematics: 'Mathematics',
  reasoning: 'Reasoning',
  hindi: 'Hindi',
  polity: 'Polity',
  history: 'History',
  geography: 'Geography',
  economy: 'Economy',
  ca: 'Current Affairs',
};

const KNOWN_SUBJECT_KEYWORDS: Array<{ pattern: RegExp; subject: string }> = [
  { pattern: /\b(current affairs|eduteria|ca\s*202\d)\b/i, subject: 'Current Affairs' },
  { pattern: /\b(english|reading comprehension|grammar|literature|vocab)\b/i, subject: 'English' },
  { pattern: /\b(hindi|हिंदी)\b/i, subject: 'Hindi' },
  { pattern: /\b(mathematics|maths|quant|arithmetic|algebra|geometry)\b/i, subject: 'Mathematics' },
  { pattern: /\b(reasoning|mental ability)\b/i, subject: 'Reasoning' },
  { pattern: /\b(physics|chemistry|biology|general science|science)\b/i, subject: 'Science' },
  { pattern: /\b(polity|constitution)\b/i, subject: 'Polity' },
  { pattern: /\b(history)\b/i, subject: 'History' },
  { pattern: /\b(geography)\b/i, subject: 'Geography' },
  { pattern: /\b(economy|economics)\b/i, subject: 'Economy' },
  { pattern: /\b(general studies|\bgs\b)\b/i, subject: 'General Studies' },
];

const NON_PRACTICEABLE_SUBJECTS = new Set([
  'unknown',
  'unclassified',
  'uncategorized',
  'none',
  'n/a',
  'na',
  'general',
]);

export function isPracticeableSubject(subject?: string | null): boolean {
  const clean = String(subject ?? '').trim().toLowerCase();
  return Boolean(clean) && !NON_PRACTICEABLE_SUBJECTS.has(clean);
}

export function formatStudyDuration(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : 0;
  if (safe <= 0) return '0m';
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  if (m > 0) return s >= 30 && m < 10 ? `${m}m ${s}s` : `${m}m`;
  return `${s}s`;
}

export function toLocalDateKey(timestampMs: number): string {
  const d = new Date(timestampMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatShortDate(timestampMs: number): string {
  try {
    return new Date(timestampMs).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return toLocalDateKey(timestampMs);
  }
}

function parseTimestampMs(raw: unknown, fallbackMs: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return raw < 1e12 ? raw * 1000 : raw;
  }
  if (typeof raw === 'string' && raw.trim()) {
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0) {
      return num < 1e12 ? num * 1000 : num;
    }
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return fallbackMs;
}

function inferSubjectFromMockMeta(
  trackKey?: string | null,
  sectionTitle?: string | null,
  testName?: string | null,
  seriesName?: string | null
): string | null {
  const normalizedTrack = String(trackKey ?? '').trim().toLowerCase();
  if (normalizedTrack && TRACK_KEY_TO_SUBJECT[normalizedTrack]) {
    return TRACK_KEY_TO_SUBJECT[normalizedTrack];
  }
  if (normalizedTrack.startsWith('ca_')) {
    return 'Current Affairs';
  }

  const candidates = [sectionTitle, testName, seriesName].filter(Boolean) as string[];
  for (const text of candidates) {
    for (const rule of KNOWN_SUBJECT_KEYWORDS) {
      if (rule.pattern.test(text)) {
        return rule.subject;
      }
    }
  }
  return null;
}

export function computeStudyStreak(
  sessions: Array<{ timestamp: number; timeSeconds: number }>,
  nowMs: number = Date.now()
): {
  currentStreakDays: number;
  bestStreakDays: number;
  studiedToday: boolean;
  activeDaysLast7: DailyActivityPoint[];
} {
  const byDay = new Map<string, { sessions: number; timeSeconds: number }>();

  for (const s of sessions) {
    if (!Number.isFinite(s.timestamp) || s.timestamp <= 0) continue;
    const key = toLocalDateKey(s.timestamp);
    const existing = byDay.get(key) ?? { sessions: 0, timeSeconds: 0 };
    existing.sessions += 1;
    existing.timeSeconds += Math.max(0, Math.round(s.timeSeconds || 0));
    byDay.set(key, existing);
  }

  const todayDate = new Date(nowMs);
  todayDate.setHours(12, 0, 0, 0);
  const todayKey = toLocalDateKey(todayDate.getTime());

  const yesterdayDate = new Date(todayDate.getTime());
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterdayKey = toLocalDateKey(yesterdayDate.getTime());

  const studiedToday = byDay.has(todayKey);

  // Current streak: count consecutive active days ending today (or yesterday grace window)
  let currentStreakDays = 0;
  if (studiedToday || byDay.has(yesterdayKey)) {
    const cursor = new Date((studiedToday ? todayDate : yesterdayDate).getTime());
    while (byDay.has(toLocalDateKey(cursor.getTime()))) {
      currentStreakDays += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
  }

  // Best streak across all active days
  const sortedDayKeys = Array.from(byDay.keys()).sort();
  let bestStreakDays = 0;
  let running = 0;
  let prevDayUtc: number | null = null;

  for (const key of sortedDayKeys) {
    const [y, m, d] = key.split('-').map(Number);
    const dayUtc = Date.UTC(y, m - 1, d);
    if (prevDayUtc !== null && Math.round((dayUtc - prevDayUtc) / 86_400_000) === 1) {
      running += 1;
    } else {
      running = 1;
    }
    if (running > bestStreakDays) bestStreakDays = running;
    prevDayUtc = dayUtc;
  }

  // Last 7 days (oldest -> today)
  const weekdayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const activeDaysLast7: DailyActivityPoint[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const d = new Date(todayDate.getTime());
    d.setDate(d.getDate() - offset);
    const dateKey = toLocalDateKey(d.getTime());
    const bucket = byDay.get(dateKey);
    activeDaysLast7.push({
      dateKey,
      label: offset === 0 ? 'Today' : weekdayLabels[d.getDay()],
      sessions: bucket?.sessions ?? 0,
      timeSeconds: bucket?.timeSeconds ?? 0,
      isToday: offset === 0,
    });
  }

  return {
    currentStreakDays,
    bestStreakDays,
    studiedToday,
    activeDaysLast7,
  };
}

interface InternalNormalizedSession {
  entry: LifetimeSessionEntry;
  subjectBreakdown: Record<string, SubjectPerformanceStat>;
  topicBreakdown: Array<{ subject: string; topic: string; attempted: number; correct: number; incorrect: number }>;
}

function buildModeSlice(
  items: InternalNormalizedSession[],
  filter: ProgressModeFilter
): ModeSliceMetrics {
  const filtered =
    filter === 'all' ? items : items.filter((item) => item.entry.mode === filter);

  let customCount = 0;
  let mockCount = 0;
  let totalCorrect = 0;
  let totalIncorrect = 0;
  let totalSkipped = 0;
  let totalAttempted = 0;
  let totalTimeSpent = 0;
  let totalQuestions = 0;

  const subjectStats: Record<string, SubjectPerformanceStat> = {};
  const topicMap = new Map<
    string,
    { subject: string; topic: string; attempted: number; correct: number; incorrect: number }
  >();

  for (const item of filtered) {
    const e = item.entry;
    if (e.source === 'custom') customCount += 1;
    else mockCount += 1;

    totalCorrect += e.correct;
    totalIncorrect += e.incorrect;
    totalSkipped += e.skipped;
    totalAttempted += e.attempted;
    totalTimeSpent += e.timeSeconds;
    totalQuestions += e.totalQuestions;

    for (const [rawSubject, st] of Object.entries(item.subjectBreakdown)) {
      const subject = rawSubject.trim();
      if (!subject) continue;
      if (!subjectStats[subject]) {
        subjectStats[subject] = { attempted: 0, correct: 0, incorrect: 0, skipped: 0 };
      }
      subjectStats[subject].attempted += st.attempted;
      subjectStats[subject].correct += st.correct;
      subjectStats[subject].incorrect += st.incorrect;
      subjectStats[subject].skipped += st.skipped;
    }

    for (const t of item.topicBreakdown) {
      const mapKey = `${t.subject}:::${t.topic}`;
      const existing = topicMap.get(mapKey) ?? {
        subject: t.subject,
        topic: t.topic,
        attempted: 0,
        correct: 0,
        incorrect: 0,
      };
      existing.attempted += t.attempted;
      existing.correct += t.correct;
      existing.incorrect += t.incorrect;
      topicMap.set(mapKey, existing);
    }
  }

  let averageAccuracy = 0;
  if (totalAttempted > 0) {
    averageAccuracy = Math.round((totalCorrect / totalAttempted) * 100);
  } else if (filtered.length > 0) {
    const avg =
      filtered.reduce((sum, i) => sum + Math.min(100, Math.max(0, i.entry.accuracy)), 0) /
      filtered.length;
    averageAccuracy = Math.round(avg);
  }

  const sortedNewest = [...filtered]
    .sort((a, b) => b.entry.timestamp - a.entry.timestamp)
    .map((i) => i.entry);

  const accuracyTrend = [...sortedNewest].slice(0, 14).reverse();
  const recentSessions = sortedNewest.slice(0, 30);

  // Weak topics: prefer concrete topic-level weaknesses first, supplement with weak subjects
  const weakCandidates: WeakTopicRecommendation[] = [];
  const seenKeys = new Set<string>();

  for (const t of topicMap.values()) {
    if (t.attempted < 2 || !isPracticeableSubject(t.subject)) continue;
    const acc = Math.round((t.correct / t.attempted) * 100);
    if (acc < 80 || t.incorrect > 0) {
      const key = `topic:${t.subject}:${t.topic}`;
      seenKeys.add(key);
      weakCandidates.push({
        key,
        subject: t.subject,
        topic: t.topic,
        attempted: t.attempted,
        correct: t.correct,
        incorrect: t.incorrect,
        accuracy: acc,
      });
    }
  }

  for (const [subject, st] of Object.entries(subjectStats)) {
    const attempted = st.attempted || st.correct + st.incorrect;
    if (attempted <= 0 || !isPracticeableSubject(subject)) continue;
    const acc = Math.round((st.correct / attempted) * 100);
    if (acc < 80 || st.incorrect > 0) {
      const key = `subject:${subject}`;
      if (!seenKeys.has(key)) {
        weakCandidates.push({
          key,
          subject,
          attempted,
          correct: st.correct,
          incorrect: st.incorrect,
          accuracy: acc,
        });
      }
    }
  }

  weakCandidates.sort((a, b) => {
    if (a.accuracy !== b.accuracy) return a.accuracy - b.accuracy;
    if (b.incorrect !== a.incorrect) return b.incorrect - a.incorrect;
    return b.attempted - a.attempted;
  });

  // Deduplicate by subject if we already have >= 2 topics for the same subject
  const weakTopics: WeakTopicRecommendation[] = [];
  const subjectCounts = new Map<string, number>();
  for (const item of weakCandidates) {
    const count = subjectCounts.get(item.subject) ?? 0;
    if (count >= 2) continue;
    weakTopics.push(item);
    subjectCounts.set(item.subject, count + 1);
    if (weakTopics.length >= 6) break;
  }

  return {
    total_quizzes: filtered.length,
    custom_quizzes_count: customCount,
    prepared_mocks_count: mockCount,
    total_correct: totalCorrect,
    total_incorrect: totalIncorrect,
    total_skipped: totalSkipped,
    total_attempted: totalAttempted,
    total_time_spent: totalTimeSpent,
    total_questions: totalQuestions,
    average_accuracy: averageAccuracy,
    subject_stats: subjectStats,
    accuracy_trend: accuracyTrend,
    recent_sessions: recentSessions,
    weak_topics: weakTopics,
  };
}

/**
 * Pure lifetime analytics aggregator unifying Custom Quizzes (`quiz_history` + `quiz_session_results`)
 * and Completed Prepared Mock Tests (`mock_test_attempts` + `ContinueLearningItem` caches).
 * Deduplicates deterministically by ID so local + remote sources are never double-counted.
 */
export function computeLifetimeProgressAnalytics(params: {
  localHistory?: any[];
  remoteHistory?: any[];
  savedQuizzes?: SavedQuiz[];
  cachedMockItems?: ContinueLearningItem[];
  remoteMockAttempts?: any[];
  nowMs?: number;
  source?: 'cache' | 'network';
}): PerformanceMetrics {
  const nowMs = params.nowMs ?? Date.now();
  const savedQuizMap = new Map<string, SavedQuiz>();
  for (const sq of params.savedQuizzes ?? []) {
    if (sq?.id) savedQuizMap.set(sq.id, sq);
  }

  // 1. Merge & deduplicate Custom Quiz History records (local + remote)
  const customById = new Map<string, any>();
  const registerCustomRecord = (raw: any) => {
    if (!raw) return;
    const key = String(raw.id || raw.quiz_id || '').trim();
    if (!key) return;
    const existing = customById.get(key);
    if (!existing) {
      customById.set(key, raw);
      return;
    }
    const existingStatsCount = Object.keys(
      existing.subjectStats ?? existing.subject_stats ?? {}
    ).length;
    const nextStatsCount = Object.keys(raw.subjectStats ?? raw.subject_stats ?? {}).length;
    if (nextStatsCount > existingStatsCount) {
      customById.set(key, raw);
    }
  };

  for (const localRec of params.localHistory ?? []) registerCustomRecord(localRec);
  for (const remoteRec of params.remoteHistory ?? []) registerCustomRecord(remoteRec);

  const normalizedSessions: InternalNormalizedSession[] = [];

  for (const record of customById.values()) {
    const id = String(record.id || record.quiz_id || '');
    const quizId = String(record.quiz_id || record.quizId || record.id || '');
    const matchedQuiz = savedQuizMap.get(quizId) ?? savedQuizMap.get(id);

    const correct = Math.max(0, Number(record.totalCorrect ?? record.total_correct ?? 0) || 0);
    const incorrect = Math.max(0, Number(record.totalIncorrect ?? record.total_incorrect ?? 0) || 0);
    const skipped = Math.max(0, Number(record.totalSkipped ?? record.total_skipped ?? 0) || 0);
    const rawTotalQ = Math.max(0, Number(record.totalQuestions ?? record.total_questions ?? 0) || 0);
    const attempted = correct + incorrect;
    const totalQuestions = Math.max(rawTotalQ, attempted + skipped);
    const timeSeconds = Math.max(0, Number(record.totalTimeSpent ?? record.total_time_spent ?? 0) || 0);
    const rawAccuracy = Number(record.overallAccuracy ?? record.overall_accuracy);
    const accuracy =
      attempted > 0
        ? Math.round((correct / attempted) * 100)
        : Number.isFinite(rawAccuracy)
          ? Math.round(Math.min(100, Math.max(0, rawAccuracy)))
          : 0;

    const timestamp = parseTimestampMs(
      record.date ?? record.created_at ?? matchedQuiz?.createdAt,
      nowMs
    );

    const rawSubjectStats = (record.subjectStats ?? record.subject_stats ?? {}) as Record<
      string,
      any
    >;
    const subjectBreakdown: Record<string, SubjectPerformanceStat> = {};
    for (const [subj, st] of Object.entries(rawSubjectStats)) {
      const cleanSubj = subj.trim();
      if (!cleanSubj || !st) continue;
      const c = Math.max(0, Number(st.correct ?? 0) || 0);
      const inc = Math.max(0, Number(st.incorrect ?? 0) || 0);
      const sk = Math.max(0, Number(st.skipped ?? 0) || 0);
      const att = Math.max(c + inc, Number(st.attempted ?? 0) || 0);
      subjectBreakdown[cleanSubj] = {
        attempted: att,
        correct: c,
        incorrect: inc,
        skipped: sk,
      };
    }

    // Topic-level breakdown from locally cached SavedQuiz questions + answers (0ms, zero network)
    const topicBreakdown: InternalNormalizedSession['topicBreakdown'] = [];
    if (matchedQuiz && Array.isArray(matchedQuiz.questions) && matchedQuiz.questions.length > 0) {
      const answers =
        matchedQuiz.state?.answers || ((matchedQuiz.state as any)?.userAnswers ?? {});
      const perTopic = new Map<
        string,
        { subject: string; topic: string; attempted: number; correct: number; incorrect: number }
      >();

      matchedQuiz.questions.forEach((q, idx) => {
        const optionKey = resolveQuestionOptionKeyV4(q);
        if (optionKey.isDeleted) return;
        const userAns = answers[q.id] !== undefined ? answers[q.id] : answers[idx];
        if (userAns === undefined || userAns === null || String(userAns).trim() === '') return;
        const subj = (q.subject ?? q.classification?.subject ?? '').trim();
        const topic = (q.topic ?? q.classification?.topic ?? '').trim();
        if (!subj || !topic) return;
        const key = `${subj}:::${topic}`;
        const acc = perTopic.get(key) ?? {
          subject: subj,
          topic,
          attempted: 0,
          correct: 0,
          incorrect: 0,
        };
        acc.attempted += 1;
        if (optionKey.isAnswerCorrect(String(userAns))) {
          acc.correct += 1;
        } else {
          acc.incorrect += 1;
        }
        perTopic.set(key, acc);
      });
      topicBreakdown.push(...perTopic.values());
    }

    const subjectKeys = Object.keys(subjectBreakdown);
    const fallbackTitle =
      subjectKeys.length === 1
        ? `${subjectKeys[0]} Practice`
        : subjectKeys.length > 1
          ? `${subjectKeys.slice(0, 2).join(' & ')} Quiz`
          : 'Custom Practice Quiz';

    const mode: 'mock' | 'learning' = matchedQuiz?.mode === 'mock' ? 'mock' : 'learning';

    normalizedSessions.push({
      entry: {
        id: `custom:${id}`,
        title: matchedQuiz?.name?.trim() || fallbackTitle,
        subtitle:
          subjectKeys.length > 0
            ? subjectKeys.slice(0, 2).join(' · ')
            : record.difficulty || 'Custom Quiz',
        source: 'custom',
        mode,
        timestamp,
        shortDate: formatShortDate(timestamp),
        totalQuestions,
        attempted,
        correct,
        incorrect,
        skipped,
        accuracy,
        timeSeconds,
        route: quizId ? ROUTES.RESULT.view(quizId) : `${ROUTES.QUIZ.LIBRARY}?tab=attempted`,
      },
      subjectBreakdown,
      topicBreakdown,
    });
  }

  // 2. Merge & deduplicate Completed Prepared Mock Test Attempts (cached + remote)
  const cachedMockByAttemptId = new Map<string, ContinueLearningItem>();
  for (const item of params.cachedMockItems ?? []) {
    if (item && item.status === 'completed' && item.attemptId) {
      cachedMockByAttemptId.set(item.attemptId, item);
    }
  }

  const seenMockAttemptIds = new Set<string>();

  const pushMockAttempt = (paramsMock: {
    attemptId: string;
    testId: string;
    testName: string;
    seriesName?: string | null;
    categoryName?: string | null;
    trackKey?: string | null;
    attemptMode?: string | null;
    timestamp: number;
    timeSeconds: number;
    score: number;
    totalMarks: number;
    accuracy: number;
    totalQuestions: number;
    answeredCount?: number | null;
    isQualified?: boolean | null;
    sectionResults?: any[] | null;
  }) => {
    if (!paramsMock.attemptId || seenMockAttemptIds.has(paramsMock.attemptId)) return;
    seenMockAttemptIds.add(paramsMock.attemptId);

    const safeAcc = Math.min(100, Math.max(0, Number(paramsMock.accuracy) || 0));
    const sectionResults = Array.isArray(paramsMock.sectionResults)
      ? paramsMock.sectionResults
      : [];

    let correct = 0;
    let incorrect = 0;
    let skipped = 0;
    let totalQuestions = Math.max(0, paramsMock.totalQuestions || 0);
    const subjectBreakdown: Record<string, SubjectPerformanceStat> = {};

    if (sectionResults.length > 0) {
      let secTotalQ = 0;
      for (const sec of sectionResults) {
        const c = Math.max(0, Number(sec?.correctCount ?? 0) || 0);
        const w = Math.max(0, Number(sec?.wrongCount ?? 0) || 0);
        const u = Math.max(0, Number(sec?.unansweredCount ?? 0) || 0);
        const tq = Math.max(c + w + u, Number(sec?.totalQuestions ?? 0) || 0);
        correct += c;
        incorrect += w;
        skipped += u;
        secTotalQ += tq;

        const inferredSubj = inferSubjectFromMockMeta(
          null,
          sec?.title || sec?.shortTitle,
          paramsMock.testName,
          paramsMock.seriesName
        );
        if (inferredSubj && c + w + u > 0) {
          if (!subjectBreakdown[inferredSubj]) {
            subjectBreakdown[inferredSubj] = { attempted: 0, correct: 0, incorrect: 0, skipped: 0 };
          }
          subjectBreakdown[inferredSubj].attempted += c + w;
          subjectBreakdown[inferredSubj].correct += c;
          subjectBreakdown[inferredSubj].incorrect += w;
          subjectBreakdown[inferredSubj].skipped += u;
        }
      }
      totalQuestions = Math.max(totalQuestions, secTotalQ);
    } else {
      const knownAnswered =
        typeof paramsMock.answeredCount === 'number' &&
        Number.isFinite(paramsMock.answeredCount) &&
        paramsMock.answeredCount > 0
          ? Math.min(
              totalQuestions > 0 ? totalQuestions : paramsMock.answeredCount,
              Math.trunc(paramsMock.answeredCount)
            )
          : null;

      if (knownAnswered !== null) {
        correct = Math.round((safeAcc / 100) * knownAnswered);
        incorrect = Math.max(0, knownAnswered - correct);
        skipped = Math.max(0, totalQuestions - knownAnswered);
      } else if (totalQuestions > 0 && paramsMock.totalMarks > 0 && paramsMock.score > 0) {
        const marksPerQ = paramsMock.totalMarks / totalQuestions;
        const estCorrect = Math.min(
          totalQuestions,
          Math.max(0, Math.round(paramsMock.score / marksPerQ))
        );
        const estAttempted =
          safeAcc > 0
            ? Math.min(totalQuestions, Math.max(estCorrect, Math.round((estCorrect * 100) / safeAcc)))
            : estCorrect;
        correct = estCorrect;
        incorrect = Math.max(0, estAttempted - estCorrect);
        skipped = Math.max(0, totalQuestions - estAttempted);
      }

      const inferredSubj = inferSubjectFromMockMeta(
        paramsMock.trackKey,
        null,
        paramsMock.testName,
        paramsMock.seriesName
      );
      if (inferredSubj && correct + incorrect > 0) {
        subjectBreakdown[inferredSubj] = {
          attempted: correct + incorrect,
          correct,
          incorrect,
          skipped,
        };
      }
    }

    const attempted = correct + incorrect;
    const mode: 'mock' | 'learning' =
      paramsMock.attemptMode === 'instant' ? 'learning' : 'mock';
    const computedAccuracy =
      attempted > 0 ? Math.round((correct / attempted) * 100) : Math.round(safeAcc);

    normalizedSessions.push({
      entry: {
        id: `mock:${paramsMock.attemptId}`,
        title: paramsMock.testName || 'Prepared Mock Test',
        subtitle: [paramsMock.seriesName, paramsMock.categoryName].filter(Boolean).join(' · ') || undefined,
        source: 'mock',
        mode,
        timestamp: paramsMock.timestamp,
        shortDate: formatShortDate(paramsMock.timestamp),
        totalQuestions: Math.max(totalQuestions, attempted + skipped),
        attempted,
        correct,
        incorrect,
        skipped,
        accuracy: computedAccuracy,
        timeSeconds: Math.max(0, Math.round(paramsMock.timeSeconds || 0)),
        score: Number.isFinite(paramsMock.score) ? Number(paramsMock.score) : null,
        totalMarks: paramsMock.totalMarks > 0 ? paramsMock.totalMarks : null,
        isQualified: paramsMock.isQualified ?? null,
        route: ROUTES.TEST_SERIES.RESULT(paramsMock.testId, paramsMock.attemptId),
      },
      subjectBreakdown,
      topicBreakdown: [],
    });
  };

  for (const row of params.remoteMockAttempts ?? []) {
    if (!row || row.status !== 'completed') continue;
    const attemptId = String(row.id ?? '').trim();
    const testId = String(row.test_id ?? '').trim();
    if (!attemptId || !testId) continue;

    const testObj = Array.isArray(row.mock_tests) ? row.mock_tests[0] : row.mock_tests;
    const seriesObj = Array.isArray(testObj?.mock_series)
      ? testObj.mock_series[0]
      : testObj?.mock_series;
    const categoryObj = Array.isArray(seriesObj?.mock_categories)
      ? seriesObj.mock_categories[0]
      : seriesObj?.mock_categories;

    const cachedMatch = cachedMockByAttemptId.get(attemptId);
    const totalQuestions = Array.isArray(testObj?.question_ids)
      ? testObj.question_ids.length
      : (cachedMatch?.totalQuestions ?? 0);

    pushMockAttempt({
      attemptId,
      testId,
      testName: String(testObj?.name ?? cachedMatch?.testName ?? 'Prepared Mock Test'),
      seriesName: seriesObj?.name ?? cachedMatch?.seriesName ?? null,
      categoryName: categoryObj?.name ?? cachedMatch?.categoryName ?? null,
      trackKey: testObj?.track_key ?? null,
      attemptMode: row.attempt_mode ?? cachedMatch?.attemptMode ?? 'mock',
      timestamp: parseTimestampMs(row.end_time ?? row.created_at ?? row.start_time, nowMs),
      timeSeconds: Number(row.time_taken_seconds ?? cachedMatch?.timeTakenSeconds ?? 0) || 0,
      score: Number(row.score ?? cachedMatch?.score ?? 0) || 0,
      totalMarks: Number(testObj?.total_marks ?? cachedMatch?.totalMarks ?? 0) || 0,
      accuracy: Number(row.accuracy ?? cachedMatch?.accuracy ?? 0) || 0,
      totalQuestions,
      answeredCount: cachedMatch?.answeredCount ?? null,
      isQualified: typeof row.is_qualified === 'boolean' ? row.is_qualified : null,
      sectionResults: Array.isArray(row.section_results) ? row.section_results : null,
    });
  }

  for (const cached of cachedMockByAttemptId.values()) {
    pushMockAttempt({
      attemptId: cached.attemptId,
      testId: cached.testId,
      testName: cached.testName,
      seriesName: cached.seriesName,
      categoryName: cached.categoryName,
      attemptMode: cached.attemptMode ?? 'mock',
      timestamp: parseTimestampMs(cached.activityAt, nowMs),
      timeSeconds: Number(cached.timeTakenSeconds ?? 0) || 0,
      score: Number(cached.score ?? 0) || 0,
      totalMarks: Number(cached.totalMarks ?? 0) || 0,
      accuracy: Number(cached.accuracy ?? 0) || 0,
      totalQuestions: Number(cached.totalQuestions ?? 0) || 0,
      answeredCount: cached.answeredCount ?? null,
    });
  }

  const allSlice = buildModeSlice(normalizedSessions, 'all');
  const mockSlice = buildModeSlice(normalizedSessions, 'mock');
  const learningSlice = buildModeSlice(normalizedSessions, 'learning');

  const streak = computeStudyStreak(
    normalizedSessions.map((s) => ({
      timestamp: s.entry.timestamp,
      timeSeconds: s.entry.timeSeconds,
    })),
    nowMs
  );

  return {
    total_quizzes: allSlice.total_quizzes,
    total_correct: allSlice.total_correct,
    total_incorrect: allSlice.total_incorrect,
    total_skipped: allSlice.total_skipped,
    total_attempted: allSlice.total_attempted,
    total_time_spent: allSlice.total_time_spent,
    total_questions: allSlice.total_questions,
    average_accuracy: allSlice.average_accuracy,
    subject_stats: allSlice.subject_stats,
    custom_quizzes_count: allSlice.custom_quizzes_count,
    prepared_mocks_count: allSlice.prepared_mocks_count,
    current_streak_days: streak.currentStreakDays,
    best_streak_days: streak.bestStreakDays,
    studied_today: streak.studiedToday,
    active_days_last_7: streak.activeDaysLast7,
    accuracy_trend: allSlice.accuracy_trend,
    recent_sessions: allSlice.recent_sessions,
    weak_topics: allSlice.weak_topics,
    by_mode: {
      all: allSlice,
      mock: mockSlice,
      learning: learningSlice,
    },
    source: params.source ?? 'cache',
  };
}

export const usePerformanceAnalytics = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? null;

  // 0ms Offline-First local snapshot hydrated directly from MindFlowDB
  const [localMetrics, setLocalMetrics] = useState<PerformanceMetrics | null>(null);
  const [localReady, setLocalReady] = useState<boolean>(false);

  useEffect(() => {
    let isMounted = true;
    const hydrateLocal = async () => {
      try {
        const [localHistory, savedQuizzes, cachedIdbSnapshot] = await Promise.all([
          db.getQuizHistory().catch(() => []),
          db.getAllSavedQuizzes().catch(() => []),
          userId
            ? db
                .getCacheEntry<PerformanceMetrics>(`${LIFETIME_PROGRESS_IDB_PREFIX}${userId}`)
                .catch(() => null)
            : Promise.resolve(null),
        ]);

        let cachedMocks: ContinueLearningItem[] = [];
        if (userId) {
          const syncMocks = getCachedContinueLearningSnapshot(userId, Date.now(), 25);
          if (syncMocks !== null) {
            cachedMocks = syncMocks;
          } else {
            const idbMocks = await readContinueLearningIndexedDBCache(userId, Date.now(), 25);
            if (idbMocks !== null) cachedMocks = idbMocks;
          }
        }

        if (!isMounted) return;

        const computed = computeLifetimeProgressAnalytics({
          localHistory: localHistory || [],
          savedQuizzes: savedQuizzes || [],
          cachedMockItems: cachedMocks,
          source: 'cache',
        });

        if (computed.total_quizzes > 0) {
          setLocalMetrics(computed);
        } else if (cachedIdbSnapshot?.data) {
          setLocalMetrics({ ...cachedIdbSnapshot.data, source: 'cache' });
        } else {
          setLocalMetrics(computed);
        }
      } catch {
        // Ignore IndexedDB error; remote query will populate
      } finally {
        if (isMounted) setLocalReady(true);
      }
    };

    void hydrateLocal();

    const handleRefreshEvent = () => {
      if (!isMounted) return;
      void hydrateLocal();
      queryClient.invalidateQueries({ queryKey: ['performance-analytics'] });
    };

    window.addEventListener(MOCK_CACHE_INVALIDATED_EVENT, handleRefreshEvent);
    window.addEventListener('mindflow-sync-complete', handleRefreshEvent);
    return () => {
      isMounted = false;
      window.removeEventListener(MOCK_CACHE_INVALIDATED_EVENT, handleRefreshEvent);
      window.removeEventListener('mindflow-sync-complete', handleRefreshEvent);
    };
  }, [userId, queryClient]);

  const query = useQuery({
    queryKey: ['performance-analytics', userId],
    queryFn: async (): Promise<PerformanceMetrics> => {
      const [localHistory, savedQuizzes] = await Promise.all([
        db.getQuizHistory().catch(() => []),
        db.getAllSavedQuizzes().catch(() => []),
      ]);

      let cachedMocks: ContinueLearningItem[] = [];
      if (userId) {
        const syncMocks = getCachedContinueLearningSnapshot(userId, Date.now(), 25);
        if (syncMocks !== null) {
          cachedMocks = syncMocks;
        } else {
          const idbMocks = await readContinueLearningIndexedDBCache(userId, Date.now(), 25);
          if (idbMocks !== null) cachedMocks = idbMocks;
        }
      }

      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (isOffline || !userId) {
        return computeLifetimeProgressAnalytics({
          localHistory: localHistory || [],
          savedQuizzes: savedQuizzes || [],
          cachedMockItems: cachedMocks,
          source: 'cache',
        });
      }

      const [customRes, mockRes] = await Promise.allSettled([
        supabase
          .from(DB_TABLES.QUIZ.SESSION_RESULTS)
          .select(
            'id, quiz_id, date, total_questions, total_correct, total_incorrect, total_skipped, total_time_spent, overall_accuracy, difficulty, subject_stats'
          )
          .eq('user_id', userId)
          .order('date', { ascending: false })
          .limit(200),
        supabase
          .from(DB_TABLES.MOCK.ATTEMPTS)
          .select(
            `id, test_id, start_time, end_time, time_taken_seconds, score, accuracy, status, attempt_mode, is_qualified, section_results, created_at, ${DB_TABLES.MOCK.TESTS}(id, name, track_key, total_marks, question_ids, ${DB_TABLES.MOCK.SERIES}(id, name, ${DB_TABLES.MOCK.CATEGORIES}(id, name)))`
          )
          .eq('user_id', userId)
          .eq('status', 'completed')
          .order('created_at', { ascending: false })
          .limit(100),
      ]);

      const remoteHistory =
        customRes.status === 'fulfilled' && !customRes.value.error
          ? customRes.value.data || []
          : [];
      const remoteMockAttempts =
        mockRes.status === 'fulfilled' && !mockRes.value.error
          ? mockRes.value.data || []
          : [];

      const bothRemoteFailed =
        (customRes.status === 'rejected' || Boolean(customRes.value.error)) &&
        (mockRes.status === 'rejected' || Boolean(mockRes.value.error));

      const merged = computeLifetimeProgressAnalytics({
        localHistory: localHistory || [],
        remoteHistory,
        savedQuizzes: savedQuizzes || [],
        cachedMockItems: cachedMocks,
        remoteMockAttempts,
        source: bothRemoteFailed ? 'cache' : 'network',
      });

      if (!bothRemoteFailed) {
        db.setCacheEntry?.(`${LIFETIME_PROGRESS_IDB_PREFIX}${userId}`, merged)?.catch(() => {});
      }

      return merged;
    },
    staleTime: 1000 * 60 * 2,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });

  const resetMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc(DB_RPCS.RESET_USER_ANALYTICS);
      if (error) {
        console.error('Failed to reset analytics:', error);
        throw error;
      }
      await db.clearHistory().catch(() => {});
      if (userId) {
        await db
          .deleteCacheEntriesByPrefix?.([`${LIFETIME_PROGRESS_IDB_PREFIX}${userId}`])
          ?.catch(() => {});
      }
    },
    onSuccess: () => {
      setLocalMetrics(null);
      queryClient.invalidateQueries({ queryKey: ['performance-analytics'] });
    },
  });

  const resolvedData = query.data ?? localMetrics ?? undefined;
  const resolvedLoading = !resolvedData && (!localReady || query.isLoading);

  return {
    ...query,
    data: resolvedData,
    isLoading: resolvedLoading,
    // Keep offline/cached snapshots visible instead of flashing an ErrorState when local data exists
    isError: Boolean(query.isError && !resolvedData),
    resetMutation,
  };
};
