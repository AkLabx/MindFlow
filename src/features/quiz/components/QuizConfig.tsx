import React, { useState, useMemo, useEffect, useCallback, useRef, useId } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { ROUTES } from '@/config/routes';
import { useLayoutStore } from '@/stores/useLayoutStore';
import { triggerHaptic } from '@/lib/haptics';
import {
  ArrowLeft,
  Layers,
  SlidersHorizontal,
  FileText,
  ListChecks,
  Tag,
  Search,
  RotateCcw,
  Loader2,
  AlertCircle,
  Save,
  Target,
  ChevronRight,
} from 'lucide-react';
import { CANONICAL_EXAMS, CanonicalExam } from '@/features/dashboard';
import { resolveCanonicalExamNames } from '@/features/dashboard/constants/examRegistry';
import { useExamContextStore } from '@/stores/useExamContextStore';
import { Button } from '../../../components/Button/Button';
import { Question, InitialFilters, QuizMode } from '../types';
import { useQuestionMetadata } from '../hooks/useQuestionMetadata';
import { cn } from '../../../utils/cn';
import { useDependentFilters } from '@/features/quiz';

// UI Components
import { CookingLoader } from './CookingLoader';
import { FilterGroup } from './ui/FilterGroup';
import { CollapsibleFilterRow } from './ui/CollapsibleFilterRow';
import { ActiveFiltersBar } from './ui/ActiveFiltersBar';
import { ScrollableCapsules } from './ui/ScrollableCapsules';
import { TagSearchBottomSheet } from './ui/TagSearchBottomSheet';
import { CreateQuizModeSheet } from './ui/CreateQuizModeSheet';
import { ExamBlueprintsHubPage } from '@/pages/ExamBlueprintsHubPage';
import { KeyboardAwareBottomBar } from '@/components/ui/KeyboardAwareBottomBar';
import {
  EXAM_DISPLAY_LABELS,
  getExamDisplayLabel,
  groupExamNamesByDomain,
} from '../constants/examDomains';
import { compareExamDateShiftsDesc } from '@/features/quiz/utils/shiftSorting';

// Optimization Hooks
import {
  quizCreationService,
  MAX_QUIZ_QUESTIONS,
} from '../services/quizCreationService';
import type { CustomQuizTimerConfig } from '../utils/customQuizTimer';
import { sortQuestionsByOfficialPaperOrder } from '../services/questionService';
import { useQuestionIndex, filterQuestionsByIndex } from '../hooks/useQuestionIndex';
import { useOptimizedFilterCounts } from '../hooks/useOptimizedFilterCounts';
import {
  useQuestionTaxonomy,
  buildTaxonomySortMaps,
  sortSubjectsByTaxonomyOrder,
} from '../services/questionTaxonomyService';
import { useNotificationStore } from '../../../stores/useNotificationStore';
import { telemetry } from '@/lib/telemetry';
import { performanceTracker, PERF_BUDGETS } from '@/lib/performance';
import { useAuth } from '@/features/auth/context/AuthContext';

interface QuizConfigProps {
  onStart: (
    questions: Question[],
    filters?: InitialFilters,
    mode?: QuizMode,
    quizName?: string
  ) => void;
  onBack?: () => void;
}

type FilterRowId =
  | 'subject'
  | 'topic'
  | 'subTopic'
  | 'difficulty'
  | 'examName'
  | 'examYear'
  | 'examDateShift'
  | 'questionType';

const COUNT_PRESETS = [10, 25, 50, 100, 150, 300] as const;

const emptyFilters: InitialFilters = {
  subject: [],
  topic: [],
  subTopic: [],
  difficulty: [],
  questionType: [],
  examName: [],
  examYear: [],
  examDateShift: [],
  tags: [],
};

function summarizeSelected(values: string[], formatter?: (v: string) => string): string | undefined {
  if (!values || values.length === 0) return undefined;
  const formatted = formatter ? values.map(formatter) : values;
  if (formatted.length <= 2) return formatted.join(', ');
  return `${formatted.slice(0, 2).join(', ')} +${formatted.length - 2} more`;
}

function getIsDesktopViewport(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(min-width: 768px)').matches;
  }
  return window.innerWidth >= 768;
}

export const QuizConfig: React.FC<QuizConfigProps> = ({ onStart: _onStart, onBack }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const examQueryParam = searchParams.get('exam');
  const locState = location.state as any;
  const { isAdmin } = useAuth();

  const [mode, setMode] = useState<QuizMode>(() => {
    const requested = locState?.initialMode as QuizMode | undefined;
    if (requested === 'god' && !isAdmin) return 'learning';
    return requested || 'learning';
  });
  const [filters, setFilters] = useState<InitialFilters>(emptyFilters);
  const filtersRef = useRef<InitialFilters>(filters);
  filtersRef.current = filters;
  const [quizName, setQuizName] = useState('');
  const [preservePaperOrder, setPreservePaperOrder] = useState(false);
  const [examLockReleased, setExamLockReleased] = useState(false);

  // Enforce Admin-only Exam Blueprints (God-Mode) reactively across auth hydration
  useEffect(() => {
    if (!isAdmin && mode === 'god') {
      setMode('learning');
    } else if (isAdmin && locState?.initialMode === 'god' && mode !== 'god') {
      setMode('god');
    }
  }, [isAdmin, locState?.initialMode, mode]);

  const isGodMode = mode === 'god' && isAdmin;

  // Bottom sheets & stable form field IDs
  const customCountInputId = useId();
  const [isTagSheetOpen, setIsTagSheetOpen] = useState(false);
  const [isModeSheetOpen, setIsModeSheetOpen] = useState(false);

  // Data Fetching & Sync
  const {
    metadata,
    isLoading: isLoadingMetadata,
    error,
    progress,
    refresh: loadMetadata,
  } = useQuestionMetadata();
  const [isStartingQuiz, setIsStartingQuiz] = useState(false);
  const [showEmptyError, setShowEmptyError] = useState(false);
  const emptyErrorTimerRef = useRef<number | null>(null);

  const isFixedSubjectContext = locState?.fixedSubjectContext === true;
  const fixedSubject: string | null = isFixedSubjectContext
    ? locState?.initialFilters?.subject?.[0] ?? null
    : null;

  // Responsive Smart Accordion state (Decision 1A): single-open <768px, multi-open >=768px
  const [isDesktop, setIsDesktop] = useState<boolean>(getIsDesktopViewport);
  const [openRows, setOpenRows] = useState<Set<FilterRowId>>(
    () => new Set<FilterRowId>([isFixedSubjectContext ? 'topic' : 'subject'])
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 768px)');
    const handleChange = (e: MediaQueryListEvent) => {
      setIsDesktop(e.matches);
      if (!e.matches) {
        setOpenRows((prev) => {
          if (prev.size <= 1) return prev;
          const last = Array.from(prev).pop()!;
          return new Set<FilterRowId>([last]);
        });
      }
    };
    setIsDesktop(mq.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  const toggleRow = useCallback(
    (rowId: FilterRowId) => {
      setOpenRows((prev) => {
        if (isDesktop) {
          const next = new Set(prev);
          if (next.has(rowId)) {
            next.delete(rowId);
          } else {
            next.add(rowId);
          }
          return next;
        }
        // Mobile (<768px): single-open auto-collapse (closing one open row preserves any auto-unfolded sibling)
        if (prev.has(rowId)) {
          const next = new Set(prev);
          next.delete(rowId);
          return next;
        }
        return new Set<FilterRowId>([rowId]);
      });
    },
    [isDesktop]
  );

  const setHideGlobalHeader = useLayoutStore((s) => s.setHideGlobalHeader);
  const setHideGlobalFooter = useLayoutStore((s) => s.setHideGlobalFooter);

  useEffect(() => {
    setHideGlobalHeader(true);
    setHideGlobalFooter(true);
    return () => {
      setHideGlobalHeader(false);
      setHideGlobalFooter(false);
      if (emptyErrorTimerRef.current !== null) {
        window.clearTimeout(emptyErrorTimerRef.current);
      }
    };
  }, [setHideGlobalHeader, setHideGlobalFooter]);

  const handleBack = useCallback(() => {
    triggerHaptic('light');
    if (onBack) {
      onBack();
      return;
    }
    const st = location.state as any;
    if (st?.returnTo) {
      navigate(st.returnTo);
      return;
    }
    if (st?.from) {
      navigate(st.from);
      return;
    }
    if (isFixedSubjectContext && fixedSubject) {
      navigate(ROUTES.SUBJECT.view(fixedSubject));
      return;
    }
    navigate(ROUTES.DASHBOARD || '/dashboard');
  }, [onBack, location.state, isFixedSubjectContext, fixedSubject, navigate]);

  // Separate route-locked exam context (fixedExamContext / ?exam=) from user-picked filters.examName
  const routeLockedExamNames = useMemo<string[]>(() => {
    if (examQueryParam) {
      const match = CANONICAL_EXAMS.find((e) => e.id === examQueryParam);
      if (match) return resolveCanonicalExamNames(match);
    }
    if (locState?.fixedExamContext === true) {
      if (
        Array.isArray(locState?.initialFilters?.examName) &&
        locState.initialFilters.examName.length > 0
      ) {
        return locState.initialFilters.examName;
      }
      if (locState?.canonicalExamId) {
        const match = CANONICAL_EXAMS.find((e) => e.id === locState.canonicalExamId);
        if (match) return resolveCanonicalExamNames(match);
      }
    }
    return [];
  }, [examQueryParam, locState]);

  const isRouteExamLocked = !examLockReleased && routeLockedExamNames.length > 0;

  // Hydrate initial route filters ONCE per navigation key so background metadata refreshes never overwrite user edits or Clear All
  const routeHydrationKey = `${location.key}|${examQueryParam ?? ''}`;
  const hasHydratedInitialFiltersRef = useRef<string | null>(null);

  useEffect(() => {
    if (hasHydratedInitialFiltersRef.current === routeHydrationKey) return;
    if (metadata.length === 0 || isLoadingMetadata) return;

    hasHydratedInitialFiltersRef.current = routeHydrationKey;
    setExamLockReleased(false);

    if (locState?.initialFilters) {
      setFilters({
        ...emptyFilters,
        ...locState.initialFilters,
      });
    } else if (examQueryParam) {
      const match = CANONICAL_EXAMS.find((e) => e.id === examQueryParam);
      if (match) {
        setFilters((prev) => ({
          ...prev,
          examName: resolveCanonicalExamNames(match),
        }));
      }
    }
  }, [routeHydrationKey, locState, examQueryParam, metadata.length, isLoadingMetadata]);

  // Display info for active exam banner (purely presentational; does NOT lock Clear All)
  const activeExamInfo = useMemo(() => {
    if (isRouteExamLocked) {
      if (examQueryParam) {
        const match = CANONICAL_EXAMS.find((e) => e.id === examQueryParam);
        if (match) return match;
      }
      if (locState?.canonicalExamId) {
        const match = CANONICAL_EXAMS.find((e) => e.id === locState.canonicalExamId);
        if (match) return match;
      }
    }
    if (filters.examName && filters.examName.length > 0) {
      if (filters.examName.length === 1) {
        return {
          id: 'custom_exam',
          displayName: getExamDisplayLabel(filters.examName[0]),
          shortCode: 'Exam',
          subtitle: 'Filtered by Selected Exam',
        } as CanonicalExam;
      }
      const exactCanonical = CANONICAL_EXAMS.find((e) => {
        const resolved = resolveCanonicalExamNames(e);
        return (
          resolved.length === filters.examName.length &&
          resolved.every((name) => filters.examName.includes(name))
        );
      });
      if (exactCanonical) return exactCanonical;
      return {
        id: 'custom_exam',
        displayName: filters.examName.map(getExamDisplayLabel).join(', '),
        shortCode: 'Exams',
        subtitle: 'Filtered by Selected Exams',
      } as CanonicalExam;
    }
    return null;
  }, [isRouteExamLocked, examQueryParam, locState?.canonicalExamId, filters.examName]);

  const handleClearExamContext = useCallback(() => {
    setExamLockReleased(true);
    setFilters((prev) => ({ ...prev, examName: [] }));
  }, []);

  const { pinnedExamIds } = useExamContextStore();

  const pinnedExamsToAdd = useMemo(() => {
    return pinnedExamIds
      .map((id) => CANONICAL_EXAMS.find((e) => e.id === id))
      .filter((e): e is CanonicalExam => Boolean(e));
  }, [pinnedExamIds]);

  const handleToggleCombinedExam = useCallback((exam: CanonicalExam) => {
    setFilters((prev) => {
      const resolvedNames = resolveCanonicalExamNames(exam);
      const isIncluded = resolvedNames.some((name) =>
        prev.examName.includes(name)
      );
      const nextExamNames = isIncluded
        ? prev.examName.filter((name) => !resolvedNames.includes(name))
        : [...prev.examName, ...resolvedNames];
      return {
        ...prev,
        examName: Array.from(new Set(nextExamNames)),
      };
    });
  }, []);

  // 1. Build Inverted Index
  const questionIndex = useQuestionIndex(metadata);

  // 2. Build Classification Map for dependent filters
  const classificationMap = useMemo(() => {
    const map = new Map<string, Map<string, Set<string>>>();
    metadata.forEach((q) => {
      const subject = q.subject ?? q.classification?.subject;
      const topic = q.topic ?? q.classification?.topic;
      const subTopic = q.subTopic ?? q.classification?.subTopic;
      if (!subject) return;
      if (!map.has(subject)) map.set(subject, new Map());
      const topicMap = map.get(subject)!;
      if (topic) {
        if (!topicMap.has(topic)) topicMap.set(topic, new Set());
        if (subTopic) topicMap.get(topic)!.add(subTopic);
      }
    });
    return map;
  }, [metadata]);

  // 2B. Canonical taxonomy sort maps (syllabus sort_order from question_taxonomy)
  const { tree: taxonomyTree } = useQuestionTaxonomy();
  const taxonomySortMaps = useMemo(
    () => buildTaxonomySortMaps(taxonomyTree),
    [taxonomyTree]
  );

  // 3. Permutation-Safe Non-Destructive Dependent Filters
  const { availableTopics, availableSubTopics } = useDependentFilters({
    selectedFilters: filters,
    setSelectedFilters: setFilters,
    classificationMap,
    taxonomyTree,
  });

  // 4. Fast Set-Intersection Counts (Lazy tags loop: skipped unless TagSearchBottomSheet is open)
  const filterCounts = useOptimizedFilterCounts({
    allQuestions: metadata,
    selectedFilters: filters,
    index: questionIndex,
    includeTags: isTagSheetOpen,
  });

  // 5. Derived Lists (computed once per metadata load — symmetric & O(1) on filter toggles)
  const allSubjects = useMemo(
    () =>
      sortSubjectsByTaxonomyOrder(
        Array.from(classificationMap.keys()).filter(Boolean),
        taxonomySortMaps
      ),
    [classificationMap, taxonomySortMaps]
  );

  const allExamNames = useMemo(
    () => Object.keys(questionIndex.examName || {}).filter(Boolean).sort(),
    [questionIndex]
  );

  const examDomainGroups = useMemo(
    () => groupExamNamesByDomain(allExamNames),
    [allExamNames]
  );

  const allExamYears = useMemo(
    () =>
      Object.keys(questionIndex.examYear || {})
        .filter((y) => Boolean(y) && y !== 'undefined' && y !== 'null')
        .sort((a, b) => Number(b) - Number(a) || b.localeCompare(a)),
    [questionIndex]
  );

  const allExamShifts = useMemo(
    () =>
      Object.keys(questionIndex.examDateShift || {})
        .filter(Boolean)
        .sort(compareExamDateShiftsDesc),
    [questionIndex]
  );

  const allTags = useMemo(
    () => Object.keys(questionIndex.tags || {}).filter(Boolean),
    [questionIndex]
  );

  // Visible domain groups inside Exam Name row (hide completely empty groups to avoid blank headers)
  const visibleExamDomainGroups = useMemo(() => {
    const counts = filterCounts.examName || {};
    return examDomainGroups.filter((group) =>
      group.exams.some(
        (exam) => filters.examName.includes(exam) || (counts[exam] || 0) > 0
      )
    );
  }, [examDomainGroups, filterCounts.examName, filters.examName]);

  // 6. Final Filtered Metadata Calculation (<4ms O(1) Set Intersections)
  const filteredMetadata = useMemo(() => {
    return performanceTracker.measureSync(
      'filter_recalculation',
      PERF_BUDGETS.FILTER_RECALCULATION,
      () => filterQuestionsByIndex(metadata, questionIndex, filters)
    );
  }, [metadata, questionIndex, filters]);

  useEffect(() => {
    if (filteredMetadata.length > 0) {
      setShowEmptyError(false);
    }
  }, [filteredMetadata.length]);

  // Question Count Selection (Decision 2A): Default `null` = All Available up to MAX_QUIZ_QUESTIONS (300)
  const [selectedQuestionCount, setSelectedQuestionCount] = useState<number | null>(() => {
    const locCount = locState?.questionCount;
    if (typeof locCount === 'number' && Number.isFinite(locCount) && locCount > 0) {
      return Math.min(MAX_QUIZ_QUESTIONS, Math.max(1, Math.trunc(locCount)));
    }
    return null;
  });

  const [customCountDraft, setCustomCountDraft] = useState<string>(() => {
    const locCount = locState?.questionCount;
    if (typeof locCount === 'number' && Number.isFinite(locCount) && locCount > 0) {
      return String(Math.min(MAX_QUIZ_QUESTIONS, Math.max(1, Math.trunc(locCount))));
    }
    return '';
  });

  const allAvailableCount = Math.min(filteredMetadata.length, MAX_QUIZ_QUESTIONS);
  const effectiveQuestionCount =
    selectedQuestionCount === null
      ? allAvailableCount
      : Math.min(selectedQuestionCount, filteredMetadata.length, MAX_QUIZ_QUESTIONS);

  const applyPresetCount = useCallback((count: number | null) => {
    if (count === null) {
      setSelectedQuestionCount(null);
      setCustomCountDraft('');
      return;
    }
    const clamped = Math.min(MAX_QUIZ_QUESTIONS, Math.max(1, Math.trunc(count)));
    setSelectedQuestionCount(clamped);
    setCustomCountDraft(String(clamped));
  }, []);

  // --- Quiz Creation & Auto-Start ---
  const createQuizWithQuestions = useCallback(
    async (
      questionSubset: Question[],
      activeFilters: InitialFilters,
      launchMode: QuizMode,
      launchQuizName: string,
      timerConfig?: CustomQuizTimerConfig
    ) => {
      try {
        setIsStartingQuiz(true);

        const defaultPrefix = activeExamInfo
          ? `${activeExamInfo.displayName} Practice`
          : 'Quiz';
        const finalName =
          launchQuizName.trim() ||
          `${defaultPrefix} • ${new Date().toLocaleDateString([], {
            month: 'short',
            day: 'numeric',
          })} ${new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}`;

        const result = await quizCreationService.createQuiz(
          questionSubset,
          activeFilters,
          launchMode,
          finalName,
          timerConfig ? { timerConfig } : undefined
        );

        if (result.error) {
          useNotificationStore
            .getState()
            .showToast({ variant: 'error', message: result.error });
          setIsStartingQuiz(false);
          return;
        }

        if (result.reused) {
          useNotificationStore
            .getState()
            .showToast({ variant: 'success', message: 'Resuming existing quiz session' });
        }

        setIsModeSheetOpen(false);
        const originReturnTo =
          typeof locState?.returnTo === 'string' &&
          locState.returnTo.startsWith('/') &&
          !locState.returnTo.startsWith('//')
            ? locState.returnTo
            : `${ROUTES.QUIZ.LIBRARY}?tab=created`;
        navigate(`/quiz/session/${launchMode}/${result.quizId}`, {
          state: { returnTo: originReturnTo },
        });
      } catch (err) {
        console.error('Failed to create quiz:', err);
        useNotificationStore.getState().showToast({
          variant: 'error',
          message: 'Failed to create quiz. Please try again.',
        });
      } finally {
        setIsStartingQuiz(false);
      }
    },
    [activeExamInfo, locState?.returnTo, navigate]
  );

  const canOfferPaperOrder =
    filters.examName.length > 0 || filters.examDateShift.length > 0;

  const handleCreate = useCallback(
    async (
      countOverride?: number | null,
      modeOverride?: QuizMode,
      nameOverride?: string,
      preserveOrderOverride?: boolean,
      timerConfigOverride?: CustomQuizTimerConfig
    ) => {
      if (filteredMetadata.length === 0) {
        setShowEmptyError(true);
        if (emptyErrorTimerRef.current !== null) {
          window.clearTimeout(emptyErrorTimerRef.current);
        }
        emptyErrorTimerRef.current = window.setTimeout(
          () => setShowEmptyError(false),
          4000
        );
        return;
      }

      const rawCount =
        countOverride !== undefined ? countOverride : selectedQuestionCount;
      const targetCount =
        rawCount === null
          ? Math.min(filteredMetadata.length, MAX_QUIZ_QUESTIONS)
          : Math.min(
              MAX_QUIZ_QUESTIONS,
              Math.max(1, Math.trunc(rawCount)),
              filteredMetadata.length
            );

      const usePaperOrder =
        (preserveOrderOverride ?? preservePaperOrder) && canOfferPaperOrder;

      let questionsToUse: Question[];
      if (usePaperOrder) {
        setIsStartingQuiz(true);
        try {
          const ordered = await sortQuestionsByOfficialPaperOrder(filteredMetadata);
          questionsToUse =
            ordered.length <= targetCount ? ordered : ordered.slice(0, targetCount);
        } catch {
          questionsToUse =
            filteredMetadata.length <= targetCount
              ? filteredMetadata
              : filteredMetadata.slice(0, targetCount);
        }
      } else {
        questionsToUse =
          filteredMetadata.length <= targetCount
            ? filteredMetadata
            : [...filteredMetadata]
                .sort(() => 0.5 - Math.random())
                .slice(0, targetCount);
      }

      const rawMode = modeOverride ?? mode;
      const resolvedMode: QuizMode = rawMode === 'god' && !isAdmin ? 'learning' : rawMode;
      const resolvedName = nameOverride !== undefined ? nameOverride : quizName;
      await createQuizWithQuestions(
        questionsToUse,
        filters,
        resolvedMode,
        resolvedName,
        timerConfigOverride
      );
    },
    [
      filteredMetadata,
      selectedQuestionCount,
      preservePaperOrder,
      canOfferPaperOrder,
      mode,
      isAdmin,
      quizName,
      filters,
      createQuizWithQuestions,
    ]
  );

  const hasAutoStarted = useRef(false);
  useEffect(() => {
    if (locState?.autoStart && !hasAutoStarted.current && filteredMetadata.length > 0) {
      hasAutoStarted.current = true;
      const requestedMode = locState?.initialMode as QuizMode | undefined;
      const safeAutoMode: QuizMode =
        requestedMode === 'god' && !isAdmin ? 'learning' : requestedMode || 'learning';
      handleCreate(locState?.questionCount ?? null, safeAutoMode);
    }
  }, [locState, isAdmin, filteredMetadata.length, handleCreate]);

  // --- Filter Mutations ---
  const handleClearFilters = useCallback(() => {
    const preservedSubject =
      isFixedSubjectContext && fixedSubject ? [fixedSubject] : [];
    const preservedExam = isRouteExamLocked ? [...routeLockedExamNames] : [];

    setFilters({
      ...emptyFilters,
      subject: preservedSubject,
      examName: preservedExam,
    });

    telemetry.emit('filters_cleared', {
      preservedExamId: isRouteExamLocked ? activeExamInfo?.id : undefined,
      clearedFields: [
        ...(!isFixedSubjectContext ? ['subject'] : []),
        'topic',
        'subTopic',
        'difficulty',
        'questionType',
        ...(!isRouteExamLocked ? ['examName'] : []),
        'examYear',
        'examDateShift',
        'tags',
      ],
    });
  }, [
    isFixedSubjectContext,
    fixedSubject,
    isRouteExamLocked,
    routeLockedExamNames,
    activeExamInfo?.id,
  ]);

  const handleClearClassification = useCallback(() => {
    setFilters((prev) => ({
      ...prev,
      subject: isFixedSubjectContext && fixedSubject ? [fixedSubject] : [],
      topic: [],
      subTopic: [],
    }));
  }, [isFixedSubjectContext, fixedSubject]);

  const handleClearSource = useCallback(() => {
    setFilters((prev) => ({
      ...prev,
      examName: isRouteExamLocked ? [...routeLockedExamNames] : [],
      examYear: [],
      examDateShift: [],
    }));
  }, [isRouteExamLocked, routeLockedExamNames]);

  const handleToggleOption = useCallback(
    (key: keyof InitialFilters, option: string) => {
      const wasSelected = ((filtersRef.current[key] || []) as string[]).includes(option);

      setFilters((prev) => {
        const current = (prev[key] || []) as string[];
        const exists = current.includes(option);
        return {
          ...prev,
          [key]: exists
            ? current.filter((item) => item !== option)
            : [...current, option],
        };
      });

      // Progressive hierarchical unfold (both desktop & <768px mobile):
      // Selecting a Subject unfolds Topic while keeping Subject open;
      // Selecting a Topic unfolds Sub-Topic while keeping Topic open.
      if (!wasSelected) {
        if (key === 'subject') {
          setOpenRows((prev) => {
            if (prev.has('subject') && prev.has('topic')) return prev;
            const next = new Set(prev);
            next.add('subject');
            next.add('topic');
            return next;
          });
        } else if (key === 'topic') {
          setOpenRows((prev) => {
            if (prev.has('topic') && prev.has('subTopic')) return prev;
            const next = new Set(prev);
            next.add('topic');
            next.add('subTopic');
            return next;
          });
        }
      }
    },
    []
  );

  const removeFilter = useCallback(
    (key: keyof InitialFilters, value?: string) => {
      if (isFixedSubjectContext && key === 'subject' && value === fixedSubject) {
        return;
      }
      if (isRouteExamLocked && key === 'examName') {
        return;
      }
      if (value) {
        setFilters((prev) => ({
          ...prev,
          [key]: (prev[key] || []).filter((item: string) => item !== value),
        }));
      } else {
        setFilters((prev) => ({ ...prev, [key]: [] }));
      }
    },
    [isFixedSubjectContext, fixedSubject, isRouteExamLocked]
  );

  // Derived active counts per semantic group
  const classificationActiveCount =
    filters.subject.length + filters.topic.length + filters.subTopic.length;
  const sourceActiveCount =
    filters.examName.length + filters.examYear.length + filters.examDateShift.length;
  const hasRemovableClassification =
    (!isFixedSubjectContext && filters.subject.length > 0) ||
    filters.topic.length > 0 ||
    filters.subTopic.length > 0;
  const hasRemovableSource =
    (!isRouteExamLocked && filters.examName.length > 0) ||
    filters.examYear.length > 0 ||
    filters.examDateShift.length > 0;

  const availableSubjectCount = useMemo(
    () =>
      allSubjects.filter(
        (s) => filters.subject.includes(s) || (filterCounts.subject?.[s] || 0) > 0
      ).length,
    [allSubjects, filters.subject, filterCounts.subject]
  );
  const availableTopicCount = useMemo(
    () =>
      availableTopics.filter(
        (t) => filters.topic.includes(t) || (filterCounts.topic?.[t] || 0) > 0
      ).length,
    [availableTopics, filters.topic, filterCounts.topic]
  );
  const availableSubTopicCount = useMemo(
    () =>
      availableSubTopics.filter(
        (st) => filters.subTopic.includes(st) || (filterCounts.subTopic?.[st] || 0) > 0
      ).length,
    [availableSubTopics, filters.subTopic, filterCounts.subTopic]
  );
  const availableExamCount = useMemo(
    () =>
      allExamNames.filter(
        (e) => filters.examName.includes(e) || (filterCounts.examName?.[e] || 0) > 0
      ).length,
    [allExamNames, filters.examName, filterCounts.examName]
  );
  const availableYearCount = useMemo(
    () =>
      allExamYears.filter(
        (y) => filters.examYear.includes(y) || (filterCounts.examYear?.[y] || 0) > 0
      ).length,
    [allExamYears, filters.examYear, filterCounts.examYear]
  );
  const availableShiftCount = useMemo(
    () =>
      allExamShifts.filter(
        (s) =>
          filters.examDateShift.includes(s) || (filterCounts.examDateShift?.[s] || 0) > 0
      ).length,
    [allExamShifts, filters.examDateShift, filterCounts.examDateShift]
  );

  const lockedFilterKeys = useMemo<Array<keyof InitialFilters>>(() => {
    const locked: Array<keyof InitialFilters> = [];
    if (isFixedSubjectContext) locked.push('subject');
    if (isRouteExamLocked) locked.push('examName');
    return locked;
  }, [isFixedSubjectContext, isRouteExamLocked]);

  // --- Loading State Render ---
  if (isLoadingMetadata) {
    const percentage =
      progress.total > 0 ? (progress.current / progress.total) * 100 : 0;
    return (
      <div className="bg-slate-50 dark:bg-slate-950 min-h-[100dvh] w-full flex flex-col items-center justify-center max-w-6xl mx-auto animate-fade-in overflow-hidden relative select-none">
        <CookingLoader
          progress={percentage}
          syncedItems={progress.current}
          totalItems={progress.total}
        />
      </div>
    );
  }

  // --- Error State Render ---
  if (error) {
    return (
      <div className="bg-slate-50 dark:bg-slate-950 min-h-[100dvh] w-full flex flex-col items-center justify-center max-w-6xl mx-auto animate-fade-in overflow-hidden relative select-none">
        <div className="flex flex-col items-center justify-center space-y-4 w-full p-8 text-center">
          <div className="p-4 bg-red-50 dark:bg-red-900/20 rounded-full">
            <AlertCircle className="w-10 h-10 text-red-500" />
          </div>
          <h2 className="text-xl font-bold text-gray-800 dark:text-gray-100">
            Connection Error
          </h2>
          <p className="text-gray-500 dark:text-gray-400 max-w-md">{error}</p>
          <div className="flex gap-4 mt-4">
            <Button variant="outline" onClick={handleBack}>
              Go Back
            </Button>
            <Button onClick={loadMetadata}>Retry</Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-slate-50 dark:bg-slate-950 min-h-[100dvh] w-full flex flex-col max-w-6xl mx-auto animate-fade-in overflow-x-clip select-none relative">
      {/* Blocking overlay while creating quiz */}
      {isStartingQuiz && (
        <div className="fixed inset-0 z-[100] bg-white/90 dark:bg-slate-900/90 backdrop-blur-sm flex flex-col items-center justify-center animate-in fade-in duration-300">
          <Loader2 className="w-12 h-12 text-indigo-600 dark:text-indigo-400 animate-spin mb-4" />
          <h3 className="text-xl font-bold text-indigo-900 dark:text-indigo-100">
            Creating Your Quiz
          </h3>
          <p className="text-slate-500 dark:text-slate-400">
            Saving questions locally...
          </p>
        </div>
      )}

      {/* Sticky Material 3 Top App Bar */}
      <header className="sticky top-0 z-30 px-3.5 md:px-6 pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] md:pt-4 pb-3 border-b border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={handleBack}
            aria-label="Go back"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2 -ml-1.5 text-slate-700 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-90 active:bg-slate-100 dark:active:bg-slate-800 transition-all rounded-full hover:bg-indigo-50 dark:hover:bg-indigo-900/30 cursor-pointer touch-manipulation shrink-0"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-extrabold text-slate-900 dark:text-white m-0 leading-tight tracking-tight truncate">
              {isGodMode
                ? 'Exam Blueprints'
                : isFixedSubjectContext && fixedSubject
                  ? `${fixedSubject} Quiz`
                  : 'Create New Quiz'}
            </h1>
            {!isGodMode && (
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                {filteredMetadata.length.toLocaleString()} matching questions
              </p>
            )}
          </div>
        </div>

        {/* Header Tag Search Lens Trigger (Decision 3A) */}
        {!isGodMode && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setIsTagSheetOpen(true);
            }}
            aria-label="Search tags and keywords"
            className={cn(
              'min-h-[44px] min-w-[44px] px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0',
              filters.tags.length > 0
                ? 'bg-violet-600 text-white border-violet-600 shadow-xs'
                : 'bg-violet-50/90 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border-violet-200 dark:border-violet-800 hover:bg-violet-100 dark:hover:bg-violet-900/50'
            )}
          >
            <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Tags</span>
            {filters.tags.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-white/25 text-white text-[10px] font-extrabold tabular-nums">
                {filters.tags.length}
              </span>
            )}
          </button>
        )}
      </header>

      {/* Scrollable Config Content */}
      <div className="px-3.5 py-4 md:px-6 md:py-5 pb-44 space-y-4 flex-1">
        {/* Active Exam Context Banner */}
        {!isGodMode && activeExamInfo && (
          <div className="p-3.5 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-indigo-500/10 to-emerald-500/5 border border-emerald-200/90 dark:border-emerald-800/60 shadow-xs flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Target className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      Target Exam Active
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 tabular-nums">
                      {filteredMetadata.length} Qs Available
                    </span>
                  </div>
                  <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate mt-0.5">
                    {activeExamInfo.displayName}
                  </h2>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  handleClearExamContext();
                }}
                className="min-h-[44px] min-w-[44px] text-xs font-bold px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 active:scale-95 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-all cursor-pointer touch-manipulation shrink-0"
              >
                Clear Exam
              </button>
            </div>

            {pinnedExamsToAdd.length > 1 && (
              <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-emerald-100 dark:border-emerald-900/40">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-1">
                  Combine with:
                </span>
                {pinnedExamsToAdd.map((pinnedExam) => {
                  const isIncluded = pinnedExam.dbExamNames.some((name) =>
                    filters.examName.includes(name)
                  );
                  return (
                    <button
                      key={pinnedExam.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        handleToggleCombinedExam(pinnedExam);
                      }}
                      className={cn(
                        'inline-flex items-center justify-center gap-1 min-h-[44px] min-w-[44px] px-3 py-2 rounded-lg text-xs font-bold transition-all active:scale-95 cursor-pointer touch-manipulation',
                        isIncluded
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-white/85 dark:bg-slate-800 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/50'
                      )}
                    >
                      <span>{isIncluded ? '✓' : '+'}</span>
                      <span>{pinnedExam.shortCode}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* God Mode Exam Blueprints Hub (Admin-Only) */}
        {isGodMode && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-800 overflow-hidden">
            <ExamBlueprintsHubPage
              onBack={onBack}
              onLaunchBlueprint={(bp: any) => navigate(`/blueprints/preview/${bp.id}`)}
              metadataIndex={questionIndex}
            />
          </div>
        )}

        {/* 5 Color-Coded Semantic Filter Cards */}
        {!isGodMode && (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 md:gap-5 items-start">
              {/* 1. Classification (Indigo) */}
              <FilterGroup
                title="Classification"
                subtitle="Subject, Topic & Sub-Topic"
                icon={<Layers className="w-4 h-4" />}
                colorTheme="indigo"
                activeCount={classificationActiveCount}
                showClearAll={hasRemovableClassification}
                onClearAll={handleClearClassification}
              >
                {!isFixedSubjectContext && (
                  <CollapsibleFilterRow
                    id="subject"
                    label="Subject"
                    hint="Filter by broad academic discipline"
                    colorTheme="indigo"
                    isOpen={openRows.has('subject')}
                    onToggle={() => toggleRow('subject')}
                    selectedCount={filters.subject.length}
                    selectedSummary={summarizeSelected(filters.subject)}
                    availableCount={availableSubjectCount}
                  >
                    <ScrollableCapsules
                      ariaLabel="Subject"
                      options={allSubjects}
                      selectedOptions={filters.subject}
                      onOptionToggle={(opt) => handleToggleOption('subject', opt)}
                      counts={filterCounts.subject || {}}
                      hideZeroCount
                      maxRows={3}
                      accentColor="indigo"
                      emptyMessage="No subjects match current filters"
                    />
                  </CollapsibleFilterRow>
                )}

                <CollapsibleFilterRow
                  id="topic"
                  label="Topic"
                  hint="Pick topics in any order — retained across subjects"
                  colorTheme="indigo"
                  isOpen={openRows.has('topic')}
                  onToggle={() => toggleRow('topic')}
                  selectedCount={filters.topic.length}
                  selectedSummary={summarizeSelected(filters.topic)}
                  availableCount={availableTopicCount}
                >
                  <ScrollableCapsules
                    ariaLabel="Topic"
                    options={availableTopics}
                    selectedOptions={filters.topic}
                    onOptionToggle={(opt) => handleToggleOption('topic', opt)}
                    counts={filterCounts.topic || {}}
                    hideZeroCount
                    isLoading={
                      filters.subject.length > 0 &&
                      availableTopics.length === 0 &&
                      isLoadingMetadata
                    }
                    emptyMessage="No topics match current filters"
                    maxRows={3}
                    accentColor="indigo"
                  />
                </CollapsibleFilterRow>

                <CollapsibleFilterRow
                  id="subTopic"
                  label="Sub-Topic"
                  hint="Granular chapter & concept targeting"
                  colorTheme="indigo"
                  isOpen={openRows.has('subTopic')}
                  onToggle={() => toggleRow('subTopic')}
                  selectedCount={filters.subTopic.length}
                  selectedSummary={summarizeSelected(filters.subTopic)}
                  availableCount={availableSubTopicCount}
                >
                  <ScrollableCapsules
                    ariaLabel="Sub-Topic"
                    options={availableSubTopics}
                    selectedOptions={filters.subTopic}
                    onOptionToggle={(opt) => handleToggleOption('subTopic', opt)}
                    counts={filterCounts.subTopic || {}}
                    hideZeroCount
                    isLoading={
                      filters.topic.length > 0 &&
                      availableSubTopics.length === 0 &&
                      isLoadingMetadata
                    }
                    emptyMessage="No sub-topics match current filters"
                    maxRows={3}
                    accentColor="indigo"
                  />
                </CollapsibleFilterRow>
              </FilterGroup>

              {/* 2. Source / PYQ Scoping (Emerald) */}
              <FilterGroup
                title="Source"
                subtitle="Exam Name, Year & Shift"
                icon={<FileText className="w-4 h-4" />}
                colorTheme="emerald"
                activeCount={sourceActiveCount}
                showClearAll={hasRemovableSource}
                onClearAll={handleClearSource}
              >
                <CollapsibleFilterRow
                  id="examName"
                  label="Exam Name"
                  hint="Grouped across 6 competitive exam domains"
                  colorTheme="emerald"
                  isOpen={openRows.has('examName')}
                  onToggle={() => toggleRow('examName')}
                  selectedCount={filters.examName.length}
                  selectedSummary={summarizeSelected(
                    filters.examName,
                    getExamDisplayLabel
                  )}
                  availableCount={availableExamCount}
                >
                  {visibleExamDomainGroups.length === 0 ? (
                    <div className="py-3 px-3 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400 italic bg-white dark:bg-slate-900 rounded-xl border border-dashed border-slate-200 dark:border-slate-700">
                      No exams match current filters
                    </div>
                  ) : (
                    visibleExamDomainGroups.map((group) => (
                      <ScrollableCapsules
                        key={group.id}
                        label={group.label}
                        tooltip={group.tooltip}
                        options={group.exams}
                        optionLabels={EXAM_DISPLAY_LABELS}
                        selectedOptions={filters.examName}
                        onOptionToggle={(opt) => handleToggleOption('examName', opt)}
                        counts={filterCounts.examName || {}}
                        hideZeroCount
                        maxRows={2}
                        accentColor="emerald"
                      />
                    ))
                  )}
                </CollapsibleFilterRow>

                <CollapsibleFilterRow
                  id="examYear"
                  label="Exam Year"
                  hint="Official notification year (latest first)"
                  colorTheme="emerald"
                  isOpen={openRows.has('examYear')}
                  onToggle={() => toggleRow('examYear')}
                  selectedCount={filters.examYear.length}
                  selectedSummary={summarizeSelected(filters.examYear)}
                  availableCount={availableYearCount}
                >
                  <ScrollableCapsules
                    ariaLabel="Exam Year"
                    options={allExamYears}
                    selectedOptions={filters.examYear}
                    onOptionToggle={(opt) => handleToggleOption('examYear', opt)}
                    counts={filterCounts.examYear || {}}
                    hideZeroCount
                    maxRows={2}
                    accentColor="emerald"
                    emptyMessage="No exam years match current filters"
                  />
                </CollapsibleFilterRow>

                <CollapsibleFilterRow
                  id="examDateShift"
                  label="Exam Shift"
                  hint="Chronological shifts & editions (latest first)"
                  colorTheme="emerald"
                  isOpen={openRows.has('examDateShift')}
                  onToggle={() => toggleRow('examDateShift')}
                  selectedCount={filters.examDateShift.length}
                  selectedSummary={summarizeSelected(filters.examDateShift)}
                  availableCount={availableShiftCount}
                >
                  <ScrollableCapsules
                    ariaLabel="Exam Shift"
                    options={allExamShifts}
                    selectedOptions={filters.examDateShift}
                    onOptionToggle={(opt) => handleToggleOption('examDateShift', opt)}
                    counts={filterCounts.examDateShift || {}}
                    hideZeroCount
                    maxRows={3}
                    accentColor="emerald"
                    emptyMessage="No exam shifts match current filters"
                  />
                </CollapsibleFilterRow>
              </FilterGroup>

              {/* 3. Properties (Amber) */}
              <FilterGroup
                title="Properties"
                subtitle="Question difficulty level"
                icon={<SlidersHorizontal className="w-4 h-4" />}
                colorTheme="amber"
                activeCount={filters.difficulty.length}
                showClearAll={filters.difficulty.length > 0}
                onClearAll={() =>
                  setFilters((prev) => ({ ...prev, difficulty: [] }))
                }
              >
                <CollapsibleFilterRow
                  id="difficulty"
                  label="Difficulty"
                  hint="Easy, Medium, or Hard questions"
                  colorTheme="amber"
                  isOpen={openRows.has('difficulty')}
                  onToggle={() => toggleRow('difficulty')}
                  selectedCount={filters.difficulty.length}
                  selectedSummary={summarizeSelected(filters.difficulty)}
                >
                  <ScrollableCapsules
                    ariaLabel="Difficulty"
                    options={['Easy', 'Medium', 'Hard']}
                    selectedOptions={filters.difficulty}
                    onOptionToggle={(opt) => handleToggleOption('difficulty', opt)}
                    counts={filterCounts.difficulty || {}}
                    hideZeroCount
                    maxRows={1}
                    accentColor="amber"
                    emptyMessage="No difficulty levels match current filters"
                  />
                </CollapsibleFilterRow>
              </FilterGroup>

              {/* 4. Format (Sky) */}
              <FilterGroup
                title="Format"
                subtitle="Question format & pattern"
                icon={<ListChecks className="w-4 h-4" />}
                colorTheme="sky"
                activeCount={filters.questionType.length}
                showClearAll={filters.questionType.length > 0}
                onClearAll={() =>
                  setFilters((prev) => ({ ...prev, questionType: [] }))
                }
              >
                <CollapsibleFilterRow
                  id="questionType"
                  label="Question Type"
                  hint="Multiple Choice (MCQ)"
                  colorTheme="sky"
                  isOpen={openRows.has('questionType')}
                  onToggle={() => toggleRow('questionType')}
                  selectedCount={filters.questionType.length}
                  selectedSummary={summarizeSelected(filters.questionType)}
                >
                  <ScrollableCapsules
                    ariaLabel="Question Type"
                    options={['MCQ']}
                    selectedOptions={filters.questionType}
                    onOptionToggle={(opt) => handleToggleOption('questionType', opt)}
                    counts={filterCounts.questionType || {}}
                    hideZeroCount
                    maxRows={1}
                    accentColor="sky"
                    emptyMessage="No question formats match current filters"
                  />
                </CollapsibleFilterRow>
              </FilterGroup>

              {/* 5. Deep Diagnostics (Violet) */}
              <FilterGroup
                title="Deep Diagnostics"
                subtitle="Fast offline PYQ tag & keyword search"
                icon={<Tag className="w-4 h-4" />}
                colorTheme="violet"
                activeCount={filters.tags.length}
                showClearAll={filters.tags.length > 0}
                onClearAll={() => setFilters((prev) => ({ ...prev, tags: [] }))}
                className="lg:col-span-2"
              >
                <CollapsibleFilterRow
                  id="tags"
                  label="Tags"
                  hint={`Tap to search ${allTags.length.toLocaleString()} PYQ tags & topic keywords`}
                  colorTheme="violet"
                  isActionRow
                  onToggle={() => setIsTagSheetOpen(true)}
                  selectedCount={filters.tags.length}
                  selectedSummary={summarizeSelected(filters.tags)}
                  trailingElement={
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-violet-700 dark:text-violet-300">
                      <Search className="w-4 h-4" aria-hidden="true" />
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </span>
                  }
                />
              </FilterGroup>
            </div>

            {/* Color-Matched Active Filters Summary */}
            <div className="pb-4">
              <ActiveFiltersBar
                filters={filters}
                onRemoveFilter={removeFilter}
                onClearAll={handleClearFilters}
                lockedFilterKeys={lockedFilterKeys}
              />
            </div>
          </>
        )}
      </div>

      {/* 2-Row Compact Sticky Bottom Bar (Decision 2A) */}
      {!isGodMode && (
        <KeyboardAwareBottomBar
          hasGlobalFooter={false}
          fullWidth
          className="z-[60] border-t border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md !px-3.5 !pt-2.5 !pb-[calc(env(safe-area-inset-bottom,0px)+0.65rem)] md:!px-6 md:!pt-3 md:!pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] shadow-[0_-4px_15px_-5px_rgba(0,0,0,0.08)] dark:shadow-none select-none"
        >
          <div className="max-w-6xl mx-auto flex flex-col gap-2 w-full">
            {/* Row 1: All (N) + Presets + Custom [1-300] */}
            <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar w-full">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  applyPresetCount(null);
                }}
                aria-pressed={selectedQuestionCount === null}
                className={cn(
                  'shrink-0 min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all active:scale-95 cursor-pointer touch-manipulation scroll-mb-28 tabular-nums border',
                  selectedQuestionCount === null
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-200/80 dark:hover:bg-slate-700'
                )}
              >
                All ({allAvailableCount})
              </button>

              {COUNT_PRESETS.map((count) => {
                const isSelected = selectedQuestionCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      applyPresetCount(count);
                    }}
                    aria-pressed={isSelected}
                    className={cn(
                      'shrink-0 min-h-[44px] min-w-[44px] px-2.5 py-1.5 text-xs font-bold rounded-xl transition-all active:scale-95 cursor-pointer touch-manipulation scroll-mb-28 tabular-nums border',
                      isSelected
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-200/80 dark:hover:bg-slate-700'
                    )}
                  >
                    {count}
                  </button>
                );
              })}

              <label htmlFor={customCountInputId} className="sr-only">
                Custom question count
              </label>
              <input
                id={customCountInputId}
                name="customQuestionCount"
                type="number"
                min={1}
                max={MAX_QUIZ_QUESTIONS}
                inputMode="numeric"
                enterKeyHint="done"
                autoComplete="off"
                aria-label="Custom question count"
                placeholder="Custom"
                value={customCountDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setCustomCountDraft(raw);
                  if (raw.trim() === '') {
                    setSelectedQuestionCount(null);
                    return;
                  }
                  const parsed = Number.parseInt(raw, 10);
                  if (Number.isFinite(parsed) && parsed >= 1) {
                    setSelectedQuestionCount(Math.min(MAX_QUIZ_QUESTIONS, parsed));
                  }
                }}
                onBlur={() => {
                  if (customCountDraft.trim() === '') {
                    setSelectedQuestionCount(null);
                    return;
                  }
                  const parsed = Number.parseInt(customCountDraft, 10);
                  if (!Number.isFinite(parsed) || parsed < 1) {
                    applyPresetCount(selectedQuestionCount);
                  } else {
                    applyPresetCount(parsed);
                  }
                }}
                className="shrink-0 w-20 min-h-[44px] px-2.5 py-1.5 text-xs font-bold text-center rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none tabular-nums"
              />
            </div>

            {/* Row 2: Reset + Primary Create Quiz CTA */}
            <div className="flex items-center gap-2 w-full">
              <Button
                type="button"
                variant="outline"
                aria-label="Reset all filters"
                onClick={() => {
                  triggerHaptic('light');
                  handleClearFilters();
                }}
                className="flex-shrink-0 min-w-[44px] min-h-[44px] h-11 px-3 rounded-xl active:scale-95 touch-manipulation scroll-mb-28"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
              </Button>

              <div className="relative flex-1 min-w-0">
                {showEmptyError && (
                  <div
                    role="alert"
                    className="absolute bottom-full mb-2 left-0 w-full bg-red-50 dark:bg-red-900/60 text-red-600 dark:text-red-300 text-xs font-semibold px-3 py-2 rounded-lg shadow-md border border-red-200 dark:border-red-800 text-center"
                  >
                    No questions match your criteria.
                  </div>
                )}

                <Button
                  type="button"
                  size="lg"
                  onClick={() => {
                    triggerHaptic('medium');
                    if (filteredMetadata.length === 0) {
                      setShowEmptyError(true);
                      if (emptyErrorTimerRef.current !== null) {
                        window.clearTimeout(emptyErrorTimerRef.current);
                      }
                      emptyErrorTimerRef.current = window.setTimeout(
                        () => setShowEmptyError(false),
                        4000
                      );
                      return;
                    }
                    setIsModeSheetOpen(true);
                  }}
                  disabled={isStartingQuiz}
                  className="w-full min-h-[44px] h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-[0.98] text-white border-0 shadow-lg shadow-indigo-500/20 px-4 flex items-center justify-center gap-2 font-bold touch-manipulation scroll-mb-28 transition-all"
                >
                  {isStartingQuiz ? (
                    <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                  ) : (
                    <>
                      <Save className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">
                        Create Quiz ({effectiveQuestionCount}{' '}
                        {effectiveQuestionCount === 1 ? 'Question' : 'Questions'})
                      </span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </KeyboardAwareBottomBar>
      )}

      {/* Tag Search Bottom Sheet (Decision 3A) */}
      <TagSearchBottomSheet
        isOpen={isTagSheetOpen}
        onClose={() => setIsTagSheetOpen(false)}
        allTags={allTags}
        selectedTags={filters.tags}
        onToggleTag={(tag) => handleToggleOption('tags', tag)}
        onClearTags={() => setFilters((prev) => ({ ...prev, tags: [] }))}
        tagCounts={filterCounts.tags || {}}
        allTopics={availableTopics}
        selectedTopics={filters.topic}
        topicCounts={filterCounts.topic || {}}
        onToggleTopic={(topic) => handleToggleOption('topic', topic)}
        allSubTopics={availableSubTopics}
        selectedSubTopics={filters.subTopic}
        subTopicCounts={filterCounts.subTopic || {}}
        onToggleSubTopic={(subTopic) => handleToggleOption('subTopic', subTopic)}
      />

      {/* Mode Launch Bottom Sheet */}
      <CreateQuizModeSheet
        isOpen={isModeSheetOpen}
        onClose={() => setIsModeSheetOpen(false)}
        initialMode={mode === 'mock' ? 'mock' : 'learning'}
        questionCount={effectiveQuestionCount}
        totalMatchingCount={filteredMetadata.length}
        quizName={quizName}
        onQuizNameChange={setQuizName}
        isStarting={isStartingQuiz}
        canOfferPaperOrder={canOfferPaperOrder}
        preservePaperOrder={preservePaperOrder}
        onPreservePaperOrderChange={setPreservePaperOrder}
        onLaunch={(chosenMode, chosenName, chosenPaperOrder, chosenTimerConfig) => {
          setMode(chosenMode);
          setQuizName(chosenName);
          if (typeof chosenPaperOrder === 'boolean') {
            setPreservePaperOrder(chosenPaperOrder);
          }
          void handleCreate(
            selectedQuestionCount,
            chosenMode,
            chosenName,
            chosenPaperOrder,
            chosenTimerConfig
          );
        }}
      />
    </div>
  );
};
