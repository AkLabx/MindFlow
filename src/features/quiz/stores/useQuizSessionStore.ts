import { queryClient } from '../../../lib/queryClient';
import { useNotificationStore } from '../../../stores/useNotificationStore';
import { useSyncStore } from './useSyncStore';
import { db } from '../../../lib/db';
import { syncService } from '../../../lib/syncService';
import { supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from '../../../lib/supabase';
import { create } from 'zustand';
import { APP_CONFIG } from '../../../constants/config';
import { QuizRuntimeState, QuizPersistentState, QuizStatus, QuizMode, Question, InitialFilters, SavedQuiz } from '../types';
import { fetchWithTimeout } from '../../../lib/fetchWithTimeout';
import { DB_TABLES } from '../../../config/dbTables';
import { buildInitialTimerRuntimeFields, type CustomQuizTimerConfig } from '../utils/customQuizTimer';

interface QuizSessionState extends QuizRuntimeState {
  toggleToolbar: () => void;
  // Actions
  enterHome: () => Promise<void>;
  enterConfig: () => void;
  enterBlueprints: () => void;
  enterEnglishHome: () => void;
  enterIdiomsConfig: () => void;
  enterSynonymsConfig: () => void;
  enterOWSConfig: () => void;
  enterProfile: () => void;
  enterLogin: () => void;
  goToIntro: () => void;
  startQuiz: (questions: Question[], filters: InitialFilters, mode: QuizMode, quizId?: string, quizName?: string, timerConfig?: CustomQuizTimerConfig) => void;
  answerQuestion: (questionId: string, answer: string, timeTaken: number) => void;
  logTimeSpent: (questionId: string, timeTaken: number) => void;
  saveTimer: (questionId: string, time: number) => void;
  syncGlobalTimer: (time: number) => void;
  nextQuestion: () => void;
  prevQuestion: () => void;
  jumpToQuestion: (index: number) => void;
  toggleBookmark: (questionId: string) => void;
  toggleReview: (questionId: string) => void;
  useFiftyFifty: (questionId: string, hiddenOptions: string[]) => void;
  pauseQuiz: (questionId?: string, remainingTime?: number) => void;
  pauseQuizLocalDurable: (questionId?: string, remainingTime?: number) => Promise<void>;
  resumeQuiz: () => void;
  finishQuiz: () => void;
  setFinalizing: () => void;
  setFinalizeFailed: () => void;
  submitSessionResults: (results: { answers: Record<string, string>; timeTaken: Record<string, number>; score: number; bookmarks: string[] }) => void;
  restartQuiz: () => void;
  goHome: () => Promise<void>;
  loadSavedQuiz: (savedState: QuizRuntimeState) => void;
  reorderActiveQuestions: (newOrder: Question[]) => void;
  resetStore: () => void;
  hydrateQuestions: (hydratedQuestions: Question[]) => void;
}

export const initialState: QuizRuntimeState = {
  status: 'intro',
  mode: 'learning',
  currentQuestionIndex: 0,
  score: 0,
  answers: {},
  timeTaken: {},
  remainingTimes: {},
  quizTimeRemaining: 0,
  bookmarks: [],
  markedForReview: [],
  hiddenOptions: {},
  activeQuestions: [],
  filters: undefined,
  isPaused: false,
  isToolbarExpanded: true,
  syncStatus: 'idle',
};


// SINGLE CLOUD WRITER ARCHITECTURE (Layer 2)
let isWriterRunning = false;
let pendingDirty = false;
let lastFlushErrorTime = 0;
const isDev = import.meta.env.DEV;

const buildSerializableQuizState = (state: QuizRuntimeState): Record<string, any> => {
  const stateToSave: Record<string, any> = { ...state };
  delete stateToSave.activeQuestions;
  Object.keys(stateToSave).forEach((key) => {
    if (typeof stateToSave[key] === 'function') {
      delete stateToSave[key];
    }
  });
  return stateToSave;
};

const enqueueQuizProgressRetry = (quizId: string, stateWithoutQuestions: Record<string, any>): void => {
  try {
    useSyncStore.getState().addEvent({
      type: 'quiz_progress_saved',
      payload: {
        quizId,
        state: stateWithoutQuestions,
      },
    });
  } catch {
    // Ignore sync store errors in isolated test harnesses
  }
};

const optimisticallyUpdatePausedQuizCaches = (
  currentState: QuizRuntimeState,
  stateWithoutQuestions: Record<string, any>
): void => {
  if (!currentState.quizId) return;
  const quizId = currentState.quizId;
  const questionsStub = Array.isArray(currentState.activeQuestions)
    ? currentState.activeQuestions
    : [];

  const mergedState = {
    ...stateWithoutQuestions,
    activeQuestions: questionsStub,
  } as QuizRuntimeState;

  const fallbackQuiz: SavedQuiz = {
    id: quizId,
    name: currentState.quizName || 'Paused Quiz',
    createdAt: Number((currentState as any).last_updated ?? Date.now()),
    filters: (currentState.filters || {}) as InitialFilters,
    mode: currentState.mode || 'learning',
    questions: questionsStub,
    state: mergedState,
  };

  try {
    queryClient.setQueriesData<SavedQuiz | null>(
      { queryKey: ['latest-paused-quiz'] },
      (prev) => {
        if (prev && prev.id === quizId) {
          return {
            ...prev,
            name: currentState.quizName || prev.name,
            state: {
              ...prev.state,
              ...mergedState,
              activeQuestions:
                questionsStub.length > 0 ? questionsStub : (prev.state?.activeQuestions ?? prev.questions ?? []),
            },
          };
        }
        return fallbackQuiz;
      }
    );

    queryClient.setQueriesData<SavedQuiz[]>(
      { queryKey: ['saved-quizzes'] },
      (prev) => {
        if (!Array.isArray(prev)) return prev;
        let found = false;
        const next = prev.map((q) => {
          if (q.id !== quizId) return q;
          found = true;
          return {
            ...q,
            name: currentState.quizName || q.name,
            state: {
              ...q.state,
              ...mergedState,
              activeQuestions:
                questionsStub.length > 0 ? questionsStub : (q.state?.activeQuestions ?? q.questions ?? []),
            },
          };
        });
        return found ? next : [fallbackQuiz, ...prev];
      }
    );
  } catch {
    // Ignore queryClient unavailability in isolated tests
  }
};

// Centralized sync orchestrator that guarantees:
// 1. Only ONE upload in flight at any time.
// 2. If mutations occur during upload, it loops and pushes the freshest state immediately after.
// 3. Failed or offline writes are queued into useSyncStore for reconnect replay instead of dropped.
const enqueueCloudSync = async (state: QuizRuntimeState, set: any, source: string = 'mutation', isKeepAlive = false) => {
    if (typeof window === 'undefined' || !state.quizId || state.status !== 'quiz') return;
    const stateWithoutQuestions = buildSerializableQuizState(state);
    if (!navigator.onLine) {
        set({ syncStatus: 'offline_pending' });
        enqueueQuizProgressRetry(state.quizId, stateWithoutQuestions);
        return; // Layer 1 (IndexedDB) already saved it, and reconnect queue will replay it.
    }

    // Skip periodic sync if the user is not actively inside a quiz session or if quiz is paused
    if (source === 'periodic_reconciliation') {
        const isInsideQuiz = window.location.hash.includes('/quiz/session/');
        if (!isInsideQuiz || state.isPaused) {
            return;
        }
    }

    if (isWriterRunning) {
        pendingDirty = true;
        if (isDev) console.log(`[SYNC_QUEUED] [${source}] Mutation while sync active. Marking dirty.`);
        return;
    }

    isWriterRunning = true;

    try {
        do {
            pendingDirty = false; // Reset before we capture state
            const syncId = Math.random().toString(36).substring(7);
            if (isDev) console.log(`[SYNC_START] [${source}] ID: ${syncId} time: ${performance.now()}`);
            set({ syncStatus: 'syncing' });

            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.user) break;

            const latestPayload = buildSerializableQuizState(useQuizSessionStore.getState().quizId === state.quizId ? useQuizSessionStore.getState() : state);

            try {
                const { error: updateError } = await supabase
                    .from(DB_TABLES.QUIZ.SESSIONS)
                    .update({ state: latestPayload })
                    .eq('id', state.quizId)
                    .eq('user_id', session.user.id);

                if (updateError) {
                    throw updateError;
                }

                set({ syncStatus: 'synced' });
                if (isDev) console.log(`[SYNC_SUCCESS] [${source}] ID: ${syncId}`);
            } catch (networkErr: any) {
                enqueueQuizProgressRetry(state.quizId, latestPayload);
                throw networkErr;
            }

        } while (pendingDirty);

    } catch (err: any) {
        console.error(`[QUIZ_SYNC_ERROR] [${source}]`, err);
        set({ syncStatus: 'sync_failed' });

        const now = Date.now();
        const isInsideQuiz = typeof window !== 'undefined' && window.location.hash.includes('/quiz/session/');
        // Only alert the user if actively in a quiz session and this was a user mutation, not a silent periodic background sweep
        if (isInsideQuiz && source !== 'periodic_reconciliation' && now - lastFlushErrorTime > 60000) {
            lastFlushErrorTime = now;
            useNotificationStore.getState().showToast({
                variant: 'error',
                message: 'Background sync failed. Retrying automatically...'
            });
        }
    } finally {
        isWriterRunning = false;
    }
};

// Exported trigger for useQuiz.ts (Layer 3 reconciler) to hook into the single writer
export const triggerCloudReconciliation = (state: QuizRuntimeState, set: any, source: string, isKeepAlive = false) => {
    // Only queue if not already running (or if it is running, let it run, it will pick up latest state).
    // Reconciliation is just another mutation conceptually.
    pendingDirty = true;
    enqueueCloudSync(state, set, source, isKeepAlive);
}


const persistentSet = (zustandSet: any, get: any, partial: any, replace?: boolean | undefined) => {
    const newStateOrFn = partial;

    const interceptedSetPayload = typeof newStateOrFn === 'function' ? (state: any) => {
        const result = newStateOrFn(state);
        return result ? { ...result, last_updated: Date.now() } : result;
    } : { ...newStateOrFn, last_updated: Date.now() };

    zustandSet(interceptedSetPayload, replace);

    const currentState = get();
    if (currentState.quizId && currentState.status === 'quiz') {

        // LAYER 1: Immediate Local Persistence (IndexedDB)
        const stateToSave = { ...currentState };
        delete (stateToSave as any).activeQuestions; // Protect virtual pagination
        Object.keys(stateToSave).forEach(key => {
            if (typeof (stateToSave as any)[key] === 'function') {
                delete (stateToSave as any)[key];
            }
        });

        // Fire and forget IndexedDB write (fast, local)
        db.updateQuizProgress(currentState.quizId, stateToSave).catch((err: any) => {
            console.error("Failed Layer 1 IndexedDB commit:", err);
        });

        // LAYER 2: Near-Immediate Cloud Durability (Single Writer Coalescer)
        // This queues the write. If idle, it starts immediately. If running, it marks dirty and loops.
        enqueueCloudSync(currentState, zustandSet, 'mutation');
    }
};

export const useQuizSessionStore = create<QuizSessionState>((zustandSet, get) => {
  const set: typeof zustandSet = (partial: any, replace?: boolean | undefined) => persistentSet(zustandSet, get, partial, replace);
  return {
  ...initialState,

  hydrateQuestions: (hydratedQuestions) => set((state) => {
    // Merge new hydrated questions into existing activeQuestions
    // We update by id so we don't lose ordering or replace already hydrated ones
    const newActive = [...state.activeQuestions];

    hydratedQuestions.forEach(hq => {
        const index = newActive.findIndex(q => q.id === hq.id);
        if (index !== -1) {
            newActive[index] = hq;
        }
    });

    return { activeQuestions: newActive };
  }),

  resetStore: () => set(initialState),

  enterHome: async () => {
    set({ ...initialState, status: 'idle', quizId: undefined });
  },
  enterConfig: () => set({ status: 'config' }),
  enterBlueprints: () => set({ status: 'blueprints' as any }),
  enterEnglishHome: () => set({ status: 'english-home' }),
  enterIdiomsConfig: () => set({ status: 'idioms-config' }),
  enterSynonymsConfig: () => set({ ...initialState, status: 'synonyms-config' }),
  enterOWSConfig: () => set({ status: 'ows-config' }),
  enterProfile: () => set({ status: 'profile' }),
  enterLogin: () => set({ status: 'login' }),
  toggleToolbar: () => set((state) => ({ isToolbarExpanded: !state.isToolbarExpanded })),
  setQuizName: (name: string) => set({ quizName: name }),
  goToIntro: () => set({ ...initialState, status: 'intro' }),

  startQuiz: (questions, filters, mode, quizId, quizName, timerConfig) => {
    const resolvedTimer = buildInitialTimerRuntimeFields(mode, questions, timerConfig);
    const resolvedQuizId = quizId || crypto.randomUUID();

    set({
      ...initialState,
      status: 'quiz',
      mode: mode,
      activeQuestions: questions,
      filters: filters,
      quizId: resolvedQuizId,
      quizName: quizName,
      questionCount: questions.length,
      timerConfig: resolvedTimer.timerConfig,
      quizTimeRemaining: resolvedTimer.quizTimeRemaining,
      remainingTimes: resolvedTimer.remainingTimes,
    });
  },

  answerQuestion: (questionId, answer, timeTaken) => set((state) => {
    const question = state.activeQuestions.find(q => q.id === questionId);
    const isCorrect = question?.correct === answer;
    const prevAnswer = state.answers[questionId];
    let newScore = state.score;

    if (!prevAnswer) {
      if (isCorrect) newScore++;
    } else {
      const wasCorrect = question?.correct === prevAnswer;
      if (wasCorrect && !isCorrect) newScore--;
      if (!wasCorrect && isCorrect) newScore++;
    }

    const prevTime = state.timeTaken[questionId] || 0;

    return {
      answers: { ...state.answers, [questionId]: answer },
      timeTaken: { ...state.timeTaken, [questionId]: prevTime + timeTaken },
      score: newScore,
    };
  }),

  logTimeSpent: (questionId, timeTaken) => set((state) => {
    const prevTime = state.timeTaken[questionId] || 0;
    return {
      timeTaken: { ...state.timeTaken, [questionId]: prevTime + timeTaken }
    };
  }),

  saveTimer: (questionId, time) => set((state) => ({
    remainingTimes: { ...state.remainingTimes, [questionId]: time }
  })),

  syncGlobalTimer: (time) => set({ quizTimeRemaining: time }),

  nextQuestion: () => set((state) => {
    const maxIndex = state.activeQuestions.length;
    const nextIndex = state.currentQuestionIndex + 1;

    if (nextIndex >= maxIndex) {
      return { status: 'result' };
    }
    return { currentQuestionIndex: nextIndex };
  }),

  prevQuestion: () => set((state) => ({
    currentQuestionIndex: Math.max(0, state.currentQuestionIndex - 1)
  })),

  jumpToQuestion: (index) => set({ currentQuestionIndex: index }),

  toggleBookmark: (questionId) => set((state) => {
    const isBookmarked = state.bookmarks.includes(questionId);
    const question = state.activeQuestions.find(q => q.id === questionId);

    if (question) {
      if (isBookmarked) {
        db.removeBookmark(questionId);
      } else {
        db.saveBookmark(question);
      }
    }

    return {
      bookmarks: isBookmarked
        ? state.bookmarks.filter(id => id !== questionId)
        : [...state.bookmarks, questionId]
    };
  }),

  toggleReview: (questionId) => set((state) => {
    const isMarked = state.markedForReview.includes(questionId);
    return {
      markedForReview: isMarked
        ? state.markedForReview.filter(id => id !== questionId)
        : [...state.markedForReview, questionId]
    };
  }),

  useFiftyFifty: (questionId, hiddenOptions) => set((state) => ({
    hiddenOptions: { ...state.hiddenOptions, [questionId]: hiddenOptions }
  })),

  pauseQuiz: (questionId, remainingTime) => set((state) => {
    let newRemainingTimes = state.remainingTimes;
    if (questionId && remainingTime !== undefined) {
      newRemainingTimes = { ...state.remainingTimes, [questionId]: remainingTime };
    }
    return {
      isPaused: true,
      remainingTimes: newRemainingTimes
    };
  }),

  pauseQuizLocalDurable: async (questionId, remainingTime) => {
    const now = Date.now();
    zustandSet((state: QuizSessionState) => {
      let newRemainingTimes = state.remainingTimes;
      if (questionId && remainingTime !== undefined) {
        newRemainingTimes = { ...state.remainingTimes, [questionId]: remainingTime };
      }
      return {
        isPaused: true,
        remainingTimes: newRemainingTimes,
        last_updated: now,
      };
    });

    const currentState = get();
    if (!currentState.quizId || currentState.status !== 'quiz') return;

    const stateWithoutQuestions = buildSerializableQuizState(currentState);
    // 1. Optimistically patch Dashboard & Quiz Library React Query caches before exit
    optimisticallyUpdatePausedQuizCaches(currentState, stateWithoutQuestions);

    // 2. Await ONLY fast local IndexedDB durability (~2-8ms)
    try {
      await db.updateQuizProgress(currentState.quizId, stateWithoutQuestions as any);
    } catch (err) {
      console.error('Failed Layer 1 IndexedDB commit on pause:', err);
    }

    // 3. Kick off non-blocking background cloud sync (enqueues retry on failure/offline)
    void enqueueCloudSync(currentState, zustandSet, 'pause_exit');
  },

  resumeQuiz: () => set({ isPaused: false }),

  finishQuiz: () => {
    set({ status: 'result' });
    queryClient.invalidateQueries({ queryKey: ['latest-paused-quiz'] });
    queryClient.invalidateQueries({ queryKey: ['saved-quizzes'] });
    queryClient.invalidateQueries({ queryKey: ['attempted-quizzes'] });
  },
  setFinalizing: () => set({ status: 'finalizing' }),
  setFinalizeFailed: () => set({ status: 'finalize_failed' }),

  submitSessionResults: (results) => { 
    set((state) => ({ 
      answers: results.answers, 
      timeTaken: Object.keys(results.timeTaken).length > 0 ? results.timeTaken : state.timeTaken, 
      score: results.score, 
      bookmarks: results.bookmarks, 
      status: 'result' 
    }));
    queryClient.invalidateQueries({ queryKey: ['latest-paused-quiz'] });
    queryClient.invalidateQueries({ queryKey: ['saved-quizzes'] });
    queryClient.invalidateQueries({ queryKey: ['attempted-quizzes'] });
  },

  restartQuiz: () => set((state) => {
    const resolvedTimer = buildInitialTimerRuntimeFields(
      state.mode,
      state.activeQuestions,
      state.timerConfig
    );
    const resolvedQuizId = crypto.randomUUID();
    return {
      ...initialState,
      status: 'quiz',
      mode: state.mode,
      activeQuestions: state.activeQuestions,
      filters: state.filters,
      quizId: resolvedQuizId,
      quizName: state.quizName,
      sourceQuizId: state.sourceQuizId ?? state.quizId ?? null,
      questionCount: state.activeQuestions.length,
      timerConfig: resolvedTimer.timerConfig,
      quizTimeRemaining: resolvedTimer.quizTimeRemaining,
      remainingTimes: resolvedTimer.remainingTimes,
    };
  }),

  goHome: async () => {
    set({ ...initialState, status: 'idle', quizId: undefined });
  },

  reorderActiveQuestions: (newOrder) => set((state) => {
    const currentQuestion = state.activeQuestions[state.currentQuestionIndex];
    let newIndex = state.currentQuestionIndex;

    if (currentQuestion) {
      const foundIndex = newOrder.findIndex(q => q.id === currentQuestion.id);
      if (foundIndex !== -1) {
        newIndex = foundIndex;
      }
    }

    return {
      activeQuestions: newOrder,
      currentQuestionIndex: newIndex
    };
  }),

  loadSavedQuiz: (savedState) => zustandSet(() => {
    if (savedState.activeQuestions) {
      const uniqueQuestions = Array.from(new Map(savedState.activeQuestions.map(q => [q.id, q])).values());
      return {
          ...savedState,
          activeQuestions: uniqueQuestions,
          quizId: savedState.quizId,
          // Make absolutely sure 'status' maps into active view
          status: savedState.status
      };
    }
    return savedState;
  }),
} });
