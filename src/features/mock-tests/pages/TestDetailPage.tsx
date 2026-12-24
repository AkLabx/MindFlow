import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { Clipboard } from '@capacitor/clipboard';
import { Share } from '@capacitor/share';
import {
    AlertTriangle,
    ArrowLeftRight,
    Award,
    BookmarkCheck,
    BookmarkPlus,
    BookOpen,
    CheckCircle2,
    CheckSquare,
    Clock,
    History,
    Layers,
    Lock,
    MoreVertical,
    PlayCircle,
    RefreshCw,
    Share2,
    ShieldCheck,
    Sparkles,
    Target,
    Trophy,
    WifiOff,
} from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { useAuth } from '@/features/auth';
import { hasAdminRole } from '@/utils/user';
import { getCanonicalExamById } from '@/features/dashboard/constants/examRegistry';
import { useNotification } from '@/hooks/useNotification';
import { triggerHaptic } from '@/lib/haptics';
import { telemetry } from '@/lib/telemetry';
import { useLayoutStore } from '@/stores/useLayoutStore';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';
import { KeyboardAwareBottomBar } from '@/components/ui/KeyboardAwareBottomBar';
import {
    MOCK_CACHE_INVALIDATED_EVENT,
    UserCourseEntitlementItem,
    UserTestAttemptItem,
    type StudentAttemptMode,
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
    isStudentAttemptModeAllowed,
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
import { TestModeChooserDialog } from '../components/TestModeChooserDialog';
import { extractShiftBadgeInfo } from '../utils/shiftMetadata';
import {
    normalizeMockTestSections,
    resolveActiveTestPaperSlice,
    resolveEffectiveMeritTotalMarks,
} from '../utils/testBlueprint';
import {
    formatLearningTimerBadge,
    normalizeLearningTimerPolicy,
} from '../utils/learningTimerPolicy';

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

const formatPreviewDescription = (
    rawDescription: unknown,
    testName: unknown,
    hasCompletedAttempt: boolean
): string | null => {
    const desc = typeof rawDescription === 'string' ? rawDescription.trim() : '';
    if (!desc) return null;
    if (hasCompletedAttempt) return desc;

    // UX-03: Hide spoiler RC passage title (third `•` segment) before the test is completed.
    const isRcPreview =
        /\bRC\b|reading comprehension/i.test(String(testName ?? '')) ||
        /\b\d+\s*words?\b/i.test(desc);
    if (isRcPreview) {
        const parts = desc
            .split('•')
            .map((part) => part.trim())
            .filter(Boolean);
        if (parts.length >= 3) {
            return parts.slice(0, 2).join(' • ');
        }
    }
    return desc;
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

const derivePartsSummary = (test: any): string[] => {
    if (!test || typeof test !== 'object') return [];
    const normalizedSections = normalizeMockTestSections(test.sections);
    if (normalizedSections.length > 0) {
        return normalizedSections.map((sec) => {
            const count =
                sec.questionIds.length +
                (sec.languageTracks?.tracks?.[0]?.questionIds.length ?? 0);
            const qualTag =
                sec.role === 'qualifying'
                    ? ` · Qualifying ${sec.qualifyingMinPercent ?? 30}%`
                    : sec.role === 'merit'
                      ? ' · Merit'
                      : '';
            return count > 0 ? `${sec.title} (${count} Qs${qualTag})` : `${sec.title}${qualTag}`;
        });
    }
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

export const TestDetailPage: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { testId } = useParams<{ testId: string }>();
    const { user, profile, isAdmin } = useAuth();
    const { showToast } = useNotification();
    const setHideGlobalFooter = useLayoutStore((s) => s.setHideGlobalFooter);
    const userId = user?.id ?? null;
    const isAdminUser = hasAdminRole(isAdmin, profile);

    useEffect(() => {
        setHideGlobalFooter(true);
        return () => setHideGlobalFooter(false);
    }, [setHideGlobalFooter]);

    const [test, setTest] = useState<any>(() =>
        testId ? getCachedTestDetailsSnapshot(testId, Date.now(), { includeScheduled: isAdminUser }) : null
    );
    const [loading, setLoading] = useState<boolean>(() => {
        if (!testId) return false;
        return !getCachedTestDetailsSnapshot(testId, Date.now(), { includeScheduled: isAdminUser });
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
        const cachedTest = getCachedTestDetailsSnapshot(testId, Date.now(), {
            includeScheduled: isAdminUser,
        });
        const sid = String(
            cachedTest?.series_id ??
                cachedTest?.mock_series?.id ??
                cachedTest?.test_series?.id ??
                ''
        ).trim();
        return sid
            ? (getCachedSeriesBundleSnapshot(sid, Date.now(), { includeScheduled: isAdminUser })
                  ?.tests ?? null)
            : null;
    });

    const [isCheckoutOpen, setIsCheckoutOpen] = useState<boolean>(false);
    const [isModeChooserOpen, setIsModeChooserOpen] = useState<boolean>(false);
    const [isHeaderMenuOpen, setIsHeaderMenuOpen] = useState<boolean>(false);
    const headerMenuRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        if (!isHeaderMenuOpen) return;
        const onPointerDown = (e: MouseEvent | TouchEvent) => {
            if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
                setIsHeaderMenuOpen(false);
            }
        };
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setIsHeaderMenuOpen(false);
        };
        document.addEventListener('mousedown', onPointerDown);
        document.addEventListener('touchstart', onPointerDown, { passive: true });
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onPointerDown);
            document.removeEventListener('touchstart', onPointerDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [isHeaderMenuOpen]);
    const [historyModeFilter, setHistoryModeFilter] = useState<'all' | StudentAttemptMode>('all');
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
        setHistoryModeFilter('all');
        setIsModeChooserOpen(false);
    }, [testId]);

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
            const syncTest = getCachedTestDetailsSnapshot(testId, Date.now(), {
                includeScheduled: isAdminUser,
            });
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
                    syncTest
                        ? Promise.resolve(syncTest)
                        : readTestDetailsIndexedDBCache(testId, Date.now(), {
                              includeScheduled: isAdminUser,
                          }),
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
                fetchTestDetails(testId, Date.now(), { includeScheduled: isAdminUser }),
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
                    const cachedTests =
                        getCachedSeriesBundleSnapshot(sid, Date.now(), {
                            includeScheduled: isAdminUser,
                        })?.tests ?? null;
                    if (cachedTests) {
                        setOrderedSeriesTests(cachedTests);
                    } else {
                        fetchPublishedTests(sid, Date.now(), { includeScheduled: isAdminUser })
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
        [isAdminUser, testId, userId]
    );

    useEffect(() => {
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
    const activePaperPreview = useMemo(
        () => (test ? resolveActiveTestPaperSlice(test, [], null) : null),
        [test]
    );
    const questionCount =
        activePaperPreview && activePaperPreview.sections.length > 0
            ? activePaperPreview.sections.reduce(
                  (sum, sec) => sum + sec.questionIds.length,
                  0
              )
            : Array.isArray(test?.question_ids)
              ? test.question_ids.length
              : 0;
    const isQualifyingPlusMerit = test?.scoring_mode === 'qualifying_plus_merit';
    const paperTotalMarks = Number(test?.total_marks ?? 0);
    const totalMarks = resolveEffectiveMeritTotalMarks(test) || paperTotalMarks;
    const passingMarks = Number(test?.passing_marks ?? 0);
    const negativeMarks = Number(test?.negative_marks ?? 0);

    const isPyq =
        test?.test_type !== undefined && test?.test_type !== null && String(test.test_type).trim() !== ''
            ? normalizeMockTestType(test.test_type) === 'PYQ'
            : normalizeMockSeriesType(series?.series_type) === 'PYQ';

    const shiftInfo = useMemo(() => extractShiftBadgeInfo(test), [test]);
    const partsSummary = useMemo(() => derivePartsSummary(test), [test]);

    const testAttemptPolicy = useMemo(
        () => normalizeMockTestAttemptMode(test?.attempt_mode),
        [test?.attempt_mode]
    );
    const isInstantOnly = testAttemptPolicy === 'instant_only';
    const learningTimerPolicy = useMemo(() => normalizeLearningTimerPolicy(test), [test]);

    const attemptStats = useMemo(() => {
        const totalAttempts = attempts.length;
        const rawInProgressMock =
            attempts.find(
                (a) => a.status === 'in_progress' && normalizeStudentAttemptMode(a.attempt_mode) === 'mock'
            ) ?? null;
        const rawInProgressInstant =
            attempts.find(
                (a) =>
                    a.status === 'in_progress' &&
                    normalizeStudentAttemptMode(a.attempt_mode) === 'instant'
            ) ?? null;

        const inProgressMockAttempt =
            testAttemptPolicy === 'instant_only' ? null : rawInProgressMock;
        const inProgressInstantAttempt =
            testAttemptPolicy === 'mock_only' ? null : rawInProgressInstant;
        const hasDisallowedPausedAttempt = Boolean(
            (rawInProgressMock && testAttemptPolicy === 'instant_only') ||
                (rawInProgressInstant && testAttemptPolicy === 'mock_only')
        );

        const inProgressAttempt =
            attempts.find(
                (a) =>
                    a.status === 'in_progress' &&
                    isStudentAttemptModeAllowed(testAttemptPolicy, a.attempt_mode)
            ) ?? null;

        const completedAttempts = attempts.filter((a) => a.status === 'completed');
        const completedMockAttempts = completedAttempts.filter(
            (a) => normalizeStudentAttemptMode(a.attempt_mode) === 'mock'
        );
        const completedInstantAttempts = completedAttempts.filter(
            (a) => normalizeStudentAttemptMode(a.attempt_mode) === 'instant'
        );
        const bestScoreSource =
            completedMockAttempts.length > 0 ? completedMockAttempts : completedAttempts;
        const bestScore =
            bestScoreSource.length > 0
                ? Math.max(...bestScoreSource.map((a) => a.score))
                : null;
        const bestAccuracy =
            bestScoreSource.length > 0
                ? Math.max(...bestScoreSource.map((a) => a.accuracy))
                : null;
        const hasMockCompleted = completedMockAttempts.length > 0;
        const hasBothModesInHistory =
            (completedMockAttempts.length > 0 || Boolean(rawInProgressMock)) &&
            (completedInstantAttempts.length > 0 || Boolean(rawInProgressInstant));

        const latestAttempt = attempts[0] ?? null;
        const latestCompleted = completedAttempts[0] ?? null;
        const latestCompletedMock = completedMockAttempts[0] ?? null;
        const latestCompletedInstant = completedInstantAttempts[0] ?? null;
        return {
            totalAttempts,
            inProgressAttempt,
            inProgressMockAttempt,
            inProgressInstantAttempt,
            hasDisallowedPausedAttempt,
            completedAttempts,
            hasMockCompleted,
            hasBothModesInHistory,
            bestScore,
            bestAccuracy,
            latestAttempt,
            latestCompleted,
            latestCompletedMock,
            latestCompletedInstant,
        };
    }, [attempts, testAttemptPolicy]);

    const filteredHistoryAttempts = useMemo(() => {
        if (historyModeFilter === 'all') return attempts;
        return attempts.filter(
            (a) => normalizeStudentAttemptMode(a.attempt_mode) === historyModeFilter
        );
    }, [attempts, historyModeFilter]);

    const visibleAttempts = useMemo(
        () => (showAllAttempts ? filteredHistoryAttempts : filteredHistoryAttempts.slice(0, 5)),
        [filteredHistoryAttempts, showAllAttempts]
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

    const handleLogicalBack = () => {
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
        const shareText = isInstantOnly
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

    const handleResumeSpecificAttempt = (attempt: UserTestAttemptItem | null) => {
        if (!test?.id || !attempt) return;
        if (!testAccess.unlocked) {
            triggerHaptic('light');
            setIsCheckoutOpen(true);
            return;
        }
        triggerHaptic('medium');
        navigate(ROUTES.TEST_SERIES.EXAM_RUNNER(test.id), {
            state: {
                returnTo: location.pathname,
                resumeAttemptId: attempt.id,
                attemptMode:
                    testAttemptPolicy === 'instant_only'
                        ? 'instant'
                        : testAttemptPolicy === 'mock_only'
                          ? 'mock'
                          : normalizeStudentAttemptMode(attempt.attempt_mode),
            },
        });
    };

    const handleResumeInProgress = () => {
        handleResumeSpecificAttempt(attemptStats.inProgressAttempt);
    };

    const handleStartFresh = () => {
        if (!test?.id) return;
        if (!testAccess.unlocked) {
            triggerHaptic('light');
            setIsCheckoutOpen(true);
            return;
        }
        triggerHaptic('medium');
        navigate(ROUTES.TEST_SERIES.EXAM_RUNNER(test.id), {
            state: {
                returnTo: location.pathname,
                startFresh: true,
            },
        });
    };

    const handleLaunchPreferredMode = (targetMode: StudentAttemptMode) => {
        if (!test?.id) return;
        if (!testAccess.unlocked) {
            triggerHaptic('light');
            setIsCheckoutOpen(true);
            return;
        }
        const existingInTarget =
            targetMode === 'instant'
                ? attemptStats.inProgressInstantAttempt
                : attemptStats.inProgressMockAttempt;
        if (existingInTarget) {
            handleResumeSpecificAttempt(existingInTarget);
            return;
        }
        triggerHaptic('medium');
        navigate(ROUTES.TEST_SERIES.EXAM_RUNNER(test.id), {
            state: {
                returnTo: location.pathname,
                startFresh: true,
                attemptMode: targetMode,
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
                className="hidden sm:inline-flex min-h-[44px] min-w-[44px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer"
            >
                <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Share</span>
            </button>
            <button
                type="button"
                onClick={handleRetry}
                disabled={isRefreshing}
                aria-label="Refresh test details"
                className="hidden sm:inline-flex min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-60"
            >
                <RefreshCw
                    className={`w-4 h-4 shrink-0 ${isRefreshing ? 'animate-spin text-indigo-500' : ''}`}
                    aria-hidden="true"
                />
            </button>

            <div ref={headerMenuRef} className="relative sm:hidden">
                <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={isHeaderMenuOpen}
                    aria-label="More test options"
                    onClick={() => {
                        triggerHaptic('light');
                        setIsHeaderMenuOpen((open) => !open);
                    }}
                    className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer"
                >
                    <MoreVertical className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
                {isHeaderMenuOpen && (
                    <div
                        role="menu"
                        className="absolute right-0 mt-1.5 w-44 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl py-1.5 z-40"
                    >
                        <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                                setIsHeaderMenuOpen(false);
                                handleShare();
                            }}
                            className="w-full min-h-[44px] px-3.5 text-left text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2.5 cursor-pointer"
                        >
                            <Share2 className="w-4 h-4 shrink-0 text-indigo-500" aria-hidden="true" />
                            <span>Share Test</span>
                        </button>
                        <button
                            type="button"
                            role="menuitem"
                            disabled={isRefreshing}
                            onClick={() => {
                                setIsHeaderMenuOpen(false);
                                handleRetry();
                            }}
                            className="w-full min-h-[44px] px-3.5 text-left text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-2.5 disabled:opacity-60 cursor-pointer"
                        >
                            <RefreshCw
                                className={`w-4 h-4 shrink-0 text-indigo-500 ${isRefreshing ? 'animate-spin' : ''}`}
                                aria-hidden="true"
                            />
                            <span>Refresh Details</span>
                        </button>
                    </div>
                )}
            </div>
        </div>
    ) : null;

    if (loading) {
        return (
            <div className="flex flex-col min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-900 pb-28 scroll-mb-28 overflow-x-clip transition-colors duration-300">
                <DedicatedPageHeader
                    title="Test Overview"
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
                    title="Test Overview"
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

    return (
        <div className="flex flex-col min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-900 pb-32 scroll-mb-32 overflow-x-clip transition-colors duration-300">
            <DedicatedPageHeader
                title={test.name || 'Test Overview'}
                subtitle={
                    series?.name
                        ? `${series.name}${isInstantOnly ? ' • Learning Mode' : ''}`
                        : isInstantOnly
                          ? 'Learning Mode'
                          : 'Test Overview & History'
                }
                onBack={handleLogicalBack}
                backLabel="Back"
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

                {/* Active Attempt / Latest Result Quick Banner */}
                {(attemptStats.inProgressAttempt ||
                    attemptStats.latestCompleted ||
                    attemptStats.hasDisallowedPausedAttempt) && (
                    <div
                        data-testid="test-detail-attempt-banner"
                        className="rounded-2xl bg-indigo-50/90 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                        <div className="min-w-0 space-y-0.5">
                            <p className="text-xs sm:text-sm font-black text-indigo-950 dark:text-indigo-100">
                                {attemptStats.inProgressMockAttempt && attemptStats.inProgressInstantAttempt
                                    ? 'Paused Sessions in Both Mock Exam & Learning Mode'
                                    : attemptStats.inProgressAttempt
                                      ? `Active attempt in progress${
                                            normalizeStudentAttemptMode(
                                                attemptStats.inProgressAttempt.attempt_mode
                                            ) === 'instant'
                                                ? ' (Learning Mode)'
                                                : testAttemptPolicy === 'both'
                                                  ? ' (Mock Exam)'
                                                  : ''
                                        }`
                                      : attemptStats.latestCompleted
                                        ? `Latest Score: ${attemptStats.latestCompleted?.score}/${totalMarks} (${attemptStats.latestCompleted?.accuracy}%)`
                                        : 'Mode Policy Updated'}
                            </p>
                            <p className="text-xs font-medium text-indigo-800/80 dark:text-indigo-300/85">
                                {attemptStats.hasDisallowedPausedAttempt && !attemptStats.inProgressAttempt
                                    ? `This test is now configured for ${isInstantOnly ? 'Learning Mode' : 'Mock Exam'} only. Older history remains archived below.`
                                    : attemptStats.inProgressAttempt
                                      ? testAttemptPolicy === 'both'
                                          ? 'Resume where you left off, or switch modes anytime without losing progress.'
                                          : 'Continue right where you left off without repeating onboarding.'
                                      : 'Review your detailed scorecard & solutions, or start a fresh attempt.'}
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {attemptStats.inProgressMockAttempt &&
                            attemptStats.inProgressInstantAttempt &&
                            testAccess.unlocked ? (
                                <>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            handleResumeSpecificAttempt(attemptStats.inProgressMockAttempt)
                                        }
                                        className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95 touch-manipulation cursor-pointer"
                                    >
                                        <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                                        <span>Resume Mock</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            handleResumeSpecificAttempt(
                                                attemptStats.inProgressInstantAttempt
                                            )
                                        }
                                        className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95 touch-manipulation cursor-pointer"
                                    >
                                        <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                                        <span>Resume Learning</span>
                                    </button>
                                </>
                            ) : (
                                <>
                                    {/* UX-03: Primary Resume action lives in the sticky bottom bar when only one mode is paused (avoid duplicate Resume CTAs). */}
                                    {attemptStats.inProgressAttempt &&
                                        testAttemptPolicy === 'both' &&
                                        testAccess.unlocked && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const currentMode = normalizeStudentAttemptMode(
                                                        attemptStats.inProgressAttempt?.attempt_mode
                                                    );
                                                    handleLaunchPreferredMode(
                                                        currentMode === 'instant' ? 'mock' : 'instant'
                                                    );
                                                }}
                                                className="min-h-[44px] min-w-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-800 border border-violet-200 dark:border-violet-700 text-violet-700 dark:text-violet-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer"
                                            >
                                                <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                                <span>
                                                    {normalizeStudentAttemptMode(
                                                        attemptStats.inProgressAttempt.attempt_mode
                                                    ) === 'instant'
                                                        ? 'Try Mock Exam'
                                                        : 'Try Learning Mode'}
                                                </span>
                                            </button>
                                        )}
                                </>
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

                {/* Clean Test Overview & Attempt History Card */}
                <div className="w-full bg-white dark:bg-slate-800 rounded-2xl p-5 sm:p-6 shadow-xs border border-slate-200/80 dark:border-slate-700/70 space-y-6">
                    {/* Metadata Badges */}
                    <div className="space-y-3">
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
                            {testAttemptPolicy === 'both' && (
                                <span
                                    data-testid="test-detail-modes-hint"
                                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200/80 dark:border-violet-800/60"
                                >
                                    <Sparkles className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    <span>Mock &amp; Learning</span>
                                </span>
                            )}
                            {shiftInfo && (
                                <span
                                    data-testid="test-detail-shift-badge"
                                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60"
                                >
                                    <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    <span>{shiftInfo.compactText}</span>
                                </span>
                            )}
                        </div>

                        {(() => {
                            const previewDescription = formatPreviewDescription(
                                test.description,
                                test.name,
                                attemptStats.completedAttempts.length > 0
                            );
                            return previewDescription ? (
                                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                                    {previewDescription}
                                </p>
                            ) : null;
                        })()}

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

                    {/* Quick Facts Grid */}
                    <section aria-labelledby="exam-overview-heading">
                        <h2
                            id="exam-overview-heading"
                            className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white mb-3"
                        >
                            {isInstantOnly ? 'Practice Overview' : 'Exam Overview'}
                        </h2>
                        <dl
                            className={`grid gap-3 ${
                                isInstantOnly
                                    ? 'grid-cols-3'
                                    : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5'
                            }`}
                        >
                            <div className="bg-slate-50 dark:bg-slate-900/50 p-3.5 rounded-2xl flex flex-col items-center justify-center text-center border border-slate-100 dark:border-slate-700/50">
                                <Clock className="w-4 h-4 text-indigo-500 mb-1.5" aria-hidden="true" />
                                <dd className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-none mb-1">
                                    {isInstantOnly
                                        ? formatLearningTimerBadge(learningTimerPolicy)
                                        : `${durationMinutes} mins`}
                                </dd>
                                <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    {isInstantOnly
                                        ? learningTimerPolicy.mode === 'per_question'
                                            ? 'Learning Timer'
                                            : 'Pace'
                                        : 'Duration'}
                                </dt>
                                {testAttemptPolicy === 'both' && learningTimerPolicy.mode === 'per_question' && (
                                    <span className="mt-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                        Learn: {formatLearningTimerBadge(learningTimerPolicy)}
                                    </span>
                                )}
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
                                    {isQualifyingPlusMerit
                                        ? `${totalMarks} / ${paperTotalMarks}`
                                        : totalMarks}
                                </dd>
                                <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                    {isQualifyingPlusMerit ? 'Merit / Paper' : 'Total Marks'}
                                </dt>
                            </div>

                            {!isInstantOnly && (
                                <>
                                    <div className="bg-slate-50 dark:bg-slate-900/50 p-3.5 rounded-2xl flex flex-col items-center justify-center text-center border border-slate-100 dark:border-slate-700/50">
                                        <Target className="w-4 h-4 text-purple-500 mb-1.5" aria-hidden="true" />
                                        <dd className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-none mb-1">
                                            {isQualifyingPlusMerit
                                                ? `30% (${passingMarks > 0 ? passingMarks : 9}/30)`
                                                : passingMarks > 0
                                                  ? passingMarks
                                                  : 'N/A'}
                                        </dd>
                                        <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                            {isQualifyingPlusMerit ? 'Part-I Qualifying' : 'Passing Marks'}
                                        </dt>
                                    </div>

                                    <div className="col-span-2 sm:col-span-1 bg-slate-50 dark:bg-slate-900/50 px-3.5 py-2.5 sm:p-3.5 rounded-2xl flex sm:flex-col items-center justify-center gap-2 sm:gap-0 text-center border border-slate-100 dark:border-slate-700/50">
                                        {negativeMarks > 0 ? (
                                            <AlertTriangle className="w-4 h-4 text-rose-500 sm:mb-1.5 shrink-0" aria-hidden="true" />
                                        ) : (
                                            <ShieldCheck className="w-4 h-4 text-emerald-500 sm:mb-1.5 shrink-0" aria-hidden="true" />
                                        )}
                                        <div className="flex sm:flex-col items-center gap-1.5 sm:gap-0">
                                            <dd className="text-sm sm:text-lg font-black text-slate-900 dark:text-white leading-none sm:mb-1">
                                                {negativeMarks > 0 ? `-${negativeMarks}` : 'None'}
                                            </dd>
                                            <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                                Negative Marking
                                            </dt>
                                        </div>
                                    </div>
                                </>
                            )}
                        </dl>
                    </section>

                    {/* Real Attempt History */}
                    <section className="border-t border-slate-100 dark:border-slate-700/50 pt-5">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
                            <h2 className="font-bold text-slate-900 dark:text-white text-base sm:text-lg inline-flex items-center gap-2">
                                <History className="w-4 h-4 text-indigo-500" aria-hidden="true" />
                                <span>Your Attempt History</span>
                            </h2>
                            <div className="flex flex-wrap items-center gap-2">
                                {attempts.length > 0 &&
                                    (attemptStats.hasBothModesInHistory || testAttemptPolicy === 'both') && (
                                        <div
                                            role="tablist"
                                            aria-label="Filter attempts by mode"
                                            className="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-900/70 p-1 rounded-xl border border-slate-200/80 dark:border-slate-700/60"
                                        >
                                            {(
                                                [
                                                    { id: 'all', label: 'All' },
                                                    { id: 'mock', label: 'Mock' },
                                                    { id: 'instant', label: 'Learning' },
                                                ] as const
                                            ).map((tab) => {
                                                const active = historyModeFilter === tab.id;
                                                return (
                                                    <button
                                                        key={tab.id}
                                                        type="button"
                                                        role="tab"
                                                        aria-selected={active}
                                                        data-testid={`attempt-history-filter-${tab.id}`}
                                                        onClick={() => {
                                                            triggerHaptic('light');
                                                            setHistoryModeFilter(tab.id);
                                                        }}
                                                        className={`min-h-[44px] min-w-[44px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all active:scale-95 touch-manipulation cursor-pointer ${
                                                            active
                                                                ? tab.id === 'instant'
                                                                    ? 'bg-emerald-600 text-white shadow-xs'
                                                                    : tab.id === 'mock'
                                                                      ? 'bg-indigo-600 text-white shadow-xs'
                                                                      : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                                                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                                                        }`}
                                                    >
                                                        {tab.label}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    )}
                                {attemptStats.totalAttempts > 0 && (
                                    <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                                        {attemptStats.totalAttempts}{' '}
                                        {attemptStats.totalAttempts === 1 ? 'Attempt' : 'Attempts'}
                                    </span>
                                )}
                            </div>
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
                                    You haven&apos;t attempted this test yet. Tap Start Test below to begin.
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
                                            {attemptStats.hasMockCompleted ? 'Best Mock Score' : 'Best Score'}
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
                                    {visibleAttempts.length === 0 ? (
                                        <li className="rounded-2xl p-4 bg-slate-50 dark:bg-slate-900/50 border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs font-semibold text-slate-500 dark:text-slate-400">
                                            No attempts recorded in this mode yet.
                                        </li>
                                    ) : (
                                        visibleAttempts.map((attempt, idx) => {
                                            const attemptIndexInAll = attempts.indexOf(attempt);
                                            const attemptNumber =
                                                attemptIndexInAll >= 0
                                                    ? attempts.length - attemptIndexInAll
                                                    : filteredHistoryAttempts.length - idx;
                                            const attemptMode = normalizeStudentAttemptMode(attempt.attempt_mode);
                                            const isLearningRow = attemptMode === 'instant';
                                            const isCompleted = attempt.status === 'completed';
                                            const isRowInProgress = attempt.status === 'in_progress';
                                            const canResumeRow =
                                                isRowInProgress &&
                                                testAccess.unlocked &&
                                                isStudentAttemptModeAllowed(testAttemptPolicy, attemptMode);
                                            const passedCutoff = isQualifyingPlusMerit
                                                ? isCompleted &&
                                                  !isLearningRow &&
                                                  attempt.is_qualified !== false
                                                : isCompleted &&
                                                  !isLearningRow &&
                                                  passingMarks > 0 &&
                                                  attempt.score >= passingMarks;
                                            const belowCutoff = isQualifyingPlusMerit
                                                ? isCompleted &&
                                                  !isLearningRow &&
                                                  attempt.is_qualified === false
                                                : isCompleted &&
                                                  !isLearningRow &&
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
                                                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide border ${
                                                                isLearningRow
                                                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60'
                                                                    : 'bg-indigo-50 text-indigo-700 border-indigo-200/70 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/60'
                                                            }`}
                                                        >
                                                            {isLearningRow ? 'Learning' : 'Mock Exam'}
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
                                                                {isQualifyingPlusMerit ? 'Part-I Qualified' : 'Passed'}
                                                            </span>
                                                        )}
                                                        {belowCutoff && (
                                                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300">
                                                                {isQualifyingPlusMerit ? 'Part-I Not Qualified' : 'Below Cutoff'}
                                                            </span>
                                                        )}
                                                    </div>

                                                    <div className="flex flex-wrap items-center justify-between sm:justify-end gap-x-4 gap-y-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                                            {isRowInProgress ? (
                                                                <span className="text-amber-700 dark:text-amber-300 font-semibold">
                                                                    In progress — scored on submit
                                                                </span>
                                                            ) : (
                                                                <>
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
                                                                </>
                                                            )}
                                                            <span>{formatDurationSeconds(attempt.time_taken_seconds)}</span>
                                                            <span className="text-slate-500 dark:text-slate-400">
                                                                {formatAttemptDate(
                                                                    attempt.end_time ??
                                                                        attempt.start_time ??
                                                                        attempt.created_at
                                                                )}
                                                            </span>
                                                        </div>

                                                        {canResumeRow && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleResumeSpecificAttempt(attempt)}
                                                                className="px-3 py-1.5 min-h-[44px] min-w-[44px] rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white transition-all active:scale-95 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                                                                aria-label={`Resume Attempt #${attemptNumber}`}
                                                            >
                                                                <PlayCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                                                <span>Resume</span>
                                                            </button>
                                                        )}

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
                                                                                returnTo: location.pathname,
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
                                        })
                                    )}
                                </ul>

                                {filteredHistoryAttempts.length > 5 && (
                                    <div className="flex justify-center pt-1">
                                        <button
                                            type="button"
                                            onClick={() => setShowAllAttempts((prev) => !prev)}
                                            className="min-h-[44px] min-w-[44px] scroll-mb-28 px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-700/70 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold transition-all active:scale-95 touch-manipulation cursor-pointer"
                                        >
                                            {showAllAttempts
                                                ? 'Show less'
                                                : `Show all (${filteredHistoryAttempts.length})`}
                                        </button>
                                    </div>
                                )}
                            </div>
                        )}
                        {profile?.student_id && (
                            <p className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-700/50 text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-end gap-1.5">
                                <span>Candidate ID:</span>
                                <span
                                    data-testid="test-detail-student-id"
                                    className="font-mono font-bold text-slate-700 dark:text-slate-200"
                                >
                                    {profile.student_id}
                                </span>
                            </p>
                        )}
                    </section>
                </div>
            </div>

            {/* Sticky Bottom Action Bar */}
            <KeyboardAwareBottomBar
                hasGlobalFooter={false}
                fullWidth
                className="z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md"
            >
                <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
                    {!testAccess.unlocked ? (
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                setIsCheckoutOpen(true);
                            }}
                            data-testid="test-detail-unlock-cta"
                            className="w-full min-h-[44px] min-w-[44px] px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer shadow-md"
                        >
                            <Lock className="w-5 h-5 shrink-0" aria-hidden="true" />
                            <span>Unlock Series — ₹{testAccess.priceInr}</span>
                        </button>
                    ) : attemptStats.inProgressAttempt ? (
                        <>
                            <button
                                type="button"
                                onClick={handleStartFresh}
                                data-testid="test-detail-fresh-cta"
                                className="min-h-[44px] px-4 py-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 font-bold text-sm transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                            >
                                Start New
                            </button>
                            {testAttemptPolicy === 'both' && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        triggerHaptic('light');
                                        setIsModeChooserOpen(true);
                                    }}
                                    data-testid="test-detail-switch-cta"
                                    aria-label="Switch mode"
                                    className="min-h-[44px] min-w-[44px] px-3.5 py-3 rounded-xl bg-violet-50 hover:bg-violet-100 dark:bg-violet-950/60 dark:hover:bg-violet-900/50 border border-violet-200 dark:border-violet-800/60 text-violet-700 dark:text-violet-200 font-bold text-sm inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                                >
                                    <ArrowLeftRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                                    <span className="hidden sm:inline">Switch Mode</span>
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={handleResumeInProgress}
                                data-testid="test-detail-primary-cta"
                                className="flex-1 min-h-[44px] min-w-[44px] px-4 sm:px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer shadow-md whitespace-nowrap"
                            >
                                <PlayCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                                <span>
                                    {normalizeStudentAttemptMode(
                                        attemptStats.inProgressAttempt.attempt_mode
                                    ) === 'instant'
                                        ? 'Resume Learning'
                                        : 'Resume Mock'}
                                </span>
                            </button>
                        </>
                    ) : (
                        <>
                            {testAttemptPolicy === 'both' && attemptStats.completedAttempts.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        triggerHaptic('light');
                                        setIsModeChooserOpen(true);
                                    }}
                                    data-testid="test-detail-switch-cta"
                                    className="min-h-[44px] min-w-[44px] px-4 py-3 rounded-xl bg-violet-50 hover:bg-violet-100 dark:bg-violet-950/60 dark:hover:bg-violet-900/50 border border-violet-200 dark:border-violet-800/60 text-violet-700 dark:text-violet-200 font-bold text-sm inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                                >
                                    <ArrowLeftRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                                    <span>Modes</span>
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={handleStartFresh}
                                data-testid="test-detail-primary-cta"
                                className={`flex-1 min-h-[44px] min-w-[44px] px-6 py-3 rounded-xl text-white font-black text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer shadow-md ${
                                    isInstantOnly
                                        ? 'bg-emerald-600 hover:bg-emerald-500'
                                        : 'bg-indigo-600 hover:bg-indigo-500'
                                }`}
                            >
                                <PlayCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                                <span>
                                    {isInstantOnly
                                        ? 'Start Learning Mode'
                                        : attemptStats.completedAttempts.length > 0
                                          ? 'Re-attempt Test'
                                          : 'Start Test'}
                                </span>
                            </button>
                        </>
                    )}
                </div>
            </KeyboardAwareBottomBar>

            {test?.id && testAttemptPolicy === 'both' && (
                <TestModeChooserDialog
                    isOpen={isModeChooserOpen}
                    onClose={() => setIsModeChooserOpen(false)}
                    testId={String(test.id)}
                    testName={String(test.name ?? 'Mock Test')}
                    returnTo={location.pathname}
                    testAttemptPolicy={testAttemptPolicy}
                    learningTimerMode={learningTimerPolicy.mode}
                    learningQuestionTimeSeconds={learningTimerPolicy.secondsPerQuestion}
                    mockInProgressAttemptId={attemptStats.inProgressMockAttempt?.id ?? null}
                    instantInProgressAttemptId={attemptStats.inProgressInstantAttempt?.id ?? null}
                    mockCompletedAttemptId={attemptStats.latestCompletedMock?.id ?? null}
                    instantCompletedAttemptId={attemptStats.latestCompletedInstant?.id ?? null}
                    activeMode={
                        attemptStats.inProgressAttempt
                            ? normalizeStudentAttemptMode(attemptStats.inProgressAttempt.attempt_mode)
                            : null
                    }
                />
            )}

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
