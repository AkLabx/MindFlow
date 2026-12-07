import { useCallback } from 'react';

type PrefetchKey =
  | 'dashboard'
  | 'mock-tests'
  | 'purchased'
  | 'profile'
  | 'ai'
  | 'ai-chat'
  | 'ai-talk'
  | 'quiz-config'
  | 'quiz-library'
  | 'mistakes';

const prefetchedKeys = new Set<PrefetchKey>();

const PREFETCH_LOADERS: Record<PrefetchKey, () => Promise<unknown>> = {
  dashboard: () => import('@/pages/DashboardPage'),
  'mock-tests': () => import('@/features/mock-tests/pages/ExamCategoriesPage'),
  purchased: () => import('@/features/mock-tests/pages/PurchasedCoursesPage'),
  profile: () => import('@/features/auth/components/ProfilePage'),
  ai: () => import('@/features/ai/AIHome'),
  'ai-chat': () => import('@/features/ai/chat/AIChatPage'),
  'ai-talk': () => import('@/features/ai/talk/AITalkPage'),
  'quiz-config': () => import('@/features/quiz/components/QuizConfig'),
  'quiz-library': () => import('@/features/quiz/components/QuizLibrary'),
  mistakes: () => import('@/features/mistakes'),
};

function canSpeculativelyPrefetch(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (navigator.onLine === false) return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (conn?.saveData) return false;
  if (conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g') return false;
  return true;
}

/**
 * SOTA #3 / Perf #20: Speculatively warms a lazy route chunk on `pointerdown` or `focus`
 * (80-140ms before `click` fires), strictly respecting offline & Save-Data mode.
 */
export function prefetchRouteIntent(key: PrefetchKey): void {
  if (prefetchedKeys.has(key)) return;
  if (!canSpeculativelyPrefetch()) return;
  const loader = PREFETCH_LOADERS[key];
  if (!loader) return;

  prefetchedKeys.add(key);
  loader().catch(() => {
    // Allow retry on a future interaction if transient network blip occurred
    prefetchedKeys.delete(key);
  });
}

export function useIntentPrefetch() {
  return useCallback((key: PrefetchKey) => {
    prefetchRouteIntent(key);
  }, []);
}
