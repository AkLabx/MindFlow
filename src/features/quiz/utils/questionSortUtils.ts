import type { Question } from '@/types/models';

export type AdminQuestionSortField =
  | 'original'
  | 'v1_id'
  | 'subject'
  | 'topic'
  | 'subTopic'
  | 'difficulty'
  | 'examYear'
  | 'examName'
  | 'examDateShift';

export type AdminQuestionSortDirection = 'asc' | 'desc';

export interface AdminQuestionSortConfig {
  field: AdminQuestionSortField;
  direction: AdminQuestionSortDirection;
}

export const DEFAULT_ADMIN_SORT_CONFIG: AdminQuestionSortConfig = {
  field: 'original',
  direction: 'asc',
};

export interface AdminSortFieldOption {
  id: AdminQuestionSortField;
  label: string;
  shortLabel: string;
}

export const ADMIN_SORT_FIELD_OPTIONS: AdminSortFieldOption[] = [
  { id: 'original', label: 'Original Order', shortLabel: 'Default' },
  { id: 'v1_id', label: 'v1_id (Natural)', shortLabel: 'v1_id' },
  { id: 'subject', label: 'Subject', shortLabel: 'Subject' },
  { id: 'topic', label: 'Topic', shortLabel: 'Topic' },
  { id: 'subTopic', label: 'Sub-Topic', shortLabel: 'Sub-Topic' },
  { id: 'difficulty', label: 'Difficulty', shortLabel: 'Difficulty' },
  { id: 'examYear', label: 'Exam Year', shortLabel: 'Year' },
  { id: 'examName', label: 'Exam Name', shortLabel: 'Exam' },
  { id: 'examDateShift', label: 'Exam Shift', shortLabel: 'Shift' },
];

const DIFFICULTY_RANK: Record<string, number> = {
  easy: 1,
  medium: 2,
  moderate: 2,
  hard: 3,
  difficult: 3,
};

const getStringField = (q: Question, field: AdminQuestionSortField): string => {
  switch (field) {
    case 'v1_id':
      return String(q.v1_id ?? '').trim();
    case 'subject':
      return String(q.classification?.subject ?? q.subject ?? '').trim();
    case 'topic':
      return String(q.classification?.topic ?? q.topic ?? '').trim();
    case 'subTopic':
      return String(q.classification?.subTopic ?? q.subTopic ?? '').trim();
    case 'examName':
      return String(q.sourceInfo?.examName ?? q.examName ?? '').trim();
    case 'examDateShift':
      return String(q.sourceInfo?.examDateShift ?? q.examDateShift ?? '').trim();
    default:
      return '';
  }
};

const getDifficultyRank = (q: Question): number | null => {
  const raw = String(q.properties?.difficulty ?? '').trim().toLowerCase();
  if (!raw) return null;
  return DIFFICULTY_RANK[raw] ?? null;
};

const getExamYear = (q: Question): number | null => {
  const raw = q.sourceInfo?.examYear ?? q.examYear;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
};

/**
 * Pure, stable, local-only sorter for Admin question ordering across all test modes.
 * Never mutates the input array or writes to Supabase.
 * Missing/empty values are always placed at the bottom regardless of sort direction.
 */
export function sortQuestionsLocally(
  originalQuestions: Question[],
  config: AdminQuestionSortConfig
): Question[] {
  if (!Array.isArray(originalQuestions) || originalQuestions.length <= 1) {
    return Array.isArray(originalQuestions) ? [...originalQuestions] : [];
  }

  if (config.field === 'original') {
    return [...originalQuestions];
  }

  const dirMultiplier = config.direction === 'desc' ? -1 : 1;

  const indexed = originalQuestions.map((question, index) => ({ question, index }));

  indexed.sort((a, b) => {
    let cmp = 0;

    if (config.field === 'difficulty') {
      const rankA = getDifficultyRank(a.question);
      const rankB = getDifficultyRank(b.question);
      if (rankA === null && rankB === null) cmp = 0;
      else if (rankA === null) return 1;
      else if (rankB === null) return -1;
      else cmp = (rankA - rankB) * dirMultiplier;
    } else if (config.field === 'examYear') {
      const yearA = getExamYear(a.question);
      const yearB = getExamYear(b.question);
      if (yearA === null && yearB === null) cmp = 0;
      else if (yearA === null) return 1;
      else if (yearB === null) return -1;
      else cmp = (yearA - yearB) * dirMultiplier;
    } else {
      const valA = getStringField(a.question, config.field);
      const valB = getStringField(b.question, config.field);
      if (!valA && !valB) cmp = 0;
      else if (!valA) return 1;
      else if (!valB) return -1;
      else {
        cmp =
          valA.localeCompare(valB, undefined, {
            numeric: true,
            sensitivity: 'base',
          }) * dirMultiplier;
      }
    }

    if (cmp !== 0) return cmp;
    return a.index - b.index;
  });

  return indexed.map((entry) => entry.question);
}

/**
 * Identifies unhydrated QuizSessionGuard placeholder entries (for custom quizzes > 50 Qs)
 * so Admin local sorting can eagerly hydrate their metadata before sorting.
 */
export function findUnhydratedQuestionIds(questions: Question[]): string[] {
  if (!Array.isArray(questions)) return [];
  const missing: string[] = [];
  for (const q of questions) {
    if (
      q?.id &&
      !q.question &&
      (!Array.isArray(q.options) || q.options.length === 0)
    ) {
      missing.push(q.id);
    }
  }
  return missing;
}

export function getAdminSortBadgeLabel(config: AdminQuestionSortConfig): string | null {
  if (config.field === 'original') return null;
  const opt = ADMIN_SORT_FIELD_OPTIONS.find((item) => item.id === config.field);
  const arrow = config.direction === 'desc' ? '↓' : '↑';
  return `${opt?.shortLabel ?? config.field} ${arrow}`;
}
