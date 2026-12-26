import React from 'react';
import { RefreshCw, ArrowUpRight } from 'lucide-react';
import { PlanItem } from '../types';

interface SpacedRetentionCardProps {
  spacedItems: PlanItem[];
  onStartDrill: () => void;
  isLaunching: boolean;
}

export const SpacedRetentionCard: React.FC<SpacedRetentionCardProps> = ({
  spacedItems,
  onStartDrill,
  isLaunching
}) => {
  const count = spacedItems.length;
  const overdueCount = spacedItems.filter((item) => item.isOverdue).length;
  const launchCount = Math.min(25, count);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col justify-between relative overflow-hidden">
      <div>
        <div className="flex items-center justify-between mb-3">
          <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-900/40 text-violet-600 dark:text-violet-400 flex items-center justify-center">
            <RefreshCw className="w-5 h-5" aria-hidden="true" />
          </div>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            {count} Due{overdueCount > 0 ? ` · ${overdueCount} Overdue` : ''}
          </span>
        </div>

        <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-1 text-left">
          Retention Radar
        </h3>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mb-4 text-left leading-relaxed">
          {count > 0
            ? 'FSRS v5 power-law recall checks queued before your memory retrievability dips below target.'
            : 'All spaced-repetition intervals are healthy right now. Complete a quiz to grow your review curve.'}
        </p>

        {count > 0 ? (
          <div className="space-y-2 mb-4 text-left">
            {spacedItems.slice(0, 3).map((item, idx) => (
              <div
                key={item.id || idx}
                className="text-xs p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2"
              >
                <div className="truncate flex-1 font-medium text-slate-700 dark:text-slate-200">
                  {item.sourceReason}
                </div>
                <span className="text-[10px] shrink-0 font-semibold text-violet-600 dark:text-violet-400 bg-violet-50 dark:bg-violet-950/50 px-2 py-0.5 rounded-md">
                  {item.subject}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-1.5 mb-4 text-center">
            <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <div className="text-[10px] text-slate-400 font-medium">Day 1</div>
              <div className="text-xs font-bold text-violet-600 dark:text-violet-400">Recall</div>
            </div>
            <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <div className="text-[10px] text-slate-400 font-medium">Day 3</div>
              <div className="text-xs font-bold text-violet-600 dark:text-violet-400">Check</div>
            </div>
            <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <div className="text-[10px] text-slate-400 font-medium">Day 7</div>
              <div className="text-xs font-bold text-violet-600 dark:text-violet-400">Anchor</div>
            </div>
            <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
              <div className="text-[10px] text-slate-400 font-medium">Day 30</div>
              <div className="text-xs font-bold text-violet-600 dark:text-violet-400">Master</div>
            </div>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onStartDrill}
        disabled={isLaunching || count === 0}
        className="w-full min-h-[44px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-95 bg-violet-50 text-violet-700 hover:bg-violet-100 dark:bg-violet-950/40 dark:text-violet-300 dark:hover:bg-violet-900/40 border border-violet-200 dark:border-violet-900/50 disabled:opacity-40 disabled:cursor-not-allowed touch-manipulation cursor-pointer"
      >
        <span>{count > 0 ? `Refresh Due Memory (${launchCount} Qs)` : 'All Reviews Caught Up'}</span>
        <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
};
