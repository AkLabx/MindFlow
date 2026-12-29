/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import { ROUTES } from '@/config/routes';
import {
    buildCurrentAffairsViewData,
    detectCurrentAffairsMonthBucket,
    detectCurrentAffairsTestScope,
    detectCurrentAffairsTopicId,
    getCurrentAffairsCardChip,
} from '../utils/currentAffairsViews';
import { clearPreparedMockTestsCache } from '../api/mockTestsApi';
import { TestsListPage } from '../pages/TestsListPage';

const { fromMock, rpcMock, getCacheEntryMock, setCacheEntryMock } = vi.hoisted(() => ({
    fromMock: vi.fn(),
    rpcMock: vi.fn(),
    getCacheEntryMock: vi.fn().mockResolvedValue(null),
    setCacheEntryMock: vi.fn().mockResolvedValue(undefined),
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
        user: { id: 'ca-dual-user', email: 'ca@mindflow.app' },
        profile: {
            id: 'ca-dual-user',
            role: 'student',
            student_id: 'MIND-CA2026',
            full_name: 'BPSC Aspirant',
        },
        isAdmin: false,
        loading: false,
    }),
}));

vi.mock('@/lib/haptics', () => ({ triggerHaptic: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ telemetry: { emit: vi.fn() } }));
vi.mock('../components/CourseCheckoutDialog', () => ({ CourseCheckoutDialog: () => null }));

const IPF_SERIES_ID = '13bf16fc-7bbc-4479-bf5f-8ea2110c81ac';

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

const SAMPLE_SERIES = {
    id: IPF_SERIES_ID,
    name: 'IAS-PCS FACTORY CA 2026',
    series_type: 'MOCK',
    course_type: 'mock_series',
    price_inr: 0,
    is_premium: false,
    is_published: true,
    category_id: 'cat-ca-1',
    mock_categories: {
        id: 'cat-ca-1',
        name: 'Current Affairs',
        is_active: true,
    },
};

const makeTest = (overrides: Record<string, any>): Record<string, any> => ({
    series_id: IPF_SERIES_ID,
    test_type: 'MOCK',
    attempt_mode: 'both',
    learning_timer_mode: 'untimed',
    duration_minutes: 30,
    total_marks: 30,
    passing_marks: 12,
    negative_marks: 0.33,
    question_count: 30,
    question_ids: [],
    is_published: true,
    is_free_demo: true,
    release_date: null,
    ...overrides,
});

const SAMPLE_TESTS = [
    makeTest({
        id: 'm-nov',
        name: '1-15 November 2026 Current Affairs ( 120 Q)',
        display_order: 0,
        question_count: 120,
        total_marks: 120,
        negative_marks: 0.25,
        track_key: 'ca_month',
    }),
    makeTest({
        id: 'm-mar1',
        name: '04. Bihar Current Affairs: 01–15 Mar 2026 (18 Q)',
        display_order: 4,
        question_count: 18,
        total_marks: 18,
        track_key: 'ca_month',
    }),
    makeTest({
        id: 'm-mar2',
        name: '05. Bihar Current Affairs: 16–31 Mar 2026 (20 Q)',
        display_order: 5,
        question_count: 20,
        total_marks: 20,
        track_key: 'ca_month',
    }),
    makeTest({
        id: 's-budget',
        name: '13. Bihar Budget 2026–27 Special (60 Q)',
        display_order: 13,
        question_count: 60,
        total_marks: 60,
        track_key: 'ca_both_budget',
    }),
    makeTest({
        id: 't-schemes',
        name: 'Topic 01. Bihar Schemes, Welfare, Health & Education (61 Q)',
        display_order: 101,
        question_count: 61,
        total_marks: 61,
        track_key: 'ca_topic_schemes',
    }),
    makeTest({
        id: 't-sports',
        name: 'Topic 07. Bihar Sports & Athletics (24 Q)',
        display_order: 107,
        question_count: 24,
        total_marks: 24,
        track_key: 'ca_topic_sports',
    }),
];

describe('v1.0.393.9 Current Affairs Month-Wise & Topic-Wise Dual-View', () => {
    beforeEach(() => {
        cleanup();
        vi.clearAllMocks();
        window.localStorage.clear();
        clearPreparedMockTestsCache();
    });

    it('classifies ca_month, ca_both_*, ca_topic_* tests, groups fortnightly months, and leaves non-CA series untouched', () => {
        expect(detectCurrentAffairsTestScope({ track_key: 'ca_month', name: 'Any' })).toBe('month');
        expect(detectCurrentAffairsTestScope({ track_key: 'ca_both_budget', name: 'Any' })).toBe('both');
        expect(detectCurrentAffairsTestScope({ track_key: 'ca_topic_sports', name: 'Any' })).toBe('topic');
        expect(detectCurrentAffairsTestScope({ track_key: 'rc', name: 'BPSC TRE 4 • Daily RC' })).toBe('none');

        expect(detectCurrentAffairsTopicId({ track_key: 'ca_both_budget', name: 'Renamed' })).toBe('budget');
        expect(detectCurrentAffairsTopicId({ track_key: 'ca_topic_schemes', name: 'Renamed' })).toBe('schemes');

        // Fortnightly March tests share one Mar 2026 bucket
        expect(
            detectCurrentAffairsMonthBucket({
                track_key: 'ca_month',
                name: '04. Bihar Current Affairs: 01–15 Mar 2026 (18 Q)',
            }).id
        ).toBe('mar_2026');
        expect(
            detectCurrentAffairsMonthBucket({
                track_key: 'ca_month',
                name: '05. Bihar Current Affairs: 16–31 Mar 2026 (20 Q)',
            }).id
        ).toBe('mar_2026');

        // Cross-year range parses cleanly
        expect(
            detectCurrentAffairsMonthBucket({
                track_key: 'ca_month',
                name: '02. Bihar Current Affairs: Sep 2025–Jan 2026 (45 Q)',
            })
        ).toMatchObject({
            id: 'sep_2025_jan_2026',
            label: 'Sep–Jan',
            shortTop: '25–26',
        });

        const data = buildCurrentAffairsViewData(SAMPLE_TESTS);
        expect(data.showDualView).toBe(true);
        // Month-Wise = 3 month tests + 1 shared special = 4
        expect(data.monthTests.map((t) => t.id)).toEqual(['m-nov', 'm-mar1', 'm-mar2', 's-budget']);
        // Topic-Wise = 2 topic tests + 1 shared special = 3 (sorted by canonical topic order: schemes -> budget -> sports)
        expect(data.topicTests.map((t) => t.id)).toEqual(['t-schemes', 's-budget', 't-sports']);

        const marBucket = data.monthBuckets.find((b) => b.id === 'mar_2026');
        expect(marBucket).toMatchObject({ count: 2, questionCount: 38 });
        expect(data.monthBuckets.find((b) => b.id === 'specials')).toMatchObject({
            count: 1,
            questionCount: 60,
        });

        expect(getCurrentAffairsCardChip(SAMPLE_TESTS[3], 'month')?.label).toBe('Special • Budget');
        expect(getCurrentAffairsCardChip(SAMPLE_TESTS[3], 'topic')?.label).toBe('Budget');

        // Non-CA series (e.g. TRE 4.0 or single-format series) must NOT trigger CA dual-view
        expect(
            buildCurrentAffairsViewData([
                makeTest({ id: 'tre-1', name: 'BPSC TRE 4 • Lit Day 01', track_key: 'lit' }),
                makeTest({ id: 'tre-2', name: 'BPSC TRE 4 • Math Day 01', track_key: 'math' }),
            ]).showDualView
        ).toBe(false);
    });

    it('renders Month-Wise by default with 1-tap Topic-Wise switcher, filters by month/topic boxes, syncs SeriesViewSettingsSheet, and scopes Your Progress per view', async () => {
        const completedAttemptOnBudget = {
            id: 'att-budget-1',
            test_id: 's-budget',
            status: 'completed',
            attempt_mode: 'mock',
            score: 48,
            accuracy: 80,
            time_taken_seconds: 1200,
            created_at: '2026-12-28T10:00:00Z',
            end_time: '2026-12-28T10:20:00Z',
            start_time: '2026-12-28T10:00:00Z',
        };

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.SERIES) return createChain({ data: SAMPLE_SERIES, error: null });
            if (table === DB_TABLES.MOCK.TESTS) return createChain({ data: SAMPLE_TESTS, error: null });
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return createChain({ data: [completedAttemptOnBudget], error: null });
            }
            if (table === DB_TABLES.BILLING.ENTITLEMENTS) return createChain({ data: [], error: null });
            return createChain({ data: [], error: null });
        });

        rpcMock.mockImplementation((fn: string) => {
            if (fn === DB_RPCS.GET_SERIES_PUBLISHED_TESTS_SUMMARY) {
                return Promise.resolve({ data: SAMPLE_TESTS, error: null });
            }
            if (fn === DB_RPCS.GET_SERIES_UPCOMING_TESTS_PREVIEW) {
                return Promise.resolve({ data: [], error: null });
            }
            return Promise.resolve({ data: [], error: null });
        });

        render(
            <MemoryRouter initialEntries={[ROUTES.TEST_SERIES.SERIES(IPF_SERIES_ID)]}>
                <Routes>
                    <Route path={ROUTES.TEST_SERIES.SERIES(':seriesId')} element={<TestsListPage />} />
                </Routes>
            </MemoryRouter>
        );

        // 1. Default view is Month-Wise with 1-tap toggle & horizontal Month Rail
        await waitFor(() => {
            expect(screen.getByTestId('ca-view-mode-toggle')).toBeTruthy();
            expect(screen.getByTestId('ca-month-rail')).toBeTruthy();
        });
        expect(screen.getByTestId('ca-view-toggle-month').getAttribute('aria-pressed')).toBe('true');
        expect(screen.getByTestId('ca-month-rail').className).not.toContain('touch-pan-x');

        // All 4 Month-Wise tests render (including shared Budget special), Topic-only tests hidden
        expect(screen.getByTestId('mock-test-card-m-nov')).toBeTruthy();
        expect(screen.getByTestId('mock-test-card-m-mar1')).toBeTruthy();
        expect(screen.getByTestId('mock-test-card-m-mar2')).toBeTruthy();
        expect(screen.getByTestId('mock-test-card-s-budget')).toBeTruthy();
        expect(screen.queryByTestId('mock-test-card-t-schemes')).toBeNull();

        // Progress is scoped strictly to active Month-Wise view: 1/4
        expect(screen.getByTestId('series-tests-heading').textContent).toContain('(1/4)');

        // 2. Tap Mar 2026 pill -> filters to 2 March fortnightly tests; Show All restores all 4
        fireEvent.click(screen.getByTestId('ca-month-pill-mar_2026'));
        await waitFor(() => {
            expect(screen.getByTestId('mock-test-card-m-mar1')).toBeTruthy();
            expect(screen.getByTestId('mock-test-card-m-mar2')).toBeTruthy();
            expect(screen.queryByTestId('mock-test-card-m-nov')).toBeNull();
        });
        fireEvent.click(screen.getByTestId('ca-month-clear-btn'));
        await waitFor(() => {
            expect(screen.getByTestId('mock-test-card-m-nov')).toBeTruthy();
        });

        // 3. 1-tap switch to Topic-Wise -> persists to localStorage, renders Topic Rail + 3 Topic tests (including shared Budget)
        fireEvent.click(screen.getByTestId('ca-view-toggle-topic'));
        await waitFor(() => {
            expect(screen.getByTestId('ca-topic-rail')).toBeTruthy();
            expect(screen.getByTestId('ca-view-toggle-topic').getAttribute('aria-pressed')).toBe('true');
        });
        expect(screen.getByTestId('ca-topic-rail').className).not.toContain('touch-pan-x');
        expect(screen.getByTestId('mock-test-card-t-schemes')).toBeTruthy();
        expect(screen.getByTestId('mock-test-card-s-budget')).toBeTruthy();
        expect(screen.getByTestId('mock-test-card-t-sports')).toBeTruthy();
        expect(screen.queryByTestId('mock-test-card-m-nov')).toBeNull();
        expect(window.localStorage.getItem(`mindflow_ca_view_v1_${IPF_SERIES_ID}`)).toContain(
            '"view":"topic"'
        );

        // Shared Budget completion reflects automatically in Topic-Wise Progress: 1/3!
        expect(screen.getByTestId('series-tests-heading').textContent).toContain('(1/3)');

        // 4. Tap Sports topic box -> shows only Sports test
        fireEvent.click(screen.getByTestId('ca-topic-box-sports'));
        await waitFor(() => {
            expect(screen.getByTestId('mock-test-card-t-sports')).toBeTruthy();
            expect(screen.queryByTestId('mock-test-card-t-schemes')).toBeNull();
        });
        fireEvent.click(screen.getByTestId('ca-topic-clear-btn'));

        // 5. SeriesViewSettingsSheet stays synced and can switch back to Month-Wise
        fireEvent.click(screen.getByTestId('series-view-settings-btn'));
        await waitFor(() => {
            expect(screen.getByTestId('series-view-settings-sheet')).toBeTruthy();
            expect(screen.getByTestId('sheet-ca-view-toggle-topic').getAttribute('aria-pressed')).toBe('true');
        });
        fireEvent.click(screen.getByTestId('sheet-ca-view-toggle-month'));
        await waitFor(() => {
            expect(screen.getByTestId('ca-month-rail')).toBeTruthy();
            expect(screen.getByTestId('sheet-ca-view-toggle-month').getAttribute('aria-pressed')).toBe('true');
        });
        fireEvent.click(screen.getByTestId('series-settings-close-btn'));

        // 6. Searching a topic-only keyword ("Athletics") while in Month-Wise offers 1-tap switch to Topic-Wise
        fireEvent.click(screen.getByTestId('series-search-toggle-btn'));
        fireEvent.change(screen.getByTestId('series-tests-search-input'), {
            target: { value: 'Athletics' },
        });
        await waitFor(() => {
            expect(screen.getByRole('button', { name: /View 1 in Topic-Wise/i })).toBeTruthy();
        });
        fireEvent.click(screen.getByRole('button', { name: /View 1 in Topic-Wise/i }));
        await waitFor(() => {
            expect(screen.getByTestId('mock-test-card-t-sports')).toBeTruthy();
        });
    });
});
