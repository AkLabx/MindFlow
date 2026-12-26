import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Flame, Play, TrendingUp, SlidersHorizontal, Loader2, Clock } from 'lucide-react';
import { useAuth } from '@/features/auth';
import { ROUTES } from '@/config/routes';
import { triggerHaptic } from '@/lib/haptics';
import { navigateWithViewTransition } from '@/lib/navigation/viewTransition';
import { useIntentPrefetch } from '@/hooks/useIntentPrefetch';
import { MASTERY_CACHE_UPDATED_EVENT } from '@/features/quiz/services/masteryService';
import { MINDY_NAME } from '../config/crewPersonas';
import {
  CognitiveTwinSnapshot,
  computeCognitiveTwinSnapshot,
  computeRetentionCurve,
  readCachedCognitiveTwin,
} from '../services/fsrsMasteryEngine';

export interface FsrsMemoryCurveCardProps {
  /** Source route passed in navigation state when customizing Smart Daily 15 */
  returnFrom?: string;
  /** Direct 1-tap drill launcher wired from `useTodaysPlan.startSmartDaily15` */
  onLaunchSmartDaily15?: () => void;
  /** Loading state during 1-tap session hydration */
  isLaunching?: boolean;
  /** Optional authoritative due count from parent plan state */
  dueNowCount?: number;
  /** Optional authoritative overdue count from parent plan state */
  overdueCount?: number;
  className?: string;
}

/**
 * Offline-First FSRS v5 Cognitive Digital Twin & Mindy's Smart Daily 15 card.
 * Displays real power-law forgetting-curve decay projections and launches 1-tap drills.
 */
export const FsrsMemoryCurveCard: React.FC<FsrsMemoryCurveCardProps> = ({
  returnFrom = ROUTES.TODAYS_PLAN,
  onLaunchSmartDaily15,
  isLaunching = false,
  dueNowCount,
  overdueCount,
  className = '',
}) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const prefetchRoute = useIntentPrefetch();
  const [twinSnapshot, setTwinSnapshot] = useState<CognitiveTwinSnapshot | null>(null);

  useEffect(() => {
    let isMounted = true;
    const refreshTwin = () => {
      readCachedCognitiveTwin(user?.id).then((cached) => {
        if (isMounted && cached) setTwinSnapshot(cached);
      });
      computeCognitiveTwinSnapshot(user?.id).then((fresh) => {
        if (isMounted) setTwinSnapshot(fresh);
      });
    };
    refreshTwin();
    window.addEventListener(MASTERY_CACHE_UPDATED_EVENT, refreshTwin);
    return () => {
      isMounted = false;
      window.removeEventListener(MASTERY_CACHE_UPDATED_EVENT, refreshTwin);
    };
  }, [user?.id]);

  const navigateToQuizConfig = () => {
    const focusSubjects = twinSnapshot?.smartDaily15.focusSubjects ?? [];
    const params = new URLSearchParams();
    params.set('count', '15');
    if (focusSubjects.length > 0) {
      params.set('subject', focusSubjects[0]);
    }
    navigateWithViewTransition(navigate, `${ROUTES.QUIZ.CONFIG}?${params.toString()}`, {
      state: { from: returnFrom, smartDaily15: true, focusSubjects },
    });
  };

  const handleLaunchSmartDaily15 = () => {
    triggerHaptic('medium');
    if (onLaunchSmartDaily15) {
      onLaunchSmartDaily15();
      return;
    }
    navigateToQuizConfig();
  };

  const effectiveDue = dueNowCount ?? twinSnapshot?.dueNowCount ?? 0;
  const effectiveOverdue = overdueCount ?? twinSnapshot?.overdueCount ?? 0;
  const retentionCurve =
    twinSnapshot?.retentionCurve && twinSnapshot.retentionCurve.length > 0
      ? twinSnapshot.retentionCurve
      : computeRetentionCurve(twinSnapshot?.avgStabilityDays ?? 3);

  return (
    <section
      aria-label="Cognitive Digital Twin and Smart Daily 15"
      data-testid="fsrs-memory-curve-card"
      className={`rounded-3xl border border-rose-200/70 dark:border-rose-900/50 bg-gradient-to-br from-rose-50/80 via-white to-indigo-50/60 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/40 p-4 sm:p-5 shadow-xs space-y-4 ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-rose-600 dark:text-rose-400">
            <Flame className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{MINDY_NAME}&apos;s Forgetting-Curve Engine (FSRS v5)</span>
          </div>
          <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-snug">
            {twinSnapshot?.smartDaily15.headline ?? 'Analyzing your local MindFlowDB memory curve…'}
          </h3>
          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/90 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
              Readiness: {twinSnapshot ? `${twinSnapshot.readinessScore}%` : '—'}
            </span>
            {effectiveDue > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/60">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                {effectiveDue} due{effectiveOverdue > 0 ? ` (${effectiveOverdue} overdue)` : ''}
              </span>
            )}
            {twinSnapshot && twinSnapshot.smartDaily15.estimatedGainMarks > 0 && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60">
                +{twinSnapshot.smartDaily15.estimatedGainMarks} est. net marks recovery
              </span>
            )}
            {twinSnapshot && twinSnapshot.decayingNodes.length > 0 && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60">
                {twinSnapshot.decayingNodes.length} decaying topic
                {twinSnapshot.decayingNodes.length === 1 ? '' : 's'}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isLaunching}
            onPointerDown={() => {
              if (!onLaunchSmartDaily15) prefetchRoute('quiz-config');
            }}
            onClick={handleLaunchSmartDaily15}
            className="flex-1 sm:flex-initial min-h-[46px] px-4 py-2.5 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 active:scale-95 transition-transform shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 disabled:opacity-50 touch-manipulation cursor-pointer"
          >
            {isLaunching ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            )}
            <span>Smart Daily 15</span>
          </button>

          <button
            type="button"
            onPointerDown={() => prefetchRoute('quiz-config')}
            onClick={navigateToQuizConfig}
            aria-label="Customize Smart Daily 15 filters"
            title="Customize in Quiz Studio"
            className="min-w-[46px] min-h-[46px] rounded-2xl bg-white/90 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 touch-manipulation cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Power-Law Forgetting Curve Projection */}
      <div
        role="img"
        aria-label={`FSRS v5 projected recall curve at stability ${twinSnapshot?.avgStabilityDays ?? 3} days: ${retentionCurve.map((p) => `${p.label} ${p.retrievabilityPct}%`).join(', ')}`}
        className="pt-2 border-t border-slate-200/70 dark:border-slate-800/80"
      >
        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
          <span>Projected Memory Decay Curve</span>
          <span>Avg Stability (S): {twinSnapshot?.avgStabilityDays ?? 3.0}d</span>
        </div>
        <div className="grid grid-cols-6 gap-2 items-end h-16">
          {retentionCurve.map((point) => {
            const barColor =
              point.retrievabilityPct >= 85
                ? 'bg-emerald-500'
                : point.retrievabilityPct >= 65
                  ? 'bg-amber-500'
                  : 'bg-rose-500';
            return (
              <div key={point.day} className="flex flex-col items-center gap-1 h-full justify-end">
                <span className="text-[10px] font-bold text-slate-700 dark:text-slate-200 tabular-nums leading-none">
                  {point.retrievabilityPct}%
                </span>
                <div className="w-full h-8 bg-slate-200/60 dark:bg-slate-800 rounded-md overflow-hidden flex items-end">
                  <div
                    className={`w-full rounded-t-md transition-all duration-500 ${barColor}`}
                    style={{ height: `${Math.max(10, point.retrievabilityPct)}%` }}
                  />
                </div>
                <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 leading-none">
                  {point.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default FsrsMemoryCurveCard;
