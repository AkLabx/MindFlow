import { CanonicalExam, matchesCanonicalExam } from '@/features/dashboard/constants/examRegistry';
import {
  CANONICAL_SUBJECTS,
  TaxonomySortMaps,
  sortSubTopicsByTaxonomyOrder,
  sortSubjectsByTaxonomyOrder,
  sortTopicsByTaxonomyOrder,
} from '../services/questionTaxonomyService';
import {
  QuestionLike,
  dedupeQuestions,
  normalizeDifficulty,
  normalizeExamName,
  normalizeSubTopic,
  normalizeSubTopicValue,
  normalizeSubject,
  normalizeText,
  normalizeTopic,
} from '../utils/questionNormalizer';

export interface SubjectTaxonomyResult {
  hierarchy: Record<string, string[]>;
  counts: Record<string, Record<string, number>>;
  totalQuestions: number;
}

export interface DifficultyCounts {
  All: number;
  Easy: number;
  Medium: number;
  Hard: number;
  Unrated: number;
}

/**
 * Returns the canonical ordered list of subject DB names, automatically including
 * any new subjects present in the live taxonomy tree or question metadata.
 */
export function resolveAllSubjectNames(
  canonicalSubjects: readonly string[] = CANONICAL_SUBJECTS,
  metadata?: readonly QuestionLike[],
  sortMaps?: TaxonomySortMaps
): string[] {
  const seen = new Map<string, string>();
  const add = (raw: string | null | undefined) => {
    const clean = normalizeText(raw);
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!seen.has(key)) seen.set(key, clean);
  };

  for (const s of canonicalSubjects) add(s);
  if (metadata) {
    for (const q of metadata) add(normalizeSubject(q));
  }

  const names = Array.from(seen.values());
  if (sortMaps) {
    return sortSubjectsByTaxonomyOrder(names, sortMaps);
  }
  return names;
}

/**
 * Computes deduplicated question counts per subject across the active exam scope
 * (or all exams when `activeExam` is null).
 */
export function buildSubjectCounts<T extends QuestionLike>(
  metadata: readonly T[],
  activeExam: CanonicalExam | null | undefined,
  canonicalSubjects: readonly string[] = CANONICAL_SUBJECTS
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const subject of canonicalSubjects) {
    counts[normalizeText(subject)] = 0;
  }

  const deduped = dedupeQuestions(metadata);
  for (const q of deduped) {
    const subj = normalizeSubject(q);
    if (!subj) continue;
    if (activeExam && !matchesCanonicalExam(activeExam, normalizeExamName(q))) {
      continue;
    }
    counts[subj] = (counts[subj] || 0) + 1;
  }

  return counts;
}

/**
 * Builds topic -> subTopic hierarchy and exact counts for a subject,
 * optionally scoped to `activeExam`, deduplicated by `v1_id || id`, and
 * sorted by `question_taxonomy.sort_order` (alphabetical fallback).
 */
export function buildSubjectTaxonomy<T extends QuestionLike>(
  metadata: readonly T[],
  subject: string,
  activeExam?: CanonicalExam | null,
  sortMaps?: TaxonomySortMaps
): SubjectTaxonomyResult {
  const targetSubject = normalizeText(subject);
  if (!targetSubject || !metadata || metadata.length === 0) {
    return { hierarchy: {}, counts: {}, totalQuestions: 0 };
  }

  const deduped = dedupeQuestions(metadata);
  const hierarchySets: Record<string, Set<string>> = {};
  const counts: Record<string, Record<string, number>> = {};
  let totalQuestions = 0;

  for (const q of deduped) {
    if (normalizeSubject(q) !== targetSubject) continue;
    if (activeExam && !matchesCanonicalExam(activeExam, normalizeExamName(q))) {
      continue;
    }

    const topic = normalizeTopic(q);
    if (!topic) continue;

    const subTopic = normalizeSubTopic(q);
    if (!hierarchySets[topic]) {
      hierarchySets[topic] = new Set<string>();
    }
    hierarchySets[topic].add(subTopic);

    if (!counts[topic]) {
      counts[topic] = {};
    }
    counts[topic][subTopic] = (counts[topic][subTopic] || 0) + 1;
    totalQuestions++;
  }

  const rawTopics = Object.keys(hierarchySets);
  const orderedTopics = sortMaps
    ? sortTopicsByTaxonomyOrder(rawTopics, [targetSubject], sortMaps)
    : rawTopics.sort((a, b) => a.localeCompare(b));

  const hierarchy: Record<string, string[]> = {};
  for (const topic of orderedTopics) {
    const rawSubs = Array.from(hierarchySets[topic]);
    hierarchy[topic] = sortMaps
      ? sortSubTopicsByTaxonomyOrder(rawSubs, [targetSubject], [topic], sortMaps)
      : rawSubs.sort((a, b) => a.localeCompare(b));
  }

  return {
    hierarchy,
    counts,
    totalQuestions,
  };
}

/**
 * Sorts an existing raw hierarchy map (e.g. from Postgres RPC summary) using
 * canonical `question_taxonomy.sort_order`.
 */
export function sortTaxonomyHierarchy(
  subject: string,
  rawHierarchy: Record<string, string[]>,
  sortMaps?: TaxonomySortMaps
): Record<string, string[]> {
  const targetSubject = normalizeText(subject);
  const rawTopics = Object.keys(rawHierarchy);
  const orderedTopics = sortMaps
    ? sortTopicsByTaxonomyOrder(rawTopics, [targetSubject], sortMaps)
    : rawTopics.sort((a, b) => a.localeCompare(b));

  const sorted: Record<string, string[]> = {};
  for (const topic of orderedTopics) {
    const rawSubs = rawHierarchy[topic] || [];
    sorted[topic] = sortMaps
      ? sortSubTopicsByTaxonomyOrder(rawSubs, [targetSubject], [topic], sortMaps)
      : [...rawSubs].sort((a, b) => a.localeCompare(b));
  }
  return sorted;
}

/**
 * Filters and deduplicates question metadata matching a single
 * (subject, topic, subTopic, optional activeExam) slice.
 */
export function filterSubTopicQuestions<T extends QuestionLike>(
  metadata: readonly T[],
  subject: string,
  topic: string,
  subTopic: string,
  activeExam?: CanonicalExam | null
): T[] {
  const targetSubject = normalizeText(subject);
  const targetTopic = normalizeText(topic);
  const targetSubTopic = normalizeSubTopicValue(subTopic);

  if (!targetSubject || !targetTopic || !metadata || metadata.length === 0) {
    return [];
  }

  const matched = metadata.filter(
    (q) =>
      normalizeSubject(q) === targetSubject &&
      normalizeTopic(q) === targetTopic &&
      normalizeSubTopic(q) === targetSubTopic &&
      (!activeExam || matchesCanonicalExam(activeExam, normalizeExamName(q)))
  );

  return dedupeQuestions(matched);
}

/**
 * Computes normalized difficulty breakdown counts for a question list.
 */
export function computeDifficultyCounts<T extends QuestionLike>(
  questions: readonly T[]
): DifficultyCounts {
  const deduped = dedupeQuestions(questions);
  const counts: DifficultyCounts = {
    All: deduped.length,
    Easy: 0,
    Medium: 0,
    Hard: 0,
    Unrated: 0,
  };

  for (const q of deduped) {
    const diff = normalizeDifficulty(q.properties?.difficulty);
    counts[diff]++;
  }

  return counts;
}
