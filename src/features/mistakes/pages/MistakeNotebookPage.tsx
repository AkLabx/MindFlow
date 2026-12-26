import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { 
  Bookmark,
  RotateCcw, 
  Search, 
  CheckCircle2,
  Loader2,
  WifiOff,
  X
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { ROUTES } from '../../../config/routes';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';
import { resolveSafeReturnPath } from '@/hooks/useHardwareBackButton';
import {
  MASTERY_CACHE_UPDATED_EVENT,
  isStrictCanonicalPracticeSubject,
  masteryService,
  type UserQuestionMasteryRecord,
  type MasterySummary,
} from '../../quiz/services/masteryService';
import {
  buildTaxonomySortMaps,
  sortSubjectsByTaxonomyOrder,
} from '../../quiz/services/questionTaxonomyService';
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
  const [isOfflineSnapshot, setIsOfflineSnapshot] = useState(false);
  const [summary, setSummary] = useState<MasterySummary | null>(null);
  const [allQuestions, setAllQuestions] = useState<UserQuestionMasteryRecord[]>([]);
  const loadSeqRef = useRef(0);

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
    const returnTo = resolveSafeReturnPath(location.state);
    navigate(returnTo ?? ROUTES.DASHBOARD);
  };

  // 2-Phase 0ms offline-first hydration + background sync (race-guarded)
  const loadMasteryData = useCallback(async (isManualRefresh = false) => {
    if (!user?.id) return;
    const seq = ++loadSeqRef.current;
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    setIsOfflineSnapshot(isOffline);

    if (isManualRefresh) setIsRefreshing(true);
    else setIsLoading(true);

    try {
      // PHASE 1: 0ms local read from MindFlowDB cache enriched with local question payloads
      if (!isManualRefresh && typeof masteryService.getCachedMasteryWithLocalQuestions === 'function') {
        const cached = await masteryService
          .getCachedMasteryWithLocalQuestions(user.id, { tier: 'all', limit: 300 })
          .catch(() => [] as UserQuestionMasteryRecord[]);
        if (loadSeqRef.current !== seq) return;
        if (cached.length > 0) {
          setAllQuestions(cached);
          if (typeof masteryService.buildSummaryFromRecords === 'function') {
            setSummary(masteryService.buildSummaryFromRecords(cached));
          }
          setIsLoading(false);
        }
      }

      if (isOffline) {
        if (loadSeqRef.current === seq) {
          setSummary((prev) =>
            prev ??
            (typeof masteryService.buildSummaryFromRecords === 'function'
              ? masteryService.buildSummaryFromRecords([])
              : {
                  criticalCount: 0,
                  repeatedCount: 0,
                  slipsCount: 0,
                  unverifiedCount: 0,
                  familiarCount: 0,
                  masteredCount: 0,
                  totalTracked: 0,
                  overallVulnerabilityScore: 0,
                  subjectBreakdown: {},
                })
          );
          if (isManualRefresh) {
            showToast({ variant: 'info', message: 'Offline mode: showing cached mistakes.' });
          }
        }
        return;
      }

      // PHASE 2: Remote fetch (up to 300 rows) + background cache refresh
      const [sum, records] = await Promise.all([
        masteryService.getMasterySummary(),
        masteryService.getMasteryQuestions({ tier: 'all', limit: 300 }),
      ]);
      if (loadSeqRef.current !== seq) return;

      setSummary(sum);
      setAllQuestions(records);
      setIsOfflineSnapshot(false);

      if (typeof masteryService.syncMasteryRecords === 'function') {
        void masteryService.syncMasteryRecords(user.id, { forceRefresh: isManualRefresh });
      }

      if (isManualRefresh) {
        showToast({ variant: 'success', message: 'Mastery notebook updated!' });
      }
    } catch (err: any) {
      if (loadSeqRef.current !== seq) return;
      console.error('[MistakeNotebookPage] Error loading data:', err);
      showToast({ variant: 'error', message: 'Failed to load mistake notebook' });
    } finally {
      if (loadSeqRef.current === seq) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [showToast, user?.id]);

  useEffect(() => {
    if (user?.id) {
      void loadMasteryData(false);
    }
  }, [user?.id, loadMasteryData]);

  useEffect(() => {
    if (typeof window === 'undefined' || !user?.id) return;
    const handleMasteryUpdated = () => {
      void masteryService
        .getCachedMasteryWithLocalQuestions?.(user.id, { tier: 'all', limit: 300 })
        ?.then((cached) => {
          if (cached && cached.length > 0) {
            setAllQuestions(cached);
            if (typeof masteryService.buildSummaryFromRecords === 'function') {
              setSummary(masteryService.buildSummaryFromRecords(cached));
            }
          }
        })
        ?.catch(() => {});
    };
    window.addEventListener(MASTERY_CACHE_UPDATED_EVENT, handleMasteryUpdated);
    return () => {
      window.removeEventListener(MASTERY_CACHE_UPDATED_EVENT, handleMasteryUpdated);
    };
  }, [user?.id]);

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

  // Collect canonical 15-subject taxonomy chips ordered by syllabus `sort_order` (DEC-0078)
  const taxonomySortMaps = useMemo(() => buildTaxonomySortMaps(), []);
  const availableSubjects = useMemo(() => {
    const subs = new Set<string>();
    if (summary?.subjectBreakdown) {
      Object.keys(summary.subjectBreakdown).forEach((s) => {
        const canonical = isStrictCanonicalPracticeSubject(s);
        if (canonical) subs.add(canonical);
      });
    }
    allQuestions.forEach((q) => {
      const canonical = isStrictCanonicalPracticeSubject(
        q.subject || q.question?.subject || q.question?.classification?.subject
      );
      if (canonical) subs.add(canonical);
    });
    return sortSubjectsByTaxonomyOrder(Array.from(subs), taxonomySortMaps);
  }, [summary, allQuestions, taxonomySortMaps]);

  const activeExamMeta = useMemo(
    () => (selectedExam !== 'all' ? CANONICAL_EXAMS.find((e) => e.id === selectedExam) ?? null : null),
    [selectedExam]
  );

  // Drill pool scoped strictly to selected Exam + Subject (ignoring active tier tab & search)
  const examAndSubjectQuestions = useMemo(() => {
    return allQuestions.filter((q) => {
      if (selectedExam !== 'all') {
        const rawExam = q.question?.examName || q.question?.sourceInfo?.examName || (q.question as any)?.properties?.examName;
        if (!activeExamMeta || !matchesCanonicalExam(activeExamMeta, rawExam)) {
          return false;
        }
      }
      if (selectedSubject !== 'all') {
        const canonical = isStrictCanonicalPracticeSubject(
          q.subject || q.question?.subject || q.question?.classification?.subject
        );
        if (canonical !== selectedSubject) return false;
      }
      return true;
    });
  }, [allQuestions, selectedExam, selectedSubject, activeExamMeta]);

  // Client-side filtering for fast, responsive card list switching
  const filteredQuestions = useMemo(() => {
    return examAndSubjectQuestions.filter((q) => {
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

      // 2. Saved bookmark filtering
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
  }, [examAndSubjectQuestions, activeTier, onlySaved, savedIdSet, searchQuery]);

  // Handle Practice Solo (instant 1-Question drill in Learning Mode)
  const handlePracticeSolo = async (record: UserQuestionMasteryRecord) => {
    if (!record.question) return;

    const canonicalSubj = isStrictCanonicalPracticeSubject(
      record.subject || record.question.subject || record.question.classification?.subject
    );

    try {
      const { quizId, error } = await masteryService.startMasteryRevisionDrill(
        [record.question],
        canonicalSubj ? `Single Drill: ${canonicalSubj} Revision` : 'Single Mistake Revision',
        {
          mode: 'learning',
          examNames: activeExamMeta?.dbExamNames,
        }
      );

      if (error || !quizId) {
        showToast({ variant: 'error', message: error || 'Failed to start practice session' });
        return;
      }

      navigate(ROUTES.QUIZ.SESSION.learning(quizId));
    } catch {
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
    <div className="min-h-screen w-full overflow-x-clip bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]">
      <DedicatedPageHeader
        title="Mistake Notebook & Mastery"
        subtitle="Cognitive Error Revision & Spaced Memory Panacea"
        onBack={handleBack}
        backLabel="Back to Dashboard"
        maxWidthClass="max-w-6xl"
        rightActions={
          <button
            type="button"
            onClick={() => loadMasteryData(true)}
            disabled={isRefreshing || isLoading}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors disabled:opacity-50 active:scale-95 touch-manipulation cursor-pointer"
            title="Sync & Recalculate Mastery"
            aria-label="Refresh mistake notebook"
          >
            <RotateCcw className={cn("w-3.5 h-3.5", (isRefreshing || isLoading) && "animate-spin")} aria-hidden="true" />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        }
      />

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
            {isOfflineSnapshot && (
              <div className="mb-4 flex items-center justify-end">
                <span
                  data-testid="mistake-offline-pill"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70"
                >
                  <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Offline Snapshot</span>
                </span>
              </div>
            )}

            {/* Cognitive Summary Deck */}
            {summary && (
              <CognitiveSummaryDeck
                summary={summary}
                activeFilter={activeTier}
                onFilterChange={setActiveTier}
              />
            )}

            {/* Instant Retention Drills Bar (scoped to Exam + Subject, independent of active tier tab) */}
            <MasteryDrillBar
              questions={examAndSubjectQuestions}
              activeSubject={selectedSubject}
              activeExamLabel={activeExamMeta?.shortCode}
              activeExamDbNames={activeExamMeta?.dbExamNames}
              isOffline={isOfflineSnapshot}
            />

            {/* Controls Bar: Search & Subject Filter Chips */}
            <div className="space-y-3 mb-6">
              {/* Search Bar */}
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  id="mistake-notebook-search"
                  name="mistakeSearch"
                  type="search"
                  aria-label="Search mistakes, topics, or takeaways"
                  autoComplete="off"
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
                      type="button"
                      onClick={() => setSelectedExam('all')}
                      className="min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors shadow-sm active:scale-95 touch-manipulation cursor-pointer"
                    >
                      View All Exams
                    </button>
                  )}
                  {selectedSubject !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setSelectedSubject('all')}
                      className="min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors active:scale-95 touch-manipulation cursor-pointer"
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
