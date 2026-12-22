/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import { ROUTES } from '@/config/routes';
import {
    clearPreparedMockTestsCache,
    fetchSeriesUpcomingTestsPreview,
    fetchTestDetails,
    getCachedTestDetailsSnapshot,
} from '../api/mockTestsApi';
import { TestsListPage } from '../pages/TestsListPage';
import { MockTestListCard } from '../components/MockTestListCard';

const {
    fromMock,
    rpcMock,
    getCacheEntryMock,
    setCacheEntryMock,
    mockUser,
    mockProfile,
    authState,
} = vi.hoisted(() => ({
    fromMock: vi.fn(),
    rpcMock: vi.fn(),
    getCacheEntryMock: vi.fn().mockResolvedValue(null),
    setCacheEntryMock: vi.fn().mockResolvedValue(undefined),
    mockUser: { id: 'student-roadmap-1', email: 'tre4@mindflow.app' },
    mockProfile: {
        id: 'student-roadmap-1',
        role: 'student',
        student_id: 'MIND-TRE4',
        full_name: 'TRE 4 Candidate',
    },
    authState: {
        isAdmin: false,
        role: 'student',
    },
}));

vi.mock('@/lib/supabase', () => ({
    supabase: {
        from: fromMock,
        rpc: rpcMock,
    },
}));

vi.mock('@/lib/db', () => ({
    db: {
        getCacheEntry: getCacheEntryMock,
        setCacheEntry: setCacheEntryMock,
    },
}));

vi.mock('@/features/auth', () => ({
    useAuth: () => ({
        user: mockUser,
        profile: { ...mockProfile, role: authState.role },
        isAdmin: authState.isAdmin,
        loading: false,
    }),
}));

vi.mock('@/lib/haptics', () => ({
    triggerHaptic: vi.fn(),
}));

vi.mock('@/lib/telemetry', () => ({
    telemetry: {
        emit: vi.fn(),
    },
}));

vi.mock('../components/CourseCheckoutDialog', () => ({
    CourseCheckoutDialog: () => null,
}));

const SERIES_ID = 'dfbbf021-bb66-42a6-8f17-e8aad13982a7';

const LocationProbe: React.FC = () => {
    const loc = useLocation();
    return <div data-testid="location-probe">{loc.pathname}</div>;
};

const createChain = (result: { data: any; error: any }) => {
    const chain: Record<string, any> = {
        select: vi.fn(() => chain),
        eq: vi.fn(() => chain),
        in: vi.fn(() => chain),
        order: vi.fn(() => chain),
        single: vi.fn().mockResolvedValue(result),
        maybeSingle: vi.fn().mockResolvedValue(result),
        then: (resolve: (value: any) => any, reject?: (err: any) => any) =>
            Promise.resolve(result).then(resolve, reject),
    };
    return chain;
};

describe('Roadmap Lock View RPC, test_type classification, and UI locking', () => {
    beforeEach(() => {
        cleanup();
        vi.clearAllMocks();
        window.localStorage.clear();
        clearPreparedMockTestsCache();
        authState.isAdmin = false;
        authState.role = 'student';
    });

    it('fetchSeriesUpcomingTestsPreview calls hardened RPC without exposing question_ids or writing caches', async () => {
        rpcMock.mockResolvedValueOnce({
            data: [
                {
                    id: 'upcoming-day-01',
                    series_id: SERIES_ID,
                    name: 'BPSC TRE 4 • Daily RC Practice — Day 01',
                    description: 'Philosophical / Spirituality • Easy',
                    test_type: 'MOCK',
                    attempt_mode: 'both',
                    learning_timer_mode: 'untimed',
                    learning_question_time_seconds: null,
                    display_order: 1,
                    duration_minutes: 9,
                    total_marks: 7,
                    passing_marks: 3,
                    negative_marks: 0,
                    question_count: 7,
                    is_free_demo: true,
                    release_date: '2099-12-14T00:00:00+05:30',
                    expiry_date: null,
                    shift_slot: null,
                    shift_timing: null,
                },
            ],
            error: null,
        });

        const rows = await fetchSeriesUpcomingTestsPreview(SERIES_ID);
        expect(rpcMock).toHaveBeenCalledWith(DB_RPCS.GET_SERIES_UPCOMING_TESTS_PREVIEW, {
            p_series_id: SERIES_ID,
        });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            id: 'upcoming-day-01',
            test_type: 'MOCK',
            question_count: 7,
            question_ids: [],
            is_upcoming_locked: true,
            is_free_demo: true,
        });
        expect(setCacheEntryMock).not.toHaveBeenCalled();
        expect(window.localStorage.length).toBe(0);

        rpcMock.mockResolvedValueOnce({ data: null, error: { message: 'network error' } });
        const fallback = await fetchSeriesUpcomingTestsPreview(SERIES_ID);
        expect(fallback).toEqual([]);
    });

    it('renders MOCK tests alongside PYQ tests inside PYQ series, shows Unlocks date badge, blocks navigation, and excludes upcoming tests from progress denominator', async () => {
        const seriesPayload = {
            id: SERIES_ID,
            name: 'TRE 3.0 ENGLISH ',
            series_type: 'PYQ',
            course_type: 'mock_series',
            price_inr: 0,
            is_premium: false,
            is_published: true,
            category_id: 'fb7e177d-c49a-4e57-8d62-bec85bc69196',
            mock_categories: {
                id: 'fb7e177d-c49a-4e57-8d62-bec85bc69196',
                name: 'BPSC TRE',
                is_active: true,
            },
        };

        const publishedTestsPayload = [
            {
                id: 'pyq-tre-1',
                series_id: SERIES_ID,
                name: 'TRE 3.0 English Official PYQ',
                test_type: 'PYQ',
                attempt_mode: 'both',
                learning_timer_mode: 'untimed',
                display_order: 0,
                duration_minutes: 150,
                total_marks: 150,
                passing_marks: 60,
                negative_marks: 0,
                question_ids: ['q1', 'q2'],
                is_published: true,
                is_free_demo: false,
                release_date: null,
                expiry_date: null,
            },
            {
                id: 'mock-live-day-00',
                series_id: SERIES_ID,
                name: 'BPSC TRE 4 • Orientation Diagnostic RC',
                test_type: 'MOCK',
                attempt_mode: 'both',
                learning_timer_mode: 'untimed',
                display_order: 1,
                duration_minutes: 8,
                total_marks: 6,
                passing_marks: 3,
                negative_marks: 0,
                question_ids: ['q3', 'q4'],
                is_published: true,
                is_free_demo: true,
                release_date: '2020-01-01T00:00:00+05:30',
                expiry_date: null,
            },
        ];

        const upcomingPayload = [
            {
                id: 'mock-upcoming-day-01',
                series_id: SERIES_ID,
                name: 'BPSC TRE 4 • Daily RC Practice — Day 01',
                description: 'Philosophical / Spirituality • Easy',
                test_type: 'MOCK',
                attempt_mode: 'both',
                learning_timer_mode: 'untimed',
                learning_question_time_seconds: null,
                display_order: 2,
                duration_minutes: 9,
                total_marks: 7,
                passing_marks: 3,
                negative_marks: 0,
                question_count: 7,
                is_free_demo: true,
                release_date: '2099-12-14T00:00:00+05:30',
                expiry_date: null,
                shift_slot: null,
                shift_timing: null,
            },
        ];

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.SERIES) {
                return createChain({ data: seriesPayload, error: null });
            }
            if (table === DB_TABLES.MOCK.TESTS) {
                return createChain({ data: publishedTestsPayload, error: null });
            }
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return createChain({ data: [], error: null });
            }
            if (table === DB_TABLES.BILLING.ENTITLEMENTS) {
                return createChain({ data: [], error: null });
            }
            return createChain({ data: [], error: null });
        });

        rpcMock.mockImplementation((fn: string) => {
            if (fn === DB_RPCS.GET_SERIES_UPCOMING_TESTS_PREVIEW) {
                return Promise.resolve({ data: upcomingPayload, error: null });
            }
            return Promise.resolve({ data: [], error: null });
        });

        render(
            <MemoryRouter initialEntries={[ROUTES.TEST_SERIES.SERIES(SERIES_ID)]}>
                <LocationProbe />
                <Routes>
                    <Route path={ROUTES.TEST_SERIES.SERIES(':seriesId')} element={<TestsListPage />} />
                    <Route path={ROUTES.TEST_SERIES.TEST(':testId')} element={<div data-testid="test-detail-route" />} />
                    <Route path={ROUTES.TEST_SERIES.EXAM_RUNNER(':testId')} element={<div data-testid="exam-runner-route" />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByTestId('series-tests-heading')).toBeTruthy();
            expect(screen.getByTestId('mock-test-card-pyq-tre-1')).toBeTruthy();
        });

        // Heading numerator/denominator only counts unlocked tests (0/2), plus +1 Upcoming badge
        const heading = screen.getByTestId('series-tests-heading');
        expect(heading.textContent).toContain('(0/2)');
        expect(screen.getByTestId('series-upcoming-count-badge').textContent).toContain('+1 Upcoming');
        expect(screen.queryByTestId('series-tests-status-filter')).toBeNull();
        expect(screen.queryByRole('tab', { name: /All Types/i })).toBeNull();

        // Open Settings/Filter bottom sheet -> Expert Mocks tab MUST include BOTH live and upcoming MOCK tests despite parent PYQ series!
        fireEvent.click(screen.getByTestId('series-view-settings-btn'));
        await waitFor(() => {
            expect(screen.getByRole('tab', { name: /Expert Mocks/i })).toBeTruthy();
        });
        fireEvent.click(screen.getByRole('tab', { name: /Expert Mocks/i }));
        fireEvent.click(screen.getByTestId('series-settings-close-btn'));
        await waitFor(() => {
            expect(screen.queryByTestId('series-view-settings-sheet')).toBeNull();
        });
        expect(screen.getByTestId('mock-test-card-mock-live-day-00')).toBeTruthy();
        expect(screen.getByTestId('mock-test-card-mock-upcoming-day-01')).toBeTruthy();
        expect(screen.queryByTestId('mock-test-card-pyq-tre-1')).toBeNull();

        // Upcoming card renders "Unlocks 14 Dec" pill & disabled CTA button
        const unlockBadge = screen.getByTestId('mock-test-unlock-badge-mock-upcoming-day-01');
        expect(unlockBadge.textContent).toContain('Unlocks 14 Dec');
        const upcomingCta = screen.getByTestId('mock-test-upcoming-cta-mock-upcoming-day-01');
        expect(upcomingCta.hasAttribute('disabled')).toBe(true);
        expect(upcomingCta.getAttribute('aria-disabled')).toBe('true');
        expect(upcomingCta.textContent).toContain('Unlocks 14 Dec');

        // Title of upcoming card is plain span (not a button link) & clicking never navigates
        fireEvent.click(screen.getByText('BPSC TRE 4 • Daily RC Practice — Day 01'));
        fireEvent.click(upcomingCta);
        expect(screen.queryByTestId('test-detail-route')).toBeNull();
        expect(screen.queryByTestId('exam-runner-route')).toBeNull();
        expect(screen.getByTestId('location-probe').textContent).toBe(
            ROUTES.TEST_SERIES.SERIES(SERIES_ID)
        );

        // Collapsible header search narrows to matching upcoming test cleanly
        fireEvent.click(screen.getByTestId('series-search-toggle-btn'));
        const searchInput = screen.getByTestId('series-tests-search-input');
        fireEvent.change(searchInput, { target: { value: 'Day 01' } });
        expect(screen.getByTestId('mock-test-card-mock-upcoming-day-01')).toBeTruthy();
        expect(screen.queryByTestId('mock-test-card-mock-live-day-00')).toBeNull();
    });

    it('MockTestListCard blocks onUnlock and navigation even if is_free_demo is true when release_date is in the future', () => {
        const onUnlock = vi.fn();
        render(
            <MemoryRouter>
                <MockTestListCard
                    test={{
                        id: 'future-demo-1',
                        name: 'Day 02 Future Test',
                        test_type: 'MOCK',
                        is_free_demo: true,
                        release_date: '2099-12-15T00:00:00+05:30',
                        question_count: 7,
                        duration_minutes: 9,
                        total_marks: 7,
                    }}
                    access={{
                        unlocked: true,
                        reason: 'free_demo',
                        isPaidSeries: false,
                        isFreeDemo: true,
                        hasActiveEntitlement: false,
                        priceInr: 0,
                        mrpInr: null,
                        validityDays: 365,
                        validUntil: null,
                        freeDemoCount: 1,
                    }}
                    isSeriesPyq={true}
                    returnTo="/test-series"
                    onUnlock={onUnlock}
                />
            </MemoryRouter>
        );

        const cta = screen.getByTestId('mock-test-upcoming-cta-future-demo-1');
        expect(cta.hasAttribute('disabled')).toBe(true);
        expect(cta.textContent).toContain('Unlocks 15 Dec');
        expect(screen.getByText('Expert Mock')).toBeTruthy();
        fireEvent.click(cta);
        expect(onUnlock).not.toHaveBeenCalled();
    });

    it('unlocks all scheduled upcoming tests for Admin in TestsListPage while keeping Admin Open badge and launchable Start Test CTA', async () => {
        authState.isAdmin = true;
        authState.role = 'admin';

        const seriesPayload = {
            id: SERIES_ID,
            name: 'TRE 3.0 ENGLISH ',
            series_type: 'PYQ',
            course_type: 'mock_series',
            price_inr: 0,
            is_premium: false,
            is_published: true,
            category_id: 'fb7e177d-c49a-4e57-8d62-bec85bc69196',
            mock_categories: {
                id: 'fb7e177d-c49a-4e57-8d62-bec85bc69196',
                name: 'BPSC TRE',
                is_active: true,
            },
        };

        const publishedTestsIncludingFuture = [
            {
                id: 'mock-future-day-05',
                series_id: SERIES_ID,
                name: 'BPSC TRE 4 • Daily RC Practice — Day 05',
                test_type: 'MOCK',
                attempt_mode: 'both',
                learning_timer_mode: 'untimed',
                display_order: 5,
                duration_minutes: 9,
                total_marks: 7,
                passing_marks: 3,
                negative_marks: 0,
                question_ids: ['q1', 'q2', 'q3'],
                is_published: true,
                is_free_demo: true,
                release_date: '2099-12-18T00:00:00+05:30',
                expiry_date: null,
            },
        ];

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.SERIES) {
                return createChain({ data: seriesPayload, error: null });
            }
            if (table === DB_TABLES.MOCK.TESTS) {
                return createChain({ data: publishedTestsIncludingFuture, error: null });
            }
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return createChain({ data: [], error: null });
            }
            if (table === DB_TABLES.BILLING.ENTITLEMENTS) {
                return createChain({ data: [], error: null });
            }
            return createChain({ data: [], error: null });
        });

        render(
            <MemoryRouter initialEntries={[ROUTES.TEST_SERIES.SERIES(SERIES_ID)]}>
                <LocationProbe />
                <Routes>
                    <Route path={ROUTES.TEST_SERIES.SERIES(':seriesId')} element={<TestsListPage />} />
                    <Route path={ROUTES.TEST_SERIES.EXAM_RUNNER(':testId')} element={<div data-testid="exam-runner-route" />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(
                screen.getByRole('button', {
                    name: 'BPSC TRE 4 • Daily RC Practice — Day 05',
                })
            ).toBeTruthy();
        });

        // Admin should NOT call upcoming locked preview RPC and should NOT render disabled upcoming CTA
        expect(rpcMock).not.toHaveBeenCalledWith(DB_RPCS.GET_SERIES_UPCOMING_TESTS_PREVIEW, expect.anything());
        expect(screen.queryByTestId('mock-test-upcoming-cta-mock-future-day-05')).toBeNull();
        expect(screen.getByTestId('mock-test-admin-preview-badge-mock-future-day-05').textContent).toContain(
            'Admin Open'
        );

        const startBtn = screen.getByRole('button', { name: /Start Test/i });
        expect(startBtn.hasAttribute('disabled')).toBe(false);
        fireEvent.click(startBtn);
        expect(screen.getByTestId('exam-runner-route')).toBeTruthy();
    });

    it('fetchTestDetails & getCachedTestDetailsSnapshot allow future scheduled tests only when includeScheduled is true', async () => {
        const futureRow = {
            id: 'future-test-admin-1',
            series_id: SERIES_ID,
            name: 'Future Scheduled Admin Check',
            is_published: true,
            is_free_demo: true,
            release_date: '2099-12-20T00:00:00+05:30',
            expiry_date: null,
            question_ids: ['q1'],
            mock_series: {
                id: SERIES_ID,
                name: 'TRE 3.0 ENGLISH ',
                is_published: true,
                mock_categories: { id: 'cat-1', name: 'BPSC TRE', is_active: true },
            },
        };

        fromMock.mockImplementation(() => createChain({ data: futureRow, error: null }));

        // Admin path succeeds and hydrates cache
        const adminTest = await fetchTestDetails('future-test-admin-1', Date.now(), {
            includeScheduled: true,
        });
        expect(adminTest?.id).toBe('future-test-admin-1');
        expect(
            getCachedTestDetailsSnapshot('future-test-admin-1', Date.now(), {
                includeScheduled: true,
            })?.id
        ).toBe('future-test-admin-1');

        // Student path still blocks cached & live future tests
        expect(getCachedTestDetailsSnapshot('future-test-admin-1')).toBeNull();
        await expect(
            fetchTestDetails('future-test-admin-1', Date.now(), { forceRefresh: true })
        ).rejects.toThrow(/scheduled window/i);
    });
});
