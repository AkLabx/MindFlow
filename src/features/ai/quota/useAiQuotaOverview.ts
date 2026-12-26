import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query';
import { useAuth } from '@/features/auth';
import {
  fetchMyAiQuotaOverview,
  readCachedAiQuotaOverview,
} from './aiQuotaService';
import { formatCountdownToIso, parseQuotaResetAtMs } from './quotaFormatters';
import type { AiQuotaFeatureOverview, AiQuotaOverview } from './types';

export const AI_QUOTA_QUERY_KEY = 'ai-quota-overview';

// Safe fallback when a dialog/test renders outside `<QueryClientProvider>`
const FALLBACK_QUERY_CLIENT = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
});

export function useAiQuotaOverview() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const ambientClient = useContext(QueryClientContext);
  const queryClient = ambientClient ?? FALLBACK_QUERY_CLIENT;
  const rolloverHandledRef = useRef<string | null>(null);

  const cached = useMemo(() => readCachedAiQuotaOverview(userId), [userId]);

  const query = useQuery<AiQuotaOverview>(
    {
      queryKey: [AI_QUOTA_QUERY_KEY, userId],
      queryFn: () => fetchMyAiQuotaOverview(userId),
      enabled: Boolean(userId && ambientClient),
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      initialData: cached ?? undefined,
      initialDataUpdatedAt: cached ? 0 : undefined,
      retry: 1,
      refetchOnWindowFocus: true,
    },
    queryClient
  );

  const overview = query.data ?? cached ?? null;

  const invalidate = useCallback(async () => {
    if (!userId) return;
    await queryClient.invalidateQueries({ queryKey: [AI_QUOTA_QUERY_KEY, userId] });
  }, [queryClient, userId]);

  useEffect(() => {
    if (!userId || typeof window === 'undefined') return;
    const handler = () => {
      void invalidate();
    };
    window.addEventListener('mindflow:ai-quota-changed', handler);
    return () => window.removeEventListener('mindflow:ai-quota-changed', handler);
  }, [userId, invalidate]);

  // Automatically trigger 1 refresh when crossing midnight IST (`reset_at`) while mounted online
  useEffect(() => {
    if (!userId || !overview?.reset_at) return;
    const resetMs = parseQuotaResetAtMs(overview.reset_at);
    if (!resetMs) return;
    const delay = resetMs - Date.now() + 1500;
    if (delay <= 0) {
      if (rolloverHandledRef.current !== overview.reset_at && navigator.onLine !== false) {
        rolloverHandledRef.current = overview.reset_at;
        void invalidate();
      }
      return;
    }
    const clampedDelay = Math.min(delay, 2_147_000_000);
    const timer = window.setTimeout(() => {
      if (navigator.onLine !== false && rolloverHandledRef.current !== overview.reset_at) {
        rolloverHandledRef.current = overview.reset_at;
        void invalidate();
      }
    }, clampedDelay);
    return () => window.clearTimeout(timer);
  }, [userId, overview?.reset_at, invalidate]);

  const getFeature = useCallback(
    (featureName: string): AiQuotaFeatureOverview | null => {
      if (!overview?.features?.length) return null;
      return overview.features.find((f) => f.feature_name === featureName) ?? null;
    },
    [overview]
  );

  return {
    overview,
    isLoading: query.isLoading && !overview,
    isFetching: query.isFetching,
    error: query.error,
    isOfflineFallback: Boolean(!navigator.onLine && overview),
    refetch: query.refetch,
    invalidate,
    getFeature,
  };
}

/**
 * Live 1s countdown hook strictly active while `enabled === true` to avoid background re-renders.
 */
export function useResetCountdown(resetAtIso?: string | null, enabled = true): string {
  const [label, setLabel] = useState(() => formatCountdownToIso(resetAtIso));

  useEffect(() => {
    if (!enabled) return;
    setLabel(formatCountdownToIso(resetAtIso));
    const timer = window.setInterval(() => {
      setLabel(formatCountdownToIso(resetAtIso));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resetAtIso, enabled]);

  return label;
}
