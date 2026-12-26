import React from 'react';
import { RotateCw, BookOpen, BookA, AlertCircle, Target } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '@/config/routes';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';
import { FsrsMemoryCurveCard } from '@/features/ai/components/FsrsMemoryCurveCard';
import {
  useTodaysPlan,
  TodaysPlanHeroCard,
  MistakeVaultCard,
  SpacedRetentionCard,
  ChaptersOf25List,
  VocabBoosterCard,
  TodaysPlanSkeleton
} from '@/features/todays-plan';

export const TodaysPlanPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    planState,
    isLoading,
    isSyncing,
    isLaunching,
    error,
    activeTrack,
    setActiveTrack,
    startPlanSession,
    startSmartDaily15,
    startFocusedDrill,
    startChapterSession,
    refreshPlan
  } = useTodaysPlan();

  const subtitle = planState?.activeExamLabel
    ? `${planState.activeExamLabel} · FSRS v5 daily revision`
    : 'Daily revision & spaced retention';

  return (
    <div className="min-h-full w-full overflow-x-clip bg-gradient-to-b from-[#EEF2FF] via-[#F5F7FF] to-[#F8FAFC] dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] scroll-mb-28">
      <DedicatedPageHeader
        title="Today's Plan"
        subtitle={subtitle}
        onBack={() => navigate(ROUTES.DASHBOARD)}
        backLabel="Back to Dashboard"
        maxWidthClass="max-w-3xl"
        rightActions={
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => navigate(ROUTES.DAILY_MISSION)}
              className="min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-rose-600 dark:text-rose-400 transition-colors active:scale-95 touch-manipulation cursor-pointer"
              aria-label="Open Daily Mission"
              title="Daily Mission"
            >
              <Target className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void refreshPlan(true)}
              disabled={isLoading || isSyncing || isLaunching}
              className="min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors disabled:opacity-50 active:scale-95 touch-manipulation cursor-pointer"
              aria-label="Refresh Plan"
              title="Refresh Plan"
            >
              <RotateCw
                className={`w-4 h-4 ${isLoading || isSyncing ? 'animate-spin text-indigo-500' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        }
      />

      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 sm:pt-6 space-y-6">
        {/* Dual-Track Tabs (GK vs Vocab) */}
        <div
          role="tablist"
          aria-label="Today's Plan study tracks"
          className="flex p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-2xl max-w-sm mx-auto shadow-inner"
        >
          <button
            type="button"
            role="tab"
            id="plan-tab-gk"
            aria-selected={activeTrack === 'gk'}
            aria-controls="plan-panel-gk"
            onClick={() => setActiveTrack('gk')}
            className={`flex-1 min-h-[44px] py-2 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer ${
              activeTrack === 'gk'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BookOpen className="w-4 h-4" aria-hidden="true" />
            <span>GK Revision Plan</span>
          </button>

          <button
            type="button"
            role="tab"
            id="plan-tab-vocab"
            aria-selected={activeTrack === 'vocab'}
            aria-controls="plan-panel-vocab"
            onClick={() => setActiveTrack('vocab')}
            className={`flex-1 min-h-[44px] py-2 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer ${
              activeTrack === 'vocab'
                ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BookA className="w-4 h-4" aria-hidden="true" />
            <span>Vocab Booster</span>
          </button>
        </div>

        {/* Content Body */}
        {isLoading && !planState ? (
          <TodaysPlanSkeleton />
        ) : error && !planState ? (
          <div
            role="alert"
            className="bg-white dark:bg-slate-900 rounded-3xl p-8 border border-rose-200 dark:border-rose-900/50 text-center space-y-4"
          >
            <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" aria-hidden="true" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Could Not Load Today&apos;s Plan
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
              {error}
            </p>
            <button
              type="button"
              onClick={() => void refreshPlan(true)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-95 transition-transform cursor-pointer"
            >
              <RotateCw className="w-4 h-4" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : planState ? (
          activeTrack === 'gk' ? (
            <div id="plan-panel-gk" role="tabpanel" aria-labelledby="plan-tab-gk" className="space-y-6">
              {/* 1. Hero Card (1-Tap Launch Plan / Caught-Up Fallback) */}
              <TodaysPlanHeroCard
                planState={planState}
                onStart={startPlanSession}
                onBrowseMocks={() => navigate(ROUTES.TEST_SERIES.ROOT)}
                isLaunching={isLaunching}
              />

              {/* 2. Mindy's Forgetting-Curve Engine (FSRS v5 with 1-tap Smart Daily 15) */}
              <FsrsMemoryCurveCard
                returnFrom={ROUTES.TODAYS_PLAN}
                onLaunchSmartDaily15={startSmartDaily15}
                isLaunching={isLaunching}
                dueNowCount={planState.stats.dueNowCount}
                overdueCount={planState.stats.overdueCount}
              />

              {/* 3. Breakout Cards: Mistake Vault & Spaced Retention */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <MistakeVaultCard
                  mistakeItems={planState.mistakeItems}
                  onStartDrill={() => void startFocusedDrill('mistake')}
                  isLaunching={isLaunching}
                />

                <SpacedRetentionCard
                  spacedItems={planState.spacedItems}
                  onStartDrill={() => void startFocusedDrill('spaced_repetition')}
                  isLaunching={isLaunching}
                />
              </div>

              {/* 4. Chapters of 25 (Sequential Syllabus Progression) */}
              <ChaptersOf25List
                chapters={planState.chapters}
                onStartChapter={startChapterSession}
                isLaunching={isLaunching}
              />
            </div>
          ) : (
            <div id="plan-panel-vocab" role="tabpanel" aria-labelledby="plan-tab-vocab">
              <VocabBoosterCard vocabItems={planState.vocabItems} />
            </div>
          )
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-8 border border-slate-200 dark:border-slate-800 text-center space-y-4">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Ready to Start Your Daily Plan
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Complete a quick quiz or refresh to build your personalized FSRS v5 queue.
            </p>
            <button
              type="button"
              onClick={() => void refreshPlan(true)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-95 transition-transform cursor-pointer"
            >
              <RotateCw className="w-4 h-4" aria-hidden="true" />
              <span>Build Plan</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
