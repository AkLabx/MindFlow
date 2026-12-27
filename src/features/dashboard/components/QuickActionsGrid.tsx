import React from 'react';
import { QUICK_ACTIONS } from '../constants/sscDashboardConfig';
import { QuickActionOverride } from '@/config/remoteConfigSchema';
import { BookOpen, SlidersHorizontal, Languages, RotateCcw, ChevronRight } from 'lucide-react';

interface QuickActionsGridProps {
  onActionClick: (action: string) => void;
  overrides?: QuickActionOverride[];
}

const IconMap: Record<string, React.ElementType> = {
  BookOpen,
  SlidersHorizontal,
  Languages,
  RotateCcw,
};

export const QuickActionsGrid: React.FC<QuickActionsGridProps> = ({
  onActionClick,
  overrides,
}) => {
  const overrideMap = React.useMemo(() => {
    const map = new Map<string, QuickActionOverride>();
    if (Array.isArray(overrides)) {
      overrides.forEach((item) => {
        if (item?.id) map.set(item.id, item);
      });
    }
    return map;
  }, [overrides]);

  const visibleActions = React.useMemo(
    () =>
      QUICK_ACTIONS.filter((item) => {
        const override = overrideMap.get(item.action);
        return override?.enabled !== false;
      }),
    [overrideMap]
  );

  if (visibleActions.length === 0) {
    return null;
  }

  return (
    <section className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)] dark:shadow-none p-3.5 sm:p-4.5 flex flex-col gap-3 relative z-10 scroll-mb-28">
      <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white px-0.5">Quick Actions</h2>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        {visibleActions.map((item) => {
          const Icon = IconMap[item.icon] || BookOpen;
          const override = overrideMap.get(item.action);
          const displayTitle = override?.label?.trim() || item.title;
          const badge = override?.badge?.trim() || '';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onActionClick(item.action)}
              className={`group relative flex flex-col items-start justify-between p-3.5 sm:p-4.5 min-h-[108px] sm:min-h-[125px] text-left rounded-xl bg-white dark:bg-slate-900 shadow-xs hover:shadow-sm border ${item.borderClass} ${item.hoverBorder} transition-all w-full cursor-pointer active:scale-95 touch-manipulation scroll-mb-28 overflow-hidden`}
            >
              <div
                className={`absolute inset-0 rounded-xl bg-gradient-to-br ${item.gradient} pointer-events-none opacity-80`}
              />
              <div className="relative z-10 flex items-start justify-between gap-2 w-full">
                <div className={`p-2 sm:p-2.5 rounded-xl ${item.bgClass} border ${item.borderClass} shadow-xs group-hover:scale-105 transition-transform`}>
                  <Icon className={`w-5 h-5 sm:w-6 sm:h-6 ${item.textClass}`} strokeWidth={2.2} />
                </div>
                {badge && (
                  <span
                    data-testid={`quick-action-badge-${item.action}`}
                    className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wide bg-indigo-600 text-white shadow-xs shrink-0"
                  >
                    {badge}
                  </span>
                )}
              </div>
              <div className="flex flex-col items-start mt-auto w-full pt-2.5 relative z-10">
                <span className="font-bold text-xs sm:text-sm text-slate-800 dark:text-slate-200 transition-colors leading-snug">
                  {displayTitle}
                </span>
                <div className="flex items-center justify-between w-full mt-0.5 sm:mt-1">
                  <span className="block text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium pr-2">
                    {item.subtitle}
                  </span>
                  <ChevronRight className={`w-4 h-4 sm:w-5 sm:h-5 ${item.textClass} opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-300 ease-out shrink-0`} />
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
