import React from 'react';
import { RotateCw, BookOpen, BookA } from 'lucide-react';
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
    isLaunching,
    activeTrack,
    setActiveTrack,
    startPlanSession,
    startChapterSession,
    refreshPlan
  } = useTodaysPlan();

  return (
    <div className="min-h-full w-full overflow-x-clip bg-gradient-to-b from-[#EEF2FF] via-[#F5F7FF] to-[#F8FAFC] dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]">
      <DedicatedPageHeader
        title="Today's Plan"
        subtitle="Daily revision & spaced retention"
        onBack={() => navigate(ROUTES.DASHBOARD)}
        backLabel="Back to Dashboard"
        maxWidthClass="max-w-3xl"
        rightActions={
          <button
            type="button"
            onClick={() => refreshPlan()}
            disabled={isLoading || isLaunching}
            className="min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors disabled:opacity-50 active:scale-95 touch-manipulation cursor-pointer"
            aria-label="Refresh Plan"
            title="Refresh Plan"
          >
            <RotateCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-indigo-500' : ''}`} aria-hidden="true" />
          </button>
        }
      />

      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 sm:pt-6 space-y-6">
        {/* Dual-Track Tabs (GK vs Vocab) */}
        <div className="flex p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-2xl max-w-sm mx-auto shadow-inner">
          <button
            type="button"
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
        ) : planState ? (
          <>
            {activeTrack === 'gk' ? (
              <>
                {/* 1. Hero Card (1-Click Launch 5-min drill) */}
                <TodaysPlanHeroCard
                  planState={planState}
                  onStart={startPlanSession}
                  isLaunching={isLaunching}
                />

                {/* 2. Mindy's Forgetting-Curve Engine (FSRS v5 — relocated from MindFlow AI) */}
                <FsrsMemoryCurveCard returnFrom={ROUTES.TODAYS_PLAN} />

                {/* 3. Breakout Cards: Mistake Vault & Spaced Retention */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <MistakeVaultCard
                    mistakeItems={planState.items.filter(i => i.category === 'mistake')}
                    onStartDrill={startPlanSession}
                    isLaunching={isLaunching}
                  />

                  <SpacedRetentionCard
                    spacedItems={planState.items.filter(i => i.category === 'spaced_repetition')}
                    onStartDrill={startPlanSession}
                    isLaunching={isLaunching}
                  />
                </div>

                {/* 3. Chapters of 25 (Sequential Syllabus Progression) */}
                <ChaptersOf25List
                  chapters={planState.chapters}
                  onStartChapter={startChapterSession}
                  isLaunching={isLaunching}
                />
              </>
            ) : (
              /* English Vocab Booster Track */
              <VocabBoosterCard vocabItems={planState.vocabItems} />
            )}
          </>
        ) : null}
      </div>
    </div>
  );
};
