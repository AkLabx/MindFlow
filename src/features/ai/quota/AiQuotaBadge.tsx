import React, { useContext } from 'react';
import { UNSAFE_NavigationContext } from 'react-router-dom';
import { AlertCircle, Clock, MessageSquare, ArrowLeft, ChevronRight, PauseCircle } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '@/utils/cn';
import {
  formatQuotaAmount,
  getQuotaHealthTone,
} from './quotaFormatters';
import { useAiQuotaOverview, useResetCountdown } from './useAiQuotaOverview';

interface AiQuotaBadgeProps {
  featureName: string;
  compact?: boolean;
  darkSurface?: boolean;
  className?: string;
  onBeforeNavigate?: () => void;
}

const TONE_CLASSES: Record<string, { light: string; dark: string }> = {
  ok: {
    light: 'bg-white/85 border-indigo-200/80 text-indigo-950 hover:bg-white',
    dark: 'bg-slate-900/90 border-slate-700 text-slate-100 hover:bg-slate-800',
  },
  warn: {
    light: 'bg-amber-50/95 border-amber-300 text-amber-900 hover:bg-amber-100',
    dark: 'bg-amber-950/60 border-amber-700/80 text-amber-200 hover:bg-amber-900/60',
  },
  critical: {
    light: 'bg-orange-50/95 border-orange-300 text-orange-900 hover:bg-orange-100',
    dark: 'bg-orange-950/60 border-orange-700/80 text-orange-200 hover:bg-orange-900/60',
  },
  exhausted: {
    light: 'bg-rose-50/95 border-rose-300 text-rose-800 hover:bg-rose-100',
    dark: 'bg-rose-950/60 border-rose-700/80 text-rose-200 hover:bg-rose-900/60',
  },
  disabled: {
    light: 'bg-slate-100/95 border-slate-300 text-slate-700 hover:bg-slate-200',
    dark: 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800',
  },
};

function useSafeGoToAiUsage(onBeforeNavigate?: () => void) {
  const navCtx = useContext(UNSAFE_NavigationContext);
  return () => {
    triggerHaptic('light');
    onBeforeNavigate?.();
    if (navCtx?.navigator) {
      navCtx.navigator.push(ROUTES.PROFILE.AI_USAGE);
    } else if (typeof window !== 'undefined') {
      window.location.hash = `#${ROUTES.PROFILE.AI_USAGE}`;
    }
  };
}

export const AiQuotaBadge: React.FC<AiQuotaBadgeProps> = ({
  featureName,
  compact = false,
  darkSurface = false,
  className,
  onBeforeNavigate,
}) => {
  const goToAiUsage = useSafeGoToAiUsage(onBeforeNavigate);
  const { overview, getFeature } = useAiQuotaOverview();
  const feature = getFeature(featureName);

  if (!feature) return null;

  const tone = getQuotaHealthTone(feature);
  const stylePair = TONE_CLASSES[tone] || TONE_CLASSES.ok;
  const remainingLabel = formatQuotaAmount(feature.daily_remaining, feature.quota_unit, {
    compact: true,
  });
  const limitLabel = formatQuotaAmount(feature.daily_limit, feature.quota_unit, {
    compact: true,
  });

  const text = !feature.is_enabled
    ? 'Paused'
    : tone === 'exhausted'
      ? feature.weekly_limit !== null && feature.weekly_remaining === 0
        ? 'Weekly limit reached'
        : 'Daily limit reached'
      : compact
        ? `${remainingLabel} left`
        : `${remainingLabel} / ${limitLabel} left`;

  const ariaLabel = !feature.is_enabled
    ? `${feature.display_name} is temporarily paused. View AI Usage & Quota.`
    : `${feature.display_name}: ${text}. Resets at 12:00 AM IST. Tap to view full AI Usage & Quota.`;

  return (
    <button
      type="button"
      data-testid={`ai-quota-badge-${featureName}`}
      onClick={goToAiUsage}
      aria-label={ariaLabel}
      title={overview?.is_staff_tier ? 'Staff Premium Quota · Tap for details' : 'Tap for daily & weekly AI quota'}
      className={cn(
        'min-h-[44px] px-3 rounded-full border backdrop-blur-md text-[11px] font-extrabold inline-flex items-center gap-1.5 shadow-xs active:scale-95 transition-all touch-manipulation cursor-pointer shrink-0',
        darkSurface ? stylePair.dark : stylePair.light,
        className
      )}
    >
      {tone === 'exhausted' ? (
        <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      ) : tone === 'disabled' ? (
        <PauseCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      )}
      <span className="whitespace-nowrap tabular-nums">{text}</span>
      <ChevronRight className="w-3.5 h-3.5 opacity-60 shrink-0 hidden sm:inline" aria-hidden="true" />
    </button>
  );
};

interface AiQuotaExhaustedBannerProps {
  featureLabel?: string;
  message?: string | null;
  resetAt?: string | null;
  isDisabled?: boolean;
  onSwitchToChat?: () => void;
  onBack?: () => void;
  className?: string;
}

export const AiQuotaExhaustedBanner: React.FC<AiQuotaExhaustedBannerProps> = ({
  featureLabel = 'Daily voice chat',
  message,
  resetAt,
  isDisabled = false,
  onSwitchToChat,
  onBack,
  className,
}) => {
  const goToAiUsage = useSafeGoToAiUsage();
  const countdown = useResetCountdown(resetAt, !isDisabled);

  return (
    <div
      role="status"
      data-testid="ai-quota-exhausted-banner"
      className={cn(
        'w-full max-w-md mx-auto rounded-2xl border px-3.5 py-2.5 text-left shadow-sm backdrop-blur-md',
        isDisabled
          ? 'bg-slate-50/95 border-slate-300 text-slate-800 dark:bg-slate-900/95 dark:border-slate-700 dark:text-slate-100'
          : 'bg-rose-50/95 border-rose-300 text-rose-900 dark:bg-rose-950/90 dark:border-rose-800 dark:text-rose-100',
        className
      )}
    >
      <div className="flex items-start gap-2.5">
        {isDisabled ? (
          <PauseCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
        ) : (
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-xs font-extrabold leading-snug">
            {message || `${featureLabel} limit reached.`}
          </p>
          {!isDisabled && (
            <p className="text-[11px] font-semibold opacity-90 tabular-nums">
              Resets at 12:00 AM IST · in {countdown}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <button
              type="button"
              onClick={goToAiUsage}
              className="min-h-[44px] px-3 rounded-xl bg-white/90 dark:bg-slate-800 border border-current/20 text-[11px] font-extrabold active:scale-95 transition-all cursor-pointer"
            >
              View AI Quota
            </button>
            {onSwitchToChat && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onSwitchToChat();
                }}
                className="min-h-[44px] px-3 rounded-xl bg-indigo-600 text-white text-[11px] font-extrabold inline-flex items-center gap-1 active:scale-95 transition-all cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                Switch to AI Chat
              </button>
            )}
            {onBack && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onBack();
                }}
                className="min-h-[44px] px-3 rounded-xl bg-white/80 dark:bg-slate-800 border border-current/15 text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition-all cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Back
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
