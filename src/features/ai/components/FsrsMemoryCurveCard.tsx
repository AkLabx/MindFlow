import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Flame, Play, TrendingUp } from 'lucide-react';
import { useAuth } from '@/features/auth';
import { ROUTES } from '@/config/routes';
import { triggerHaptic } from '@/lib/haptics';
import { navigateWithViewTransition } from '@/lib/navigation/viewTransition';
import { useIntentPrefetch } from '@/hooks/useIntentPrefetch';
import { MINDY_NAME } from '../config/crewPersonas';
import {
  CognitiveTwinSnapshot,
  computeCognitiveTwinSnapshot,
  readCachedCognitiveTwin,
} from '../services/fsrsMasteryEngine';

export interface FsrsMemoryCurveCardProps {
  /** Source route passed in navigation state when launching Smart Daily 15 */
  returnFrom?: string;
  className?: string;
}

/**
 * Offline-First FSRS v5 Cognitive Digital Twin & Mindy's Smart Daily 15 card.
 * Relocated from MindFlow AI landing page to Today's Plan (`GK Revision Plan`) in v1.0.386.9.7.2.
 */
export const FsrsMemoryCurveCard: React.FC<FsrsMemoryCurveCardProps> = ({
  returnFrom = ROUTES.TODAYS_PLAN,
  className = '',
}) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const prefetchRoute = useIntentPrefetch();
  const [twinSnapshot, setTwinSnapshot] = useState<CognitiveTwinSnapshot | null>(null);

  useEffect(() => {
    let isMounted = true;
    readCachedCognitiveTwin(user?.id).then((cached) => {
      if (isMounted && cached) setTwinSnapshot(cached);
    });
    computeCognitiveTwinSnapshot(user?.id).then((fresh) => {
      if (isMounted) setTwinSnapshot(fresh);
    });
    return () => {
      isMounted = false;
    };
  }, [user?.id]);

  const handleLaunchSmartDaily15 = () => {
    triggerHaptic('medium');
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

  return (
    <section
      aria-label="Cognitive Digital Twin and Smart Daily 15"
      data-testid="fsrs-memory-curve-card"
      className={`rounded-3xl border border-rose-200/70 dark:border-rose-900/50 bg-gradient-to-br from-rose-50/80 via-white to-indigo-50/60 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/40 p-4 sm:p-5 shadow-xs ${className}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-rose-600 dark:text-rose-400">
            <Flame className="w-3.5 h-3.5" />
            <span>{MINDY_NAME}&apos;s Forgetting-Curve Engine (FSRS v5)</span>
          </div>
          <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-snug">
            {twinSnapshot?.smartDaily15.headline ?? 'Analyzing your local MindFlowDB memory curve…'}
          </h3>
          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/90 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
              Readiness: {twinSnapshot ? `${twinSnapshot.readinessScore}%` : '—'}
            </span>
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

        <button
          type="button"
          onPointerDown={() => prefetchRoute('quiz-config')}
          onClick={handleLaunchSmartDaily15}
          className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shrink-0 active:scale-95 transition-transform shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>Smart Daily 15</span>
        </button>
      </div>
    </section>
  );
};

export default FsrsMemoryCurveCard;
