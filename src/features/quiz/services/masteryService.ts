import { supabase } from '../../../lib/supabase';
import { db } from '../../../lib/db';
import { DB_RPCS, DB_TABLES } from '../../../config/dbTables';
import { InitialFilters, Question } from '../types';
import { useSyncStore } from '../stores/useSyncStore';
import { fetchQuestionsByIds } from './questionService';
import {
  type CanonicalSubject,
  isCanonicalSubject,
  resolveCanonicalSubject,
} from './questionTaxonomyService';
import { computeFsrsRetrievability } from '../../ai/services/fsrsMasteryEngine';
import type { CustomQuizTimerConfig } from '../utils/customQuizTimer';
import { normalizeV4QuestionFields } from '../utils/quizV4Adapter';

export const MASTERY_CACHE_PREFIX = 'user_mastery_cache_v1_';
export const MASTERY_CACHE_UPDATED_EVENT = 'mindflow:mastery-cache-updated';
const MASTERY_SYNC_STALE_MS = 5 * 60 * 1000;
const MASTERY_SYNC_LIMIT = 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export type MasteryTier = 
  | 'CRITICAL_ERROR' 
  | 'REPEATED_ERROR' 
  | 'FRESH_SLIP' 
  | 'UNVERIFIED_GUESS' 
  | 'FAMILIAR' 
  | 'MASTERED';

export interface QuestionInteraction {
  question_id: string;
  subject?: string;
  topic?: string;
  difficulty?: string;
  is_correct: boolean;
  selected_option?: string | null;
  correct_option?: string;
  quiz_id?: string;
}

export interface UserQuestionMasteryRecord {
  id: string;
  user_id: string;
  question_id: string;
  subject: string;
  topic?: string;
  sub_topic?: string;
  difficulty?: string;
  times_attempted: number;
  times_correct: number;
  times_incorrect: number;
  times_skipped: number;
  consecutive_correct: number;
  consecutive_incorrect: number;
  last_status: 'correct' | 'incorrect' | 'skipped';
  vulnerability_index: number;
  mastery_tier: MasteryTier;
  last_selected_option?: string;
  correct_option?: string;
  user_note?: string;
  last_quiz_id?: string;
  first_attempted_at: string;
  last_attempted_at: string;
  next_review_due_at: string;
  mastered_at?: string;
  question?: Question;
}

export interface MasterySummary {
  criticalCount: number;
  repeatedCount: number;
  slipsCount: number;
  unverifiedCount: number;
  familiarCount: number;
  masteredCount: number;
  totalTracked: number;
  overallVulnerabilityScore: number;
  subjectBreakdown: { [subject: string]: number };
}

export interface MasteryFilterParams {
  tier?: 'all' | 'all_mistakes' | 'critical' | 'repeated' | 'slips' | 'unverified' | 'familiar' | 'mastered';
  subject?: string;
  searchQuery?: string;
  limit?: number;
  offset?: number;
}

const normalizeMasterySubject = (raw?: string | null): string =>
  resolveCanonicalSubject(raw) || 'Static GK';

/**
 * Strict canonical practice subject validator shared across Mistake Notebook,
 * Vulnerability Engine, and `/progress` weak-topic launchers (`DEC-0078`, `DEC-0097`).
 * Accepts the 15 canonical subjects plus the direct `Economy` -> `Economics` alias;
 * excludes combined/ambiguous buckets (`Science`, `General Studies`, `General`, `Unknown`).
 */
export function isStrictCanonicalPracticeSubject(raw?: string | null): CanonicalSubject | '' {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  if (isCanonicalSubject(trimmed)) return trimmed;
  if (trimmed.toLowerCase() === 'economy') return 'Economics';
  return '';
}

const MASTERY_TIER_PRIORITY: Record<MasteryTier, number> = {
  CRITICAL_ERROR: 0,
  REPEATED_ERROR: 1,
  FRESH_SLIP: 2,
  UNVERIFIED_GUESS: 3,
  FAMILIAR: 4,
  MASTERED: 5,
};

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

export function getMasteryRecordRetrievability(
  row: Pick<
    UserQuestionMasteryRecord,
    'mastery_tier' | 'times_incorrect' | 'consecutive_correct' | 'last_attempted_at'
  >,
  nowMs: number = Date.now()
): number {
  const lastTs = Date.parse(row.last_attempted_at || '') || nowMs;
  const elapsedDays = Math.max(0, (nowMs - lastTs) / ONE_DAY_MS);
  const stability = stabilityDaysForMasteryTier(row as UserQuestionMasteryRecord);
  return computeFsrsRetrievability(elapsedDays, stability);
}

/**
 * Deterministic adaptive drill ranking: unresolved mistake tiers first,
 * overdue reviews next, lowest FSRS v5 retrievability, then highest MVI.
 */
export function rankMasteryRecordsForDrill(
  records: UserQuestionMasteryRecord[],
  nowMs: number = Date.now()
): UserQuestionMasteryRecord[] {
  return [...records].sort((a, b) => {
    const tierDiff =
      (MASTERY_TIER_PRIORITY[a.mastery_tier] ?? 9) -
      (MASTERY_TIER_PRIORITY[b.mastery_tier] ?? 9);
    if (tierDiff !== 0) return tierDiff;

    const aDueTs = Date.parse(a.next_review_due_at || '') || 0;
    const bDueTs = Date.parse(b.next_review_due_at || '') || 0;
    const aOverdue = aDueTs > 0 && aDueTs <= nowMs ? 0 : 1;
    const bOverdue = bDueTs > 0 && bDueTs <= nowMs ? 0 : 1;
    if (aOverdue !== bOverdue) return aOverdue - bOverdue;

    const retDiff =
      getMasteryRecordRetrievability(a, nowMs) - getMasteryRecordRetrievability(b, nowMs);
    if (Math.abs(retDiff) > 0.005) return retDiff;

    const mviDiff = (b.vulnerability_index || 0) - (a.vulnerability_index || 0);
    if (mviDiff !== 0) return mviDiff;

    return aDueTs - bDueTs;
  });
}

const hasPlayableQuestionOptions = (q: Question | undefined): boolean =>
  Boolean(q && Array.isArray(q.options) && q.options.length > 0);

const mapDbRowToQuestion = (row: any): Question => ({
  id: row.id,
  v1_id: row.v1_id,
  sourceInfo: {
    examName: row.examName,
    examYear: row.examYear,
    examDateShift: row.examDateShift,
  },
  classification: {
    subject: row.subject,
    topic: row.topic,
    subTopic: row.subTopic,
  },
  tags: row.tags || [],
  properties: {
    difficulty: row.difficulty,
    questionType: row.questionType,
  },
  question: row.question,
  question_hi: row.question_hi,
  options: row.options,
  options_hi: row.options_hi,
  correct: row.correct,
  explanation: row.explanation,
  question_image_url: row.question_image_url ?? undefined,
  explanation_image_url: row.explanation_image_url ?? undefined,
  ...normalizeV4QuestionFields(row),
  paper_part: row.paper_part ?? null,
  paper_question_no:
    typeof row.paper_question_no === 'number' && Number.isFinite(row.paper_question_no)
      ? row.paper_question_no
      : null,
  paper_label: row.paper_label ?? null,
});

export interface AdaptiveDrillFetchResult {
  questions: Question[];
  mistakeCount: number;
  topUpCount: number;
  isOfflineFallback: boolean;
}

const stripQuestionPayload = (record: UserQuestionMasteryRecord): UserQuestionMasteryRecord => {
  if (!record.question) return record;
  const { question: _omit, ...lean } = record;
  return lean;
};

const emitMasteryCacheUpdated = (userId: string) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(MASTERY_CACHE_UPDATED_EVENT, { detail: { userId } }));
  }
};

const isRetriableMasteryNetworkError = (err: unknown): boolean => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const anyErr = err as { message?: string; code?: string } | null;
  const code = String(anyErr?.code ?? '').toLowerCase();
  if (code.startsWith('pgrst') || code === '42501' || code === '22p02' || code === '23503') {
    return false;
  }
  const msg = String(anyErr?.message ?? err ?? '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('offline')
  );
};

/**
 * Pure mirror of `public.record_question_interactions` tier, vulnerability & interval scheduling
 * so offline quiz submissions update local MindFlowDB mastery state deterministically in 0ms.
 */
export function computeOptimisticMasteryUpdate(
  existing: UserQuestionMasteryRecord | undefined,
  interaction: QuestionInteraction,
  userId: string,
  nowMs: number = Date.now()
): UserQuestionMasteryRecord {
  const nowIso = new Date(nowMs).toISOString();
  const isCorrect = Boolean(interaction.is_correct);
  const subject = normalizeMasterySubject(interaction.subject ?? existing?.subject);
  const topic = interaction.topic ?? existing?.topic;
  const difficulty = interaction.difficulty || existing?.difficulty || 'Medium';

  const prevAttempted = existing?.times_attempted ?? 0;
  const prevCorrect = existing?.times_correct ?? 0;
  const prevIncorrect = existing?.times_incorrect ?? 0;
  const prevConsecCorrect = existing?.consecutive_correct ?? 0;
  const prevConsecIncorrect = existing?.consecutive_incorrect ?? 0;

  const timesAttempted = prevAttempted + 1;
  const timesCorrect = prevCorrect + (isCorrect ? 1 : 0);
  const timesIncorrect = prevIncorrect + (isCorrect ? 0 : 1);
  const consecutiveCorrect = isCorrect ? prevConsecCorrect + 1 : 0;
  const consecutiveIncorrect = isCorrect ? 0 : prevConsecIncorrect + 1;

  let vulnerabilityIndex: number;
  let masteryTier: MasteryTier;
  let intervalDays: number;

  if (timesAttempted === 1) {
    if (isCorrect) {
      vulnerabilityIndex = 30;
      masteryTier = 'UNVERIFIED_GUESS';
      intervalDays = 3;
    } else {
      vulnerabilityIndex = 50;
      masteryTier = 'FRESH_SLIP';
      intervalDays = 1;
    }
  } else if (isCorrect) {
    if (consecutiveCorrect >= 3) {
      vulnerabilityIndex = 0;
      masteryTier = 'MASTERED';
      intervalDays = 30;
    } else if (consecutiveCorrect === 2) {
      vulnerabilityIndex = 15;
      masteryTier = 'FAMILIAR';
      intervalDays = 7;
    } else {
      if (timesIncorrect >= 3) {
        vulnerabilityIndex = 65;
        masteryTier = 'REPEATED_ERROR';
      } else if (timesIncorrect === 2) {
        vulnerabilityIndex = 40;
        masteryTier = 'FRESH_SLIP';
      } else {
        vulnerabilityIndex = 20;
        masteryTier = 'FAMILIAR';
      }
      intervalDays = 3;
    }
  } else {
    if (timesIncorrect >= 3) {
      vulnerabilityIndex = Math.min(100, 90 + timesIncorrect * 2);
      masteryTier = 'CRITICAL_ERROR';
      intervalDays = 1;
    } else if (timesIncorrect === 2) {
      vulnerabilityIndex = 75;
      masteryTier = 'REPEATED_ERROR';
      intervalDays = 2;
    } else {
      vulnerabilityIndex = 50;
      masteryTier = 'FRESH_SLIP';
      intervalDays = 3;
    }
  }

  return {
    id: existing?.id ?? `local-${interaction.question_id}`,
    user_id: userId,
    question_id: interaction.question_id,
    subject,
    topic,
    sub_topic: existing?.sub_topic,
    difficulty,
    times_attempted: timesAttempted,
    times_correct: timesCorrect,
    times_incorrect: timesIncorrect,
    times_skipped: existing?.times_skipped ?? 0,
    consecutive_correct: consecutiveCorrect,
    consecutive_incorrect: consecutiveIncorrect,
    last_status: isCorrect ? 'correct' : 'incorrect',
    vulnerability_index: vulnerabilityIndex,
    mastery_tier: masteryTier,
    last_selected_option: interaction.selected_option ?? existing?.last_selected_option,
    correct_option: interaction.correct_option ?? existing?.correct_option,
    user_note: existing?.user_note,
    last_quiz_id: interaction.quiz_id ?? existing?.last_quiz_id,
    first_attempted_at: existing?.first_attempted_at ?? nowIso,
    last_attempted_at: nowIso,
    next_review_due_at: new Date(nowMs + intervalDays * ONE_DAY_MS).toISOString(),
    mastered_at: masteryTier === 'MASTERED' ? nowIso : undefined,
  };
}

class MasteryService {
  private hasCheckedBackfill = false;
  private inFlightSync = new Map<string, Promise<UserQuestionMasteryRecord[]>>();

  /**
   * Builds a 0ms local question index from MindFlowDB (`saved_quizzes`, `bookmarks`,
   * `quiz_metadata_cache`), preferring hydrated payloads with playable `options`.
   */
  async getLocalQuestionIndex(): Promise<Map<string, Question>> {
    const map = new Map<string, Question>();
    const register = (q: Question | undefined) => {
      if (!q || !q.id) return;
      const prev = map.get(q.id);
      if (!prev || (!hasPlayableQuestionOptions(prev) && hasPlayableQuestionOptions(q))) {
        map.set(q.id, q);
      }
    };

    const [savedQuizzes, bookmarks, metadataCache] = await Promise.all([
      typeof db.getAllSavedQuizzes === 'function'
        ? db.getAllSavedQuizzes().catch(() => [] as any[])
        : Promise.resolve([] as any[]),
      typeof db.getAllBookmarks === 'function'
        ? db.getAllBookmarks().catch(() => [] as Question[])
        : Promise.resolve([] as Question[]),
      typeof db.getQuizMetadataCache === 'function'
        ? db.getQuizMetadataCache().catch(() => [] as Question[])
        : Promise.resolve([] as Question[]),
    ]);

    for (const q of metadataCache || []) register(q);
    for (const b of bookmarks || []) register(b);
    for (const sq of savedQuizzes || []) {
      for (const q of sq?.questions || []) register(q);
    }
    return map;
  }

  /**
   * Attaches local cached Question payloads & canonical subject/topic metadata
   * onto lean `user_question_mastery` rows (never inventing fake subjects).
   */
  hydrateMasteryRecordsLocally(
    records: UserQuestionMasteryRecord[],
    localMap: Map<string, Question>
  ): UserQuestionMasteryRecord[] {
    return records.map((row) => {
      const localQ = localMap.get(row.question_id);
      const mergedQ =
        hasPlayableQuestionOptions(row.question) ? row.question : (localQ ?? row.question);
      const resolvedSubj =
        resolveCanonicalSubject(row.subject) ||
        resolveCanonicalSubject(mergedQ?.subject ?? mergedQ?.classification?.subject);
      const topic = row.topic || mergedQ?.topic || mergedQ?.classification?.topic;
      return {
        ...row,
        subject: resolvedSubj || row.subject,
        topic,
        question: mergedQ,
      };
    });
  }

  private applyLocalMasteryFilters(
    records: UserQuestionMasteryRecord[],
    filters: MasteryFilterParams = {}
  ): UserQuestionMasteryRecord[] {
    let result = [...records];
    if (filters.tier && filters.tier !== 'all') {
      const tierMap: Record<string, MasteryTier[]> = {
        all_mistakes: ['CRITICAL_ERROR', 'REPEATED_ERROR', 'FRESH_SLIP'],
        critical: ['CRITICAL_ERROR'],
        repeated: ['REPEATED_ERROR'],
        slips: ['FRESH_SLIP'],
        unverified: ['UNVERIFIED_GUESS'],
        familiar: ['FAMILIAR'],
        mastered: ['MASTERED'],
      };
      const allowed = tierMap[filters.tier] ?? [];
      result = result.filter((r) => allowed.includes(r.mastery_tier));
    }
    if (filters.subject && filters.subject !== 'all') {
      const target = isStrictCanonicalPracticeSubject(filters.subject) || filters.subject.trim();
      result = result.filter(
        (r) =>
          (isStrictCanonicalPracticeSubject(r.subject) || r.subject.trim()).toLowerCase() ===
          target.toLowerCase()
      );
    }
    if (filters.searchQuery?.trim()) {
      const qLower = filters.searchQuery.toLowerCase();
      result = result.filter((r) => {
        const matchQuestion = r.question?.question?.toLowerCase().includes(qLower) || false;
        const matchQuestionHi = r.question?.question_hi?.toLowerCase().includes(qLower) || false;
        const matchNote = r.user_note?.toLowerCase().includes(qLower) || false;
        const matchTopic = r.topic?.toLowerCase().includes(qLower) || false;
        return matchQuestion || matchQuestionHi || matchNote || matchTopic;
      });
    }
    const ranked = rankMasteryRecordsForDrill(result);
    const offset = filters.offset || 0;
    const limit = Math.min(500, filters.limit || 50);
    return ranked.slice(offset, offset + limit);
  }

  /**
   * 0ms offline-first read of cached `user_question_mastery` enriched with local
   * `MindFlowDB` Question payloads, ranked by FSRS v5 retrievability & mistake urgency.
   */
  async getCachedMasteryWithLocalQuestions(
    userId?: string | null,
    filters: MasteryFilterParams = {}
  ): Promise<UserQuestionMasteryRecord[]> {
    if (!userId) return [];
    const [cached, localMap] = await Promise.all([
      this.readCachedMasteryRecords(userId),
      this.getLocalQuestionIndex(),
    ]);
    if (cached.length === 0) return [];
    const hydrated = this.hydrateMasteryRecordsLocally(cached, localMap);
    return this.applyLocalMasteryFilters(hydrated, {
      ...filters,
      limit: filters.limit ?? 300,
    });
  }

  /**
   * 0ms offline-first read of cached `user_question_mastery` rows from MindFlowDB.
   */
  async readCachedMasteryRecords(userId?: string | null): Promise<UserQuestionMasteryRecord[]> {
    if (!userId) return [];
    try {
      const entry = await db.getCacheEntry<UserQuestionMasteryRecord[]>(`${MASTERY_CACHE_PREFIX}${userId}`);
      return Array.isArray(entry?.data) ? entry.data : [];
    } catch {
      return [];
    }
  }

  private async writeCachedMasteryRecords(
    userId: string,
    records: UserQuestionMasteryRecord[]
  ): Promise<void> {
    if (!userId) return;
    try {
      const lean = records.map(stripQuestionPayload);
      await db.setCacheEntry(`${MASTERY_CACHE_PREFIX}${userId}`, lean);
    } catch {
      // Non-fatal cache write failure
    }
  }

  private hasPendingMasteryQueue(userId: string): boolean {
    try {
      return useSyncStore.getState().queue.some(
        (ev) =>
          ev.type === 'mastery_interactions_recorded' &&
          (!ev.payload?.userId || ev.payload.userId === userId)
      );
    } catch {
      return false;
    }
  }

  /**
   * Background SWR sync of `user_question_mastery` rows into MindFlowDB.
   * Respects stale-time TTL, preserves newer optimistic records while offline queue is pending,
   * and returns cached rows immediately on offline/error conditions.
   */
  async syncMasteryRecords(
    userId?: string | null,
    options?: { forceRefresh?: boolean; staleMs?: number }
  ): Promise<UserQuestionMasteryRecord[]> {
    if (!userId) return [];

    const existingFlight = this.inFlightSync.get(userId);
    if (existingFlight && !options?.forceRefresh) {
      return existingFlight;
    }

    const run = async (): Promise<UserQuestionMasteryRecord[]> => {
      const staleMs = options?.staleMs ?? MASTERY_SYNC_STALE_MS;
      const cacheEntry = await db
        .getCacheEntry<UserQuestionMasteryRecord[]>(`${MASTERY_CACHE_PREFIX}${userId}`)
        .catch(() => null);
      const localRecords = Array.isArray(cacheEntry?.data) ? cacheEntry.data : [];

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return localRecords;
      }

      if (
        !options?.forceRefresh &&
        cacheEntry &&
        Date.now() - cacheEntry.updatedAt < staleMs &&
        localRecords.length > 0
      ) {
        return localRecords;
      }

      try {
        const { data, error } = await supabase
          .from(DB_TABLES.BANK.MASTERY)
          .select('*')
          .eq('user_id', userId)
          .order('next_review_due_at', { ascending: true })
          .limit(MASTERY_SYNC_LIMIT);

        if (error) {
          console.warn('[masteryService] Background mastery sync skipped:', error);
          return localRecords;
        }

        const remoteRows = Array.isArray(data)
          ? (data as UserQuestionMasteryRecord[]).map((row) => ({
              ...row,
              subject: normalizeMasterySubject(row.subject),
            }))
          : [];

        // Preserve any locally-newer optimistic updates if offline mastery events are still queued
        let merged = remoteRows;
        if (this.hasPendingMasteryQueue(userId) && localRecords.length > 0) {
          const byId = new Map<string, UserQuestionMasteryRecord>();
          for (const row of remoteRows) byId.set(row.question_id, row);
          for (const local of localRecords) {
            const remote = byId.get(local.question_id);
            const localTs = Date.parse(local.last_attempted_at || '') || 0;
            const remoteTs = remote ? Date.parse(remote.last_attempted_at || '') || 0 : -1;
            if (!remote || localTs > remoteTs) {
              byId.set(local.question_id, local);
            }
          }
          merged = Array.from(byId.values());
        }

        await this.writeCachedMasteryRecords(userId, merged);
        emitMasteryCacheUpdated(userId);
        return merged;
      } catch (err) {
        console.warn('[masteryService] Unexpected sync error; using cached mastery:', err);
        return localRecords;
      }
    };

    const promise = run().finally(() => {
      if (this.inFlightSync.get(userId) === promise) {
        this.inFlightSync.delete(userId);
      }
    });
    this.inFlightSync.set(userId, promise);
    return promise;
  }

  /**
   * Record a batch of question interactions after quiz completion.
   * Updates local MindFlowDB mastery cache optimistically in 0ms and queues offline replay on drop.
   */
  async recordInteractions(
    interactions: QuestionInteraction[]
  ): Promise<{ success: boolean; processed: number; queued?: boolean }> {
    if (!interactions || interactions.length === 0) {
      return { success: true, processed: 0 };
    }

    const { data: { session } } = await supabase.auth.getSession();
    const userId = session?.user?.id;
    if (!userId) {
      return { success: false, processed: 0 };
    }

    const normalizedInteractions = interactions
      .filter((item) => Boolean(item?.question_id))
      .map((item) => ({
        ...item,
        subject: normalizeMasterySubject(item.subject),
      }));

    if (normalizedInteractions.length === 0) {
      return { success: true, processed: 0 };
    }

    // 1. Optimistic 0ms local MindFlowDB update
    try {
      const cached = await this.readCachedMasteryRecords(userId);
      const map = new Map<string, UserQuestionMasteryRecord>();
      for (const rec of cached) map.set(rec.question_id, rec);
      const nowMs = Date.now();
      for (const interaction of normalizedInteractions) {
        const updated = computeOptimisticMasteryUpdate(
          map.get(interaction.question_id),
          interaction,
          userId,
          nowMs
        );
        map.set(interaction.question_id, updated);
      }
      await this.writeCachedMasteryRecords(userId, Array.from(map.values()));
      emitMasteryCacheUpdated(userId);
    } catch (cacheErr) {
      console.warn('[masteryService] Optimistic cache update skipped:', cacheErr);
    }

    // 2. Offline queue fallback
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      useSyncStore.getState().addEvent({
        type: 'mastery_interactions_recorded',
        payload: { userId, interactions: normalizedInteractions },
      });
      return { success: true, processed: normalizedInteractions.length, queued: true };
    }

    try {
      const { data, error } = await supabase.rpc(DB_RPCS.RECORD_QUESTION_INTERACTIONS, {
        p_interactions: normalizedInteractions,
      });

      if (error) {
        if (isRetriableMasteryNetworkError(error)) {
          useSyncStore.getState().addEvent({
            type: 'mastery_interactions_recorded',
            payload: { userId, interactions: normalizedInteractions },
          });
          return { success: true, processed: normalizedInteractions.length, queued: true };
        }
        console.error('[masteryService] Error recording interactions:', error);
        return { success: false, processed: 0 };
      }

      return data || { success: true, processed: normalizedInteractions.length };
    } catch (err) {
      if (isRetriableMasteryNetworkError(err)) {
        useSyncStore.getState().addEvent({
          type: 'mastery_interactions_recorded',
          payload: { userId, interactions: normalizedInteractions },
        });
        return { success: true, processed: normalizedInteractions.length, queued: true };
      }
      console.error('[masteryService] Unexpected error recording interactions:', err);
      return { success: false, processed: 0 };
    }
  }

  /**
   * Backfill historical quiz interactions into the mastery table
   */
  async backfillHistoricalData(): Promise<{ success: boolean; backfilled_interactions: number }> {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) {
      return { success: false, backfilled_interactions: 0 };
    }

    try {
      const { data, error } = await supabase.rpc(DB_RPCS.BACKFILL_USER_QUESTION_MASTERY);
      if (error) {
        console.error('[masteryService] Error executing backfill:', error);
        return { success: false, backfilled_interactions: 0 };
      }
      return data || { success: true, backfilled_interactions: 0 };
    } catch (err) {
      console.error('[masteryService] Unexpected error during backfill:', err);
      return { success: false, backfilled_interactions: 0 };
    }
  }

  /**
   * Compute MasterySummary from any list of mastery records (pure helper for offline cache).
   */
  buildSummaryFromRecords(records: UserQuestionMasteryRecord[]): MasterySummary {
    const summary: MasterySummary = {
      criticalCount: 0,
      repeatedCount: 0,
      slipsCount: 0,
      unverifiedCount: 0,
      familiarCount: 0,
      masteredCount: 0,
      totalTracked: records.length,
      overallVulnerabilityScore: 0,
      subjectBreakdown: {},
    };

    if (records.length === 0) return summary;

    let totalVulnerability = 0;
    for (const row of records) {
      totalVulnerability += row.vulnerability_index || 0;
      switch (row.mastery_tier) {
        case 'CRITICAL_ERROR':
          summary.criticalCount++;
          break;
        case 'REPEATED_ERROR':
          summary.repeatedCount++;
          break;
        case 'FRESH_SLIP':
          summary.slipsCount++;
          break;
        case 'UNVERIFIED_GUESS':
          summary.unverifiedCount++;
          break;
        case 'FAMILIAR':
          summary.familiarCount++;
          break;
        case 'MASTERED':
          summary.masteredCount++;
          break;
      }
      const sub = normalizeMasterySubject(row.subject);
      summary.subjectBreakdown[sub] = (summary.subjectBreakdown[sub] || 0) + 1;
    }

    summary.overallVulnerabilityScore = Math.round(totalVulnerability / records.length);
    return summary;
  }

  /**
   * Get high-level summary of question mastery, cognitive tiers, and vulnerability score
   */
  async getMasterySummary(): Promise<MasterySummary> {
    const { data: { session } } = await supabase.auth.getSession();
    const userId = session?.user?.id;
    if (!userId) {
      return this.emptySummary();
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const cached = await this.readCachedMasteryRecords(userId);
      return this.buildSummaryFromRecords(cached);
    }

    try {
      const { data, error } = await supabase
        .from(DB_TABLES.BANK.MASTERY)
        .select('mastery_tier, vulnerability_index, subject');

      if (error) {
        console.error('[masteryService] Error fetching mastery summary:', error);
        const cached = await this.readCachedMasteryRecords(userId);
        return this.buildSummaryFromRecords(cached);
      }

      // If user has 0 records but has not checked backfill yet, trigger backfill once
      if ((!data || data.length === 0) && !this.hasCheckedBackfill) {
        this.hasCheckedBackfill = true;
        const backfillRes = await this.backfillHistoricalData();
        if (backfillRes.backfilled_interactions > 0) {
          return this.getMasterySummary();
        }
      }

      return this.buildSummaryFromRecords((data || []) as UserQuestionMasteryRecord[]);
    } catch (err) {
      console.error('[masteryService] Error in getMasterySummary:', err);
      const cached = await this.readCachedMasteryRecords(userId);
      return this.buildSummaryFromRecords(cached);
    }
  }

  /**
   * Fetch mastery records with filtering, joined with question data
   */
  async getMasteryQuestions(filters: MasteryFilterParams = {}): Promise<UserQuestionMasteryRecord[]> {
    const { data: { session } } = await supabase.auth.getSession();
    const userId = session?.user?.id;
    if (!userId) {
      return [];
    }

    const hydrateFromCache = async (): Promise<UserQuestionMasteryRecord[]> => {
      const cached = await this.readCachedMasteryRecords(userId);
      if (cached.length === 0) return [];
      const localMap = await this.getLocalQuestionIndex();
      return this.applyLocalMasteryFilters(
        this.hydrateMasteryRecordsLocally(cached, localMap),
        filters
      );
    };

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return hydrateFromCache();
    }

    try {
      let query = supabase
        .from(DB_TABLES.BANK.MASTERY)
        .select('*');

      if (filters.tier && filters.tier !== 'all') {
        if (filters.tier === 'all_mistakes') {
          query = query.in('mastery_tier', ['CRITICAL_ERROR', 'REPEATED_ERROR', 'FRESH_SLIP']);
        } else if (filters.tier === 'critical') {
          query = query.eq('mastery_tier', 'CRITICAL_ERROR');
        } else if (filters.tier === 'repeated') {
          query = query.eq('mastery_tier', 'REPEATED_ERROR');
        } else if (filters.tier === 'slips') {
          query = query.eq('mastery_tier', 'FRESH_SLIP');
        } else if (filters.tier === 'unverified') {
          query = query.eq('mastery_tier', 'UNVERIFIED_GUESS');
        } else if (filters.tier === 'familiar') {
          query = query.eq('mastery_tier', 'FAMILIAR');
        } else if (filters.tier === 'mastered') {
          query = query.eq('mastery_tier', 'MASTERED');
        }
      }

      if (filters.subject && filters.subject !== 'all') {
        query = query.eq('subject', filters.subject);
      }

      query = query
        .order('vulnerability_index', { ascending: false })
        .order('next_review_due_at', { ascending: true });
      const limit = Math.min(500, filters.limit || 50);
      const offset = filters.offset || 0;
      query = query.range(offset, offset + limit - 1);

      const { data, error } = await query;
      if (error) {
        console.error('[masteryService] Error querying user mastery:', error);
        return hydrateFromCache();
      }

      if (!data || data.length === 0) {
        return [];
      }

      const questionIds = data.map((d: any) => d.question_id);
      const [fullQuestions, localMap] = await Promise.all([
        fetchQuestionsByIds(questionIds).catch(() => [] as Question[]),
        this.getLocalQuestionIndex(),
      ]);
      const questionMap = new Map<string, Question>(localMap);
      for (const q of fullQuestions) {
        if (q?.id) questionMap.set(q.id, q);
      }

      const mergedRecords: UserQuestionMasteryRecord[] = data.map((row: any) => {
        const q = questionMap.get(row.question_id);
        const resolvedSubj =
          resolveCanonicalSubject(row.subject) ||
          resolveCanonicalSubject(q?.subject ?? q?.classification?.subject);
        return {
          ...row,
          subject: resolvedSubj || row.subject,
          topic: row.topic || q?.topic || q?.classification?.topic,
          question: q,
        };
      });

      const ranked = rankMasteryRecordsForDrill(mergedRecords);

      if (filters.searchQuery?.trim()) {
        const qLower = filters.searchQuery.toLowerCase();
        return ranked.filter((r) => {
          const matchQuestion = r.question?.question?.toLowerCase().includes(qLower) || false;
          const matchQuestionHi = r.question?.question_hi?.toLowerCase().includes(qLower) || false;
          const matchNote = r.user_note?.toLowerCase().includes(qLower) || false;
          const matchTopic = r.topic?.toLowerCase().includes(qLower) || false;
          return matchQuestion || matchQuestionHi || matchNote || matchTopic;
        });
      }

      return ranked;
    } catch (err) {
      console.error('[masteryService] Error in getMasteryQuestions:', err);
      return hydrateFromCache();
    }
  }

  /**
   * Save user's private concept notes on a mistake question
   */
  async updateUserNote(questionId: string, note: string): Promise<boolean> {
    const { data: { session } } = await supabase.auth.getSession();
    const userId = session?.user?.id;
    if (!userId) return false;

    const cleanNote = note.trim();
    try {
      const { error } = await supabase
        .from(DB_TABLES.BANK.MASTERY)
        .update({ user_note: cleanNote })
        .eq('question_id', questionId);

      if (error) {
        console.error('[masteryService] Error updating user note:', error);
        return false;
      }

      const cached = await this.readCachedMasteryRecords(userId);
      if (cached.length > 0) {
        await this.writeCachedMasteryRecords(
          userId,
          cached.map((r) => (r.question_id === questionId ? { ...r, user_note: cleanNote } : r))
        );
      }
      return true;
    } catch (err) {
      console.error('[masteryService] Error updating user note:', err);
      return false;
    }
  }

  /**
   * Mark a question as manually mastered (graduated)
   */
  async markAsMastered(questionId: string): Promise<boolean> {
    const { data: { session } } = await supabase.auth.getSession();
    const userId = session?.user?.id;
    if (!userId) return false;

    const masteredAt = new Date().toISOString();
    const nextDue = new Date(Date.now() + 30 * ONE_DAY_MS).toISOString();
    try {
      const { error } = await supabase
        .from(DB_TABLES.BANK.MASTERY)
        .update({
          mastery_tier: 'MASTERED',
          vulnerability_index: 0,
          consecutive_correct: 3,
          mastered_at: masteredAt,
          next_review_due_at: nextDue,
        })
        .eq('question_id', questionId);

      if (error) {
        console.error('[masteryService] Error marking question as mastered:', error);
        return false;
      }

      const cached = await this.readCachedMasteryRecords(userId);
      if (cached.length > 0) {
        await this.writeCachedMasteryRecords(
          userId,
          cached.map((r) =>
            r.question_id === questionId
              ? {
                  ...r,
                  mastery_tier: 'MASTERED',
                  vulnerability_index: 0,
                  consecutive_correct: 3,
                  mastered_at: masteredAt,
                  next_review_due_at: nextDue,
                }
              : r
          )
        );
        emitMasteryCacheUpdated(userId);
      }
      return true;
    } catch (err) {
      console.error('[masteryService] Error marking as mastered:', err);
      return false;
    }
  }

  /**
   * Builds an adaptive weak-topic drill pool for `/progress` (cached mistakes ranked
   * by FSRS retrievability/MVI first, topped up strictly with canonical-subject,
   * exam-scoped DB questions when online and below `count`).
   */
  async fetchAdaptiveDrillQuestions(params: {
    userId?: string | null;
    activeExamDbNames?: string[];
    subject: string;
    topic?: string;
    count: number;
    existingMistakeRecords?: UserQuestionMasteryRecord[];
  }): Promise<AdaptiveDrillFetchResult> {
    const canonicalSubject = isStrictCanonicalPracticeSubject(params.subject);
    if (!canonicalSubject) {
      return { questions: [], mistakeCount: 0, topUpCount: 0, isOfflineFallback: true };
    }

    const targetCount = Math.max(1, Math.min(25, Math.trunc(params.count || 15)));
    const topicFilter = params.topic?.trim() || '';
    const examNameSet = new Set(
      (params.activeExamDbNames || []).map((name) => name.trim().toUpperCase()).filter(Boolean)
    );

    const sourceMistakes =
      params.existingMistakeRecords ??
      (await this.getCachedMasteryWithLocalQuestions(params.userId, {
        tier: 'all_mistakes',
        subject: canonicalSubject,
        limit: 200,
      }));

    const topicLower = topicFilter.toLowerCase();
    const matchedMistakes = rankMasteryRecordsForDrill(
      sourceMistakes.filter((rec) => {
        const recSubj = isStrictCanonicalPracticeSubject(
          rec.subject || rec.question?.subject || rec.question?.classification?.subject
        );
        if (recSubj !== canonicalSubject) return false;
        if (topicLower) {
          const recTopic = (rec.topic || rec.question?.topic || rec.question?.classification?.topic || '')
            .trim()
            .toLowerCase();
          if (recTopic !== topicLower) return false;
        }
        return true;
      })
    );

    const seenIds = new Set<string>();
    const pool: Question[] = [];
    const examFirstMistakes =
      examNameSet.size > 0
        ? [
            ...matchedMistakes.filter((rec) => {
              const rawExam = String(
                rec.question?.examName || rec.question?.sourceInfo?.examName || ''
              )
                .trim()
                .toUpperCase();
              return Boolean(rawExam) && examNameSet.has(rawExam);
            }),
            ...matchedMistakes.filter((rec) => {
              const rawExam = String(
                rec.question?.examName || rec.question?.sourceInfo?.examName || ''
              )
                .trim()
                .toUpperCase();
              return !rawExam || !examNameSet.has(rawExam);
            }),
          ]
        : matchedMistakes;

    for (const rec of examFirstMistakes) {
      if (pool.length >= targetCount) break;
      const q = rec.question;
      if (!q?.id || !hasPlayableQuestionOptions(q) || seenIds.has(q.id)) continue;
      seenIds.add(q.id);
      pool.push(q);
    }

    const mistakeCount = pool.length;
    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    if (pool.length >= targetCount || !isOnline || typeof (supabase as { from?: unknown })?.from !== 'function') {
      return {
        questions: pool,
        mistakeCount,
        topUpCount: 0,
        isOfflineFallback: pool.length < targetCount && !isOnline,
      };
    }

    const selectCols =
      'id, v1_id, subject, topic, subTopic, examName, examYear, examDateShift, difficulty, questionType, question, question_hi, options, options_hi, correct, tags, explanation, question_image_url, explanation_image_url, schema_version, correct_ids, official_key_status, as_of, verified, render_meta, stem_blocks, options_why_wrong, explanation_v4, paper_part, paper_question_no, paper_label';

    const fetchTopUpBatch = async (withExam: boolean, withTopic: boolean) => {
      const needed = targetCount - pool.length;
      if (needed <= 0) return;
      try {
        let query = supabase
          .from(DB_TABLES.BANK.QUESTIONS)
          .select(selectCols)
          .is('deleted_at', null)
          .eq('subject', canonicalSubject);

        if (withExam && params.activeExamDbNames && params.activeExamDbNames.length > 0) {
          query = query.in('examName', params.activeExamDbNames);
        }
        if (withTopic && topicFilter) {
          query = query.eq('topic', topicFilter);
        }

        const { data, error } = await query.limit(Math.max(needed * 3, 30));
        if (error || !Array.isArray(data)) return;
        for (const row of data) {
          if (pool.length >= targetCount) break;
          if (!row?.id || seenIds.has(row.id)) continue;
          const mapped = mapDbRowToQuestion(row);
          if (!hasPlayableQuestionOptions(mapped)) continue;
          seenIds.add(mapped.id);
          pool.push(mapped);
        }
      } catch {
        // Non-fatal top-up drop: keep whatever pool we already built
      }
    };

    try {
      if (topicFilter && params.activeExamDbNames?.length) {
        await fetchTopUpBatch(true, true);
      }
      if (pool.length < targetCount && params.activeExamDbNames?.length) {
        await fetchTopUpBatch(true, false);
      }
      if (pool.length < targetCount && topicFilter) {
        await fetchTopUpBatch(false, true);
      }
      if (pool.length < targetCount) {
        await fetchTopUpBatch(false, false);
      }
    } catch {
      return {
        questions: pool,
        mistakeCount,
        topUpCount: pool.length - mistakeCount,
        isOfflineFallback: true,
      };
    }

    return {
      questions: pool,
      mistakeCount,
      topUpCount: pool.length - mistakeCount,
      isOfflineFallback: false,
    };
  }

  /**
   * Launch a targeted revision drill from mastery questions (supports Learning vs Mock Exam mode + custom timer).
   */
  async startMasteryRevisionDrill(
    questions: Question[],
    drillName?: string,
    options?: {
      mode?: 'learning' | 'mock';
      timerConfig?: CustomQuizTimerConfig;
      examNames?: string[];
      topics?: string[];
    }
  ): Promise<{ quizId: string; error?: string; mode: 'learning' | 'mock' }> {
    const mode: 'learning' | 'mock' = options?.mode === 'mock' ? 'mock' : 'learning';
    if (!questions || questions.length === 0) {
      return { quizId: '', error: 'No questions provided for revision drill.', mode };
    }

    let hydrated = questions;
    const missingIds = questions
      .filter((q) => !hasPlayableQuestionOptions(q))
      .map((q) => q.id)
      .filter(Boolean);

    if (missingIds.length > 0) {
      const localMap = await this.getLocalQuestionIndex();
      hydrated = questions.map((q) => {
        if (hasPlayableQuestionOptions(q)) return q;
        const localQ = localMap.get(q.id);
        return hasPlayableQuestionOptions(localQ) ? localQ! : q;
      });
    }

    const stillMissingIds = hydrated
      .filter((q) => !hasPlayableQuestionOptions(q))
      .map((q) => q.id)
      .filter(Boolean);

    if (stillMissingIds.length > 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      const fetched: Question[] = await fetchQuestionsByIds(stillMissingIds).catch(() => [] as Question[]);
      const fetchedMap = new Map<string, Question>(fetched.map((q) => [q.id, q] as const));
      hydrated = hydrated.map((q) => fetchedMap.get(q.id) ?? q);
    }

    const playable = hydrated.filter((q) => hasPlayableQuestionOptions(q));
    if (playable.length === 0) {
      return {
        quizId: '',
        error: 'Questions are not cached offline yet. Connect to the internet to launch this drill.',
        mode,
      };
    }

    const canonicalSubjects = Array.from(
      new Set(
        playable
          .map((q) => isStrictCanonicalPracticeSubject(q.subject ?? q.classification?.subject))
          .filter(Boolean)
      )
    );

    const filters: InitialFilters = {
      subject: canonicalSubjects,
      topic: options?.topics?.filter(Boolean) || [],
      subTopic: [],
      difficulty: [],
      questionType: [],
      examName: options?.examNames?.filter(Boolean) || [],
      examYear: [],
      examDateShift: [],
      tags: [],
    };

    const { quizCreationService } = await import('./quizCreationService');
    const result = await quizCreationService.createQuiz(
      playable,
      filters,
      mode,
      drillName || `Mistake Revision Drill (${playable.length} Qs)`,
      options?.timerConfig ? { timerConfig: options.timerConfig } : undefined
    );

    if (result.error) {
      return { quizId: '', error: result.error, mode };
    }

    return { quizId: result.quizId, mode };
  }

  private emptySummary(): MasterySummary {
    return {
      criticalCount: 0,
      repeatedCount: 0,
      slipsCount: 0,
      unverifiedCount: 0,
      familiarCount: 0,
      masteredCount: 0,
      totalTracked: 0,
      overallVulnerabilityScore: 0,
      subjectBreakdown: {}
    };
  }
}

export const masteryService = new MasteryService();
