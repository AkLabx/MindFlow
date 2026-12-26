import type { AiQuotaFeatureOverview, AiQuotaUnit } from './types';

export type QuotaHealthTone = 'ok' | 'warn' | 'critical' | 'exhausted' | 'disabled';

/**
 * Formats a duration in seconds compactly (`0s`, `45s`, `12m 07s`, `2h 05m`, `120m`).
 */
export function formatQuotaSeconds(totalSeconds: number, { compact = false } = {}): string {
  const safe = Math.max(0, Math.round(Number(totalSeconds) || 0));
  if (safe === 0) return compact ? '0s' : '0s';
  if (safe < 60) return `${safe}s`;

  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;

  if (compact && hours >= 1 && secs === 0) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  if (compact && hours >= 1) {
    return `${hours}h ${mins}m`;
  }
  if (compact && secs === 0) {
    return `${Math.floor(safe / 60)}m`;
  }
  if (hours >= 1 && secs === 0) {
    return `${Math.floor(safe / 60)}m`;
  }
  const totalMins = Math.floor(safe / 60);
  if (secs === 0) return `${totalMins}m`;
  return `${totalMins}m ${String(secs).padStart(2, '0')}s`;
}

/**
 * Formats any quota amount using the feature's `quota_unit` (`seconds` | `requests` | `tokens`).
 */
export function formatQuotaAmount(
  value: number,
  unit: AiQuotaUnit,
  options?: { compact?: boolean; includeUnitLabel?: boolean }
): string {
  const safe = Math.max(0, Math.round(Number(value) || 0));
  if (unit === 'seconds') {
    return formatQuotaSeconds(safe, { compact: options?.compact });
  }
  if (unit === 'tokens') {
    const formatted =
      safe >= 1_000_000
        ? `${(safe / 1_000_000).toFixed(1)}M`
        : safe >= 1000
          ? `${(safe / 1000).toFixed(1)}k`
          : safe.toLocaleString();
    return options?.includeUnitLabel ? `${formatted} tok` : formatted;
  }
  const num = safe.toLocaleString();
  if (options?.includeUnitLabel) {
    return safe === 1 ? `${num} req` : `${num} reqs`;
  }
  return num;
}

/**
 * Returns the remaining percentage (0–100) and used percentage (0–100).
 */
export function computeQuotaUtilization(used: number, limit: number): {
  usedPct: number;
  remainingPct: number;
} {
  const safeLimit = Math.max(0, Number(limit) || 0);
  const safeUsed = Math.max(0, Number(used) || 0);
  if (safeLimit === 0) {
    return { usedPct: 100, remainingPct: 0 };
  }
  const usedPct = Math.min(100, Math.round((safeUsed / safeLimit) * 100));
  return { usedPct, remainingPct: Math.max(0, 100 - usedPct) };
}

/**
 * Semantic health tone driven by utilization percentage & enabled flag.
 */
export function getQuotaHealthTone(
  feature: Pick<AiQuotaFeatureOverview, 'is_enabled' | 'daily_used' | 'daily_limit' | 'weekly_limit' | 'weekly_remaining'>
): QuotaHealthTone {
  if (!feature.is_enabled) return 'disabled';
  if (feature.daily_limit <= 0 || feature.daily_used >= feature.daily_limit) return 'exhausted';
  if (feature.weekly_limit !== null && feature.weekly_remaining !== null && feature.weekly_remaining <= 0) {
    return 'exhausted';
  }
  const { usedPct } = computeQuotaUtilization(feature.daily_used, feature.daily_limit);
  if (usedPct >= 90) return 'critical';
  if (usedPct >= 75) return 'warn';
  return 'ok';
}

export function parseQuotaResetAtMs(resetAtIso?: string | null): number | null {
  if (!resetAtIso || typeof resetAtIso !== 'string') return null;
  const ms = Date.parse(resetAtIso);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Returns fallback next midnight IST (`00:00:00+05:30`) epoch ms when offline or absent.
 */
export function getNextIstMidnightMs(nowMs: number = Date.now()): number {
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  const shifted = new Date(nowMs + IST_OFFSET_MS);
  const nextMidnightShifted = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate() + 1,
    0,
    0,
    0,
    0
  );
  return nextMidnightShifted - IST_OFFSET_MS;
}

/**
 * Formats remaining countdown to `resetAtIso` as `HH:MM:SS` (e.g. `01:02:45`).
 */
export function formatCountdownToIso(resetAtIso?: string | null, nowMs: number = Date.now()): string {
  const targetMs = parseQuotaResetAtMs(resetAtIso) ?? getNextIstMidnightMs(nowMs);
  const diffSec = Math.max(0, Math.floor((targetMs - nowMs) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Formats `YYYY-MM-DD` (IST date string) into compact weekday/date label (`Sat`, `26 Dec`).
 */
export function formatIstDayLabel(isoDate: string): { weekday: string; dayNum: string } {
  const parsed = Date.parse(`${isoDate}T00:00:00+05:30`);
  if (!Number.isFinite(parsed)) {
    return { weekday: isoDate.slice(5), dayNum: '' };
  }
  const d = new Date(parsed);
  try {
    return {
      weekday: new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short' }).format(d),
      dayNum: new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric' }).format(d),
    };
  } catch {
    return { weekday: isoDate.slice(8, 10), dayNum: '' };
  }
}

export function formatTierBadgeLabel(tier?: string | null, isStaffTier?: boolean): string {
  if (isStaffTier || tier === 'staff_premium') return 'STAFF · Premium Quota';
  const norm = String(tier || 'free').trim().toLowerCase();
  if (norm === 'pro' || norm === 'premium') return norm.toUpperCase();
  if (norm === 'plus' || norm === 'spark') return 'PLUS';
  return 'FREE';
}
