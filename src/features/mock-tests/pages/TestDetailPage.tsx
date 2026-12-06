import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { Clipboard } from '@capacitor/clipboard';
import { Share } from '@capacitor/share';
import {
    AlertTriangle,
    ArrowRight,
    Award,
    BookmarkCheck,
    BookmarkPlus,
    BookOpen,
    Check,
    CheckCircle2,
    CheckSquare,
    Clock,
    History,
    Languages,
    Layers,
    Lock,
    PlayCircle,
    RefreshCw,
    Share2,
    ShieldCheck,
    SlidersHorizontal,
    Sparkles,
    Target,
    Trophy,
    WifiOff,
    X,
} from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { useAuth } from '@/features/auth';
import { getCanonicalExamById } from '@/features/dashboard/constants/examRegistry';
import { useNotification } from '@/hooks/useNotification';
import { triggerHaptic } from '@/lib/haptics';
import { telemetry } from '@/lib/telemetry';
import { useLayoutStore } from '@/stores/useLayoutStore';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';
import { KeyboardAwareBottomBar } from '@/components/ui/KeyboardAwareBottomBar';
import { NativeDialog } from '@/components/ui/NativeDialog';
import {
    MOCK_CACHE_INVALIDATED_EVENT,
    StudentAttemptMode,
    UserCourseEntitlementItem,
    UserTestAttemptItem,
    doesTextMatchCanonicalExam,
    fetchPublishedTests,
    fetchTestDetails,
    fetchUserCourseEntitlements,
    fetchUserTestAttempts,
    getCachedSeriesBundleSnapshot,
    getCachedTestDetailsSnapshot,
    getCachedUserCourseEntitlementsSnapshot,
    getCachedUserTestAttemptsSnapshot,
    isMockSeriesPaid,
    isMockTestSaved,
    normalizeMockSeriesType,
    normalizeMockTestAttemptMode,
    normalizeMockTestType,
    normalizeStudentAttemptMode,
    readSavedMockTestsIndexedDB,
    readTestDetailsIndexedDBCache,
    readUserCourseEntitlementsIndexedDBCache,
    readUserTestAttemptsIndexedDBCache,
    resolveMockTestAccess,
    toggleSavedMockTest,
} from '../api/mockTestsApi';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { CourseCheckoutDialog } from '../components/CourseCheckoutDialog';
import { EmptyState } from '../components/EmptyState';
import { HeroSkeleton } from '../components/Skeletons';
import {
    getAvailableCbtSkinOptions,
    isSscCglContext,
    resolveDefaultExamCbtSkin,
    setPreferredSscCglSkin,
    type CbtInterfaceSkin,
    type CbtSkinOptionItem,
    type LanguageViewMode,
} from '../components/cbt/types';
import { resolveExamOnboardingConfig } from '../config/examOnboardingRegistry';
import { extractShiftBadgeInfo } from '../utils/shiftMetadata';

const PRODUCTION_TEST_BASE_URL = 'https://aklabx.github.io/MindFlow/#/mcqs/test-series/test';

export const resolveTestDetailBackTarget = (locationState: unknown, test: any): string => {
    const candidate =
        (locationState as { returnTo?: unknown; from?: unknown } | null)?.returnTo ??
        (locationState as { returnTo?: unknown; from?: unknown } | null)?.from;

    if (typeof candidate === 'string' && candidate.startsWith('/') && !candidate.startsWith('//')) {
        return candidate;
    }

    const series = test?.mock_series ?? test?.test_series;
    if (series?.id) {
        return ROUTES.TEST_SERIES.SERIES(series.id);
    }

    const category = series?.mock_categories ?? series?.exam_categories;
    const bpscExam = getCanonicalExamById('bpsc');
    if (
        bpscExam &&
        (doesTextMatchCanonicalExam(bpscExam, category?.name) ||
            doesTextMatchCanonicalExam(bpscExam, series?.name) ||
            doesTextMatchCanonicalExam(bpscExam, test?.name))
    ) {
        return ROUTES.TEST_SERIES.BPSC;
    }

    return ROUTES.TEST_SERIES.ROOT;
};

const formatAttemptStatusLabel = (status?: UserTestAttemptItem['status'] | null): string => {
    if (status === 'completed') return 'Completed';
    if (status === 'abandoned') return 'Abandoned';
    return 'In Progress';
};

const formatDurationSeconds = (seconds: number | null): string => {
    if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return '—';
    const whole = Math.round(seconds);
    const hrs = Math.floor(whole / 3600);
    const mins = Math.floor((whole % 3600) / 60);
    const secs = whole % 60;
    if (hrs > 0) return `${hrs}h ${mins}m`;
    if (mins > 0) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
    return `${secs}s`;
};

const formatAttemptDate = (isoDate: string | null): string => {
    if (!isoDate) return 'Recently';
    const parsed = Date.parse(isoDate);
    if (Number.isNaN(parsed)) return 'Recently';
    try {
        return new Intl.DateTimeFormat('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
        }).format(new Date(parsed));
    } catch {
        return 'Recently';
    }
};

const buildHindiRulesSummary = (params: {
    durationMinutes: number;
    questionCount: number;
    totalMarks: number;
    negativeMarks: number;
}): string[] => [
    `कुल परीक्षा अवधि ${params.durationMinutes} मिनट है जिसमें ${params.totalMarks} अंकों के लिए ${params.questionCount} बहुविकल्पीय प्रश्न हैं।`,
    params.negativeMarks > 0
        ? `नकारात्मक अंकन लागू है: प्रत्येक गलत उत्तर के लिए -${params.negativeMarks} अंक काटे जाएंगे।`
        : 'इस परीक्षा में गलत उत्तरों के लिए कोई नकारात्मक अंकन नहीं है।',
    'समीक्षा के लिए चिह्नित एवं उत्तरित (Answered & Marked) प्रश्नों का अंतिम मूल्यांकन में गणना की जाएगी।',
    'आपके उत्तर स्वतः सहेजे जाते हैं और टाइमर शून्य होने पर परीक्षा स्वतः सबमिट हो जाएगी।',
];

const derivePartsSummary = (test: any): string[] => {
    if (!test || typeof test !== 'object') return [];
    const rawParts = Array.isArray(test.sections)
        ? test.sections
        : Array.isArray(test.parts)
          ? test.parts
          : Array.isArray(test.subjects)
            ? test.subjects
            : null;
    if (rawParts && rawParts.length > 0) {
        return rawParts
            .map((item: any) => {
                if (typeof item === 'string') return item.trim();
                if (item && typeof item === 'object') {
                    const name = String(item.name ?? item.title ?? item.subject ?? '').trim();
                    const count = item.question_count ?? item.count ?? item.questions;
                    if (name && count) return `${name} (${count} Qs)`;
                    return name;
                }
                return '';
            })
            .filter(Boolean);
    }
    return [];
};

const TEST_LANGUAGE_OPTIONS: Array<{
    id: LanguageViewMode;
    label: string;
    nativeHint: string;
}> = [
    { id: 'en', label: 'English', nativeHint: 'English only' },
    { id: 'hi', label: 'Hindi', nativeHint: 'हिन्दी माध्यम' },
    { id: 'bilingual', label: 'Bilingual', nativeHint: 'EN + HI' },
];

export const TestDetailPage: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { testId } = useParams<{ testId: string }>();
    const { user, profile } = useAuth();
    const { showToast } = useNotification();
    const setHideGlobalFooter = useLayoutStore((s) => s.setHideGlobalFooter);
    const userId = user?.id ?? null;

    useEffect(() => {
        setHideGlobalFooter(true);
        return () => setHideGlobalFooter(false);
    }, [setHideGlobalFooter]);

    const [test, setTest] = useState<any>(() =>
        testId ? getCachedTestDetailsSnapshot(testId) : null
    );
    const [loading, setLoading] = useState<boolean>(() => {
        if (!testId) return false;
        return !getCachedTestDetailsSnapshot(testId);
    });
    const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
    const [offlineNotice, setOfflineNotice] = useState<string | null>(null);
    const [attempts, setAttempts] = useState<UserTestAttemptItem[]>(() =>
        testId ? getCachedUserTestAttemptsSnapshot(testId, userId) ?? [] : []
    );
    const [entitlements, setEntitlements] = useState<UserCourseEntitlementItem[]>(() =>
        userId ? getCachedUserCourseEntitlementsSnapshot(userId) ?? [] : []
    );
    const [orderedSeriesTests, setOrderedSeriesTests] = useState<any[] | null>(() => {
        if (!testId) return null;
        const cachedTest = getCachedTestDetailsSnapshot(testId);
        const sid = String(
            cachedTest?.series_id ??
                cachedTest?.mock_series?.id ??
                cachedTest?.test_series?.id ??
                ''
        ).trim();
        return sid ? (getCachedSeriesBundleSnapshot(sid)?.tests ?? null) : null;
    });

    // Modular 2-step onboarding + Step 0 pattern popup state
    const [step, setStep] = useState<1 | 2>(1);
    const [selectedCbtSkin, setSelectedCbtSkin] = useState<CbtInterfaceSkin>(() =>
        resolveDefaultExamCbtSkin(null)
    );
    const hasUserSelectedSkinRef = useRef(false);
    const [isPatternDialogOpen, setIsPatternDialogOpen] = useState<boolean>(false);
    const [patternPromptDismissed, setPatternPromptDismissed] = useState<boolean>(false);
    const [instructionPreviewLang, setInstructionPreviewLang] =
        useState<LanguageViewMode>('bilingual');
    const [selectedTestLanguage, setSelectedTestLanguage] = useState<LanguageViewMode | ''>('');
    const [selectedAttemptMode, setSelectedAttemptMode] = useState<StudentAttemptMode>('mock');
    const [declarationAccepted, setDeclarationAccepted] = useState<boolean>(false);

    const [isCheckoutOpen, setIsCheckoutOpen] = useState<boolean>(false);
    const [attemptsLoading, setAttemptsLoading] = useState<boolean>(() =>
        Boolean(testId && userId && getCachedUserTestAttemptsSnapshot(testId, userId) === null)
    );
    const [showAllAttempts, setShowAllAttempts] = useState<boolean>(false);
    const [isSaved, setIsSaved] = useState<boolean>(() =>
        testId ? isMockTestSaved(testId, userId) : false
    );

    const fetchSeqRef = useRef<number>(0);
    const isMountedRef = useRef<boolean>(true);
    const hasTestRef = useRef<boolean>(Boolean(test));
    hasTestRef.current = Boolean(test);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    const loadTestData = useCallback(
        async (isManualRetry = false) => {
            if (!testId) {
                setTest(null);
                setLoading(false);
                setAttempts([]);
                setAttemptsLoading(false);
                setOfflineNotice(null);
                telemetry.emit('empty_state_seen', {
                    view: 'mock_test_detail',
                    triggerCondition: 'missing_test_id',
                });
                return;
            }

            const seq = ++fetchSeqRef.current;
            const syncTest = getCachedTestDetailsSnapshot(testId);
            const syncAttempts = getCachedUserTestAttemptsSnapshot(testId, userId);

            if (syncTest && !isManualRetry) {
                setTest(syncTest);
                hasTestRef.current = true;
                setLoading(false);
            } else if (!hasTestRef.current) {
                setLoading(true);
            }

            if (syncAttempts !== null) {
                setAttempts(syncAttempts);
                setAttemptsLoading(false);
            } else if (userId) {
                setAttemptsLoading(true);
            } else {
                setAttempts([]);
                setAttemptsLoading(false);
            }

            setIsSaved(isMockTestSaved(testId, userId));
            setOfflineNotice(null);
            setIsRefreshing(true);

            // Async IndexedDB hydration when sync caches are cold
            if (!syncTest || (userId && syncAttempts === null)) {
                const [idbTest, idbAttempts, idbSavedIds, idbEnt] = await Promise.all([
                    syncTest ? Promise.resolve(syncTest) : readTestDetailsIndexedDBCache(testId),
                    userId && syncAttempts === null
                        ? readUserTestAttemptsIndexedDBCache(testId, userId)
                        : Promise.resolve(syncAttempts),
                    userId ? readSavedMockTestsIndexedDB(userId) : Promise.resolve([]),
                    userId ? readUserCourseEntitlementsIndexedDBCache(userId) : Promise.resolve(null),
                ]);

                if (!isMountedRef.current || fetchSeqRef.current !== seq) return;

                if (idbEnt !== null) {
                    setEntitlements(idbEnt);
                }
                if (idbTest && !syncTest) {
                    setTest(idbTest);
                    hasTestRef.current = true;
                    setLoading(false);
                }
                if (idbAttempts !== null && syncAttempts === null) {
                    setAttempts(idbAttempts);
                    setAttemptsLoading(false);
                }
                if (userId) {
                    setIsSaved(idbSavedIds.includes(testId) || isMockTestSaved(testId, userId));
                }
            }

            const [detailResult, attemptsResult, entResult] = await Promise.allSettled([
                fetchTestDetails(testId),
                userId ? fetchUserTestAttempts(testId, userId) : Promise.resolve([] as UserTestAttemptItem[]),
                userId
                    ? fetchUserCourseEntitlements(userId, { forceRefresh: isManualRetry })
                    : Promise.resolve([] as UserCourseEntitlementItem[]),
            ]);

            if (!isMountedRef.current || fetchSeqRef.current !== seq) return;

            if (entResult.status === 'fulfilled') {
                setEntitlements(entResult.value);
            }

            if (detailResult.status === 'fulfilled') {
                setTest(detailResult.value);
                hasTestRef.current = true;
                setOfflineNotice(null);

                const resolvedTest = detailResult.value;
                const resolvedSeries = resolvedTest?.mock_series ?? resolvedTest?.test_series;
                const sid = String(resolvedTest?.series_id ?? resolvedSeries?.id ?? '').trim();
                if (sid && isMockSeriesPaid(resolvedSeries) && !resolvedTest?.is_free_demo) {
                    const cachedTests = getCachedSeriesBundleSnapshot(sid)?.tests ?? null;
                    if (cachedTests) {
                        setOrderedSeriesTests(cachedTests);
                    } else {
                        fetchPublishedTests(sid)
                            .then((list) => {
                                if (isMountedRef.current && fetchSeqRef.current === seq) {
                                    setOrderedSeriesTests(list);
                                }
                            })
                            .catch(() => {});
                    }
                }
            } else {
                const err = detailResult.reason as { message?: string; code?: string } | undefined;
                const msg = String(err?.message ?? '');
                const isUnavailableByPolicy =
                    err?.code === 'PGRST116' ||
                    msg.toLowerCase().includes('scheduled window') ||
                    msg.toLowerCase().includes('0 rows');

                if (isUnavailableByPolicy) {
                    setTest(null);
                    hasTestRef.current = false;
                    setOfflineNotice(null);
                    telemetry.emit('empty_state_seen', {
                        view: 'mock_test_detail',
                        triggerCondition: 'unpublished_or_outside_schedule_window',
                    });
                } else if (hasTestRef.current) {
                    setOfflineNotice('Showing cached mock test details while offline.');
                } else {
                    setTest(null);
                    setOfflineNotice(msg || 'Could not load mock test details.');
                    telemetry.emit('empty_state_seen', {
                        view: 'mock_test_detail',
                        triggerCondition: 'network_failed_no_cache',
                    });
                }
            }

            if (attemptsResult.status === 'fulfilled') {
                setAttempts(attemptsResult.value);
            }

            setLoading(false);
            setAttemptsLoading(false);
            setIsRefreshing(false);
        },
        [testId, userId]
    );

    useEffect(() => {
        setStep(1);
        setPatternPromptDismissed(false);
        setIsPatternDialogOpen(false);
        setSelectedTestLanguage('');
        setDeclarationAccepted(false);
        setShowAllAttempts(false);

        const nextSync = testId ? getCachedTestDetailsSnapshot(testId) : null;
        const nextAttempts = testId ? getCachedUserTestAttemptsSnapshot(testId, userId) : null;
        const nextSid = String(
            nextSync?.series_id ?? nextSync?.mock_series?.id ?? nextSync?.test_series?.id ?? ''
        ).trim();
        setTest(nextSync);
        setOrderedSeriesTests(nextSid ? (getCachedSeriesBundleSnapshot(nextSid)?.tests ?? null) : null);
        hasTestRef.current = Boolean(nextSync);
        setLoading(Boolean(testId && !nextSync));
        setAttempts(nextAttempts ?? []);
        setAttemptsLoading(Boolean(testId && userId && nextAttempts === null));
        setIsSaved(testId ? isMockTestSaved(testId, userId) : false);
        loadTestData(false);
    }, [testId, userId, loadTestData]);

    useEffect(() => {
        const handleCacheInvalidated = (e: Event) => {
            const scope = (e as CustomEvent<{ scope?: string }>)?.detail?.scope;
            if (scope === 'entitlements') {
                if (userId) {
                    const cachedEnt = getCachedUserCourseEntitlementsSnapshot(userId);
                    if (cachedEnt) setEntitlements(cachedEnt);
                }
                return;
            }
            void loadTestData(true);
        };
        window.addEventListener(MOCK_CACHE_INVALIDATED_EVENT, handleCacheInvalidated);
        return () => {
            window.removeEventListener(MOCK_CACHE_INVALIDATED_EVENT, handleCacheInvalidated);
        };
    }, [loadTestData, userId]);

    const series = test?.mock_series ?? test?.test_series;
    const category = series?.mock_categories ?? series?.exam_categories;

    const durationMinutes = Number(test?.duration_minutes ?? 0);
    const questionCount = Array.isArray(test?.question_ids) ? test.question_ids.length : 0;
    const totalMarks = Number(test?.total_marks ?? 0);
    const passingMarks = Number(test?.passing_marks ?? 0);
    const negativeMarks = Number(test?.negative_marks ?? 0);

    const isPyq =
        normalizeMockTestType(test?.test_type) === 'PYQ' ||
        normalizeMockSeriesType(series?.series_type) === 'PYQ';

    const shiftInfo = useMemo(() => extractShiftBadgeInfo(test), [test]);
    const partsSummary = useMemo(() => derivePartsSummary(test), [test]);

    const attemptStats = useMemo(() => {
        const totalAttempts = attempts.length;
        const inProgressAttempt = attempts.find((a) => a.status === 'in_progress') ?? null;
        const completedAttempts = attempts.filter((a) => a.status === 'completed');
        const bestScore =
            completedAttempts.length > 0
                ? Math.max(...completedAttempts.map((a) => a.score))
                : null;
        const bestAccuracy =
            completedAttempts.length > 0
                ? Math.max(...completedAttempts.map((a) => a.accuracy))
                : null;
        const latestAttempt = attempts[0] ?? null;
        const latestCompleted = completedAttempts[0] ?? null;
        return {
            totalAttempts,
            inProgressAttempt,
            completedAttempts,
            bestScore,
            bestAccuracy,
            latestAttempt,
            latestCompleted,
        };
    }, [attempts]);

    const visibleAttempts = useMemo(
        () => (showAllAttempts ? attempts : attempts.slice(0, 5)),
        [attempts, showAllAttempts]
    );

    const testAccess = useMemo(
        () =>
            resolveMockTestAccess({
                test,
                series,
                entitlements,
                orderedSeriesTests,
            }),
        [test, series, entitlements, orderedSeriesTests]
    );

    const showSscCglSkinChooser = useMemo(() => Boolean(test && isSscCglContext(test)), [test]);
    const availableSkinOptions = useMemo<CbtSkinOptionItem[]>(
        () => getAvailableCbtSkinOptions(test),
        [test]
    );
    const testAttemptPolicy = useMemo(
        () => normalizeMockTestAttemptMode(test?.attempt_mode),
        [test?.attempt_mode]
    );
    const effectiveAttemptMode: StudentAttemptMode =
        testAttemptPolicy === 'instant_only'
            ? 'instant'
            : testAttemptPolicy === 'mock_only'
              ? 'mock'
              : selectedAttemptMode;
    const isLearningFlow = effectiveAttemptMode === 'instant';

    useEffect(() => {
        hasUserSelectedSkinRef.current = false;
        setPatternPromptDismissed(false);
        setSelectedAttemptMode('mock');
    }, [testId]);

    useEffect(() => {
        if (!test) return;
        if (!hasUserSelectedSkinRef.current) {
            setSelectedCbtSkin(resolveDefaultExamCbtSkin(test));
        }
        if (testAttemptPolicy === 'instant_only') {
            setSelectedAttemptMode('instant');
        } else if (testAttemptPolicy === 'mock_only') {
            setSelectedAttemptMode('mock');
        }
    }, [test, testAttemptPolicy]);

    // Step 0: Auto-open SSC CGL Pattern modal once per visit when unlocked in Mock Mode
    useEffect(() => {
        if (
            !loading &&
            test &&
            showSscCglSkinChooser &&
            testAccess.unlocked &&
            !patternPromptDismissed &&
            !isLearningFlow &&
            availableSkinOptions.length > 1
        ) {
            setIsPatternDialogOpen(true);
        }
    }, [
        loading,
        test,
        showSscCglSkinChooser,
        testAccess.unlocked,
        patternPromptDismissed,
        isLearningFlow,
        availableSkinOptions.length,
    ]);

    const onboardingConfig = useMemo(
        () => resolveExamOnboardingConfig(test, selectedCbtSkin),
        [test, selectedCbtSkin]
    );

    const hindiRules = useMemo(
        () =>
            buildHindiRulesSummary({
                durationMinutes: Math.max(1, durationMinutes || 60),
                questionCount: Math.max(1, questionCount || 100),
                totalMarks: Math.max(1, totalMarks || questionCount || 100),
                negativeMarks: Math.max(0, negativeMarks),
            }),
        [durationMinutes, questionCount, totalMarks, negativeMarks]
    );

    const handleLogicalBack = () => {
        if (step === 2) {
            setStep(1);
            if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
            return;
        }
        navigate(resolveTestDetailBackTarget(location.state, test));
    };

    const handleRetry = () => {
        triggerHaptic('light');
        telemetry.emit('recovery_action_clicked', {
            view: 'mock_test_detail',
            actionChosen: 'retry_fetch',
        });
        loadTestData(true);
    };

    const handleToggleSave = () => {
        if (!test?.id) return;
        triggerHaptic('light');
        if (!userId) {
            showToast({
                variant: 'info',
                title: 'Sign in required',
                message: 'Sign in to bookmark mock tests to your profile.',
            });
            return;
        }
        const next = toggleSavedMockTest(test.id, userId);
        setIsSaved(next.saved);
        showToast({
            variant: 'success',
            title: next.saved ? 'Test Saved' : 'Removed from Saved',
            message: next.saved
                ? `${test.name} saved to your mock test bookmarks.`
                : `${test.name} removed from your saved mock tests.`,
        });
    };

    const handleShare = async () => {
        if (!test?.id) return;
        triggerHaptic('light');

        const canonicalUrl = Capacitor.isNativePlatform()
            ? `${PRODUCTION_TEST_BASE_URL}/${test.id}`
            : typeof window !== 'undefined'
              ? window.location.href
              : `${PRODUCTION_TEST_BASE_URL}/${test.id}`;
        const shareText = isLearningFlow
            ? `Practice "${test.name}" on MindFlow (${questionCount} Qs, Instant Answer Mode).`
            : `Practice "${test.name}" on MindFlow (${durationMinutes} mins, ${questionCount} Qs).`;

        try {
            if (Capacitor.isNativePlatform()) {
                await Share.share({
                    title: test.name,
                    text: shareText,
                    url: canonicalUrl,
                    dialogTitle: 'Share Mock Test',
                });
                showToast({
                    variant: 'success',
                    title: 'Test Shared',
                    message: `Share sheet opened for "${test.name}".`,
                });
                return;
            }

            const isWindowsDesktop =
                typeof navigator !== 'undefined' && /Windows NT/i.test(navigator.userAgent || '');

            if (
                !isWindowsDesktop &&
                typeof navigator !== 'undefined' &&
                typeof navigator.share === 'function'
            ) {
                await navigator.share({
                    title: test.name,
                    text: shareText,
                    url: canonicalUrl,
                });
                showToast({
                    variant: 'success',
                    title: 'Test Shared',
                    message: `Share dialog opened for "${test.name}".`,
                });
                return;
            }
        } catch (err: any) {
            const name = String(err?.name ?? '');
            const msg = String(err?.message ?? '');
            const isExplicitCancel =
                /cancel|dismiss|user/i.test(msg) || (name === 'AbortError' && !/failed/i.test(msg));
            if (isExplicitCancel) {
                return;
            }
        }

        try {
            if (Capacitor.isNativePlatform()) {
                await Clipboard.write({ string: canonicalUrl });
            } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(canonicalUrl);
            } else {
                await Clipboard.write({ string: canonicalUrl });
            }
            showToast({
                variant: 'success',
                title: 'Link Copied',
                message: 'Mock test link copied to clipboard.',
            });
        } catch {
            showToast({
                variant: 'error',
                title: 'Share Failed',
                message: 'Could not share or copy the mock test link.',
            });
        }
    };

    const handleSelectPattern = (skin: CbtInterfaceSkin) => {
        triggerHaptic('light');
        hasUserSelectedSkinRef.current = true;
        setSelectedCbtSkin(skin);
        if (skin === 'ssc_cgl_tcs_ion' || skin === 'ssc_cgl_eduquity') {
            setPreferredSscCglSkin(skin);
        }
    };

    const handleClosePatternDialog = () => {
        setPatternPromptDismissed(true);
        setIsPatternDialogOpen(false);
    };

    const handleAdvanceToStep2 = () => {
        if (!testAccess.unlocked) {
            triggerHaptic('light');
            setIsCheckoutOpen(true);
            return;
        }
        triggerHaptic('light');
        setStep(2);
        if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    };

    const handleResumeInProgress = () => {
        if (!test?.id || !attemptStats.inProgressAttempt) return;
        if (!testAccess.unlocked) {
            triggerHaptic('light');
            setIsCheckoutOpen(true);
            return;
        }
        triggerHaptic('medium');
        navigate(`/exam/${test.id}`, {
            state: {
                returnTo: location.pathname,
                resumeAttemptId: attemptStats.inProgressAttempt.id,
                cbtSkin: selectedCbtSkin,
                attemptMode:
                    testAttemptPolicy === 'instant_only'
                        ? 'instant'
                        : testAttemptPolicy === 'mock_only'
                          ? 'mock'
                          : normalizeStudentAttemptMode(attemptStats.inProgressAttempt.attempt_mode),
            },
        });
    };

    const handleBeginExam = () => {
        if (!test?.id) return;
        if (!testAccess.unlocked) {
            triggerHaptic('light');
            setIsCheckoutOpen(true);
            return;
        }
        if (!isLearningFlow && (!selectedTestLanguage || !declarationAccepted)) return;
        const resolvedLanguage: LanguageViewMode = selectedTestLanguage || 'bilingual';
        triggerHaptic('medium');
        navigate(`/exam/${test.id}`, {
            state: {
                returnTo: location.pathname,
                initialLanguage: resolvedLanguage,
                cbtSkin: isLearningFlow ? 'bpsc_default' : selectedCbtSkin,
                attemptMode: effectiveAttemptMode,
            },
        });
    };

    const headerActions = test ? (
        <div className="flex items-center gap-1.5">
            <button
                type="button"
                aria-pressed={isSaved}
                onClick={handleToggleSave}
                className={`min-h-[44px] min-w-[44px] px-2.5 sm:px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-bold transition-all active:scale-95 touch-manipulation cursor-pointer border ${
                    isSaved
                        ? 'bg-indigo-50 dark:bg-indigo-900/40 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-200'
                        : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200'
                }`}
            >
                {isSaved ? (
                    <BookmarkCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                    <BookmarkPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span className="sr-only sm:not-sr-only">{isSaved ? 'Saved' : 'Save'}</span>
            </button>
            <button
                type="button"
                onClick={handleShare}
                className="min-h-[44px] min-w-[44px] px-2.5 sm:px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer"
            >
                <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">Share</span>
            </button>
            <button
                type="button"
                onClick={handleRetry}
                disabled={isRefreshing}
                aria-label="Refresh test details"
                className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-60"
            >
                <RefreshCw
                    className={`w-4 h-4 shrink-0 ${isRefreshing ? 'animate-spin text-indigo-500' : ''}`}
                    aria-hidden="true"
                />
            </button>
        </div>
    ) : null;

    if (loading) {
        return (
            <div className="flex flex-col min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-900 pb-28 scroll-mb-28 overflow-x-clip transition-colors duration-300">
                <DedicatedPageHeader
                    title="Test Details"
                    onBack={handleLogicalBack}
                    backLabel="Back"
                    maxWidthClass="max-w-4xl"
                />
                <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-4">
                    <HeroSkeleton />
                </div>
            </div>
        );
    }

    if (!test) {
        return (
            <div className="flex flex-col min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-900 pb-28 scroll-mb-28 overflow-x-clip transition-colors duration-300">
                <DedicatedPageHeader
                    title="Test Details"
                    onBack={handleLogicalBack}
                    backLabel="Back"
                    maxWidthClass="max-w-4xl"
                />
                <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 pt-6">
                    <EmptyState
                        title="Test Not Found"
                        description={
                            offlineNotice ||
                            'This test does not exist, has been unpublished, or is outside its scheduled window.'
                        }
                        icon={<BookOpen className="w-8 h-8" aria-hidden="true" />}
                        actionLabel="Back to Mock Tests"
                        onAction={handleLogicalBack}
                        secondaryActionLabel="Retry"
                        onSecondaryAction={handleRetry}
                    />
                </div>
            </div>
        );
    }

    const canBeginExam = Boolean(selectedTestLanguage) && declarationAccepted;
    const activePatternOption =
        availableSkinOptions.find((opt) => opt.id === selectedCbtSkin) ?? availableSkinOptions[0];

    return (
        <div className="flex flex-col min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-900 pb-32 scroll-mb-32 overflow-x-clip transition-colors duration-300">
            <DedicatedPageHeader
                title={test.name || 'Test Details'}
                subtitle={
                    isLearningFlow
                        ? `${series?.name ? `${series.name} • ` : ''}Learning Mode`
                        : step === 1
                          ? `${series?.name ? `${series.name} • ` : ''}Step 1 of 2: General Instructions`
                          : `${series?.name ? `${series.name} • ` : ''}Step 2 of 2: Special Instructions`
                }
                onBack={handleLogicalBack}
                backLabel={step === 2 && !isLearningFlow ? 'Back to Step 1' : 'Back'}
                rightActions={headerActions}
                maxWidthClass="max-w-4xl"
            />

            <div className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 pt-3 space-y-4">
                <Breadcrumbs
                    items={[
                        { label: 'Mock Tests', path: ROUTES.TEST_SERIES.ROOT },
                        ...(category?.name
                            ? [
                                  {
                                      label: category.name,
                                      path: category.id
                                          ? ROUTES.TEST_SERIES.CATEGORY(category.id)
                                          : undefined,
                                  },
                              ]
                            : []),
                        ...(series?.name
                            ? [
                                  {
                                      label: series.name,
                                      path: series.id
                                          ? ROUTES.TEST_SERIES.SERIES(series.id)
                                          : undefined,
                                  },
                              ]
                            : []),
                        { label: test.name },
                    ]}
                />

                {offlineNotice && (
                    <div
                        role="status"
                        className="rounded-2xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                        <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-amber-800 dark:text-amber-200">
                            <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>{offlineNotice}</span>
                        </div>
                        <button
                            type="button"
                            onClick={handleRetry}
                            className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold transition-all active:scale-95 touch-manipulation cursor-pointer"
                        >
                            Retry
                        </button>
                    </div>
                )}

                {step === 1 || isLearningFlow ? (
                    <>
                        {/* Active Attempt / Latest Result Quick Banner */}
                        {(attemptStats.inProgressAttempt || attemptStats.latestCompleted) && (
                            <div
                                data-testid="test-detail-attempt-banner"
                                className="rounded-2xl bg-indigo-50/90 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                                <div className="min-w-0 space-y-0.5">
                                    <p className="text-xs sm:text-sm font-black text-indigo-950 dark:text-indigo-100">
                                        {attemptStats.inProgressAttempt
                                            ? `You have an active attempt in progress${
                                                  attemptStats.inProgressAttempt.attempt_mode === 'instant'
                                                      ? ' (Instant Answer Mode)'
                                                      : ''
                                              }`
                                            : `Latest Score: ${attemptStats.latestCompleted?.score}/${totalMarks} (${attemptStats.latestCompleted?.accuracy}%)`}
                                    </p>
                                    <p className="text-xs font-medium text-indigo-800/80 dark:text-indigo-300/85">
                                        {attemptStats.inProgressAttempt
                                            ? 'Resume right where you left off, or proceed below to start a fresh attempt.'
                                            : 'Inspect your detailed scorecard & solutions, or complete onboarding below to retake.'}
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                    {attemptStats.inProgressAttempt && testAccess.unlocked && (
                                        <button
                                            type="button"
                                            onClick={handleResumeInProgress}
                                            className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95 touch-manipulation cursor-pointer"
                                        >
                                            <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                                            <span>Resume Attempt</span>
                                        </button>
                                    )}
                                    {attemptStats.latestCompleted && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                triggerHaptic('light');
                                                navigate(
                                                    ROUTES.TEST_SERIES.RESULT(
                                                        test.id,
                                                        attemptStats.latestCompleted!.id
                                                    ),
                                                    { state: { returnTo: location.pathname } }
                                                );
                                            }}
                                            className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-indigo-200 dark:border-indigo-700 text-indigo-700 dark:text-indigo-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer"
                                        >
                                            <Trophy className="w-4 h-4 shrink-0" aria-hidden="true" />
                                            <span>View Latest Result</span>
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}

                        {/* Step 1: Exam Overview & General Instructions */}
                        <div className="w-full bg-white dark:bg-slate-800 rounded-2xl p-5 sm:p-6 shadow-xs border border-slate-200/80 dark:border-slate-700/70 space-y-6">
                            {/* Badges, Shift Info & Pattern Selector Trigger */}
                            <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span
                                            className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-extrabold uppercase tracking-wide ${
                                                isPyq
                                                    ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800/60'
                                                    : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60'
                                            }`}
                                        >
                                            {isPyq ? 'PYQ Paper' : 'Expert Mock'}
                                        </span>
                                        <span
                                            className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wide ${
                                                testAccess.reason === 'free_demo'
                                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                                                    : testAccess.reason === 'entitled'
                                                      ? 'bg-emerald-600 text-white'
                                                      : testAccess.isPaidSeries
                                                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                                                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                                            }`}
                                        >
                                            {testAccess.reason === 'free_demo'
                                                ? 'Free Demo'
                                                : testAccess.reason === 'entitled'
                                                  ? 'Unlocked'
                                                  : testAccess.isPaidSeries
                                                    ? 'PRO'
                                                    : 'Free'}
                                        </span>
                                        {shiftInfo && (
                                            <span
                                                data-testid="test-detail-shift-badge"
                                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60"
                                            >
                                                <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                                <span>{shiftInfo.compactText}</span>
                                            </span>
                                        )}
                                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 dark:bg-slate-700/60 text-slate-600 dark:text-slate-300">
                                            {category?.name ? `${category.name} • ` : ''}
                                            {series?.name || 'Prepared Mock Test'}
                                        </span>
                                        {profile?.student_id && (
                                            <span
                                                data-testid="test-detail-student-id"
                                                className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300"
                                            >
                                                {profile.student_id}
                                            </span>
                                        )}
                                    </div>

                                    {!isLearningFlow && availableSkinOptions.length > 1 && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                triggerHaptic('light');
                                                setIsPatternDialogOpen(true);
                                            }}
                                            data-testid="change-cbt-pattern-btn"
                                            className="min-h-[44px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer"
                                        >
                                            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                                            <span>
                                                {activePatternOption.shortTitle} •{' '}
                                                {showSscCglSkinChooser ? 'Change Pattern' : 'Change Interface'}
                                            </span>
                                        </button>
                                    )}
                                </div>

                                {test.description && (
                                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                                        {test.description}
                                    </p>
                                )}

                                {partsSummary.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-slate-400 mr-1">
                                            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                                            Sections:
                                        </span>
                                        {partsSummary.map((part) => (
                                            <span
                                                key={part}
                                                className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-700/60 text-slate-700 dark:text-slate-200"
                                            >
                                                {part}
                                            </span>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Mode-First Attempt Mode Selector (shown in Step 1 when policy === 'both') */}
                            {testAttemptPolicy === 'both' && (
                                <section
                                    aria-labelledby="select-attempt-mode-heading"
                                    className="border-t border-slate-100 dark:border-slate-700/50 pt-5 space-y-3"
                                >
                                    <div className="flex items-center gap-2">
                                        <Target className="w-4 h-4 text-violet-500" aria-hidden="true" />
                                        <h2
                                            id="select-attempt-mode-heading"
                                            className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white"
                                        >
                                            Choose Attempt Mode <span className="text-rose-500">*</span>
                                        </h2>
                                    </div>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">
                                        Practice in interactive Learning Mode with AI tutor support, or take a competitive timed Mock Exam.
                                    </p>
                                    <div
                                        role="radiogroup"
                                        aria-labelledby="select-attempt-mode-heading"
                                        className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                                    >
                                        <button
                                            type="button"
                                            role="radio"
                                            aria-checked={selectedAttemptMode === 'mock'}
                                            data-testid="student-attempt-mode-mock"
                                            onClick={() => {
                                                triggerHaptic('light');
                                                setSelectedAttemptMode('mock');
                                            }}
                                            className={`min-h-[68px] text-left p-3.5 rounded-2xl border-2 transition-all active:scale-95 touch-manipulation cursor-pointer ${
                                                selectedAttemptMode === 'mock'
                                                    ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-600 text-indigo-950 dark:text-indigo-100 shadow-xs'
                                                    : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                                            }`}
                                        >
                                            <span className="block text-sm font-black">
                                                Mock Test Mode
                                            </span>
                                            <span className="block text-[11px] sm:text-xs opacity-80 mt-0.5 leading-snug">
                                                Standard timed CBT exam · Score, solutions &amp; leaderboard rank after submission
                                            </span>
                                        </button>

                                        <button
                                            type="button"
                                            role="radio"
                                            aria-checked={selectedAttemptMode === 'instant'}
                                            data-testid="student-attempt-mode-instant"
                                            onClick={() => {
                                                triggerHaptic('light');
                                                setSelectedAttemptMode('instant');
                                                setStep(1);
                                            }}
                                            className={`min-h-[68px] text-left p-3.5 rounded-2xl border-2 transition-all active:scale-95 touch-manipulation cursor-pointer ${
                                                selectedAttemptMode === 'instant'
                                                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-600 text-emerald-950 dark:text-emerald-100 shadow-xs'
                                                    : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-400'
                                            }`}
                                        >
                                            <span className="block text-sm font-black">
                                                Learning Mode (Instant Answer)
                                            </span>
                                            <span className="block text-[11px] sm:text-xs opacity-80 mt-0.5 leading-snug">
                                                Instant answer, bilingual explanation, inline AI follow-up chat &amp; 50:50 lifeline (excluded from leaderboard)
                                            </span>
                                        </button>
                                    </div>
                                </section>
                            )}

                            {isLearningFlow && (
                                <section
                                    data-testid="student-instant-only-banner"
                                    className="rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/90 dark:bg-emerald-950/35 p-3.5 flex items-start gap-3"
                                >
                                    <CheckCircle2
                                        className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                                        aria-hidden="true"
                                    />
                                    <div>
                                        <p className="text-xs sm:text-sm font-black text-emerald-950 dark:text-emerald-100">
                                            Learning Mode Active (Instant Answer + AI Tutor)
                                        </p>
                                        <p className="text-[11px] sm:text-xs text-emerald-800/90 dark:text-emerald-200/85 mt-0.5 leading-snug">
                                            Opens in MindFlow&apos;s interactive Learning interface with instant right/wrong feedback, 50:50 lifeline, detailed explanation, and inline AI doubt chat. Competitive leaderboards rank only timed Mock Mode attempts.
                                        </p>
                                    </div>
                                </section>
                            )}

                            {/* Quick Facts Grid */}
                            <section aria-labelledby="exam-overview-heading">
                                <h2
                                    id="exam-overview-heading"
                                    className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mb-3"
                                >
                                    {isLearningFlow ? 'Practice Overview' : 'Exam Overview'}
                                </h2>
                                <dl className={`grid gap-3 ${isLearningFlow ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'}`}>
                                    <div className="bg-slate-50 dark:bg-slate-900/50 p-3.5 rounded-2xl flex flex-col items-center justify-center text-center border border-slate-100 dark:border-slate-700/50">
                                        <Clock className="w-4 h-4 text-indigo-500 mb-1.5" aria-hidden="true" />
                                        <dd className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-none mb-1">
                                            {isLearningFlow ? 'Untimed' : `${durationMinutes} mins`}
                                        </dd>
                                        <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                            {isLearningFlow ? 'Pace' : 'Duration'}
                                        </dt>
                                    </div>

                                    <div className="bg-slate-50 dark:bg-slate-900/50 p-3.5 rounded-2xl flex flex-col items-center justify-center text-center border border-slate-100 dark:border-slate-700/50">
                                        <CheckSquare className="w-4 h-4 text-emerald-500 mb-1.5" aria-hidden="true" />
                                        <dd className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-none mb-1">
                                            {questionCount}
                                        </dd>
                                        <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                            Questions
                                        </dt>
                                    </div>

                                    <div className="bg-slate-50 dark:bg-slate-900/50 p-3.5 rounded-2xl flex flex-col items-center justify-center text-center border border-slate-100 dark:border-slate-700/50">
                                        <Award className="w-4 h-4 text-amber-500 mb-1.5" aria-hidden="true" />
                                        <dd className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-none mb-1">
                                            {totalMarks}
                                        </dd>
                                        <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                            Total Marks
                                        </dt>
                                    </div>

                                    {!isLearningFlow && (
                                        <>
                                            <div className="bg-slate-50 dark:bg-slate-900/50 p-3.5 rounded-2xl flex flex-col items-center justify-center text-center border border-slate-100 dark:border-slate-700/50">
                                                <Target className="w-4 h-4 text-purple-500 mb-1.5" aria-hidden="true" />
                                                <dd className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-none mb-1">
                                                    {passingMarks > 0 ? passingMarks : 'N/A'}
                                                </dd>
                                                <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                                    Passing Marks
                                                </dt>
                                            </div>

                                            <div className="col-span-2 sm:col-span-1 bg-slate-50 dark:bg-slate-900/50 p-3.5 rounded-2xl flex flex-col items-center justify-center text-center border border-slate-100 dark:border-slate-700/50">
                                                <AlertTriangle className="w-4 h-4 text-rose-500 mb-1.5" aria-hidden="true" />
                                                <dd className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-none mb-1">
                                                    {negativeMarks > 0 ? `-${negativeMarks}` : 'None'}
                                                </dd>
                                                <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                                    Negative Marking
                                                </dt>
                                            </div>
                                        </>
                                    )}
                                </dl>
                            </section>

                            {isLearningFlow ? (
                                <section
                                    aria-labelledby="select-learning-language-heading"
                                    className="border-t border-slate-100 dark:border-slate-700/50 pt-5 space-y-3"
                                >
                                    <div className="flex items-center gap-2">
                                        <Languages className="w-4 h-4 text-indigo-500" aria-hidden="true" />
                                        <h2
                                            id="select-learning-language-heading"
                                            className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white"
                                        >
                                            Explanation &amp; Display Language
                                        </h2>
                                    </div>
                                    <div
                                        role="radiogroup"
                                        aria-labelledby="select-learning-language-heading"
                                        className="grid grid-cols-3 gap-2.5"
                                    >
                                        {TEST_LANGUAGE_OPTIONS.map((langOpt) => {
                                            const activeLang = selectedTestLanguage || 'bilingual';
                                            const isSelected = activeLang === langOpt.id;
                                            return (
                                                <button
                                                    key={langOpt.id}
                                                    type="button"
                                                    role="radio"
                                                    aria-checked={isSelected}
                                                    data-testid={`onboarding-lang-${langOpt.id}`}
                                                    onClick={() => {
                                                        triggerHaptic('light');
                                                        setSelectedTestLanguage(langOpt.id);
                                                    }}
                                                    className={`min-h-[48px] px-3 py-2.5 rounded-xl border-2 text-center transition-all active:scale-95 touch-manipulation cursor-pointer ${
                                                        isSelected
                                                            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-600 text-emerald-900 dark:text-emerald-100 shadow-xs'
                                                            : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-400'
                                                    }`}
                                                >
                                                    <span className="block text-xs sm:text-sm font-black">
                                                        {langOpt.label}
                                                    </span>
                                                    <span className="block text-[10px] sm:text-[11px] font-semibold opacity-75">
                                                        {langOpt.nativeHint}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </section>
                            ) : (
                            <>
                            {/* General Instructions + Language Preview Toggle */}
                            <section
                                aria-labelledby="general-instructions-heading"
                                className="bg-indigo-50/80 dark:bg-indigo-900/15 rounded-2xl p-4 sm:p-5 border border-indigo-100 dark:border-indigo-900/30 space-y-4"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2.5">
                                    <div>
                                        <h2
                                            id="general-instructions-heading"
                                            className="font-extrabold text-slate-900 dark:text-white text-sm sm:text-base"
                                        >
                                            General Instructions — {onboardingConfig.patternLabel}
                                        </h2>
                                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                                            {onboardingConfig.subtitle}
                                        </p>
                                    </div>

                                    <div
                                        role="group"
                                        aria-label="Instruction preview language"
                                        className="inline-flex items-center p-1 rounded-xl bg-white/90 dark:bg-slate-900/80 border border-indigo-200/70 dark:border-indigo-800/60"
                                    >
                                        {(
                                            [
                                                { id: 'en', label: 'English' },
                                                { id: 'hi', label: 'Hindi' },
                                                { id: 'bilingual', label: 'Bilingual' },
                                            ] as const
                                        ).map((opt) => (
                                            <button
                                                key={opt.id}
                                                type="button"
                                                aria-pressed={instructionPreviewLang === opt.id}
                                                onClick={() => {
                                                    triggerHaptic('light');
                                                    setInstructionPreviewLang(opt.id);
                                                }}
                                                className={`min-h-[44px] px-3 py-1 rounded-lg text-xs font-bold transition-all active:scale-95 touch-manipulation cursor-pointer ${
                                                    instructionPreviewLang === opt.id
                                                        ? 'bg-indigo-600 text-white shadow-xs'
                                                        : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                                                }`}
                                            >
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {(instructionPreviewLang === 'en' ||
                                    instructionPreviewLang === 'bilingual') && (
                                    <ul className="space-y-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200">
                                        {onboardingConfig.rules.map((rule, idx) => (
                                            <li key={idx} className="flex items-start gap-2.5">
                                                <span className="w-5 h-5 rounded-full bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-black inline-flex items-center justify-center shrink-0 mt-0.5">
                                                    {idx + 1}
                                                </span>
                                                <span>{rule}</span>
                                            </li>
                                        ))}
                                    </ul>
                                )}

                                {(instructionPreviewLang === 'hi' ||
                                    instructionPreviewLang === 'bilingual') && (
                                    <ul
                                        lang="hi"
                                        className="space-y-2 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 pt-2 border-t border-indigo-200/60 dark:border-indigo-800/40"
                                    >
                                        {hindiRules.map((rule, idx) => (
                                            <li key={idx} className="flex items-start gap-2.5">
                                                <span className="w-5 h-5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 text-[11px] font-black inline-flex items-center justify-center shrink-0 mt-0.5">
                                                    {idx + 1}
                                                </span>
                                                <span>{rule}</span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>
                            </>
                            )}

                            {/* Real Attempt History */}
                            <section className="border-t border-slate-100 dark:border-slate-700/50 pt-5">
                                <div className="flex items-center justify-between gap-2 mb-3.5">
                                    <h2 className="font-bold text-slate-900 dark:text-white text-base sm:text-lg inline-flex items-center gap-2">
                                        <History className="w-4 h-4 text-indigo-500" aria-hidden="true" />
                                        <span>Your Attempt History</span>
                                    </h2>
                                    {attemptStats.totalAttempts > 0 && (
                                        <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                                            {attemptStats.totalAttempts}{' '}
                                            {attemptStats.totalAttempts === 1 ? 'Attempt' : 'Attempts'}
                                        </span>
                                    )}
                                </div>

                                {attemptsLoading && attempts.length === 0 ? (
                                    <div className="space-y-3 animate-pulse" aria-busy="true">
                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                            {Array.from({ length: 4 }).map((_, idx) => (
                                                <div
                                                    key={idx}
                                                    className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-900/60"
                                                />
                                            ))}
                                        </div>
                                    </div>
                                ) : attempts.length === 0 ? (
                                    <div className="bg-slate-50 dark:bg-slate-900/50 rounded-2xl p-4 text-center border border-dashed border-slate-200 dark:border-slate-700">
                                        <p className="text-slate-600 dark:text-slate-400 font-medium text-xs sm:text-sm">
                                            You haven&apos;t attempted this test yet. Tap Next to review special instructions and begin.
                                        </p>
                                    </div>
                                ) : (
                                    <div className="space-y-4">
                                        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                            <div className="bg-slate-50 dark:bg-slate-900/50 rounded-xl p-3 border border-slate-100 dark:border-slate-700/60">
                                                <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                                    Attempts
                                                </dt>
                                                <dd className="mt-1 text-base sm:text-lg font-black text-slate-900 dark:text-white">
                                                    {attemptStats.totalAttempts}
                                                </dd>
                                            </div>
                                            <div className="bg-slate-50 dark:bg-slate-900/50 rounded-xl p-3 border border-slate-100 dark:border-slate-700/60">
                                                <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                                    Best Score
                                                </dt>
                                                <dd className="mt-1 text-base sm:text-lg font-black text-slate-900 dark:text-white">
                                                    {attemptStats.bestScore !== null
                                                        ? `${attemptStats.bestScore}/${totalMarks}`
                                                        : '—'}
                                                </dd>
                                            </div>
                                            <div className="bg-slate-50 dark:bg-slate-900/50 rounded-xl p-3 border border-slate-100 dark:border-slate-700/60">
                                                <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                                    Best Accuracy
                                                </dt>
                                                <dd className="mt-1 text-base sm:text-lg font-black text-slate-900 dark:text-white">
                                                    {attemptStats.bestAccuracy !== null
                                                        ? `${attemptStats.bestAccuracy.toFixed(1)}%`
                                                        : '—'}
                                                </dd>
                                            </div>
                                            <div className="bg-slate-50 dark:bg-slate-900/50 rounded-xl p-3 border border-slate-100 dark:border-slate-700/60">
                                                <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                                    Latest Status
                                                </dt>
                                                <dd className="mt-1 text-sm font-extrabold text-indigo-600 dark:text-indigo-400">
                                                    {formatAttemptStatusLabel(attemptStats.latestAttempt?.status)}
                                                </dd>
                                            </div>
                                        </dl>

                                        <ul className="space-y-2">
                                            {visibleAttempts.map((attempt, idx) => {
                                                const attemptNumber = attempts.length - idx;
                                                const isCompleted = attempt.status === 'completed';
                                                const passedCutoff =
                                                    isCompleted &&
                                                    passingMarks > 0 &&
                                                    attempt.score >= passingMarks;
                                                const belowCutoff =
                                                    isCompleted &&
                                                    passingMarks > 0 &&
                                                    attempt.score < passingMarks;

                                                return (
                                                    <li
                                                        key={attempt.id || idx}
                                                        className="bg-slate-50 dark:bg-slate-900/50 rounded-2xl px-4 py-3 border border-slate-200/70 dark:border-slate-700/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                                                    >
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <span className="text-xs font-black text-slate-700 dark:text-slate-200">
                                                                Attempt #{attemptNumber}
                                                            </span>
                                                            <span
                                                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                                                    attempt.status === 'completed'
                                                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                                                                        : attempt.status === 'abandoned'
                                                                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
                                                                          : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                                                                }`}
                                                            >
                                                                {attempt.status === 'completed' && (
                                                                    <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                                                )}
                                                                {formatAttemptStatusLabel(attempt.status)}
                                                            </span>
                                                            {passedCutoff && (
                                                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-300">
                                                                    Passed
                                                                </span>
                                                            )}
                                                            {belowCutoff && (
                                                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300">
                                                                    Below Cutoff
                                                                </span>
                                                            )}
                                                        </div>

                                                        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-x-4 gap-y-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                                                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                                                <span>
                                                                    Score:{' '}
                                                                    <strong className="text-slate-900 dark:text-white">
                                                                        {attempt.score} / {totalMarks}
                                                                    </strong>
                                                                </span>
                                                                <span>
                                                                    Accuracy:{' '}
                                                                    <strong className="text-slate-900 dark:text-white">
                                                                        {attempt.accuracy}%
                                                                    </strong>
                                                                </span>
                                                                <span>{formatDurationSeconds(attempt.time_taken_seconds)}</span>
                                                                <span className="text-slate-500 dark:text-slate-400">
                                                                    {formatAttemptDate(
                                                                        attempt.end_time ??
                                                                            attempt.start_time ??
                                                                            attempt.created_at
                                                                    )}
                                                                </span>
                                                            </div>

                                                            {isCompleted && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        triggerHaptic('light');
                                                                        navigate(
                                                                            ROUTES.TEST_SERIES.RESULT(
                                                                                test.id,
                                                                                attempt.id
                                                                            ),
                                                                            {
                                                                                state: {
                                                                                    returnTo:
                                                                                        location.pathname,
                                                                                },
                                                                            }
                                                                        );
                                                                    }}
                                                                    className="px-3 py-1.5 min-h-[44px] min-w-[44px] rounded-xl text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-600 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 dark:text-indigo-300 transition-all active:scale-95 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                                                                    aria-label={`View solutions for Attempt #${attemptNumber}`}
                                                                >
                                                                    <span>View Solution</span>
                                                                </button>
                                                            )}
                                                        </div>
                                                    </li>
                                                );
                                            })}
                                        </ul>

                                        {attempts.length > 5 && (
                                            <div className="flex justify-center pt-1">
                                                <button
                                                    type="button"
                                                    onClick={() => setShowAllAttempts((prev) => !prev)}
                                                    className="min-h-[44px] min-w-[44px] scroll-mb-28 px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700/70 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold transition-all active:scale-95 touch-manipulation cursor-pointer"
                                                >
                                                    {showAllAttempts
                                                        ? 'Show less'
                                                        : `Show all (${attempts.length})`}
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </section>
                        </div>
                    </>
                ) : (
                    /* Step 2: Special Instructions, UI Symbol Legend, Language & Integrity Declaration */
                    <div
                        data-testid="onboarding-step-2"
                        className="w-full bg-white dark:bg-slate-800 rounded-2xl p-5 sm:p-6 shadow-xs border border-slate-200/80 dark:border-slate-700/70 space-y-6"
                    >
                        {/* UI Symbol Legend */}
                        <section aria-labelledby="symbol-legend-heading" className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h2
                                    id="symbol-legend-heading"
                                    className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white"
                                >
                                    Question Palette Symbols — {onboardingConfig.patternLabel}
                                </h2>
                                {profile?.student_id && (
                                    <span
                                        data-testid="test-detail-student-id"
                                        className="inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-mono font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300"
                                    >
                                        {profile.student_id}
                                    </span>
                                )}
                            </div>

                            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {onboardingConfig.symbolLegend.map((item) => (
                                    <li
                                        key={item.id}
                                        className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-700/60"
                                    >
                                        <span
                                            aria-hidden="true"
                                            className={`w-9 h-9 border text-xs font-black inline-flex items-center justify-center shrink-0 ${item.colorClass} ${item.shapeClass}`}
                                        >
                                            1
                                            {item.badgeIcon === 'dot' && (
                                                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 border border-white dark:border-slate-900" />
                                            )}
                                            {item.badgeIcon === 'check' && (
                                                <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-white inline-flex items-center justify-center border border-white dark:border-slate-900">
                                                    <Check className="w-2.5 h-2.5" aria-hidden="true" />
                                                </span>
                                            )}
                                        </span>
                                        <div className="min-w-0">
                                            <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                                                {item.label}
                                            </p>
                                            <p className="text-[11px] sm:text-xs font-medium text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                                                {item.description}
                                            </p>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        </section>

                        {/* Action Button Visuals */}
                        <section
                            aria-labelledby="action-controls-heading"
                            className="border-t border-slate-100 dark:border-slate-700/50 pt-5 space-y-3"
                        >
                            <h2
                                id="action-controls-heading"
                                className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white"
                            >
                                Navigation &amp; Action Buttons
                            </h2>
                            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {onboardingConfig.actionButtons.map((btn) => (
                                    <li
                                        key={btn.id}
                                        className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-100 dark:border-slate-700/60"
                                    >
                                        <span
                                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-black whitespace-nowrap shrink-0 ${btn.visualClass}`}
                                        >
                                            {btn.label}
                                        </span>
                                        <p className="text-[11px] sm:text-xs font-medium text-slate-600 dark:text-slate-300 leading-snug">
                                            {btn.description}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        </section>

                        {/* All the Best! Banner */}
                        <div className="rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50 to-indigo-50 dark:from-emerald-950/30 dark:via-teal-950/30 dark:to-indigo-950/30 border border-emerald-200/80 dark:border-emerald-800/50 p-4 flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                                <Sparkles className="w-5 h-5" aria-hidden="true" />
                            </div>
                            <div>
                                <p className="text-sm sm:text-base font-black text-emerald-950 dark:text-emerald-100">
                                    All the Best!
                                </p>
                                <p className="text-xs font-medium text-emerald-800/85 dark:text-emerald-200/85">
                                    Stay calm, manage your time across sections, and trust your preparation.
                                </p>
                            </div>
                        </div>

                        {/* Select Test Language */}
                        <section
                            aria-labelledby="select-test-language-heading"
                            className="border-t border-slate-100 dark:border-slate-700/50 pt-5 space-y-3"
                        >
                            <div className="flex items-center gap-2">
                                <Languages className="w-4 h-4 text-indigo-500" aria-hidden="true" />
                                <h2
                                    id="select-test-language-heading"
                                    className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white"
                                >
                                    Select Test Language <span className="text-rose-500">*</span>
                                </h2>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Choose your preferred question display language before starting (you can switch anytime inside the exam).
                            </p>
                            <div
                                role="radiogroup"
                                aria-labelledby="select-test-language-heading"
                                className="grid grid-cols-3 gap-2.5"
                            >
                                {TEST_LANGUAGE_OPTIONS.map((langOpt) => {
                                    const isSelected = selectedTestLanguage === langOpt.id;
                                    return (
                                        <button
                                            key={langOpt.id}
                                            type="button"
                                            role="radio"
                                            aria-checked={isSelected}
                                            data-testid={`onboarding-lang-${langOpt.id}`}
                                            onClick={() => {
                                                triggerHaptic('light');
                                                setSelectedTestLanguage(langOpt.id);
                                            }}
                                            className={`min-h-[48px] px-3 py-2.5 rounded-xl border-2 text-center transition-all active:scale-95 touch-manipulation cursor-pointer ${
                                                isSelected
                                                    ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-600 text-indigo-900 dark:text-indigo-100 shadow-xs'
                                                    : 'bg-slate-50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                                            }`}
                                        >
                                            <span className="block text-xs sm:text-sm font-black">
                                                {langOpt.label}
                                            </span>
                                            <span className="block text-[10px] sm:text-[11px] font-semibold opacity-75">
                                                {langOpt.nativeHint}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </section>

                        {/* Mandatory Exam Integrity Declaration */}
                        <section
                            aria-labelledby="integrity-declaration-heading"
                            className="border-t border-slate-100 dark:border-slate-700/50 pt-5 space-y-2.5"
                        >
                            <h2
                                id="integrity-declaration-heading"
                                className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2"
                            >
                                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                                <span>Exam Integrity Declaration</span>
                            </h2>
                            <label
                                htmlFor="exam-integrity-checkbox"
                                className="min-h-[44px] flex items-start gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 cursor-pointer select-none"
                            >
                                <input
                                    id="exam-integrity-checkbox"
                                    type="checkbox"
                                    checked={declarationAccepted}
                                    onChange={(e) => {
                                        triggerHaptic('light');
                                        setDeclarationAccepted(e.target.checked);
                                    }}
                                    data-testid="onboarding-declaration-checkbox"
                                    className="mt-0.5 w-5 h-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0 cursor-pointer"
                                />
                                <span className="text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 leading-relaxed">
                                    {onboardingConfig.declarationText}
                                </span>
                            </label>
                        </section>
                    </div>
                )}
            </div>

            {/* Sticky Bottom Action Bar */}
            <KeyboardAwareBottomBar
                hasGlobalFooter={false}
                fullWidth
                className="z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md"
            >
                <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
                    {step === 1 || isLearningFlow ? (
                        !testAccess.unlocked ? (
                            <button
                                type="button"
                                onClick={handleAdvanceToStep2}
                                data-testid="test-detail-unlock-cta"
                                className="w-full min-h-[44px] min-w-[44px] px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer shadow-md"
                            >
                                <Lock className="w-5 h-5 shrink-0" aria-hidden="true" />
                                <span>Unlock Series — ₹{testAccess.priceInr}</span>
                            </button>
                        ) : isLearningFlow ? (
                            <button
                                type="button"
                                onClick={handleBeginExam}
                                data-testid="test-detail-primary-cta"
                                className="w-full min-h-[44px] min-w-[44px] px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer shadow-md"
                            >
                                <PlayCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                                <span>Start Learning Mode</span>
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={handleAdvanceToStep2}
                                data-testid="onboarding-next-btn"
                                className="w-full min-h-[44px] min-w-[44px] px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer shadow-md"
                            >
                                <span>Next</span>
                                <ArrowRight className="w-5 h-5 shrink-0" aria-hidden="true" />
                            </button>
                        )
                    ) : (
                        <>
                            <button
                                type="button"
                                onClick={() => {
                                    triggerHaptic('light');
                                    setStep(1);
                                }}
                                data-testid="onboarding-back-step1-btn"
                                className="min-h-[44px] min-w-[44px] px-5 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-bold text-sm inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                            >
                                <span>Back</span>
                            </button>
                            <button
                                type="button"
                                disabled={!canBeginExam}
                                onClick={handleBeginExam}
                                data-testid="test-detail-primary-cta"
                                className="flex-1 min-h-[44px] min-w-[44px] px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer shadow-md disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                                <PlayCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                                <span>I am ready to begin</span>
                            </button>
                        </>
                    )}
                </div>
            </KeyboardAwareBottomBar>

            {/* Universal CBT Interface & Pattern Selector Modal (auto-opens on SSC CGL only) */}
            <NativeDialog
                isOpen={isPatternDialogOpen}
                onClose={handleClosePatternDialog}
                variant="center"
                ariaLabelledBy="ssc-pattern-dialog-title"
                dataTestId="ssc-cgl-cbt-skin-dialog"
                className="max-w-lg"
                panelClassName="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl space-y-4"
            >
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <p className="text-[11px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                            Choose CBT Interface
                        </p>
                        <h2
                            id="ssc-pattern-dialog-title"
                            className="text-lg font-black text-slate-900 dark:text-white mt-0.5"
                        >
                            {showSscCglSkinChooser
                                ? 'Select SSC CGL Exam Pattern'
                                : 'Select Exam Interface'}
                        </h2>
                    </div>
                    <button
                        type="button"
                        onClick={handleClosePatternDialog}
                        aria-label="Close pattern selector"
                        className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer shrink-0"
                    >
                        <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                </div>

                <div
                    data-testid="ssc-cgl-cbt-skin-selector"
                    role="radiogroup"
                    aria-label="Exam CBT Interface Selector"
                    className="grid grid-cols-1 gap-2.5"
                >
                    {availableSkinOptions.map((opt) => {
                        const active = selectedCbtSkin === opt.id;
                        return (
                            <button
                                key={opt.id}
                                type="button"
                                role="radio"
                                aria-checked={active}
                                data-testid={`cbt-skin-option-${opt.id}`}
                                onClick={() => handleSelectPattern(opt.id)}
                                className={`min-h-[56px] text-left p-3.5 rounded-2xl border-2 transition-all active:scale-[0.99] touch-manipulation cursor-pointer flex items-start justify-between gap-3 ${
                                    active
                                        ? 'bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-600 ring-1 ring-indigo-600 shadow-xs'
                                        : 'bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                                }`}
                            >
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="block text-sm font-black text-slate-900 dark:text-white">
                                            {opt.title}
                                        </span>
                                        {opt.badge && (
                                            <span
                                                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide ${
                                                    opt.id === 'mindflow_quiz'
                                                        ? 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-200'
                                                        : 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-200'
                                                }`}
                                            >
                                                {opt.badge}
                                            </span>
                                        )}
                                    </div>
                                    <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                                        {opt.desc}
                                    </span>
                                </div>
                                <span
                                    aria-hidden="true"
                                    className={`mt-0.5 w-5 h-5 rounded-full border-2 inline-flex items-center justify-center shrink-0 ${
                                        active
                                            ? 'border-indigo-600 bg-indigo-600 text-white'
                                            : 'border-slate-300 dark:border-slate-600'
                                    }`}
                                >
                                    {active && <Check className="w-3 h-3" />}
                                </span>
                            </button>
                        );
                    })}
                </div>

                <button
                    type="button"
                    onClick={handleClosePatternDialog}
                    data-testid="confirm-cbt-pattern-btn"
                    className="w-full min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm transition-all active:scale-95 touch-manipulation cursor-pointer"
                >
                    Continue with {activePatternOption.shortTitle}
                </button>
            </NativeDialog>

            {series?.id && (
                <CourseCheckoutDialog
                    isOpen={isCheckoutOpen}
                    onClose={() => setIsCheckoutOpen(false)}
                    series={{
                        id: String(series.id),
                        name: String(series.name ?? 'Test Series'),
                        price_inr: testAccess.priceInr,
                        mrp_inr: testAccess.mrpInr,
                        validity_days: testAccess.validityDays,
                        free_demo_count: testAccess.freeDemoCount,
                        category_name: category?.name ? String(category.name) : undefined,
                    }}
                    studentId={profile?.student_id ?? null}
                    userId={userId}
                    onRequestSubmitted={() => void loadTestData(true)}
                />
            )}
        </div>
    );
};
