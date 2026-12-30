import { queryClient } from '../../../lib/queryClient';
import { db } from '../../../lib/db';
import { supabase } from '../../../lib/supabase';
import { DB_RPCS } from '../../../config/dbTables';
import { Question, InitialFilters, QuizMode, SavedQuiz } from '../types';
import { initialState, useQuizSessionStore } from '../stores/useQuizSessionStore';
import { useSyncStore } from '../stores/useSyncStore';
import { telemetry } from '../../../lib/telemetry';
import { performanceTracker, PERF_BUDGETS } from '../../../lib/performance';
import {
  areTimerConfigsEqual,
  buildInitialTimerRuntimeFields,
  formatRetakeAttemptName,
  validateCustomQuizTimerConfig,
  type CustomQuizTimerConfig,
} from '../utils/customQuizTimer';

import { normalizeText } from '../utils/questionNormalizer';

export const MAX_QUIZ_QUESTIONS = 300;
export const MAX_PREPARED_MOCK_QUESTIONS = 300;
export const DEFAULT_DRILL_QUESTION_COUNT = 25;

export interface QuizCreationResult {
  quizId: string;
  reused: boolean;
  clampedFrom?: number;
  error?: string;
}

export interface QuizRetakeResult {
  quizId: string;
  sourceQuizId: string;
  mode: QuizMode;
  name: string;
  attemptNumber: number;
  questionCount: number;
  offline?: boolean;
  error?: string;
}

const isRetriableNetworkFailure = (err: any): boolean => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = String(err?.message ?? err ?? '').toLowerCase();
  const code = String(err?.code ?? '').toLowerCase();
  if (code.startsWith('pgrst') || code === '42501' || code === '22p02' || code === '23503') {
    return false;
  }
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('load failed') ||
    msg.includes('offline')
  );
};

/**
 * Shared service for creating, retaking, and persisting Custom Quiz sessions.
 * This is the canonical source of truth for generating quiz state, validating
 * custom timers, preventing duplicate sessions, and executing zero-bridge-duplication
 * retakes across IndexedDB and Supabase.
 */
export const quizCreationService = {
  /**
   * Creates a new quiz or resumes an existing matching unfinished session.
   */
  createQuiz: async (
    questions: Question[],
    filters: InitialFilters,
    mode: QuizMode,
    quizName?: string,
    options?: { maxQuestions?: number; timerConfig?: CustomQuizTimerConfig }
  ): Promise<QuizCreationResult> => {
    performanceTracker.startMark('quiz_generation');

    try {
      // 0a. Validate custom timer config before touching auth/storage
      const timerValidation = validateCustomQuizTimerConfig(mode, options?.timerConfig);
      if (!timerValidation.valid) {
        performanceTracker.endMark('quiz_generation');
        const error = timerValidation.error || 'Invalid quiz timer configuration.';
        telemetry.emit('quiz_generation_failed', { reason: error, filterIntersection: filters });
        return { quizId: '', reused: false, error };
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user) {
        performanceTracker.endMark('quiz_generation');
        const error = 'You must be logged in to create a quiz.';
        telemetry.emit('quiz_generation_failed', { reason: error, filterIntersection: filters });
        return { quizId: '', reused: false, error };
      }
      const userId = session.user.id;

      // 0b. Hard System Ceiling Enforcement (up to 300 questions)
      const rawMax = options?.maxQuestions;
      const effectiveCeiling =
        typeof rawMax === 'number' && Number.isFinite(rawMax) && rawMax > 0
          ? Math.min(Math.trunc(rawMax), MAX_PREPARED_MOCK_QUESTIONS)
          : MAX_QUIZ_QUESTIONS;
      const clampedFrom = questions.length > effectiveCeiling ? questions.length : undefined;
      const sanitizedQuestions = clampedFrom ? questions.slice(0, effectiveCeiling) : questions;

      if (clampedFrom) {
        console.warn(
          `[quizCreationService] Clamped quiz questions from ${clampedFrom} to ceiling (${effectiveCeiling})`
        );
      }

      const { timerConfig, quizTimeRemaining, remainingTimes } = buildInitialTimerRuntimeFields(
        mode,
        sanitizedQuestions,
        options?.timerConfig
      );

      // 1. Duplicate Detection (Quiz Session Identity)
      // Logical identity: Same mode, same difficulty filter, same ordered question IDs, same timerConfig, and not completed.
      const savedQuizzes = await db.getAllSavedQuizzes();
      const unfinishedQuizzes = savedQuizzes.filter((q) => q.state && q.state.status !== 'result');
      const targetQuestionIds = sanitizedQuestions.map((q) => q.id).join(',');
      const targetDiffKey = (filters.difficulty ?? [])
        .map((d) => normalizeText(d).toLowerCase())
        .filter((d) => d && d !== 'all')
        .sort()
        .join(',');

      for (const existingQuiz of unfinishedQuizzes) {
        if (existingQuiz.mode !== mode) continue;

        const existingDiffKey = (existingQuiz.filters?.difficulty ?? [])
          .map((d) => normalizeText(d).toLowerCase())
          .filter((d) => d && d !== 'all')
          .sort()
          .join(',');
        if (existingDiffKey !== targetDiffKey) continue;

        const existingQuestionIds = (existingQuiz.questions || []).map((q) => q.id).join(',');
        if (existingQuestionIds !== targetQuestionIds) continue;

        if (
          !areTimerConfigsEqual(
            existingQuiz.state?.timerConfig,
            timerConfig,
            mode,
            sanitizedQuestions.length
          )
        ) {
          continue;
        }

        console.log(`[quizCreationService] Reusing existing quiz session: ${existingQuiz.id}`);
        const durationMs = Math.round(
          performanceTracker.endMark('quiz_generation', PERF_BUDGETS.QUIZ_GENERATION, {
            mode,
            count: sanitizedQuestions.length,
            reused: true,
          })
        );
        telemetry.emit('quiz_generated', {
          examId: filters.examName?.[0],
          mode,
          count: sanitizedQuestions.length,
          durationMs,
          reusedSession: true,
        });
        return { quizId: existingQuiz.id, reused: true, clampedFrom };
      }

      // 2. Build New Quiz State
      const quizId = crypto.randomUUID();
      const createdAt = Date.now();
      const finalName =
        quizName?.trim() ||
        `Quiz ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()}`;

      const newQuiz: SavedQuiz = {
        id: quizId,
        sourceQuizId: null,
        attemptNumber: 1,
        questionCount: sanitizedQuestions.length,
        name: finalName,
        createdAt,
        filters,
        mode,
        questions: sanitizedQuestions,
        state: {
          ...initialState,
          status: 'quiz',
          mode,
          activeQuestions: sanitizedQuestions,
          filters,
          quizId,
          quizName: finalName,
          sourceQuizId: null,
          attemptNumber: 1,
          questionCount: sanitizedQuestions.length,
          timerConfig,
          quizTimeRemaining,
          remainingTimes,
          last_updated: createdAt,
        },
      };

      // 3. Local Persistence (seeded immediately for offline-first resilience)
      await db.saveQuiz(newQuiz, { skipRemotePush: true }).catch((err) => {
        console.warn('Failed to cache quiz in local IndexedDB:', err);
      });

      // 4. Atomic Cloud Persistence via single-transaction RPC with offline queue fallback
      // Exclude heavy activeQuestions from remote state payload; questions are normalized in quiz_session_questions
      const { activeQuestions, ...stateWithoutQuestions } = (newQuiz.state as any) || {};
      const bridgeData = newQuiz.questions.map((q, index) => ({
        question_id: q.id,
        sort_order: index,
      }));

      const rpcPayload = {
        p_quiz_id: newQuiz.id,
        p_user_id: userId,
        p_name: newQuiz.name,
        p_created_at: newQuiz.createdAt,
        p_filters: newQuiz.filters,
        p_mode: newQuiz.mode,
        p_state: stateWithoutQuestions,
        p_questions: bridgeData,
      };

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        useSyncStore.getState().addEvent({
          type: 'quiz_created',
          payload: rpcPayload,
        });
      } else {
        try {
          const { error: rpcError } = await supabase.rpc(DB_RPCS.CREATE_QUIZ_SESSION, rpcPayload);
          if (rpcError) {
            console.warn(
              'Error creating atomic quiz session via RPC; queued for offline sync:',
              rpcError
            );
            useSyncStore.getState().addEvent({
              type: 'quiz_created',
              payload: rpcPayload,
            });
          }
        } catch (rpcErr) {
          console.warn(
            'Network error creating atomic quiz session via RPC; queued for offline sync:',
            rpcErr
          );
          useSyncStore.getState().addEvent({
            type: 'quiz_created',
            payload: rpcPayload,
          });
        }
      }

      queryClient.invalidateQueries({ queryKey: ['latest-paused-quiz'] });
      queryClient.invalidateQueries({ queryKey: ['saved-quizzes'] });

      const durationMs = Math.round(
        performanceTracker.endMark('quiz_generation', PERF_BUDGETS.QUIZ_GENERATION, {
          mode,
          count: sanitizedQuestions.length,
          reused: false,
        })
      );
      telemetry.emit('quiz_generated', {
        examId: filters.examName?.[0],
        mode,
        count: sanitizedQuestions.length,
        durationMs,
        reusedSession: false,
      });

      telemetry.emit('quiz_session_started', {
        examId: filters.examName?.[0],
        mode,
        count: sanitizedQuestions.length,
      });

      return { quizId: newQuiz.id, reused: false, clampedFrom };
    } catch (err: any) {
      console.error('Failed to create quiz in service:', err);
      performanceTracker.endMark('quiz_generation');
      const errorMsg = err.message || 'An unexpected error occurred.';
      telemetry.emit('quiz_generation_failed', { reason: errorMsg, filterIntersection: filters });
      return { quizId: '', reused: false, error: errorMsg };
    }
  },

  /**
   * Storage-efficient Retake flow:
   * Calls `public.retake_quiz_session` which inserts 1 lightweight `quiz_sessions` row
   * referencing `source_quiz_id` (root) and ZERO rows into `quiz_session_questions`,
   * preserving all prior attempt results and answers intact.
   * Supports offline fallback via IndexedDB + `quiz_retake_created` sync queue replay.
   */
  retakeQuiz: async (params: {
    originalQuizId: string;
    fallbackQuiz?: Partial<SavedQuiz> | null;
  }): Promise<QuizRetakeResult> => {
    const { originalQuizId, fallbackQuiz } = params;
    if (!originalQuizId || !originalQuizId.trim()) {
      return {
        quizId: '',
        sourceQuizId: '',
        mode: 'learning',
        name: '',
        attemptNumber: 1,
        questionCount: 0,
        error: 'Quiz ID is required to retake a quiz.',
      };
    }

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user) {
        return {
          quizId: '',
          sourceQuizId: '',
          mode: 'learning',
          name: '',
          attemptNumber: 1,
          questionCount: 0,
          error: 'You must be logged in to retake a quiz.',
        };
      }

      // Gather any already-hydrated local context (Zustand store / IndexedDB / caller) for 0ms startup & offline resilience
      const storeState = useQuizSessionStore.getState();
      const storeMatches =
        storeState.quizId === originalQuizId &&
        Array.isArray(storeState.activeQuestions) &&
        storeState.activeQuestions.length > 0;
      const localStored = await db.getQuiz(originalQuizId).catch(() => undefined);

      const hydratedQuestions: Question[] = storeMatches
        ? storeState.activeQuestions
        : Array.isArray(fallbackQuiz?.questions) &&
            fallbackQuiz.questions.some((q) => Boolean(q?.id))
          ? fallbackQuiz.questions
          : Array.isArray(localStored?.questions) && localStored.questions.some((q) => Boolean(q?.id))
            ? localStored.questions
            : [];

      const retakeQuizId = crypto.randomUUID();
      const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;

      const buildOfflineFallbackRetake = async (): Promise<QuizRetakeResult> => {
        const sourceFilters =
          (fallbackQuiz?.filters ??
            (storeMatches ? storeState.filters : undefined) ??
            localStored?.filters ??
            {}) as InitialFilters;
        const sourceMode: QuizMode =
          (fallbackQuiz?.mode ??
            (storeMatches ? storeState.mode : undefined) ??
            localStored?.mode ??
            'learning') === 'mock'
            ? 'mock'
            : 'learning';
        const sourceName =
          fallbackQuiz?.name ??
          (storeMatches ? storeState.quizName : undefined) ??
          localStored?.name ??
          'Custom Quiz';
        const rootId =
          fallbackQuiz?.sourceQuizId ??
          (storeMatches ? storeState.sourceQuizId : undefined) ??
          localStored?.sourceQuizId ??
          originalQuizId;
        const sourceTimerConfig =
          fallbackQuiz?.state?.timerConfig ??
          (storeMatches ? storeState.timerConfig : undefined) ??
          localStored?.state?.timerConfig ??
          null;

        if (hydratedQuestions.length === 0) {
          return {
            quizId: '',
            sourceQuizId: rootId,
            mode: sourceMode,
            name: sourceName,
            attemptNumber: 1,
            questionCount: 0,
            error: 'Cannot retake this quiz offline because its questions are not cached locally.',
          };
        }

        const allLocal = await db.getAllSavedQuizzes().catch(() => []);
        const maxLocalAttempt = allLocal
          .filter((q) => q.id === rootId || q.sourceQuizId === rootId)
          .reduce((max, q) => Math.max(max, Number(q.attemptNumber ?? q.state?.attemptNumber ?? 1)), 1);
        const nextAttempt = maxLocalAttempt + 1;
        const newName = formatRetakeAttemptName(sourceName, nextAttempt);
        const createdAt = Date.now();
        const { timerConfig, quizTimeRemaining, remainingTimes } = buildInitialTimerRuntimeFields(
          sourceMode,
          hydratedQuestions,
          sourceTimerConfig
        );

        const freshState = {
          ...initialState,
          status: 'quiz' as const,
          mode: sourceMode,
          activeQuestions: hydratedQuestions,
          filters: sourceFilters,
          quizId: retakeQuizId,
          quizName: newName,
          sourceQuizId: rootId,
          attemptNumber: nextAttempt,
          questionCount: hydratedQuestions.length,
          timerConfig,
          quizTimeRemaining,
          remainingTimes,
          isPaused: false,
          last_updated: createdAt,
        };

        const localRetakeQuiz: SavedQuiz = {
          id: retakeQuizId,
          sourceQuizId: rootId,
          attemptNumber: nextAttempt,
          questionCount: hydratedQuestions.length,
          name: newName,
          createdAt,
          filters: sourceFilters,
          mode: sourceMode,
          questions: hydratedQuestions,
          state: freshState,
        };

        await db.saveQuiz(localRetakeQuiz, { skipRemotePush: true }).catch((err) => {
          console.warn('[quizCreationService] Failed to cache offline retake in IndexedDB:', err);
        });

        useSyncStore.getState().addEvent({
          type: 'quiz_retake_created',
          payload: {
            p_original_quiz_id: originalQuizId,
            p_retake_quiz_id: retakeQuizId,
          },
        });

        queryClient.invalidateQueries({ queryKey: ['latest-paused-quiz'] });
        queryClient.invalidateQueries({ queryKey: ['saved-quizzes'] });
        queryClient.invalidateQueries({ queryKey: ['attempted-quizzes'] });

        telemetry.emit('quiz_session_started', {
          examId: sourceFilters.examName?.[0],
          mode: sourceMode,
          count: hydratedQuestions.length,
        });

        return {
          quizId: retakeQuizId,
          sourceQuizId: rootId,
          mode: sourceMode,
          name: newName,
          attemptNumber: nextAttempt,
          questionCount: hydratedQuestions.length,
          offline: true,
        };
      };

      if (!isOnline) {
        return buildOfflineFallbackRetake();
      }

      try {
        const { data, error: rpcError } = await supabase.rpc(DB_RPCS.RETAKE_QUIZ_SESSION, {
          p_original_quiz_id: originalQuizId,
          p_retake_quiz_id: retakeQuizId,
        });

        if (rpcError) {
          if (isRetriableNetworkFailure(rpcError)) {
            return buildOfflineFallbackRetake();
          }
          throw rpcError;
        }

        const payload = (data && typeof data === 'object' ? data : null) as any;
        if (!payload?.new_quiz_id) {
          throw new Error('Retake service returned an invalid response.');
        }

        const resolvedQuizId = String(payload.new_quiz_id);
        const resolvedSourceId = String(payload.source_quiz_id || originalQuizId);
        const resolvedMode = (payload.mode || 'learning') as QuizMode;
        const resolvedName = String(payload.name || 'Custom Quiz (Attempt #2)');
        const resolvedAttemptNumber = Number(payload.attempt_number || 2);
        const resolvedQuestionCount = Number(
          payload.question_count ?? hydratedQuestions.length ?? 0
        );
        const resolvedCreatedAt = Number(payload.created_at || Date.now());
        const rpcState =
          payload.state && typeof payload.state === 'object' ? payload.state : {};

        const mergedState = {
          ...initialState,
          ...rpcState,
          status: 'quiz' as const,
          mode: resolvedMode,
          quizId: resolvedQuizId,
          quizName: resolvedName,
          sourceQuizId: resolvedSourceId,
          attemptNumber: resolvedAttemptNumber,
          questionCount: resolvedQuestionCount,
          timerConfig: payload.timer_config ?? rpcState.timerConfig,
          activeQuestions: hydratedQuestions,
          isPaused: false,
          last_updated: resolvedCreatedAt,
        };

        const localRetakeRecord: SavedQuiz = {
          id: resolvedQuizId,
          sourceQuizId: resolvedSourceId,
          attemptNumber: resolvedAttemptNumber,
          questionCount: resolvedQuestionCount,
          name: resolvedName,
          createdAt: resolvedCreatedAt,
          filters: (rpcState.filters ?? fallbackQuiz?.filters ?? {}) as InitialFilters,
          mode: resolvedMode,
          questions: hydratedQuestions,
          state: mergedState,
        };

        await db.saveQuiz(localRetakeRecord, { skipRemotePush: true }).catch((err) => {
          console.warn('[quizCreationService] Failed to seed retake quiz into IndexedDB:', err);
        });

        // Do NOT mutate useQuizSessionStore while ResultGuard may still be mounted on `/result/:oldQuizId`.
        // QuizSessionGuard hydrates immediately from the freshly seeded IndexedDB record (or source_quiz_id) on mount.

        queryClient.invalidateQueries({ queryKey: ['latest-paused-quiz'] });
        queryClient.invalidateQueries({ queryKey: ['saved-quizzes'] });
        queryClient.invalidateQueries({ queryKey: ['attempted-quizzes'] });

        telemetry.emit('quiz_session_started', {
          examId: (rpcState.filters ?? fallbackQuiz?.filters)?.examName?.[0],
          mode: resolvedMode,
          count: resolvedQuestionCount,
        });

        return {
          quizId: resolvedQuizId,
          sourceQuizId: resolvedSourceId,
          mode: resolvedMode,
          name: resolvedName,
          attemptNumber: resolvedAttemptNumber,
          questionCount: resolvedQuestionCount,
        };
      } catch (err: any) {
        if (isRetriableNetworkFailure(err)) {
          return buildOfflineFallbackRetake();
        }
        throw err;
      }
    } catch (err: any) {
      console.error('[quizCreationService] Failed to retake quiz:', err);
      return {
        quizId: '',
        sourceQuizId: '',
        mode: 'learning',
        name: '',
        attemptNumber: 1,
        questionCount: 0,
        error: err?.message || 'Could not create a retake session. Please try again.',
      };
    }
  },
};
