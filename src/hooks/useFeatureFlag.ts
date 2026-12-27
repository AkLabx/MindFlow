import { useEffect, useState } from 'react';
import { FeatureFlagRow } from '@/config/remoteConfigSchema';
import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { useAuth } from '@/features/auth/context/AuthContext';

export interface EvaluateFeatureFlagOptions {
  isAdmin: boolean;
  nowMs?: number;
  fallback?: boolean;
}

const MAX_BOUNDARY_TIMEOUT_MS = 86_400_000; // 24h cap for safe browser setTimeout scheduling

/**
 * Pure evaluator for Tier 2 `public.app_feature_flags` rows.
 * Safe to call offline and in unit tests without React context.
 */
export function evaluateFeatureFlag(
  flag: FeatureFlagRow | null | undefined,
  options: EvaluateFeatureFlagOptions
): boolean {
  if (!flag) return options.fallback ?? false;
  if (!flag.is_enabled) return false;
  if (flag.admin_only_beta && !options.isAdmin) return false;

  const now = options.nowMs ?? Date.now();

  if (flag.starts_at) {
    const startMs = Date.parse(flag.starts_at);
    if (Number.isFinite(startMs) && now < startMs) return false;
  }

  if (flag.ends_at) {
    const endMs = Date.parse(flag.ends_at);
    if (Number.isFinite(endMs) && now >= endMs) return false;
  }

  return true;
}

function getNextBoundaryDelayMs(flag: FeatureFlagRow | null | undefined, nowMs: number): number | null {
  if (!flag || !flag.is_enabled) return null;

  const candidates: number[] = [];
  if (flag.starts_at) {
    const startMs = Date.parse(flag.starts_at);
    if (Number.isFinite(startMs) && startMs > nowMs) {
      candidates.push(startMs - nowMs);
    }
  }
  if (flag.ends_at) {
    const endMs = Date.parse(flag.ends_at);
    if (Number.isFinite(endMs) && endMs > nowMs) {
      candidates.push(endMs - nowMs);
    }
  }

  if (candidates.length === 0) return null;
  const nextDelay = Math.min(...candidates);
  return nextDelay > 0 && nextDelay <= MAX_BOUNDARY_TIMEOUT_MS ? nextDelay : null;
}

/**
 * Reads and evaluates a Tier 2 feature flag offline-safely against admin role and schedule window.
 * Falls back cleanly if rendered outside `<AuthProvider>`.
 */
export function useFeatureFlag(flagKey: string, fallback = false): boolean {
  const flag = useAppConfigStore((state) => state.featureFlags[flagKey]);

  // `useAuth()` calls `useContext(AuthContext)` unconditionally before throwing when outside provider,
  // preserving React Rules of Hooks while remaining safe in isolated unit tests/renderers.
  let isAdmin = false;
  try {
    isAdmin = useAuth().isAdmin;
  } catch {
    isAdmin = false;
  }

  const [tickNow, setTickNow] = useState<number>(() => Date.now());

  useEffect(() => {
    const now = Date.now();
    const delayMs = getNextBoundaryDelayMs(flag, now);
    if (delayMs === null) return;

    const timer = window.setTimeout(() => {
      setTickNow(Date.now());
    }, delayMs + 50);

    return () => {
      window.clearTimeout(timer);
    };
  }, [flag, tickNow]);

  return evaluateFeatureFlag(flag, {
    isAdmin,
    nowMs: Date.now(),
    fallback,
  });
}
