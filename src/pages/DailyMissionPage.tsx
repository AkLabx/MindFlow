import React from 'react';
import {
  Target,
  AlertCircle,
  RefreshCw,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  Loader2,
  RotateCw,
  CalendarCheck2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '@/config/routes';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';
import { useTodaysPlan, TodaysPlanSkeleton } from '@/features/todays-plan';

interface MissionCardConfig {
  id: string;
  title: string;
  description: string;
  ctaLabel: string;
  badge: string;
  progressPct: number;
  isComplete: boolean;
  icon: React.ReactNode;
  accentClass: string;
  btnClass: string;
  onAction: () => void;
}

export const DailyMissionPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    planState,
    isLoading,
    isSyncing,
    isLaunching,
    error,
    startSmartDaily15,
    startFocusedDrill,
    refreshPlan,
  } = useTodaysPlan();

  const mistakesDue = planState?.stats.mistakesToRedeem ?? 0;
  const spacedDue = planState?.stats.spacedRepetitionDue ?? 0;
  const solvedToday = planState?.questionsSolvedToday ?? 0;
  const completedTodayCount = planState?.completedTodayCount ?? 0;
  const dailyTargetQ = 15;
  const streakProgressPct = Math.min(100, Math.round((solvedToday / dailyTargetQ) * 100));

  const missions: MissionCardConfig[] = planState
    ? [
        {
          id: 'mission-smart-15',
          title: 'Daily Streak Mission',
          description:
            solvedToday >= dailyTargetQ
              ? `Goal complete! You solved ${solvedToday} question${solvedToday === 1 ? '' : 's'} today across ${completedTodayCount} session${completedTodayCount === 1 ? '' : 's'}.`
              : `Solve ${Math.max(1, dailyTargetQ - solvedToday)} more question${dailyTargetQ - solvedToday === 1 ? '' : 's'} with Mindy's FSRS v5 adaptive mix.`,
          ctaLabel: solvedToday >= dailyTargetQ ? 'Play Bonus 15 Qs' : 'Launch Smart Daily 15',
          badge: `${Math.min(solvedToday, dailyTargetQ)}/${dailyTargetQ} Qs`,
          progressPct: streakProgressPct,
          isComplete: solvedToday >= dailyTargetQ,
          icon: <Sparkles className="w-5 h-5" aria-hidden="true" />,
          accentClass: 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400',
          btnClass:
            'bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm shadow-indigo-500/20',
          onAction: () => void startSmartDaily15(),
        },
        {
          id: 'mission-mistakes',
          title: 'Redeem Pending Mistakes',
          description:
            mistakesDue > 0
              ? `Clear ${mistakesDue} high-vulnerability question${mistakesDue === 1 ? '' : 's'} pulled from your local FSRS mastery queue.`
              : 'Zero pending mistakes! Launch a quick high-yield check to test your accuracy.',
          ctaLabel:
            mistakesDue > 0
              ? `Redeem ${Math.min(25, mistakesDue)} Mistake${Math.min(25, mistakesDue) === 1 ? '' : 's'}`
              : 'Practice High-Yield Mix',
          badge: mistakesDue > 0 ? `${mistakesDue} Pending` : 'Cleared',
          progressPct:
            mistakesDue === 0
              ? 100
              : Math.min(90, Math.round((solvedToday / Math.max(1, solvedToday + mistakesDue)) * 100)),
          isComplete: mistakesDue === 0,
          icon: <AlertCircle className="w-5 h-5" aria-hidden="true" />,
          accentClass: 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400',
          btnClass:
            'bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60',
          onAction: () =>
            void startFocusedDrill(mistakesDue > 0 ? 'mistake' : 'high_yield'),
        },
        {
          id: 'mission-retention',
          title: 'Beat the Forgetting Curve',
          description:
            spacedDue > 0
              ? `${spacedDue} question${spacedDue === 1 ? ' is' : 's are'} due or decaying under FSRS v5 power-law recall. Refresh ${spacedDue === 1 ? 'it' : 'them'} before forgetting sets in.`
              : 'Your retention curve is green today — try a fresh mixed drill to lock in new concepts.',
          ctaLabel:
            spacedDue > 0
              ? `Review ${Math.min(25, spacedDue)} Due Q${Math.min(25, spacedDue) === 1 ? '' : 's'}`
              : 'Take Fresh Drill',
          badge: spacedDue > 0 ? `${spacedDue} Due` : 'On Track',
          progressPct:
            spacedDue === 0
              ? 100
              : Math.max(10, planState.avgRetrievabilityPct ?? 60),
          isComplete: spacedDue === 0,
          icon: <RefreshCw className="w-5 h-5" aria-hidden="true" />,
          accentClass: 'bg-violet-100 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400',
          btnClass:
            'bg-violet-50 hover:bg-violet-100 dark:bg-violet-950/50 dark:hover:bg-violet-900/50 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-900/60',
          onAction: () =>
            void startFocusedDrill(spacedDue > 0 ? 'spaced_repetition' : 'high_yield'),
        },
      ]
    : [];

  const completedMissionsCount = missions.filter((m) => m.isComplete).length;

  return (
    <div className="min-h-full w-full overflow-x-clip bg-gradient-to-b from-[#EEF2FF] via-[#F5F7FF] to-[#F8FAFC] dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] scroll-mb-28">
      <DedicatedPageHeader
        title="Daily Mission"
        subtitle={
          planState?.activeExamLabel
            ? `${planState.activeExamLabel} · FSRS v5 challenges`
            : 'Adaptive FSRS v5 daily challenges'
        }
        onBack={() => navigate(ROUTES.DASHBOARD)}
        backLabel="Back to Dashboard"
        maxWidthClass="max-w-3xl"
        rightActions={
          <button
            type="button"
            onClick={() => void refreshPlan(true)}
            disabled={isLoading || isSyncing || isLaunching}
            className="min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors disabled:opacity-50 active:scale-95 touch-manipulation cursor-pointer"
            aria-label="Refresh Daily Missions"
            title="Refresh Daily Missions"
          >
            <RotateCw
              className={`w-4 h-4 ${isLoading || isSyncing ? 'animate-spin text-indigo-500' : ''}`}
              aria-hidden="true"
            />
          </button>
        }
      />

      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 sm:pt-6 space-y-5">
        {isLoading && !planState ? (
          <TodaysPlanSkeleton />
        ) : error && !planState ? (
          <div
            role="alert"
            className="bg-white dark:bg-slate-900 rounded-3xl p-8 border border-rose-200 dark:border-rose-900/50 text-center space-y-4"
          >
            <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" aria-hidden="true" />
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Unable to Load Daily Missions
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">{error}</p>
            <button
              type="button"
              onClick={() => void refreshPlan(true)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold inline-flex items-center gap-2 active:scale-95 transition-transform cursor-pointer"
            >
              <RotateCw className="w-4 h-4" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : planState ? (
          <>
            {/* Summary Banner */}
            <section
              aria-label="Daily mission progress summary"
              className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-sm relative overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-56 h-56 bg-gradient-to-br from-rose-500/10 via-indigo-500/10 to-transparent blur-3xl -z-10 rounded-full pointer-events-none" />
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-11 h-11 bg-rose-100 dark:bg-rose-900/50 text-rose-600 dark:text-rose-400 rounded-2xl flex items-center justify-center shrink-0">
                    <Target className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white leading-tight">
                      {completedMissionsCount === missions.length
                        ? 'All Daily Missions Cleared!'
                        : `${completedMissionsCount}/${missions.length} Missions Cleared Today`}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
                      Powered offline-first by your MindFlowDB history &amp; FSRS v5 due queue.
                      {planState.avgRetrievabilityPct ? ` Avg recall: ${planState.avgRetrievabilityPct}%.` : ''}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => navigate(ROUTES.TODAYS_PLAN)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0 active:scale-95 transition-all cursor-pointer"
                >
                  <CalendarCheck2 className="w-4 h-4 text-indigo-500" aria-hidden="true" />
                  <span>Full Plan</span>
                </button>
              </div>
            </section>

            {/* 3 Actionable Mission Cards */}
            <div className="space-y-4">
              {missions.map((mission) => (
                <article
                  key={mission.id}
                  data-testid={mission.id}
                  className="bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${mission.accentClass}`}>
                        {mission.isComplete ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        ) : (
                          mission.icon
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
                          {mission.title}
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                          {mission.description}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                      {mission.badge}
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        mission.isComplete ? 'bg-emerald-500' : 'bg-indigo-600'
                      }`}
                      style={{ width: `${mission.progressPct}%` }}
                    />
                  </div>

                  <button
                    type="button"
                    disabled={isLaunching}
                    onClick={mission.onAction}
                    className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-all active:scale-95 disabled:opacity-50 touch-manipulation cursor-pointer ${mission.btnClass}`}
                  >
                    {isLaunching ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Preparing Drill...</span>
                      </>
                    ) : (
                      <>
                        <span>{mission.ctaLabel}</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </article>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
};
