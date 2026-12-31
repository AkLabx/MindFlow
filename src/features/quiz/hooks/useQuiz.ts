import { useCallback, useEffect, useState, useRef } from 'react';
import { useSyncStore } from '../stores/useSyncStore';
import { useAnalyticsStore } from '../stores/useAnalyticsStore';
import { logEvent } from '../services/analyticsService';
import { APP_CONFIG } from '../../../constants/config';
import { useQuizSessionStore, triggerCloudReconciliation } from '../stores/useQuizSessionStore';
import { Question, InitialFilters, QuizMode, Idiom, OneWord, SynonymWord, QuizRuntimeState, QuizHistoryRecord, SubjectStats } from '../types';
import { db } from '../../../lib/db';
import { v4 as uuidv4 } from 'uuid';
import { supabase } from '../../../lib/supabase';
import { masteryService } from '../services/masteryService';
import { resolveQuestionOptionKeyV4 } from '../utils/quizV4Adapter';

/**
 * Custom hook to manage the global quiz application state.
 *
 * This hook acts as the central controller for the application logic. It proxies to `useQuizSessionStore`
 * to maintain 100% backward compatibility for all consuming components, while migrating the internal state
 * from `useReducer` to `Zustand`.
 *
 * @returns {object} An object containing the current `state`, derived properties (like `currentQuestion`), and action methods.
 */
export const useQuiz = () => {
  const [isReviewMode, setIsReviewMode] = useState(false);

  // Directly bind state and actions from the Zustand store
  const state = useQuizSessionStore();

  const flushSync = useCallback(() => {
    // flushSync is now fully replaced by the single-writer architecture in useQuizSessionStore.
    // It's kept here as a no-op to prevent breaking existing components that call it,
    // though the store's persistentSet now handles immediate DB + queued Cloud pushes for every mutation.
  }, []);


  // Persistence Effect: Stable Ref-Driven Sync Loop (Layer 3)
  const latestStateRef = useRef(state);

  // Update refs on every render (no effect dependencies needed for this)
  useEffect(() => {
      latestStateRef.current = state;
  });

  useEffect(() => {
      let intervalId: NodeJS.Timeout;

      const reconcileWithCloud = (source: string, isKeepAlive = false) => {
          const currentState = latestStateRef.current;
          // Hook into the single writer queue directly
          triggerCloudReconciliation(currentState, useQuizSessionStore.setState, source, isKeepAlive);
      };

      // 1. Stable Heartbeat (Layer 3 Periodic Sweep)
      // Checks for desyncs every 15 seconds (ONLY when actively taking an unpaused quiz inside a session route)
      intervalId = setInterval(() => {
          const currentState = latestStateRef.current;
          const isInsideQuizSession = typeof window !== 'undefined' && window.location.hash.includes('/quiz/session/');
          if (isInsideQuizSession && currentState.status === 'quiz' && !currentState.isPaused && currentState.quizId) {
              reconcileWithCloud('periodic_reconciliation', false);
          }
      }, 15000);

      // 2. Ironclad Safety Nets using refs (immune to stale closures)
      const handleBeforeUnload = (e: BeforeUnloadEvent) => {
          const currentState = latestStateRef.current;
          const isInsideQuizSession = typeof window !== 'undefined' && window.location.hash.includes('/quiz/session/');
          if (isInsideQuizSession && currentState.status === 'quiz' && !currentState.isPaused && currentState.quizId) {
              reconcileWithCloud(e ? e.type : 'visibilitychange', true);
          }
      };

      const handleVisibilityChange = () => {
          if (document.visibilityState === 'hidden') {
              const currentState = latestStateRef.current;
              const isInsideQuizSession = typeof window !== 'undefined' && window.location.hash.includes('/quiz/session/');
              if (isInsideQuizSession && currentState.status === 'quiz' && !currentState.isPaused && currentState.quizId) {
                  reconcileWithCloud('visibilitychange', true);
              }
          }
      };

      window.addEventListener('beforeunload', handleBeforeUnload);
      document.addEventListener('visibilitychange', handleVisibilityChange);

      return () => {
          clearInterval(intervalId);
          window.removeEventListener('beforeunload', handleBeforeUnload);
          document.removeEventListener('visibilitychange', handleVisibilityChange);
      };
  }, []); // Empty dependency array: Mounts EXACTLY ONCE.


  // Wrap startQuiz to include analytics
  const startQuiz = useCallback((filteredQuestions: Question[], filters: InitialFilters, mode: QuizMode = 'learning', quizId?: string, quizName?: string) => {
    logEvent('quiz_started', {
      subject: filters.subject,
      difficulty: filters.difficulty,
      question_count: filteredQuestions.length,
      mode: mode
    });
    state.startQuiz(filteredQuestions, filters, mode, quizId, quizName);
  }, [state.startQuiz]);

  // Wrap submitSessionResults to include complex logic previously in useQuiz
  const submitSessionResults = useCallback(async (results: { answers: Record<string, string>, timeTaken: Record<string, number>, score: number, bookmarks: string[] }) => {
    state.setFinalizing();
    // We do not abort ongoing fetches explicitly here because fetch logic is decoupled, but the store status update will stop further autosaves.
    logEvent('quiz_completed', {
      score: results.score,
      total_questions: state.activeQuestions.length,
      mode: state.mode
    });

    const subjectStats: Record<string, SubjectStats> = {};
    let totalCorrect = 0;
    let totalIncorrect = 0;
    let totalSkipped = 0;
    let totalEvaluable = 0;
    let totalTimeSpent = 0;

    state.activeQuestions.forEach(q => {
      const subject = q?.subject || q?.classification?.subject || 'Unknown';
      if (!subjectStats[subject]) {
        subjectStats[subject] = { attempted: 0, correct: 0, incorrect: 0, skipped: 0, accuracy: 0 };
      }

      const answer = results.answers[q.id];
      const timeMs = results.timeTaken[q.id] || useAnalyticsStore.getState().timeTaken[q.id] || 0;
      totalTimeSpent += timeMs;

      const key = resolveQuestionOptionKeyV4(q);
      // Exclude DELETED_BY_BOARD questions from Practice accuracy denominator & counts.
      if (key.isDeleted) {
        return;
      }
      totalEvaluable++;

      if (!answer) {
        totalSkipped++;
        subjectStats[subject].skipped++;
      } else {
        subjectStats[subject].attempted++;
        const isCorrect = key.isAnswerCorrect(answer);
        if (isCorrect) {
          totalCorrect++;
          subjectStats[subject].correct++;
        } else {
          totalIncorrect++;
          subjectStats[subject].incorrect++;
        }
      }
    });

    Object.keys(subjectStats).forEach(subj => {
      const stats = subjectStats[subj];
      stats.accuracy = stats.attempted > 0 ? Math.round((stats.correct / stats.attempted) * 100) : 0;
    });

    const overallAccuracy = totalEvaluable > 0 ? Math.round((totalCorrect / totalEvaluable) * 100) : 0;

    const difficultyStr = Array.isArray(state.filters?.difficulty)
        ? state.filters.difficulty.join(', ')
        : (state.filters?.difficulty || 'Mixed');

    // Convert total ms to decimal seconds for history storage
    const totalTimeSpentSeconds = totalTimeSpent / 1000;

    const historyRecord: QuizHistoryRecord = {
      id: uuidv4(),
      quiz_id: state.quizId,
      date: Date.now(),
      totalQuestions: state.activeQuestions.length,
      totalCorrect,
      totalIncorrect,
      totalSkipped,
      totalTimeSpent: totalTimeSpentSeconds,
      overallAccuracy,
      difficulty: difficultyStr,
      subjectStats
    };

    // Explicit serializable state snapshot (excludes functions and heavy activeQuestions to prevent DataCloneError)
    const stateWithoutQuestions = {
      status: 'result' as const,
      mode: state.mode,
      score: results.score,
      answers: results.answers,
      timeTaken: results.timeTaken,
      remainingTimes: state.remainingTimes,
      quizTimeRemaining: state.quizTimeRemaining,
      bookmarks: results.bookmarks,
      markedForReview: state.markedForReview,
      hiddenOptions: state.hiddenOptions,
      filters: state.filters,
      isPaused: state.isPaused,
      quizId: state.quizId,
      quizName: state.quizName,
      sourceQuizId: state.sourceQuizId ?? null,
      attemptNumber: state.attemptNumber,
      questionCount: state.activeQuestions.length,
      timerConfig: state.timerConfig,
      currentQuestionIndex: state.currentQuestionIndex
    };

    // --- STEP A: OFFLINE-FIRST LOCAL PERSISTENCE (IndexedDB + Mastery) ---
    await db.saveQuizHistory(historyRecord, { skipRemotePush: true }).catch((err) => {
      console.warn("[useQuiz] Failed to save quiz history locally:", err);
    });

    if (state.quizId) {
      await db.updateQuizProgress(state.quizId, stateWithoutQuestions as any).catch((err) => {
        console.warn("[useQuiz] Failed to update local quiz progress:", err);
      });
    }

    try {
      const interactions = state.activeQuestions
        .map((q) => ({ q, key: resolveQuestionOptionKeyV4(q) }))
        // Never pollute local MindFlowDB mastery cache or server RPC with DELETED_BY_BOARD rows.
        .filter(({ key }) => !key.isDeleted)
        .map(({ q, key }) => {
          const selected = results.answers[q.id];
          const isCorrect = key.isAnswerCorrect(selected);
          return {
            question_id: q.id,
            subject: q.subject || q.classification?.subject || 'General',
            topic: q.topic || q.classification?.topic,
            difficulty: q.properties?.difficulty || 'Medium',
            is_correct: isCorrect,
            selected_option: selected || null,
            correct_option: q.correct,
            quiz_id: state.quizId
          };
        });
      if (interactions.length > 0) {
        masteryService.recordInteractions(interactions).catch((err) => {
          console.warn("[CMME] Background mastery record warning:", err);
        });
      }
    } catch (mErr) {
      console.warn("[CMME] Failed to map interactions:", mErr);
    }

    // --- STEP B: ATOMIC CLOUD PUSH WITH OFFLINE QUEUE FALLBACK ---
    if (state.quizId) {
      const rpcPayload = {
        p_quiz_id: state.quizId,
        p_final_state: stateWithoutQuestions,
        p_total_questions: historyRecord.totalQuestions,
        p_total_correct: historyRecord.totalCorrect,
        p_total_incorrect: historyRecord.totalIncorrect,
        p_total_skipped: historyRecord.totalSkipped,
        p_time_taken: historyRecord.totalTimeSpent,
        p_overall_accuracy: historyRecord.overallAccuracy,
        p_difficulty: historyRecord.difficulty,
        p_subject_stats: historyRecord.subjectStats
      };

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        useSyncStore.getState().addEvent({
          type: 'quiz_submitted',
          payload: rpcPayload,
        });
      } else {
        try {
          const { data: { session } } = await supabase.auth.getSession();
          if (session?.user) {
            const { data: newHistoryId, error: rpcError } = await supabase.rpc('submit_quiz_session', rpcPayload);
            if (rpcError) {
              console.warn("Failed atomic quiz submission RPC; queued for offline sync:", rpcError);
              useSyncStore.getState().addEvent({
                type: 'quiz_submitted',
                payload: rpcPayload,
              });
            } else {
              console.log("Atomic submission successful. New history ID:", newHistoryId);
            }
          }
        } catch (err) {
          console.warn("Network exception submitting quiz session; queued for offline sync:", err);
          useSyncStore.getState().addEvent({
            type: 'quiz_submitted',
            payload: rpcPayload,
          });
        }
      }
    }

    state.submitSessionResults(results);
  }, [state.activeQuestions, state.mode, state.filters?.difficulty, state.submitSessionResults, state.quizId, state]);

  const currentQuestion = state.activeQuestions[state.currentQuestionIndex];
  const totalQuestions = state.activeQuestions.length;
  const progress = totalQuestions > 0
    ? ((state.currentQuestionIndex + 1) / totalQuestions) * 100
    : 0;

  return {
    isReviewMode,
    setIsReviewMode,
    state,
    currentQuestion,
    totalQuestions,
    progress,
    enterHome: state.enterHome,
    enterConfig: state.enterConfig,
    enterEnglishHome: state.enterEnglishHome,
    enterIdiomsConfig: state.enterIdiomsConfig,
    enterOWSConfig: state.enterOWSConfig,
    enterSynonymsConfig: state.enterSynonymsConfig,
    enterProfile: state.enterProfile,
    enterLogin: state.enterLogin,
    goToIntro: state.goToIntro,
    startQuiz,
    submitSessionResults,
    answerQuestion: state.answerQuestion,
    logTimeSpent: state.logTimeSpent,
    saveTimer: state.saveTimer,
    syncGlobalTimer: state.syncGlobalTimer,
    nextQuestion: state.nextQuestion,
    prevQuestion: state.prevQuestion,
    jumpToQuestion: state.jumpToQuestion,
    toggleBookmark: state.toggleBookmark,
    toggleReview: state.toggleReview,
    useFiftyFifty: state.useFiftyFifty,
    pauseQuiz: state.pauseQuiz,
    pauseQuizLocalDurable: state.pauseQuizLocalDurable,
    resumeQuiz: state.resumeQuiz,
    finishQuiz: state.finishQuiz,
    restartQuiz: state.restartQuiz,
    goHome: state.goHome,
    loadSavedQuiz: state.loadSavedQuiz,
    reorderActiveQuestions: state.reorderActiveQuestions
  };
};
