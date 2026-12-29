import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, BookOpen, CheckCircle2, Lock, Send } from 'lucide-react';
import { DB_TABLES } from '@/config/dbTables';
import { ROUTES } from '@/config/routes';
import { queryClient } from '@/lib/queryClient';
import { useAuth } from '@/features/auth';
import { useBookmarkStore } from '@/features/quiz/stores/useBookmarkStore';
import { LearningSession } from '@/features/quiz/learning/LearningSession';
import { AdminQuestionSortControl } from '@/features/quiz/components/AdminQuestionSortControl';
import {
    DEFAULT_ADMIN_SORT_CONFIG,
    sortQuestionsLocally,
    type AdminQuestionSortConfig,
} from '@/features/quiz/utils/questionSortUtils';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { syncService } from '@/lib/syncService';
import { getUserDisplayName, hasAdminRole } from '@/utils/user';
import type { Question } from '@/types/models';
import { useNotification } from '@/hooks/useNotification';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { useQuizSounds } from '@/features/quiz/hooks/useQuizSounds';
import { triggerHaptic } from '@/lib/haptics';
import { telemetry } from '@/lib/telemetry';
import { usePaidScreenSecurity } from '@/lib/nativeScreenSecurity';
import { useAntiCheat } from '@/features/quiz/hooks/useAntiCheat';
import { hasAnySwitchableHindiContent } from '@/features/quiz/utils/questionLanguagePolicy';
import { resolveActiveTestPaperSlice } from '../utils/testBlueprint';
import { normalizeLearningTimerPolicy } from '../utils/learningTimerPolicy';
import {
    MOCK_CACHE_INVALIDATED_EVENT,
    ContinueLearningItem,
    PreparedMockActiveAttemptState,
    StudentAttemptMode,
    fetchPreparedMockTestQuestions,
    fetchPublishedTests,
    fetchTestDetails,
    fetchUserCourseEntitlements,
    getCachedActivePreparedMockAttempt,
    getCachedPreparedTestQuestionsSnapshot,
    getCachedSeriesBundleSnapshot,
    getCachedTestDetailsSnapshot,
    getCachedUserCourseEntitlementsSnapshot,
    isMockSeriesPaid,
    isPurchaseRequiredError,
    normalizeMockTestAttemptMode,
    normalizeStudentAttemptMode,
    purgeLockedTestQuestionPayload,
    readActivePreparedMockAttemptIndexedDB,
    readLocalActiveAttemptsForTest,
    readPreparedTestQuestionsIndexedDBCache,
    readSeriesBundleIndexedDBCache,
    readTestDetailsIndexedDBCache,
    readUserCourseEntitlementsIndexedDBCache,
    resolveMockTestAccess,
    resolveQuestionPaletteStatus,
    savePreparedMockAttemptProgress,
    startOrResumePreparedMockAttempt,
    submitPreparedMockAttempt,
} from '../api/mockTestsApi';
import {
    CourseCheckoutDialog,
    type CourseCheckoutSeriesInfo,
} from '../components/CourseCheckoutDialog';
import { EmptyState } from '../components/EmptyState';
import {
    MockOnboardingOverlay,
    type MockOnboardingStartPayload,
} from '../components/MockOnboardingOverlay';
import { HeroSkeleton } from '../components/Skeletons';
import { BpscDefaultExamShell } from '../components/cbt/BpscDefaultExamShell';
import { CbtPauseExitDialog } from '../components/cbt/CbtPauseExitDialog';
import { EduquityExamShell } from '../components/cbt/EduquityExamShell';
import {
    createExamClockStore,
    type ExamClockStore,
} from '../components/cbt/ExamCountdownClock';
import { TcsIonExamShell } from '../components/cbt/TcsIonExamShell';
import {
    buildCbtSections,
    resolveExamCbtSkin,
    type CbtInterfaceSkin,
    type LanguageViewMode,
    type PaletteFilterMode,
} from '../components/cbt/types';

export const resolvePreparedExamBackTarget = (
    locationState: unknown,
    testId?: string | null,
    test?: any
): string => {
    const candidate =
        (locationState as { returnTo?: unknown; from?: unknown } | null)?.returnTo ??
        (locationState as { returnTo?: unknown; from?: unknown } | null)?.from;

    if (typeof candidate === 'string' && candidate.startsWith('/') && !candidate.startsWith('//')) {
        return candidate;
    }

    const seriesId = String(
        test?.series_id ??
            test?.[DB_TABLES.MOCK.SERIES]?.id ??
            test?.mock_series?.id ??
            test?.test_series?.id ??
            ''
    ).trim();
    if (seriesId) {
        return ROUTES.TEST_SERIES.SERIES(seriesId);
    }

    const trimmedTestId = String(testId ?? '').trim();
    if (trimmedTestId) {
        return ROUTES.TEST_SERIES.TEST(trimmedTestId);
    }

    return ROUTES.TEST_SERIES.BPSC;
};

export const formatExamCountdown = (totalSeconds: number): string => {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    if (hrs > 0) {
        return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
    }
    return `${pad(mins)}:${pad(secs)}`;
};

const isTestFromPaidCourse = (testObj: any, seriesObj: any): boolean => {
    if (seriesObj) return isMockSeriesPaid(seriesObj);
    if (testObj?.series_is_premium !== undefined || testObj?.series_price_inr !== undefined) {
        return Boolean(testObj?.series_is_premium) || Number(testObj?.series_price_inr ?? 0) > 0;
    }
    if (testObj?.is_free !== undefined) return !Boolean(testObj?.is_free);
    return true;
};

export const PreparedMockExamPage: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { testId } = useParams<{ testId: string }>();
    const { user, profile, isAdmin } = useAuth();
    const { showToast } = useNotification();
    const storedCbtZoom = useSettingsStore((s) => s.cbtZoomScale);
    const setStoredCbtZoom = useSettingsStore((s) => s.setCbtZoomScale);
    const storedLanguageMode = useSettingsStore((s) => s.preferredLanguageMode);
    const setStoredLanguageMode = useSettingsStore((s) => s.setPreferredLanguageMode);
    const { playTap, playSubmit } = useQuizSounds();
    const userId = user?.id ?? null;
    const isAdminUser = hasAdminRole(isAdmin, profile);

    const routeStateObj = location.state as {
        resumeAttemptId?: unknown;
        attemptMode?: unknown;
        startFresh?: unknown;
        skipOnboarding?: unknown;
        cbtSkin?: unknown;
        initialLanguage?: unknown;
    } | null;
    const resumeAttemptId =
        typeof routeStateObj?.resumeAttemptId === 'string'
            ? (routeStateObj.resumeAttemptId ?? null)
            : null;
    const requestedAttemptMode: StudentAttemptMode | null =
        routeStateObj?.attemptMode === 'instant' || routeStateObj?.attemptMode === 'mock'
            ? routeStateObj.attemptMode
            : null;
    const isFreshLaunchRequested = routeStateObj?.startFresh === true;
    const shouldSkipOnboardingFlag =
        routeStateObj?.skipOnboarding === true || Boolean(resumeAttemptId);
    const requestedSkinFromRoute =
        typeof routeStateObj?.cbtSkin === 'string'
            ? (routeStateObj.cbtSkin as CbtInterfaceSkin)
            : undefined;

    const initialCachedTest = testId
        ? getCachedTestDetailsSnapshot(testId, Date.now(), { includeScheduled: isAdminUser })
        : null;
    const initialCachedSeries =
        initialCachedTest?.[DB_TABLES.MOCK.SERIES] ??
        initialCachedTest?.mock_series ??
        initialCachedTest?.test_series ??
        null;
    const initialSyncAccessUnlocked = initialCachedTest
        ? resolveMockTestAccess({
              test: initialCachedTest,
              series: initialCachedSeries,
              entitlements: userId ? getCachedUserCourseEntitlementsSnapshot(userId) : [],
              orderedSeriesTests: initialCachedTest?.series_id
                  ? getCachedSeriesBundleSnapshot(initialCachedTest.series_id, Date.now(), {
                        includeScheduled: isAdminUser,
                    })?.tests ?? null
                  : null,
          }).unlocked
        : false;
    const initialCachedPolicy = initialCachedTest
        ? normalizeMockTestAttemptMode(initialCachedTest?.attempt_mode)
        : null;
    const initialWantsSolutions = Boolean(
        isAdminUser ||
            requestedAttemptMode === 'instant' ||
            initialCachedPolicy === 'instant_only'
    );
    const initialCachedQuestions =
        testId && initialSyncAccessUnlocked
            ? getCachedPreparedTestQuestionsSnapshot(testId, initialCachedTest?.question_ids, {
                  requireSolutions: initialWantsSolutions,
              }) ?? []
            : [];
    const initialCachedAttempt =
        testId && userId && initialSyncAccessUnlocked && !isFreshLaunchRequested
            ? getCachedActivePreparedMockAttempt(
                  testId,
                  userId,
                  resumeAttemptId,
                  resumeAttemptId ? undefined : requestedAttemptMode
              )
            : null;
    const initialNeedsOnboarding = Boolean(
        !shouldSkipOnboardingFlag &&
            requestedAttemptMode !== 'instant' &&
            initialCachedTest &&
            initialSyncAccessUnlocked &&
            normalizeMockTestAttemptMode(initialCachedTest?.attempt_mode) !== 'instant_only' &&
            (isFreshLaunchRequested || !initialCachedAttempt)
    );

    const [test, setTest] = useState<any>(initialCachedTest);
    const activeSecurityTest = test ?? initialCachedTest;
    const activeSecuritySeries =
        activeSecurityTest?.[DB_TABLES.MOCK.SERIES] ??
        activeSecurityTest?.mock_series ??
        activeSecurityTest?.test_series ??
        null;
    usePaidScreenSecurity(
        Boolean(
            activeSecurityTest &&
                isTestFromPaidCourse(activeSecurityTest, activeSecuritySeries) &&
                !activeSecurityTest?.is_free_demo
        )
    );
    const allHydratedQuestionsRef = useRef<Question[]>(initialCachedQuestions);
    const initialPaperSlice = resolveActiveTestPaperSlice(
        initialCachedTest,
        initialCachedQuestions,
        initialCachedAttempt?.selectedLanguageTrack ?? null
    );
    const [questions, setQuestions] = useState<Question[]>(initialPaperSlice.activeQuestions);
    const [adminSortConfig, setAdminSortConfig] = useState<AdminQuestionSortConfig>(
        DEFAULT_ADMIN_SORT_CONFIG
    );
    const baseQuestionsRef = useRef<Question[]>(initialPaperSlice.activeQuestions);
    const adminSortConfigRef = useRef<AdminQuestionSortConfig>(adminSortConfig);
    adminSortConfigRef.current = adminSortConfig;

    const applyIncomingBaseQuestions = useCallback(
        (incoming: Question[], resolvedTestObj?: any, preferredTrackId?: string | null) => {
            allHydratedQuestionsRef.current = incoming;
            const targetTest = resolvedTestObj ?? testRef.current;
            const targetTrack =
                preferredTrackId ?? attemptStateRef.current?.selectedLanguageTrack ?? null;
            const sliced = resolveActiveTestPaperSlice(
                targetTest,
                incoming,
                targetTrack
            ).activeQuestions;
            baseQuestionsRef.current = sliced;
            const activeSort = adminSortConfigRef.current;
            setQuestions(
                activeSort.field === 'original'
                    ? sliced
                    : sortQuestionsLocally(sliced, activeSort)
            );
        },
        []
    );
    const [attemptState, setAttemptState] = useState<PreparedMockActiveAttemptState | null>(
        initialNeedsOnboarding ? null : initialCachedAttempt
    );
    const [showOnboarding, setShowOnboarding] = useState<boolean>(initialNeedsOnboarding);
    const [isStartingFromOnboarding, setIsStartingFromOnboarding] = useState<boolean>(false);
    const [selectedCbtSkinOverride, setSelectedCbtSkinOverride] = useState<
        CbtInterfaceSkin | undefined
    >(requestedSkinFromRoute);
    const [loading, setLoading] = useState<boolean>(
        Boolean(
            testId &&
                (!initialCachedTest ||
                    !initialSyncAccessUnlocked ||
                    (!initialNeedsOnboarding &&
                        (initialCachedQuestions.length === 0 || !initialCachedAttempt)))
        )
    );
    const [loadError, setLoadError] = useState<string | null>(null);
    const [blockedCourseSeries, setBlockedCourseSeries] = useState<CourseCheckoutSeriesInfo | null>(
        null
    );
    const [isCheckoutOpen, setIsCheckoutOpen] = useState<boolean>(false);
    const [isOfflineMode, setIsOfflineMode] = useState<boolean>(
        typeof navigator !== 'undefined' && navigator.onLine === false
    );
    const rawInitialLanguage = (location.state as { initialLanguage?: unknown } | null)
        ?.initialLanguage;
    const resolvedInitialLanguage: LanguageViewMode =
        rawInitialLanguage === 'en' ||
        rawInitialLanguage === 'hi' ||
        rawInitialLanguage === 'bilingual'
            ? rawInitialLanguage
            : storedLanguageMode || 'bilingual';

    const [languageMode, setLanguageModeState] = useState<LanguageViewMode>(resolvedInitialLanguage);
    const languageModeRef = useRef<LanguageViewMode>(languageMode);
    languageModeRef.current = languageMode;

    const setLanguageMode = useCallback(
        (mode: LanguageViewMode) => {
            languageModeRef.current = mode;
            setLanguageModeState(mode);
            setStoredLanguageMode(mode);
        },
        [setStoredLanguageMode]
    );

    useEffect(() => {
        if (
            rawInitialLanguage === 'en' ||
            rawInitialLanguage === 'hi' ||
            rawInitialLanguage === 'bilingual'
        ) {
            languageModeRef.current = rawInitialLanguage;
            setLanguageModeState(rawInitialLanguage);
        }
    }, [testId, rawInitialLanguage]);
    const [paletteFilter, setPaletteFilter] = useState<PaletteFilterMode>('all');
    const [zoomScale, setZoomScaleState] = useState<number>(storedCbtZoom || 1);
    const zoomScaleRef = useRef<number>(zoomScale);
    zoomScaleRef.current = zoomScale;

    const setZoomScale = useCallback(
        (updater: number | ((prev: number) => number)) => {
            const next = typeof updater === 'function' ? updater(zoomScaleRef.current) : updater;
            const clamped = Math.max(0.85, Math.min(1.4, Number(next.toFixed(2))));
            zoomScaleRef.current = clamped;
            setZoomScaleState(clamped);
            setStoredCbtZoom(clamped);
        },
        [setStoredCbtZoom]
    );
    const [isPaletteDrawerOpen, setIsPaletteDrawerOpen] = useState<boolean>(false);
    const [isExitDialogOpen, setIsExitDialogOpen] = useState<boolean>(false);
    const [isSubmitDialogOpen, setIsSubmitDialogOpen] = useState<boolean>(false);
    const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);
    const isEditModalOpenRef = useRef<boolean>(false);
    isEditModalOpenRef.current = isEditModalOpen;
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
    const [hiddenOptions, setHiddenOptions] = useState<Record<string, string[]>>({});
    const [learningRemainingTimes, setLearningRemainingTimes] = useState<Record<string, number>>({});
    const [timedOutQuestionIds, setTimedOutQuestionIds] = useState<Record<string, boolean>>({});
    const learningRemainingTimesRef = useRef<Record<string, number>>({});
    const timedOutQuestionIdsRef = useRef<Record<string, boolean>>({});
    const bookmarks = useBookmarkStore((s) => s.bookmarks);
    const toggleBookmark = useBookmarkStore((s) => s.toggleBookmark);

    const isMountedRef = useRef<boolean>(true);
    const hydrationSeqRef = useRef<number>(0);
    const examClockStoreRef = useRef<ExamClockStore | null>(null);
    if (!examClockStoreRef.current) {
        examClockStoreRef.current = createExamClockStore(
            initialCachedAttempt?.remainingSeconds ?? 0
        );
    }
    const attemptStateRef = useRef<PreparedMockActiveAttemptState | null>(attemptState);
    const testRef = useRef<any>(test);
    const questionsRef = useRef<Question[]>(questions);
    const isSubmittingRef = useRef<boolean>(false);
    const tabSwitchCountRef = useRef<number>(0);
    const lastTickAtMsRef = useRef<number>(Date.now());
    const secondsSinceLocalSaveRef = useRef<number>(0);
    const secondsSinceRemoteSyncRef = useRef<number>(0);
    const questionEnteredAtMsRef = useRef<number>(Date.now());

    attemptStateRef.current = attemptState;
    testRef.current = test;
    questionsRef.current = questions;

    // Opt-in silent Mock Mode tab-switch telemetry (DEC-0060: zero window.alert or auto-submit)
    const isMockTelemetryActive = Boolean(
        attemptState &&
            attemptState.attemptMode !== 'instant' &&
            !showOnboarding &&
            !loading
    );
    useAntiCheat({
        isEnabled: isMockTelemetryActive,
        telemetryOnly: true,
        onViolation: (count) => {
            tabSwitchCountRef.current = Math.max(tabSwitchCountRef.current, count);
        },
    });

    const syncExamClock = useCallback((seconds?: number | null) => {
        if (typeof seconds === 'number' && Number.isFinite(seconds)) {
            examClockStoreRef.current?.setSeconds(seconds);
        }
    }, []);

    const hydrateLearningAttemptTimers = useCallback(
        (nextAttempt: PreparedMockActiveAttemptState | null, resolvedTestObj?: any) => {
            const activeTest = resolvedTestObj ?? testRef.current;
            const policy = normalizeLearningTimerPolicy(activeTest);
            const maxSecs =
                policy.mode === 'per_question' && policy.secondsPerQuestion
                    ? policy.secondsPerQuestion
                    : null;
            const rawTimes = nextAttempt?.learningRemainingTimes ?? {};
            const normalizedTimes: Record<string, number> = {};
            for (const [qId, secs] of Object.entries(rawTimes)) {
                const num = Number(secs);
                if (Number.isFinite(num) && num >= 0) {
                    normalizedTimes[qId] =
                        maxSecs !== null ? Math.min(maxSecs, Math.trunc(num)) : Math.trunc(num);
                }
            }
            const rawTimedOut = nextAttempt?.timedOutQuestionIds ?? {};
            const normalizedTimedOut: Record<string, boolean> =
                policy.mode === 'untimed'
                    ? {}
                    : Object.fromEntries(
                          Object.entries(rawTimedOut).filter(([, flagged]) => Boolean(flagged))
                      );
            learningRemainingTimesRef.current = normalizedTimes;
            timedOutQuestionIdsRef.current = normalizedTimedOut;
            setLearningRemainingTimes(normalizedTimes);
            setTimedOutQuestionIds(normalizedTimedOut);
        },
        []
    );

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    // Track online/offline transitions
    useEffect(() => {
        const handleOnline = () => setIsOfflineMode(false);
        const handleOffline = () => setIsOfflineMode(true);
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, []);

    const loadExamSession = useCallback(async () => {
        if (!testId) {
            setTest(null);
            setQuestions([]);
            setAttemptState(null);
            setLoading(false);
            setLoadError('Missing mock test identifier.');
            return;
        }

        const seq = ++hydrationSeqRef.current;
        setLoadError(null);
        setBlockedCourseSeries(null);

        const syncTest = getCachedTestDetailsSnapshot(testId, Date.now(), {
            includeScheduled: isAdminUser,
        });
        const syncSeries =
            syncTest?.[DB_TABLES.MOCK.SERIES] ??
            syncTest?.mock_series ??
            syncTest?.test_series ??
            null;
        const syncAccessUnlocked = syncTest
            ? resolveMockTestAccess({
                  test: syncTest,
                  series: syncSeries,
                  entitlements: userId ? getCachedUserCourseEntitlementsSnapshot(userId) : [],
                  orderedSeriesTests: syncTest?.series_id
                      ? getCachedSeriesBundleSnapshot(syncTest.series_id, Date.now(), {
                            includeScheduled: isAdminUser,
                        })?.tests ?? null
                      : null,
              }).unlocked
            : false;

        const syncPolicy = syncTest
            ? normalizeMockTestAttemptMode(syncTest?.attempt_mode)
            : null;
        const syncWantsSolutions = Boolean(
            isAdminUser ||
                requestedAttemptMode === 'instant' ||
                syncPolicy === 'instant_only'
        );
        const syncQuestions =
            syncTest && syncAccessUnlocked
                ? getCachedPreparedTestQuestionsSnapshot(testId, syncTest.question_ids, {
                      requireSolutions: syncWantsSolutions,
                  })
                : null;
        const syncAttempt =
            userId && syncAccessUnlocked && !isFreshLaunchRequested
                ? getCachedActivePreparedMockAttempt(
                      testId,
                      userId,
                      resumeAttemptId,
                      resumeAttemptId ? undefined : requestedAttemptMode
                  )
                : null;
        const syncNeedsOnboarding = Boolean(
            !shouldSkipOnboardingFlag &&
                requestedAttemptMode !== 'instant' &&
                syncTest &&
                syncAccessUnlocked &&
                syncPolicy !== 'instant_only' &&
                (isFreshLaunchRequested || !syncAttempt)
        );

        if (syncTest) {
            testRef.current = syncTest;
            setTest(syncTest);
        }
        if (syncQuestions && syncQuestions.length > 0) {
            applyIncomingBaseQuestions(
                syncQuestions,
                syncTest,
                syncAttempt?.selectedLanguageTrack ?? null
            );
        }
        if (syncNeedsOnboarding) {
            setShowOnboarding(true);
            setAttemptState(null);
            setLoading(false);
        } else {
            if (syncAttempt) {
                syncExamClock(syncAttempt.remainingSeconds);
                setAttemptState(syncAttempt);
            }
            if (
                !syncTest ||
                !syncAccessUnlocked ||
                !syncQuestions ||
                syncQuestions.length === 0 ||
                !syncAttempt
            ) {
                setLoading(true);
            }
        }

        // 1. Hydrate test metadata (IDB fallback -> live Supabase with DEC-0017 schedule check)
        let resolvedTest = syncTest;
        try {
            if (!resolvedTest) {
                resolvedTest = await readTestDetailsIndexedDBCache(testId, Date.now(), {
                    includeScheduled: isAdminUser,
                });
                if (!isMountedRef.current || hydrationSeqRef.current !== seq) return;
                if (resolvedTest) setTest(resolvedTest);
            }

            if (typeof navigator === 'undefined' || navigator.onLine !== false) {
                const liveTest = await fetchTestDetails(testId, Date.now(), {
                    includeScheduled: isAdminUser,
                });
                if (!isMountedRef.current || hydrationSeqRef.current !== seq) return;
                resolvedTest = liveTest;
                setTest(liveTest);
            }
        } catch (err: any) {
            if (!isMountedRef.current || hydrationSeqRef.current !== seq) return;
            const msg = String(err?.message ?? '');
            const isUnavailableByPolicy =
                err?.code === 'PGRST116' ||
                msg.toLowerCase().includes('scheduled window') ||
                msg.toLowerCase().includes('0 rows');

            if (isUnavailableByPolicy || !resolvedTest) {
                setTest(null);
                setQuestions([]);
                setAttemptState(null);
                setLoading(false);
                setLoadError(
                    isUnavailableByPolicy
                        ? 'This mock test does not exist, has been unpublished, or is outside its scheduled window.'
                        : msg || 'Could not load mock test details.'
                );
                telemetry.emit('empty_state_seen', {
                    view: 'prepared_mock_exam_runner',
                    triggerCondition: isUnavailableByPolicy
                        ? 'unpublished_or_outside_schedule_window'
                        : 'network_failed_no_cache',
                });
                return;
            }
            setIsOfflineMode(true);
        }

        if (!resolvedTest) {
            setTest(null);
            setQuestions([]);
            setAttemptState(null);
            setLoading(false);
            setLoadError(
                'This mock test does not exist, has been unpublished, or is outside its scheduled window.'
            );
            return;
        }

        // 1b. Enforce paid-course / demo entitlement guard before loading questions (covers direct #/exam/:testId URLs)
        const resolvedSeries =
            resolvedTest[DB_TABLES.MOCK.SERIES] ??
            resolvedTest.mock_series ??
            resolvedTest.test_series ??
            null;
        const seriesId = String(resolvedTest.series_id ?? resolvedSeries?.id ?? '').trim();
        if (isTestFromPaidCourse(resolvedTest, resolvedSeries)) {
            let entitlements = userId
                ? getCachedUserCourseEntitlementsSnapshot(userId) ??
                  (await readUserCourseEntitlementsIndexedDBCache(userId))
                : [];
            if (userId && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
                try {
                    entitlements = await fetchUserCourseEntitlements(userId, { forceRefresh: true });
                } catch {
                    // Preserve cached entitlement snapshot on network error
                }
            }

            let orderedSeriesTests = seriesId
                ? getCachedSeriesBundleSnapshot(seriesId, Date.now(), {
                      includeScheduled: isAdminUser,
                  })?.tests ??
                  (
                      await readSeriesBundleIndexedDBCache(seriesId, Date.now(), {
                          includeScheduled: isAdminUser,
                      })
                  )?.tests ??
                  null
                : null;
            if (
                !orderedSeriesTests &&
                seriesId &&
                !resolvedTest.is_free_demo &&
                Number(resolvedSeries?.free_demo_count ?? 1) > 0 &&
                (typeof navigator === 'undefined' || navigator.onLine !== false)
            ) {
                try {
                    orderedSeriesTests = await fetchPublishedTests(seriesId, Date.now(), {
                        includeScheduled: isAdminUser,
                    });
                } catch {
                    orderedSeriesTests = null;
                }
            }

            if (!isMountedRef.current || hydrationSeqRef.current !== seq) return;

            const access = resolveMockTestAccess({
                test: resolvedTest,
                series: resolvedSeries,
                entitlements,
                orderedSeriesTests,
            });

            if (!access.unlocked) {
                purgeLockedTestQuestionPayload(testId);
                setQuestions([]);
                setAttemptState(null);
                setBlockedCourseSeries({
                    id: seriesId || String(resolvedTest.id),
                    name: String(resolvedSeries?.name ?? resolvedTest.name ?? 'Paid Course'),
                    price_inr: access.priceInr,
                    mrp_inr: access.mrpInr,
                    validity_days: access.validityDays,
                    free_demo_count: access.freeDemoCount,
                    category_name: String(
                        resolvedSeries?.[DB_TABLES.MOCK.CATEGORIES]?.name ??
                            resolvedSeries?.mock_categories?.name ??
                            'Mock Series'
                    ),
                });
                setLoading(false);
                return;
            }
        }

        // 1c. Require an authenticated userId (DEC-0006 — never fall back to a shared 'offline-student' cache key)
        if (!userId) {
            setShowOnboarding(false);
            setAttemptState(null);
            setLoading(false);
            setLoadError('Please sign in to start or resume this mock test.');
            return;
        }
        const effectiveUserId = userId;
        const resolvedPolicy = normalizeMockTestAttemptMode(resolvedTest?.attempt_mode);
        const existingActiveAttempt =
            !isFreshLaunchRequested
                ? syncAttempt ??
                  (await readActivePreparedMockAttemptIndexedDB(
                      testId,
                      effectiveUserId,
                      resumeAttemptId,
                      resumeAttemptId ? undefined : requestedAttemptMode
                  ))
                : null;

        if (!isMountedRef.current || hydrationSeqRef.current !== seq) return;

        const shouldShowFullscreenOnboarding = Boolean(
            !shouldSkipOnboardingFlag &&
                requestedAttemptMode !== 'instant' &&
                resolvedPolicy !== 'instant_only' &&
                (isFreshLaunchRequested || !existingActiveAttempt)
        );

        if (shouldShowFullscreenOnboarding) {
            setShowOnboarding(true);
            setAttemptState(null);
            setLoading(false);
        }

        // 2. Hydrate ordered questions (SEC-01: stripped RPC for active mock, solutions RPC for instant/admin)
        const expectedIds: string[] = Array.isArray(resolvedTest.question_ids)
            ? resolvedTest.question_ids
            : [];
        const testPolicy = normalizeMockTestAttemptMode(resolvedTest?.attempt_mode);
        const effectiveAttemptMode =
            existingActiveAttempt?.attemptMode ??
            requestedAttemptMode ??
            (testPolicy === 'instant_only' ? 'instant' : 'mock');
        const wantsSolutions = Boolean(
            isAdminUser || effectiveAttemptMode === 'instant' || testPolicy === 'instant_only'
        );
        let targetInstantAttemptId: string | null = existingActiveAttempt?.attemptId ?? null;

        let resolvedQuestions =
            getCachedPreparedTestQuestionsSnapshot(testId, expectedIds, {
                requireSolutions: wantsSolutions,
            }) ??
            (await readPreparedTestQuestionsIndexedDBCache(testId, expectedIds, {
                requireSolutions: wantsSolutions,
            }));

        if (!isMountedRef.current || hydrationSeqRef.current !== seq) return;

        if (resolvedQuestions && resolvedQuestions.length > 0) {
            applyIncomingBaseQuestions(
                resolvedQuestions,
                resolvedTest,
                existingActiveAttempt?.selectedLanguageTrack ?? null
            );
        }

        // For Instant Mode on a `both` test, ensure an owned `in_progress` instant attempt exists
        // before calling get_exam_solutions_for_attempt on the server.
        let preInitializedAttempt: PreparedMockActiveAttemptState | null = null;
        if (
            wantsSolutions &&
            !isAdminUser &&
            testPolicy !== 'instant_only' &&
            !shouldShowFullscreenOnboarding &&
            !existingActiveAttempt?.remotePersisted &&
            (typeof navigator === 'undefined' || navigator.onLine !== false)
        ) {
            try {
                preInitializedAttempt = await startOrResumePreparedMockAttempt({
                    test: resolvedTest,
                    questions: resolvedQuestions ?? [],
                    userId: effectiveUserId,
                    resumeAttemptId,
                    preferredAttemptMode: 'instant',
                });
                targetInstantAttemptId = preInitializedAttempt.attemptId;
            } catch {
                // Continue with cached/offline fallback below
            }
        }

        const qFetchOptions = {
            attemptId: targetInstantAttemptId,
            attemptMode: effectiveAttemptMode as StudentAttemptMode,
            requireSolutions: wantsSolutions,
            isAdmin: isAdminUser,
        };

        if (
            (!resolvedQuestions || resolvedQuestions.length === 0) &&
            expectedIds.length > 0
        ) {
            try {
                resolvedQuestions = await fetchPreparedMockTestQuestions(
                    testId,
                    expectedIds,
                    qFetchOptions
                );
                if (!isMountedRef.current || hydrationSeqRef.current !== seq) return;
                applyIncomingBaseQuestions(
                    resolvedQuestions,
                    resolvedTest,
                    existingActiveAttempt?.selectedLanguageTrack ?? null
                );
            } catch (err: any) {
                if (!isMountedRef.current || hydrationSeqRef.current !== seq) return;
                if (isPurchaseRequiredError(err)) {
                    purgeLockedTestQuestionPayload(testId);
                    allHydratedQuestionsRef.current = [];
                    baseQuestionsRef.current = [];
                    setQuestions([]);
                    setAttemptState(null);
                    setShowOnboarding(false);
                    const lockedSeriesObj =
                        resolvedTest?.[DB_TABLES.MOCK.SERIES] ??
                        resolvedTest?.mock_series ??
                        resolvedTest?.test_series ??
                        null;
                    setBlockedCourseSeries({
                        id: String(lockedSeriesObj?.id ?? resolvedTest?.series_id ?? testId),
                        name: String(lockedSeriesObj?.name ?? resolvedTest?.name ?? 'Paid Course'),
                        price_inr: Math.max(0, Number(lockedSeriesObj?.price_inr ?? 0)),
                        mrp_inr: lockedSeriesObj?.mrp_inr != null ? Number(lockedSeriesObj.mrp_inr) : null,
                        validity_days: Math.max(1, Number(lockedSeriesObj?.validity_days ?? 365)),
                        free_demo_count: Math.max(0, Number(lockedSeriesObj?.free_demo_count ?? 1)),
                        category_name: String(
                            lockedSeriesObj?.[DB_TABLES.MOCK.CATEGORIES]?.name ??
                                lockedSeriesObj?.mock_categories?.name ??
                                'Mock Series'
                        ),
                    });
                    setLoading(false);
                    return;
                }
                setShowOnboarding(false);
                setLoading(false);
                setLoadError(err?.message || 'Unable to load mock test questions.');
                return;
            }
        } else if (
            expectedIds.length > 0 &&
            (typeof navigator === 'undefined' || navigator.onLine !== false)
        ) {
            // Silent background refresh when cached questions already rendered
            // Force server re-verification for paid non-demo tests so revoked/expired entitlements fail closed.
            const bgSeriesObj =
                resolvedTest?.[DB_TABLES.MOCK.SERIES] ??
                resolvedTest?.mock_series ??
                resolvedTest?.test_series ??
                null;
            const shouldForceVerifyPaid =
                isTestFromPaidCourse(resolvedTest, bgSeriesObj) && !resolvedTest?.is_free_demo;
            fetchPreparedMockTestQuestions(
                testId,
                expectedIds,
                shouldForceVerifyPaid ? { ...qFetchOptions, forceRefresh: true } : qFetchOptions
            )
                .then((fresh) => {
                    if (isMountedRef.current && hydrationSeqRef.current === seq && fresh.length > 0) {
                        applyIncomingBaseQuestions(fresh);
                    }
                })
                .catch((err: any) => {
                    if (!isMountedRef.current || hydrationSeqRef.current !== seq) return;
                    if (isPurchaseRequiredError(err)) {
                        purgeLockedTestQuestionPayload(testId);
                        allHydratedQuestionsRef.current = [];
                        baseQuestionsRef.current = [];
                        setQuestions([]);
                        setAttemptState(null);
                        setShowOnboarding(false);
                        const lockedSeriesObj =
                            resolvedTest?.[DB_TABLES.MOCK.SERIES] ??
                            resolvedTest?.mock_series ??
                            resolvedTest?.test_series ??
                            null;
                        setBlockedCourseSeries({
                            id: String(lockedSeriesObj?.id ?? resolvedTest?.series_id ?? testId),
                            name: String(lockedSeriesObj?.name ?? resolvedTest?.name ?? 'Paid Course'),
                            price_inr: Math.max(0, Number(lockedSeriesObj?.price_inr ?? 0)),
                            mrp_inr: lockedSeriesObj?.mrp_inr != null ? Number(lockedSeriesObj.mrp_inr) : null,
                            validity_days: Math.max(1, Number(lockedSeriesObj?.validity_days ?? 365)),
                            free_demo_count: Math.max(0, Number(lockedSeriesObj?.free_demo_count ?? 1)),
                            category_name: String(
                                lockedSeriesObj?.[DB_TABLES.MOCK.CATEGORIES]?.name ??
                                    lockedSeriesObj?.mock_categories?.name ??
                                    'Mock Series'
                            ),
                        });
                    }
                });
        }

        if (!resolvedQuestions || resolvedQuestions.length === 0) {
            setShowOnboarding(false);
            setQuestions([]);
            setLoading(false);
            setLoadError('This mock test does not have any active questions assigned yet.');
            return;
        }

        // Wait for student to confirm fullscreen onboarding before creating/starting attempt & timer
        if (shouldShowFullscreenOnboarding) {
            setLoading(false);
            return;
        }

        // 3. Start or restore crash-safe in_progress attempt
        const cachedAttempt = preInitializedAttempt ?? existingActiveAttempt;

        if (cachedAttempt) {
            hydrateLearningAttemptTimers(cachedAttempt, resolvedTest);
            syncExamClock(cachedAttempt.remainingSeconds);
            setAttemptState(cachedAttempt);
            setLoading(false);
        }

        try {
            const initializedAttempt =
                preInitializedAttempt ??
                (await startOrResumePreparedMockAttempt({
                    test: resolvedTest,
                    questions: resolvedQuestions,
                    userId: effectiveUserId,
                    resumeAttemptId,
                    preferredAttemptMode: requestedAttemptMode,
                }));
            if (!isMountedRef.current || hydrationSeqRef.current !== seq) return;
            applyIncomingBaseQuestions(
                resolvedQuestions,
                resolvedTest,
                initializedAttempt.selectedLanguageTrack ?? null
            );
            hydrateLearningAttemptTimers(initializedAttempt, resolvedTest);
            syncExamClock(initializedAttempt.remainingSeconds);
            setAttemptState(initializedAttempt);
            lastTickAtMsRef.current = Date.now();
            questionEnteredAtMsRef.current = Date.now();
            setLoading(false);
            telemetry.emit('quiz_session_started', {
                examId: resolvedTest.name,
                mode: initializedAttempt.attemptMode === 'instant' ? 'instant' : 'mock',
                count: resolvedQuestions.length,
            });
            if (cachedAttempt || resumeAttemptId) {
                telemetry.emit('resume_quiz', {
                    quizId: initializedAttempt.attemptId,
                    progressPct: Math.round(
                        (Object.keys(initializedAttempt.answers).length /
                            Math.max(1, resolvedQuestions.length)) *
                            100
                    ),
                });
            }
        } catch (err: any) {
            if (!isMountedRef.current || hydrationSeqRef.current !== seq) return;
            if (!cachedAttempt) {
                setLoadError(err?.message || 'Could not start mock test session.');
            }
            setLoading(false);
        }
    }, [
        testId,
        userId,
        resumeAttemptId,
        requestedAttemptMode,
        isFreshLaunchRequested,
        shouldSkipOnboardingFlag,
    ]);

    const handleCancelOnboarding = useCallback(() => {
        setShowOnboarding(false);
        navigate(resolvePreparedExamBackTarget(location.state, testId, testRef.current), {
            replace: true,
        });
    }, [location.state, navigate, testId]);

    const handleCompleteOnboarding = useCallback(
        async (payload: MockOnboardingStartPayload) => {
            const currentTest = testRef.current;
            const rawPool =
                allHydratedQuestionsRef.current.length > 0
                    ? allHydratedQuestionsRef.current
                    : questionsRef.current;
            if (!currentTest || rawPool.length === 0) return;

            setIsStartingFromOnboarding(true);
            setLanguageMode(payload.languageMode);
            setSelectedCbtSkinOverride(payload.cbtSkin);

            const resolvedPaper = resolveActiveTestPaperSlice(
                currentTest,
                rawPool,
                payload.languageTrack ?? null
            );
            const activeSlice = resolvedPaper.activeQuestions;
            if (!userId) {
                setIsStartingFromOnboarding(false);
                showToast({
                    variant: 'error',
                    title: 'Sign In Required',
                    message: 'Please sign in before starting a mock test.',
                });
                return;
            }
            const effectiveUserId = userId;
            try {
                const initializedAttempt = await startOrResumePreparedMockAttempt({
                    test: currentTest,
                    questions: rawPool,
                    userId: effectiveUserId,
                    resumeAttemptId: null,
                    preferredAttemptMode: payload.attemptMode,
                    preferredLanguageTrack:
                        payload.languageTrack ?? resolvedPaper.selectedTrackId ?? null,
                });
                if (!isMountedRef.current) return;

                let hydratedPoolForMode = rawPool;
                const poolHasSolutions = rawPool.some(
                    (q) => typeof q?.correct === 'string' && q.correct.trim() !== ''
                );
                if (
                    payload.attemptMode === 'instant' &&
                    !poolHasSolutions &&
                    Array.isArray(currentTest.question_ids) &&
                    currentTest.question_ids.length > 0
                ) {
                    try {
                        const solutionPool = await fetchPreparedMockTestQuestions(
                            currentTest.id,
                            currentTest.question_ids,
                            {
                                forceRefresh: true,
                                attemptId: initializedAttempt.attemptId,
                                attemptMode: 'instant',
                                requireSolutions: true,
                                isAdmin: isAdminUser,
                            }
                        );
                        if (isMountedRef.current && solutionPool.length > 0) {
                            hydratedPoolForMode = solutionPool;
                        }
                    } catch (solErr: any) {
                        setIsStartingFromOnboarding(false);
                        showToast({
                            variant: 'error',
                            title: 'Could Not Load Learning Solutions',
                            message:
                                solErr?.message ||
                                'Please connect to the internet to load answers for Instant Mode.',
                        });
                        return;
                    }
                }

                applyIncomingBaseQuestions(
                    hydratedPoolForMode,
                    currentTest,
                    initializedAttempt.selectedLanguageTrack ?? payload.languageTrack ?? null
                );
                setHiddenOptions({});
                hydrateLearningAttemptTimers(initializedAttempt, currentTest);
                attemptStateRef.current = initializedAttempt;
                syncExamClock(initializedAttempt.remainingSeconds);
                setAttemptState(initializedAttempt);
                lastTickAtMsRef.current = Date.now();
                questionEnteredAtMsRef.current = Date.now();
                setShowOnboarding(false);
                setIsStartingFromOnboarding(false);
                // UX-06: Consume startFresh flag once so mid-exam reloads resume active attempt cleanly
                if (isFreshLaunchRequested || routeStateObj?.startFresh === true) {
                    const nextState = {
                        ...(routeStateObj ?? {}),
                        startFresh: false,
                        resumeAttemptId: initializedAttempt.attemptId,
                        attemptMode: initializedAttempt.attemptMode,
                        cbtSkin: payload.cbtSkin,
                        initialLanguage: payload.languageMode,
                    };
                    navigate(location.pathname, { replace: true, state: nextState });
                }
                telemetry.emit('quiz_session_started', {
                    examId: currentTest.name,
                    mode: initializedAttempt.attemptMode === 'instant' ? 'instant' : 'mock',
                    count: activeSlice.length,
                });
            } catch (err: any) {
                if (!isMountedRef.current) return;
                setIsStartingFromOnboarding(false);
                showToast({
                    variant: 'error',
                    title: 'Could Not Start Test',
                    message: err?.message || 'Please try starting again.',
                });
            }
        },
        [applyIncomingBaseQuestions, hydrateLearningAttemptTimers, isFreshLaunchRequested, location.pathname, navigate, routeStateObj, setLanguageMode, showToast, syncExamClock, userId]
    );

    useEffect(() => {
        loadExamSession();
    }, [loadExamSession]);

    useEffect(() => {
        if (!blockedCourseSeries) return;
        const handleInvalidation = () => {
            loadExamSession();
        };
        window.addEventListener(MOCK_CACHE_INVALIDATED_EVENT, handleInvalidation);
        return () => {
            window.removeEventListener(MOCK_CACHE_INVALIDATED_EVENT, handleInvalidation);
        };
    }, [blockedCourseSeries, loadExamSession]);

    // Helper: accumulate time spent on current question and attach latest learning timer metadata
    const withCurrentQuestionTimeFlushed = useCallback(
        (prev: PreparedMockActiveAttemptState): PreparedMockActiveAttemptState => {
            const now = Date.now();
            const deltaSecs = Math.max(0, Math.floor((now - questionEnteredAtMsRef.current) / 1000));
            questionEnteredAtMsRef.current = now;
            const activeQ = questionsRef.current[prev.currentIndex];
            const flushedBase =
                !activeQ || deltaSecs === 0
                    ? prev
                    : {
                          ...prev,
                          timeSpentByQuestion: {
                              ...prev.timeSpentByQuestion,
                              [activeQ.id]: (prev.timeSpentByQuestion[activeQ.id] || 0) + deltaSecs,
                          },
                      };
            if (flushedBase.attemptMode !== 'instant') return flushedBase;
            return {
                ...flushedBase,
                learningRemainingTimes: { ...learningRemainingTimesRef.current },
                timedOutQuestionIds: { ...timedOutQuestionIdsRef.current },
            };
        },
        []
    );

    const handleConfirmSubmit = useCallback(
        async (isAutoSubmit = false) => {
            const currentAttempt = attemptStateRef.current;
            const currentTest = testRef.current;
            const currentQuestions = questionsRef.current;
            if (!currentAttempt || !currentTest || currentQuestions.length === 0) return;
            if (isSubmittingRef.current) return;

            isSubmittingRef.current = true;
            setIsSubmitting(true);
            triggerHaptic('success');
            playSubmit();
            setIsSubmitDialogOpen(false);
            setIsExitDialogOpen(false);
            setIsPaletteDrawerOpen(false);

            const flushed = withCurrentQuestionTimeFlushed(currentAttempt);
            const hasClientKeys = currentQuestions.some(
                (q) => typeof q?.correct === 'string' && q.correct.trim() !== ''
            );

            try {
                const result = await submitPreparedMockAttempt({
                    state: flushed,
                    test: currentTest,
                    questions: currentQuestions,
                    tabSwitchCount: tabSwitchCountRef.current,
                });

                telemetry.emit('offline_sync_completed', {
                    recordsSynced: result.remoteSynced ? 1 : 0,
                    durationMs: Math.max(0, flushed.elapsedSeconds * 1000),
                });

                const pendingOfflineScore = !result.remoteSynced && !hasClientKeys;
                showToast({
                    variant: 'success',
                    title: isAutoSubmit ? "Time's Up — Test Submitted" : 'Mock Test Submitted',
                    message: pendingOfflineScore
                        ? 'Submitted offline — your official score & solutions will sync automatically when you reconnect.'
                        : result.summary.scoringMode === 'qualifying_plus_merit'
                          ? `Merit: ${result.summary.score}/${result.summary.totalMarks} • Part-I ${
                                result.summary.isQualified === false ? 'Not Qualified' : 'Qualified'
                            }${result.remoteSynced ? '' : ' • Saved offline'}.`
                          : `Score: ${result.summary.score}/${result.summary.totalMarks} (${result.summary.accuracy}% accuracy)${
                                result.remoteSynced ? '' : ' • Saved offline'
                            }.`,
                    duration: 4500,
                });

                const targetResultRoute = ROUTES.TEST_SERIES.RESULT(currentTest.id, result.attempt.id);
                const exitTarget = resolvePreparedExamBackTarget(
                    location.state,
                    currentTest.id,
                    currentTest
                );
                navigate(targetResultRoute, {
                    replace: true,
                    state: { returnTo: exitTarget },
                });
            } catch (err: any) {
                isSubmittingRef.current = false;
                setIsSubmitting(false);
                showToast({
                    variant: 'error',
                    title: 'Submission Error',
                    message: err?.message || 'Could not submit test. Your answers remain saved locally.',
                });
            }
        },
        [location.state, navigate, showToast, withCurrentQuestionTimeFlushed]
    );

    const handleConfirmSubmitRef = useRef(handleConfirmSubmit);
    handleConfirmSubmitRef.current = handleConfirmSubmit;

    // Monotonic wall-clock countdown timer + visibilitychange reconciliation + crash-safe auto-save
    const hasActiveExam = Boolean(!showOnboarding && test && questions.length > 0 && attemptState);

    useEffect(() => {
        if (!hasActiveExam) return;

        lastTickAtMsRef.current = Date.now();

        const advanceClock = () => {
            const current = attemptStateRef.current;
            if (!current || isSubmittingRef.current) return;
            if (isEditModalOpenRef.current) {
                lastTickAtMsRef.current = Date.now();
                questionEnteredAtMsRef.current = Date.now();
                return;
            }

            const now = Date.now();
            const deltaSecs = Math.floor((now - lastTickAtMsRef.current) / 1000);
            if (deltaSecs <= 0) return;

            lastTickAtMsRef.current += deltaSecs * 1000;
            const isInstantAttempt = current.attemptMode === 'instant';
            const nextRemaining = isInstantAttempt
                ? current.remainingSeconds
                : Math.max(0, current.remainingSeconds - deltaSecs);
            const nextElapsed = isInstantAttempt
                ? current.elapsedSeconds + deltaSecs
                : Math.min(current.totalDurationSeconds, current.elapsedSeconds + deltaSecs);

            const updated: PreparedMockActiveAttemptState = {
                ...current,
                remainingSeconds: nextRemaining,
                elapsedSeconds: nextElapsed,
                ...(isInstantAttempt
                    ? {
                          learningRemainingTimes: { ...learningRemainingTimesRef.current },
                          timedOutQuestionIds: { ...timedOutQuestionIdsRef.current },
                      }
                    : {}),
                updatedAt: new Date(now).toISOString(),
            };
            attemptStateRef.current = updated;
            // PERF-01: Push 1s ticks exclusively to external clock store so 150-Q tree never re-renders per second
            syncExamClock(nextRemaining);

            secondsSinceLocalSaveRef.current += deltaSecs;
            secondsSinceRemoteSyncRef.current += deltaSecs;

            if (!isInstantAttempt && nextRemaining <= 0) {
                handleConfirmSubmitRef.current(true);
                return;
            }

            if (secondsSinceRemoteSyncRef.current >= 30) {
                secondsSinceRemoteSyncRef.current = 0;
                secondsSinceLocalSaveRef.current = 0;
                savePreparedMockAttemptProgress(updated, { syncRemote: true, immediate: true }).catch(() => {});
            } else if (secondsSinceLocalSaveRef.current >= 5) {
                secondsSinceLocalSaveRef.current = 0;
                savePreparedMockAttemptProgress(updated, { syncRemote: false, immediate: false }).catch(() => {});
            }
        };

        const intervalId = window.setInterval(advanceClock, 1000);
        const handleVisibilityChange = () => {
            if (document.visibilityState === 'hidden') {
                const current = attemptStateRef.current;
                if (current && !isSubmittingRef.current) {
                    const flushed = withCurrentQuestionTimeFlushed(current);
                    attemptStateRef.current = flushed;
                    savePreparedMockAttemptProgress(flushed, { syncRemote: false, immediate: true }).catch(() => {});
                }
            } else {
                advanceClock();
            }
        };
        const handlePageHide = () => {
            const current = attemptStateRef.current;
            if (current && !isSubmittingRef.current) {
                const flushed = withCurrentQuestionTimeFlushed(current);
                attemptStateRef.current = flushed;
                savePreparedMockAttemptProgress(flushed, { syncRemote: false, immediate: true }).catch(() => {});
            }
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        window.addEventListener('pagehide', handlePageHide);

        return () => {
            window.clearInterval(intervalId);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            window.removeEventListener('pagehide', handlePageHide);
        };
    }, [hasActiveExam]);

    // Android hardware back interception: show Pause & Exit <dialog> when exam is active
    useEffect(() => {
        if (!hasActiveExam) return;
        const handleExamBackRequest = (e: Event) => {
            e.preventDefault();
            setIsExitDialogOpen(true);
        };
        window.addEventListener('mindflow:exam-back-request', handleExamBackRequest);
        return () => {
            window.removeEventListener('mindflow:exam-back-request', handleExamBackRequest);
        };
    }, [hasActiveExam]);

    const commitAttemptMutation = useCallback(
        (
            updater: (prev: PreparedMockActiveAttemptState) => PreparedMockActiveAttemptState,
            options?: { syncRemote?: boolean }
        ) => {
            const prev = attemptStateRef.current;
            if (!prev || isSubmittingRef.current) return;
            const next = updater(prev);
            attemptStateRef.current = next;
            setAttemptState(next);
            savePreparedMockAttemptProgress(next, { syncRemote: options?.syncRemote ?? false })
                .then((persisted) => {
                    if (
                        isMountedRef.current &&
                        attemptStateRef.current?.attemptId === persisted.attemptId &&
                        persisted.remotePersisted !== attemptStateRef.current.remotePersisted
                    ) {
                        const synced = {
                            ...attemptStateRef.current,
                            remotePersisted: persisted.remotePersisted,
                        };
                        attemptStateRef.current = synced;
                        setAttemptState(synced);
                    }
                })
                .catch(() => {});
        },
        []
    );

    const handleSelectOption = useCallback((option: string) => {
        const current = attemptStateRef.current;
        const activeQ = current ? questionsRef.current[current.currentIndex] : undefined;
        if (!current || !activeQ) return;
        if (current.attemptMode === 'instant' && current.answers[activeQ.id]) {
            return;
        }

        if (current.attemptMode !== 'instant') {
            triggerHaptic('light');
            playTap();
        }
        commitAttemptMutation(
            (prev) => {
                if (prev.attemptMode === 'instant' && prev.answers[activeQ.id]) {
                    return prev;
                }
                return {
                    ...prev,
                    answers: {
                        ...prev.answers,
                        [activeQ.id]: option,
                    },
                    visitedQuestionIds: prev.visitedQuestionIds.includes(activeQ.id)
                        ? prev.visitedQuestionIds
                        : [...prev.visitedQuestionIds, activeQ.id],
                };
            },
            { syncRemote: true }
        );
    }, [commitAttemptMutation]);

    const handleClearResponse = () => {
        const current = attemptStateRef.current;
        const activeQ = current ? questions[current.currentIndex] : undefined;
        if (!current || !activeQ || !current.answers[activeQ.id]) return;
        if (current.attemptMode === 'instant') return;

        triggerHaptic('light');
        playTap();
        commitAttemptMutation(
            (prev) => {
                const nextAnswers = { ...prev.answers };
                delete nextAnswers[activeQ.id];
                return {
                    ...prev,
                    answers: nextAnswers,
                };
            },
            { syncRemote: true }
        );
    };

    const handleToggleMarkForReview = () => {
        const current = attemptStateRef.current;
        const activeQ = current ? questions[current.currentIndex] : undefined;
        if (!current || !activeQ) return;

        triggerHaptic('light');
        playTap();
        commitAttemptMutation(
            (prev) => {
                const isAlreadyMarked = prev.markedForReview.includes(activeQ.id);
                return {
                    ...prev,
                    markedForReview: isAlreadyMarked
                        ? prev.markedForReview.filter((id) => id !== activeQ.id)
                        : [...prev.markedForReview, activeQ.id],
                };
            },
            { syncRemote: true }
        );
    };

    const handleJumpToIndex = (targetIndex: number) => {
        if (targetIndex < 0 || targetIndex >= questions.length) return;
        const targetQ = questions[targetIndex];
        if (!targetQ) return;

        triggerHaptic('light');
        playTap();
        setIsPaletteDrawerOpen(false);
        commitAttemptMutation(
            (prev) => {
                const flushed = withCurrentQuestionTimeFlushed(prev);
                return {
                    ...flushed,
                    currentIndex: targetIndex,
                    visitedQuestionIds: flushed.visitedQuestionIds.includes(targetQ.id)
                        ? flushed.visitedQuestionIds
                        : [...flushed.visitedQuestionIds, targetQ.id],
                };
            },
            { syncRemote: false }
        );
    };

    const handlePrevious = () => {
        const currentIdx = attemptStateRef.current?.currentIndex ?? 0;
        if (currentIdx > 0) {
            handleJumpToIndex(currentIdx - 1);
        }
    };

    const handleSaveAndNext = () => {
        const currentIdx = attemptStateRef.current?.currentIndex ?? 0;
        if (currentIdx < questions.length - 1) {
            handleJumpToIndex(currentIdx + 1);
        } else {
            setIsSubmitDialogOpen(true);
        }
    };

    const handleConfirmPauseAndExit = async () => {
        triggerHaptic('light');
        const current = attemptStateRef.current;
        const currentTest = testRef.current;
        const currentQuestions = questionsRef.current;
        if (current) {
            const flushed = withCurrentQuestionTimeFlushed(current);
            attemptStateRef.current = flushed;
            // Rule 1 & 3: Await ONLY local durability (localStorage + IndexedDB ~2-8ms),
            // never block UI exit on Supabase network sync; failed/offline background sync
            // is automatically queued in useSyncStore for reconnect retry.
            const persisted = await savePreparedMockAttemptProgress(flushed, {
                syncRemote: true,
                backgroundRemoteSync: true,
                immediate: true,
            });

            // Rule 2: Optimistically update Dashboard React Query cache before exiting
            if (userId && currentTest) {
                const resolvedSeries =
                    currentTest[DB_TABLES.MOCK.SERIES] ??
                    currentTest.mock_series ??
                    currentTest.test_series ??
                    null;
                const resolvedCategory =
                    resolvedSeries?.[DB_TABLES.MOCK.CATEGORIES] ??
                    resolvedSeries?.mock_categories ??
                    resolvedSeries?.exam_categories ??
                    null;
                const optimisticContinueItem: ContinueLearningItem = {
                    attemptId: persisted.attemptId,
                    testId: String(currentTest.id ?? persisted.testId),
                    seriesId: currentTest.series_id ?? resolvedSeries?.id ?? null,
                    categoryId: resolvedSeries?.category_id ?? resolvedCategory?.id ?? null,
                    testName: String(currentTest.name ?? 'Mock Test'),
                    seriesName: String(resolvedSeries?.name ?? 'Test Series'),
                    categoryName: String(resolvedCategory?.name ?? 'Mock Tests'),
                    status: 'in_progress',
                    answeredCount: Object.keys(persisted.answers || {}).length,
                    totalQuestions: Math.max(
                        currentQuestions.length,
                        Array.isArray(currentTest.question_ids) ? currentTest.question_ids.length : 0
                    ),
                    attemptMode: persisted.attemptMode,
                    testAttemptMode: normalizeMockTestAttemptMode(currentTest.attempt_mode),
                    ...(() => {
                        const timerPolicy = normalizeLearningTimerPolicy(currentTest);
                        return {
                            learningTimerMode: timerPolicy.mode,
                            learningQuestionTimeSeconds: timerPolicy.secondsPerQuestion,
                        };
                    })(),
                    remainingSeconds: persisted.remainingSeconds,
                    durationMinutes: Number(currentTest.duration_minutes ?? 60),
                    score: 0,
                    totalMarks: Number(currentTest.total_marks ?? currentQuestions.length),
                    passingMarks: Number(currentTest.passing_marks ?? 0),
                    accuracy: 0,
                    timeTakenSeconds: persisted.elapsedSeconds,
                    activityAt: persisted.updatedAt,
                    release_date: currentTest.release_date ?? null,
                    expiry_date: currentTest.expiry_date ?? null,
                    is_published: currentTest.is_published !== false,
                    series_is_published: resolvedSeries?.is_published !== false,
                    category_is_active: resolvedCategory?.is_active !== false,
                };
                queryClient.setQueryData(
                    ['latest-paused-mock-attempt', userId],
                    optimisticContinueItem
                );
            }
        }
        setIsExitDialogOpen(false);
        showToast({
            variant: 'info',
            title: 'Attempt Saved',
            message: 'Your mock test progress is safely saved. Resume anytime.',
            duration: 3500,
        });
        navigate(resolvePreparedExamBackTarget(location.state, testId, currentTest), {
            replace: true,
        });
    };

    const handleAdminSortChange = useCallback(
        (nextConfig: AdminQuestionSortConfig, sorted: Question[]) => {
            adminSortConfigRef.current = nextConfig;
            setAdminSortConfig(nextConfig);
            questionsRef.current = sorted;
            setQuestions(sorted);
            // Jump cleanly to index 0 so Admin immediately sees the sorted first question
            if (sorted.length > 0) {
                commitAttemptMutation(
                    (prev) => ({
                        ...withCurrentQuestionTimeFlushed(prev),
                        currentIndex: 0,
                        visitedQuestionIds: prev.visitedQuestionIds.includes(sorted[0].id)
                            ? prev.visitedQuestionIds
                            : [...prev.visitedQuestionIds, sorted[0].id],
                    }),
                    { syncRemote: false }
                );
            }
        },
        [commitAttemptMutation, withCurrentQuestionTimeFlushed]
    );

    const handleQuestionUpdated = useCallback((updatedQuestion: Question) => {
        const patchList = (list: Question[]) =>
            list.map((q) => (q.id === updatedQuestion.id ? { ...q, ...updatedQuestion } : q));
        allHydratedQuestionsRef.current = patchList(allHydratedQuestionsRef.current);
        baseQuestionsRef.current = patchList(baseQuestionsRef.current);
        const nextQuestions = patchList(questionsRef.current);
        questionsRef.current = nextQuestions;
        setQuestions(nextQuestions);
    }, []);

    const handleCycleLanguage = () => {
        triggerHaptic('light');
        playTap();
        const prev = languageModeRef.current;
        const next: LanguageViewMode =
            prev === 'bilingual' ? 'en' : prev === 'en' ? 'hi' : 'bilingual';
        languageModeRef.current = next;
        setLanguageModeState(next);
        setStoredLanguageMode(next);
    };

    const paletteCounts = useMemo(() => {
        const counts = {
            answered: 0,
            notAnswered: 0,
            markedForReview: 0,
            answeredAndMarked: 0,
            notVisited: 0,
        };
        if (!attemptState) return counts;
        const lookupSets = {
            markedSet: new Set(attemptState.markedForReview),
            visitedSet: new Set(attemptState.visitedQuestionIds),
        };

        for (const q of questions) {
            const status = resolveQuestionPaletteStatus(q.id, attemptState, lookupSets);
            if (status === 'answered') counts.answered += 1;
            else if (status === 'not_answered') counts.notAnswered += 1;
            else if (status === 'marked_for_review') counts.markedForReview += 1;
            else if (status === 'answered_and_marked') counts.answeredAndMarked += 1;
            else counts.notVisited += 1;
        }
        return counts;
    }, [questions, attemptState]);

    const filteredPaletteItems = useMemo(() => {
        if (!attemptState) return [];
        const lookupSets = {
            markedSet: new Set(attemptState.markedForReview),
            visitedSet: new Set(attemptState.visitedQuestionIds),
        };
        return questions
            .map((q, index) => ({
                question: q,
                index,
                status: resolveQuestionPaletteStatus(q.id, attemptState, lookupSets),
            }))
            .filter((item) => {
                if (paletteFilter === 'unanswered') {
                    return item.status === 'not_answered' || item.status === 'not_visited';
                }
                if (paletteFilter === 'marked') {
                    return (
                        item.status === 'marked_for_review' ||
                        item.status === 'answered_and_marked'
                    );
                }
                return true;
            });
    }, [questions, attemptState, paletteFilter]);

    const activePaperSlice = useMemo(
        () =>
            resolveActiveTestPaperSlice(
                test,
                questions,
                attemptState?.selectedLanguageTrack ?? null
            ),
        [test, questions, attemptState?.selectedLanguageTrack]
    );

    const sections = useMemo(() => {
        if (!attemptState || questions.length === 0) return [];
        const useResolvedSections =
            adminSortConfig.field === 'original' && activePaperSlice.sections.length > 0;
        return buildCbtSections(
            questions,
            attemptState,
            resolveQuestionPaletteStatus,
            useResolvedSections ? activePaperSlice.sections : null
        );
    }, [questions, attemptState, adminSortConfig.field, activePaperSlice.sections]);

    const learningDisplayAnswers = useMemo(() => {
        if (!attemptState) return {};
        const merged: Record<string, string> = { ...attemptState.answers };
        for (const [qId, timedOut] of Object.entries(timedOutQuestionIds)) {
            if (timedOut && !merged[qId]) {
                merged[qId] = 'TIME_UP';
            }
        }
        return merged;
    }, [attemptState, timedOutQuestionIds]);

    const learningTimeTakenMs = useMemo(() => {
        const result: Record<string, number> = {};
        if (!attemptState?.timeSpentByQuestion) return result;
        for (const [qId, secs] of Object.entries(attemptState.timeSpentByQuestion)) {
            if (Number.isFinite(secs) && secs > 0) {
                result[qId] = secs * 1000;
            }
        }
        return result;
    }, [attemptState?.timeSpentByQuestion]);

    const handleLearningToggleBookmark = useCallback(
        (questionId: string) => {
            const qObj = questions.find((q) => q.id === questionId);
            if (!qObj) return;
            const wasSaved =
                bookmarks.includes(qObj.id) || (qObj.v1_id ? bookmarks.includes(qObj.v1_id) : false);
            toggleBookmark(qObj);
            if (
                wasSaved &&
                userId &&
                (typeof navigator === 'undefined' || navigator.onLine !== false) &&
                typeof syncService?.removeBookmark === 'function'
            ) {
                syncService.removeBookmark(userId, qObj.id, qObj.v1_id).catch(() => {});
            }
        },
        [bookmarks, questions, toggleBookmark, userId]
    );

    const handleLearningSaveTimer = useCallback((qId: string, secs: number) => {
        const normalizedSecs = Math.max(0, Math.trunc(secs));
        if (learningRemainingTimesRef.current[qId] === normalizedSecs) return;
        const nextTimes = { ...learningRemainingTimesRef.current, [qId]: normalizedSecs };
        learningRemainingTimesRef.current = nextTimes;
        setLearningRemainingTimes(nextTimes);
    }, []);

    const handleLearningAnswer = useCallback(
        (questionId: string, option: string) => {
            if (option === 'TIME_UP') {
                const nextTimedOut = { ...timedOutQuestionIdsRef.current, [questionId]: true };
                const nextTimes = { ...learningRemainingTimesRef.current, [questionId]: 0 };
                timedOutQuestionIdsRef.current = nextTimedOut;
                learningRemainingTimesRef.current = nextTimes;
                setTimedOutQuestionIds(nextTimedOut);
                setLearningRemainingTimes(nextTimes);
                commitAttemptMutation(
                    (prev) => ({
                        ...withCurrentQuestionTimeFlushed(prev),
                        learningRemainingTimes: nextTimes,
                        timedOutQuestionIds: nextTimedOut,
                    }),
                    { syncRemote: false }
                );
                return;
            }
            handleSelectOption(option);
        },
        [commitAttemptMutation, handleSelectOption, withCurrentQuestionTimeFlushed]
    );

    if (loading) {
        return (
            <div className="min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 p-4 sm:p-6">
                <div className="max-w-5xl mx-auto">
                    <HeroSkeleton />
                </div>
            </div>
        );
    }

    if (blockedCourseSeries) {
        const backTarget = ROUTES.TEST_SERIES.SERIES(blockedCourseSeries.id);
        return (
            <div
                data-testid="cbt-paid-lock-screen"
                className="min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 p-4 sm:p-6"
            >
                <div className="max-w-2xl mx-auto space-y-6 pt-4">
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('light');
                            navigate(backTarget, { replace: true });
                        }}
                        className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm inline-flex items-center gap-2 hover:border-indigo-400 transition-all active:scale-95 touch-manipulation cursor-pointer"
                    >
                        <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Back to Series</span>
                    </button>

                    <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-sm text-center space-y-5">
                        <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                            <Lock className="w-8 h-8" aria-hidden="true" />
                        </div>
                        <div className="space-y-2">
                            <p className="text-xs font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                                Course Access Required
                            </p>
                            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                                {blockedCourseSeries.name}
                            </h1>
                            <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                                This test belongs to a paid course series. Unlock full access for{' '}
                                <strong className="text-slate-900 dark:text-white">
                                    ₹{blockedCourseSeries.price_inr}
                                </strong>{' '}
                                ({blockedCourseSeries.validity_days ?? 365} days validity) using your
                                Student ID{' '}
                                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">
                                    {profile?.student_id || ''}
                                </span>
                                .
                            </p>
                        </div>

                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
                            <button
                                type="button"
                                onClick={() => setIsCheckoutOpen(true)}
                                data-testid="cbt-lock-unlock-btn"
                                className="min-h-[48px] px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm inline-flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer shadow-sm"
                            >
                                <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                                <span>Unlock Series — ₹{blockedCourseSeries.price_inr}</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => navigate(backTarget, { replace: true })}
                                className="min-h-[48px] px-5 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-sm transition-all active:scale-95 touch-manipulation cursor-pointer"
                            >
                                View Free Demo Tests
                            </button>
                        </div>
                    </div>
                </div>

                <CourseCheckoutDialog
                    isOpen={isCheckoutOpen}
                    onClose={() => setIsCheckoutOpen(false)}
                    series={blockedCourseSeries}
                    studentId={profile?.student_id ?? null}
                    userId={userId}
                    onRequestSubmitted={() => {
                        loadExamSession();
                    }}
                />
            </div>
        );
    }

    if (showOnboarding && test && !blockedCourseSeries && !loadError) {
        const effectiveOnboardingMode = requestedAttemptMode;
        const localActives =
            testId && userId ? readLocalActiveAttemptsForTest(testId, userId) : [];
        const pausedSameMode =
            localActives.find((a) =>
                effectiveOnboardingMode
                    ? normalizeStudentAttemptMode(a.attemptMode) === effectiveOnboardingMode
                    : normalizeStudentAttemptMode(a.attemptMode) === 'mock'
            ) ??
            (effectiveOnboardingMode ? null : (localActives[0] ?? null));
        const pausedOtherForOnboarding: StudentAttemptMode | null = (() => {
            if (!localActives.length) return null;
            const otherLocal = localActives.find(
                (a) =>
                    !effectiveOnboardingMode ||
                    normalizeStudentAttemptMode(a.attemptMode) !== effectiveOnboardingMode
            );
            if (otherLocal) return normalizeStudentAttemptMode(otherLocal.attemptMode);
            return null;
        })();

        const handleResumePausedFromOnboarding = () => {
            if (!pausedSameMode || !testId) return;
            hydrateLearningAttemptTimers(pausedSameMode, test);
            applyIncomingBaseQuestions(
                allHydratedQuestionsRef.current.length > 0
                    ? allHydratedQuestionsRef.current
                    : questions,
                test,
                pausedSameMode.selectedLanguageTrack ?? null
            );
            attemptStateRef.current = pausedSameMode;
            syncExamClock(pausedSameMode.remainingSeconds);
            setAttemptState(pausedSameMode);
            setShowOnboarding(false);
            lastTickAtMsRef.current = Date.now();
            questionEnteredAtMsRef.current = Date.now();
            navigate(location.pathname, {
                replace: true,
                state: {
                    ...(routeStateObj ?? {}),
                    startFresh: false,
                    resumeAttemptId: pausedSameMode.attemptId,
                    attemptMode: pausedSameMode.attemptMode,
                },
            });
        };

        return (
            <MockOnboardingOverlay
                isOpen={showOnboarding}
                test={test}
                isQuestionsReady={questions.length > 0}
                isStarting={isStartingFromOnboarding}
                initialLanguage={languageMode}
                initialCbtSkin={selectedCbtSkinOverride}
                initialAttemptMode={effectiveOnboardingMode}
                hasOtherModePausedAttempt={pausedOtherForOnboarding}
                pausedAttemptBanner={
                    pausedSameMode
                        ? {
                              mode: normalizeStudentAttemptMode(pausedSameMode.attemptMode),
                              answeredCount: Object.keys(pausedSameMode.answers || {}).length,
                              totalQuestions: Math.max(
                                  questions.length,
                                  Array.isArray(test?.question_ids) ? test.question_ids.length : 0
                              ),
                              remainingLabel:
                                  normalizeStudentAttemptMode(pausedSameMode.attemptMode) === 'mock'
                                      ? formatExamCountdown(pausedSameMode.remainingSeconds)
                                      : null,
                          }
                        : null
                }
                onResumePaused={pausedSameMode ? handleResumePausedFromOnboarding : undefined}
                studentId={profile?.student_id ?? null}
                onStart={handleCompleteOnboarding}
                onCancel={handleCancelOnboarding}
            />
        );
    }

    if (!test || questions.length === 0 || !attemptState) {
        const backTarget = resolvePreparedExamBackTarget(location.state, testId, test);
        return (
            <div className="min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 p-4 sm:p-6">
                <div className="max-w-4xl mx-auto">
                    <div className="mb-6">
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                navigate(backTarget, { replace: true });
                            }}
                            className="min-h-[44px] min-w-[44px] scroll-mb-28 px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm inline-flex items-center gap-2 hover:border-indigo-400 transition-all active:scale-95 touch-manipulation cursor-pointer"
                        >
                            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>Back to Test</span>
                        </button>
                    </div>
                    <EmptyState
                        title="Test Not Found"
                        description={
                            loadError ||
                            'This mock test does not exist, has been unpublished, or is outside its scheduled window.'
                        }
                        icon={<BookOpen className="w-8 h-8" aria-hidden="true" />}
                        actionLabel="Back to Test"
                        onAction={() => navigate(backTarget, { replace: true })}
                        secondaryActionLabel="Retry"
                        onSecondaryAction={() => loadExamSession()}
                    />
                </div>
            </div>
        );
    }

    const currentIndex = Math.min(
        Math.max(0, attemptState.currentIndex),
        Math.max(0, questions.length - 1)
    );
    const activeQuestion = questions[currentIndex];
    const selectedAnswer = attemptState.answers[activeQuestion.id];
    const isInstantAnswerMode = attemptState.attemptMode === 'instant';
    const isAnswerChecked = isInstantAnswerMode && Boolean(selectedAnswer);
    const isCurrentMarked = attemptState.markedForReview.includes(activeQuestion.id);
    const activePaletteStatus = resolveQuestionPaletteStatus(activeQuestion.id, attemptState);
    const isUrgentTime = attemptState.remainingSeconds <= 300;
    const totalAnsweredCount = paletteCounts.answered + paletteCounts.answeredAndMarked;
    const totalMarks = Number(test.total_marks ?? questions.length);
    const negativeMarks = Math.abs(Number(test.negative_marks ?? 0));
    const marksPerQuestion =
        questions.length > 0 && totalMarks > 0
            ? Number((totalMarks / questions.length).toFixed(2))
            : 1;
    const isLastQuestion = currentIndex === questions.length - 1;
    const hasHindiContent = hasAnySwitchableHindiContent(questions, {
        includeExplanations: isInstantAnswerMode,
    });

    const requestedSkin =
        selectedCbtSkinOverride ?? (location.state as { cbtSkin?: unknown } | null)?.cbtSkin;
    const cbtSkin = resolveExamCbtSkin({ test, requestedSkin });
    const adminSortSlot = (
        <AdminQuestionSortControl
            questions={questions}
            originalQuestions={baseQuestionsRef.current}
            sortConfig={adminSortConfig}
            onSortChange={handleAdminSortChange}
            variant={
                isInstantAnswerMode
                    ? 'indigo'
                    : cbtSkin === 'ssc_cgl_tcs_ion'
                      ? 'tcs'
                      : 'default'
            }
        />
    );
    const studentName = getUserDisplayName(profile, user, 'Student');
    const studentId = profile?.student_id ?? null;

    const skinProps = {
        test,
        questions,
        attemptState,
        currentIndex,
        activeQuestion,
        selectedAnswer,
        isCurrentMarked,
        isInstantAnswerMode,
        isAnswerChecked,
        activePaletteStatus,
        paletteCounts,
        filteredPaletteItems,
        paletteFilter,
        setPaletteFilter,
        sections,
        paperLabelByQId: activePaperSlice.paperLabelByQId,
        languageMode,
        onCycleLanguage: handleCycleLanguage,
        setLanguageMode,
        hasHindiContent,
        zoomScale,
        setZoomScale,
        studentName,
        studentId,
        isOfflineMode,
        isSubmitting,
        isPaletteDrawerOpen,
        setIsPaletteDrawerOpen,
        isExitDialogOpen,
        setIsExitDialogOpen,
        isSubmitDialogOpen,
        setIsSubmitDialogOpen,
        formatCountdown: formatExamCountdown,
        clockStore: examClockStoreRef.current,
        onSelectOption: handleSelectOption,
        onToggleMarkForReview: handleToggleMarkForReview,
        onClearResponse: handleClearResponse,
        onSaveAndNext: handleSaveAndNext,
        onPrevious: handlePrevious,
        onJumpToIndex: handleJumpToIndex,
        onConfirmPauseAndExit: handleConfirmPauseAndExit,
        onConfirmSubmit: handleConfirmSubmit,
        adminSortSlot,
        isAdminControlsEnabled: isAdminUser,
        onQuestionUpdated: handleQuestionUpdated,
        onEditModalOpenChange: setIsEditModalOpen,
    };

    if (isInstantAnswerMode) {
        const learningLang =
            languageMode === 'en' ? 'english' : languageMode === 'hi' ? 'hindi' : 'bilingual';
        const answeredCount = Object.keys(attemptState.answers).length;
        const unansweredCount = Math.max(0, questions.length - answeredCount);
        const resolvedLearningTimerPolicy = normalizeLearningTimerPolicy(test, {
            isAdminControlled: true,
        });

        return (
            <>
                <LearningSession
                    questions={questions}
                    filters={{} as any}
                    remainingTimes={learningRemainingTimes}
                    isPaused={isExitDialogOpen || isSubmitDialogOpen}
                    quizName={test.name}
                    testId={String(test.id ?? '')}
                    attemptId={attemptState.attemptId}
                    examContext={test}
                    sections={sections}
                    paperLabelByQId={activePaperSlice.paperLabelByQId}
                    currentIndex={currentIndex}
                    answers={learningDisplayAnswers}
                    bookmarks={bookmarks}
                    timeTaken={learningTimeTakenMs}
                    hiddenOptions={hiddenOptions}
                    onAnswer={handleLearningAnswer}
                    onNext={() => {
                        const currentIdx = attemptStateRef.current?.currentIndex ?? 0;
                        if (currentIdx < questions.length - 1) {
                            handleJumpToIndex(currentIdx + 1);
                        }
                    }}
                    onPrev={handlePrevious}
                    onJump={handleJumpToIndex}
                    onToggleBookmark={handleLearningToggleBookmark}
                    onFiftyFifty={(qId, opts) =>
                        setHiddenOptions((prev) => ({ ...prev, [qId]: opts }))
                    }
                    onComplete={() => setIsSubmitDialogOpen(true)}
                    onGoHome={() => setIsExitDialogOpen(true)}
                    onPause={(qId, remainingSecs) => {
                        if (qId && remainingSecs !== undefined) {
                            handleLearningSaveTimer(qId, remainingSecs);
                        }
                        setIsExitDialogOpen(true);
                    }}
                    onResume={() => setIsExitDialogOpen(false)}
                    onSaveTimer={handleLearningSaveTimer}
                    modeBadgeLabel="Learning Mode"
                    learningTimerPolicy={resolvedLearningTimerPolicy}
                    pauseBehavior="custom_callback"
                    finishButtonLabel="Finish & View Result"
                    initialLanguageMode={learningLang}
                    showAdminControls={isAdminUser}
                    onQuestionUpdated={handleQuestionUpdated}
                    onEditModalOpenChange={setIsEditModalOpen}
                    adminSortSlot={adminSortSlot}
                    onReorderQuestions={(nextOrder) => {
                        questionsRef.current = nextOrder;
                        setQuestions(nextOrder);
                    }}
                />

                <CbtPauseExitDialog
                    isOpen={isExitDialogOpen}
                    onClose={() => setIsExitDialogOpen(false)}
                    onConfirmPauseAndExit={handleConfirmPauseAndExit}
                    answeredCount={answeredCount}
                    title="Pause Learning Session?"
                    subtitle="Your answers are saved locally and synced. You can resume anytime from where you left off."
                    accentTone="indigo"
                    continueLabel="Cancel"
                    exitLabel="Pause & Exit"
                    variant="dialog"
                    ariaLabelledBy="learning-exam-exit-title"
                    dataTestId="learning-exit-dialog"
                    currentMode="instant"
                />

                <NativeDialog
                    isOpen={isSubmitDialogOpen}
                    onClose={() => {
                        if (!isSubmitting) setIsSubmitDialogOpen(false);
                    }}
                    variant="center"
                    ariaLabelledBy="learning-exam-submit-title"
                    className="max-w-md"
                    panelClassName="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 shadow-2xl space-y-5"
                >
                    <div className="flex items-start gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                            <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                        </div>
                        <div>
                            <h2
                                id="learning-exam-submit-title"
                                className="text-lg font-black text-slate-900 dark:text-white"
                            >
                                Finish Learning Session?
                            </h2>
                            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                                Review your performance summary, speed vs accuracy analysis, and solutions.
                            </p>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-center">
                        <div className="rounded-xl p-2.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/50">
                            <p className="text-lg font-black text-emerald-700 dark:text-emerald-300">
                                {answeredCount}
                            </p>
                            <p className="text-[11px] font-bold text-emerald-800/80 dark:text-emerald-300/80">
                                Answered
                            </p>
                        </div>
                        <div className="rounded-xl p-2.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                            <p className="text-lg font-black text-slate-700 dark:text-slate-200">
                                {unansweredCount}
                            </p>
                            <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                Unattempted
                            </p>
                        </div>
                    </div>

                    {unansweredCount > 0 && (
                        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/60 px-3 py-2 flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>
                                {unansweredCount} question{unansweredCount > 1 ? 's are' : ' is'} still unattempted.
                            </span>
                        </div>
                    )}

                    <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                        <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => setIsSubmitDialogOpen(false)}
                            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-sm transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-60"
                        >
                            Keep Practicing
                        </button>
                        <button
                            type="button"
                            disabled={isSubmitting}
                            onClick={() => handleConfirmSubmit(false)}
                            className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm inline-flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-60"
                        >
                            <Send className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>{isSubmitting ? 'Submitting...' : 'Confirm Finish'}</span>
                        </button>
                    </div>
                </NativeDialog>
            </>
        );
    }

    if (cbtSkin === 'ssc_cgl_tcs_ion') {
        return <TcsIonExamShell {...skinProps} />;
    }

    if (cbtSkin === 'ssc_cgl_eduquity') {
        return <EduquityExamShell {...skinProps} />;
    }

    return <BpscDefaultExamShell {...skinProps} />;
};
