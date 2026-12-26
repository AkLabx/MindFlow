import React, { useMemo, useRef, useState } from 'react';
import {
  usePerformanceAnalytics,
  type LifetimeSessionEntry,
  type ModeSliceMetrics,
  type ProgressModeFilter,
  type SubjectPerformanceStat,
  type WeakTopicRecommendation,
} from '../hooks/usePerformanceAnalytics';
import { ErrorState } from '../../../components/ui/ErrorState/ErrorState';
import {
  BarChart2,
  TrendingUp,
  TrendingDown,
  Minus,
  CheckCircle2,
  Target,
  Clock,
  Flame,
  Trash2,
  Play,
  ArrowUpRight,
  Layers,
  Award,
  WifiOff,
  Sparkles,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../../components/Button/Button';
import { Card } from '../../../components/ui/Card';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { cn } from '../../../utils/cn';
import { SynapticLoader } from '../../../components/ui/SynapticLoader';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { CreateQuizModeSheet } from './ui/CreateQuizModeSheet';
import {
  isStrictCanonicalPracticeSubject,
  masteryService,
} from '../services/masteryService';
import type { Question } from '../types';
import type { CustomQuizTimerConfig } from '../utils/customQuizTimer';
import { useAuth } from '@/features/auth';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { resolveSafeReturnPath } from '@/hooks/useHardwareBackButton';
import { ROUTES } from '@/config/routes';
import { triggerHaptic } from '@/lib/haptics';
import { useExamContextStore } from '@/stores/useExamContextStore';
import { CANONICAL_EXAMS } from '@/features/dashboard';
import { telemetry } from '@/lib/telemetry';

const INITIAL_RECENT_SESSIONS = 8;
const ADAPTIVE_DRILL_SIZES = [10, 15, 25] as const;
type AdaptiveDrillSize = (typeof ADAPTIVE_DRILL_SIZES)[number];

interface PendingWeakDrillState {
  subject: string;
  topic?: string;
  questions: Question[];
  mistakeCount: number;
  topUpCount: number;
  isOfflineFallback: boolean;
  isLoadingPool: boolean;
}

const MODE_TABS: Array<{ id: ProgressModeFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'mock', label: 'Mock' },
  { id: 'learning', label: 'Learning' },
];

function canPracticeSubject(subject?: string | null): boolean {
  return Boolean(isStrictCanonicalPracticeSubject(subject));
}

function formatDurationDisplay(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : 0;
  if (safe <= 0) return '0m';
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  if (m > 0) return s >= 30 && m < 10 ? `${m}m ${s}s` : `${m}m`;
  return `${s}s`;
}

export const PerformanceAnalytics: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { showToast } = useNotificationStore();
  const activeExamId = useExamContextStore((s) => s.activeExamId);
  const activeExam = useMemo(
    () => CANONICAL_EXAMS.find((e) => e.id === activeExamId) ?? CANONICAL_EXAMS[0],
    [activeExamId]
  );

  const [activeMode, setActiveMode] = useState<ProgressModeFilter>('all');
  const [visibleSessionsCount, setVisibleSessionsCount] = useState<number>(INITIAL_RECENT_SESSIONS);
  const [selectedTrendIdx, setSelectedTrendIdx] = useState<number | null>(null);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);

  const [drillSize, setDrillSize] = useState<AdaptiveDrillSize>(15);
  const [pendingWeakDrill, setPendingWeakDrill] = useState<PendingWeakDrillState | null>(null);
  const [draftDrillName, setDraftDrillName] = useState('');
  const [isStartingWeakDrill, setIsStartingWeakDrill] = useState(false);
  const drillPrepSeqRef = useRef(0);

  const {
    data: metrics,
    isLoading,
    isError,
    error,
    refetch,
    resetMutation,
  } = usePerformanceAnalytics();

  const isLegacyAnalyticsRoute = location.pathname === ROUTES.QUIZ.ANALYTICS;
  const currentRoutePath = isLegacyAnalyticsRoute ? ROUTES.QUIZ.ANALYTICS : ROUTES.PROGRESS;

  const handleBack = () => {
    triggerHaptic('light');
    const target = resolveSafeReturnPath(location.state) ?? ROUTES.DASHBOARD;
    navigate(target, { replace: true });
  };

  const handleConfirmResetAnalytics = async () => {
    try {
      await resetMutation.mutateAsync();
      setIsResetConfirmOpen(false);
      triggerHaptic('medium');
      showToast({
        variant: 'success',
        title: 'Analytics Reset',
        message: 'Analytics reset successfully.',
      });
    } catch (err: any) {
      console.error('Failed to reset analytics:', err);
      showToast({
        variant: 'error',
        title: 'Reset Failed',
        message: err?.message || 'Failed to reset analytics. Please try again.',
      });
    }
  };

  // Backwards-compatible fallback when `by_mode` is omitted (e.g., unit-test mocks)
  const fallbackAllSlice: ModeSliceMetrics = useMemo(() => {
    const totalCorrect = metrics?.total_correct ?? 0;
    const totalIncorrect = metrics?.total_incorrect ?? 0;
    const totalSkipped =
      metrics?.total_skipped ??
      Math.max(0, (metrics?.total_questions ?? 0) - (totalCorrect + totalIncorrect));
    const totalAttempted = metrics?.total_attempted ?? totalCorrect + totalIncorrect;
    const subjectStats = metrics?.subject_stats ?? {};
    const derivedWeak: WeakTopicRecommendation[] =
      metrics?.weak_topics ??
      Object.entries(subjectStats)
        .map(([subject, st]) => {
          const att = st.attempted || st.correct + st.incorrect;
          const acc = att > 0 ? Math.round((st.correct / att) * 100) : 0;
          return {
            key: `subject:${subject}`,
            subject,
            attempted: att,
            correct: st.correct,
            incorrect: st.incorrect,
            accuracy: acc,
          };
        })
        .filter((w) => w.attempted > 0 && canPracticeSubject(w.subject) && (w.accuracy < 80 || w.incorrect > 0))
        .sort((a, b) => a.accuracy - b.accuracy || b.incorrect - a.incorrect)
        .slice(0, 4);

    return {
      total_quizzes: metrics?.total_quizzes ?? 0,
      custom_quizzes_count: metrics?.custom_quizzes_count ?? metrics?.total_quizzes ?? 0,
      prepared_mocks_count: metrics?.prepared_mocks_count ?? 0,
      total_correct: totalCorrect,
      total_incorrect: totalIncorrect,
      total_skipped: totalSkipped,
      total_attempted: totalAttempted,
      total_time_spent: metrics?.total_time_spent ?? 0,
      total_questions: metrics?.total_questions ?? totalAttempted + totalSkipped,
      average_accuracy: metrics?.average_accuracy ? Math.round(metrics.average_accuracy) : 0,
      subject_stats: subjectStats,
      accuracy_trend: metrics?.accuracy_trend ?? [],
      recent_sessions: metrics?.recent_sessions ?? [],
      weak_topics: derivedWeak,
    };
  }, [metrics]);

  const activeSlice: ModeSliceMetrics = useMemo(() => {
    if (metrics?.by_mode && metrics.by_mode[activeMode]) {
      return metrics.by_mode[activeMode];
    }
    return fallbackAllSlice;
  }, [metrics?.by_mode, activeMode, fallbackAllSlice]);

  const overallTotalSessions = metrics?.total_quizzes ?? 0;
  const customQuizzesCount = metrics?.custom_quizzes_count ?? overallTotalSessions;
  const preparedMocksCount = metrics?.prepared_mocks_count ?? 0;

  const currentStreakDays = metrics?.current_streak_days ?? 0;
  const bestStreakDays = metrics?.best_streak_days ?? 0;
  const studiedToday = Boolean(metrics?.studied_today);
  const activeDaysLast7 = metrics?.active_days_last_7 ?? [];
  const isOfflineSnapshot =
    metrics?.source === 'cache' &&
    typeof navigator !== 'undefined' &&
    navigator.onLine === false;

  const subjectEntries = useMemo(
    () =>
      Object.entries(activeSlice.subject_stats).sort((a, b) => {
        const attA = a[1].attempted || a[1].correct + a[1].incorrect;
        const attB = b[1].attempted || b[1].correct + b[1].incorrect;
        const accA = attA > 0 ? a[1].correct / attA : 1;
        const accB = attB > 0 ? b[1].correct / attB : 1;
        return accA - accB || attB - attA;
      }),
    [activeSlice.subject_stats]
  );

  const practiceableWeakTopics = useMemo(
    () => activeSlice.weak_topics.filter((w) => canPracticeSubject(w.subject)),
    [activeSlice.weak_topics]
  );

  // Accuracy Trend Delta (recent half vs earlier half when >= 4 sessions)
  const trendDelta = useMemo(() => {
    const pts = activeSlice.accuracy_trend;
    if (pts.length < 4) return null;
    const mid = Math.floor(pts.length / 2);
    const earlierAvg = pts.slice(0, mid).reduce((s, p) => s + p.accuracy, 0) / mid;
    const recentAvg =
      pts.slice(mid).reduce((s, p) => s + p.accuracy, 0) / (pts.length - mid);
    return Math.round(recentAvg - earlierAvg);
  }, [activeSlice.accuracy_trend]);

  const handlePracticeWeakTarget = async (rawSubject: string, topic?: string) => {
    const canonicalSubject = isStrictCanonicalPracticeSubject(rawSubject);
    if (!canonicalSubject) {
      showToast({
        variant: 'info',
        title: 'Mixed Subject Bucket',
        message: 'Practice individual subjects below to launch a canonical adaptive drill.',
      });
      return;
    }

    const seq = ++drillPrepSeqRef.current;
    triggerHaptic('medium');

    const label = topic ? `${topic} (${canonicalSubject})` : canonicalSubject;
    const baseName = `${activeExam.shortCode} Drill: ${label}`;
    setDraftDrillName(`${baseName} (${drillSize} Qs)`);

    // 1. 0ms offline-first cached mistake pool so the sheet opens instantaneously
    const cachedMistakes = await masteryService
      .getCachedMasteryWithLocalQuestions?.(user?.id ?? null, {
        tier: 'all_mistakes',
        subject: canonicalSubject,
        limit: 200,
      })
      ?.catch(() => []) ?? [];
    if (drillPrepSeqRef.current !== seq) return;

    const topicLower = topic?.trim().toLowerCase() || '';
    const immediateQuestions: Question[] = [];
    const seen = new Set<string>();
    for (const rec of cachedMistakes) {
      if (immediateQuestions.length >= drillSize) break;
      const q = rec.question;
      if (!q?.id || !Array.isArray(q.options) || q.options.length === 0 || seen.has(q.id)) continue;
      if (topicLower) {
        const recTopic = (rec.topic || q.topic || q.classification?.topic || '').trim().toLowerCase();
        if (recTopic !== topicLower) continue;
      }
      seen.add(q.id);
      immediateQuestions.push(q);
    }

    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    setPendingWeakDrill({
      subject: canonicalSubject,
      topic,
      questions: immediateQuestions,
      mistakeCount: immediateQuestions.length,
      topUpCount: 0,
      isOfflineFallback: !isOnline,
      isLoadingPool: isOnline && immediateQuestions.length < drillSize,
    });

    // 2. If online and mistake pool < drillSize, top up strictly with exam-scoped canonical DB questions
    if (isOnline && immediateQuestions.length < drillSize) {
      const adaptive = await masteryService
        .fetchAdaptiveDrillQuestions({
          userId: user?.id ?? null,
          activeExamDbNames: activeExam.dbExamNames,
          subject: canonicalSubject,
          topic,
          count: drillSize,
          existingMistakeRecords: cachedMistakes,
        })
        .catch(() => ({
          questions: immediateQuestions,
          mistakeCount: immediateQuestions.length,
          topUpCount: 0,
          isOfflineFallback: true,
        }));

      if (drillPrepSeqRef.current !== seq) return;

      if (adaptive.questions.length === 0) {
        setPendingWeakDrill(null);
        showToast({
          variant: 'info',
          title: 'No Questions Found',
          message: `No playable ${canonicalSubject} questions are available yet for ${activeExam.shortCode}.`,
        });
        return;
      }

      const mixTag =
        adaptive.mistakeCount > 0 && adaptive.topUpCount > 0
          ? `${adaptive.mistakeCount} Mistakes + ${adaptive.topUpCount} Exam Qs`
          : adaptive.mistakeCount > 0
            ? `${adaptive.mistakeCount} Mistakes`
            : `${adaptive.questions.length} Exam Qs`;

      setDraftDrillName(`${baseName} (${mixTag})`);
      setPendingWeakDrill({
        subject: canonicalSubject,
        topic,
        questions: adaptive.questions,
        mistakeCount: adaptive.mistakeCount,
        topUpCount: adaptive.topUpCount,
        isOfflineFallback: adaptive.isOfflineFallback,
        isLoadingPool: false,
      });
    } else if (!isOnline && immediateQuestions.length === 0) {
      setPendingWeakDrill(null);
      showToast({
        variant: 'error',
        title: 'Not Cached Offline',
        message: `${label} questions are not cached locally yet. Connect to the internet to launch this drill.`,
      });
    }
  };

  const handleLaunchWeakDrill = async (
    selectedMode: 'learning' | 'mock',
    customQuizName: string,
    _preservePaperOrder?: boolean,
    timerConfig?: CustomQuizTimerConfig
  ) => {
    if (!pendingWeakDrill || isStartingWeakDrill) return;
    if (pendingWeakDrill.questions.length === 0) {
      showToast({
        variant: 'info',
        message: 'Still loading questions for this drill. Please wait a moment.',
      });
      return;
    }

    setIsStartingWeakDrill(true);
    try {
      const finalTitle =
        customQuizName.trim() ||
        `${activeExam.shortCode} Drill: ${pendingWeakDrill.topic || pendingWeakDrill.subject} (${pendingWeakDrill.questions.length} Qs)`;

      const { quizId, error } = await masteryService.startMasteryRevisionDrill(
        pendingWeakDrill.questions,
        finalTitle,
        {
          mode: selectedMode,
          timerConfig,
          examNames: activeExam.dbExamNames,
          topics: pendingWeakDrill.topic ? [pendingWeakDrill.topic] : undefined,
        }
      );

      if (error || !quizId) {
        showToast({
          variant: 'error',
          title: 'Could Not Start Drill',
          message: error || 'Failed to create adaptive drill session.',
        });
        return;
      }

      telemetry.emit('ai_drill_launched', {
        examId: activeExam.id,
        topic: pendingWeakDrill.topic
          ? `${pendingWeakDrill.subject}: ${pendingWeakDrill.topic}`
          : pendingWeakDrill.subject,
        mode: selectedMode,
        isDiagnostic: pendingWeakDrill.mistakeCount === 0,
      });

      setPendingWeakDrill(null);
      navigate(
        selectedMode === 'mock'
          ? ROUTES.QUIZ.SESSION.mock(quizId)
          : ROUTES.QUIZ.SESSION.learning(quizId)
      );
    } catch (err: any) {
      showToast({
        variant: 'error',
        title: 'Launch Error',
        message: err?.message || 'Could not start adaptive drill.',
      });
    } finally {
      setIsStartingWeakDrill(false);
    }
  };

  const handleOpenSessionResult = (session: LifetimeSessionEntry) => {
    triggerHaptic('light');
    navigate(session.route, {
      state: { returnTo: currentRoutePath },
    });
  };

  const resetAction =
    !isLoading && !isError && customQuizzesCount > 0 ? (
      <button
        type="button"
        onClick={() => {
          triggerHaptic('light');
          setIsResetConfirmOpen(true);
        }}
        disabled={resetMutation.isPending}
        aria-label="Reset Analytics"
        title="Reset Analytics"
        className={cn(
          'min-h-[44px] min-w-[44px] flex items-center justify-center gap-2 px-3 py-2 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/60 rounded-xl transition-all text-xs sm:text-sm font-bold active:scale-95 touch-manipulation cursor-pointer shrink-0',
          resetMutation.isPending
            ? 'opacity-50 cursor-not-allowed'
            : 'hover:bg-rose-100 dark:hover:bg-rose-900/50'
        )}
      >
        {resetMutation.isPending ? (
          <div className="w-4 h-4 rounded-full border-2 border-rose-600 dark:border-rose-400 border-t-transparent animate-spin" />
        ) : (
          <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
        )}
        <span className="hidden sm:inline">
          {resetMutation.isPending ? 'Resetting...' : 'Reset Analytics'}
        </span>
      </button>
    ) : undefined;

  const ringRadius = 40;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference - (Math.min(100, Math.max(0, activeSlice.average_accuracy)) / 100) * ringCircumference;

  return (
    <div className="min-h-[100dvh] w-full bg-[#E8ECF2] dark:bg-slate-950 pb-28 scroll-mb-28 overflow-x-clip transition-colors">
      <DedicatedPageHeader
        title={isLegacyAnalyticsRoute ? 'Performance Analytics' : 'Your Progress'}
        subtitle={
          isLegacyAnalyticsRoute
            ? 'Your detailed learning report card.'
            : 'Lifetime accuracy, streaks & subject mastery'
        }
        onBack={handleBack}
        backLabel="Back to Dashboard"
        maxWidthClass="max-w-4xl"
        rightActions={resetAction}
      />

      <div className="max-w-4xl mx-auto px-3.5 sm:px-6 pt-4 space-y-5 animate-fade-in">
        {isError ? (
          <ErrorState
            message={
              error instanceof Error
                ? error.message
                : 'An unexpected error occurred while loading your performance data.'
            }
            onRetry={() => refetch()}
          />
        ) : isLoading ? (
          <div className="flex justify-center items-center min-h-[50vh]">
            <SynapticLoader size="lg" />
          </div>
        ) : overallTotalSessions === 0 ? (
          <div
            data-testid="progress-empty-state"
            className="py-10 flex flex-col justify-center items-center text-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 px-6 shadow-xs"
          >
            <div className="w-20 h-20 bg-indigo-50 dark:bg-indigo-950/60 rounded-full flex items-center justify-center mb-5 border border-indigo-100 dark:border-indigo-900/60">
              <BarChart2 className="w-10 h-10 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mb-2">
              No Progress Data Yet
            </h2>
            <p className="text-slate-600 dark:text-slate-400 max-w-md mb-7 text-sm sm:text-base">
              Complete your first custom quiz or prepared mock test to unlock lifetime accuracy trends, study streaks, and subject mastery insights.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                type="button"
                onClick={() => navigate(ROUTES.QUIZ.CONFIG, { state: { returnTo: currentRoutePath } })}
                className="min-h-[44px] px-5 bg-indigo-600 hover:bg-indigo-700 text-white active:scale-95 touch-manipulation"
              >
                Start Custom Quiz
              </Button>
              <button
                type="button"
                onClick={() => navigate(ROUTES.TEST_SERIES.ROOT)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-semibold text-sm transition-all active:scale-95 touch-manipulation cursor-pointer"
              >
                Browse Mock Tests
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Mode Switcher Bar (DEC-0071: All | Mock | Learning) + Sync Status */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div
                role="tablist"
                aria-label="Filter progress by session mode"
                className="inline-flex items-center p-1 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 shadow-2xs"
              >
                {MODE_TABS.map((tab) => {
                  const count = metrics?.by_mode?.[tab.id]?.total_quizzes;
                  const isActive = activeMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      data-testid={`progress-mode-tab-${tab.id}`}
                      onClick={() => {
                        triggerHaptic('selection');
                        setActiveMode(tab.id);
                        setSelectedTrendIdx(null);
                        setVisibleSessionsCount(INITIAL_RECENT_SESSIONS);
                      }}
                      className={cn(
                        'min-h-[44px] px-3.5 sm:px-4 rounded-xl text-xs sm:text-sm font-bold transition-all active:scale-95 touch-manipulation cursor-pointer flex items-center gap-1.5',
                        isActive
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      )}
                    >
                      <span>{tab.label}</span>
                      {typeof count === 'number' && (
                        <span
                          className={cn(
                            'text-[11px] px-1.5 py-0.5 rounded-md tabular-nums',
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                          )}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/70">
                  <Target className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{activeExam.shortCode}</span>
                </span>
                {isOfflineSnapshot && (
                  <span
                    data-testid="progress-offline-pill"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70"
                  >
                    <WifiOff className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>Offline Snapshot</span>
                  </span>
                )}
              </div>
            </div>

            {activeSlice.total_quizzes === 0 ? (
              <Card className="p-8 text-center bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 mb-3">
                  No completed {activeMode === 'mock' ? 'Mock Exam' : 'Learning Mode'} sessions yet.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveMode('all')}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold active:scale-95 touch-manipulation cursor-pointer"
                >
                  Show All Sessions
                </button>
              </Card>
            ) : (
              <>
                {/* Hero Overview: Lifetime Accuracy Ring + Study Streak & 7-Day Rhythm */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Accuracy Ring & Unified Breakdown */}
                  <Card className="p-5 bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 flex items-center gap-4 sm:gap-5">
                    <div className="relative w-24 h-24 shrink-0">
                      <svg className="w-full h-full -rotate-90" viewBox="0 0 96 96" aria-hidden="true">
                        <circle
                          cx="48"
                          cy="48"
                          r={ringRadius}
                          stroke="currentColor"
                          strokeWidth="8"
                          fill="transparent"
                          className="text-slate-100 dark:text-slate-800"
                        />
                        <circle
                          cx="48"
                          cy="48"
                          r={ringRadius}
                          stroke="currentColor"
                          strokeWidth="8"
                          strokeLinecap="round"
                          fill="transparent"
                          strokeDasharray={ringCircumference}
                          strokeDashoffset={ringOffset}
                          className={cn(
                            'transition-all duration-700 ease-out',
                            activeSlice.average_accuracy >= 75
                              ? 'text-emerald-500'
                              : activeSlice.average_accuracy >= 50
                              ? 'text-indigo-600 dark:text-indigo-400'
                              : 'text-amber-500'
                          )}
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span
                          data-testid="progress-hero-accuracy"
                          className="text-xl font-black text-slate-900 dark:text-white leading-none tabular-nums"
                        >
                          {activeSlice.average_accuracy}%
                        </span>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mt-1">
                          Accuracy
                        </span>
                      </div>
                    </div>

                    <div className="flex-1 min-w-0 space-y-2">
                      <div>
                        <h2 className="text-base font-extrabold text-slate-900 dark:text-white leading-tight">
                          Lifetime Overview
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {activeSlice.prepared_mocks_count > 0 || activeSlice.custom_quizzes_count > 0
                            ? `${activeSlice.prepared_mocks_count} Prepared ${
                                activeSlice.prepared_mocks_count === 1 ? 'Mock' : 'Mocks'
                              } · ${activeSlice.custom_quizzes_count} Custom ${
                                activeSlice.custom_quizzes_count === 1 ? 'Quiz' : 'Quizzes'
                              }`
                            : `${activeSlice.total_quizzes} completed sessions`}
                        </p>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 text-center pt-1">
                        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 px-2 py-1.5 border border-emerald-100 dark:border-emerald-900/40">
                          <div className="text-sm font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {activeSlice.total_correct}
                          </div>
                          <div className="text-[10px] font-bold text-emerald-700/80 dark:text-emerald-300/80 uppercase">
                            Right
                          </div>
                        </div>
                        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 px-2 py-1.5 border border-rose-100 dark:border-rose-900/40">
                          <div className="text-sm font-black text-rose-700 dark:text-rose-400 tabular-nums">
                            {activeSlice.total_incorrect}
                          </div>
                          <div className="text-[10px] font-bold text-rose-700/80 dark:text-rose-300/80 uppercase">
                            Wrong
                          </div>
                        </div>
                        <div className="rounded-xl bg-slate-100 dark:bg-slate-800/80 px-2 py-1.5 border border-slate-200/70 dark:border-slate-700/60">
                          <div className="text-sm font-black text-slate-700 dark:text-slate-300 tabular-nums">
                            {activeSlice.total_skipped}
                          </div>
                          <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase">
                            Skip
                          </div>
                        </div>
                      </div>
                    </div>
                  </Card>

                  {/* Study Streak & 7-Day Activity Rhythm */}
                  <div data-testid="progress-streak-card" className="h-full">
                  <Card
                    className="h-full p-5 bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={cn(
                            'w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border',
                            currentStreakDays > 0
                              ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/60 text-amber-600 dark:text-amber-400'
                              : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400'
                          )}
                        >
                          <Flame className="w-6 h-6" aria-hidden="true" />
                        </div>
                        <div>
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-2xl font-black text-slate-900 dark:text-white tabular-nums leading-none">
                              {currentStreakDays}
                            </span>
                            <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                              {currentStreakDays === 1 ? 'Day Streak' : 'Days Streak'}
                            </span>
                          </div>
                          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-1">
                            {studiedToday
                              ? 'Active today · Best: '
                              : currentStreakDays > 0
                              ? 'Practice today to extend · Best: '
                              : 'Start a session today · Best: '}
                            <strong className="text-slate-700 dark:text-slate-200 tabular-nums">
                              {bestStreakDays}d
                            </strong>
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="inline-flex items-center gap-1 text-xs font-extrabold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 px-2.5 py-1 rounded-lg border border-indigo-200/70 dark:border-indigo-800/70 tabular-nums">
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{formatDurationDisplay(activeSlice.total_time_spent)}</span>
                        </div>
                        <div className="text-[10px] font-semibold text-slate-400 mt-1">
                          Total Study Time
                        </div>
                      </div>
                    </div>

                    {activeDaysLast7.length > 0 && (
                      <div
                        aria-label="Last 7 days study activity"
                        className="grid grid-cols-7 gap-1.5 pt-1"
                      >
                        {activeDaysLast7.map((day) => {
                          const active = day.sessions > 0;
                          return (
                            <div
                              key={day.dateKey}
                              title={`${day.label}: ${day.sessions} session${day.sessions === 1 ? '' : 's'} (${formatDurationDisplay(day.timeSeconds)})`}
                              className="flex flex-col items-center gap-1"
                            >
                              <div
                                className={cn(
                                  'w-full h-7 rounded-lg flex items-center justify-center text-[11px] font-extrabold tabular-nums border transition-colors',
                                  active
                                    ? 'bg-emerald-500 text-white border-emerald-600 shadow-2xs'
                                    : day.isToday
                                    ? 'bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-500 dark:text-indigo-300 border-dashed border-indigo-300 dark:border-indigo-700'
                                    : 'bg-slate-100 dark:bg-slate-800/80 text-slate-400 dark:text-slate-500 border-slate-200/70 dark:border-slate-700/60'
                                )}
                              >
                                {active ? day.sessions : '·'}
                              </div>
                              <span
                                className={cn(
                                  'text-[10px] font-semibold leading-none',
                                  day.isToday
                                    ? 'text-indigo-600 dark:text-indigo-400 font-bold'
                                    : 'text-slate-500 dark:text-slate-400'
                                )}
                              >
                                {day.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </Card>
                  </div>
                </div>

                {/* 4-Card High-Level KPIs */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <Card className="p-4 flex flex-col items-center text-center justify-center bg-white dark:bg-slate-900 border-indigo-100 dark:border-indigo-900/40">
                    <Layers className="w-5 h-5 text-indigo-600 dark:text-indigo-400 mb-1.5" aria-hidden="true" />
                    <span className="text-2xl sm:text-3xl font-black text-indigo-950 dark:text-indigo-200 tabular-nums">
                      {activeSlice.total_quizzes}
                    </span>
                    <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300/90 uppercase tracking-wider mt-0.5">
                      Sessions Done
                    </span>
                  </Card>
                  <Card className="p-4 flex flex-col items-center text-center justify-center bg-white dark:bg-slate-900 border-violet-100 dark:border-violet-900/40">
                    <Target className="w-5 h-5 text-violet-600 dark:text-violet-400 mb-1.5" aria-hidden="true" />
                    <span className="text-2xl sm:text-3xl font-black text-violet-950 dark:text-violet-200 tabular-nums">
                      {activeSlice.total_attempted}
                    </span>
                    <span className="text-[11px] font-bold text-violet-700 dark:text-violet-300/90 uppercase tracking-wider mt-0.5">
                      Qs Attempted
                    </span>
                  </Card>
                  <Card className="p-4 flex flex-col items-center text-center justify-center bg-white dark:bg-slate-900 border-emerald-100 dark:border-emerald-900/40">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mb-1.5" aria-hidden="true" />
                    <span className="text-2xl sm:text-3xl font-black text-emerald-950 dark:text-emerald-200 tabular-nums">
                      {activeSlice.total_correct}
                    </span>
                    <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300/90 uppercase tracking-wider mt-0.5">
                      Total Correct
                    </span>
                  </Card>
                  <Card className="p-4 flex flex-col items-center text-center justify-center bg-white dark:bg-slate-900 border-amber-100 dark:border-amber-900/40">
                    <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 mb-1.5" aria-hidden="true" />
                    <span className="text-2xl sm:text-3xl font-black text-amber-950 dark:text-amber-200 tabular-nums">
                      {formatDurationDisplay(activeSlice.total_time_spent)}
                    </span>
                    <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300/90 uppercase tracking-wider mt-0.5">
                      Study Time
                    </span>
                  </Card>
                </div>

                {/* Accuracy Trend Chart (Pure Responsive SVG) */}
                {activeSlice.accuracy_trend.length >= 2 && (
                  <section aria-labelledby="progress-accuracy-trend-heading">
                    <Card className="p-5 bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2
                            id="progress-accuracy-trend-heading"
                            className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2"
                          >
                            <TrendingUp className="w-5 h-5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                            <span>Accuracy Trend</span>
                          </h2>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Last {activeSlice.accuracy_trend.length} completed sessions (tap a point for details)
                          </p>
                        </div>

                        {trendDelta !== null && (
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border tabular-nums',
                              trendDelta > 0
                                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                : trendDelta < 0
                                ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                            )}
                          >
                            {trendDelta > 0 ? (
                              <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : trendDelta < 0 ? (
                              <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>
                              {trendDelta > 0 ? `+${trendDelta}% improving` : trendDelta < 0 ? `${trendDelta}% vs earlier` : 'Steady'}
                            </span>
                          </span>
                        )}
                      </div>

                      <AccuracyTrendSvg
                        points={activeSlice.accuracy_trend}
                        selectedIdx={selectedTrendIdx}
                        onSelectIdx={setSelectedTrendIdx}
                      />

                      {selectedTrendIdx !== null && activeSlice.accuracy_trend[selectedTrendIdx] && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/60 px-3.5 py-2.5 text-xs">
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white truncate">
                              {activeSlice.accuracy_trend[selectedTrendIdx].title}
                            </div>
                            <div className="text-slate-600 dark:text-slate-300">
                              {activeSlice.accuracy_trend[selectedTrendIdx].shortDate} ·{' '}
                              <strong className="tabular-nums">
                                {activeSlice.accuracy_trend[selectedTrendIdx].accuracy}% accuracy
                              </strong>{' '}
                              ({activeSlice.accuracy_trend[selectedTrendIdx].correct}/
                              {activeSlice.accuracy_trend[selectedTrendIdx].attempted ||
                                activeSlice.accuracy_trend[selectedTrendIdx].totalQuestions})
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenSessionResult(activeSlice.accuracy_trend[selectedTrendIdx])
                            }
                            className="min-h-[44px] px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold inline-flex items-center gap-1 active:scale-95 touch-manipulation cursor-pointer shrink-0"
                          >
                            <span>View Report</span>
                            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </Card>
                  </section>
                )}

                {/* Focus Areas / Weak Topics 1-Tap Practice Launchers */}
                {practiceableWeakTopics.length > 0 && (
                  <section aria-labelledby="progress-weak-topics-heading" className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2
                          id="progress-weak-topics-heading"
                          className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2"
                        >
                          <Sparkles className="w-5 h-5 text-amber-500" aria-hidden="true" />
                          <span>Focus Areas — 1-Tap Practice</span>
                        </h2>
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Weakest accuracy first · Mistakes + {activeExam.shortCode} top-up
                        </p>
                      </div>

                      <div
                        role="group"
                        aria-label="Adaptive weak-topic drill length"
                        className="inline-flex items-center p-0.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xs"
                      >
                        {ADAPTIVE_DRILL_SIZES.map((size) => {
                          const isSelected = drillSize === size;
                          return (
                            <button
                              key={size}
                              type="button"
                              data-testid={`progress-drill-size-${size}`}
                              aria-pressed={isSelected}
                              onClick={() => {
                                triggerHaptic('selection');
                                setDrillSize(size);
                              }}
                              className={cn(
                                'min-h-[44px] min-w-[44px] px-2.5 rounded-lg text-xs font-extrabold transition-all active:scale-95 touch-manipulation cursor-pointer tabular-nums',
                                isSelected
                                  ? 'bg-indigo-600 text-white shadow-xs'
                                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                              )}
                            >
                              {size}Q
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div
                      data-testid="progress-weak-topics-grid"
                      className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                    >
                      {practiceableWeakTopics.slice(0, 4).map((item) => (
                        <Card
                          key={item.key}
                          className="p-4 bg-white dark:bg-slate-900 border-amber-200/80 dark:border-amber-900/50 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={cn(
                                  'text-[11px] font-extrabold px-2 py-0.5 rounded-full tabular-nums',
                                  item.accuracy < 50
                                    ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                                    : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                )}
                              >
                                {item.accuracy}% acc
                              </span>
                              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                                {item.incorrect} wrong / {item.attempted} att
                              </span>
                            </div>
                            <h3 className="font-bold text-slate-900 dark:text-white text-sm sm:text-base mt-1.5 truncate">
                              {item.topic ? item.topic : item.subject}
                            </h3>
                            {item.topic && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                {item.subject}
                              </p>
                            )}
                          </div>

                          <button
                            type="button"
                            data-testid={`weak-topic-practice-${item.key}`}
                            onClick={() => handlePracticeWeakTarget(item.subject, item.topic)}
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs active:scale-95 touch-manipulation cursor-pointer shrink-0"
                          >
                            <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                            <span>Practice</span>
                          </button>
                        </Card>
                      ))}
                    </div>
                  </section>
                )}

                {/* Subject-wise Performance Mastery */}
                {subjectEntries.length > 0 && (
                  <section aria-labelledby="analytics-subject-mastery">
                    <h2
                      id="analytics-subject-mastery"
                      className="text-lg font-extrabold text-slate-900 dark:text-white mb-3 flex items-center gap-2"
                    >
                      <BarChart2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                      <span>Subject Mastery</span>
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {subjectEntries.map(([subject, stats]: [string, SubjectPerformanceStat]) => {
                        const attempted = stats.attempted || stats.correct + stats.incorrect;
                        const subjAccuracy =
                          attempted > 0 ? Math.round((stats.correct / attempted) * 100) : 0;
                        return (
                          <Card
                            key={subject}
                            className="p-4 sm:p-5 bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 flex flex-col justify-between gap-3"
                          >
                            <div>
                              <div className="flex justify-between items-center gap-2 mb-2.5">
                                <h3 className="font-bold text-slate-900 dark:text-white text-base truncate">
                                  {subject}
                                </h3>
                                <span
                                  className={cn(
                                    'px-2.5 py-1 rounded-full text-xs font-bold shrink-0 tabular-nums',
                                    subjAccuracy >= 80
                                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                      : subjAccuracy >= 60
                                      ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                      : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                                  )}
                                >
                                  {subjAccuracy}% Accuracy
                                </span>
                              </div>
                              <ProgressBar
                                value={subjAccuracy}
                                variant={
                                  subjAccuracy >= 80
                                    ? 'success'
                                    : subjAccuracy >= 60
                                    ? 'warning'
                                    : 'danger'
                                }
                                className="mb-3.5"
                              />

                              <div className="grid grid-cols-4 gap-2 text-center text-sm">
                                <div className="bg-slate-50 dark:bg-slate-800/80 rounded-lg p-2">
                                  <div className="font-bold text-slate-900 dark:text-white tabular-nums">
                                    {attempted}
                                  </div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-semibold">
                                    Attempt
                                  </div>
                                </div>
                                <div className="bg-emerald-50 dark:bg-emerald-950/40 rounded-lg p-2">
                                  <div className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                    {stats.correct}
                                  </div>
                                  <div className="text-[10px] text-emerald-700 dark:text-emerald-300/90 uppercase font-semibold">
                                    Right
                                  </div>
                                </div>
                                <div className="bg-rose-50 dark:bg-rose-950/40 rounded-lg p-2">
                                  <div className="font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                                    {stats.incorrect}
                                  </div>
                                  <div className="text-[10px] text-rose-700 dark:text-rose-300/90 uppercase font-semibold">
                                    Wrong
                                  </div>
                                </div>
                                <div className="bg-slate-50 dark:bg-slate-800/80 rounded-lg p-2">
                                  <div className="font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                                    {stats.skipped}
                                  </div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-semibold">
                                    Skip
                                  </div>
                                </div>
                              </div>
                            </div>

                            {canPracticeSubject(subject) && (
                              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => handlePracticeWeakTarget(subject)}
                                  className="min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50/80 dark:bg-indigo-950/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 inline-flex items-center gap-1.5 active:scale-95 touch-manipulation cursor-pointer"
                                >
                                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                                  <span>Practice {subject}</span>
                                </button>
                              </div>
                            )}
                          </Card>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Unified Recent Completed Sessions (Custom Quizzes + Prepared Mocks) */}
                {activeSlice.recent_sessions.length > 0 && (
                  <section aria-labelledby="progress-recent-sessions-heading" className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2
                        id="progress-recent-sessions-heading"
                        className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2"
                      >
                        <Award className="w-5 h-5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                        <span>Recent Completed Sessions</span>
                      </h2>
                      <button
                        type="button"
                        onClick={() => navigate(`${ROUTES.QUIZ.LIBRARY}?tab=attempted`)}
                        className="min-h-[44px] px-2.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline active:scale-95 touch-manipulation cursor-pointer"
                      >
                        Full History →
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {activeSlice.recent_sessions
                        .slice(0, visibleSessionsCount)
                        .map((session) => (
                          <button
                            key={session.id}
                            type="button"
                            onClick={() => handleOpenSessionResult(session)}
                            className="w-full text-left p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 shadow-2xs transition-all active:scale-[0.99] touch-manipulation cursor-pointer flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={cn(
                                    'text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-md',
                                    session.source === 'mock'
                                      ? 'bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300'
                                      : 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                                  )}
                                >
                                  {session.source === 'mock' ? 'Prepared Mock' : 'Custom Quiz'}
                                </span>
                                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                  {session.mode === 'mock' ? 'Mock Mode' : 'Learning'}
                                </span>
                                <span className="text-[11px] font-medium text-slate-400">
                                  {session.shortDate}
                                </span>
                              </div>
                              <div className="font-bold text-sm sm:text-base text-slate-900 dark:text-white truncate">
                                {session.title}
                              </div>
                              {session.subtitle && (
                                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                  {session.subtitle}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <div className="text-right">
                                <div
                                  className={cn(
                                    'text-sm sm:text-base font-black tabular-nums',
                                    session.accuracy >= 75
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : session.accuracy >= 50
                                      ? 'text-indigo-600 dark:text-indigo-400'
                                      : 'text-rose-600 dark:text-rose-400'
                                  )}
                                >
                                  {session.accuracy}%
                                </div>
                                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                                  {session.score !== null &&
                                  session.score !== undefined &&
                                  session.totalMarks
                                    ? `${session.score}/${session.totalMarks}`
                                    : `${session.correct}/${session.attempted || session.totalQuestions}`}{' '}
                                  · {formatDurationDisplay(session.timeSeconds)}
                                </div>
                              </div>
                              <ArrowUpRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                            </div>
                          </button>
                        ))}
                    </div>

                    {activeSlice.recent_sessions.length > visibleSessionsCount && (
                      <div className="flex justify-center pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setVisibleSessionsCount((c) => c + INITIAL_RECENT_SESSIONS)
                          }
                          className="min-h-[44px] px-5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-95 touch-manipulation cursor-pointer"
                        >
                          Show More ({activeSlice.recent_sessions.length - visibleSessionsCount}{' '}
                          remaining)
                        </button>
                      </div>
                    )}
                  </section>
                )}
              </>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        isOpen={isResetConfirmOpen}
        onClose={() => setIsResetConfirmOpen(false)}
        onConfirm={handleConfirmResetAnalytics}
        title="Reset Analytics?"
        message={
          preparedMocksCount > 0
            ? 'Are you sure you want to reset your custom quiz analytics history? Completed Prepared Mock Test records will remain preserved.'
            : 'Are you sure you want to reset all analytics data? This action cannot be undone.'
        }
        confirmText="Reset Data"
        confirmStyle="danger"
        isLoading={resetMutation.isPending}
      />

      <CreateQuizModeSheet
        isOpen={Boolean(pendingWeakDrill)}
        onClose={() => {
          if (!isStartingWeakDrill) {
            drillPrepSeqRef.current += 1;
            setPendingWeakDrill(null);
          }
        }}
        initialMode="learning"
        questionCount={pendingWeakDrill?.questions.length ?? 0}
        totalMatchingCount={pendingWeakDrill?.questions.length ?? 0}
        quizName={draftDrillName}
        onQuizNameChange={setDraftDrillName}
        isStarting={isStartingWeakDrill || Boolean(pendingWeakDrill?.isLoadingPool)}
        onLaunch={handleLaunchWeakDrill}
      />
    </div>
  );
};

interface AccuracyTrendSvgProps {
  points: LifetimeSessionEntry[];
  selectedIdx: number | null;
  onSelectIdx: (idx: number | null) => void;
}

const AccuracyTrendSvg: React.FC<AccuracyTrendSvgProps> = ({
  points,
  selectedIdx,
  onSelectIdx,
}) => {
  const width = 560;
  const height = 160;
  const padLeft = 34;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (points.length - 1)) * plotW;
    const clampedAcc = Math.min(100, Math.max(0, p.accuracy));
    const y = padTop + plotH - (clampedAcc / 100) * plotH;
    return { x, y, point: p };
  });

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(
          1
        )} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  return (
    <div className="w-full overflow-hidden">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Accuracy trend across last ${points.length} sessions, latest ${points[points.length - 1]?.accuracy ?? 0}%`}
        className="w-full h-40 sm:h-44 select-none"
      >
        <defs>
          <linearGradient id="mfProgressTrendGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#6366f1" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[0, 50, 100].map((tick) => {
          const y = padTop + plotH - (tick / 100) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="currentColor"
                strokeDasharray="3 4"
                className="text-slate-200 dark:text-slate-700"
              />
              <text
                x={padLeft - 6}
                y={y + 3.5}
                textAnchor="end"
                className="fill-slate-400 dark:fill-slate-500 text-[10px] font-semibold"
              >
                {tick}%
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill="url(#mfProgressTrendGrad)" />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke="#6366f1"
            strokeWidth="2.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {coords.map((c, idx) => {
          const isSelected = selectedIdx === idx;
          const isMock = c.point.source === 'mock';
          const showLabel =
            idx === 0 ||
            idx === coords.length - 1 ||
            (coords.length > 6 && idx === Math.floor(coords.length / 2));

          return (
            <g key={c.point.id}>
              <circle
                cx={c.x}
                cy={c.y}
                r={isSelected ? 7 : 4.5}
                className={cn(
                  'pointer-events-none transition-all',
                  isMock
                    ? 'fill-violet-500 stroke-white dark:stroke-slate-900'
                    : 'fill-indigo-600 stroke-white dark:stroke-slate-900'
                )}
                strokeWidth="2"
              />
              {/* Larger invisible hit target for touch & keyboard accessibility */}
              <circle
                cx={c.x}
                cy={c.y}
                r={14}
                fill="transparent"
                role="button"
                tabIndex={0}
                aria-label={`${c.point.title}, ${c.point.shortDate}, ${c.point.accuracy}% accuracy`}
                aria-pressed={isSelected}
                className="cursor-pointer focus:outline-none focus-visible:stroke-indigo-500 focus-visible:stroke-2"
                onClick={() => onSelectIdx(isSelected ? null : idx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectIdx(isSelected ? null : idx);
                  }
                }}
              />
              {showLabel && (
                <text
                  x={c.x}
                  y={height - 6}
                  textAnchor={idx === 0 ? 'start' : idx === coords.length - 1 ? 'end' : 'middle'}
                  className="fill-slate-500 dark:fill-slate-400 text-[10px] font-semibold"
                >
                  {c.point.shortDate}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="flex items-center justify-end gap-4 text-[11px] font-semibold text-slate-500 dark:text-slate-400 mt-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-indigo-600" aria-hidden="true" />
          <span>Custom Quiz</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-violet-500" aria-hidden="true" />
          <span>Prepared Mock</span>
        </span>
      </div>
    </div>
  );
};
