import { useState, useEffect, useCallback } from 'react';
import { db } from '../../../lib/db';
import { fetchQuestionMetadata } from '../services/questionService';
import { fetchExamCatalog } from '../services/examCatalogService';
import { fetchQuestionTaxonomy } from '../services/questionTaxonomyService';
import { dedupeQuestions } from '../utils/questionNormalizer';
import { Question } from '../types';

interface UseQuestionMetadataReturn {
  metadata: Question[];
  isWarm: boolean;
  isLoading: boolean;
  error: string | null;
  progress: { current: number; total: number };
  refresh: () => Promise<void>;
}

let memoryMetadataCache: Question[] | null = null;
let lastDeltaCheckTime = 0;
const DELTA_CHECK_TTL_MS = 5 * 60 * 1000;

/**
 * Resets the in-memory question metadata singleton so edits or soft-deletes
 * force a fresh IndexedDB/delta reconciliation on next access.
 */
export const invalidateQuestionMetadataMemoryCache = (): void => {
  memoryMetadataCache = null;
  lastDeltaCheckTime = 0;
};

/**
 * Hook to retrieve the lightweight question metadata catalog.
 * Sole architectural owner of `MindFlowDB.quiz_metadata_cache` warming.
 */
export const useQuestionMetadata = (): UseQuestionMetadataReturn => {
  const [metadata, setMetadata] = useState<Question[]>(() => memoryMetadataCache || []);
  const [isWarm, setIsWarm] = useState<boolean>(
    () => Boolean(memoryMetadataCache && memoryMetadataCache.length > 0)
  );
  const [isLoading, setIsLoading] = useState<boolean>(
    () => !memoryMetadataCache || memoryMetadataCache.length === 0
  );
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState({ current: 0, total: 0 });

  const loadMetadata = useCallback(async (forceRefresh = false) => {
    let hasCachedData = Boolean(!forceRefresh && memoryMetadataCache && memoryMetadataCache.length > 0);
    try {
      if (!forceRefresh && memoryMetadataCache && memoryMetadataCache.length > 0) {
        setMetadata(memoryMetadataCache);
        setIsWarm(true);
        setIsLoading(false);
        if (Date.now() - lastDeltaCheckTime < DELTA_CHECK_TTL_MS) {
          return;
        }
      } else {
        setIsLoading(true);
      }

      setError(null);
      setProgress({ current: 0, total: 0 });

      // 1. Instantly load from cache ONLY when a full sync timestamp exists (prevents partial cache poisoning)
      if (!forceRefresh && !hasCachedData) {
        const cacheStart = performance.now();
        const [syncTs, cachedMetadata] = await Promise.all([
          db.getSyncTimestamp('quiz_metadata_sync'),
          db.getQuizMetadataCache(),
        ]);
        if (syncTs && cachedMetadata && cachedMetadata.length > 0) {
          const deduped = dedupeQuestions(cachedMetadata);
          hasCachedData = true;
          memoryMetadataCache = deduped;
          const duration = Math.round(performance.now() - cacheStart);
          if (import.meta.env.DEV) {
            console.log(`[useQuestionMetadata] IndexedDB cache hit: ${deduped.length} items in ${duration}ms`);
          }
          setMetadata(deduped);
          setIsWarm(true);
          setIsLoading(false);
        }
      }

      // 2. Fetch delta & SSOT catalogs in the background (or foreground if no cache / forced)
      void fetchExamCatalog(forceRefresh);
      void fetchQuestionTaxonomy(forceRefresh);
      const data = dedupeQuestions(
        await fetchQuestionMetadata((current, total) => {
          setProgress({ current, total });
        }, forceRefresh)
      );

      // 3. Update state & singleton memory cache
      memoryMetadataCache = data;
      lastDeltaCheckTime = Date.now();
      setMetadata(data);
      setIsWarm(data.length > 0);

      if (data.length === 0) {
        console.warn("No questions fetched from database.");
      }
    } catch (err: any) {
      console.error("Failed to load questions:", err);
      if (!hasCachedData) {
        setError("Failed to load question bank. Please check your internet connection.");
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  return { metadata, isWarm, isLoading, error, progress, refresh: () => loadMetadata(true) };
};
