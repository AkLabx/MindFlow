import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CalendarClock, CheckCircle2, FileText, Lock, PlayCircle, Search, WifiOff, X } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { useAuth } from '@/features/auth';
import { triggerHaptic } from '@/lib/haptics';
import { telemetry } from '@/lib/telemetry';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';
import { SwipeableTabViewport } from '@/components/ui/SwipeableTabViewport';
import {
    MOCK_CACHE_INVALIDATED_EVENT,
    MockTestType,
    SeriesProgressStats,
    StudentAttemptMode,
    UserCourseEntitlementItem,
    UserTestAttemptItem,
    computeSeriesProgressStats,
    fetchSeriesDetails,
    fetchSeriesPublishedTestsSummary,
    fetchSeriesUpcomingTestsPreview,
    fetchUserCourseEntitlements,
    fetchUserSeriesAttempts,
    getCachedAllPublishedMockSeriesCatalogSnapshot,
    getCachedSeriesBundleSnapshot,
    getCachedUserCourseEntitlementsSnapshot,
    getCachedUserSeriesAttemptsSnapshot,
    isMockSeriesPaid,
    normalizeCourseType,
    normalizeMockSeriesType,
    normalizeMockTestType,
    normalizeStudentAttemptMode,
    readAllPublishedMockSeriesCatalogIndexedDBCache,
    readSeriesBundleIndexedDBCache,
    readUserCourseEntitlementsIndexedDBCache,
    readUserSeriesAttemptsIndexedDBCache,
    resolveEffectiveSeriesEntitlement,
    resolveMockTestAccess,
} from '../api/mockTestsApi';
import {
    CourseCheckoutDialog,
    type CourseCheckoutSeriesInfo,
} from '../components/CourseCheckoutDialog';
import { EmptyState } from '../components/EmptyState';
import {
    ExpertMockDayRail,
    ExpertMockViewToggle,
} from '../components/ExpertMockDayRail';
import { ExpertMockTrackRail } from '../components/ExpertMockTrackRail';
import { MockTestListCard } from '../components/MockTestListCard';
import { ListSkeleton } from '../components/Skeletons';
import {
    EXPERT_MOCK_TRACK_CATALOG,
    EXPERT_MOCK_TRACK_CHIP_CLASSES,
    buildExpertMockDaySchedule,
    buildExpertMockTrackBuckets,
    detectExpertMockTrack,
    type ExpertMockTrackId,
    type ExpertMockViewMode,
} from '../utils/expertMockTracks';

const SERIES_SOURCE_TYPE_OPTIONS: Array<{ id: MockTestType; label: string }> = [
    { id: 'PYQ', label: 'PYQ Papers' },
    { id: 'MOCK', label: 'Expert Mocks' },
];

const resolveDefaultSourceTab = (
    targetSeries: any,
    publishedTests: any[],
    upcomingList: any[]
): MockTestType => {
    const isPyqSeries = targetSeries
        ? normalizeMockSeriesType(targetSeries.series_type) === 'PYQ'
        : false;
    const allItems = [...publishedTests, ...upcomingList];
    let pyqCount = 0;
    let mockCount = 0;
    for (const item of allItems) {
        const eff: MockTestType =
            item?.test_type !== undefined &&
            item?.test_type !== null &&
            String(item.test_type).trim() !== ''
                ? normalizeMockTestType(item.test_type)
                : isPyqSeries
                  ? 'PYQ'
                  : 'MOCK';
        if (eff === 'PYQ') pyqCount += 1;
        else mockCount += 1;
    }
    if (isPyqSeries && pyqCount > 0) return 'PYQ';
    if (mockCount > 0) return 'MOCK';
    if (pyqCount > 0) return 'PYQ';
    return isPyqSeries ? 'PYQ' : 'MOCK';
};

export const resolveSeriesListBackTarget = (locationState: unknown, series: any): string => {
    const candidate =
        (locationState as { returnTo?: unknown; from?: unknown } | null)?.returnTo ??
        (locationState as { returnTo?: unknown; from?: unknown } | null)?.from;

    if (typeof candidate === 'string' && candidate.startsWith('/') && !candidate.startsWith('//')) {
        return candidate;
    }

    const category = series?.mock_categories ?? series?.exam_categories;
    const categoryId = series?.category_id ?? category?.id;
    if (categoryId) {
        return ROUTES.TEST_SERIES.CATEGORY(String(categoryId));
    }

    return ROUTES.TEST_SERIES.ROOT;
};

const formatSeriesTimeSpent = (seconds: number): string => {
    if (!Number.isFinite(seconds) || seconds <= 0) return '0m';
    const whole = Math.round(seconds);
    const hrs = Math.floor(whole / 3600);
    const mins = Math.floor((whole % 3600) / 60);
    const secs = whole % 60;
    if (hrs > 0) return `${hrs}h ${mins}m`;
    if (mins > 0) return `${mins}m`;
    return `${secs}s`;
};

const EXPERT_VIEW_STORAGE_PREFIX = 'mindflow_expert_view_v1_';

const readSavedExpertViewPref = (
    seriesId: string | undefined,
    searchParams: URLSearchParams
): { view: ExpertMockViewMode; day: number | null } => {
    const paramView = searchParams.get('view');
    const paramDayRaw = Number(searchParams.get('day'));
    const validParamView: ExpertMockViewMode | null =
        paramView === 'day' || paramView === 'subject' ? paramView : null;
    const validParamDay =
        Number.isInteger(paramDayRaw) && paramDayRaw >= 1 && paramDayRaw <= 365 ? paramDayRaw : null;

    let storedView: ExpertMockViewMode | null = null;
    let storedDay: number | null = null;
    if (seriesId && typeof window !== 'undefined') {
        try {
            const raw = window.localStorage.getItem(`${EXPERT_VIEW_STORAGE_PREFIX}${seriesId}`);
            if (raw) {
                const parsed = JSON.parse(raw) as { view?: unknown; day?: unknown };
                if (parsed?.view === 'day' || parsed?.view === 'subject') {
                    storedView = parsed.view;
                }
                const d = Number(parsed?.day);
                if (Number.isInteger(d) && d >= 1 && d <= 365) {
                    storedDay = d;
                }
            }
        } catch {
            // Ignore localStorage unavailability
        }
    }

    return {
        view: validParamView ?? storedView ?? 'day',
        day: validParamDay ?? storedDay ?? null,
    };
};

const writeSavedExpertViewPref = (
    seriesId: string | undefined,
    view: ExpertMockViewMode,
    day: number | null
): void => {
    if (!seriesId || typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(
            `${EXPERT_VIEW_STORAGE_PREFIX}${seriesId}`,
            JSON.stringify({ view, ...(day !== null ? { day } : {}) })
        );
    } catch {
        // Ignore storage quota errors
    }
};

export const TestsListPage: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams, setSearchParams] = useSearchParams();
    const { seriesId } = useParams<{ seriesId: string }>();
    const { user, profile, isAdmin } = useAuth();
    const userId = user?.id ?? null;
    const isAdminUser = Boolean(isAdmin ?? profile?.role === 'admin');
    const currentReturnTo = `${location.pathname}${location.search}`;

    const initialViewPref = useMemo(
        () => readSavedExpertViewPref(seriesId, searchParams),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [seriesId]
    );

    const initialBundle = seriesId
        ? getCachedSeriesBundleSnapshot(seriesId, Date.now(), { includeScheduled: isAdminUser })
        : null;
    const [series, setSeries] = useState<any>(() => initialBundle?.series ?? null);
    const [tests, setTests] = useState<any[]>(() => initialBundle?.tests ?? []);
    const [upcomingTests, setUpcomingTests] = useState<any[]>([]);
    const [attempts, setAttempts] = useState<UserTestAttemptItem[]>(() =>
        seriesId && userId ? getCachedUserSeriesAttemptsSnapshot(seriesId, userId) ?? [] : []
    );
    const [entitlements, setEntitlements] = useState<UserCourseEntitlementItem[]>(() =>
        userId ? getCachedUserCourseEntitlementsSnapshot(userId) ?? [] : []
    );
    const [sourceFilter, setSourceFilter] = useState<MockTestType>(() =>
        resolveDefaultSourceTab(initialBundle?.series, initialBundle?.tests ?? [], [])
    );
    const [expertViewMode, setExpertViewMode] = useState<ExpertMockViewMode>(initialViewPref.view);
    const [selectedDayNumber, setSelectedDayNumber] = useState<number | null>(initialViewPref.day);
    const [selectedTrackId, setSelectedTrackId] = useState<ExpertMockTrackId>('all');
    const [progressModeFilter, setProgressModeFilter] = useState<'all' | StudentAttemptMode>('all');
    const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false);
    const [searchQuery, setSearchQuery] = useState<string>('');
    const deferredSearchQuery = useDeferredValue(searchQuery);
    const [isCheckoutOpen, setIsCheckoutOpen] = useState<boolean>(false);
    const [loading, setLoading] = useState<boolean>(() => Boolean(seriesId && !initialBundle));
    const [offlineNotice, setOfflineNotice] = useState<string | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);

    const fetchSeqRef = useRef<number>(0);
    const isMountedRef = useRef<boolean>(true);
    const hasSeriesRef = useRef<boolean>(Boolean(series));
    const hasUserSelectedSourceTabRef = useRef<boolean>(false);
    const searchInputRef = useRef<HTMLInputElement>(null);
    hasSeriesRef.current = Boolean(series);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    const loadSeriesData = useCallback(
        async (isManualRetry = false) => {
            if (!seriesId) {
                setSeries(null);
                setTests([]);
                setUpcomingTests([]);
                setAttempts([]);
                setLoading(false);
                setOfflineNotice(null);
                setLoadError(null);
                return;
            }

            const seq = ++fetchSeqRef.current;
            const syncBundle = getCachedSeriesBundleSnapshot(seriesId, Date.now(), {
                includeScheduled: isAdminUser,
            });
            const syncCatalogSeries =
                getCachedAllPublishedMockSeriesCatalogSnapshot()?.series.find(
                    (s) => s.id === seriesId
                ) ?? null;
            const syncAttempts = userId
                ? getCachedUserSeriesAttemptsSnapshot(seriesId, userId)
                : null;

            if (syncBundle && !isManualRetry) {
                setSeries(syncBundle.series);
                setTests(syncBundle.tests);
                hasSeriesRef.current = true;
                setLoading(false);
            } else if (!hasSeriesRef.current) {
                setLoading(true);
            }

            if (syncAttempts !== null) {
                setAttempts(syncAttempts);
            } else if (!userId) {
                setAttempts([]);
            }

            setOfflineNotice(null);
            setLoadError(null);

            let currentTests = syncBundle?.tests ?? [];
            let catalogFallback = syncCatalogSeries;

            if (!syncBundle || (userId && syncAttempts === null)) {
                const [idbBundle, idbAttempts, idbEntitlements, idbCatalog] = await Promise.all([
                    syncBundle
                        ? Promise.resolve(syncBundle)
                        : readSeriesBundleIndexedDBCache(seriesId, Date.now(), {
                              includeScheduled: isAdminUser,
                          }),
                    userId && syncAttempts === null
                        ? readUserSeriesAttemptsIndexedDBCache(seriesId, userId)
                        : Promise.resolve(syncAttempts),
                    userId ? readUserCourseEntitlementsIndexedDBCache(userId) : Promise.resolve(null),
                    !syncBundle && !syncCatalogSeries
                        ? readAllPublishedMockSeriesCatalogIndexedDBCache()
                        : Promise.resolve(null),
                ]);

                if (!isMountedRef.current || fetchSeqRef.current !== seq) return;

                if (!catalogFallback && idbCatalog) {
                    catalogFallback = idbCatalog.series.find((s) => s.id === seriesId) ?? null;
                }

                if (idbBundle && !syncBundle) {
                    setSeries(idbBundle.series);
                    setTests(idbBundle.tests);
                    currentTests = idbBundle.tests;
                    hasSeriesRef.current = true;
                    setLoading(false);
                }
                if (idbAttempts !== null && syncAttempts === null) {
                    setAttempts(idbAttempts);
                }
                if (idbEntitlements !== null) {
                    setEntitlements(idbEntitlements);
                }
            }

            const [seriesRes, testsRes, entRes, upcomingRes] = await Promise.allSettled([
                fetchSeriesDetails(seriesId),
                fetchSeriesPublishedTestsSummary(seriesId, Date.now(), { includeScheduled: isAdminUser }),
                userId
                    ? fetchUserCourseEntitlements(userId, { forceRefresh: isManualRetry })
                    : Promise.resolve([] as UserCourseEntitlementItem[]),
                isAdminUser
                    ? Promise.resolve([])
                    : fetchSeriesUpcomingTestsPreview(seriesId),
            ]);

            if (!isMountedRef.current || fetchSeqRef.current !== seq) return;
            if (entRes.status === 'fulfilled') {
                setEntitlements(entRes.value);
            }

            let resolvedSeries = catalogFallback ?? null;
            let resolvedTests = currentTests;
            let resolvedUpcoming: any[] = [];
            let networkFailed = false;

            if (seriesRes.status === 'fulfilled') {
                resolvedSeries = seriesRes.value;
                setSeries(seriesRes.value);
                hasSeriesRef.current = Boolean(seriesRes.value);
                setLoadError(null);
            } else {
                const err = seriesRes.reason as { code?: string; message?: string } | undefined;
                const msg = String(err?.message ?? '');
                const isNotFound =
                    err?.code === 'PGRST116' || msg.toLowerCase().includes('0 rows');
                if (isNotFound) {
                    resolvedSeries = null;
                    setSeries(null);
                    setTests([]);
                    resolvedTests = [];
                    setUpcomingTests([]);
                    hasSeriesRef.current = false;
                    setLoadError(null);
                } else {
                    networkFailed = true;
                    if (!hasSeriesRef.current && catalogFallback) {
                        setSeries(catalogFallback);
                        hasSeriesRef.current = true;
                    }
                }
            }

            if (testsRes.status === 'fulfilled') {
                resolvedTests = testsRes.value || [];
                setTests(resolvedTests);
            } else {
                networkFailed = true;
            }

            if (upcomingRes.status === 'fulfilled') {
                resolvedUpcoming = upcomingRes.value || [];
                setUpcomingTests(resolvedUpcoming);
            }

            if (!hasUserSelectedSourceTabRef.current) {
                setSourceFilter(
                    resolveDefaultSourceTab(resolvedSeries, resolvedTests, resolvedUpcoming)
                );
            }

            const testIds = resolvedTests
                .map((t) => String(t?.id ?? '').trim())
                .filter(Boolean);

            if (userId && testIds.length > 0) {
                try {
                    const freshAttempts = await fetchUserSeriesAttempts(seriesId, testIds, userId);
                    if (!isMountedRef.current || fetchSeqRef.current !== seq) return;
                    setAttempts(freshAttempts);
                } catch {
                    // Keep cached attempts if offline
                }
            }

            if (networkFailed && hasSeriesRef.current) {
                setOfflineNotice(
                    resolvedTests.length > 0
                        ? 'Showing offline cached series data.'
                        : 'Unable to load tests while offline. Reconnect and tap Retry.'
                );
            } else if (networkFailed && !hasSeriesRef.current) {
                setLoadError(
                    'Unable to reach MindFlow servers right now. Check your connection and tap Retry.'
                );
            } else if (!networkFailed) {
                setOfflineNotice(null);
                if (hasSeriesRef.current) {
                    setLoadError(null);
                }
            }

            setLoading(false);
        },
        [isAdminUser, seriesId, userId]
    );

    useEffect(() => {
        hasUserSelectedSourceTabRef.current = false;
        const pref = readSavedExpertViewPref(seriesId, searchParams);
        setExpertViewMode(pref.view);
        setSelectedDayNumber(pref.day);
        setSelectedTrackId('all');
        setProgressModeFilter('all');
        setIsSearchOpen(false);
        setSearchQuery('');
        setUpcomingTests([]);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [seriesId]);

    const handleSelectExpertViewMode = useCallback(
        (nextMode: ExpertMockViewMode) => {
            setExpertViewMode(nextMode);
            writeSavedExpertViewPref(seriesId, nextMode, selectedDayNumber);
            const nextParams = new URLSearchParams(searchParams);
            nextParams.set('view', nextMode);
            if (nextMode === 'day' && selectedDayNumber !== null) {
                nextParams.set('day', String(selectedDayNumber));
            } else if (nextMode === 'subject') {
                nextParams.delete('day');
            }
            setSearchParams(nextParams, { replace: true });
        },
        [searchParams, selectedDayNumber, seriesId, setSearchParams]
    );

    const handleSelectExpertDay = useCallback(
        (nextDay: number) => {
            setSelectedDayNumber(nextDay);
            writeSavedExpertViewPref(seriesId, 'day', nextDay);
            const nextParams = new URLSearchParams(searchParams);
            nextParams.set('view', 'day');
            nextParams.set('day', String(nextDay));
            setSearchParams(nextParams, { replace: true });
        },
        [searchParams, seriesId, setSearchParams]
    );

    // Android hardware Back LIFO: close open search bar before exiting series page
    useEffect(() => {
        if (!isSearchOpen) return;
        const handleSeriesBack = (e: Event) => {
            e.preventDefault();
            setSearchQuery('');
            setIsSearchOpen(false);
        };
        window.addEventListener('mindflow:series-back-request', handleSeriesBack);
        return () => {
            window.removeEventListener('mindflow:series-back-request', handleSeriesBack);
        };
    }, [isSearchOpen]);

    useEffect(() => {
        const nextBundle = seriesId ? getCachedSeriesBundleSnapshot(seriesId) : null;
        const nextAttempts =
            seriesId && userId ? getCachedUserSeriesAttemptsSnapshot(seriesId, userId) : null;
        setSeries(nextBundle?.series ?? null);
        setTests(nextBundle?.tests ?? []);
        setSourceFilter(
            resolveDefaultSourceTab(nextBundle?.series, nextBundle?.tests ?? [], [])
        );
        hasSeriesRef.current = Boolean(nextBundle?.series);
        setAttempts(nextAttempts ?? []);
        setLoadError(null);
        setLoading(Boolean(seriesId && !nextBundle));
        void loadSeriesData(false);
    }, [seriesId, userId, loadSeriesData]);

    useEffect(() => {
        if (hasUserSelectedSourceTabRef.current) return;
        setSourceFilter(resolveDefaultSourceTab(series, tests, upcomingTests));
    }, [series, tests, upcomingTests]);

    useEffect(() => {
        if (!isSearchOpen) return;
        const rafId = window.requestAnimationFrame(() => {
            searchInputRef.current?.focus();
        });
        return () => window.cancelAnimationFrame(rafId);
    }, [isSearchOpen]);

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
            void loadSeriesData(true);
        };
        window.addEventListener(MOCK_CACHE_INVALIDATED_EVENT, handleCacheInvalidated);
        return () => {
            window.removeEventListener(MOCK_CACHE_INVALIDATED_EVENT, handleCacheInvalidated);
        };
    }, [loadSeriesData, userId]);

    const progressStats: SeriesProgressStats = useMemo(
        () => computeSeriesProgressStats(tests, attempts, { modeFilter: progressModeFilter }),
        [tests, attempts, progressModeFilter]
    );

    const category = series?.mock_categories ?? series?.exam_categories;
    const isSeriesPyq = series ? normalizeMockSeriesType(series.series_type) === 'PYQ' : false;
    const isPaidSeries = isMockSeriesPaid(series);
    const seriesPriceInr = Math.max(0, Number(series?.price_inr ?? 0));
    const seriesMrpInr = series?.mrp_inr != null ? Number(series.mrp_inr) : null;
    const seriesValidityDays = Math.max(1, Number(series?.validity_days ?? 365));
    const seriesFreeDemoCount = Math.max(0, Number(series?.free_demo_count ?? 1));

    const isBundleSeries = normalizeCourseType(series?.course_type) === 'bundle';
    const bundleChildCount = Array.isArray(series?.included_series_ids)
        ? series.included_series_ids.length
        : 0;

    const activeSeriesEntitlement = useMemo(() => {
        if (!series?.id) return null;
        return resolveEffectiveSeriesEntitlement(String(series.id), entitlements);
    }, [entitlements, series?.id]);

    const attemptLookupByTestId = useMemo(() => {
        const map = new Map<
            string,
            {
                completedAttemptId: string | null;
                completedTimestamp: number;
                inProgressAttemptId: string | null;
                inProgressTimestamp: number;
                mockCompletedAttemptId: string | null;
                mockCompletedTimestamp: number;
                instantCompletedAttemptId: string | null;
                instantCompletedTimestamp: number;
                mockInProgressAttemptId: string | null;
                mockInProgressTimestamp: number;
                instantInProgressAttemptId: string | null;
                instantInProgressTimestamp: number;
            }
        >();

        for (const attempt of attempts) {
            if (!attempt?.test_id || !attempt?.id) continue;
            const testId = String(attempt.test_id);
            const current = map.get(testId) ?? {
                completedAttemptId: null,
                completedTimestamp: -1,
                inProgressAttemptId: null,
                inProgressTimestamp: -1,
                mockCompletedAttemptId: null,
                mockCompletedTimestamp: -1,
                instantCompletedAttemptId: null,
                instantCompletedTimestamp: -1,
                mockInProgressAttemptId: null,
                mockInProgressTimestamp: -1,
                instantInProgressAttemptId: null,
                instantInProgressTimestamp: -1,
            };

            const mode = normalizeStudentAttemptMode(attempt.attempt_mode);
            const rawTs =
                attempt.status === 'completed'
                    ? attempt.end_time || attempt.created_at || attempt.start_time || ''
                    : attempt.created_at || attempt.start_time || '';
            const parsedTs = rawTs ? Date.parse(rawTs) : 0;
            const ts = Number.isFinite(parsedTs) ? parsedTs : 0;

            if (attempt.status === 'completed') {
                if (ts >= current.completedTimestamp) {
                    current.completedAttemptId = String(attempt.id);
                    current.completedTimestamp = ts;
                }
                if (mode === 'instant') {
                    if (ts >= current.instantCompletedTimestamp) {
                        current.instantCompletedAttemptId = String(attempt.id);
                        current.instantCompletedTimestamp = ts;
                    }
                } else if (ts >= current.mockCompletedTimestamp) {
                    current.mockCompletedAttemptId = String(attempt.id);
                    current.mockCompletedTimestamp = ts;
                }
            } else if (attempt.status === 'in_progress') {
                if (ts >= current.inProgressTimestamp) {
                    current.inProgressAttemptId = String(attempt.id);
                    current.inProgressTimestamp = ts;
                }
                if (mode === 'instant') {
                    if (ts >= current.instantInProgressTimestamp) {
                        current.instantInProgressAttemptId = String(attempt.id);
                        current.instantInProgressTimestamp = ts;
                    }
                } else if (ts >= current.mockInProgressTimestamp) {
                    current.mockInProgressAttemptId = String(attempt.id);
                    current.mockInProgressTimestamp = ts;
                }
            }

            map.set(testId, current);
        }

        return map;
    }, [attempts]);

    const roadmapTests = useMemo(() => {
        const liveIds = new Set(tests.map((t) => String(t?.id ?? '').trim()).filter(Boolean));
        const pendingUpcoming = upcomingTests
            .filter((t) => t && t.id && !liveIds.has(String(t.id).trim()))
            .map((t) => ({ ...t, is_upcoming_locked: true }));
        const combined = [...tests, ...pendingUpcoming];
        combined.sort((a, b) => {
            const orderDiff = Number(a?.display_order ?? 0) - Number(b?.display_order ?? 0);
            if (orderDiff !== 0) return orderDiff;
            const aRel = a?.release_date ? Date.parse(String(a.release_date)) : Number.MAX_SAFE_INTEGER;
            const bRel = b?.release_date ? Date.parse(String(b.release_date)) : Number.MAX_SAFE_INTEGER;
            if (aRel !== bRel) return aRel - bRel;
            const aCreated = a?.created_at ? Date.parse(String(a.created_at)) : 0;
            const bCreated = b?.created_at ? Date.parse(String(b.created_at)) : 0;
            return (Number.isFinite(bCreated) ? bCreated : 0) - (Number.isFinite(aCreated) ? aCreated : 0);
        });
        return combined;
    }, [tests, upcomingTests]);

    const activeSearchTerm = deferredSearchQuery.trim();
    const activeSearchLower = activeSearchTerm.toLowerCase();

    const testsByTab = useMemo(() => {
        const grouped: Record<MockTestType, any[]> = { PYQ: [], MOCK: [] };
        for (const t of roadmapTests) {
            const effectiveType: MockTestType =
                t?.test_type !== undefined &&
                t?.test_type !== null &&
                String(t.test_type).trim() !== ''
                    ? normalizeMockTestType(t.test_type)
                    : isSeriesPyq
                      ? 'PYQ'
                      : 'MOCK';
            grouped[effectiveType].push(t);
        }
        return grouped;
    }, [isSeriesPyq, roadmapTests]);

    const filteredTestsByTab = useMemo(() => {
        if (!activeSearchLower) return testsByTab;
        const filterList = (list: any[]) =>
            list.filter((t) => {
                const haystack = `${t.name ?? ''} ${t.description ?? ''} ${t.shift_timing ?? ''}`.toLowerCase();
                return haystack.includes(activeSearchLower);
            });
        return {
            PYQ: filterList(testsByTab.PYQ),
            MOCK: filterList(testsByTab.MOCK),
        };
    }, [activeSearchLower, testsByTab]);

    const expertTrackData = useMemo(
        () =>
            buildExpertMockTrackBuckets(testsByTab.MOCK, {
                bypassScheduleLock: isAdminUser,
            }),
        [isAdminUser, testsByTab.MOCK]
    );

    const expertDaySchedule = useMemo(
        () =>
            buildExpertMockDaySchedule(testsByTab.MOCK, {
                bypassScheduleLock: isAdminUser,
            }),
        [isAdminUser, testsByTab.MOCK]
    );

    const effectiveDayNumber =
        selectedDayNumber !== null &&
        selectedDayNumber >= 1 &&
        selectedDayNumber <= expertDaySchedule.totalDays
            ? selectedDayNumber
            : expertDaySchedule.todayDayNumber;

    const completedCountByDay = useMemo(() => {
        if (!expertDaySchedule.showDayView) return undefined;
        const completedSet = new Set(Object.keys(progressStats.bestAttemptByTestId));
        const counts = new Map<number, number>();
        for (const day of expertDaySchedule.days) {
            if (day.totalCount === 0) continue;
            let done = 0;
            for (const test of day.tests) {
                if (completedSet.has(String(test?.id ?? ''))) {
                    done += 1;
                }
            }
            if (done > 0) counts.set(day.dayNumber, done);
        }
        return counts;
    }, [expertDaySchedule, progressStats.bestAttemptByTestId]);

    // Task 1: Conditionally hide empty PYP Papers (or Expert Mocks) tab when count is 0
    const visibleSourceTabs = useMemo(() => {
        const nonEmpty = SERIES_SOURCE_TYPE_OPTIONS.filter((opt) => testsByTab[opt.id].length > 0);
        return nonEmpty.length > 0 ? nonEmpty : SERIES_SOURCE_TYPE_OPTIONS;
    }, [testsByTab]);

    const effectiveSourceFilter: MockTestType = visibleSourceTabs.some(
        (opt) => opt.id === sourceFilter
    )
        ? sourceFilter
        : visibleSourceTabs[0].id;

    const effectiveTrackId: ExpertMockTrackId =
        expertTrackData.showRail && expertTrackData.buckets.some((b) => b.id === selectedTrackId)
            ? selectedTrackId
            : 'all';

    const searchMatchCountByTrack = useMemo(() => {
        if (!activeSearchLower || !expertTrackData.showRail) return undefined;
        const counts: Partial<Record<ExpertMockTrackId, number>> = {
            all: filteredTestsByTab.MOCK.length,
        };
        for (const t of filteredTestsByTab.MOCK) {
            const trackId = expertTrackData.trackByTest.get(t);
            if (trackId) {
                counts[trackId] = (counts[trackId] ?? 0) + 1;
            }
        }
        return counts;
    }, [activeSearchLower, expertTrackData, filteredTestsByTab.MOCK]);

    const checkoutSeriesInfo: CourseCheckoutSeriesInfo | null = useMemo(() => {
        if (!series?.id) return null;
        return {
            id: String(series.id),
            name: String(series.name ?? 'Test Series'),
            price_inr: seriesPriceInr,
            mrp_inr: seriesMrpInr,
            validity_days: seriesValidityDays,
            free_demo_count: seriesFreeDemoCount,
            category_name: category?.name ? String(category.name) : undefined,
        };
    }, [series, seriesPriceInr, seriesMrpInr, seriesValidityDays, seriesFreeDemoCount, category?.name]);

    const pyqBadge = (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-200/80 dark:border-teal-800/60">
            PYQ Paper
        </span>
    );

    const expertBadge = (
        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60">
            Expert Mock
        </span>
    );

    const handleLogicalBack = () => {
        navigate(resolveSeriesListBackTarget(location.state, series));
    };

    const handleResumeInProgress = () => {
        const active = progressStats.activeInProgressAttempt;
        if (!active) return;
        const matchedAttempt = attempts.find((a) => String(a.id) === active.attemptId);
        triggerHaptic('medium');
        telemetry.emit('resume_quiz', {
            quizId: active.testId,
        });
        navigate(ROUTES.TEST_SERIES.EXAM_RUNNER(active.testId), {
            state: {
                returnTo: currentReturnTo,
                resumeAttemptId: active.attemptId,
            },
        });
    };

    const avgScoreDisplay =
        progressStats.averageScoreMarks !== null && progressStats.uniformTotalMarks
            ? `${progressStats.averageScoreMarks}/${progressStats.uniformTotalMarks}`
            : progressStats.averageScorePercent !== null
              ? `${progressStats.averageScorePercent}%`
              : '—';

    return (
        <div className="flex flex-col min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-900 pb-28 scroll-mb-28 overflow-x-clip transition-colors duration-300">
            <DedicatedPageHeader
                title={series?.name || 'Test Series'}
                subtitle={category?.name || undefined}
                badge={series ? (isSeriesPyq ? pyqBadge : expertBadge) : undefined}
                rightActions={
                    <button
                        type="button"
                        onClick={() => {
                            triggerHaptic('light');
                            if (isSearchOpen) {
                                setIsSearchOpen(false);
                                setSearchQuery('');
                            } else {
                                setIsSearchOpen(true);
                            }
                        }}
                        aria-label={isSearchOpen ? 'Close test search' : 'Search tests in this series'}
                        aria-expanded={isSearchOpen}
                        aria-controls="series-tests-search-form"
                        data-testid="series-search-toggle-btn"
                        className={`relative min-h-[44px] min-w-[44px] active:scale-95 touch-manipulation rounded-xl inline-flex items-center justify-center transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                            isSearchOpen || searchQuery.trim()
                                ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800/70'
                                : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                    >
                        {isSearchOpen ? (
                            <X className="w-5 h-5" aria-hidden="true" />
                        ) : (
                            <Search className="w-5 h-5" aria-hidden="true" />
                        )}
                        {!isSearchOpen && searchQuery.trim() ? (
                            <span
                                className="absolute top-2 right-2 w-2 h-2 rounded-full bg-indigo-600 dark:bg-indigo-400"
                                aria-hidden="true"
                            />
                        ) : null}
                    </button>
                }
                onBack={handleLogicalBack}
                backLabel="Back"
            >
                {isSearchOpen ? (
                    <form
                        id="series-tests-search-form"
                        data-testid="series-tests-search-form"
                        role="search"
                        onSubmit={(e) => {
                            e.preventDefault();
                            searchInputRef.current?.blur();
                        }}
                        className="flex items-center gap-2"
                    >
                        <div className="relative flex-1 min-w-0">
                            <Search
                                className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                                aria-hidden="true"
                            />
                            <input
                                ref={searchInputRef}
                                type="search"
                                enterKeyHint="search"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Escape') {
                                        e.preventDefault();
                                        setSearchQuery('');
                                        setIsSearchOpen(false);
                                    }
                                }}
                                placeholder="Search tests in this series..."
                                aria-label="Search tests in this series"
                                data-testid="series-tests-search-input"
                                className="w-full min-h-[44px] pl-10 pr-11 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 [&::-webkit-search-cancel-button]:appearance-none"
                            />
                            {searchQuery && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSearchQuery('');
                                        searchInputRef.current?.focus();
                                    }}
                                    aria-label="Clear test search"
                                    className="absolute right-0 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                                >
                                    <X className="w-4 h-4" aria-hidden="true" />
                                </button>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                setSearchQuery('');
                                setIsSearchOpen(false);
                            }}
                            className="min-h-[44px] px-3 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer touch-manipulation"
                        >
                            Cancel
                        </button>
                    </form>
                ) : null}
            </DedicatedPageHeader>

            <div className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-3 pb-12 space-y-5">
                {offlineNotice && (
                    <div
                        role="status"
                        className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                        <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-amber-800 dark:text-amber-200">
                            <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>{offlineNotice}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                triggerHaptic('light');
                                void loadSeriesData(true);
                            }}
                            className="min-h-[44px] min-w-[44px] scroll-mb-28 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold active:scale-95 transition-all touch-manipulation cursor-pointer"
                        >
                            Retry
                        </button>
                    </div>
                )}

                {loading ? (
                    <ListSkeleton count={4} />
                ) : !series ? (
                    loadError ? (
                        <EmptyState
                            icon={<WifiOff className="w-8 h-8 text-amber-500" />}
                            title="Could Not Load Test Series"
                            description={loadError}
                            actionLabel="Retry"
                            onAction={() => {
                                triggerHaptic('light');
                                void loadSeriesData(true);
                            }}
                            secondaryActionLabel="Back to Categories"
                            onSecondaryAction={() => navigate(ROUTES.TEST_SERIES.ROOT)}
                        />
                    ) : (
                        <EmptyState
                            title="Series Not Found"
                            description="This test series does not exist or is currently unavailable."
                            actionLabel="Back to Categories"
                            onAction={() => navigate(ROUTES.TEST_SERIES.ROOT)}
                        />
                    )
                ) : (
                    <>
                        {/* Minimal Content-First Layout: Start directly with "Tests in this Series (completed/total)" */}
                        <section className="space-y-3.5" aria-labelledby="series-tests-heading">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-0.5">
                                <h2
                                    id="series-tests-heading"
                                    data-testid="series-tests-heading"
                                    className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight"
                                >
                                    Tests in this Series{' '}
                                    <span className="text-indigo-600 dark:text-indigo-400 font-black tabular-nums">
                                        ({progressStats.completedTestsCount}/{progressStats.totalTests})
                                    </span>
                                    {upcomingTests.length > 0 && (
                                        <span
                                            data-testid="series-upcoming-count-badge"
                                            className="ml-2 inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/60 align-middle"
                                        >
                                            +{upcomingTests.length} Upcoming
                                        </span>
                                    )}
                                </h2>

                                <div
                                    role="tablist"
                                    aria-label="Filter series tests by source type"
                                    data-testid="series-tests-source-filter"
                                    className="flex items-center gap-1 overflow-x-auto no-scrollbar touch-pan-x overscroll-x-contain"
                                >
                                    {visibleSourceTabs.map((opt) => {
                                        const isSelected = effectiveSourceFilter === opt.id;
                                        const tabTotal = testsByTab[opt.id].length;
                                        const tabSearchMatches = filteredTestsByTab[opt.id].length;
                                        const showOtherTabSearchBadge =
                                            Boolean(activeSearchTerm) &&
                                            !isSelected &&
                                            tabSearchMatches > 0;
                                        return (
                                            <button
                                                key={opt.id}
                                                id={`series-tests-tab-${opt.id}`}
                                                type="button"
                                                role="tab"
                                                aria-selected={isSelected}
                                                aria-controls={`series-tests-panel-${opt.id}`}
                                                onClick={() => {
                                                    triggerHaptic('light');
                                                    hasUserSelectedSourceTabRef.current = true;
                                                    setSourceFilter(opt.id);
                                                }}
                                                className={`min-h-[44px] min-w-[44px] px-3.5 py-2 text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 border-b-2 transition-all active:scale-95 touch-manipulation cursor-pointer inline-flex items-center gap-1.5 ${
                                                    isSelected
                                                        ? 'border-indigo-600 dark:border-indigo-400 text-indigo-600 dark:text-indigo-400'
                                                        : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                                                }`}
                                            >
                                                <span>{opt.label}</span>
                                                <span
                                                    className={`text-[11px] font-extrabold tabular-nums px-1.5 py-0.5 rounded-md ${
                                                        isSelected
                                                            ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                                                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                                    }`}
                                                >
                                                    {tabTotal}
                                                </span>
                                                {showOtherTabSearchBadge && (
                                                    <span
                                                        data-testid={`series-tab-search-matches-${opt.id}`}
                                                        className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-black bg-yellow-200 dark:bg-yellow-300 text-slate-950 tabular-nums"
                                                    >
                                                        {tabSearchMatches} match{tabSearchMatches === 1 ? '' : 'es'}
                                                    </span>
                                                )}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            <SwipeableTabViewport
                                tabs={visibleSourceTabs}
                                activeTabId={effectiveSourceFilter}
                                onTabChange={(tabId) => {
                                    hasUserSelectedSourceTabRef.current = true;
                                    setSourceFilter(tabId as MockTestType);
                                }}
                                ariaLabel="Series Tests by Type"
                                tabIdPrefix="series-tests-tab"
                                panelIdPrefix="series-tests-panel"
                                renderPanel={(tabId) => {
                                    const tabFilter = tabId as MockTestType;
                                    const tabTests = filteredTestsByTab[tabFilter];
                                    const showDualView =
                                        tabFilter === 'MOCK' && expertDaySchedule.showDayView;
                                    const activeExpertView: ExpertMockViewMode = showDualView
                                        ? expertViewMode
                                        : 'subject';
                                    const showExpertDayRail =
                                        showDualView && activeExpertView === 'day';
                                    const showExpertTrackRail =
                                        tabFilter === 'MOCK' &&
                                        expertTrackData.showRail &&
                                        activeExpertView === 'subject';
                                    const selectedDaySlot = showExpertDayRail
                                        ? expertDaySchedule.days.find(
                                              (d) => d.dayNumber === effectiveDayNumber
                                          ) ?? expertDaySchedule.days[0]
                                        : null;
                                    const displayTests = showExpertDayRail
                                        ? activeSearchLower
                                            ? tabTests
                                            : (selectedDaySlot?.tests ?? [])
                                        : showExpertTrackRail && effectiveTrackId !== 'all'
                                          ? tabTests.filter(
                                                (t) =>
                                                    expertTrackData.trackByTest.get(t) ===
                                                    effectiveTrackId
                                            )
                                          : tabTests;
                                    const otherTabId: MockTestType = tabFilter === 'PYQ' ? 'MOCK' : 'PYQ';
                                    const otherTabLabel = otherTabId === 'PYQ' ? 'PYQ Papers' : 'Expert Mocks';
                                    const otherTabTotal = testsByTab[otherTabId].length;
                                    const otherTabSearchMatches = filteredTestsByTab[otherTabId].length;

                                    if (roadmapTests.length === 0) {
                                        return offlineNotice ? (
                                            <EmptyState
                                                icon={<WifiOff className="w-8 h-8 text-amber-500" />}
                                                title="Tests Unavailable Offline"
                                                description={offlineNotice}
                                                actionLabel="Retry"
                                                onAction={() => {
                                                    triggerHaptic('light');
                                                    void loadSeriesData(true);
                                                }}
                                            />
                                        ) : (
                                            <EmptyState
                                                title="No Tests Uploaded"
                                                description="Tests for this series will be available soon."
                                                icon={<FileText className="w-8 h-8" />}
                                            />
                                        );
                                    }

                                    const dualViewControls = showDualView ? (
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <ExpertMockViewToggle
                                                viewMode={activeExpertView}
                                                onChange={handleSelectExpertViewMode}
                                            />
                                        </div>
                                    ) : null;

                                    const dayRailNode = showExpertDayRail ? (
                                        <ExpertMockDayRail
                                            days={expertDaySchedule.days}
                                            selectedDayNumber={effectiveDayNumber}
                                            todayDayNumber={expertDaySchedule.todayDayNumber}
                                            isTodayInWindow={expertDaySchedule.isTodayInWindow}
                                            onSelectDay={handleSelectExpertDay}
                                            completedCountByDay={completedCountByDay}
                                            activeSearchTerm={activeSearchTerm}
                                        />
                                    ) : null;

                                    const trackRailNode = showExpertTrackRail ? (
                                        <ExpertMockTrackRail
                                            buckets={expertTrackData.buckets}
                                            selectedTrackId={effectiveTrackId}
                                            onSelectTrack={setSelectedTrackId}
                                            activeSearchTerm={activeSearchTerm}
                                            searchMatchCountByTrack={searchMatchCountByTrack}
                                        />
                                    ) : null;

                                    if (displayTests.length === 0) {
                                        if (showExpertDayRail && !activeSearchTerm && selectedDaySlot) {
                                            return (
                                                <div className="space-y-3">
                                                    {dualViewControls}
                                                    {dayRailNode}
                                                    <div data-testid="expert-day-coming-soon">
                                                        <EmptyState
                                                            icon={
                                                                <CalendarClock className="w-8 h-8 text-indigo-500" />
                                                            }
                                                            title="Coming Soon"
                                                            description={`Tests for Day ${selectedDaySlot.dayNumber} (${selectedDaySlot.fullDateLabel}) are not published yet. Check back soon or explore available days.`}
                                                            actionLabel={
                                                                selectedDaySlot.dayNumber !==
                                                                expertDaySchedule.todayDayNumber
                                                                    ? `Go to Day ${expertDaySchedule.todayDayNumber}${
                                                                          expertDaySchedule.isTodayInWindow
                                                                              ? ' (Today)'
                                                                              : ''
                                                                      }`
                                                                    : undefined
                                                            }
                                                            onAction={
                                                                selectedDaySlot.dayNumber !==
                                                                expertDaySchedule.todayDayNumber
                                                                    ? () =>
                                                                          handleSelectExpertDay(
                                                                              expertDaySchedule.todayDayNumber
                                                                          )
                                                                    : undefined
                                                            }
                                                            secondaryActionLabel="Browse Subject-Wise"
                                                            onSecondaryAction={() =>
                                                                handleSelectExpertViewMode('subject')
                                                            }
                                                        />
                                                    </div>
                                                </div>
                                            );
                                        }

                                        const hasActiveSearch = Boolean(activeSearchTerm);
                                        const isFilteredByTrack =
                                            showExpertTrackRail && effectiveTrackId !== 'all';
                                        const hasOtherTrackMatches =
                                            isFilteredByTrack && tabTests.length > 0;
                                        const hasOtherTabMatches =
                                            hasActiveSearch && otherTabSearchMatches > 0;
                                        return (
                                            <div className="space-y-3">
                                                {dualViewControls}
                                                {dayRailNode}
                                                {trackRailNode}
                                                <EmptyState
                                                    title={
                                                        hasActiveSearch
                                                            ? 'No Matching Tests'
                                                            : `No ${tabFilter === 'PYQ' ? 'PYQ Papers' : 'Expert Mocks'} Found`
                                                    }
                                                    description={
                                                        hasOtherTrackMatches
                                                            ? `Found ${tabTests.length} matching test${tabTests.length === 1 ? '' : 's'} in other tracks.`
                                                            : hasOtherTabMatches
                                                              ? `Found ${otherTabSearchMatches} matching test${otherTabSearchMatches === 1 ? '' : 's'} under ${otherTabLabel}.`
                                                              : hasActiveSearch
                                                                ? 'No tests match that search query in this series.'
                                                                : otherTabTotal > 0
                                                                  ? `Switch to ${otherTabLabel} to view the ${otherTabTotal} available test${otherTabTotal === 1 ? '' : 's'}.`
                                                                  : 'Tests for this category will appear here once added.'
                                                    }
                                                    icon={<FileText className="w-8 h-8" />}
                                                    actionLabel={
                                                        hasOtherTrackMatches
                                                            ? `Show All Tracks (${tabTests.length})`
                                                            : hasOtherTabMatches
                                                              ? `View ${otherTabSearchMatches} in ${otherTabLabel}`
                                                              : hasActiveSearch
                                                                ? 'Clear Search'
                                                                : otherTabTotal > 0
                                                                  ? `Show ${otherTabLabel}`
                                                                  : undefined
                                                    }
                                                    onAction={() => {
                                                        if (hasOtherTrackMatches) {
                                                            setSelectedTrackId('all');
                                                        } else if (hasOtherTabMatches || (!hasActiveSearch && otherTabTotal > 0)) {
                                                            hasUserSelectedSourceTabRef.current = true;
                                                            setSourceFilter(otherTabId);
                                                        } else {
                                                            setSearchQuery('');
                                                        }
                                                    }}
                                                />
                                            </div>
                                        );
                                    }

                                    return (
                                        <div className="space-y-3">
                                            {dualViewControls}
                                            {dayRailNode}
                                            {trackRailNode}
                                            <div className="flex flex-col gap-3">
                                                {displayTests.map((t, index) => {
                                                    const isInProgress = progressStats.inProgressTestIds.includes(t.id);
                                                    const bestAttempt = progressStats.bestAttemptByTestId[t.id];
                                                    const attemptIds = attemptLookupByTestId.get(String(t.id));
                                                    const isTestPyq =
                                                        t?.test_type !== undefined &&
                                                        t?.test_type !== null &&
                                                        String(t.test_type).trim() !== ''
                                                            ? normalizeMockTestType(t.test_type) === 'PYQ'
                                                            : isSeriesPyq;
                                                    const access = resolveMockTestAccess({
                                                        test: t,
                                                        series,
                                                        entitlements,
                                                        orderedSeriesTests: tests,
                                                    });

                                                    const detectedTrack =
                                                        showExpertDayRail ? detectExpertMockTrack(t) : null;
                                                    const trackChip = detectedTrack
                                                        ? {
                                                              label: EXPERT_MOCK_TRACK_CATALOG[detectedTrack].label,
                                                              className:
                                                                  EXPERT_MOCK_TRACK_CHIP_CLASSES[detectedTrack],
                                                          }
                                                        : null;

                                                    return (
                                                        <MockTestListCard
                                                            key={t.id}
                                                            test={t}
                                                            index={index}
                                                            access={access}
                                                            trackChip={trackChip}
                                                            hideTypeBadge={
                                                                Boolean(trackChip) ||
                                                                isTestPyq === isSeriesPyq
                                                            }
                                                            isSeriesPyq={isSeriesPyq}
                                                            isInProgress={isInProgress}
                                                            inProgressAttemptId={attemptIds?.inProgressAttemptId ?? null}
                                                            completedAttemptId={attemptIds?.completedAttemptId ?? null}
                                                            mockInProgressAttemptId={attemptIds?.mockInProgressAttemptId ?? null}
                                                            instantInProgressAttemptId={attemptIds?.instantInProgressAttemptId ?? null}
                                                            mockCompletedAttemptId={attemptIds?.mockCompletedAttemptId ?? null}
                                                            instantCompletedAttemptId={attemptIds?.instantCompletedAttemptId ?? null}
                                                            bestScore={bestAttempt?.score ?? null}
                                                            returnTo={currentReturnTo}
                                                            offscreenOptimize={index >= 6}
                                                            bypassScheduleLock={isAdminUser}
                                                            highlightQuery={activeSearchTerm}
                                                            onUnlock={() => setIsCheckoutOpen(true)}
                                                        />
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    );
                                }}
                            />
                        </section>

                        {/* Bottom Consolidated Info & Progress Section (zero top duplication) */}
                        <section
                            aria-label="Series details and your progress"
                            data-testid="series-bottom-info-section"
                            className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2"
                        >
                            {/* Your Progress Card */}
                            <div className="bg-white dark:bg-slate-800 rounded-2xl p-5 shadow-xs border border-slate-200/80 dark:border-slate-700/70 space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                                        Your Progress
                                    </h2>
                                    <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                                        {progressStats.completionPercent}%
                                    </span>
                                </div>

                                {(attempts.length > 0 || tests.some((t) => t?.attempt_mode === 'both')) && (
                                    <div
                                        role="tablist"
                                        aria-label="Filter series progress by attempt mode"
                                        className="grid grid-cols-3 gap-1 bg-slate-100 dark:bg-slate-900/70 p-1 rounded-xl border border-slate-200/80 dark:border-slate-700/60"
                                    >
                                        {(
                                            [
                                                { id: 'all', label: 'All' },
                                                { id: 'mock', label: 'Mock' },
                                                { id: 'instant', label: 'Learning' },
                                            ] as const
                                        ).map((tab) => {
                                            const active = progressModeFilter === tab.id;
                                            return (
                                                <button
                                                    key={tab.id}
                                                    type="button"
                                                    role="tab"
                                                    aria-selected={active}
                                                    data-testid={`series-progress-mode-${tab.id}`}
                                                    onClick={() => {
                                                        triggerHaptic('light');
                                                        setProgressModeFilter(tab.id);
                                                    }}
                                                    className={`min-h-[44px] min-w-[44px] px-2 py-1.5 rounded-lg text-[11px] font-bold transition-all active:scale-95 touch-manipulation cursor-pointer ${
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

                                <div className="space-y-1.5">
                                    <progress
                                        className="mf-progress w-full h-2.5"
                                        value={progressStats.completedTestsCount}
                                        max={Math.max(1, progressStats.totalTests)}
                                        aria-label="Series test completion progress"
                                    />
                                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                                        {progressStats.completedTestsCount} / {progressStats.totalTests} Tests ({progressStats.completionPercent}%)
                                    </p>
                                </div>

                                <dl className="grid grid-cols-2 gap-3">
                                    <div className="bg-slate-50 dark:bg-slate-900/50 rounded-xl p-3 border border-slate-100 dark:border-slate-700/60">
                                        <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                            Best Score
                                        </dt>
                                        <dd className="mt-1 text-base font-black text-slate-900 dark:text-white leading-tight">
                                            {progressStats.bestScoreMarks !== null
                                                ? `${progressStats.bestScoreMarks}${progressStats.bestScoreTotalMarks ? ` / ${progressStats.bestScoreTotalMarks}` : ''}`
                                                : '—'}
                                            {progressStats.bestScorePercent !== null && (
                                                <span className="block mt-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                                                    {progressStats.bestScorePercent}%
                                                </span>
                                            )}
                                        </dd>
                                    </div>

                                    <div className="bg-slate-50 dark:bg-slate-900/50 rounded-xl p-3 border border-slate-100 dark:border-slate-700/60">
                                        <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                            Avg Score
                                        </dt>
                                        <dd className="mt-1 text-base font-black text-slate-900 dark:text-white leading-tight">
                                            {avgScoreDisplay}
                                        </dd>
                                    </div>

                                    <div className="bg-slate-50 dark:bg-slate-900/50 rounded-xl p-3 border border-slate-100 dark:border-slate-700/60">
                                        <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                            Accuracy
                                        </dt>
                                        <dd className="mt-1 text-base font-black text-slate-900 dark:text-white leading-tight">
                                            {progressStats.overallAccuracyPercent !== null
                                                ? `${progressStats.overallAccuracyPercent}%`
                                                : '—'}
                                        </dd>
                                    </div>

                                    <div className="bg-slate-50 dark:bg-slate-900/50 rounded-xl p-3 border border-slate-100 dark:border-slate-700/60">
                                        <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                                            Time Spent
                                        </dt>
                                        <dd className="mt-1 text-base font-black text-slate-900 dark:text-white leading-tight">
                                            {formatSeriesTimeSpent(progressStats.totalTimeSpentSeconds)}
                                        </dd>
                                    </div>
                                </dl>

                                {progressStats.activeInProgressAttempt && (
                                    <button
                                        type="button"
                                        onClick={handleResumeInProgress}
                                        className="w-full min-h-[44px] min-w-[44px] scroll-mb-28 active:scale-95 touch-manipulation cursor-pointer bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2.5 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-all"
                                    >
                                        <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                                        <span>Resume In-Progress Test</span>
                                    </button>
                                )}

                                {progressStats.completedTestsCount === 0 && !progressStats.activeInProgressAttempt && (
                                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 text-center pt-1">
                                        Attempt a test to unlock live series analytics
                                    </p>
                                )}
                            </div>

                            {/* Series Overview & Access Card (relocated to bottom) */}
                            <div className="bg-white dark:bg-slate-800 rounded-2xl p-5 shadow-xs border border-slate-200/80 dark:border-slate-700/70 flex flex-col justify-between gap-4">
                                <div className="space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
                                            Series Info
                                        </h2>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            {isBundleSeries && (
                                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-amber-500 text-slate-950">
                                                    BUNDLE
                                                </span>
                                            )}
                                            {isBundleSeries && bundleChildCount > 0 && (
                                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60">
                                                    Includes {bundleChildCount} {bundleChildCount === 1 ? 'Series' : 'Series'}
                                                </span>
                                            )}
                                            {!isPaidSeries && (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-black uppercase tracking-wide bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">
                                                    Free
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                                        {series.description ||
                                            'Timed CBT practice tests with instant scorecards and detailed solutions.'}
                                    </p>

                                    {isPaidSeries && (
                                        <div className="pt-1 flex flex-wrap items-center gap-2 text-xs font-bold">
                                            {activeSeriesEntitlement ? (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                                                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                                    Unlocked • {seriesValidityDays}d Access
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                                                    <span className="font-black text-indigo-700 dark:text-indigo-300">
                                                        ₹{seriesPriceInr}
                                                    </span>
                                                    {seriesMrpInr && seriesMrpInr > seriesPriceInr && (
                                                        <span className="line-through text-slate-400">
                                                            ₹{seriesMrpInr}
                                                        </span>
                                                    )}
                                                    <span className="text-slate-500 dark:text-slate-400">
                                                        • {seriesValidityDays} Days • {seriesFreeDemoCount} Free Demo
                                                    </span>
                                                </span>
                                            )}
                                        </div>
                                    )}
                                </div>

                                {isPaidSeries && !activeSeriesEntitlement && (
                                    <button
                                        type="button"
                                        onClick={() => setIsCheckoutOpen(true)}
                                        data-testid="series-unlock-btn"
                                        className="w-full min-h-[44px] min-w-[44px] px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-black inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer shadow-sm"
                                    >
                                        <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                                        <span>Unlock — ₹{seriesPriceInr}</span>
                                    </button>
                                )}
                            </div>
                        </section>
                    </>
                )}
            </div>

            <CourseCheckoutDialog
                isOpen={isCheckoutOpen}
                onClose={() => setIsCheckoutOpen(false)}
                series={checkoutSeriesInfo}
                studentId={profile?.student_id ?? null}
                userId={userId}
                onRequestSubmitted={() => void loadSeriesData(true)}
            />
        </div>
    );
};
