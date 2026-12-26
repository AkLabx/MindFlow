// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  computeFsrsRetrievability,
  computeRetentionCurve,
  computeCognitiveTwinSnapshot,
} from '@/features/ai/services/fsrsMasteryEngine';
import { computeOptimisticMasteryUpdate } from '@/features/quiz/services/masteryService';
import { generateTodaysPlan } from '../services/todaysPlanAlgorithm';
import type { Question, QuizHistoryRecord, SavedQuiz } from '@/features/quiz/types';
import type { UserQuestionMasteryRecord } from '@/features/quiz/services/masteryService';

const mockGetQuizHistory = vi.fn().mockResolvedValue([]);
const mockGetAllBookmarks = vi.fn().mockResolvedValue([]);
const mockGetCacheEntry = vi.fn().mockResolvedValue(null);
const mockSetCacheEntry = vi.fn().mockResolvedValue(undefined);

vi.mock('@/lib/db', () => ({
  db: {
    getQuizHistory: (...args: unknown[]) => mockGetQuizHistory(...args),
    getAllBookmarks: (...args: unknown[]) => mockGetAllBookmarks(...args),
    getCacheEntry: (...args: unknown[]) => mockGetCacheEntry(...args),
    setCacheEntry: (...args: unknown[]) => mockSetCacheEntry(...args),
  },
}));

const ONE_DAY_MS = 86400_000;
const NOW = Date.UTC(2026, 11, 26, 12, 0, 0);

const makeQuestion = (id: string, subject: string, examName = 'SSC CGL PRE'): Question => ({
  id,
  v1_id: id,
  sourceInfo: { examName, examYear: 2025, examDateShift: 'Shift 1' },
  classification: { subject, topic: `${subject} Topic`, subTopic: `${subject} Sub` },
  subject,
  topic: `${subject} Topic`,
  examName,
  tags: [],
  properties: { difficulty: 'Medium', questionType: 'MCQ' },
  question: `Question ${id}?`,
  options: ['A', 'B', 'C', 'D'],
  correct: 'A',
  explanation: {},
});

describe('Gen 3 Step 1 — FSRS v5 Engine, Optimistic Mastery & Daily Plan Deep Wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetQuizHistory.mockResolvedValue([]);
    mockGetAllBookmarks.mockResolvedValue([]);
    mockGetCacheEntry.mockResolvedValue(null);
  });

  it('computes monotonic FSRS v5 retention curve across [0, 1, 3, 7, 14, 30] days', () => {
    const curve = computeRetentionCurve(5);
    expect(curve.map((p) => p.day)).toEqual([0, 1, 3, 7, 14, 30]);
    expect(curve[0].retrievabilityPct).toBe(100);
    for (let i = 1; i < curve.length; i++) {
      expect(curve[i].retrievabilityPct).toBeLessThanOrEqual(curve[i - 1].retrievabilityPct);
    }
    expect(computeFsrsRetrievability(10, 5)).toBeLessThan(computeFsrsRetrievability(2, 5));
  });

  it('parses real QuizHistoryRecord fields (date, subjectStats) and merges cached user_question_mastery', async () => {
    const realHistory: QuizHistoryRecord[] = [
      {
        id: 'h-1',
        date: NOW - 4 * ONE_DAY_MS,
        totalQuestions: 20,
        totalCorrect: 12,
        totalIncorrect: 8,
        totalSkipped: 0,
        totalTimeSpent: 300,
        overallAccuracy: 60,
        difficulty: 'Mixed',
        subjectStats: {
          Polity: { attempted: 10, correct: 3, incorrect: 7, skipped: 0, accuracy: 30 },
          History: { attempted: 10, correct: 9, incorrect: 1, skipped: 0, accuracy: 90 },
        },
      },
    ];
    mockGetQuizHistory.mockResolvedValue(realHistory);

    const masteryRows: UserQuestionMasteryRecord[] = [
      {
        id: 'm-1',
        user_id: 'u-1',
        question_id: 'q-pol-1',
        subject: 'Polity',
        topic: 'Preamble',
        times_attempted: 4,
        times_correct: 1,
        times_incorrect: 3,
        times_skipped: 0,
        consecutive_correct: 0,
        consecutive_incorrect: 2,
        last_status: 'incorrect',
        vulnerability_index: 96,
        mastery_tier: 'CRITICAL_ERROR',
        first_attempted_at: new Date(NOW - 10 * ONE_DAY_MS).toISOString(),
        last_attempted_at: new Date(NOW - 3 * ONE_DAY_MS).toISOString(),
        next_review_due_at: new Date(NOW - 2 * ONE_DAY_MS).toISOString(),
      },
    ];
    mockGetCacheEntry.mockResolvedValue({ key: 'user_mastery_cache_v1_u-1', data: masteryRows, updatedAt: NOW });

    const snapshot = await computeCognitiveTwinSnapshot('u-1', NOW);
    expect(snapshot.dueNowCount).toBe(1);
    expect(snapshot.overdueCount).toBe(1);
    expect(snapshot.masteryTrackedCount).toBe(1);
    expect(snapshot.trapNodes.some((n) => n.subject === 'Polity')).toBe(true);
    expect(snapshot.allNodes.every((n) => n.subject !== 'General Awareness')).toBe(true);
    expect(snapshot.retentionCurve).toHaveLength(6);
  });

  it('mirrors SQL record_question_interactions tiers deterministically offline', () => {
    const firstWrong = computeOptimisticMasteryUpdate(
      undefined,
      { question_id: 'q-1', subject: 'Economy', is_correct: false },
      'u-1',
      NOW
    );
    expect(firstWrong.subject).toBe('Economics');
    expect(firstWrong.mastery_tier).toBe('FRESH_SLIP');
    expect(firstWrong.vulnerability_index).toBe(50);

    const secondWrong = computeOptimisticMasteryUpdate(
      firstWrong,
      { question_id: 'q-1', subject: 'Economy', is_correct: false },
      'u-1',
      NOW + 1000
    );
    expect(secondWrong.mastery_tier).toBe('REPEATED_ERROR');
    expect(secondWrong.vulnerability_index).toBe(75);

    const thirdWrong = computeOptimisticMasteryUpdate(
      secondWrong,
      { question_id: 'q-1', subject: 'Economy', is_correct: false },
      'u-1',
      NOW + 2000
    );
    expect(thirdWrong.mastery_tier).toBe('CRITICAL_ERROR');
    expect(thirdWrong.vulnerability_index).toBe(96);

    const c1 = computeOptimisticMasteryUpdate(
      undefined,
      { question_id: 'q-2', subject: 'History', is_correct: true },
      'u-1',
      NOW
    );
    expect(c1.mastery_tier).toBe('UNVERIFIED_GUESS');
    const c2 = computeOptimisticMasteryUpdate(c1, { question_id: 'q-2', subject: 'History', is_correct: true }, 'u-1', NOW + 1000);
    expect(c2.mastery_tier).toBe('FAMILIAR');
    const c3 = computeOptimisticMasteryUpdate(c2, { question_id: 'q-2', subject: 'History', is_correct: true }, 'u-1', NOW + 2000);
    expect(c3.mastery_tier).toBe('MASTERED');
    expect(c3.vulnerability_index).toBe(0);
  });

  it('prioritizes active exam context, overdue FSRS mastery items, and fills day gaps continuously', () => {
    const sscQ1 = makeQuestion('ssc-1', 'Polity', 'SSC CGL PRE');
    const sscQ2 = makeQuestion('ssc-2', 'History', 'SSC CGL PRE');
    const bpscQ1 = makeQuestion('bpsc-1', 'Geography', 'BPSC CCE PRE');
    const gapQ = makeQuestion('gap-5d', 'Biology', 'SSC CGL PRE');

    const savedQuizzes: SavedQuiz[] = [
      {
        id: 'sq-1',
        name: 'Older Quiz',
        createdAt: NOW - 5 * ONE_DAY_MS, // previously a blind-spot day!
        mode: 'learning',
        filters: {
          subject: ['Biology'],
          topic: [],
          subTopic: [],
          difficulty: [],
          questionType: [],
          examName: ['SSC CGL PRE'],
          examYear: [],
          examDateShift: [],
          tags: [],
        },
        questions: [gapQ],
        state: { answers: { 'gap-5d': 'A' } } as unknown as SavedQuiz['state'],
      },
    ];

    const masteryRecords: UserQuestionMasteryRecord[] = [
      {
        id: 'm-bpsc',
        user_id: 'u-1',
        question_id: 'bpsc-1',
        subject: 'Geography',
        times_attempted: 2,
        times_correct: 0,
        times_incorrect: 2,
        times_skipped: 0,
        consecutive_correct: 0,
        consecutive_incorrect: 2,
        last_status: 'incorrect',
        vulnerability_index: 80,
        mastery_tier: 'REPEATED_ERROR',
        first_attempted_at: new Date(NOW - 4 * ONE_DAY_MS).toISOString(),
        last_attempted_at: new Date(NOW - 3 * ONE_DAY_MS).toISOString(),
        next_review_due_at: new Date(NOW - 2 * ONE_DAY_MS).toISOString(),
      },
      {
        id: 'm-ssc',
        user_id: 'u-1',
        question_id: 'ssc-1',
        subject: 'Polity',
        times_attempted: 2,
        times_correct: 0,
        times_incorrect: 2,
        times_skipped: 0,
        consecutive_correct: 0,
        consecutive_incorrect: 2,
        last_status: 'incorrect',
        vulnerability_index: 75,
        mastery_tier: 'REPEATED_ERROR',
        first_attempted_at: new Date(NOW - 4 * ONE_DAY_MS).toISOString(),
        last_attempted_at: new Date(NOW - 3 * ONE_DAY_MS).toISOString(),
        next_review_due_at: new Date(NOW - 2 * ONE_DAY_MS).toISOString(),
      },
    ];

    const plan = generateTodaysPlan({
      savedQuizzes,
      quizHistory: [
        {
          id: 'h-today',
          date: NOW,
          totalQuestions: 10,
          totalCorrect: 8,
          totalIncorrect: 2,
          totalSkipped: 0,
          totalTimeSpent: 120,
          overallAccuracy: 80,
          difficulty: 'Medium',
          subjectStats: {},
        },
      ],
      bookmarks: [],
      metadataCatalog: [sscQ1, sscQ2, bpscQ1, gapQ],
      masteryRecords,
      activeExamId: 'ssc_cgl',
      nowMs: NOW,
    });

    expect(plan.activeExamLabel).toBe('SSC CGL');
    expect(plan.mistakeItems[0].id).toBe('ssc-1');
    expect(plan.spacedItems.some((item) => item.id === 'gap-5d')).toBe(true);
    expect(plan.completedTodayCount).toBe(1);
    expect(plan.questionsSolvedToday).toBe(10);
    expect(plan.stats.dueNowCount).toBeGreaterThanOrEqual(2);
    expect(plan.smartDaily15Ids[0]).toBe('ssc-1');
  });

  it('returns caught_up tier with fallback drill items when history exists and zero items are due', () => {
    const q1 = makeQuestion('q-1', 'History');
    const q2 = makeQuestion('q-2', 'Polity');
    const masteryRecords: UserQuestionMasteryRecord[] = [
      {
        id: 'm-1',
        user_id: 'u-1',
        question_id: 'q-1',
        subject: 'History',
        times_attempted: 3,
        times_correct: 3,
        times_incorrect: 0,
        times_skipped: 0,
        consecutive_correct: 3,
        consecutive_incorrect: 0,
        last_status: 'correct',
        vulnerability_index: 0,
        mastery_tier: 'MASTERED',
        first_attempted_at: new Date(NOW - 10 * ONE_DAY_MS).toISOString(),
        last_attempted_at: new Date(NOW - 1000).toISOString(),
        next_review_due_at: new Date(NOW + 30 * ONE_DAY_MS).toISOString(),
      },
      {
        id: 'm-2',
        user_id: 'u-1',
        question_id: 'q-2',
        subject: 'Polity',
        times_attempted: 3,
        times_correct: 3,
        times_incorrect: 0,
        times_skipped: 0,
        consecutive_correct: 3,
        consecutive_incorrect: 0,
        last_status: 'correct',
        vulnerability_index: 0,
        mastery_tier: 'MASTERED',
        first_attempted_at: new Date(NOW - 10 * ONE_DAY_MS).toISOString(),
        last_attempted_at: new Date(NOW - 1000).toISOString(),
        next_review_due_at: new Date(NOW + 30 * ONE_DAY_MS).toISOString(),
      },
    ];

    const plan = generateTodaysPlan({
      savedQuizzes: [],
      quizHistory: [],
      bookmarks: [],
      metadataCatalog: [q1, q2],
      masteryRecords,
      nowMs: NOW,
    });

    expect(plan.tier).toBe('caught_up');
    expect(plan.items.length).toBeGreaterThan(0); // zero dead ends
    expect(plan.stats.mistakesToRedeem).toBe(0);
    expect(plan.stats.spacedRepetitionDue).toBe(0);
  });
});
