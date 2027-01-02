import { useState, useEffect, useCallback, useRef, useTransition } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '@/lib/db';
import { supabase } from '@/lib/supabase';
import { DB_TABLES } from '@/config/dbTables';
import { useAuth } from '@/features/auth';
import { useExamContextStore } from '@/stores/useExamContextStore';
import { useQuestionMetadata } from '@/features/quiz/hooks/useQuestionMetadata';
import { fetchQuestionsByIds } from '@/features/quiz/services/questionService';
import { quizCreationService } from '@/features/quiz/services/quizCreationService';
import {
  MASTERY_CACHE_UPDATED_EVENT,
  masteryService,
  type UserQuestionMasteryRecord,
} from '@/features/quiz/services/masteryService';
import { resolveCanonicalSubject } from '@/features/quiz/services/questionTaxonomyService';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { InitialFilters, Question, SavedQuiz } from '@/features/quiz/types';
import { TodaysPlanState, PlanChapter } from '../types';
import { generateTodaysPlan } from '../services/todaysPlanAlgorithm';

export type FocusedDrillCategory = 'mistake' | 'spaced_repetition' | 'high_yield';

interface UseTodaysPlanReturn {
  planState: TodaysPlanState | null;
  isLoading: boolean;
  isSyncing: boolean;
  isLaunching: boolean;
  error: string | null;
  activeTrack: 'gk' | 'vocab';
  setActiveTrack: (track: 'gk' | 'vocab') => void;
  startPlanSession: () => Promise<void>;
  startSmartDaily15: () => Promise<void>;
  startFocusedDrill: (category: FocusedDrillCategory) => Promise<void>;
  startChapterSession: (chapter: PlanChapter, mode?: 'learning' | 'mock') => Promise<void>;
  refreshPlan: (forceSync?: boolean) => Promise<void>;
}

const hasPlayableOptions = (q: Question | undefined): boolean =>
  Boolean(q && Array.isArray(q.options) && q.options.length > 0);

const buildCanonicalSubjects = (questions: Question[]): string[] =>
  Array.from(
    new Set(
      questions
        .map((q) => resolveCanonicalSubject(q.subject ?? q.classification?.subject))
        .filter(Boolean)
    )
  );

export const useTodaysPlan = (): UseTodaysPlanReturn => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const activeExamId = useExamContextStore((s) => s.activeExamId);
  const { metadata: metadataCatalog, isLoading: isMetadataLoading } = useQuestionMetadata();
  const [planState, setPlanState] = useState<TodaysPlanState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isLaunching, setIsLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTrack, setActiveTrack] = useState<'gk' | 'vocab'>('gk');
  const [, startTransition] = useTransition();
  const loadSeqRef = useRef(0);
  const localHydratedQuestionsRef = useRef<Map<string, Question>>(new Map());
  const metadataRef = useRef<Question[]>(metadataCatalog);

  useEffect(() => {
    metadataRef.current = metadataCatalog;
  }, [metadataCatalog]);

  const indexLocalQuestions = useCallback((sources: Array<Question[] | undefined>) => {
    const map = new Map<string, Question>();
    for (const list of sources) {
      if (!list) continue;
      for (const q of list) {
        if (!q || !q.id) continue;
        const prev = map.get(q.id);
        if (!prev || (!hasPlayableOptions(prev) && hasPlayableOptions(q))) {
          map.set(q.id, q);
        }
      }
    }
    localHydratedQuestionsRef.current = map;
  }, []);

  const loadPlanData = useCallback(
    async (forceSync = false) => {
      const seq = ++loadSeqRef.current;
      setError(null);

      try {
        // PHASE 1: 0ms Local Offline-First Hydration from MindFlowDB
        const [
          localSavedQuizzes,
          localQuizHistory,
          localBookmarks,
          localIdioms,
          localOws,
          localMetadataCache,
          cachedMastery,
        ] = await Promise.all([
          db.getAllSavedQuizzes().catch(() => []),
          db.getQuizHistory().catch(() => []),
          db.getAllBookmarks().catch(() => []),
          db.getAllIdiomInteractions().catch(() => []),
          db.getAllOWSInteractions().catch(() => []),
          db.getQuizMetadataCache().catch(() => []),
          masteryService.readCachedMasteryRecords(userId),
        ]);

        if (loadSeqRef.current !== seq) return;

        let savedQuizzes: SavedQuiz[] = localSavedQuizzes;
        let catalog: Question[] =
          metadataRef.current && metadataRef.current.length > 0
            ? metadataRef.current
            : localMetadataCache;

        indexLocalQuestions([
          catalog,
          localBookmarks,
          ...savedQuizzes.map((sq) => sq.questions),
        ]);

        const localPlan = generateTodaysPlan({
          savedQuizzes,
          quizHistory: localQuizHistory,
          bookmarks: localBookmarks,
          metadataCatalog: catalog,
          masteryRecords: cachedMastery,
          activeExamId,
          idiomInteractions: localIdioms,
          owsInteractions: localOws,
        });

        startTransition(() => {
          setPlanState(localPlan);
        });
        setIsLoading(false);

        // PHASE 2: Non-blocking Background Sync (mastery queue + missing cold-device data)
        const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
        if (!isOnline) return;

        setIsSyncing(true);
        let didUpdateRemoteData = false;
        let syncedMastery: UserQuestionMasteryRecord[] = cachedMastery;

        if (userId) {
          const freshMastery = await masteryService.syncMasteryRecords(userId, {
            forceRefresh: forceSync,
          });
          if (loadSeqRef.current !== seq) return;
          if (
            freshMastery.length !== cachedMastery.length ||
            forceSync ||
            freshMastery.some((r, idx) => r.last_attempted_at !== cachedMastery[idx]?.last_attempted_at)
          ) {
            syncedMastery = freshMastery;
            didUpdateRemoteData = true;
          }
        }

        if (savedQuizzes.length === 0 && userId) {
          try {
            const { data: remoteQuizzes } = await supabase
              .from(DB_TABLES.QUIZ.SESSIONS)
              .select('*')
              .eq('user_id', userId)
              .is('deleted_at', null)
              .order('created_at', { ascending: false })
              .limit(20);

            if (remoteQuizzes && remoteQuizzes.length > 0) {
              savedQuizzes = remoteQuizzes.map((row: any): SavedQuiz => {
                const createdAtMs =
                  typeof row.created_at === 'number'
                    ? row.created_at
                    : new Date(row.created_at).getTime() || Date.now();
                return {
                  id: row.id,
                  name: row.name || 'Saved Quiz',
                  createdAt: createdAtMs,
                  filters: row.filters || ({} as InitialFilters),
                  mode: row.mode || 'learning',
                  questions: row.state?.activeQuestions || [],
                  state: row.state || {},
                };
              });
              didUpdateRemoteData = true;
            }
          } catch (e) {
            console.warn('[useTodaysPlan] Remote saved quizzes fetch skipped:', e);
          }
        }

        if (catalog.length === 0) {
          try {
            const { data: starterQuestions } = await supabase
              .from(DB_TABLES.BANK.QUESTIONS)
              .select('id, subject, topic, subTopic, difficulty, examName, question, question_hi, options, options_hi, correct, correct_ids, official_key_status, schema_version, render_meta, stem_blocks, options_why_wrong, explanation, explanation_v4, as_of, verified')
              .is('deleted_at', null)
              .limit(30);

            if (starterQuestions && starterQuestions.length > 0) {
              catalog = starterQuestions as unknown as Question[];
              didUpdateRemoteData = true;
            }
          } catch (e) {
            console.warn('[useTodaysPlan] Starter questions fallback error:', e);
          }
        }

        if (loadSeqRef.current !== seq) return;

        if (didUpdateRemoteData) {
          indexLocalQuestions([
            catalog,
            localBookmarks,
            ...savedQuizzes.map((sq) => sq.questions),
          ]);
          const refreshedPlan = generateTodaysPlan({
            savedQuizzes,
            quizHistory: localQuizHistory,
            bookmarks: localBookmarks,
            metadataCatalog: catalog,
            masteryRecords: syncedMastery,
            activeExamId,
            idiomInteractions: localIdioms,
            owsInteractions: localOws,
          });
          startTransition(() => {
            setPlanState(refreshedPlan);
          });
        }
      } catch (err) {
        console.error('[useTodaysPlan] Error assembling daily plan:', err);
        if (loadSeqRef.current === seq) {
          setError('Unable to load your daily revision plan. Tap retry to rebuild from local storage.');
        }
      } finally {
        if (loadSeqRef.current === seq) {
          setIsLoading(false);
          setIsSyncing(false);
        }
      }
    },
    [activeExamId, indexLocalQuestions, userId]
  );

  useEffect(() => {
    void loadPlanData(false);
  }, [loadPlanData, metadataCatalog.length]);

  useEffect(() => {
    const handleRefresh = () => {
      void loadPlanData(false);
    };
    const handleOnline = () => {
      void loadPlanData(true);
    };
    window.addEventListener(MASTERY_CACHE_UPDATED_EVENT, handleRefresh);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener(MASTERY_CACHE_UPDATED_EVENT, handleRefresh);
      window.removeEventListener('online', handleOnline);
    };
  }, [loadPlanData]);

  const hydrateQuestionsByIds = useCallback(async (ids: string[]): Promise<Question[]> => {
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (uniqueIds.length === 0) return [];

    const localMap = localHydratedQuestionsRef.current;
    const resolvedMap = new Map<string, Question>();
    const missingIds: string[] = [];

    for (const id of uniqueIds) {
      const localQ = localMap.get(id);
      if (hasPlayableOptions(localQ)) {
        resolvedMap.set(id, localQ!);
      } else {
        missingIds.push(id);
      }
    }

    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    if (missingIds.length > 0 && isOnline) {
      const fetched = await fetchQuestionsByIds(missingIds).catch(() => []);
      for (const q of fetched) {
        if (q?.id && hasPlayableOptions(q)) {
          resolvedMap.set(q.id, q);
          localMap.set(q.id, q);
        }
      }
    }

    return uniqueIds
      .map((id) => resolvedMap.get(id))
      .filter((q): q is Question => hasPlayableOptions(q));
  }, []);

  const launchQuestionList = useCallback(
    async (
      questionIds: string[],
      quizName: string,
      topicLabel: string,
      mode: 'learning' | 'mock' = 'learning'
    ) => {
      const { showToast } = useNotificationStore.getState();
      if (questionIds.length === 0) {
        showToast({
          variant: 'info',
          title: 'Nothing Due Right Now',
          message: 'All questions in this queue are caught up. Try a high-yield mixed drill!',
        });
        return;
      }

      try {
        setIsLaunching(true);
        const questionsToRun = await hydrateQuestionsByIds(questionIds);

        if (questionsToRun.length === 0) {
          showToast({
            variant: 'error',
            title: 'Not Cached Offline',
            message: 'Reconnect to download full question explanations for this drill.',
          });
          return;
        }

        const filters: InitialFilters = {
          subject: buildCanonicalSubjects(questionsToRun),
          topic: [topicLabel],
          subTopic: [],
          difficulty: [],
          questionType: [],
          examName: [],
          examYear: [],
          examDateShift: [],
          tags: [],
        };

        const result = await quizCreationService.createQuiz(
          questionsToRun,
          filters,
          mode,
          quizName
        );

        if (result.error) {
          showToast({ variant: 'error', title: 'Launch Failed', message: result.error });
          return;
        }

        navigate(`/quiz/session/${mode}/${result.quizId}`);
      } catch (err: any) {
        console.error('[useTodaysPlan] Failed to launch drill session:', err);
        showToast({
          variant: 'error',
          title: 'Launch Error',
          message: err?.message || 'Unable to launch drill session. Please try again.',
        });
      } finally {
        setIsLaunching(false);
      }
    },
    [hydrateQuestionsByIds, navigate]
  );

  const startPlanSession = useCallback(async () => {
    if (!planState || planState.items.length === 0) return;
    const dateStr = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    await launchQuestionList(
      planState.items.map((i) => i.id),
      `Today's Plan (${dateStr})`,
      'Personalized Daily Revision'
    );
  }, [launchQuestionList, planState]);

  const startSmartDaily15 = useCallback(async () => {
    if (!planState) return;
    const ids =
      planState.smartDaily15Ids.length > 0
        ? planState.smartDaily15Ids
        : planState.items.slice(0, 15).map((i) => i.id);
    const dateStr = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    await launchQuestionList(
      ids,
      `Smart Daily 15 (${dateStr})`,
      'FSRS v5 Adaptive Mix'
    );
  }, [launchQuestionList, planState]);

  const startFocusedDrill = useCallback(
    async (category: FocusedDrillCategory) => {
      if (!planState) return;
      const dateStr = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
      if (category === 'mistake') {
        const ids = planState.mistakeItems.slice(0, 25).map((i) => i.id);
        await launchQuestionList(
          ids,
          `Mistake Vault Drill (${dateStr})`,
          'Mistake Redemption'
        );
        return;
      }
      if (category === 'spaced_repetition') {
        const ids = planState.spacedItems.slice(0, 25).map((i) => i.id);
        await launchQuestionList(
          ids,
          `FSRS Recall Drill (${dateStr})`,
          'Spaced Repetition'
        );
        return;
      }
      const fallbackIds = planState.smartDaily15Ids.length > 0
        ? planState.smartDaily15Ids
        : planState.items.slice(0, 15).map((i) => i.id);
      await launchQuestionList(
        fallbackIds,
        `High-Yield Mix (${dateStr})`,
        'High-Yield Practice'
      );
    },
    [launchQuestionList, planState]
  );

  const startChapterSession = useCallback(
    async (chapter: PlanChapter, mode: 'learning' | 'mock' = 'learning') => {
      if (!chapter || chapter.questionIds.length === 0) return;
      await launchQuestionList(chapter.questionIds, chapter.title, chapter.title, mode);
    },
    [launchQuestionList]
  );

  return {
    planState,
    isLoading: isLoading && !planState && isMetadataLoading,
    isSyncing,
    isLaunching,
    error,
    activeTrack,
    setActiveTrack,
    startPlanSession,
    startSmartDaily15,
    startFocusedDrill,
    startChapterSession,
    refreshPlan: (forceSync = true) => loadPlanData(forceSync),
  };
};
