/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import { ROUTES } from '@/config/routes';
import {
    buildExpertMockTrackBuckets,
    detectExpertMockTrack,
} from '../utils/expertMockTracks';
import { clearPreparedMockTestsCache } from '../api/mockTestsApi';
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
        user: { id: 'tre4-user-1', email: 'tre4@mindflow.app' },
        profile: {
            id: 'tre4-user-1',
            role: authState.role,
            student_id: 'MIND-TRE401',
            full_name: 'TRE 4 Student',
        },
        isAdmin: authState.isAdmin,
        loading: false,
    }),
}));

vi.mock('@/lib/haptics', () => ({ triggerHaptic: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ telemetry: { emit: vi.fn() } }));
vi.mock('../components/CourseCheckoutDialog', () => ({ CourseCheckoutDialog: () => null }));

const TRE4_SERIES_ID = '99999999-4444-4444-4444-999999999999';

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

describe('v1.0.386.9.7 BPSC TRE 4.0 Expert Mock track classifier & horizontal square-box rail', () => {
    beforeEach(() => {
        cleanup();
        vi.clearAllMocks();
        window.localStorage.clear();
        clearPreparedMockTestsCache();
        authState.isAdmin = false;
        authState.role = 'student';
    });

    it('detects all 6 sectional tracks without misfiring on generic mocks', () => {
        expect(detectExpertMockTrack({ name: 'BPSC TRE 4 • Daily RC Practice — Day 01 (14 Dec)' })).toBe('rc');
        expect(detectExpertMockTrack({ name: 'BPSC TRE 4 • Lit Day 01 (22 Dec)' })).toBe('lit');
        expect(detectExpertMockTrack({ name: 'BPSC TRE 4 • Grammar Day 02 (23 Dec)' })).toBe('grammar');
        expect(detectExpertMockTrack({ name: 'BPSC TRE 4 • GS Day 03 (24 Dec)' })).toBe('gs');
        expect(detectExpertMockTrack({ name: 'BPSC TRE 4 • Science Day 04 (25 Dec)' })).toBe('science');
        expect(detectExpertMockTrack({ name: 'BPSC TRE 4 • Math Day 05 (26 Dec)' })).toBe('math');
        expect(detectExpertMockTrack({ name: 'BPSC TRE 4 • Full 120-Mark Mock #1' })).toBe('full_mock');

        // Must NOT misfire on unrelated mock names (e.g. "March", "Search", "Source", generic grand mocks)
        expect(detectExpertMockTrack({ name: 'SSC CGL Grand Expert Mock #2' })).toBeNull();
        expect(detectExpertMockTrack({ name: 'March Current Affairs Compilation' })).toBeNull();
        expect(detectExpertMockTrack({ name: '01. PIB All Out', description: 'EduTeria 18 Months CA' })).toBeNull();
    });

    it('hides the rail when fewer than 2 distinct tracks are present and includes Other bucket when mixed', () => {
        const single = buildExpertMockTrackBuckets([
            { name: 'SSC CGL Grand Expert Mock #1' },
            { name: 'SSC CGL Grand Expert Mock #2' },
        ]);
        expect(single.showRail).toBe(false);
        expect(single.buckets).toEqual([]);

        const oneTrackOnly = buildExpertMockTrackBuckets([
            { name: 'BPSC TRE 4 • Daily RC Practice — Day 01 (14 Dec)' },
            { name: 'BPSC TRE 4 • Daily RC Practice — Day 02 (15 Dec)' },
        ]);
        expect(oneTrackOnly.showRail).toBe(false);

        const mixed = buildExpertMockTrackBuckets([
            { name: 'BPSC TRE 4 • Daily RC Practice — Day 01 (14 Dec)' },
            { name: 'BPSC TRE 4 • Math Day 01 (22 Dec)' },
            { name: 'Bonus Orientation Diagnostic Set' },
        ]);
        expect(mixed.showRail).toBe(true);
        expect(mixed.buckets.map((b) => [b.id, b.count])).toEqual([
            ['all', 3],
            ['rc', 1],
            ['math', 1],
            ['other', 1],
        ]);
    });

    it('renders horizontal square-box track rail under Expert Mocks with data-h-rail arbitration, live filtering, and search recovery', async () => {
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

        const liveTests = [
            {
                id: 'rc-1',
                series_id: TRE4_SERIES_ID,
                name: 'BPSC TRE 4 • Daily RC Practice — Day 01 (14 Dec)',
                description: 'Moral Fable & Folktale',
                test_type: 'MOCK',
                attempt_mode: 'both',
                learning_timer_mode: 'untimed',
                display_order: 1,
                duration_minutes: 48,
                total_marks: 6,
                passing_marks: 3,
                negative_marks: 0,
                question_ids: ['q1', 'q2'],
                is_published: true,
                is_free_demo: true,
                release_date: '2020-01-01T00:00:00+05:30',
            },
            {
                id: 'lit-1',
                series_id: TRE4_SERIES_ID,
                name: 'BPSC TRE 4 • Lit Day 01 (22 Dec)',
                description: '01. Old English (Anglo-Saxon) • Beowulf & Germanic Heroic Epic',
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
                release_date: '2020-01-02T00:00:00+05:30',
            },
        ];

        const upcomingTests = [
            {
                id: 'gram-1',
                series_id: TRE4_SERIES_ID,
                name: 'BPSC TRE 4 • Grammar Day 01 (22 Dec)',
                description: '01. Parts of Speech & W&M Class • Nouns, Pronouns & Case Usage',
                test_type: 'MOCK',
                attempt_mode: 'both',
                learning_timer_mode: 'untimed',
                learning_question_time_seconds: null,
                display_order: 201,
                duration_minutes: 10,
                total_marks: 10,
                passing_marks: 4,
                negative_marks: 0,
                question_count: 10,
                is_free_demo: true,
                release_date: '2099-12-22T00:00:00+05:30',
                expiry_date: null,
                shift_slot: null,
                shift_timing: null,
            },
            {
                id: 'math-1',
                series_id: TRE4_SERIES_ID,
                name: 'BPSC TRE 4 • Math Day 01 (22 Dec)',
                description: '01. Number System • Simplification & BODMAS',
                test_type: 'MOCK',
                attempt_mode: 'both',
                learning_timer_mode: 'untimed',
                learning_question_time_seconds: null,
                display_order: 501,
                duration_minutes: 15,
                total_marks: 10,
                passing_marks: 4,
                negative_marks: 0,
                question_count: 10,
                is_free_demo: true,
                release_date: '2099-12-22T00:00:00+05:30',
                expiry_date: null,
                shift_slot: null,
                shift_timing: null,
            },
        ];

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.SERIES) return createChain({ data: seriesPayload, error: null });
            if (table === DB_TABLES.MOCK.TESTS) return createChain({ data: liveTests, error: null });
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
            expect(screen.getByTestId('expert-mock-track-rail')).toBeTruthy();
        });

        // Empty PYP Papers tab is hidden when count is 0 (Task 1)
        expect(screen.queryByRole('tab', { name: /PYQ Papers/i })).toBeNull();

        const rail = screen.getByTestId('expert-mock-track-rail');
        // Ensures nested horizontal swipe arbitration with SwipeableTabViewport (DEC-0034)
        expect(rail.getAttribute('data-h-rail')).toBe('true');
        expect(rail.className).toContain('mf-h-rail');

        // Square-box buttons exist for All + matched tracks with accurate counts (live + upcoming)
        expect(screen.getByTestId('expert-track-count-all').textContent).toBe('4');
        expect(screen.getByTestId('expert-track-count-rc').textContent).toBe('1');
        expect(screen.getByTestId('expert-track-count-lit').textContent).toBe('1');
        expect(screen.getByTestId('expert-track-count-grammar').textContent).toBe('1');
        expect(screen.getByTestId('expert-track-count-math').textContent).toBe('1');

        // Tap Math square box -> filters strictly to Math tests (and upcoming card remains locked for students)
        const mathBtn = within(rail).getByTestId('expert-track-box-math');
        fireEvent.click(mathBtn);
        expect(mathBtn.getAttribute('aria-pressed')).toBe('true');
        expect(screen.getByTestId('mock-test-card-math-1')).toBeTruthy();
        expect(screen.queryByTestId('mock-test-card-lit-1')).toBeNull();
        expect(screen.queryByTestId('mock-test-card-rc-1')).toBeNull();
        expect(screen.getByTestId('mock-test-upcoming-cta-math-1').hasAttribute('disabled')).toBe(true);

        // Search "Beowulf" while Math is selected -> empty state offers 1-tap "Show All Tracks (1)" recovery
        fireEvent.click(screen.getByTestId('series-search-toggle-btn'));
        const searchInput = screen.getByTestId('series-tests-search-input');
        fireEvent.change(searchInput, { target: { value: 'Beowulf' } });

        await waitFor(() => {
            expect(screen.getByRole('button', { name: 'Show All Tracks (1)' })).toBeTruthy();
            expect(screen.getByTestId('expert-track-count-lit').textContent).toBe('1');
            expect(screen.getByTestId('expert-track-count-math').textContent).toBe('0');
        });

        fireEvent.click(screen.getByRole('button', { name: 'Show All Tracks (1)' }));
        await waitFor(() => {
            expect(screen.getByTestId('mock-test-card-lit-1')).toBeTruthy();
            expect(screen.getByTestId('expert-track-box-all').getAttribute('aria-pressed')).toBe('true');
        });
    });
});
