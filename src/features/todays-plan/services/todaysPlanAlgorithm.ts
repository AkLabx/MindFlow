import { Question, SavedQuiz, QuizHistoryRecord } from '@/features/quiz/types';
import { resolveQuestionOptionKeyV4 } from '@/features/quiz/utils/quizV4Adapter';
import type { UserQuestionMasteryRecord } from '@/features/quiz/services/masteryService';
import {
  CANONICAL_SUBJECTS,
  resolveCanonicalSubject,
} from '@/features/quiz/services/questionTaxonomyService';
import { computeFsrsRetrievability } from '@/features/ai/services/fsrsMasteryEngine';
import {
  getCanonicalExamById,
  resolveCanonicalExamNames,
} from '@/features/dashboard/constants/examRegistry';
import { IdiomInteraction, OWSInteraction, SynonymInteraction } from '@/lib/db';
import {
  TodaysPlanState,
  PlanItem,
  PlanChapter,
  VocabPlanItem,
  UserLearningTier,
} from '../types';

export interface TodaysPlanAlgorithmInputs {
  savedQuizzes: SavedQuiz[];
  quizHistory: QuizHistoryRecord[];
  bookmarks: Question[];
  metadataCatalog: Question[];
  masteryRecords?: UserQuestionMasteryRecord[];
  activeExamId?: string | null;
  nowMs?: number;
  idiomInteractions?: IdiomInteraction[];
  owsInteractions?: OWSInteraction[];
  synonymInteractions?: SynonymInteraction[];
}

const CHAPTER_SIZE = 25;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SUBJECT_ORDER_MAP = new Map<string, number>(
  CANONICAL_SUBJECTS.map((subj, idx) => [subj, idx])
);

const getQuestionSubject = (q: Question | undefined): string => {
  const raw = q?.subject ?? q?.classification?.subject ?? '';
  return resolveCanonicalSubject(raw) || 'Static GK';
};

const getQuestionTopic = (q: Question | undefined): string | undefined =>
  q?.topic ?? q?.classification?.topic;

const getQuestionDifficulty = (q: Question | undefined): string =>
  q?.properties?.difficulty ?? (q as { difficulty?: string } | undefined)?.difficulty ?? 'Medium';

const getQuestionExamName = (q: Question | undefined): string =>
  String(q?.examName ?? q?.sourceInfo?.examName ?? '').trim().toUpperCase();

const hasPlayableOptions = (q: Question | undefined): boolean =>
  Boolean(q && Array.isArray(q.options) && q.options.length > 0);

const stabilityDaysForMasteryTier = (row: UserQuestionMasteryRecord): number => {
  const wrong = Math.max(0, row.times_incorrect ?? 0);
  const streak = Math.max(0, row.consecutive_correct ?? 0);
  switch (row.mastery_tier) {
    case 'CRITICAL_ERROR':
      return 0.6;
    case 'REPEATED_ERROR':
      return 1.2;
    case 'FRESH_SLIP':
      return 1.5;
    case 'UNVERIFIED_GUESS':
      return 2.8;
    case 'FAMILIAR':
      return streak >= 2 ? 7.0 : 3.5;
    case 'MASTERED':
      return Math.max(30, 15 + streak * 6 - wrong * 1.5);
    default:
      return 3.0;
  }
};

const isSameLocalDay = (tsMs: number, refMs: number): boolean => {
  if (!Number.isFinite(tsMs) || tsMs <= 0) return false;
  const a = new Date(tsMs);
  const b = new Date(refMs);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
};

export const generateTodaysPlan = (inputs: TodaysPlanAlgorithmInputs): TodaysPlanState => {
  const {
    savedQuizzes = [],
    quizHistory = [],
    bookmarks = [],
    metadataCatalog = [],
    masteryRecords = [],
    activeExamId = null,
    idiomInteractions = [],
    owsInteractions = [],
  } = inputs;

  const now = typeof inputs.nowMs === 'number' && Number.isFinite(inputs.nowMs) ? inputs.nowMs : Date.now();

  // Resolve active canonical exam metadata & matching DB exam names
  const activeExamObj = activeExamId ? getCanonicalExamById(activeExamId) : undefined;
  const activeExamLabel = activeExamObj?.displayName ?? null;
  const knownDbExams = Array.from(
    new Set(metadataCatalog.map((q) => getQuestionExamName(q)).filter(Boolean))
  );
  const examNameSet = new Set<string>(
    activeExamId
      ? resolveCanonicalExamNames(activeExamId, knownDbExams).map((name) => name.trim().toUpperCase())
      : []
  );
  const examPrefix = activeExamObj?.matchPrefix?.trim().toUpperCase() ?? '';

  const doesQuestionMatchExam = (q: Question | undefined): boolean => {
    if (!activeExamId) return false;
    const rawExam = getQuestionExamName(q);
    if (!rawExam) return false;
    if (examNameSet.has(rawExam)) return true;
    return Boolean(examPrefix && rawExam.startsWith(examPrefix));
  };

  // Build unified question lookup preferring hydrated objects with options
  const questionLookup = new Map<string, Question>();
  const registerQuestion = (q: Question | undefined) => {
    if (!q || !q.id) return;
    const existing = questionLookup.get(q.id);
    if (!existing || (!hasPlayableOptions(existing) && hasPlayableOptions(q))) {
      questionLookup.set(q.id, q);
    }
  };
  for (const q of metadataCatalog) registerQuestion(q);
  for (const b of bookmarks) registerQuestion(b);
  for (const quiz of savedQuizzes) {
    for (const q of quiz.questions || []) registerQuestion(q);
  }

  // 1. Track local savedQuiz performance as fallback / supplement for untracked questions
  const questionPerformance = new Map<
    string,
    {
      question: Question;
      correctCount: number;
      incorrectCount: number;
      lastAttemptedAt: number;
      isCurrentlyMastered: boolean;
    }
  >();

  for (const quiz of savedQuizzes) {
    const quizQuestions = quiz.questions || [];
    const answers = quiz.state?.answers || {};
    const quizTime = quiz.createdAt || now;

    for (const q of quizQuestions) {
      if (!q || !q.id) continue;
      const optionKey = resolveQuestionOptionKeyV4(q);
      if (optionKey.isDeleted) continue;
      const userAnswer = answers[q.id];
      if (!userAnswer) continue;

      const isCorrect = optionKey.isAnswerCorrect(userAnswer);
      const existing = questionPerformance.get(q.id);
      if (existing) {
        if (isCorrect) existing.correctCount += 1;
        else existing.incorrectCount += 1;
        if (quizTime > existing.lastAttemptedAt) {
          existing.lastAttemptedAt = quizTime;
          existing.isCurrentlyMastered = isCorrect;
        }
      } else {
        questionPerformance.set(q.id, {
          question: questionLookup.get(q.id) ?? q,
          correctCount: isCorrect ? 1 : 0,
          incorrectCount: isCorrect ? 0 : 1,
          lastAttemptedAt: quizTime,
          isCurrentlyMastered: isCorrect,
        });
      }
    }
  }

  const mistakePool: PlanItem[] = [];
  const spacedRetentionPool: PlanItem[] = [];
  const bookmarkedPool: PlanItem[] = [];
  const trackedMasteryIds = new Set<string>();
  const masteredQuestionIds = new Set<string>();
  const retrievabilitySamples: number[] = [];

  // 2. Authoritative FSRS v5 due queue from `user_question_mastery`
  for (const row of masteryRecords) {
    if (!row || !row.question_id) continue;
    trackedMasteryIds.add(row.question_id);

    const lookedUp = questionLookup.get(row.question_id);
    const question: Question =
      lookedUp ??
      ({
        id: row.question_id,
        v1_id: '',
        subject: resolveCanonicalSubject(row.subject) || 'Static GK',
        topic: row.topic,
        classification: {
          subject: resolveCanonicalSubject(row.subject) || 'Static GK',
          topic: row.topic || '',
          subTopic: row.sub_topic,
        },
        properties: {
          difficulty: row.difficulty || 'Medium',
          questionType: 'MCQ',
        },
        question: '',
        options: [],
        correct: row.correct_option || '',
        explanation: {},
      } as Question);

    const subject = resolveCanonicalSubject(row.subject) || getQuestionSubject(question);
    const topic = row.topic ?? getQuestionTopic(question);
    const difficulty = row.difficulty || getQuestionDifficulty(question);
    const lastTs = Date.parse(row.last_attempted_at || '') || now;
    const dueTs = Date.parse(row.next_review_due_at || '') || 0;
    const daysSinceLast = Math.max(0, (now - lastTs) / ONE_DAY_MS);
    const stability = stabilityDaysForMasteryTier(row);
    const retrievability = computeFsrsRetrievability(daysSinceLast, stability);
    const retrievabilityPct = Math.round(retrievability * 100);
    retrievabilitySamples.push(retrievabilityPct);

    const isDueNow = dueTs > 0 && dueTs <= now;
    const isOverdue = dueTs > 0 && now - dueTs > ONE_DAY_MS;
    const matchesActiveExam = doesQuestionMatchExam(question);

    if (row.mastery_tier === 'MASTERED' || (row.consecutive_correct ?? 0) >= 3) {
      masteredQuestionIds.add(row.question_id);
    }

    const isMistakeTier =
      row.mastery_tier === 'CRITICAL_ERROR' ||
      row.mastery_tier === 'REPEATED_ERROR' ||
      row.mastery_tier === 'FRESH_SLIP' ||
      row.last_status === 'incorrect';

    if (isMistakeTier) {
      const overdueLabel = isOverdue
        ? `Overdue · ${Math.max(1, Math.floor((now - dueTs) / ONE_DAY_MS))}d past due`
        : row.mastery_tier === 'CRITICAL_ERROR'
          ? 'Critical trap — missed 3+ times'
          : row.mastery_tier === 'REPEATED_ERROR'
            ? `Repeated miss (${row.times_incorrect} wrong)`
            : 'Recent slip — reinforce now';

      mistakePool.push({
        id: row.question_id,
        question,
        category: 'mistake',
        sourceReason: overdueLabel,
        subject,
        topic,
        difficulty,
        dueAtMs: dueTs || undefined,
        isOverdue,
        retrievabilityPct,
        vulnerabilityIndex: row.vulnerability_index ?? 50,
        matchesActiveExam,
      });
    } else if (isDueNow || retrievabilityPct <= 85) {
      const daysOverdue = isOverdue ? Math.max(1, Math.floor((now - dueTs) / ONE_DAY_MS)) : 0;
      const reason = isOverdue
        ? `FSRS Overdue (${daysOverdue}d) · ${retrievabilityPct}% recall`
        : isDueNow
          ? `Due today · ${retrievabilityPct}% recall`
          : `FSRS Decay Check · ${retrievabilityPct}% recall`;

      spacedRetentionPool.push({
        id: row.question_id,
        question,
        category: 'spaced_repetition',
        sourceReason: reason,
        subject,
        topic,
        difficulty,
        dueAtMs: dueTs || undefined,
        isOverdue,
        retrievabilityPct,
        vulnerabilityIndex: row.vulnerability_index ?? 20,
        matchesActiveExam,
      });
    }
  }

  // 3. Supplement with local savedQuizzes not yet tracked in masteryRecords (continuous FSRS curve — zero day gaps!)
  for (const [id, perf] of questionPerformance.entries()) {
    if (trackedMasteryIds.has(id)) continue;

    const qSubject = getQuestionSubject(perf.question);
    const qTopic = getQuestionTopic(perf.question);
    const qDiff = getQuestionDifficulty(perf.question);
    const matchesActiveExam = doesQuestionMatchExam(perf.question);
    const daysSinceAttempt = Math.max(0, (now - perf.lastAttemptedAt) / ONE_DAY_MS);

    if (perf.isCurrentlyMastered && perf.correctCount >= 2) {
      masteredQuestionIds.add(id);
    }

    if (!perf.isCurrentlyMastered || perf.incorrectCount > perf.correctCount) {
      const stability = perf.incorrectCount >= 2 ? 1.0 : 1.5;
      const retrievabilityPct = Math.round(computeFsrsRetrievability(daysSinceAttempt, stability) * 100);
      retrievabilitySamples.push(retrievabilityPct);
      const dueAtMs = perf.lastAttemptedAt + stability * ONE_DAY_MS;
      mistakePool.push({
        id,
        question: perf.question,
        category: 'mistake',
        sourceReason: `Missed in previous quiz (${perf.incorrectCount} mistake${perf.incorrectCount > 1 ? 's' : ''})`,
        subject: qSubject,
        topic: qTopic,
        difficulty: qDiff,
        dueAtMs,
        isOverdue: now - dueAtMs > ONE_DAY_MS,
        retrievabilityPct,
        vulnerabilityIndex: Math.min(100, 50 + perf.incorrectCount * 15),
        matchesActiveExam,
      });
    } else {
      const stability = Math.max(2.5, 2.5 + perf.correctCount * 2.5);
      const retrievabilityPct = Math.round(computeFsrsRetrievability(daysSinceAttempt, stability) * 100);
      retrievabilitySamples.push(retrievabilityPct);
      const dueAtMs = perf.lastAttemptedAt + stability * ONE_DAY_MS;
      const isDueOrDecaying = daysSinceAttempt >= 0.8 && (now >= dueAtMs || retrievabilityPct <= 88);

      if (isDueOrDecaying) {
        const wholeDays = Math.max(1, Math.round(daysSinceAttempt));
        const label =
          wholeDays >= 18
            ? `${wholeDays}-Day Long-Term Anchor (${retrievabilityPct}%)`
            : wholeDays >= 6
              ? `${wholeDays}-Day Memory Reinforcement (${retrievabilityPct}%)`
              : wholeDays >= 2
                ? `${wholeDays}-Day Retention Check (${retrievabilityPct}%)`
                : `1-Day Recall Refresh (${retrievabilityPct}%)`;

        spacedRetentionPool.push({
          id,
          question: perf.question,
          category: 'spaced_repetition',
          sourceReason: label,
          subject: qSubject,
          topic: qTopic,
          difficulty: qDiff,
          dueAtMs,
          isOverdue: now - dueAtMs > ONE_DAY_MS,
          retrievabilityPct,
          vulnerabilityIndex: Math.max(10, 100 - retrievabilityPct),
          matchesActiveExam,
        });
      }
    }
  }

  // Sort mistake pool: active exam first -> overdue -> highest vulnerability -> lowest retrievability
  mistakePool.sort((a, b) => {
    const examDiff = Number(Boolean(b.matchesActiveExam)) - Number(Boolean(a.matchesActiveExam));
    if (examDiff !== 0) return examDiff;
    const overdueDiff = Number(Boolean(b.isOverdue)) - Number(Boolean(a.isOverdue));
    if (overdueDiff !== 0) return overdueDiff;
    const vulnDiff = (b.vulnerabilityIndex ?? 0) - (a.vulnerabilityIndex ?? 0);
    if (vulnDiff !== 0) return vulnDiff;
    return (a.retrievabilityPct ?? 100) - (b.retrievabilityPct ?? 100);
  });

  // Sort spaced pool: active exam first -> overdue -> lowest retrievability -> earliest due
  spacedRetentionPool.sort((a, b) => {
    const examDiff = Number(Boolean(b.matchesActiveExam)) - Number(Boolean(a.matchesActiveExam));
    if (examDiff !== 0) return examDiff;
    const overdueDiff = Number(Boolean(b.isOverdue)) - Number(Boolean(a.isOverdue));
    if (overdueDiff !== 0) return overdueDiff;
    const retDiff = (a.retrievabilityPct ?? 100) - (b.retrievabilityPct ?? 100);
    if (retDiff !== 0) return retDiff;
    return (a.dueAtMs ?? Infinity) - (b.dueAtMs ?? Infinity);
  });

  // Bookmarks pool (active exam first)
  const mistakeIdSet = new Set(mistakePool.map((m) => m.id));
  for (const b of bookmarks) {
    if (!b || !b.id) continue;
    if (!mistakeIdSet.has(b.id)) {
      bookmarkedPool.push({
        id: b.id,
        question: b,
        category: 'bookmark',
        sourceReason: 'Saved in your Saved Questions',
        subject: getQuestionSubject(b),
        topic: getQuestionTopic(b),
        difficulty: getQuestionDifficulty(b),
        matchesActiveExam: doesQuestionMatchExam(b),
      });
    }
  }
  bookmarkedPool.sort(
    (a, b) => Number(Boolean(b.matchesActiveExam)) - Number(Boolean(a.matchesActiveExam))
  );

  // Exam-prioritized catalog fallback (zero dead ends if active exam has few items)
  const examMatchedCatalog = activeExamId
    ? metadataCatalog.filter((q) => doesQuestionMatchExam(q))
    : [];
  const orderedCatalog =
    examMatchedCatalog.length > 0
      ? [
          ...examMatchedCatalog,
          ...metadataCatalog.filter((q) => !doesQuestionMatchExam(q)),
        ]
      : metadataCatalog;

  // 4. Determine User Learning Tier
  const totalAttempts = quizHistory.length + savedQuizzes.length + masteryRecords.length;
  const hasHistory = totalAttempts > 0;
  let tier: UserLearningTier;

  if (!hasHistory || (totalAttempts < 2 && mistakePool.length === 0 && spacedRetentionPool.length === 0)) {
    tier = 'new_user';
  } else if (mistakePool.length === 0 && spacedRetentionPool.length === 0) {
    tier = 'caught_up';
  } else if (mistakePool.length >= 5) {
    tier = 'error_prone';
  } else if (spacedRetentionPool.length >= 6) {
    tier = 'advanced_retention';
  } else {
    tier = 'blueprint_targeted';
  }

  // 5. Construct Today's 15-Question Plan Capsule & Smart Daily 15 IDs
  const selectedItems: PlanItem[] = [];
  const selectedIds = new Set<string>();

  const addItemSafely = (item: PlanItem) => {
    if (item.id && !selectedIds.has(item.id)) {
      selectedIds.add(item.id);
      selectedItems.push(item);
    }
  };

  if (tier === 'new_user') {
    const coreSubjects: string[] = [
      'History',
      'Polity',
      'Geography',
      'Biology',
      'Economics',
      'Static GK',
    ];
    const candidatesBySubject = new Map<string, Question[]>();
    for (const q of orderedCatalog) {
      const subj = getQuestionSubject(q);
      const list = candidatesBySubject.get(subj) ?? [];
      list.push(q);
      candidatesBySubject.set(subj, list);
    }

    for (const subj of coreSubjects) {
      const slice = (candidatesBySubject.get(subj) ?? []).slice(0, 2);
      for (const q of slice) {
        addItemSafely({
          id: q.id,
          question: q,
          category: 'high_yield_diagnostic',
          sourceReason: `High-Yield Foundation: ${subj}`,
          subject: subj,
          topic: getQuestionTopic(q),
          difficulty: getQuestionDifficulty(q),
          matchesActiveExam: doesQuestionMatchExam(q),
        });
      }
    }

    for (const q of orderedCatalog) {
      if (selectedItems.length >= 15) break;
      addItemSafely({
        id: q.id,
        question: q,
        category: 'high_yield_diagnostic',
        sourceReason: activeExamLabel && doesQuestionMatchExam(q)
          ? `${activeExamLabel} Core Diagnostic`
          : 'Core Syllabus Diagnostic',
        subject: getQuestionSubject(q),
        topic: getQuestionTopic(q),
        difficulty: getQuestionDifficulty(q),
        matchesActiveExam: doesQuestionMatchExam(q),
      });
    }
  } else {
    // Priority 1: Overdue & critical mistakes (up to 8)
    for (const m of mistakePool.slice(0, 8)) addItemSafely(m);
    // Priority 2: FSRS due/decaying retention items (up to 5)
    for (const s of spacedRetentionPool.slice(0, 5)) addItemSafely(s);
    // Priority 3: Bookmarks (up to 2-3)
    for (const b of bookmarkedPool) {
      if (selectedItems.length >= 15) break;
      addItemSafely(b);
    }
    // Supplement from exam-matched / canonical catalog so Daily 15 is always complete
    for (const q of orderedCatalog) {
      if (selectedItems.length >= 15) break;
      if (masteredQuestionIds.has(q.id)) continue;
      addItemSafely({
        id: q.id,
        question: q,
        category: 'high_yield_diagnostic',
        sourceReason:
          activeExamLabel && doesQuestionMatchExam(q)
            ? `${activeExamLabel} High-Yield Refresh`
            : 'Daily Syllabus Refresh',
        subject: getQuestionSubject(q),
        topic: getQuestionTopic(q),
        difficulty: getQuestionDifficulty(q),
        matchesActiveExam: doesQuestionMatchExam(q),
      });
    }
    // Final fallback if user has mastered nearly everything in catalog
    if (selectedItems.length < 15) {
      for (const q of orderedCatalog) {
        if (selectedItems.length >= 15) break;
        addItemSafely({
          id: q.id,
          question: q,
          category: 'spaced_repetition',
          sourceReason: 'Mastery Anchor Check',
          subject: getQuestionSubject(q),
          topic: getQuestionTopic(q),
          difficulty: getQuestionDifficulty(q),
          matchesActiveExam: doesQuestionMatchExam(q),
        });
      }
    }
  }

  // 6. Build Chapters of 25 grouped stably by canonical subject order (active exam prioritized)
  const chapters: PlanChapter[] = [];
  const chapterSource =
    orderedCatalog.length > 0 ? orderedCatalog : selectedItems.map((i) => i.question);
  const sortedChapterSource = [...chapterSource].sort((a, b) => {
    const examDiff = Number(doesQuestionMatchExam(b)) - Number(doesQuestionMatchExam(a));
    if (examDiff !== 0) return examDiff;
    const sa = SUBJECT_ORDER_MAP.get(getQuestionSubject(a)) ?? 99;
    const sb = SUBJECT_ORDER_MAP.get(getQuestionSubject(b)) ?? 99;
    return sa - sb;
  });
  const totalChaptersCount = Math.min(10, Math.ceil(sortedChapterSource.length / CHAPTER_SIZE));

  for (let i = 0; i < totalChaptersCount; i++) {
    const chunk = sortedChapterSource.slice(i * CHAPTER_SIZE, (i + 1) * CHAPTER_SIZE);
    if (chunk.length === 0) break;

    const primarySubject = getQuestionSubject(chunk[0]);
    let masteredInChunk = 0;
    for (const q of chunk) {
      if (masteredQuestionIds.has(q.id)) {
        masteredInChunk++;
      }
    }

    const prevChapter = chapters[i - 1];
    const unlockThreshold = prevChapter ? Math.min(10, prevChapter.totalQuestions) : 0;
    chapters.push({
      id: `chapter-${i + 1}`,
      chapterNumber: i + 1,
      title: `Part ${i + 1}: ${primarySubject} Revision`,
      subject: primarySubject,
      questionIds: chunk.map((q) => q.id),
      totalQuestions: chunk.length,
      masteredCount: masteredInChunk,
      isUnlocked: i === 0 || (prevChapter ? prevChapter.masteredCount >= unlockThreshold : true),
    });
  }

  // 7. Curate Tricky Vocab Items for Dual-Track
  const vocabItems: VocabPlanItem[] = [];
  for (const idiom of idiomInteractions) {
    if (idiom.status === 'tricky' || idiom.status === 'clueless' || idiom.known_ows === false) {
      vocabItems.push({
        id: idiom.idiomId,
        type: 'idiom',
        term: 'Idiom Revision',
        meaning: 'Frequently confused exam idiom',
        status: idiom.status || 'review',
      });
      if (vocabItems.length >= 5) break;
    }
  }
  for (const ows of owsInteractions) {
    if (ows.known_ows === false) {
      vocabItems.push({
        id: ows.wordId,
        type: 'ows',
        term: 'One Word Substitution',
        meaning: 'Target substitution marked for revision',
        status: 'unmastered',
      });
      if (vocabItems.length >= 10) break;
    }
  }

  // 8. Compute overall & today stats from QuizHistoryRecord
  let totalCorrectSum = 0;
  let totalAttemptedSum = 0;
  let completedTodayCount = 0;
  let questionsSolvedToday = 0;
  for (const h of quizHistory) {
    totalCorrectSum += h.totalCorrect || 0;
    totalAttemptedSum += h.totalQuestions || 0;
    if (isSameLocalDay(Number(h.date || 0), now)) {
      completedTodayCount += 1;
      questionsSolvedToday += h.totalQuestions || 0;
    }
  }
  const overallAccuracy =
    totalAttemptedSum > 0 ? Math.round((totalCorrectSum / totalAttemptedSum) * 100) : 0;

  const overdueCount =
    mistakePool.filter((m) => m.isOverdue).length +
    spacedRetentionPool.filter((s) => s.isOverdue).length;
  const dueNowCount =
    mistakePool.filter((m) => m.dueAtMs !== undefined && m.dueAtMs <= now).length +
    spacedRetentionPool.filter((s) => s.dueAtMs !== undefined && s.dueAtMs <= now).length;
  const avgRetrievabilityPct =
    retrievabilitySamples.length > 0
      ? Math.round(retrievabilitySamples.reduce((a, b) => a + b, 0) / retrievabilitySamples.length)
      : 0;
  const examMatchedCount = selectedItems.filter((item) => item.matchesActiveExam).length;

  // Title & Subtitle based on Tier
  let title = "Today's Daily Plan";
  let subtitle = 'Your personalized FSRS v5 daily revision capsule';

  if (tier === 'new_user') {
    title = 'Diagnostic Starter Plan';
    subtitle = activeExamLabel
      ? `15 curated core questions calibrated for ${activeExamLabel}`
      : '15 curated core questions to calibrate your exam readiness';
  } else if (tier === 'caught_up') {
    title = 'All Caught Up Today!';
    subtitle = 'Zero overdue FSRS reviews right now — take a fresh high-yield mix to stay sharp';
  } else if (tier === 'error_prone') {
    title = 'Mistake Redemption Plan';
    subtitle = `${mistakePool.length} pending mistake${mistakePool.length === 1 ? '' : 's'} prioritized before memory decay`;
  } else if (tier === 'advanced_retention') {
    title = 'Spaced Retention Radar';
    subtitle = `${spacedRetentionPool.length} FSRS review${spacedRetentionPool.length === 1 ? '' : 's'} due before forgetting curve dip`;
  }

  return {
    tier,
    title,
    subtitle,
    estimatedMinutes: Math.max(3, Math.round(selectedItems.length * 0.35) || 5),
    items: selectedItems,
    mistakeItems: mistakePool,
    spacedItems: spacedRetentionPool,
    smartDaily15Ids: selectedItems.slice(0, 15).map((item) => item.id),
    vocabItems,
    chapters,
    activeExamId,
    activeExamLabel,
    examMatchedCount,
    avgRetrievabilityPct,
    completedTodayCount,
    questionsSolvedToday,
    stats: {
      totalQuestions: selectedItems.length,
      mistakesToRedeem: mistakePool.length,
      spacedRepetitionDue: spacedRetentionPool.length,
      overdueCount,
      dueNowCount,
      bookmarkedCount: bookmarks.length,
      masteryTrackedCount: masteryRecords.length,
      overallAccuracy,
    },
    hasHistoricalData: hasHistory,
    generatedAt: now,
  };
};
