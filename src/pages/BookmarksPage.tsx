import React, { useState, useEffect, useMemo, useDeferredValue, useRef, useCallback } from 'react';
import {
  ArrowLeft,
  Star,
  Trash2,
  BookOpen,
  ChevronDown,
  Search,
  X,
  Play,
  CheckCircle2,
  Languages,
  Loader2,
  ChevronsUpDown,
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/features/auth';
import { supabase } from '@/lib/supabase';
import { fetchQuestionsByIds } from '@/features/quiz/services/questionService';
import { syncService } from '@/lib/syncService';
import { db } from '@/lib/db';
import { Question, type InitialFilters } from '@/features/quiz';
import { useBookmarkStore } from '@/features/quiz/stores/useBookmarkStore';
import {
  quizCreationService,
  MAX_QUIZ_QUESTIONS,
} from '@/features/quiz/services/quizCreationService';
import type { CustomQuizTimerConfig } from '@/features/quiz/utils/customQuizTimer';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { PinchZoomDiagramDialog } from '@/components/ui/PinchZoomDiagramDialog';
import { SynapticLoader } from '@/components/ui/SynapticLoader';
import { ErrorState } from '@/components/ui/ErrorState';
import { QuizExplanation } from '@/features/quiz/components/QuizExplanation';
import { AdminQuestionImage } from '@/features/quiz/components/AdminQuestionImage';
import { AiExplanationButton } from '@/features/quiz/components/AiExplanationButton';
import {
  PassageReaderPanel,
  PassageStemDivider,
  PASSAGE_STEM_MARKDOWN_CLASS,
} from '@/features/quiz/components/PassageReaderPanel';
import { CreateQuizModeSheet } from '@/features/quiz/components/ui/CreateQuizModeSheet';
import { MindFlowAiIcon } from '@/features/ai/components/MindFlowAiIcon';
import { formatOptionText, formatQuestionText } from '@/features/quiz/utils/questionFormatter';
import { parseExplanationPayload } from '@/features/quiz/utils/explanationParser';
import { hasV4Explanation, resolveQuestionOptionKeyV4 } from '@/features/quiz/utils/quizV4Adapter';

const refreshedV4BookmarkIds = new Set<string>();
import {
  hasAnySwitchableHindiContent,
  resolveQuestionLanguagePresentation,
  type NormalizedLanguageMode,
} from '@/features/quiz/utils/questionLanguagePolicy';
import { useExamContextStore } from '@/stores/useExamContextStore';
import { useNotification } from '@/stores/useNotificationStore';
import { CANONICAL_EXAMS, matchesCanonicalExam } from '@/features/dashboard';
import { ROUTES } from '@/config/routes';
import { resolveSafeReturnPath } from '@/hooks/useHardwareBackButton';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '@/utils/cn';

const INITIAL_VISIBLE_BOOKMARKS = 25;
const BOOKMARKS_LOAD_STEP = 25;

const LANGUAGE_MODES: Array<{ id: NormalizedLanguageMode; label: string; aria: string }> = [
  { id: 'en', label: 'EN', aria: 'English only' },
  { id: 'bilingual', label: 'EN+हिं', aria: 'Bilingual English and Hindi' },
  { id: 'hi', label: 'हिं', aria: 'Hindi only' },
];

export const BookmarksPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { showToast } = useNotification();
  const activeExamId = useExamContextStore((s) => s.activeExamId);

  const [selectedExam, setSelectedExam] = useState<string>('All');
  const [hasInitializedExam, setHasInitializedExam] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [languageMode, setLanguageMode] = useState<NormalizedLanguageMode>('bilingual');

  // Collapsible explanation & passage state (lazy render for crisp mobile INP)
  const [expandedExplanations, setExpandedExplanations] = useState<Record<string, boolean>>({});
  const [expandedPassages, setExpandedPassages] = useState<Record<string, boolean>>({});
  const [visibleCount, setVisibleCount] = useState<number>(INITIAL_VISIBLE_BOOKMARKS);

  // Lifted single overlays (DEC-0091 PERF-03)
  const [zoomedDiagramUrl, setZoomedDiagramUrl] = useState<string | null>(null);
  const [aiModalQuestion, setAiModalQuestion] = useState<Question | null>(null);
  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  // Practice launcher state (`CreateQuizModeSheet` + single-question quick drill mutex)
  const [isPracticeSheetOpen, setIsPracticeSheetOpen] = useState(false);
  const [practiceQuizName, setPracticeQuizName] = useState('');
  const [isStartingPractice, setIsStartingPractice] = useState(false);
  const [launchingSoloId, setLaunchingSoloId] = useState<string | null>(null);
  const isLaunchingRef = useRef(false);

  const handleBack = () => {
    triggerHaptic('light');
    const candidate = resolveSafeReturnPath(location.state);
    if (candidate) {
      navigate(candidate);
    } else {
      navigate(ROUTES.DASHBOARD);
    }
  };

  const {
    data: bookmarks = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['bookmarks', user?.id],
    queryFn: async () => {
      const local = await db.getAllBookmarks();
      if (local && local.length > 0) {
        useBookmarkStore
          .getState()
          .loadBookmarks(
            local.flatMap((q) => [q.id, q.v1_id].filter((id): id is string => Boolean(id)))
          );

        const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
        const staleIds = isOnline
          ? local
              .filter((q) => q?.id && q.schema_version === undefined && !refreshedV4BookmarkIds.has(q.id))
              .map((q) => q.id)
          : [];
        if (staleIds.length > 0) {
          staleIds.forEach((id) => refreshedV4BookmarkIds.add(id));
          void (async () => {
            try {
              const fresh = await fetchQuestionsByIds(staleIds);
              if (!Array.isArray(fresh) || fresh.length === 0) return;
              const freshById = new Map(fresh.map((q) => [q.id, q]));
              const merged = local.map((q) => freshById.get(q.id) ?? q);
              if (
                typeof (db as { saveBookmarksBatch?: (qs: Question[]) => Promise<void> })
                  .saveBookmarksBatch === 'function'
              ) {
                await (db as { saveBookmarksBatch: (qs: Question[]) => Promise<void> }).saveBookmarksBatch(
                  fresh
                );
              } else {
                for (const fq of fresh) {
                  await db.saveBookmark(fq, { skipRemotePush: true });
                }
              }
              queryClient.setQueryData(['bookmarks', user?.id], merged);
            } catch {
              // Non-fatal background refresh; local 0ms snapshot remains intact
            }
          })();
        }

        return local;
      }
      if (user) {
        const { data: remoteBookmarks, error: remoteError } = await supabase
          .from('user_bookmarks')
          .select('question_id')
          .eq('user_id', user.id);

        if (remoteError) {
          console.error('Failed to load remote saved questions:', remoteError);
          throw remoteError;
        }

        if (remoteBookmarks && remoteBookmarks.length > 0) {
          const ids = remoteBookmarks.map((b: any) => b.question_id).filter(Boolean);
          const fullQuestions = await fetchQuestionsByIds(ids);
          if (typeof (db as { saveBookmarksBatch?: (qs: Question[]) => Promise<void> }).saveBookmarksBatch === 'function') {
            await (db as { saveBookmarksBatch: (qs: Question[]) => Promise<void> }).saveBookmarksBatch(
              fullQuestions
            );
          } else {
            for (const q of fullQuestions) {
              await db.saveBookmark(q, { skipRemotePush: true });
            }
          }
          useBookmarkStore
            .getState()
            .loadBookmarks(
              fullQuestions.flatMap((q) => [q.id, q.v1_id].filter((id): id is string => Boolean(id)))
            );
          return fullQuestions;
        }
      }
      return [];
    },
    staleTime: 1000 * 60 * 5,
  });

  useEffect(() => {
    const handleSyncComplete = () => {
      void refetch();
    };
    window.addEventListener('mindflow-sync-complete', handleSyncComplete);
    return () => {
      window.removeEventListener('mindflow-sync-complete', handleSyncComplete);
    };
  }, [refetch]);

  const handleConfirmReset = async () => {
    setIsResetting(true);
    try {
      await db.clearBookmarks();
      if (user?.id) {
        const { error: deleteError } = await supabase
          .from('user_bookmarks')
          .delete()
          .eq('user_id', user.id);
        if (deleteError) throw deleteError;
      }
      useBookmarkStore.getState().loadBookmarks([]);
      queryClient.setQueryData(['bookmarks', user?.id], []);
      queryClient.invalidateQueries({ queryKey: ['dashboard-bookmark-count'] });
      setIsResetDialogOpen(false);
      showToast({
        variant: 'success',
        title: 'Saved Questions Reset',
        message: 'All saved questions have been cleared.',
      });
    } catch (err) {
      console.error('Failed to reset saved questions:', err);
      showToast({
        variant: 'error',
        title: 'Reset Failed',
        message: 'Failed to reset saved questions. Please try again.',
      });
    } finally {
      setIsResetting(false);
    }
  };

  const handleRemoveBookmark = useCallback(
    async (question: Question) => {
      triggerHaptic('light');
      try {
        await db.removeBookmark(question.id);
        if (question.v1_id) {
          await db.removeBookmark(question.v1_id);
        }
        if (user?.id) {
          await syncService.removeBookmark(user.id, question.id, question.v1_id);
        }
        const currentIds = useBookmarkStore.getState().bookmarks;
        useBookmarkStore
          .getState()
          .loadBookmarks(currentIds.filter((id) => id !== question.id && id !== question.v1_id));

        queryClient.setQueryData(['bookmarks', user?.id], (old: Question[] = []) =>
          old.filter((b) => b.id !== question.id && b.id !== question.v1_id)
        );
        queryClient.invalidateQueries({ queryKey: ['dashboard-bookmark-count'] });
        showToast({
          variant: 'info',
          message: 'Removed from Saved Questions.',
          duration: 2000,
        });
      } catch (err) {
        console.error('Failed to remove saved question:', err);
        showToast({
          variant: 'error',
          title: 'Remove Failed',
          message: 'Could not remove saved question. Please try again.',
        });
      }
    },
    [queryClient, showToast, user?.id]
  );

  const hasSwitchableHindi = useMemo(
    () => hasAnySwitchableHindiContent(bookmarks, { includeExplanations: true }),
    [bookmarks]
  );

  const availableExams = useMemo(() => {
    const examMap = new Map<string, { id: string; name: string; count: number }>();
    bookmarks.forEach((q) => {
      const rawExam = q.examName || q.sourceInfo?.examName || (q as any)?.properties?.examName;
      if (rawExam) {
        for (const exam of CANONICAL_EXAMS) {
          if (matchesCanonicalExam(exam, rawExam)) {
            const current = examMap.get(exam.id) || {
              id: exam.id,
              name: exam.shortCode,
              count: 0,
            };
            current.count += 1;
            examMap.set(exam.id, current);
            break;
          }
        }
      }
    });
    return Array.from(examMap.values());
  }, [bookmarks]);

  useEffect(() => {
    if (!hasInitializedExam && availableExams.length > 0) {
      setHasInitializedExam(true);
      if (activeExamId && availableExams.some((e) => e.id === activeExamId)) {
        setSelectedExam(activeExamId);
      }
    }
  }, [availableExams, activeExamId, hasInitializedExam]);

  const subjectCounts = useMemo(() => {
    const counts = new Map<string, number>();
    bookmarks.forEach((q) => {
      const subj = (q.subject ?? q.classification?.subject)?.trim();
      if (subj) {
        counts.set(subj, (counts.get(subj) ?? 0) + 1);
      }
    });
    return counts;
  }, [bookmarks]);

  const subjects = useMemo(() => {
    return ['All', ...Array.from(subjectCounts.keys()).sort()];
  }, [subjectCounts]);

  const filteredBookmarks = useMemo(() => {
    const qLower = deferredSearch.trim().toLowerCase();
    return bookmarks.filter((q) => {
      const subj = (q.subject ?? q.classification?.subject) || '';
      if (selectedSubject !== 'All' && subj !== selectedSubject) {
        return false;
      }
      if (selectedExam !== 'All') {
        const rawExam = q.examName || q.sourceInfo?.examName || (q as any)?.properties?.examName;
        const targetExam = CANONICAL_EXAMS.find((e) => e.id === selectedExam);
        if (!targetExam || !matchesCanonicalExam(targetExam, rawExam)) {
          return false;
        }
      }
      if (qLower) {
        const haystacks = [
          q.question,
          q.question_hi,
          subj,
          q.topic ?? q.classification?.topic,
          q.subTopic ?? q.classification?.subTopic,
          q.examName ?? q.sourceInfo?.examName,
          ...(Array.isArray(q.options) ? q.options : []),
          ...(Array.isArray(q.options_hi) ? q.options_hi : []),
        ];
        const matched = haystacks.some(
          (val) => typeof val === 'string' && val.toLowerCase().includes(qLower)
        );
        if (!matched) return false;
      }
      return true;
    });
  }, [bookmarks, selectedSubject, selectedExam, deferredSearch]);

  // Reset pagination when filters change
  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_BOOKMARKS);
  }, [selectedExam, selectedSubject, deferredSearch]);

  const visibleBookmarks = useMemo(
    () => filteredBookmarks.slice(0, visibleCount),
    [filteredBookmarks, visibleCount]
  );

  const allVisibleExplanationsOpen = useMemo(() => {
    if (visibleBookmarks.length === 0) return false;
    return visibleBookmarks.every((q) => Boolean(expandedExplanations[q.id]));
  }, [visibleBookmarks, expandedExplanations]);

  const handleToggleAllExplanations = () => {
    triggerHaptic('selection');
    const shouldExpand = !allVisibleExplanationsOpen;
    setExpandedExplanations((prev) => {
      const next = { ...prev };
      for (const q of visibleBookmarks) {
        next[q.id] = shouldExpand;
      }
      return next;
    });
  };

  const buildSavedPracticeFilters = (qs: Question[]): InitialFilters => {
    const uniqueSubjects = Array.from(
      new Set(qs.map((q) => (q.subject ?? q.classification?.subject)?.trim()).filter(Boolean))
    ) as string[];
    const uniqueExams = Array.from(
      new Set(qs.map((q) => (q.examName ?? q.sourceInfo?.examName)?.trim()).filter(Boolean))
    ) as string[];
    return {
      subject: uniqueSubjects,
      topic: [],
      subTopic: [],
      difficulty: [],
      questionType: [],
      examName: uniqueExams,
      examYear: [],
      examDateShift: [],
      tags: ['Saved'],
    };
  };

  const handleOpenPracticeSheet = () => {
    if (filteredBookmarks.length === 0) return;
    triggerHaptic('medium');
    const scopeLabel =
      selectedSubject !== 'All'
        ? selectedSubject
        : selectedExam !== 'All'
        ? availableExams.find((e) => e.id === selectedExam)?.name || 'Saved'
        : 'All';
    setPracticeQuizName(`Saved Questions (${scopeLabel})`);
    setIsPracticeSheetOpen(true);
  };

  const handleLaunchSavedPractice = async (
    selectedMode: 'learning' | 'mock',
    customName: string,
    _preservePaperOrder?: boolean,
    timerConfig?: CustomQuizTimerConfig
  ) => {
    if (isLaunchingRef.current || filteredBookmarks.length === 0) return;
    isLaunchingRef.current = true;
    setIsStartingPractice(true);

    try {
      const cappedQuestions = filteredBookmarks.slice(0, MAX_QUIZ_QUESTIONS);
      const filters = buildSavedPracticeFilters(cappedQuestions);
      const finalName = customName.trim() || `Saved Questions Practice (${cappedQuestions.length} Qs)`;

      const result = await quizCreationService.createQuiz(
        cappedQuestions,
        filters,
        selectedMode,
        finalName,
        { timerConfig }
      );

      if (result.error || !result.quizId) {
        showToast({
          variant: 'error',
          title: 'Could Not Start Practice',
          message: result.error || 'Please try again.',
        });
        return;
      }

      setIsPracticeSheetOpen(false);
      triggerHaptic('medium');
      const targetRoute =
        selectedMode === 'mock'
          ? ROUTES.QUIZ.SESSION.mock(result.quizId)
          : ROUTES.QUIZ.SESSION.learning(result.quizId);
      navigate(targetRoute, {
        state: { returnTo: ROUTES.QUIZ.BOOKMARKS },
      });
    } catch (err: any) {
      showToast({
        variant: 'error',
        title: 'Launch Failed',
        message: err?.message || 'Could not start saved questions quiz.',
      });
    } finally {
      isLaunchingRef.current = false;
      setIsStartingPractice(false);
    }
  };

  const handlePracticeSingleQuestion = async (question: Question) => {
    if (isLaunchingRef.current) return;
    isLaunchingRef.current = true;
    setLaunchingSoloId(question.id);
    triggerHaptic('medium');

    try {
      const subj = (question.subject ?? question.classification?.subject) || 'Saved';
      const result = await quizCreationService.createQuiz(
        [question],
        buildSavedPracticeFilters([question]),
        'learning',
        `Saved Drill: ${subj}`
      );

      if (result.error || !result.quizId) {
        showToast({
          variant: 'error',
          title: 'Could Not Start Drill',
          message: result.error || 'Please try again.',
        });
        return;
      }

      navigate(ROUTES.QUIZ.SESSION.learning(result.quizId), {
        state: { returnTo: ROUTES.QUIZ.BOOKMARKS },
      });
    } catch (err: any) {
      showToast({
        variant: 'error',
        title: 'Launch Failed',
        message: err?.message || 'Could not launch single-question drill.',
      });
    } finally {
      isLaunchingRef.current = false;
      setLaunchingSoloId(null);
    }
  };

  const resetAllButton =
    bookmarks.length > 0 ? (
      <button
        type="button"
        onClick={() => {
          triggerHaptic('light');
          setIsResetDialogOpen(true);
        }}
        className="min-h-[44px] min-w-[44px] flex items-center justify-center gap-2 px-3 py-2 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/50 rounded-xl transition-all text-xs sm:text-sm font-semibold border border-rose-200 dark:border-rose-800/60 active:scale-95 touch-manipulation cursor-pointer shrink-0"
        title="Reset All"
        aria-label="Reset All Saved Questions"
      >
        <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Reset All</span>
      </button>
    ) : undefined;

  if (isError) {
    return (
      <div className="min-h-[100dvh] w-full bg-[#E8ECF2] dark:bg-slate-950 flex flex-col">
        <DedicatedPageHeader
          title="Saved Questions"
          subtitle="Your bookmarked questions"
          onBack={handleBack}
          backLabel="Back to Dashboard"
          maxWidthClass="max-w-4xl"
        />
        <div className="flex-1 pt-6 pb-[env(safe-area-inset-bottom)]">
          <ErrorState
            message={(error as Error)?.message || 'Failed to load saved questions'}
            onRetry={() => refetch()}
          />
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="min-h-[100dvh] w-full bg-[#E8ECF2] dark:bg-slate-950 flex flex-col">
        <DedicatedPageHeader
          title="Saved Questions"
          subtitle="Loading bookmarks..."
          onBack={handleBack}
          backLabel="Back to Dashboard"
          maxWidthClass="max-w-4xl"
        />
        <div className="flex-1 flex justify-center items-center min-h-[50vh]">
          <SynapticLoader size="lg" />
        </div>
      </div>
    );
  }

  if (bookmarks.length === 0) {
    return (
      <div className="min-h-[100dvh] w-full bg-[#E8ECF2] dark:bg-slate-950 flex flex-col">
        <DedicatedPageHeader
          title="Saved Questions"
          subtitle="0 bookmarked questions"
          onBack={handleBack}
          backLabel="Back to Dashboard"
          maxWidthClass="max-w-4xl"
        />
        <div className="max-w-4xl mx-auto p-4 sm:p-6 pb-28 scroll-mb-28 flex-1 flex flex-col justify-center items-center text-center">
          <div className="w-24 h-24 bg-amber-50 dark:bg-amber-900/20 rounded-full flex items-center justify-center mb-6 border border-amber-200/70 dark:border-amber-800/50">
            <Star className="w-12 h-12 text-amber-400" aria-hidden="true" />
          </div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">
            No Saved Questions Yet
          </h2>
          <p className="text-slate-600 dark:text-slate-400 max-w-md mb-8 text-sm sm:text-base">
            Tap the bookmark icon during a quiz or solution review to save high-yield questions here for rich KaTeX revision and 1-tap practice drills.
          </p>
          <button
            type="button"
            onClick={handleBack}
            className="min-h-[44px] min-w-[44px] px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer shadow-sm"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </button>
        </div>
      </div>
    );
  }

  const practiceCount = Math.min(filteredBookmarks.length, MAX_QUIZ_QUESTIONS);

  return (
    <div className="min-h-[100dvh] w-full bg-[#E8ECF2] dark:bg-slate-950 overflow-x-clip transition-colors">
      <DedicatedPageHeader
        title="Saved Questions"
        subtitle={`${bookmarks.length} bookmarked ${bookmarks.length === 1 ? 'question' : 'questions'}`}
        onBack={handleBack}
        backLabel="Back to Dashboard"
        maxWidthClass="max-w-4xl"
        rightActions={resetAllButton}
      />

      <div className="max-w-4xl mx-auto px-3.5 sm:px-6 pt-4 pb-28 scroll-mb-28 space-y-4 animate-fade-in">
        {/* Practice CTA + Language & Explanation Utility Bar */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-3.5 sm:p-4 shadow-2xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              data-testid="practice-saved-questions-btn"
              disabled={filteredBookmarks.length === 0}
              onClick={handleOpenPracticeSheet}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm active:scale-95 touch-manipulation cursor-pointer transition-all"
            >
              <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
              <span>
                Practice Saved Questions ({practiceCount}
                {filteredBookmarks.length > MAX_QUIZ_QUESTIONS ? ` of ${filteredBookmarks.length}` : ''})
              </span>
            </button>

            <div className="flex items-center gap-2 flex-wrap">
              {hasSwitchableHindi && (
                <div
                  role="group"
                  aria-label="Question display language"
                  className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700"
                >
                  {LANGUAGE_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      aria-label={m.aria}
                      aria-pressed={languageMode === m.id}
                      data-testid={`bookmarks-lang-${m.id}`}
                      onClick={() => {
                        triggerHaptic('selection');
                        setLanguageMode(m.id);
                      }}
                      className={cn(
                        'min-h-[44px] min-w-[44px] px-2.5 sm:px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer',
                        languageMode === m.id
                          ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      )}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              )}

              {visibleBookmarks.length > 0 && (
                <button
                  type="button"
                  onClick={handleToggleAllExplanations}
                  aria-expanded={allVisibleExplanationsOpen}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 border border-slate-200/80 dark:border-slate-700 active:scale-95 touch-manipulation cursor-pointer"
                >
                  <ChevronsUpDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{allVisibleExplanationsOpen ? 'Collapse All' : 'Expand All'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Search Input */}
          <div className="relative">
            <Search
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="saved-questions-search"
              name="savedQuestionsSearch"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search saved questions, topics, options, or exams..."
              aria-label="Search saved questions"
              data-testid="bookmarks-search-input"
              className="w-full min-h-[44px] pl-10 pr-12 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear saved questions search"
                onClick={() => setSearchQuery('')}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center absolute right-0 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Exam Filters (Capsule Type) */}
        {availableExams.length > 0 && (
          <div className="flex overflow-x-auto py-0.5 no-scrollbar items-center gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 pl-1 shrink-0">
              Exam:
            </span>
            <button
              type="button"
              onClick={() => setSelectedExam('All')}
              aria-pressed={selectedExam === 'All'}
              className={cn(
                'min-h-[44px] whitespace-nowrap px-3.5 py-2 rounded-full text-xs font-semibold transition-all duration-200 border active:scale-95 touch-manipulation cursor-pointer',
                selectedExam === 'All'
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent shadow-xs'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              )}
            >
              All Exams
            </button>
            {availableExams.map((exam) => {
              const isUserTarget = exam.id === activeExamId;
              return (
                <button
                  key={exam.id}
                  type="button"
                  onClick={() => setSelectedExam(exam.id)}
                  aria-pressed={selectedExam === exam.id}
                  className={cn(
                    'min-h-[44px] whitespace-nowrap px-3.5 py-2 rounded-full text-xs font-semibold transition-all duration-200 border flex items-center gap-1 active:scale-95 touch-manipulation cursor-pointer',
                    selectedExam === exam.id
                      ? 'bg-indigo-600 text-white border-transparent shadow-xs'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  )}
                >
                  <span>{isUserTarget ? '🎯' : '📄'}</span>
                  <span>{exam.name}</span>
                  <span className="text-[10px] opacity-75 font-normal tabular-nums">
                    ({exam.count})
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Subject Filters (Capsule Type) */}
        <div className="flex overflow-x-auto py-0.5 no-scrollbar gap-2">
          {subjects.map((subject) => {
            const count = subject === 'All' ? bookmarks.length : subjectCounts.get(subject) ?? 0;
            return (
              <button
                key={subject}
                type="button"
                onClick={() => setSelectedSubject(subject)}
                aria-pressed={selectedSubject === subject}
                className={cn(
                  'min-h-[44px] whitespace-nowrap px-4 py-2 rounded-full text-xs sm:text-sm font-semibold transition-all duration-200 border flex items-center gap-1.5 active:scale-95 touch-manipulation cursor-pointer',
                  selectedSubject === subject
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm dark:shadow-none'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                )}
              >
                <span>{subject}</span>
                <span className="text-[11px] opacity-75 font-normal tabular-nums">({count})</span>
              </button>
            );
          })}
        </div>

        {/* Saved Question List */}
        {filteredBookmarks.length === 0 ? (
          <div className="text-center py-12 px-4 rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 max-w-lg mx-auto">
            <div className="w-12 h-12 rounded-full bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto mb-3">
              <Star className="w-6 h-6" aria-hidden="true" />
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
              No Saved Questions Match Current Filter
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-5 leading-relaxed">
              {deferredSearch.trim()
                ? `No saved questions matched "${deferredSearch.trim()}".`
                : selectedExam !== 'All' && selectedSubject !== 'All'
                ? `No saved questions found for ${selectedExam.toUpperCase()} under ${selectedSubject}.`
                : selectedExam !== 'All'
                ? 'No saved questions found matching your selected exam filter.'
                : `No saved questions found for ${selectedSubject}.`}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition-all active:scale-95 touch-manipulation cursor-pointer"
                >
                  Clear Search
                </button>
              )}
              {selectedExam !== 'All' && (
                <button
                  type="button"
                  onClick={() => setSelectedExam('All')}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition-all active:scale-95 touch-manipulation cursor-pointer"
                >
                  View All Exams
                </button>
              )}
              {selectedSubject !== 'All' && (
                <button
                  type="button"
                  onClick={() => setSelectedSubject('All')}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-all active:scale-95 touch-manipulation cursor-pointer"
                >
                  Clear Subject Filter
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  navigate(ROUTES.QUIZ.CONFIG, { state: { returnTo: ROUTES.QUIZ.BOOKMARKS } })
                }
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-all active:scale-95 touch-manipulation cursor-pointer"
              >
                Start Practice Quiz
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {visibleBookmarks.map((question, index) => {
              const presentation = resolveQuestionLanguagePresentation(question, languageMode);
              const parsedExplanation = parseExplanationPayload(question.explanation);
              const rawExplanation: unknown = question.explanation;
              const hasStaticExplanation =
                hasV4Explanation(question) ||
                Object.keys(parsedExplanation).length > 0 ||
                (typeof rawExplanation === 'string' && rawExplanation.trim().length > 0) ||
                Boolean(question.explanation_image_url);
              const isExplanationOpen = Boolean(expandedExplanations[question.id]);
              const passageToggleKey = presentation.activePassage
                ? `${question.id}::${presentation.activePassage.passageKey}`
                : '';
              const isPassageCollapsed = passageToggleKey
                ? !expandedPassages[passageToggleKey]
                : true;
              const rawExam =
                question.examName ||
                question.sourceInfo?.examName ||
                (question as any)?.properties?.examName;
              const matchedExam = rawExam
                ? CANONICAL_EXAMS.find((e) => matchesCanonicalExam(e, rawExam))
                : null;
              const difficulty = question.properties?.difficulty;
              const subjectLabel =
                (question.subject ?? question.classification?.subject) || 'General';
              const topicLabel = question.topic ?? question.classification?.topic;
              const explanationRegionId = `bookmark-explanation-${question.id}`;
              const isSoloLoading = launchingSoloId === question.id;

              return (
                <article
                  key={question.id}
                  data-testid={`saved-question-card-${question.id}`}
                  className="rounded-3xl p-4 sm:p-5 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs transition-shadow hover:shadow-md scroll-mb-28 space-y-3.5"
                >
                  {/* Card Meta Header */}
                  <header className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <span className="text-xs font-black px-2 py-0.5 rounded-lg bg-amber-500 text-black tabular-nums">
                        #{index + 1}
                      </span>
                      {matchedExam && (
                        <span
                          className={cn(
                            'text-[11px] font-bold px-2 py-0.5 rounded-full tracking-wider border',
                            matchedExam.badgeColor,
                            matchedExam.borderClass
                          )}
                        >
                          🎯 {matchedExam.shortCode}
                        </span>
                      )}
                      <span className="text-[11px] font-bold px-2.5 py-0.5 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 rounded-full border border-indigo-200/60 dark:border-indigo-800/60">
                        {subjectLabel}
                      </span>
                      {topicLabel && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {topicLabel}
                        </span>
                      )}
                      {difficulty && (
                        <span
                          className={cn(
                            'text-[11px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider',
                            difficulty === 'Easy'
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                              : difficulty === 'Medium'
                              ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                              : 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300'
                          )}
                        >
                          {difficulty}
                        </span>
                      )}
                      {presentation.englishExplanationCueLabel && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800/60">
                          <Languages className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>{presentation.englishExplanationCueLabel}</span>
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleRemoveBookmark(question)}
                      className="min-h-[44px] min-w-[44px] -mt-1.5 -mr-1.5 p-2 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl transition-all inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer shrink-0"
                      title="Remove Saved Question"
                      aria-label="Remove Saved Question"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </header>

                  {/* Optional Reading Comprehension Passage Panel (DEC-0074, DEC-0081) */}
                  {presentation.activePassage && (
                    <div>
                      <PassageReaderPanel
                        parsed={presentation.activePassage}
                        isCollapsed={isPassageCollapsed}
                        onToggleCollapse={() => {
                          triggerHaptic('selection');
                          setExpandedPassages((prev) => ({
                            ...prev,
                            [passageToggleKey]: isPassageCollapsed,
                          }));
                        }}
                        layoutVariant="inline-sticky"
                        collapsedStickyTopClass="top-16"
                      />
                      <PassageStemDivider />
                    </div>
                  )}

                  {/* Rich Bilingual Markdown + KaTeX Question Stem */}
                  <div className="space-y-2 selectable-text">
                    {presentation.showEnglishStem && (
                      <div className="text-slate-900 dark:text-slate-100 text-sm sm:text-base font-semibold leading-relaxed">
                        <MarkdownRenderer
                          content={formatQuestionText(presentation.englishStemText)}
                          className={
                            presentation.activePassage ? PASSAGE_STEM_MARKDOWN_CLASS : undefined
                          }
                        />
                      </div>
                    )}
                    {presentation.showHindiStem && (
                      <div
                        lang="hi"
                        className={cn(
                          'text-slate-800 dark:text-slate-200 leading-[1.72]',
                          presentation.showEnglishStem
                            ? 'text-[13px] sm:text-sm font-medium text-slate-700 dark:text-slate-300 border-l-2 border-indigo-300 dark:border-indigo-700 pl-3'
                            : 'text-sm sm:text-base font-semibold'
                        )}
                      >
                        <MarkdownRenderer
                          content={formatQuestionText(presentation.hindiStemText)}
                        />
                      </div>
                    )}
                  </div>

                  {/* Optional Question Diagram (Student Read-Only, DEC-0067) */}
                  {question.question_image_url && (
                    <div>
                      <AdminQuestionImage
                        questionId={question.id}
                        kind="question"
                        initialImageUrl={question.question_image_url}
                        showAdminUpload={false}
                      />
                    </div>
                  )}

                  {/* Rich Bilingual Markdown + KaTeX Options */}
                  <div className="space-y-2">
                    {(() => {
                      const optionKey = resolveQuestionOptionKeyV4(question);
                      return (question.options || []).map((opt, i) => {
                        const optHi = Array.isArray(question.options_hi)
                          ? question.options_hi[i]
                          : undefined;
                        const optDisplay = presentation.getOptionDisplay(opt, optHi);
                        const isCorrect =
                          !optionKey.isDeleted && optionKey.isAnswerCorrect(opt);

                        return (
                          <div
                            key={i}
                            className={cn(
                              'p-3 rounded-xl border text-xs sm:text-sm flex items-start gap-2.5 transition-colors',
                              isCorrect
                                ? 'bg-emerald-50/90 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-700/70 text-emerald-950 dark:text-emerald-100 font-medium'
                                : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-700/70 text-slate-700 dark:text-slate-200'
                            )}
                          >
                            <div
                              className={cn(
                                'w-6 h-6 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 mt-0.5',
                                isCorrect
                                  ? 'bg-emerald-500 text-white'
                                  : 'bg-slate-200/80 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                              )}
                            >
                              {String.fromCharCode(65 + i)}
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                            {optDisplay.showEnglishOption && (
                              <MarkdownRenderer
                                content={formatOptionText(opt)}
                                className="!text-current [&_p]:mb-0"
                              />
                            )}
                            {optDisplay.showHindiOption && optHi && (
                              <div
                                lang="hi"
                                className={cn(
                                  'leading-[1.65]',
                                  optDisplay.showEnglishOption && 'text-xs opacity-85'
                                )}
                              >
                                <MarkdownRenderer
                                  content={formatOptionText(optHi)}
                                  className="!text-current [&_p]:mb-0"
                                />
                              </div>
                            )}
                          </div>
                          {isCorrect && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300 shrink-0">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span className="hidden xs:inline sm:inline">Correct</span>
                            </span>
                          )}
                        </div>
                      );
                      });
                    })()}
                  </div>

                  {/* Collapsible Unified <QuizExplanation /> (DEC-0033) */}
                  <div className="border-t border-slate-100 dark:border-slate-800 pt-2">
                    <button
                      type="button"
                      aria-expanded={isExplanationOpen}
                      aria-controls={explanationRegionId}
                      data-testid={`bookmark-explanation-toggle-${question.id}`}
                      onClick={() => {
                        triggerHaptic('selection');
                        setExpandedExplanations((prev) => ({
                          ...prev,
                          [question.id]: !prev[question.id],
                        }));
                      }}
                      className="min-h-[44px] w-full flex items-center justify-between gap-2 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors cursor-pointer touch-manipulation"
                    >
                      <span className="inline-flex items-center gap-2">
                        <BookOpen
                          className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          {isExplanationOpen ? 'Hide Official Explanation' : 'Show Official Explanation'}
                        </span>
                      </span>
                      <ChevronDown
                        className={cn(
                          'w-4 h-4 text-slate-400 transition-transform duration-200 shrink-0',
                          isExplanationOpen && 'rotate-180'
                        )}
                        aria-hidden="true"
                      />
                    </button>

                    {isExplanationOpen && (
                      <div id={explanationRegionId} className="pt-1">
                        {hasStaticExplanation ? (
                          <QuizExplanation
                            question={question}
                            explanation={question.explanation}
                            languageMode={presentation.explanationLanguageMode}
                            questionId={question.id}
                            imageUrl={question.explanation_image_url}
                            showAdminUpload={false}
                            onImageClick={setZoomedDiagramUrl}
                          />
                        ) : (
                          <div className="mt-2 p-3.5 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                            No static explanation attached. Tap <strong>Ask AI Tutor</strong> below for a step-by-step walkthrough.
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Card Footer Actions */}
                  <footer className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setAiModalQuestion(question);
                        }}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60 text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 touch-manipulation cursor-pointer transition-all"
                      >
                        <MindFlowAiIcon variant="tutor" size="xs" />
                        <span>Ask AI Tutor</span>
                      </button>

                      <button
                        type="button"
                        disabled={isSoloLoading}
                        data-testid={`bookmark-practice-single-${question.id}`}
                        onClick={() => void handlePracticeSingleQuestion(question)}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200/80 dark:border-slate-700 text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 touch-manipulation cursor-pointer transition-all disabled:opacity-50"
                      >
                        {isSoloLoading ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                        ) : (
                          <Play className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 fill-current shrink-0" aria-hidden="true" />
                        )}
                        <span>Practice This Q</span>
                      </button>
                    </div>
                  </footer>
                </article>
              );
            })}

            {filteredBookmarks.length > visibleCount && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + BOOKMARKS_LOAD_STEP)}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-95 touch-manipulation cursor-pointer shadow-2xs"
                >
                  Load More ({filteredBookmarks.length - visibleCount} remaining)
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lifted Practice Saved Questions Mode Sheet */}
      <CreateQuizModeSheet
        isOpen={isPracticeSheetOpen}
        onClose={() => !isStartingPractice && setIsPracticeSheetOpen(false)}
        initialMode="learning"
        questionCount={practiceCount}
        totalMatchingCount={filteredBookmarks.length}
        quizName={practiceQuizName}
        onQuizNameChange={setPracticeQuizName}
        isStarting={isStartingPractice}
        onLaunch={handleLaunchSavedPractice}
      />

      {/* Lifted Single AI Tutor Dialog (DEC-0091 PERF-03) */}
      {aiModalQuestion && (
        <AiExplanationButton
          question={aiModalQuestion}
          languageMode={languageMode}
          open={Boolean(aiModalQuestion)}
          onOpenChange={(isOpen) => {
            if (!isOpen) setAiModalQuestion(null);
          }}
          hideTrigger
        />
      )}

      {/* Lifted Pinch-to-Zoom Diagram Dialog */}
      <PinchZoomDiagramDialog
        imageUrl={zoomedDiagramUrl}
        onClose={() => setZoomedDiagramUrl(null)}
        title="Question Diagram"
      />

      {/* Reset Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isResetDialogOpen}
        onClose={() => !isResetting && setIsResetDialogOpen(false)}
        onConfirm={handleConfirmReset}
        title="Reset All Saved Questions?"
        message="Are you sure you want to remove all saved questions? This action cannot be undone."
        confirmText="Reset All"
        cancelText="Cancel"
        confirmStyle="danger"
        isLoading={isResetting}
      />
    </div>
  );
};
