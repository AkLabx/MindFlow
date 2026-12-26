import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Radio,
  MessageSquare,
  Volume2,
  GraduationCap,
  Calendar,
  Sparkles,
  RefreshCw,
  Clock,
  ShieldCheck,
  Crown,
  UserCheck,
  AlertCircle,
  PauseCircle,
  WifiOff,
  RotateCcw,
  ArrowUpRight,
} from 'lucide-react';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';
import { ROUTES } from '@/config/routes';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '@/utils/cn';
import {
  computeQuotaUtilization,
  formatIstDayLabel,
  formatQuotaAmount,
  formatTierBadgeLabel,
  getQuotaHealthTone,
  useAiQuotaOverview,
  useResetCountdown,
} from '@/features/ai/quota';
import type { AiQuotaDailyPoint, AiQuotaFeatureOverview } from '@/features/ai/quota';

type WeeklyWindow = 'rolling_7d' | 'calendar_week';

function renderFeatureIcon(iconKey: string) {
  switch (iconKey) {
    case 'radio':
      return <Radio className="w-4 h-4" aria-hidden="true" />;
    case 'message':
      return <MessageSquare className="w-4 h-4" aria-hidden="true" />;
    case 'volume':
      return <Volume2 className="w-4 h-4" aria-hidden="true" />;
    case 'graduation':
      return <GraduationCap className="w-4 h-4" aria-hidden="true" />;
    case 'calendar':
      return <Calendar className="w-4 h-4" aria-hidden="true" />;
    default:
      return <Sparkles className="w-4 h-4" aria-hidden="true" />;
  }
}

function getFeatureRoute(featureName: string): { route: string; label: string } | null {
  switch (featureName) {
    case 'live_talk':
      return { route: ROUTES.AI_ROUTES.TALK, label: 'Open Live Talk' };
    case 'chat':
      return { route: ROUTES.AI_ROUTES.CHAT, label: 'Open AI Chat' };
    default:
      return null;
  }
}

const ICON_BG_BY_TONE: Record<string, string> = {
  ok: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400',
  warn: 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400',
  critical: 'bg-orange-50 dark:bg-orange-950/60 text-orange-600 dark:text-orange-400',
  exhausted: 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400',
  disabled: 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400',
};

const BAR_FILL_BY_TONE: Record<string, string> = {
  ok: 'bg-indigo-600 dark:bg-indigo-500',
  warn: 'bg-amber-500 dark:bg-amber-400',
  critical: 'bg-orange-500 dark:bg-orange-400',
  exhausted: 'bg-rose-600 dark:bg-rose-500',
  disabled: 'bg-slate-400 dark:bg-slate-600',
};

interface FeatureQuotaCardProps {
  feature: AiQuotaFeatureOverview;
  weeklyWindow: WeeklyWindow;
  todayIst: string;
  onNavigate: (route: string) => void;
}

const FeatureQuotaCard: React.FC<FeatureQuotaCardProps> = ({
  feature,
  weeklyWindow,
  todayIst,
  onNavigate,
}) => {
  const [selectedDay, setSelectedDay] = useState<AiQuotaDailyPoint | null>(null);
  const tone = getQuotaHealthTone(feature);
  const { usedPct } = computeQuotaUtilization(feature.daily_used, feature.daily_limit);

  const visibleSeries = useMemo(() => {
    const all = Array.isArray(feature.daily_series) ? feature.daily_series : [];
    if (weeklyWindow === 'calendar_week') {
      return all.filter((p) => p.in_calendar_week);
    }
    return all.slice(-7);
  }, [feature.daily_series, weeklyWindow]);

  const weeklyUsed =
    weeklyWindow === 'calendar_week'
      ? feature.calendar_week_used
      : feature.rolling_7d_used;
  const maxBarValue = useMemo(() => {
    const peak = visibleSeries.reduce((m, p) => Math.max(m, p.used, p.actual_used), 0);
    return Math.max(peak, feature.quota_unit === 'seconds' ? 60 : 1);
  }, [visibleSeries, feature.quota_unit]);

  const action = getFeatureRoute(feature.feature_name);
  const weeklyCapPct =
    feature.weekly_limit !== null && feature.weekly_limit > 0
      ? computeQuotaUtilization(feature.calendar_week_used, feature.weekly_limit).usedPct
      : null;

  return (
    <article
      data-testid={`ai-quota-card-${feature.feature_name}`}
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-4 space-y-4 transition-colors"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div
            className={cn(
              'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
              ICON_BG_BY_TONE[tone]
            )}
          >
            {renderFeatureIcon(feature.icon_key)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                {feature.display_name}
              </h3>
              {!feature.is_enabled && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold">
                  <PauseCircle className="w-3 h-3" aria-hidden="true" />
                  Paused
                </span>
              )}
              {feature.is_enabled && tone === 'exhausted' && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                  <AlertCircle className="w-3 h-3" aria-hidden="true" />
                  Limit Reached
                </span>
              )}
            </div>
            {feature.description && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {feature.description}
              </p>
            )}
          </div>
        </div>

        {action && feature.is_enabled && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onNavigate(action.route);
            }}
            aria-label={action.label}
            className="min-w-[44px] min-h-[44px] px-2.5 sm:px-3 rounded-xl border border-indigo-200/80 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 text-xs font-bold inline-flex items-center justify-center gap-1 shrink-0 active:scale-95 transition-all cursor-pointer"
          >
            <span className="hidden sm:inline">{action.label}</span>
            <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Today's Usage Progress */}
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="font-bold text-slate-700 dark:text-slate-300">Today (IST)</span>
          <span className="font-extrabold text-slate-900 dark:text-white tabular-nums">
            {formatQuotaAmount(feature.daily_used, feature.quota_unit, { includeUnitLabel: false })}{' '}
            <span className="font-semibold text-slate-400 dark:text-slate-500">
              / {formatQuotaAmount(feature.daily_limit, feature.quota_unit, { compact: true, includeUnitLabel: true })}
            </span>
          </span>
        </div>

        <div
          role="progressbar"
          aria-valuenow={usedPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${feature.display_name} daily usage ${usedPct}%`}
          className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
        >
          <div
            className={cn('h-full rounded-full transition-all duration-300', BAR_FILL_BY_TONE[tone])}
            style={{ width: `${Math.max(usedPct, feature.daily_used > 0 ? 4 : 0)}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold">
          <span
            className={cn(
              'tabular-nums',
              tone === 'exhausted'
                ? 'text-rose-600 dark:text-rose-400'
                : tone === 'warn' || tone === 'critical'
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
            )}
          >
            {formatQuotaAmount(feature.daily_remaining, feature.quota_unit, { includeUnitLabel: true })} remaining today
          </span>

          {feature.daily_reset_credit > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Admin reset (+{formatQuotaAmount(feature.daily_reset_credit, feature.quota_unit, { compact: true })})
            </span>
          )}
        </div>
      </div>

      {/* Optional Weekly Cap Progress */}
      {feature.weekly_limit !== null && weeklyCapPct !== null && (
        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-800 px-3 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span className="text-slate-600 dark:text-slate-300">Weekly Cap (Mon–Sun IST)</span>
            <span className="text-slate-900 dark:text-white tabular-nums">
              {formatQuotaAmount(feature.calendar_week_used, feature.quota_unit, { compact: true })} /{' '}
              {formatQuotaAmount(feature.weekly_limit, feature.quota_unit, { compact: true, includeUnitLabel: true })}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
            <div
              className="h-full rounded-full bg-indigo-500 transition-all duration-300"
              style={{ width: `${Math.max(weeklyCapPct, feature.calendar_week_used > 0 ? 4 : 0)}%` }}
            />
          </div>
        </div>
      )}

      {/* Weekly 7-Day Activity Chart */}
      <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-600 dark:text-slate-300">
            {weeklyWindow === 'calendar_week' ? 'This Week (Mon–Sun IST)' : 'Last 7 Days (IST)'}
          </span>
          <span className="font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
            Total: {formatQuotaAmount(weeklyUsed, feature.quota_unit, { includeUnitLabel: true })}
          </span>
        </div>

        <div
          className="grid gap-0.5 sm:gap-1.5 items-end pt-1 -mx-1"
          style={{ gridTemplateColumns: `repeat(${Math.max(visibleSeries.length, 1)}, minmax(0, 1fr))` }}
        >
          {visibleSeries.map((pt) => {
            const pct = pt.used > 0 ? Math.max(10, Math.round((pt.used / maxBarValue) * 100)) : 4;
            const { weekday, dayNum } = formatIstDayLabel(pt.usage_date);
            const isToday = pt.usage_date === todayIst;
            const isSelected = selectedDay?.usage_date === pt.usage_date;
            return (
              <button
                key={pt.usage_date}
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setSelectedDay(isSelected ? null : pt);
                }}
                aria-label={`${weekday} ${dayNum}: ${formatQuotaAmount(pt.used, feature.quota_unit, { includeUnitLabel: true })}`}
                className="flex flex-col items-center gap-1 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg p-0.5 cursor-pointer group active:scale-95 transition-transform"
              >
                <div className="w-full h-16 flex items-end justify-center">
                  <div
                    className={cn(
                      'w-full max-w-[26px] rounded-t-lg transition-all',
                      pt.used > 0
                        ? isToday || isSelected
                          ? 'bg-indigo-600 dark:bg-indigo-400'
                          : 'bg-indigo-300/90 dark:bg-indigo-700/80 group-hover:bg-indigo-500'
                        : 'bg-slate-100 dark:bg-slate-800'
                    )}
                    style={{ height: `${pct}%` }}
                  />
                </div>
                <span
                  className={cn(
                    'text-[10px] font-bold leading-none tabular-nums',
                    isToday
                      ? 'text-indigo-600 dark:text-indigo-400'
                      : 'text-slate-500 dark:text-slate-400'
                  )}
                >
                  {isToday ? 'Today' : weekday}
                </span>
                <span className="text-[10px] font-medium text-slate-400 dark:text-slate-500 leading-none tabular-nums">
                  {dayNum}
                </span>
              </button>
            );
          })}
        </div>

        {selectedDay && (
          <div
            role="status"
            className="rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-800/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
          >
            <span className="font-bold text-indigo-900 dark:text-indigo-200">
              {selectedDay.usage_date} (IST)
            </span>
            <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
              Billable: {formatQuotaAmount(selectedDay.used, feature.quota_unit, { includeUnitLabel: true })}
              {selectedDay.reset_credit > 0
                ? ` · Raw: ${formatQuotaAmount(selectedDay.actual_used, feature.quota_unit, { compact: true })}`
                : ''}
            </span>
          </div>
        )}
      </div>
    </article>
  );
};

export const AiUsagePage: React.FC = () => {
  const navigate = useNavigate();
  const [weeklyWindow, setWeeklyWindow] = useState<WeeklyWindow>('rolling_7d');
  const { overview, isLoading, isFetching, error, isOfflineFallback, refetch } = useAiQuotaOverview();
  const countdown = useResetCountdown(overview?.reset_at, Boolean(overview));

  const tierLabel = formatTierBadgeLabel(overview?.tier, overview?.is_staff_tier);

  return (
    <div className="min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 pb-32 md:pb-20 scroll-mb-28 overflow-x-clip transition-colors duration-200">
      <DedicatedPageHeader
        title="AI Usage & Quota"
        onBack={() => navigate(ROUTES.PROFILE.ROOT)}
        backLabel="Back to Profile"
        maxWidthClass="max-w-2xl"
        rightActions={
          <button
            type="button"
            data-testid="ai-usage-refresh-btn"
            onClick={() => {
              triggerHaptic('light');
              void refetch();
            }}
            disabled={isFetching}
            aria-label="Refresh AI usage quota"
            className="min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={cn('w-4 h-4', isFetching && 'animate-spin')} aria-hidden="true" />
          </button>
        }
      />

      <main className="max-w-2xl mx-auto px-4 pt-4 space-y-4">
        {isOfflineFallback && (
          <div
            role="status"
            className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 px-3.5 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-200 flex items-center gap-2"
          >
            <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Showing cached usage snapshot while offline. Live totals sync automatically on reconnect.</span>
          </div>
        )}

        {/* Tier & Midnight IST Reset Hero Card */}
        <section
          aria-label="Active AI Quota Plan"
          className="rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-violet-700 text-white p-5 shadow-lg shadow-indigo-600/15 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              data-testid="ai-usage-tier-badge"
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/25 text-xs font-extrabold tracking-wide"
            >
              {overview?.is_staff_tier ? (
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              ) : overview?.is_premium ? (
                <Crown className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{tierLabel}</span>
            </span>

            {overview?.usage_date_ist && (
              <span className="text-[11px] font-bold text-indigo-100 tabular-nums">
                {overview.usage_date_ist} (IST)
              </span>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-200">
                Daily Reset Countdown
              </p>
              <p
                data-testid="ai-usage-reset-countdown"
                className="text-2xl sm:text-3xl font-black font-mono tracking-tight tabular-nums"
              >
                {countdown}
              </p>
              <p className="text-xs font-medium text-indigo-100 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Resets every night at 12:00 AM IST · Exact cumulative billing</span>
              </p>
            </div>
          </div>
        </section>

        {/* Weekly Window Switcher */}
        <div
          role="tablist"
          aria-label="Weekly activity window"
          className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
        >
          {([
            { id: 'rolling_7d', label: 'Last 7 Days' },
            { id: 'calendar_week', label: 'This Week (Mon–Sun)' },
          ] as const).map((tab) => {
            const active = weeklyWindow === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`ai-usage-window-${tab.id}`}
                onClick={() => {
                  triggerHaptic('selection');
                  setWeeklyWindow(tab.id);
                }}
                className={cn(
                  'min-h-[44px] px-3 rounded-xl text-xs font-extrabold transition-all active:scale-95 cursor-pointer',
                  active
                    ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Loading / Error / Feature Cards */}
        {isLoading ? (
          <div className="space-y-3" aria-label="Loading AI quota overview">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-44 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-pulse"
              />
            ))}
          </div>
        ) : error && !overview ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 p-6 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" aria-hidden="true" />
            <div className="space-y-1">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Could not load AI quota
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Please check your internet connection and try again.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refetch()}
              className="min-h-[44px] px-5 rounded-xl bg-indigo-600 text-white text-xs font-extrabold active:scale-95 cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : overview && overview.features.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No AI features are currently configured.
          </div>
        ) : (
          <div className="space-y-3">
            {overview?.features.map((feature) => (
              <FeatureQuotaCard
                key={feature.feature_name}
                feature={feature}
                weeklyWindow={weeklyWindow}
                todayIst={overview.usage_date_ist}
                onNavigate={(route) => navigate(route)}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
};

export default AiUsagePage;
