import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { CanonicalExam, resolveCanonicalExamNames } from '../constants/examRegistry';
import { useQuestionMetadata } from '@/features/quiz/hooks/useQuestionMetadata';
import {
  buildTaxonomySortMaps,
  useQuestionTaxonomy,
} from '@/features/quiz/services/questionTaxonomyService';
import {
  buildSubjectCounts,
  resolveAllSubjectNames,
} from '@/features/quiz/selectors/taxonomyCountEngine';

const SUBJECT_COUNTS_V2_PREFIX = 'mindflow_subject_counts_v2:';
const CACHE_TTL_MS = 30 * 60 * 1000;

interface CachedCountsEnvelope {
  counts: Record<string, number>;
  savedAt: number;
}

const getStorageKey = (examId: string): string => `${SUBJECT_COUNTS_V2_PREFIX}${examId}`;

const readCachedCounts = (examId: string): Record<string, number> | undefined => {
  try {
    const raw = localStorage.getItem(getStorageKey(examId));
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as CachedCountsEnvelope;
    if (!parsed || typeof parsed !== 'object' || !parsed.counts) return undefined;
    if (typeof parsed.savedAt !== 'number' || Date.now() - parsed.savedAt > CACHE_TTL_MS) {
      return undefined;
    }
    const sanitized: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed.counts)) {
      sanitized[k] = Number(v) || 0;
    }
    return sanitized;
  } catch {
    return undefined;
  }
};

const writeCachedCounts = (examId: string, counts: Record<string, number>): void => {
  try {
    const envelope: CachedCountsEnvelope = { counts, savedAt: Date.now() };
    localStorage.setItem(getStorageKey(examId), JSON.stringify(envelope));
  } catch {
    // Non-fatal on storage quota/private mode
  }
};

export interface UseSubjectCountsResult {
  subjects: string[];
  counts: Record<string, number>;
  isLoading: boolean;
  isError: boolean;
  isOffline: boolean;
  retry: () => void;
}

/**
 * Single shared hook powering both `SubjectsPage` and `SubjectStrip`.
 * - When `useQuestionMetadata` is warm, computes exact deduplicated counts across all
 *   canonical subjects via `taxonomyCountEngine` (100% parity with Topics & Drawer).
 * - On cold start, queries student-RLS-exact `get_dashboard_subject_counts(p_exam_names)`
 *   with a 30-minute TTL localStorage snapshot scoped by exam ID.
 */
export function useSubjectCounts(activeExam: CanonicalExam | null): UseSubjectCountsResult {
  const { metadata, isWarm, refresh: refreshMetadata } = useQuestionMetadata();
  const { tree, subjects: taxonomySubjects } = useQuestionTaxonomy();

  const scopeId = activeExam?.id ?? 'all';
  const examNames = useMemo(
    () => (activeExam ? resolveCanonicalExamNames(activeExam) : []),
    [activeExam]
  );

  const sortMaps = useMemo(() => buildTaxonomySortMaps(tree), [tree]);

  const subjects = useMemo(
    () => resolveAllSubjectNames(taxonomySubjects, isWarm ? metadata : undefined, sortMaps),
    [taxonomySubjects, isWarm, metadata, sortMaps]
  );

  const liveDerivedCounts = useMemo(() => {
    if (!isWarm || metadata.length === 0) return null;
    return buildSubjectCounts(metadata, activeExam, subjects);
  }, [isWarm, metadata, activeExam, subjects]);

  const {
    data: rpcCounts,
    isLoading: isRpcLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['dashboard-subject-counts', scopeId],
    initialData: () => readCachedCounts(scopeId),
    queryFn: async (): Promise<Record<string, number>> => {
      const { data, error } = await supabase.rpc('get_dashboard_subject_counts', {
        p_exam_names: examNames.length > 0 ? examNames : null,
      });
      if (error) throw error;
      const sanitized: Record<string, number> = {};
      if (data && typeof data === 'object') {
        for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
          sanitized[k] = Number(v) || 0;
        }
      }
      writeCachedCounts(scopeId, sanitized);
      return sanitized;
    },
    enabled: !liveDerivedCounts,
    staleTime: CACHE_TTL_MS,
    gcTime: 1000 * 60 * 60,
  });

  const counts = useMemo(() => {
    if (liveDerivedCounts) return liveDerivedCounts;
    const base: Record<string, number> = {};
    for (const subject of subjects) {
      base[subject] = rpcCounts?.[subject] ?? 0;
    }
    return base;
  }, [liveDerivedCounts, rpcCounts, subjects]);

  const isOffline =
    typeof navigator !== 'undefined' && navigator.onLine === false;

  const hasAnyCountData = Boolean(liveDerivedCounts || rpcCounts);

  const retry = () => {
    void refetch();
    void refreshMetadata();
  };

  return {
    subjects,
    counts,
    isLoading: !hasAnyCountData && isRpcLoading,
    isError: !hasAnyCountData && isError,
    isOffline,
    retry,
  };
}
