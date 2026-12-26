import { Question } from '@/features/quiz/types';

export type UserLearningTier =
  | 'new_user'
  | 'error_prone'
  | 'advanced_retention'
  | 'blueprint_targeted'
  | 'vocab_focused'
  | 'caught_up';

export type PlanItemCategory =
  | 'mistake'
  | 'spaced_repetition'
  | 'bookmark'
  | 'high_yield_diagnostic';

export interface PlanItem {
  id: string;
  question: Question;
  category: PlanItemCategory;
  sourceReason: string;
  subject: string;
  topic?: string;
  difficulty?: string;
  dueAtMs?: number;
  isOverdue?: boolean;
  retrievabilityPct?: number;
  vulnerabilityIndex?: number;
  matchesActiveExam?: boolean;
}

export interface VocabPlanItem {
  id: string;
  type: 'idiom' | 'ows' | 'synonym';
  term: string;
  meaning: string;
  hindiMeaning?: string;
  status: string;
  example?: string;
}

export interface PlanChapter {
  id: string;
  chapterNumber: number;
  title: string;
  subject: string;
  questionIds: string[];
  totalQuestions: number;
  masteredCount: number;
  isUnlocked: boolean;
}

export interface TodaysPlanState {
  tier: UserLearningTier;
  title: string;
  subtitle: string;
  estimatedMinutes: number;
  items: PlanItem[];
  mistakeItems: PlanItem[];
  spacedItems: PlanItem[];
  smartDaily15Ids: string[];
  vocabItems: VocabPlanItem[];
  chapters: PlanChapter[];
  activeExamId?: string | null;
  activeExamLabel?: string | null;
  examMatchedCount?: number;
  avgRetrievabilityPct?: number;
  completedTodayCount?: number;
  questionsSolvedToday?: number;
  stats: {
    totalQuestions: number;
    mistakesToRedeem: number;
    spacedRepetitionDue: number;
    overdueCount: number;
    dueNowCount: number;
    bookmarkedCount: number;
    masteryTrackedCount: number;
    overallAccuracy: number;
  };
  hasHistoricalData: boolean;
  generatedAt: number;
}
