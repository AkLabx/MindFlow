import { useEffect } from 'react';

export interface QuestionDiagramCandidate {
    id?: string | null;
    question_image_url?: string | null;
    explanation_image_url?: string | null;
}

export interface UsePreloadQuestionDiagramsOptions {
    /** Whether to also pre-hydrate explanation diagrams (true in Learning & Solution modes). */
    includeExplanation?: boolean;
    /** Debounce delay in ms before kicking off background pre-hydration (default 120ms). */
    delayMs?: number;
}

const MAX_PRELOADED_DIAGRAM_URLS = 200;
const preloadedDiagramUrlCache = new Set<string>();

const trackPreloadedUrl = (url: string): boolean => {
    if (preloadedDiagramUrlCache.has(url)) return false;
    if (preloadedDiagramUrlCache.size >= MAX_PRELOADED_DIAGRAM_URLS) {
        const oldest = preloadedDiagramUrlCache.values().next().value;
        if (oldest) preloadedDiagramUrlCache.delete(oldest);
    }
    preloadedDiagramUrlCache.add(url);
    return true;
};

const isSaveDataOrSlowConnection = (): boolean => {
    if (typeof navigator === 'undefined') return false;
    if (navigator.onLine === false) return true;
    const conn = (
        navigator as Navigator & {
            connection?: { saveData?: boolean; effectiveType?: string };
        }
    ).connection;
    if (!conn) return false;
    if (conn.saveData) return true;
    return conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g';
};

/**
 * Background diagram pre-hydrator for active Learning, CBT, and Solution flows.
 * Warms the browser & Service Worker cache for adjacent (`+1` / `-1`) question and
 * explanation diagrams during idle time while respecting Save-Data & offline status.
 */
export function usePreloadQuestionDiagrams(
    candidates: Array<QuestionDiagramCandidate | undefined | null>,
    options?: UsePreloadQuestionDiagramsOptions
): void {
    const includeExplanation = options?.includeExplanation ?? true;
    const delayMs = options?.delayMs ?? 120;

    const urlsKey = candidates
        .map((c) => {
            if (!c) return '';
            const qUrl = typeof c.question_image_url === 'string' ? c.question_image_url.trim() : '';
            const eUrl =
                includeExplanation && typeof c.explanation_image_url === 'string'
                    ? c.explanation_image_url.trim()
                    : '';
            return `${qUrl}|${eUrl}`;
        })
        .join(';');

    useEffect(() => {
        if (typeof Image === 'undefined' || !urlsKey) return;
        if (isSaveDataOrSlowConnection()) return;

        const targetUrls = Array.from(
            new Set(
                urlsKey
                    .split(/[;|]/)
                    .map((u) => u.trim())
                    .filter((u) => u.startsWith('http://') || u.startsWith('https://') || u.startsWith('data:'))
            )
        ).slice(0, 4);

        if (targetUrls.length === 0) return;

        let idleHandle: number | null = null;
        let cancelled = false;

        const preloadAll = () => {
            if (cancelled) return;
            for (const url of targetUrls) {
                if (!trackPreloadedUrl(url)) continue;
                try {
                    const img = new Image();
                    img.decoding = 'async';
                    if ('fetchPriority' in img) {
                        (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'low';
                    }
                    img.onerror = () => {
                        preloadedDiagramUrlCache.delete(url);
                    };
                    img.src = url;
                } catch {
                    // Ignore restricted image preloading environments
                }
            }
        };

        const timer = window.setTimeout(() => {
            if (cancelled) return;
            const win = window as Window & {
                requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
            };
            if (typeof win.requestIdleCallback === 'function') {
                idleHandle = win.requestIdleCallback(preloadAll, { timeout: 600 });
            } else {
                preloadAll();
            }
        }, delayMs);

        return () => {
            cancelled = true;
            window.clearTimeout(timer);
            const win = window as Window & {
                cancelIdleCallback?: (id: number) => void;
            };
            if (idleHandle !== null && typeof win.cancelIdleCallback === 'function') {
                win.cancelIdleCallback(idleHandle);
            }
        };
    }, [delayMs, urlsKey]);
}

/** Test utility to reset module-level preloaded URL tracking between isolated unit tests. */
export const resetPreloadedDiagramUrlCacheForTest = (): void => {
    preloadedDiagramUrlCache.clear();
};
