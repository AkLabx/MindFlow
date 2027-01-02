import { queryClient } from './queryClient';
import { supabase } from "./supabase";
import { DB_TABLES, DB_RPCS } from "../config/dbTables";
import {
  db,
  SynonymInteraction,
  OWSInteraction,
  IdiomInteraction,
  AIChatConversation,
  AIChatMessage,
  getChatConversations,
  getChatMessages,
} from "./db";
import { fetchQuestionsByIds } from "../features/quiz/services/questionService";
import { Question, SavedQuiz, QuizHistoryRecord } from "../features/quiz/types";

/**
 * Service responsible for synchronizing local IndexedDB data with the Supabase backend.
 */
import { useSyncStore, type SyncEvent } from "@/features/quiz/stores/useSyncStore";
import { useBookmarkStore } from "@/features/quiz/stores/useBookmarkStore";
import { telemetry } from "./telemetry";
import {
  cachePreparedMockAttemptDetail,
  invalidatePreparedMockPostReplayCaches,
  isTestAttemptLocallyCompleted,
  reconcileCourseEntitlementsOnReconnect,
  sanitizeTimeSpentMap,
} from "@/features/mock-tests/api/mockTestsApi";

export function parseCreatedAtMs(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) {
      const asNum = Number(trimmed);
      if (Number.isFinite(asNum)) return asNum;
    }
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Date.now();
}


function chunkArray<T>(array: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
}

let isSyncing = false;
let lastSyncedUserIdForFullSync: string | null = null;
let inFlightEventQueueSync: Promise<void> | null = null;
let pendingFollowUpUserId: string | null = null;

function collapseCoalescableQueueEvents(
  queue: SyncEvent[]
): Array<{ event: SyncEvent; supersededIds: string[] }> {
  const latestIndexByKey = new Map<string, number>();

  const getCoalesceKey = (event: SyncEvent): string | null => {
    if (event.type === 'mock_test_attempt_submit' && event.payload?.id) {
      const attemptId = String(event.payload.id).trim();
      const attemptUserId = String(event.payload?.user_id ?? '').trim();
      if (attemptId) return `attempt:${attemptUserId}:${attemptId}`;
    }
    if (event.type === 'mock_test_attempt_progress' && event.payload?.id) {
      const attemptId = String(event.payload.id).trim();
      const attemptUserId = String(event.payload?.user_id ?? '').trim();
      if (attemptId) return `attempt_progress:${attemptUserId}:${attemptId}`;
    }
    if (event.type === 'quiz_progress_saved' && event.payload?.quizId) {
      const quizId = String(event.payload.quizId).trim();
      if (quizId) return `quiz_progress:${quizId}`;
    }
    if (event.type === 'bookmark_toggled' && event.payload?.questionId) {
      const qId = String(event.payload.questionId).trim();
      if (qId) return `bookmark:${qId}`;
    }
    return null;
  };

  queue.forEach((event, index) => {
    const key = getCoalesceKey(event);
    if (key) {
      latestIndexByKey.set(key, index);
    }
  });

  const supersededByKey = new Map<string, string[]>();
  const collapsed: Array<{ event: SyncEvent; supersededIds: string[] }> = [];

  queue.forEach((event, index) => {
    const key = getCoalesceKey(event);
    if (!key) {
      collapsed.push({ event, supersededIds: [] });
      return;
    }
    const latestIdx = latestIndexByKey.get(key);
    if (index !== latestIdx) {
      const prev = supersededByKey.get(key) ?? [];
      prev.push(event.id);
      supersededByKey.set(key, prev);
      return;
    }
    collapsed.push({
      event,
      supersededIds: supersededByKey.get(key) ?? [],
    });
  });

  return collapsed;
}

export const syncService = {
  /** Returns the current sync status */
  getIsSyncing: () => isSyncing,

  pushEntityChange: async (
    type: 'quiz' | 'history' | 'bookmark' | 'synonym_interaction' | 'ows_interaction' | 'idiom_interaction',
    data: any
  ): Promise<void> => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) return;
      if (type === 'quiz' && data?.id) {
        const name = String(data.name || '').trim();
        if (!name) return;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          useSyncStore.getState().addEvent({
            type: 'quiz_renamed',
            payload: { quizId: data.id, name },
          });
          return;
        }
        try {
          await syncService.renameSavedQuiz(session.user.id, data.id, name, true);
        } catch {
          useSyncStore.getState().addEvent({
            type: 'quiz_renamed',
            payload: { quizId: data.id, name },
          });
        }
      } else if (type === 'history') {
        await syncService.pushQuizHistory(session.user.id, data);
      } else if (type === 'bookmark') {
        await syncService.pushBookmark(session.user.id, data);
      } else if (type === 'synonym_interaction') {
        await syncService.pushSynonymInteraction(session.user.id, data);
      } else if (type === 'ows_interaction') {
        await syncService.pushOWSInteraction(session.user.id, data);
      } else if (type === 'idiom_interaction') {
        await syncService.pushIdiomInteraction(session.user.id, data);
      }
    } catch (e) {
      console.error('Background push error:', e);
    }
  },

  deleteSavedQuizWithOfflineFallback: async (id: string): Promise<void> => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) return;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        useSyncStore.getState().addEvent({
          type: 'quiz_deleted',
          payload: { quizId: id },
        });
        return;
      }

      try {
        await syncService.deleteSavedQuiz(session.user.id, id, true);
      } catch (remoteErr) {
        console.warn('[db.deleteQuiz] Remote delete failed, queueing offline sync event:', remoteErr);
        useSyncStore.getState().addEvent({
          type: 'quiz_deleted',
          payload: { quizId: id },
        });
      }
    } catch (e) {
      console.error('Background quiz delete error:', e);
    }
  },

  pushAIChatConversation: async (userId: string, conv: AIChatConversation) => {
    const { error } = await supabase.from("ai_chat_conversations").upsert(
      {
        id: conv.id,
        user_id: userId,
        title: conv.title,
        created_at: conv.created_at,
        updated_at: conv.updated_at,
      },
      { onConflict: "id" },
    );
    if (error) console.error("Error pushing chat conversation:", error);
  },

  pushAIChatMessage: async (msg: AIChatMessage) => {
    const { error } = await supabase.from("ai_chat_messages").upsert(
      {
        id: msg.id,
        conversation_id: msg.conversation_id,
        role: msg.role,
        content: msg.content,
        created_at: msg.created_at,
      },
      { onConflict: "id" },
    );
    if (error) console.error("Error pushing chat message:", error);
  },

  pushAIChatConversationsBatch: async (userId: string, convs: AIChatConversation[]) => {
    if (convs.length === 0) return;
    const payloads = convs.map(conv => ({
      id: conv.id,
      user_id: userId,
      title: conv.title,
      created_at: conv.created_at,
      updated_at: conv.updated_at
    }));

    const chunks = chunkArray(payloads, 500);
    for (const chunk of chunks) {
      const { error } = await supabase.from('ai_chat_conversations').upsert(chunk, { onConflict: 'id' });
      if (error) console.error('Error pushing chat conversations batch:', error);
    }
  },

  pushAIChatMessagesBatch: async (msgs: AIChatMessage[]) => {
    if (msgs.length === 0) return;
    const payloads = msgs.map(msg => ({
      id: msg.id,
      conversation_id: msg.conversation_id,
      role: msg.role,
      content: msg.content,
      created_at: msg.created_at
    }));

    const chunks = chunkArray(payloads, 500);
    for (const chunk of chunks) {
      const { error } = await supabase.from('ai_chat_messages').upsert(chunk, { onConflict: 'id' });
      if (error) console.error('Error pushing chat messages batch:', error);
    }
  },


    syncAIChats: async (userId: string) => {
    try {
      // 1. Fetch Local Data
      const localConvs = await getChatConversations();
      if (localConvs.length === 0) return;

      const allMsgs: AIChatMessage[] = [];
      for (const conv of localConvs) {
        const msgs = await getChatMessages(conv.id);
        allMsgs.push(...msgs);
      }

      // 2. Push to Supabase in Batches
      await syncService.pushAIChatConversationsBatch(userId, localConvs);
      await syncService.pushAIChatMessagesBatch(allMsgs);
    } catch (err) {
      console.error("Error syncing AI Chats:", err);
    }
  },

  /**
   * Pushes a single saved quiz to Supabase.
   */
  pushSavedQuiz: async (userId: string, quiz: SavedQuiz) => {
    // Strip questions from payload to save space
    const { activeQuestions, ...stateWithoutQuestions } = quiz.state;

    const { error } = await supabase.from(DB_TABLES.QUIZ.SESSIONS).upsert({
      id: quiz.id,
      user_id: userId,
      name: quiz.name,
      created_at: quiz.createdAt,
      filters: quiz.filters,
      mode: quiz.mode,
      state: stateWithoutQuestions,
    });

    if (error) {
      console.error("Error pushing saved quiz:", error);
      return false;
    }

    // Skip junction table writes for lightweight retakes (questions live on source_quiz_id)
    if (quiz.sourceQuizId) {
      return;
    }

    // Insert into junction table
    const bridgeRecords = quiz.questions.map((q, index) => ({
      quiz_id: quiz.id,
      question_id: q.id,
      user_id: userId,
      sort_order: index,
    }));

    if (bridgeRecords.length > 0) {
      const { error: bridgeError } = await supabase
        .from(DB_TABLES.QUIZ.SESSION_QUESTIONS)
        .upsert(bridgeRecords, { onConflict: "quiz_id, question_id" });
      if (bridgeError) {
        console.error("Error pushing bridge questions:", bridgeError);
      }
    }
  },

  /**
   * Pushes a single quiz history record to Supabase.
   */
  pushQuizHistory: async (userId: string, history: QuizHistoryRecord) => {
    const { error: historyError } = await supabase.from(DB_TABLES.QUIZ.SESSION_RESULTS).upsert({
      id: history.id,
      quiz_id: history.quiz_id,
      user_id: userId,
      date: history.date,
      total_questions: history.totalQuestions,
      total_correct: history.totalCorrect,
      total_incorrect: history.totalIncorrect,
      total_skipped: history.totalSkipped,
      total_time_spent: history.totalTimeSpent,
      overall_accuracy: history.overallAccuracy,
      difficulty: history.difficulty,
      subject_stats: history.subjectStats,
    });
    if (historyError) {
      console.error("Error pushing quiz history:", historyError);
      return;
    }
  },

  /**
   * Deletes all quiz history for a user from Supabase.
    // }

    const { error: historyError } = await supabase.from(DB_TABLES.QUIZ.SESSION_RESULTS).delete().eq('user_id', userId);
    if (historyError) {
      console.error('Error deleting quiz history:', historyError);
    }
  },

  /**
   * Pushes a single bookmark to Supabase.
   */
  pushBookmark: async (userId: string, question: Question, throwOnError = false) => {
    const { error } = await supabase.from("user_bookmarks").upsert(
      {
        user_id: userId,
        question_id: question.id,
      },
      { onConflict: "user_id, question_id" },
    );

    if (error) {
      console.error("Error pushing bookmark:", error);
      if (throwOnError) throw error;
    }
  },

  /**
   * Removes a bookmark from Supabase.
   */

  /**
   * Pushes a synonym interaction to Supabase.
   */

  pushSynonymInteraction: async (
    userId: string,
    interaction: SynonymInteraction,
    throwOnError = false,
  ) => {
    const { error } = await supabase.from("user_synonym_interactions").upsert(
      {
        user_id: userId,
        word_id: interaction.wordId,
        mastery_level: interaction.masteryLevel,
        daily_challenge_score: interaction.dailyChallengeScore,
        gamification_score: interaction.gamificationScore,
        viewed_explanation: interaction.viewedExplanation,
        viewed_word_family: interaction.viewedWordFamily,
        last_interacted_at: interaction.lastInteractedAt,
        status: (interaction as any).status || null,
        is_read: (interaction as any).is_read || false,
        next_review_at: (interaction as any).next_review_at || null,
        swipe_velocity: (interaction as any).swipe_velocity || null,
      },
      { onConflict: "user_id, word_id" },
    );

    if (error) {
      console.error("Error pushing synonym interaction:", error);
      if (throwOnError) throw error;
    }
  },

  /**
   * Pushes an OWS interaction to Supabase.
   */
  pushOWSInteraction: async (userId: string, interaction: OWSInteraction) => {
    const { error } = await supabase.from("user_ows_interactions").upsert(
      {
        user_id: userId,
        word_id: interaction.wordId,
        is_read: interaction.known_ows,
        updated_at: interaction.lastInteractedAt,
      },
      { onConflict: "user_id, word_id" },
    );

    if (error) console.error("Error pushing OWS interaction:", error);
  },

  /**
   * Pushes an Idiom interaction to Supabase.
   */
  pushIdiomInteraction: async (
    userId: string,
    interaction: IdiomInteraction,
  ) => {
    const { error } = await supabase.from("user_idiom_interactions").upsert(
      {
        user_id: userId,
        idiom_id: interaction.idiomId,
        is_read: interaction.known_ows,
        updated_at: interaction.lastInteractedAt,
      },
      { onConflict: "user_id, idiom_id" },
    );

    if (error) console.error("Error pushing Idiom interaction:", error);
  },

  removeBookmark: async (userId: string, questionId: string, v1Id?: string, throwOnError = false) => {
    let query = supabase.from("user_bookmarks").delete().eq("user_id", userId);
    if (v1Id && v1Id !== questionId) {
      query = query.in("question_id", [questionId, v1Id]);
    } else {
      query = query.eq("question_id", questionId);
    }
    const { error } = await query;

    if (error) {
      console.error("Error removing bookmark from Supabase:", error);
      if (throwOnError) throw error;
    }
  },

  /**
   * Deletes a saved quiz from Supabase (soft delete).
   */
  deleteSavedQuiz: async (userId: string, quizId: string, throwOnError = false) => {
    const { error } = await supabase
      .from(DB_TABLES.QUIZ.SESSIONS)
      .update({ deleted_at: new Date().toISOString() })
      .match({ id: quizId, user_id: userId });

    if (error) {
      console.error("Error soft-deleting saved quiz from Supabase:", error);
      if (throwOnError) throw error;
    }
  },

  /**
   * Renames a saved quiz in Supabase.
   */
  renameSavedQuiz: async (userId: string, quizId: string, name: string, throwOnError = false) => {
    const { error } = await supabase
      .from(DB_TABLES.QUIZ.SESSIONS)
      .update({ name })
      .match({ id: quizId, user_id: userId });

    if (error) {
      console.error("Error renaming saved quiz in Supabase:", error);
      if (throwOnError) throw error;
    }
  },

  /**
   * Flushes any queued offline events when connectivity and session are active.
   */
  flushOfflineQueue: async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    const { queue } = useSyncStore.getState();
    if (queue.length === 0) return;

    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.user) return;

    await syncService.processEventQueue(session.user.id);
  },

  /**
   * Runs an initial bidirectional sync after login.
   * Pulls remote data down and pushes any local-only data up.
   */

  /**
   * Flushes any queued offline events and reconciles stale entitlements/receipts on reconnect or foreground resume.
   */
  reconcileOnReconnectOrResume: async (options?: {
    reason?: 'online' | 'visibility' | 'manual';
    forceEntitlements?: boolean;
  }) => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    const { data: { session } } = await supabase.auth.getSession();
    const userId = session?.user?.id;
    if (!userId) return;

    const tasks: Promise<unknown>[] = [];
    if (useSyncStore.getState().queue.length > 0) {
      tasks.push(syncService.processEventQueue(userId));
    }
    if (typeof reconcileCourseEntitlementsOnReconnect === 'function') {
      tasks.push(
        reconcileCourseEntitlementsOnReconnect(userId, {
          reason: options?.reason ?? 'online',
          forceRefresh: options?.forceEntitlements,
        })
      );
    }
    if (tasks.length > 0) {
      const results = await Promise.allSettled(tasks);
      results.forEach((result) => {
        if (result.status === 'rejected') {
          console.warn('[SyncService] Reconnect reconciliation task failed:', result.reason);
        }
      });
    }
  },

  /**
   * Processes the offline event queue from Zustand and dispatches them to Supabase.
   */
  processEventQueue: async (userId: string, allowFollowUp: boolean = true) => {
    if (inFlightEventQueueSync) {
      pendingFollowUpUserId = userId;
      return inFlightEventQueueSync;
    }

    const initialQueue = useSyncStore.getState().queue;
    if (initialQueue.length === 0) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;

    let snapshotEventIds = new Set<string>();
    let trackedPromise!: Promise<void>;

    const runPromise = (async () => {
      let followUpUser: string | null = null;
      try {
        const { queue, removeEvents } = useSyncStore.getState();
        if (queue.length === 0) return;
        if (typeof navigator !== "undefined" && navigator.onLine === false) return;

        snapshotEventIds = new Set(queue.map((e) => e.id));
        const coalescedEntries = collapseCoalescableQueueEvents(queue);

        const startTime = performance.now();
        const processedIds: string[] = [];
        let hasQuizChanges = false;
        let hasBookmarkChanges = false;
        let hasMockAttemptChanges = false;
        let hasMasteryChanges = false;
        const BATCH_SIZE = 15; // Bounded concurrency to avoid rate limits

        // Dependency-ordered phases: create/retake sessions MUST commit before progress/submit/rename/delete
        const creationPhase = coalescedEntries.filter(
          (entry) =>
            entry.event.type === 'quiz_created' || entry.event.type === 'quiz_retake_created'
        );
        const mutationPhase = coalescedEntries.filter(
          (entry) =>
            entry.event.type !== 'quiz_created' && entry.event.type !== 'quiz_retake_created'
        );

        const processPhase = async (entries: typeof coalescedEntries) => {
        for (let i = 0; i < entries.length; i += BATCH_SIZE) {
          const batch = entries.slice(i, i + BATCH_SIZE);

          const promises = batch.map(async ({ event, supersededIds }): Promise<string[] | null> => {
            switch (event.type) {
              case "flashcard_reviewed":
                // The payload is assumed to be a SynonymInteraction or similar
                await syncService.pushSynonymInteraction(userId, event.payload, true);
                break;

              case 'bookmark_toggled':
                if (event.payload.isBookmarked) {
                  await syncService.pushBookmark(userId, event.payload.question, true);
                } else {
                  await syncService.removeBookmark(
                    userId,
                    event.payload.questionId,
                    event.payload.v1Id,
                    true
                  );
                }
                hasBookmarkChanges = true;
                break;

              case 'quiz_deleted':
                await syncService.deleteSavedQuiz(userId, event.payload.quizId, true);
                hasQuizChanges = true;
                break;

              case 'quiz_renamed':
                await syncService.renameSavedQuiz(userId, event.payload.quizId, event.payload.name, true);
                hasQuizChanges = true;
                break;

              case 'quiz_created': {
                const { error } = await supabase.rpc(DB_RPCS.CREATE_QUIZ_SESSION, event.payload);
                if (error) throw error;
                hasQuizChanges = true;
                break;
              }

              case 'quiz_retake_created': {
                const { error } = await supabase.rpc(DB_RPCS.RETAKE_QUIZ_SESSION, event.payload);
                if (error) throw error;
                hasQuizChanges = true;
                break;
              }

              case 'quiz_submitted': {
                const { error } = await supabase.rpc(DB_RPCS.SUBMIT_QUIZ_SESSION, event.payload);
                if (error) throw error;
                hasQuizChanges = true;
                break;
              }

              case 'quiz_progress_saved': {
                const quizId = String(event.payload?.quizId ?? '').trim();
                const statePayload = event.payload?.state;
                if (!quizId || !statePayload) break;
                const { error } = await supabase
                  .from(DB_TABLES.QUIZ.SESSIONS)
                  .update({ state: statePayload })
                  .eq('id', quizId)
                  .eq('user_id', userId)
                  .neq('status', 'result');
                if (error) throw error;
                hasQuizChanges = true;
                break;
              }

              case 'mock_test_attempt_progress': {
                if (event.payload?.user_id && event.payload.user_id !== userId) {
                  console.warn('[SyncService] Skipping mock_test_attempt_progress for mismatched user:', event.id);
                  return null;
                }
                const attemptId = String(event.payload?.id ?? '').trim();
                const testId = String(event.payload?.test_id ?? '').trim();
                if (!attemptId || !testId) break;
                // DEC-0023: never resurrect or overwrite a completed attempt
                if (isTestAttemptLocallyCompleted(testId, attemptId, userId)) {
                  break;
                }
                if (event.payload?.remotePersisted) {
                  const { error } = await supabase
                    .from(DB_TABLES.MOCK.ATTEMPTS)
                    .update({
                      time_taken_seconds: Number(event.payload?.time_taken_seconds ?? 0),
                      status: 'in_progress',
                      answers: event.payload?.answers ?? {},
                      ...(event.payload?.selected_language_track !== undefined
                        ? { selected_language_track: event.payload.selected_language_track }
                        : {}),
                    })
                    .eq('id', attemptId)
                    .eq('user_id', userId)
                    .eq('status', 'in_progress');
                  if (error) throw error;
                } else {
                  const { data: existingRow } = await supabase
                    .from(DB_TABLES.MOCK.ATTEMPTS)
                    .select('id, status')
                    .eq('id', attemptId)
                    .eq('user_id', userId)
                    .maybeSingle();
                  if (existingRow && existingRow.status !== 'in_progress') {
                    break;
                  }
                  const { error } = await supabase
                    .from(DB_TABLES.MOCK.ATTEMPTS)
                    .upsert(
                      {
                        id: attemptId,
                        user_id: userId,
                        test_id: testId,
                        start_time: event.payload?.start_time ?? new Date().toISOString(),
                        time_taken_seconds: Number(event.payload?.time_taken_seconds ?? 0),
                        score: 0,
                        accuracy: 0,
                        status: 'in_progress',
                        attempt_mode: event.payload?.attempt_mode === 'instant' ? 'instant' : 'mock',
                        selected_language_track: event.payload?.selected_language_track ?? null,
                        answers: event.payload?.answers ?? {},
                      },
                      { onConflict: 'id' }
                    );
                  if (error) throw error;
                }
                hasMockAttemptChanges = true;
                break;
              }

              case 'mock_test_attempt_submit': {
                if (event.payload?.user_id && event.payload.user_id !== userId) {
                  console.warn('[SyncService] Skipping mock_test_attempt_submit for mismatched user:', event.id);
                  return null;
                }
                const attemptId = String(event.payload?.id ?? '').trim();
                const testId = String(event.payload?.test_id ?? '').trim();
                const rawAnswers =
                  event.payload?.answers && typeof event.payload.answers === 'object'
                    ? event.payload.answers
                    : {};
                const cleanAnswers: Record<string, string> = {};
                for (const [qId, opt] of Object.entries(rawAnswers)) {
                  if (qId !== '__cbt_meta' && typeof opt === 'string' && opt.trim() !== '') {
                    cleanAnswers[qId] = opt;
                  }
                }
                const sanitizedQuestionTimes = sanitizeTimeSpentMap(event.payload?.question_times) ?? {};
                const rawTabSwitches = Number(event.payload?.tab_switch_count ?? 0);
                const safeTabSwitches =
                  Number.isFinite(rawTabSwitches) && rawTabSwitches >= 0
                    ? Math.min(10000, Math.trunc(rawTabSwitches))
                    : 0;

                if (typeof (supabase as { rpc?: unknown })?.rpc === 'function' && attemptId) {
                  const rpcRes = await supabase.rpc(DB_RPCS.SUBMIT_MOCK_TEST_ATTEMPT, {
                    p_attempt_id: attemptId,
                    p_answers: cleanAnswers,
                    p_question_times: sanitizedQuestionTimes,
                    p_test_id: testId || null,
                    p_attempt_mode: event.payload?.attempt_mode === 'instant' ? 'instant' : 'mock',
                    p_selected_language_track: event.payload?.selected_language_track ?? null,
                    p_client_elapsed_seconds: Math.max(
                      1,
                      Math.trunc(Number(event.payload?.time_taken_seconds ?? 1))
                    ),
                    p_started_at: event.payload?.start_time ?? null,
                    p_tab_switch_count: safeTabSwitches,
                  });

                  if (rpcRes && typeof rpcRes === 'object' && ('error' in rpcRes || 'data' in rpcRes)) {
                    if (rpcRes.error) throw rpcRes.error;
                    const serverRow = rpcRes.data && typeof rpcRes.data === 'object' ? (rpcRes.data as Record<string, any>) : null;
                    if (serverRow && typeof cachePreparedMockAttemptDetail === 'function') {
                      cachePreparedMockAttemptDetail({
                        id: String(serverRow.id ?? attemptId),
                        test_id: String(serverRow.test_id ?? testId),
                        user_id: userId,
                        start_time: serverRow.start_time ?? event.payload?.start_time ?? null,
                        end_time: serverRow.end_time ?? new Date().toISOString(),
                        time_taken_seconds: Number(
                          serverRow.time_taken_seconds ?? event.payload?.time_taken_seconds ?? 1
                        ),
                        score: Number(serverRow.score ?? 0),
                        accuracy: Number(serverRow.accuracy ?? 0),
                        status: 'completed',
                        attempt_mode: serverRow.attempt_mode === 'instant' ? 'instant' : 'mock',
                        is_qualified:
                          typeof serverRow.is_qualified === 'boolean' ? serverRow.is_qualified : true,
                        selected_language_track:
                          serverRow.selected_language_track ??
                          event.payload?.selected_language_track ??
                          null,
                        section_results: Array.isArray(serverRow.section_results)
                          ? serverRow.section_results
                          : null,
                        answers: cleanAnswers,
                        time_spent_by_question: sanitizedQuestionTimes,
                        pending_server_score: false,
                        integrity_flagged: Boolean(serverRow.integrity_flagged),
                        tab_switch_count: Number(serverRow.tab_switch_count ?? safeTabSwitches),
                        created_at: serverRow.start_time ?? event.payload?.start_time ?? null,
                      });
                    }
                    hasMockAttemptChanges = true;
                    break;
                  }
                }

                // Fallback for legacy unit-test stubs that mock only `.from().upsert()`
                const sanitizedPayload = {
                  ...event.payload,
                  answers: cleanAnswers,
                  question_times: sanitizedQuestionTimes,
                };
                const { error } = await supabase
                  .from(DB_TABLES.MOCK.ATTEMPTS)
                  .upsert(sanitizedPayload, { onConflict: 'id' });
                if (error) throw error;
                hasMockAttemptChanges = true;
                break;
              }

              case 'mastery_interactions_recorded': {
                if (event.payload?.userId && event.payload.userId !== userId) {
                  console.warn('[SyncService] Skipping mastery_interactions_recorded for mismatched user:', event.id);
                  return null;
                }
                const interactions = Array.isArray(event.payload?.interactions)
                  ? event.payload.interactions
                  : [];
                if (interactions.length === 0) break;
                const { error } = await supabase.rpc(DB_RPCS.RECORD_QUESTION_INTERACTIONS, {
                  p_interactions: interactions,
                });
                if (error) throw error;
                hasMasteryChanges = true;
                break;
              }
            }
            return [event.id, ...supersededIds];
          });

          const results = await Promise.allSettled(promises);

          // Collect successfully processed IDs
          results.forEach(result => {
            if (result.status === 'fulfilled') {
              if (Array.isArray(result.value) && result.value.length > 0) {
                processedIds.push(...result.value);
              }
            } else {
              console.error('Failed to sync event in batch:', result.reason);
            }
          });
        }
        };

        await processPhase(creationPhase);
        await processPhase(mutationPhase);

        if (processedIds.length > 0) {
          removeEvents(processedIds);
          telemetry.emit('offline_sync_completed', {
            recordsSynced: processedIds.length,
            durationMs: Math.round(performance.now() - startTime),
          });
          if (hasQuizChanges) {
            queryClient.invalidateQueries({ queryKey: ['saved-quizzes'] });
            queryClient.invalidateQueries({ queryKey: ['attempted-quizzes'] });
            queryClient.invalidateQueries({ queryKey: ['latest-paused-quiz'] });
          }
          if (hasBookmarkChanges) {
            queryClient.invalidateQueries({ queryKey: ['bookmarks'] });
            queryClient.invalidateQueries({ queryKey: ['dashboard-bookmark-count'] });
          }
          if (hasMockAttemptChanges) {
            invalidatePreparedMockPostReplayCaches(userId);
          }
          if (hasMasteryChanges) {
            queryClient.invalidateQueries({ queryKey: ['mastery'] });
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('mindflow:mastery-cache-updated', { detail: { userId } }));
            }
          }
        }
      } finally {
        followUpUser = pendingFollowUpUserId;
        pendingFollowUpUserId = null;
      }

      if (
        allowFollowUp &&
        (typeof navigator === 'undefined' || navigator.onLine !== false) &&
        useSyncStore.getState().queue.some((e) => !snapshotEventIds.has(e.id))
      ) {
        if (inFlightEventQueueSync === trackedPromise) {
          inFlightEventQueueSync = null;
        }
        await syncService.processEventQueue(followUpUser || userId, false);
      }
    })();

    trackedPromise = runPromise.finally(() => {
      if (inFlightEventQueueSync === trackedPromise) {
        inFlightEventQueueSync = null;
      }
    });

    inFlightEventQueueSync = trackedPromise;
    return trackedPromise;
  },

  syncOnLogin: async (userId: string, isSignup: boolean = false) => {
    // Check cross-tab sync cooldown (15 minutes) to prevent redundant network bursts on new tabs
    const SYNC_COOLDOWN_MS = 15 * 60 * 1000;
    const lastSyncKey = `mindflow_last_full_sync_${userId}`;
    let lastSyncTime = 0;
    try {
      lastSyncTime = Number(localStorage.getItem(lastSyncKey) || '0');
      // Protect against corrupted future timestamps
      if (lastSyncTime > Date.now()) {
        lastSyncTime = 0;
        localStorage.removeItem(lastSyncKey);
      }
    } catch {
      // storage unavailable
    }

    const isCooldownActive = Date.now() - lastSyncTime < SYNC_COOLDOWN_MS;

    // If already fully synced in this runtime or another tab within cooldown, only flush local offline queue
    if ((lastSyncedUserIdForFullSync === userId || isCooldownActive) && !isSignup) {
      await syncService.processEventQueue(userId);
      return;
    }

    if (isSyncing) return;
    isSyncing = true;
    window.dispatchEvent(new Event("mindflow-sync-start"));

    // Multi-tab sync coordination: ensure only one tab executes the cloud delta sync at once
    const executeSync = async () => {
      // Safety watchdog: guarantees isSyncing is never left permanently true under network freezes/failures
      const syncWatchdog = setTimeout(() => {
        if (isSyncing) {
          console.warn("[SyncService] Sync watchdog timeout (10s) triggered. Force-resetting isSyncing.");
          isSyncing = false;
          window.dispatchEvent(new Event("mindflow-sync-complete"));
        }
      }, 10000);

      try {
        await syncService.processEventQueue(userId);

        // Bypass remote pulls on new signup since there is no remote data
        if (isSignup) {
          lastSyncedUserIdForFullSync = userId;
          try { localStorage.setItem(lastSyncKey, Date.now().toString()); } catch {}
          queryClient.invalidateQueries({ queryKey: ['bookmarks'] });
          queryClient.invalidateQueries({ queryKey: ['dashboard-bookmark-count'] });
          return;
        }

        // 1. Pull remote metadata from Supabase
        const [
          { data: remoteHistory },
          { data: remoteBookmarks },
          { data: remoteSynonyms },
          { data: remoteOWS },
          { data: remoteIdioms },
          { data: remoteSavedQuizzes },
        ] = await Promise.all([
          supabase.from(DB_TABLES.QUIZ.SESSION_RESULTS).select("*").eq("user_id", userId),
          supabase.from("user_bookmarks").select("question_id").eq("user_id", userId),
          supabase.from("user_synonym_interactions").select("*").eq("user_id", userId),
          supabase.from("user_ows_interactions").select("*").eq("user_id", userId),
          supabase.from("user_idiom_interactions").select("*").eq("user_id", userId),
          supabase
            .from(DB_TABLES.QUIZ.SESSIONS)
            .select(`id, name, created_at, mode, filters, state, source_quiz_id, attempt_number, question_count, ${DB_TABLES.QUIZ.SESSION_QUESTIONS}(question_id, sort_order)`)
            .eq("user_id", userId)
            .neq("status", "result")
            .is("deleted_at", null)
            .order("created_at", { ascending: false })
            .limit(10),
        ]);

        // 2. Fetch local data
        const localBookmarks = await db.getAllBookmarks();

        // 3. Hydrate quiz history (using skipRemotePush: true to eliminate outbound echo loop)
        if (remoteHistory) {
          for (const remote of remoteHistory) {
            await db.saveQuizHistory({
              id: remote.id,
              quiz_id: (remote as any).quiz_id ?? undefined,
              date: remote.date,
              totalQuestions: remote.total_questions,
              totalCorrect: remote.total_correct,
              totalIncorrect: remote.total_incorrect,
              totalSkipped: remote.total_skipped,
              totalTimeSpent: remote.total_time_spent,
              overallAccuracy: remote.overall_accuracy,
              difficulty: remote.difficulty,
              subjectStats: remote.subject_stats,
            }, { skipRemotePush: true });
          }
        }

        // 4. Hydrate remote vocabulary interactions (skipRemotePush: true)
        if (remoteSynonyms) {
          for (const remote of remoteSynonyms) {
            await db.saveSynonymInteraction({
              wordId: (remote as any).word_id,
              wordString: "",
              masteryLevel: (remote as any).mastery_level,
              dailyChallengeScore: (remote as any).daily_challenge_score,
              gamificationScore: (remote as any).gamification_score,
              viewedExplanation: (remote as any).viewed_explanation,
              viewedWordFamily: (remote as any).viewed_word_family,
              lastInteractedAt: (remote as any).last_interacted_at,
            }, { skipRemotePush: true });
          }
        }

        if (remoteOWS && remoteOWS.length > 0) {
          for (const remote of remoteOWS) {
            await db.saveOWSInteraction({
              wordId: remote.word_id,
              known_ows: remote.is_read,
              lastInteractedAt: remote.updated_at,
            }, { skipRemotePush: true });
          }
        }

        if (remoteIdioms && remoteIdioms.length > 0) {
          for (const remote of remoteIdioms) {
            await db.saveIdiomInteraction({
              idiomId: remote.idiom_id,
              known_ows: remote.is_read,
              lastInteractedAt: remote.updated_at,
            }, { skipRemotePush: true });
          }
        }

        // 5. Hydrate remote saved quizzes (skipRemotePush: true)
        if (remoteSavedQuizzes && remoteSavedQuizzes.length > 0) {
          const pendingDeletes = new Set(
            useSyncStore.getState().queue
              .filter(e => e.type === "quiz_deleted")
              .map(e => e.payload?.quizId)
          );

          // Batch-fetch root bridge rows once for any lightweight retake sessions
          const missingSourceIds = Array.from(
            new Set(
              remoteSavedQuizzes
                .filter((rq: any) => {
                  const directBridge = rq.quiz_session_questions ?? rq.bridge_saved_quiz_questions ?? [];
                  return directBridge.length === 0 && Boolean(rq.source_quiz_id);
                })
                .map((rq: any) => String(rq.source_quiz_id))
            )
          );
          const sourceBridgeMap = new Map<string, Array<{ question_id: string; sort_order: number }>>();
          if (missingSourceIds.length > 0) {
            const { data: sourceBridgeRows } = await supabase
              .from(DB_TABLES.QUIZ.SESSION_QUESTIONS)
              .select('quiz_id, question_id, sort_order')
              .in('quiz_id', missingSourceIds)
              .order('sort_order', { ascending: true });
            if (Array.isArray(sourceBridgeRows)) {
              for (const row of sourceBridgeRows) {
                const key = String(row.quiz_id);
                const list = sourceBridgeMap.get(key) ?? [];
                list.push({ question_id: row.question_id, sort_order: row.sort_order });
                sourceBridgeMap.set(key, list);
              }
            }
          }

          for (const rq of remoteSavedQuizzes) {
            if (pendingDeletes.has(rq.id)) continue;
            const directBridge = (rq as any).quiz_session_questions ?? (rq as any).bridge_saved_quiz_questions ?? [];
            const bridgeData =
              directBridge.length > 0
                ? directBridge
                : (rq as any).source_quiz_id
                  ? sourceBridgeMap.get(String((rq as any).source_quiz_id)) ?? []
                  : [];
            const quizObj: SavedQuiz = {
              id: rq.id,
              sourceQuizId: (rq as any).source_quiz_id ?? null,
              attemptNumber: (rq as any).attempt_number ?? 1,
              questionCount: (rq as any).question_count ?? bridgeData.length,
              name: rq.name,
              createdAt: parseCreatedAtMs(rq.created_at),
              filters: rq.filters,
              mode: rq.mode as any,
              questions: ([...bridgeData]
                .sort((a: any, b: any) => a.sort_order - b.sort_order)
                .map((b: any) => ({ id: b.question_id }))) as Question[],
              state: rq.state
            };
            await db.saveQuiz(quizObj, { skipRemotePush: true });
          }
        }

        // 6. Hydrate missing remote bookmarks (skipRemotePush via batched IDB commit)
        if (remoteBookmarks && remoteBookmarks.length > 0) {
          const localBookmarkIds = new Set(
            localBookmarks.flatMap((b) => [b.id, b.v1_id].filter(Boolean) as string[])
          );
          const remoteBookmarkIds = remoteBookmarks
            .map((b) => String(b.question_id))
            .filter(Boolean);

          // Immediately expose remote bookmark IDs in memory so direct Result/Solution routes stay accurate
          useBookmarkStore
            .getState()
            .loadBookmarks(Array.from(new Set([...localBookmarkIds, ...remoteBookmarkIds])));

          const missingBookmarkIds = remoteBookmarkIds.filter((id) => !localBookmarkIds.has(id));
          // One-time refresh of pre-v4 locally cached bookmarks (v4 uploads kept updated_at unchanged).
          const V4_BOOKMARK_REFRESH_KEY = 'mf_v4_bookmark_refresh_v1';
          const needsV4Sweep = (() => {
            try {
              return typeof localStorage !== 'undefined' && localStorage.getItem(V4_BOOKMARK_REFRESH_KEY) !== '1';
            } catch {
              return false;
            }
          })();
          const remoteBookmarkIdSet = new Set(remoteBookmarkIds);
          const staleLocalBookmarkIds = needsV4Sweep
            ? localBookmarks
                .filter((b) => {
                  const matchesRemote =
                    remoteBookmarkIdSet.has(String(b.id)) ||
                    (Boolean(b.v1_id) && remoteBookmarkIdSet.has(String(b.v1_id)));
                  return matchesRemote && b.schema_version !== 4 && !b.explanation_v4;
                })
                .map((b) => String(b.id))
            : [];
          const idsToHydrate = Array.from(new Set([...missingBookmarkIds, ...staleLocalBookmarkIds]));

          if (idsToHydrate.length > 0) {
            const fullQuestions = await fetchQuestionsByIds(idsToHydrate);
            if (fullQuestions.length > 0) {
              await db.saveBookmarksBatch(fullQuestions);
              const hydratedIds = new Set([
                ...localBookmarkIds,
                ...remoteBookmarkIds,
                ...fullQuestions.flatMap((q) => [q.id, q.v1_id].filter(Boolean) as string[]),
              ]);
              useBookmarkStore.getState().loadBookmarks(Array.from(hydratedIds));
            }
          }
          if (needsV4Sweep) {
            try {
              localStorage.setItem(V4_BOOKMARK_REFRESH_KEY, '1');
            } catch {}
          }
        }

        // Refresh dependent React Query caches after cold/delta cloud sync completes
        queryClient.invalidateQueries({ queryKey: ['bookmarks'] });
        queryClient.invalidateQueries({ queryKey: ['dashboard-bookmark-count'] });
        queryClient.invalidateQueries({ queryKey: ['saved-quizzes'] });
        queryClient.invalidateQueries({ queryKey: ['attempted-quizzes'] });
        queryClient.invalidateQueries({ queryKey: ['latest-paused-quiz'] });
        queryClient.invalidateQueries({ queryKey: ['performance-analytics'] });

        // Mark sync completed timestamp in localStorage for cross-tab sharing
        try {
          localStorage.setItem(lastSyncKey, Date.now().toString());
        } catch {}

      } catch (error) {
        console.error("Error during initial sync:", error);
      } finally {
        clearTimeout(syncWatchdog);
        isSyncing = false;
        lastSyncedUserIdForFullSync = userId;
        window.dispatchEvent(new Event("mindflow-sync-complete"));
      }
    };

    if (typeof navigator !== 'undefined' && 'locks' in navigator) {
      await navigator.locks.request('mindflow_cloud_sync_lock', { ifAvailable: true }, async (lock) => {
        if (!lock) {
          console.log('[SyncService] Another tab is currently synchronizing. Yielding to active sync.');
          await syncService.processEventQueue(userId);
          isSyncing = false;
          return;
        }
        await executeSync();
      });
    } else {
      await executeSync();
    }
  },
};
