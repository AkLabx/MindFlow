import { supabase } from '@/lib/supabase';
import { db } from '@/lib/db';
import { DB_TABLES } from '@/config/dbTables';
import { Question } from '@/features/quiz/types';
import { CanonicalExam, matchesCanonicalExam } from '../constants/examRegistry';
import { buildTaxonomySortMaps, getCachedQuestionTaxonomy } from '@/features/quiz/services/questionTaxonomyService';
import {
  buildSubjectTaxonomy,
  filterSubTopicQuestions,
  sortTaxonomyHierarchy,
} from '@/features/quiz/selectors/taxonomyCountEngine';
import {
  dedupeQuestions,
  normalizeDifficulty,
  normalizeSubTopicValue,
  normalizeText,
} from '@/features/quiz/utils/questionNormalizer';

export interface SubjectTopicsHierarchy {
  [topic: string]: Set<string>;
}

export interface SubjectTopicsCounts {
  [topic: string]: {
    [subTopic: string]: number;
  };
}

export interface SubjectTaxonomy {
  hierarchy: Record<string, string[]>;
  counts: Record<string, Record<string, number>>;
  totalQuestions: number;
}

const SUBTOPIC_JIT_PREFIX = 'subtopic_jit_v1:';
const SUBTOPIC_JIT_TTL_MS = 30 * 60 * 1000;
const FALLBACK_PAGE_SIZE = 1000;
const FALLBACK_MAX_ROWS = 20000;

const buildJitKey = (subject: string, topic: string, subTopic: string): string =>
  `${SUBTOPIC_JIT_PREFIX}${normalizeText(subject)}::${normalizeText(topic)}::${normalizeSubTopicValue(subTopic)}`;

export const subjectService = {
  /**
   * Fetches aggregated taxonomy (topics, subtopics, counts) using a safe 3-tier strategy:
   * 1. Verified complete `MindFlowDB.quiz_metadata_cache` (requires `quiz_metadata_sync` timestamp)
   * 2. Postgres Summary RPC (`get_subject_topics_summary`, SECURITY INVOKER) when unfiltered by exam
   * 3. Paginated PostgREST fallback (fixes silent 1,000-row truncation)
   */
  async fetchSubjectTaxonomy(
    subject: string,
    activeExam?: CanonicalExam | null,
    options?: { forceRefresh?: boolean }
  ): Promise<SubjectTaxonomy> {
    const cleanSubject = normalizeText(subject);
    if (!cleanSubject) {
      return { hierarchy: {}, counts: {}, totalQuestions: 0 };
    }

    const sortMaps = buildTaxonomySortMaps(getCachedQuestionTaxonomy());

    // 1. Tier 1: Only trust global quiz_metadata_cache if a full sync timestamp exists
    if (!options?.forceRefresh) {
      try {
        const [syncTs, cachedData] = await Promise.all([
          db.getSyncTimestamp('quiz_metadata_sync'),
          db.getQuizMetadataCache(),
        ]);
        if (syncTs && cachedData && cachedData.length > 0) {
          const result = buildSubjectTaxonomy(cachedData, cleanSubject, activeExam, sortMaps);
          if (result.totalQuestions > 0 || !activeExam) {
            return result;
          }
          // Even when 0 matches exist for activeExam on a complete cache, return truthful empty state
          return result;
        }
      } catch (err) {
        console.warn('[subjectService] Local IndexedDB read warning:', err);
      }
    }

    // 2. Tier 2: Call Server Aggregation RPC when unfiltered by exam
    if (!activeExam) {
      try {
        const { data, error } = await supabase.rpc('get_subject_topics_summary', {
          p_subject: cleanSubject,
        });

        if (error) {
          console.error('[subjectService] Error calling get_subject_topics_summary RPC:', error);
          throw error;
        }

        if (!data || typeof data !== 'object') {
          return { hierarchy: {}, counts: {}, totalQuestions: 0 };
        }

        const rawSummary = data as Record<
          string,
          { total?: number; subtopics?: Record<string, number> }
        >;

        const rawHierarchy: Record<string, string[]> = {};
        const counts: Record<string, Record<string, number>> = {};
        let totalQuestions = 0;

        for (const [topic, info] of Object.entries(rawSummary)) {
          const cleanTopic = normalizeText(topic);
          if (!cleanTopic) continue;
          const normalizedSubMap: Record<string, number> = {};
          for (const [rawSub, cnt] of Object.entries(info.subtopics || {})) {
            const cleanSub = normalizeSubTopicValue(rawSub);
            normalizedSubMap[cleanSub] = (normalizedSubMap[cleanSub] || 0) + (Number(cnt) || 0);
          }
          rawHierarchy[cleanTopic] = Object.keys(normalizedSubMap);
          counts[cleanTopic] = normalizedSubMap;
          totalQuestions += Number(info.total) || 0;
        }

        return {
          hierarchy: sortTaxonomyHierarchy(cleanSubject, rawHierarchy, sortMaps),
          counts,
          totalQuestions,
        };
      } catch (rpcErr) {
        console.error('[subjectService] RPC failed, falling back to paginated REST query:', rpcErr);
      }
    }

    // 3. Exam-filtered or RPC Fallback: paginated PostgREST query (avoids silent 1,000-row cap)
    const rows: Array<{
      id: string;
      v1_id?: string | null;
      topic?: string | null;
      subTopic?: string | null;
      examName?: string | null;
    }> = [];

    for (let from = 0; from < FALLBACK_MAX_ROWS; from += FALLBACK_PAGE_SIZE) {
      const { data, error } = await supabase
        .from(DB_TABLES.BANK.QUESTIONS)
        .select('id, v1_id, topic, subTopic, examName')
        .eq('subject', cleanSubject)
        .is('deleted_at', null)
        .range(from, from + FALLBACK_PAGE_SIZE - 1);

      if (error) throw error;
      if (!data || data.length === 0) break;

      rows.push(...data);
      if (data.length < FALLBACK_PAGE_SIZE) break;
    }

    const mapped = rows.map((row) => ({
      id: row.id,
      v1_id: row.v1_id ?? '',
      classification: {
        subject: cleanSubject,
        topic: normalizeText(row.topic),
        subTopic: normalizeSubTopicValue(row.subTopic),
      },
      sourceInfo: {
        examName: normalizeText(row.examName),
      },
    }));

    return buildSubjectTaxonomy(mapped, cleanSubject, activeExam, sortMaps);
  },

  /**
   * Fetches lightweight question metadata for a single specific subtopic.
   * Stores JIT rows in `MindFlowDB.sync_metadata` (`subtopic_jit_v1:*`) —
   * NEVER writes partial rows into global `quiz_metadata_cache`.
   */
  async fetchSubtopicMetadata(
    subject: string,
    topic: string,
    subTopic: string,
    activeExam?: CanonicalExam | null,
    options?: { forceRefresh?: boolean }
  ): Promise<Question[]> {
    const cleanSubject = normalizeText(subject);
    const cleanTopic = normalizeText(topic);
    const cleanSubTopic = normalizeSubTopicValue(subTopic);
    const jitKey = buildJitKey(cleanSubject, cleanTopic, cleanSubTopic);

    // 1a. Check verified complete global cache first
    if (!options?.forceRefresh) {
      try {
        const [syncTs, cached] = await Promise.all([
          db.getSyncTimestamp('quiz_metadata_sync'),
          db.getQuizMetadataCache(),
        ]);
        if (syncTs && cached && cached.length > 0) {
          const matched = filterSubTopicQuestions(cached, cleanSubject, cleanTopic, cleanSubTopic, activeExam);
          if (matched.length > 0) {
            return matched;
          }
        }
      } catch (err) {
        console.warn('[subjectService] Local global subtopic read warning:', err);
      }

      // 1b. Check isolated JIT subtopic cache in sync_metadata
      try {
        const jitEntry = await db.getCacheEntry<Question[]>(jitKey);
        if (
          jitEntry &&
          Array.isArray(jitEntry.data) &&
          Date.now() - jitEntry.updatedAt < SUBTOPIC_JIT_TTL_MS
        ) {
          return activeExam
            ? dedupeQuestions(
                jitEntry.data.filter((q) =>
                  matchesCanonicalExam(activeExam, q.sourceInfo?.examName ?? q.examName)
                )
              )
            : dedupeQuestions(jitEntry.data);
        }
      } catch (err) {
        console.warn('[subjectService] JIT subtopic cache read warning:', err);
      }
    }

    // 2. Query targeted RPC from server (SECURITY INVOKER — respects student RLS)
    const { data, error } = await supabase.rpc('get_subtopic_quiz_metadata', {
      p_subject: cleanSubject,
      p_topic: cleanTopic,
      p_subtopic: cleanSubTopic,
    });

    if (error) {
      console.error('[subjectService] Error fetching subtopic metadata RPC:', error);
      throw error;
    }

    if (!data || data.length === 0) return [];

    const mapped: Question[] = dedupeQuestions(
      data.map((row: any) => ({
        id: row.id,
        v1_id: normalizeText(row.v1_id),
        sourceInfo: {
          examName: normalizeText(row.examName),
          examYear: row.examYear || 0,
          examDateShift: normalizeText(row.examDateShift) || undefined,
        },
        classification: {
          subject: normalizeText(row.subject),
          topic: normalizeText(row.topic),
          subTopic: normalizeSubTopicValue(row.subTopic),
        },
        tags: row.tags || [],
        properties: {
          difficulty: normalizeDifficulty(row.difficulty),
          questionType: normalizeText(row.questionType) || 'MCQ',
        },
        question: '',
        options: [],
        correct: '',
        explanation: {},
        updated_at: row.updated_at,
      }))
    );

    // Store strictly in isolated JIT cache (never poisons global quiz_metadata_cache)
    await db.setCacheEntry(jitKey, mapped).catch((e) =>
      console.warn('[subjectService] Failed to store isolated JIT subtopic cache:', e)
    );

    return activeExam
      ? mapped.filter((q) => matchesCanonicalExam(activeExam, q.sourceInfo?.examName ?? q.examName))
      : mapped;
  },

  /**
   * Backward-compatible adapters
   */
  async fetchSubjectTopics(subject: string): Promise<SubjectTopicsHierarchy> {
    const taxonomy = await this.fetchSubjectTaxonomy(subject);
    const hierarchy: SubjectTopicsHierarchy = {};
    for (const [topic, subtopics] of Object.entries(taxonomy.hierarchy)) {
      hierarchy[topic] = new Set<string>(subtopics as string[]);
    }
    return hierarchy;
  },

  async fetchSubjectTopicCounts(subject: string): Promise<SubjectTopicsCounts> {
    const taxonomy = await this.fetchSubjectTaxonomy(subject);
    return taxonomy.counts;
  },
};
