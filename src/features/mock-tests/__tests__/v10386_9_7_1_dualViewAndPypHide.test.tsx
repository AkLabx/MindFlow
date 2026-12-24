/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import { ROUTES } from '@/config/routes';
import {
    applyShiftedScheduleDateToTitle,
    buildExpertMockDaySchedule,
    detectExpertMockTrack,
    extractTestScheduleIsoDate,
    getDisplayTestForScheduleSlot,
} from '../utils/expertMockTracks';
import { extractShiftBadgeInfo } from '../utils/shiftMetadata';
import {
    clearPreparedMockTestsCache,
    fetchSeriesPublishedTestsSummary,
} from '../api/mockTestsApi';
import { TestsListPage } from '../pages/TestsListPage';

const { fromMock, rpcMock, getCacheEntryMock, setCacheEntryMock, authState } = vi.hoisted(() => ({
    fromMock: vi.fn(),
    rpcMock: vi.fn(),
    getCacheEntryMock: vi.fn().mockResolvedValue(null),
    setCacheEntryMock: vi.fn().mockResolvedValue(undefined),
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
        user: { id: 'tre4-dv-user', email: 'tre4@mindflow.app' },
        profile: {
            id: 'tre4-dv-user',
            role: authState.role,
            student_id: 'MIND-TRE402',
            full_name: 'TRE 4 Learner',
        },
        isAdmin: authState.isAdmin,
        loading: false,
    }),
}));

vi.mock('@/lib/haptics', () => ({ triggerHaptic: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ telemetry: { emit: vi.fn() } }));
vi.mock('../components/CourseCheckoutDialog', () => ({ CourseCheckoutDialog: () => null }));

const TRE4_SERIES_ID = '577f6437-cdb6-4f78-a405-dfac02186d02';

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

describe('v1.0.386.9.7.1 conditional PYP hiding & Day-Wise / Subject-Wise dual view', () => {
    beforeEach(() => {
        cleanup();
        vi.clearAllMocks();
        vi.useFakeTimers({ shouldAdvanceTime: true });
        vi.setSystemTime(new Date('2026-12-22T08:15:00+05:30'));
        window.localStorage.clear();
        clearPreparedMockTestsCache();
        authState.isAdmin = false;
        authState.role = 'student';
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('extracts IST calendar dates and builds a 60-day schedule starting 22 Dec 2026', () => {
        expect(
            extractTestScheduleIsoDate({
                name: 'BPSC TRE 4 • Lit Day 01 (22 Dec)',
                release_date: '2026-12-21T18:30:00Z',
            })
        ).toBe('2026-12-22');

        expect(
            extractTestScheduleIsoDate({
                name: 'BPSC TRE 4 • Daily RC Practice — Day 22 (12 Jan)',
                release_date: null,
            })
        ).toBe('2027-01-12');

        const schedule = buildExpertMockDaySchedule(
            [
                {
                    name: 'BPSC TRE 4 • Math Day 01 (22 Dec)',
                    release_date: '2026-12-21T18:30:00Z',
                },
                {
                    name: 'BPSC TRE 4 • Daily RC Practice — Day 09 (22 Dec)',
                    release_date: '2026-12-21T18:30:00Z',
                },
                {
                    name: 'BPSC TRE 4 • Lit Day 01 (22 Dec)',
                    release_date: '2026-12-21T18:30:00Z',
                },
                {
                    name: 'BPSC TRE 4 • Daily RC Practice — Day 22 (12 Jan)',
                    release_date: '2027-01-11T18:30:00Z',
                },
            ],
            { nowMs: Date.parse('2026-12-22T08:15:00+05:30') }
        );

        expect(schedule.showDayView).toBe(true);
        expect(schedule.totalDays).toBe(60);
        expect(schedule.skipWeekends).toBe(true);
        expect(schedule.todayDayNumber).toBe(1);
        expect(schedule.todayOffDayIsoDate).toBeNull();
        expect(schedule.isTodayInWindow).toBe(true);
        expect(schedule.days[0].shortDateLabel).toBe('22 Dec');
        expect(schedule.days[3].isoDate).toBe('2026-12-25'); // Fri
        expect(schedule.days[4].isoDate).toBe('2026-12-28'); // Mon (Sat/Sun skipped)
        expect(schedule.days[59].fullDateLabel).toContain('15 Mar 2027');
        expect(schedule.offDays.length).toBe(24);
        expect(schedule.offDays[0].isoDate).toBe('2026-12-26');
        expect(schedule.offDays[0].offDayKind).toBe('saturday');
        expect(schedule.offDays[0].coveredStudyDays).toEqual([1, 2, 3, 4]);
        expect(schedule.offDays[0].nextStudyDayNumber).toBe(5);
        expect(schedule.offDays[0].nextStudyDateLabel).toBe('28 Dec');
        expect(schedule.offDays[1].isoDate).toBe('2026-12-27');
        expect(schedule.offDays[1].offDayKind).toBe('sunday');

        // Consistent track order inside Day 1 regardless of input order or legacy RC day label
        expect(schedule.days[0].tests.map((t) => t.name)).toEqual([
            'BPSC TRE 4 • Daily RC Practice — Day 09 (22 Dec)',
            'BPSC TRE 4 • Lit Day 01 (22 Dec)',
            'BPSC TRE 4 • Math Day 01 (22 Dec)',
        ]);
        expect(schedule.days[21].isoDate).toBe('2027-01-20');
        expect(schedule.days[21].totalCount).toBe(1);
        expect(schedule.days[59].totalCount).toBe(0);

        // Display copy alignment when shifted across weekend
        expect(
            applyShiftedScheduleDateToTitle('BPSC TRE 4 • Lit Day 05 (26 Dec)', '28 Dec')
        ).toBe('BPSC TRE 4 • Lit Day 05 (28 Dec)');
        const shiftedDisplay = getDisplayTestForScheduleSlot<{
            name: string;
            release_date: string;
            is_upcoming_locked?: boolean;
        }>(
            {
                name: 'BPSC TRE 4 • Lit Day 05 (26 Dec)',
                release_date: '2026-12-25T18:30:00Z',
                is_upcoming_locked: false,
            },
            schedule.days[4],
            Date.parse('2026-12-26T10:00:00+05:30')
        );
        expect(shiftedDisplay.name).toBe('BPSC TRE 4 • Lit Day 05 (28 Dec)');
        expect(shiftedDisplay.is_upcoming_locked).toBe(true);
    });

    it('hides PYQ tab when count is 0, defaults to 60-day Day-Wise view, renders Coming Soon on empty days, and preserves Subject-Wise toggle', async () => {
        const seriesPayload = {
            id: TRE4_SERIES_ID,
            name: 'BPSC TRE 4.0 English',
            series_type: 'MOCK',
            course_type: 'mock_series',
            price_inr: 0,
            is_premium: false,
            is_published: true,
            category_id: 'fb7e177d-c49a-4e57-8d62-bec85bc69196',
            mock_categories: {
                id: 'fb7e177d-c49a-4e57-8d62-bec85bc69196',
                name: 'BPSC TRE ( Teacher Rec. Exam)',
                is_active: true,
            },
        };

        const publishedTests = [
            {
                id: 'rc-d1',
                series_id: TRE4_SERIES_ID,
                name: 'BPSC TRE 4 • Daily RC Practice — Day 01 (22 Dec)',
                description: 'Reading Comprehension passage',
                test_type: 'MOCK',
                attempt_mode: 'both',
                learning_timer_mode: 'untimed',
                display_order: 1,
                duration_minutes: 51,
                total_marks: 7,
                passing_marks: 3,
                negative_marks: 0,
                question_ids: ['q1', 'q2'],
                is_published: true,
                is_free_demo: true,
                release_date: '2026-12-21T18:30:00Z',
            },
            {
                id: 'lit-d1',
                series_id: TRE4_SERIES_ID,
                name: 'BPSC TRE 4 • Lit Day 01 (22 Dec)',
                description: 'Old English • Beowulf',
                test_type: 'MOCK',
                attempt_mode: 'both',
                learning_timer_mode: 'untimed',
                display_order: 101,
                duration_minutes: 10,
                total_marks: 10,
                passing_marks: 4,
                negative_marks: 0,
                question_ids: ['q3', 'q4'],
                is_published: true,
                is_free_demo: true,
                release_date: '2026-12-21T18:30:00Z',
            },
        ];

        const upcomingTests = [
            {
                id: 'math-d2',
                series_id: TRE4_SERIES_ID,
                name: 'BPSC TRE 4 • Math Day 02 (23 Dec)',
                description: 'Laws of Indices',
                test_type: 'MOCK',
                attempt_mode: 'both',
                learning_timer_mode: 'untimed',
                learning_question_time_seconds: null,
                display_order: 502,
                duration_minutes: 15,
                total_marks: 10,
                passing_marks: 4,
                negative_marks: 0,
                question_count: 10,
                is_free_demo: true,
                release_date: '2026-12-22T18:30:00Z',
                expiry_date: null,
                shift_slot: null,
                shift_timing: null,
            },
        ];

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.SERIES) return createChain({ data: seriesPayload, error: null });
            if (table === DB_TABLES.MOCK.TESTS) return createChain({ data: publishedTests, error: null });
            if (table === DB_TABLES.MOCK.ATTEMPTS) return createChain({ data: [], error: null });
            if (table === DB_TABLES.BILLING.ENTITLEMENTS) return createChain({ data: [], error: null });
            return createChain({ data: [], error: null });
        });

        rpcMock.mockImplementation((fn: string) => {
            if (fn === DB_RPCS.GET_SERIES_UPCOMING_TESTS_PREVIEW) {
                return Promise.resolve({ data: upcomingTests, error: null });
            }
            return Promise.resolve({ data: [], error: null });
        });

        render(
            <MemoryRouter initialEntries={[ROUTES.TEST_SERIES.SERIES(TRE4_SERIES_ID)]}>
                <Routes>
                    <Route path={ROUTES.TEST_SERIES.SERIES(':seriesId')} element={<TestsListPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByTestId('expert-mock-day-rail')).toBeTruthy();
        });

        // Task 1: Empty PYP Papers tab is hidden; decluttered above-the-fold layout hides top view toggle & week pills
        expect(screen.queryByTestId('expert-mock-view-toggle')).toBeNull();
        expect(screen.queryByTestId('expert-mock-week-pills')).toBeNull();
        expect(screen.queryByRole('tab', { name: /PYQ Papers/i })).toBeNull();

        // Task 2: Default view is Day-Wise, Day 1 (22 Dec) is active and shows both Day 1 tests
        expect(screen.getByTestId('expert-day-pill-1').getAttribute('aria-pressed')).toBe('true');
        expect(screen.getByTestId('expert-day-pill-60')).toBeTruthy();
        expect(screen.getByTestId('mock-test-card-rc-d1')).toBeTruthy();
        expect(screen.getByTestId('mock-test-card-lit-d1')).toBeTruthy();
        expect(screen.queryByTestId('mock-test-card-math-d2')).toBeNull();

        // v1.0.386.9.7.3: Mode badge removed & prominent dark-yellow/amber #01 badge rendered with black text
        expect(screen.queryByTestId('mock-test-mode-badge-rc-d1')).toBeNull();
        expect(screen.queryByTestId('mock-test-mode-badge-lit-d1')).toBeNull();
        const indexBadge = screen.getByTestId('mock-test-index-badge-rc-d1');
        expect(indexBadge.textContent?.trim()).toBe('#01');
        expect(indexBadge.className).toContain('bg-amber-500');
        expect(indexBadge.className).toContain('text-black');

        // UI/UX #2: Color-coded subject badge chips render on Day-Wise cards
        expect(screen.getByTestId('mock-test-track-chip-rc-d1').textContent).toBe('Reading');
        expect(screen.getByTestId('mock-test-track-chip-lit-d1').textContent).toBe('Literature');

        // Relocated "Tests in this Series" summary sits inside bottom overview section
        const bottomSection = screen.getByTestId('series-bottom-info-section');
        expect(bottomSection.contains(screen.getByTestId('series-tests-heading'))).toBe(true);

        // Open Settings/Filter bottom sheet -> W1-W9 week-jump quick pills jump straight to Day 29 (W5), auto-close, & persist to localStorage
        fireEvent.click(screen.getByTestId('series-view-settings-btn'));
        await waitFor(() => {
            expect(screen.getByTestId('series-view-settings-sheet')).toBeTruthy();
            expect(screen.getByTestId('expert-view-toggle-day').getAttribute('aria-pressed')).toBe('true');
            expect(screen.getByTestId('expert-mock-week-pills')).toBeTruthy();
            expect(screen.getByTestId('expert-week-pill-9')).toBeTruthy();
            expect(screen.queryByRole('tab', { name: /PYQ Papers/i })).toBeNull();
        });
        fireEvent.click(screen.getByTestId('expert-week-pill-5'));
        await waitFor(() => {
            expect(screen.queryByTestId('series-view-settings-sheet')).toBeNull();
            expect(screen.getByTestId('expert-day-pill-29').getAttribute('aria-pressed')).toBe('true');
            expect(screen.getByTestId('expert-day-coming-soon')).toBeTruthy();
        });
        expect(window.localStorage.getItem(`mindflow_expert_view_v1_${TRE4_SERIES_ID}`)).toContain('"day":29');

        // Return to Day 1 for search + Android back verification
        fireEvent.click(screen.getByRole('button', { name: /Go to Day 1/i }));
        await waitFor(() => {
            expect(screen.getByTestId('mock-test-card-lit-d1')).toBeTruthy();
        });

        // Day-Wise search searches across ALL days (finds Math Day 02 while on Day 1)
        fireEvent.click(screen.getByTestId('series-search-toggle-btn'));
        expect(screen.getByTestId('series-tests-search-input')).toBeTruthy();

        // Android hardware back closes open search bar first without navigating away
        const backEvent = new CustomEvent('mindflow:series-back-request', { cancelable: true });
        const notPrevented = window.dispatchEvent(backEvent);
        expect(notPrevented).toBe(false);
        await waitFor(() => {
            expect(screen.queryByTestId('series-tests-search-input')).toBeNull();
        });

        fireEvent.click(screen.getByTestId('series-search-toggle-btn'));
        fireEvent.change(screen.getByTestId('series-tests-search-input'), {
            target: { value: 'Indices' },
        });
        await waitFor(() => {
            expect(screen.getByTestId('mock-test-card-math-d2')).toBeTruthy();
        });
        fireEvent.click(screen.getByRole('button', { name: 'Clear test search' }));

        // Tap future empty day (Day 10) -> clean Coming Soon state with Go to Day 1 (Today)
        fireEvent.click(screen.getByTestId('expert-day-pill-10'));
        await waitFor(() => {
            expect(screen.getByTestId('expert-day-coming-soon')).toBeTruthy();
        });
        expect(screen.getByText('Coming Soon')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /Go to Day 1/i }));
        await waitFor(() => {
            expect(screen.getByTestId('mock-test-card-lit-d1')).toBeTruthy();
        });

        // Switch to Subject-Wise via Settings sheet -> sheet stays open, square-box track rail appears, Settings trigger remains accessible
        fireEvent.click(screen.getByTestId('series-view-settings-btn'));
        await waitFor(() => {
            expect(screen.getByTestId('expert-view-toggle-subject')).toBeTruthy();
        });
        fireEvent.click(screen.getByTestId('expert-view-toggle-subject'));
        await waitFor(() => {
            expect(screen.getByTestId('expert-mock-track-rail')).toBeTruthy();
        });
        // Keeps sheet open so user can inspect other options, then close via X
        expect(screen.getByTestId('series-view-settings-sheet')).toBeTruthy();
        fireEvent.click(screen.getByTestId('series-settings-close-btn'));
        await waitFor(() => {
            expect(screen.queryByTestId('series-view-settings-sheet')).toBeNull();
        });
        expect(screen.getByTestId('series-view-settings-btn')).toBeTruthy();
        expect(screen.getByTestId('expert-track-count-all').textContent).toBe('3');
        expect(window.localStorage.getItem(`mindflow_expert_view_v1_${TRE4_SERIES_ID}`)).toContain('"view":"subject"');
    });

    it('dynamically shows PYP Papers tab when at least 1 PYQ paper exists', async () => {
        const seriesPayload = {
            id: TRE4_SERIES_ID,
            name: 'BPSC TRE 4.0 English',
            series_type: 'MOCK',
            course_type: 'mock_series',
            price_inr: 0,
            is_premium: false,
            is_published: true,
            category_id: 'fb7e177d-c49a-4e57-8d62-bec85bc69196',
            mock_categories: {
                id: 'fb7e177d-c49a-4e57-8d62-bec85bc69196',
                name: 'BPSC TRE ( Teacher Rec. Exam)',
                is_active: true,
            },
        };

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.SERIES) return createChain({ data: seriesPayload, error: null });
            if (table === DB_TABLES.MOCK.TESTS) {
                return createChain({
                    data: [
                        {
                            id: 'pyq-2027',
                            series_id: TRE4_SERIES_ID,
                            name: 'BPSC TRE 4.0 Official PYQ (2027)',
                            test_type: 'PYQ',
                            display_order: 0,
                            duration_minutes: 150,
                            total_marks: 150,
                            question_ids: ['q1'],
                            is_published: true,
                        },
                        {
                            id: 'lit-d1',
                            series_id: TRE4_SERIES_ID,
                            name: 'BPSC TRE 4 • Lit Day 01 (22 Dec)',
                            test_type: 'MOCK',
                            display_order: 101,
                            duration_minutes: 10,
                            total_marks: 10,
                            question_ids: ['q2'],
                            is_published: true,
                            release_date: '2026-12-21T18:30:00Z',
                        },
                    ],
                    error: null,
                });
            }
            return createChain({ data: [], error: null });
        });

        rpcMock.mockResolvedValue({ data: [], error: null });

        render(
            <MemoryRouter initialEntries={[ROUTES.TEST_SERIES.SERIES(TRE4_SERIES_ID)]}>
                <Routes>
                    <Route path={ROUTES.TEST_SERIES.SERIES(':seriesId')} element={<TestsListPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByTestId('series-view-settings-btn')).toBeTruthy();
        });
        fireEvent.click(screen.getByTestId('series-view-settings-btn'));
        await waitFor(() => {
            expect(screen.getByRole('tab', { name: /PYQ Papers/i })).toBeTruthy();
            expect(screen.getByRole('tab', { name: /Expert Mocks/i })).toBeTruthy();
        });
    });

    it('honors explicit track_key/schedule_day over renamed titles, fixes prose Morning regex false-positive, and uses light summary RPC', async () => {
        // Explicit DB metadata wins even if title is edited to something generic
        expect(detectExpertMockTrack({ track_key: 'math', name: 'Renamed Custom Drill #7' })).toBe('math');
        const explicitSchedule = buildExpertMockDaySchedule([
            { track_key: 'rc', schedule_day: 5, name: 'Passage Special Set', release_date: null },
            { track_key: 'lit', schedule_day: 5, name: 'Poetry Set', release_date: null },
        ]);
        expect(explicitSchedule.showDayView).toBe(true);
        expect(explicitSchedule.days[4].totalCount).toBe(2);

        // UI/UX #10: prose word "Morning" inside RC description must NOT emit a shift badge
        expect(
            extractShiftBadgeInfo({
                name: 'BPSC TRE 4 • Daily RC Practice — Day 07 (20 Dec)',
                description: 'Reflective Essay • Morning Walk Beside a Village Orchard',
            })
        ).toBeNull();
        expect(
            extractShiftBadgeInfo({ name: 'SSC CGL Tier-1 Morning Shift (10:00 AM - 11:00 AM)' })?.slot
        ).toBe('morning');

        // Speed #4: light-payload RPC omits question_ids while returning question_count, track_key, schedule_day
        rpcMock.mockResolvedValueOnce({
            data: [
                {
                    id: 'sum-1',
                    series_id: TRE4_SERIES_ID,
                    name: 'BPSC TRE 4 • Lit Day 01 (22 Dec)',
                    test_type: 'MOCK',
                    attempt_mode: 'both',
                    learning_timer_mode: 'untimed',
                    question_count: 10,
                    track_key: 'lit',
                    schedule_day: 1,
                    is_published: true,
                    release_date: '2026-12-21T18:30:00Z',
                },
            ],
            error: null,
        });
        const rows = await fetchSeriesPublishedTestsSummary(TRE4_SERIES_ID);
        expect(rpcMock).toHaveBeenCalledWith(DB_RPCS.GET_SERIES_PUBLISHED_TESTS_SUMMARY, {
            p_series_id: TRE4_SERIES_ID,
        });
        expect(rows).toHaveLength(1);
        expect(rows[0].question_count).toBe(10);
        expect(rows[0].question_ids).toEqual([]);
        expect(rows[0].track_key).toBe('lit');
        expect(rows[0].schedule_day).toBe(1);
    });

    it('auto-selects Saturday Off Revision & Backlog card on weekends, supports interactive SVG steps/pause, backlog jump, and removes touch-pan-x from day rail', async () => {
        vi.setSystemTime(new Date('2026-12-26T09:00:00+05:30')); // Saturday

        const seriesPayload = {
            id: TRE4_SERIES_ID,
            name: 'BPSC TRE 4.0 English',
            series_type: 'MOCK',
            course_type: 'mock_series',
            price_inr: 0,
            is_premium: false,
            is_published: true,
            category_id: 'fb7e177d-c49a-4e57-8d62-bec85bc69196',
            mock_categories: {
                id: 'fb7e177d-c49a-4e57-8d62-bec85bc69196',
                name: 'BPSC TRE ( Teacher Rec. Exam)',
                is_active: true,
            },
        };

        const tests = [
            {
                id: 'rc-d1',
                series_id: TRE4_SERIES_ID,
                name: 'BPSC TRE 4 • Daily RC Practice — Day 01 (22 Dec)',
                test_type: 'MOCK',
                schedule_day: 1,
                track_key: 'rc',
                display_order: 1,
                duration_minutes: 30,
                total_marks: 10,
                question_ids: ['q1'],
                is_published: true,
                is_free_demo: true,
                release_date: '2026-12-21T18:30:00Z',
            },
            {
                id: 'lit-d1',
                series_id: TRE4_SERIES_ID,
                name: 'BPSC TRE 4 • Lit Day 01 (22 Dec)',
                test_type: 'MOCK',
                schedule_day: 1,
                track_key: 'lit',
                display_order: 2,
                duration_minutes: 10,
                total_marks: 10,
                question_ids: ['q2'],
                is_published: true,
                is_free_demo: true,
                release_date: '2026-12-21T18:30:00Z',
            },
            {
                id: 'lit-d5',
                series_id: TRE4_SERIES_ID,
                name: 'BPSC TRE 4 • Lit Day 05 (26 Dec)',
                test_type: 'MOCK',
                schedule_day: 5,
                track_key: 'lit',
                display_order: 5,
                duration_minutes: 10,
                total_marks: 10,
                question_ids: ['q3'],
                is_published: true,
                is_free_demo: true,
                release_date: '2026-12-25T18:30:00Z',
            },
        ];

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.SERIES) return createChain({ data: seriesPayload, error: null });
            if (table === DB_TABLES.MOCK.TESTS) return createChain({ data: tests, error: null });
            if (table === DB_TABLES.MOCK.ATTEMPTS) return createChain({ data: [], error: null });
            if (table === DB_TABLES.BILLING.ENTITLEMENTS) return createChain({ data: [], error: null });
            return createChain({ data: [], error: null });
        });
        rpcMock.mockResolvedValue({ data: [], error: null });

        render(
            <MemoryRouter initialEntries={[ROUTES.TEST_SERIES.SERIES(TRE4_SERIES_ID)]}>
                <Routes>
                    <Route path={ROUTES.TEST_SERIES.SERIES(':seriesId')} element={<TestsListPage />} />
                </Routes>
            </MemoryRouter>
        );

        // Auto-lands directly on Saturday Off Revision card
        await waitFor(() => {
            expect(screen.getByTestId('weekend-revision-card')).toBeTruthy();
        });
        expect(screen.getByTestId('expert-offday-pill-2026-12-26').getAttribute('aria-pressed')).toBe('true');
        expect(screen.getByTestId('expert-offday-pill-2026-12-27')).toBeTruthy();

        // Day rail must allow both pan-x and pan-y (no overriding touch-pan-x)
        expect(screen.getByTestId('expert-mock-day-rail').className).not.toContain('touch-pan-x');

        // Interactive SVG step buttons update focus cue (Day 5 belongs to Week 2, so Week 1 has 2 pending sets)
        fireEvent.click(screen.getByTestId('weekend-step-backlog'));
        expect(screen.getByTestId('weekend-step-cue').textContent).toContain('2 sets pending');
        fireEvent.click(screen.getByTestId('weekend-step-ready'));
        expect(screen.getByTestId('weekend-step-cue').textContent).toContain('28 Dec');

        // Pause / Play animation button (WCAG 2.2.2)
        const svgEl = screen.getByTestId('weekend-revision-card').querySelector('svg.mf-weekend-svg');
        expect(svgEl?.getAttribute('data-paused')).toBe('false');
        const toggleBtn = screen.getByTestId('weekend-svg-toggle-motion');
        fireEvent.click(toggleBtn);
        expect(svgEl?.getAttribute('data-paused')).toBe('true');
        expect(toggleBtn.getAttribute('aria-label')).toBe('Play animation');

        // Clicking Day 5 button shows shifted date title (28 Dec) & locked state on Saturday
        fireEvent.click(screen.getByTestId('weekend-next-day-cta'));
        await waitFor(() => {
            expect(screen.getByTestId('expert-day-pill-5').getAttribute('aria-pressed')).toBe('true');
            expect(screen.getByTestId('mock-test-card-lit-d5').textContent).toContain('(28 Dec)');
            expect(screen.getByTestId('mock-test-unlock-badge-lit-d5').textContent).toContain('Unlocks 28 Dec');
        });

        // Return to Sat Off via pill & jump to Day 1 backlog
        fireEvent.click(screen.getByTestId('expert-offday-pill-2026-12-26'));
        await waitFor(() => {
            expect(screen.getByTestId('weekend-backlog-day-1')).toBeTruthy();
        });
        fireEvent.click(screen.getByTestId('weekend-backlog-day-1'));
        await waitFor(() => {
            expect(screen.getByTestId('mock-test-card-rc-d1')).toBeTruthy();
        });
    });
});
