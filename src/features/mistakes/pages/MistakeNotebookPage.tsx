import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  ArrowLeft, 
  Bookmark,
  RotateCcw, 
  Search, 
  CheckCircle2,
  Loader2,
  X
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ROUTES } from '../../../config/routes';
import { masteryService, UserQuestionMasteryRecord, MasterySummary } from '../../quiz/services/masteryService';
import { useBookmarkStore } from '../../quiz/stores/useBookmarkStore';
import type { Question } from '../../quiz/types';
import { db } from '../../../lib/db';
import { supabase } from '../../../lib/supabase';
import { syncService } from '../../../lib/syncService';
import { triggerHaptic } from '@/lib/haptics';
import { ActiveTierFilter } from '../types';
import { CognitiveSummaryDeck } from '../components/CognitiveSummaryDeck';
import { MasteryDrillBar } from '../components/MasteryDrillBar';
import { MistakeQuestionCard } from '../components/MistakeQuestionCard';
import { useNotificationStore } from '../../../stores/useNotificationStore';
import { useAuth } from '../../auth';
import { cn } from '../../../utils/cn';
import { useExamContextStore } from '@/stores/useExamContextStore';
import { CANONICAL_EXAMS, matchesCanonicalExam } from '@/features/dashboard';

export const MistakeNotebookPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const showToast = useNotificationStore((s) => s.showToast);
  const { user } = useAuth();

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [summary, setSummary] = useState<MasterySummary | null>(null);
  const [allQuestions, setAllQuestions] = useState<UserQuestionMasteryRecord[]>([]);

  // Filters
  const activeExamId = useExamContextStore((s) => s.activeExamId);
  const [activeTier, setActiveTier] = useState<ActiveTierFilter>('all_mistakes');
  const [selectedExam, setSelectedExam] = useState<string>('all');
  const [hasInitializedExam, setHasInitializedExam] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState<string>('all');
  const [onlySaved, setOnlySaved] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const bookmarks = useBookmarkStore((s) => s.bookmarks);
  const toggleBookmark = useBookmarkStore((s) => s.toggleBookmark);
  const loadBookmarks = useBookmarkStore((s) => s.loadBookmarks);

  useEffect(() => {
    let cancelled = false;
    const hydrateBookmarks = async () => {
      const idSet = new Set<string>();
      try {
        const localBookmarks = (await db.getAllBookmarks?.()) ?? [];
        for (const b of localBookmarks) {
          if (b?.id) idSet.add(b.id);
          if (b?.v1_id) idSet.add(b.v1_id);
        }
      } catch {
        // Ignore IDB errors
      }

      if (
        user?.id &&
        (typeof navigator === 'undefined' || navigator.onLine !== false) &&
        typeof (supabase as { from?: unknown })?.from === 'function'
      ) {
        try {
          const { data: rows } = await supabase
            .from('user_bookmarks')
            .select('question_id')
            .eq('user_id', user.id);
          if (Array.isArray(rows)) {
            for (const row of rows) {
              if (row?.question_id) idSet.add(String(row.question_id));
            }
          }
        } catch {
          // Offline or mocked environment
        }
      }

      if (!cancelled && idSet.size > 0) {
        const merged = new Set<string>([...useBookmarkStore.getState().bookmarks, ...idSet]);
        loadBookmarks(Array.from(merged));
      }
    };

    void hydrateBookmarks();
    return () => {
      cancelled = true;
    };
  }, [loadBookmarks, user?.id]);

  const savedIdSet = useMemo(() => new Set(bookmarks), [bookmarks]);
  const handleToggleMistakeBookmark = useCallback(
    (question: Question) => {
      const wasSaved =
        savedIdSet.has(question.id) || (Boolean(question.v1_id) && savedIdSet.has(question.v1_id!));
      triggerHaptic('light');
      toggleBookmark(question);
      if (
        wasSaved &&
        user?.id &&
        (typeof navigator === 'undefined' || navigator.onLine !== false) &&
        typeof syncService?.removeBookmark === 'function'
      ) {
        syncService.removeBookmark(user.id, question.id, question.v1_id).catch(() => {});
      }
      showToast({
        variant: 'success',
        title: wasSaved ? 'Removed from Saved' : 'Question Saved',
        message: wasSaved
          ? 'Removed from your Saved Questions list.'
          : 'Added to Saved Questions for quick revision.',
        duration: 2000,
      });
    },
    [savedIdSet, showToast, toggleBookmark, user?.id]
  );

  const handleBack = () => {
    const returnTo = (location.state as any)?.returnTo || (location.state as any)?.from;
    if (returnTo && typeof returnTo === 'string') {
      navigate(returnTo);
    } else {
      navigate(ROUTES.DASHBOARD);
    }
  };

  // Initial Load
  const loadMasteryData = async (isManualRefresh = false) => {
    if (isManualRefresh) setIsRefreshing(true);
    else setIsLoading(true);

    try {
      // 1. Fetch summary
      const sum = await masteryService.getMasterySummary();
      setSummary(sum);

      // 2. Fetch all mastery questions
      const records = await masteryService.getMasteryQuestions({
        tier: 'all',
        limit: 50
      });
      setAllQuestions(records);

      if (isManualRefresh) {
        showToast({ variant: 'success', message: 'Mastery notebook updated!' });
      }
    } catch (err: any) {
      console.error('[MistakeNotebookPage] Error loading data:', err);
      showToast({ variant: 'error', message: 'Failed to load mistake notebook' });
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    if (user) {
      loadMasteryData();
    }
  }, [user]);

  // Collect available canonical exams from questions
  const availableExams = useMemo(() => {
    const examMap = new Map<string, { id: string; name: string; count: number }>();
    allQuestions.forEach((q) => {
      const rawExam = q.question?.examName || q.question?.sourceInfo?.examName || (q.question as any)?.properties?.examName;
      if (rawExam) {
        for (const exam of CANONICAL_EXAMS) {
          if (matchesCanonicalExam(exam, rawExam)) {
            const current = examMap.get(exam.id) || { id: exam.id, name: exam.shortCode, count: 0 };
            current.count += 1;
            examMap.set(exam.id, current);
            break;
          }
        }
      }
    });
    return Array.from(examMap.values());
  }, [allQuestions]);

  useEffect(() => {
    if (!hasInitializedExam && availableExams.length > 0) {
      setHasInitializedExam(true);
      if (activeExamId && availableExams.some((e) => e.id === activeExamId)) {
        setSelectedExam(activeExamId);
      }
    }
  }, [availableExams, activeExamId, hasInitializedExam]);

  // Collect available subjects from questions & summary
  const availableSubjects = useMemo(() => {
    const subs = new Set<string>();
    if (summary?.subjectBreakdown) {
      Object.keys(summary.subjectBreakdown).forEach((s) => subs.add(s));
    }
    allQuestions.forEach((q) => {
      if (q.subject) subs.add(q.subject);
    });
    return Array.from(subs).filter(Boolean).sort();
  }, [summary, allQuestions]);

  // Client-side filtering for fast, responsive switching
  const filteredQuestions = useMemo(() => {
    return allQuestions.filter((q) => {
      // 1. Tier filtering
      if (activeTier === 'all_mistakes') {
        const isMistake = ['CRITICAL_ERROR', 'REPEATED_ERROR', 'FRESH_SLIP'].includes(q.mastery_tier);
        if (!isMistake) return false;
      } else if (activeTier === 'critical' && q.mastery_tier !== 'CRITICAL_ERROR') {
        return false;
      } else if (activeTier === 'repeated' && q.mastery_tier !== 'REPEATED_ERROR') {
        return false;
      } else if (activeTier === 'slips' && q.mastery_tier !== 'FRESH_SLIP') {
        return false;
      } else if (activeTier === 'unverified' && q.mastery_tier !== 'UNVERIFIED_GUESS') {
        return false;
      } else if (activeTier === 'mastered' && q.mastery_tier !== 'MASTERED') {
        return false;
      }

      // 1.5. Exam filtering
      if (selectedExam !== 'all') {
        const rawExam = q.question?.examName || q.question?.sourceInfo?.examName || (q.question as any)?.properties?.examName;
        const targetExam = CANONICAL_EXAMS.find((e) => e.id === selectedExam);
        if (!targetExam || !matchesCanonicalExam(targetExam, rawExam)) {
          return false;
        }
      }

      // 2. Subject filtering
      if (selectedSubject !== 'all' && q.subject !== selectedSubject) {
        return false;
      }

      // 2.5 Saved bookmark filtering
      if (onlySaved) {
        const isSaved =
          savedIdSet.has(q.question_id) ||
          (q.question?.id ? savedIdSet.has(q.question.id) : false) ||
          (q.question?.v1_id ? savedIdSet.has(q.question.v1_id) : false);
        if (!isSaved) return false;
      }

      // 3. Search query
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchQ = q.question?.question?.toLowerCase().includes(query) || false;
        const matchQHi = q.question?.question_hi?.toLowerCase().includes(query) || false;
        const matchNote = q.user_note?.toLowerCase().includes(query) || false;
        const matchTopic = q.topic?.toLowerCase().includes(query) || false;
        if (!matchQ && !matchQHi && !matchNote && !matchTopic) return false;
      }

      return true;
    });
  }, [allQuestions, activeTier, selectedExam, selectedSubject, onlySaved, savedIdSet, searchQuery]);

  // Handle Practice Solo (1-Question drill)
  const handlePracticeSolo = async (record: UserQuestionMasteryRecord) => {
    if (!record.question) return;

    try {
      const { quizId, error } = await masteryService.startMasteryRevisionDrill(
        [record.question],
        `Single Drill: ${record.subject || 'Question'} Revision`
      );

      if (error || !quizId) {
        showToast({ variant: 'error', message: error || 'Failed to start practice session' });
        return;
      }

      navigate(ROUTES.QUIZ.SESSION.learning(quizId));
    } catch (err: any) {
      showToast({ variant: 'error', message: 'Could not launch quiz' });
    }
  };

  const handleStatusChange = (questionId: string, newTier: string) => {
    setAllQuestions((prev) =>
      prev.map((q) =>
        q.question_id === questionId ? { ...q, mastery_tier: newTier as any, vulnerability_index: 0 } : q
      )
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20">
      {/* Sticky Top Header */}
      <div className="sticky top-0 z-30 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleBack}
              className="min-h-[44px] min-w-[44px] p-2 -ml-2 rounded-xl text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center transition-colors active:scale-95 touch-manipulation cursor-pointer"
              title="Return to Dashboard"
              aria-label="Back"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white leading-tight flex items-center gap-2">
                <span>Mistake Notebook & Mastery</span>
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Cognitive Error Revision & Spaced Memory Panacea
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadMasteryData(true)}
              disabled={isRefreshing || isLoading}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors disabled:opacity-50 active:scale-95 touch-manipulation cursor-pointer"
              title="Sync & Recalculate Mastery"
              aria-label="Refresh mistake notebook"
            >
              <RotateCcw className={cn("w-3.5 h-3.5", (isRefreshing || isLoading) && "animate-spin")} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6">
        {isLoading && !summary ? (
          <div className="py-24 flex flex-col items-center justify-center text-center">
            <Loader2 className="w-10 h-10 animate-spin text-indigo-500 mb-3" />
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-400">
              Analyzing cognitive memory & mistake vulnerability...
            </p>
          </div>
        ) : (
          <>
            {/* Cognitive Summary Deck */}
            {summary && (
              <CognitiveSummaryDeck
                summary={summary}
                activeFilter={activeTier}
                onFilterChange={setActiveTier}
              />
            )}

            {/* Instant Retention Drills Bar */}
            <MasteryDrillBar
              questions={filteredQuestions}
              activeSubject={selectedSubject}
            />

            {/* Controls Bar: Search & Subject Filter Chips */}
            <div className="space-y-3 mb-6">
              {/* Search Bar */}
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search questions, topics, or your concept takeaways..."
                  className="w-full min-h-[44px] pl-10 pr-11 py-2.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs sm:text-sm text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 shadow-sm"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear mistake search"
                    onClick={() => setSearchQuery('')}
                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center absolute right-0 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Exam Chips Horizontal Scroll */}
              {availableExams.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 pl-1 shrink-0">
                    Exam:
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedExam('all')}
                    className={cn(
                      "min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-all border cursor-pointer",
                      selectedExam === 'all'
                        ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent shadow-sm"
                        : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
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
                        className={cn(
                          "min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-all border flex items-center gap-1 cursor-pointer",
                          selectedExam === exam.id
                            ? "bg-indigo-600 text-white border-transparent shadow-sm"
                            : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
                        )}
                      >
                        <span>{isUserTarget ? '🎯' : '📄'}</span>
                        <span>{exam.name}</span>
                        <span className="text-[10px] opacity-75 font-normal">({exam.count})</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Subject & Saved Chips Horizontal Scroll */}
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
                <button
                  type="button"
                  aria-pressed={onlySaved}
                  onClick={() => {
                    triggerHaptic('light');
                    setOnlySaved((prev) => !prev);
                  }}
                  data-testid="mistake-saved-filter-btn"
                  className={cn(
                    "min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-all border inline-flex items-center gap-1.5 active:scale-95 touch-manipulation cursor-pointer",
                    onlySaved
                      ? "bg-amber-500 text-white border-amber-500 shadow-sm"
                      : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:border-amber-400"
                  )}
                >
                  <Bookmark className={cn("w-3.5 h-3.5", onlySaved && "fill-current")} aria-hidden="true" />
                  <span>Saved</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSubject('all')}
                  className={cn(
                    "min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-all border cursor-pointer",
                    selectedSubject === 'all'
                      ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent shadow-sm"
                      : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
                  )}
                >
                  All Subjects
                </button>
                {availableSubjects.map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setSelectedSubject(sub)}
                    className={cn(
                      "min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 transition-all border cursor-pointer",
                      selectedSubject === sub
                        ? "bg-indigo-600 text-white border-transparent shadow-sm"
                        : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800"
                    )}
                  >
                    {sub}
                  </button>
                ))}
              </div>
            </div>

            {/* Question List Header */}
            <div className="flex items-center justify-between mb-4">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Showing {filteredQuestions.length} Questions
              </div>
            </div>

            {/* Feed of Question Cards */}
            {filteredQuestions.length > 0 ? (
              <div className="space-y-4">
                {filteredQuestions.map((record, idx) => (
                  <div key={record.id || record.question_id} className="cv-card-mistake">
                    <MistakeQuestionCard
                      record={record}
                      displayIndex={idx + 1}
                      onStatusChange={handleStatusChange}
                      onPracticeSolo={handlePracticeSolo}
                      onToggleBookmark={handleToggleMistakeBookmark}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-12 rounded-3xl border border-dashed border-slate-200 dark:border-slate-800 bg-white/50 dark:bg-slate-900/50 text-center flex flex-col items-center justify-center">
                <div className="w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-3">
                  <CheckCircle2 className="w-7 h-7" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white mb-1">
                  No Questions in this Filter
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mb-4 leading-relaxed">
                  {selectedExam !== 'all' && selectedSubject !== 'all'
                    ? `No mistake questions found for selected exam under ${selectedSubject}.`
                    : selectedExam !== 'all'
                    ? `No mistake questions found matching your selected exam filter.`
                    : activeTier === 'all_mistakes'
                    ? "Great job! You don't have any pending errors in this filter."
                    : `No questions found under the '${activeTier}' category.`}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {selectedExam !== 'all' && (
                    <button
                      onClick={() => setSelectedExam('all')}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors shadow-sm"
                    >
                      View All Exams
                    </button>
                  )}
                  {selectedSubject !== 'all' && (
                    <button
                      onClick={() => setSelectedSubject('all')}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors"
                    >
                      Clear Subject Filter
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTier('all_mistakes');
                      setSelectedExam('all');
                      setSelectedSubject('all');
                      setOnlySaved(false);
                      setSearchQuery('');
                    }}
                    className="min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-semibold border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors cursor-pointer"
                  >
                    Reset All Filters
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
