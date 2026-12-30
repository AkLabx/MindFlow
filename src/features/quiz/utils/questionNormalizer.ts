/**
 * Canonical Question Field Normalizer & Deduplicator.
 * Single source of truth for trimming, empty-string coalescing,
 * difficulty normalization, and v1_id/id deduplication across
 * Dashboard, Subject Topics, Start Sheet, Services, and Progress checks.
 */

export type CanonicalDifficulty = 'Easy' | 'Medium' | 'Hard' | 'Unrated';

export interface QuestionLike {
  id: string;
  v1_id?: string | null;
  subject?: string | null;
  topic?: string | null;
  subTopic?: string | null;
  examName?: string | null;
  classification?: {
    subject?: string | null;
    topic?: string | null;
    subTopic?: string | null;
  } | null;
  sourceInfo?: {
    examName?: string | null;
  } | null;
  properties?: {
    difficulty?: string | null;
    questionType?: string | null;
  } | null;
}

export const normalizeText = (value: string | null | undefined): string =>
  typeof value === 'string' ? value.trim() : '';

export const normalizeSubject = (q: QuestionLike): string =>
  normalizeText(q.subject ?? q.classification?.subject);

export const normalizeTopic = (q: QuestionLike): string =>
  normalizeText(q.topic ?? q.classification?.topic);

export const normalizeSubTopic = (q: QuestionLike): string => {
  const raw = normalizeText(q.subTopic ?? q.classification?.subTopic);
  return raw || 'General';
};

export const normalizeSubTopicValue = (value: string | null | undefined): string => {
  const raw = normalizeText(value);
  return raw || 'General';
};

export const normalizeExamName = (q: QuestionLike): string =>
  normalizeText(q.examName ?? q.sourceInfo?.examName);

/**
 * Normalizes any raw difficulty string into canonical casing without silently
 * coercing blank/missing values to `'Medium'`.
 */
export const normalizeDifficulty = (raw: string | null | undefined): CanonicalDifficulty => {
  const norm = normalizeText(raw).toLowerCase();
  if (norm === 'easy') return 'Easy';
  if (norm === 'medium') return 'Medium';
  if (norm === 'hard') return 'Hard';
  return 'Unrated';
};

export const getQuestionDedupKey = (q: { id: string; v1_id?: string | null }): string => {
  const v1 = normalizeText(q.v1_id);
  return v1 || q.id;
};

export const dedupeQuestions = <T extends { id: string; v1_id?: string | null }>(
  items: readonly T[]
): T[] => {
  if (!items || items.length === 0) return [];
  const map = new Map<string, T>();
  for (const item of items) {
    if (!item?.id) continue;
    map.set(getQuestionDedupKey(item), item);
  }
  return Array.from(map.values());
};
