/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import { ROUTES } from '@/config/routes';
import { clearPreparedMockTestsCache } from '../api/mockTestsApi';
import { MockTestListCard } from '../components/MockTestListCard';
import { TestsListPage } from '../pages/TestsListPage';

const { fromMock, rpcMock, getCacheEntryMock, setCacheEntryMock, telemetryEmitMock } = vi.hoisted(
    () => ({
        fromMock: vi.fn(),
        rpcMock: vi.fn(),
        getCacheEntryMock: vi.fn().mockResolvedValue(null),
        setCacheEntryMock: vi.fn().mockResolvedValue(undefined),
        telemetryEmitMock: vi.fn(),
    })
);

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
        user: { id: 'tre4-mode-user', email: 'learner@mindflow.app' },
        profile: {
            id: 'tre4-mode-user',
            role: 'student',
            student_id: 'MIND-TRE412',
            full_name: 'TRE 4 Learner',
        },
        isAdmin: false,
        loading: false,
    }),
}));

vi.mock('@/lib/haptics', () => ({ triggerHaptic: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ telemetry: { emit: telemetryEmitMock } }));
vi.mock('../components/CourseCheckoutDialog', () => ({ CourseCheckoutDialog: () => null }));

const TRE4_SERIES_ID = '577f6437-cdb6-4f78-a405-dfac02186d02';

const UNLOCKED_ACCESS = {
    unlocked: true,
    reason: 'free_series' as const,
    isPaidSeries: false,
    isFreeDemo: false,
    hasActiveEntitlement: false,
    priceInr: 0,
    mrpInr: null,
    validityDays: 365,
    validUntil: null,
    freeDemoCount: 0,
};

const LocationDisplay: React.FC = () => {
    const location = useLocation();
    return (
        <div data-testid="location-display">
            {location.pathname}
            {location.search}|{JSON.stringify(location.state ?? null)}
        </div>
    );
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

describe('v1.0.393.12 series-wide Mock Mode default & Settings mode switch', () => {
    beforeEach(() => {
        cleanup();
        vi.clearAllMocks();
        vi.useFakeTimers({ shouldAdvanceTime: true });
        vi.setSystemTime(new Date('2026-12-29T18:15:00+05:30'));
        window.localStorage.clear();
        clearPreparedMockTestsCache();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('MockTestListCard isolates Mock vs Learning status, hides Switch Mode, and passes explicit attemptMode', async () => {
        const mathTest = {
            id: 'math-d6',
            name: 'BPSC TRE 4 • Math Day 06 (29 Dec)',
            test_type: 'MOCK',
            attempt_mode: 'both',
            learning_timer_mode: 'per_question',
            learning_question_time_seconds: 120,
            duration_minutes: 15,
            total_marks: 10,
            question_ids: ['q1', 'q2'],
        };

        // Locked to Mock Mode: completed Mock overrides paused Learning attempt
        const { unmount } = render(
            <MemoryRouter initialEntries={[ROUTES.TEST_SERIES.SERIES(TRE4_SERIES_ID)]}>
                <Routes>
                    <Route
                        path="*"
                        element={
                            <>
                                <MockTestListCard
                                    test={mathTest}
                                    access={UNLOCKED_ACCESS}
                                    isInProgress={false}
                                    inProgressAttemptId="att-learn-ip"
                                    completedAttemptId="att-mock-done"
                                    mockInProgressAttemptId={null}
                                    instantInProgressAttemptId="att-learn-ip"
                                    mockCompletedAttemptId="att-mock-done"
                                    instantCompletedAttemptId={null}
                                    lockedAttemptMode="mock"
                                    bestScore={6}
                                    returnTo={ROUTES.TEST_SERIES.SERIES(TRE4_SERIES_ID)}
                                />
                                <LocationDisplay />
                            </>
                        }
                    />
                </Routes>
            </MemoryRouter>
        );

        expect(screen.queryByText('Learning Paused')).toBeNull();
        expect(screen.queryByTestId('mock-test-switch-mode-math-d6')).toBeNull();
        expect(screen.queryByTestId('mock-test-learning-timer-math-d6')).toBeNull();
        expect(screen.getByText('Best: 6/10')).toBeTruthy();
        expect(screen.getByText('15m')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: /View Result/i }));
        await waitFor(() => {
            expect(screen.getByTestId('location-display').textContent).toContain(
                ROUTES.TEST_SERIES.RESULT('math-d6', 'att-mock-done')
            );
        });
        unmount();

        // Locked to Learning Mode: paused Learning surfaces cleanly without Mock duration or Switch Mode
        render(
            <MemoryRouter initialEntries={[ROUTES.TEST_SERIES.SERIES(TRE4_SERIES_ID)]}>
                <Routes>
                    <Route
                        path="*"
                        element={
                            <>
                                <MockTestListCard
                                    test={mathTest}
                                    access={UNLOCKED_ACCESS}
                                    isInProgress={true}
                                    inProgressAttemptId="att-learn-ip"
                                    completedAttemptId="att-mock-done"
                                    mockInProgressAttemptId={null}
                                    instantInProgressAttemptId="att-learn-ip"
                                    mockCompletedAttemptId="att-mock-done"
                                    instantCompletedAttemptId={null}
                                    lockedAttemptMode="instant"
                                    bestScore={null}
                                    returnTo={ROUTES.TEST_SERIES.SERIES(TRE4_SERIES_ID)}
                                />
                                <LocationDisplay />
                            </>
                        }
                    />
                </Routes>
            </MemoryRouter>
        );

        expect(screen.getByText('Learning Paused')).toBeTruthy();
        expect(screen.queryByText('Mock Paused')).toBeNull();
        expect(screen.queryByText('Best: 6/10')).toBeNull();
        expect(screen.queryByText('15m')).toBeNull();
        expect(screen.getByTestId('mock-test-learning-timer-math-d6').textContent).toContain('2m / Q');
        expect(screen.queryByTestId('mock-test-switch-mode-math-d6')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: /Resume Test/i }));
        await waitFor(() => {
            expect(screen.getByTestId('location-display').textContent).toContain(
                '"resumeAttemptId":"att-learn-ip","attemptMode":"instant"'
            );
        });
    });

    it('TestsListPage defaults BPSC TRE 4.0 to Mock Mode and switches all test cards & progress together via Settings', async () => {
        const seriesPayload = {
            id: TRE4_SERIES_ID,
            name: 'BPSC TRE 4.0 English',
            series_type: 'MOCK',
            course_type: 'mock_series',
            price_inr: 0,
            is_premium: false,
            is_published: true,
            category_id: 'cat-tre4',
            mock_categories: {
                id: 'cat-tre4',
                name: 'BPSC TRE ( Teacher Rec. Exam)',
                is_active: true,
            },
        };

        const publishedTests = [
            {
                id: 'rc-d6',
                series_id: TRE4_SERIES_ID,
                name: 'BPSC TRE 4 • Daily RC Practice — Day 06 (29 Dec)',
                test_type: 'MOCK',
                attempt_mode: 'both',
                learning_timer_mode: 'untimed',
                schedule_day: 6,
                display_order: 6,
                duration_minutes: 10,
                total_marks: 6,
                passing_marks: 2,
                negative_marks: 0,
                question_ids: ['q1', 'q2'],
                is_published: true,
                is_free_demo: true,
                release_date: '2026-12-28T18:30:00Z',
            },
            {
                id: 'math-d6',
                series_id: TRE4_SERIES_ID,
                name: 'BPSC TRE 4 • Math Day 06 (29 Dec)',
                test_type: 'MOCK',
                attempt_mode: 'both',
                learning_timer_mode: 'untimed',
                schedule_day: 6,
                display_order: 506,
                duration_minutes: 15,
                total_marks: 10,
                passing_marks: 4,
                negative_marks: 0,
                question_ids: ['q3', 'q4'],
                is_published: true,
                is_free_demo: true,
                release_date: '2026-12-28T18:30:00Z',
            },
        ];

        const attempts = [
            {
                id: 'att-math-mock-done',
                test_id: 'math-d6',
                status: 'completed',
                attempt_mode: 'mock',
                score: 6,
                accuracy: 85.7,
                time_taken_seconds: 540,
                start_time: '2026-12-29T10:00:00Z',
                end_time: '2026-12-29T10:09:00Z',
                created_at: '2026-12-29T10:00:00Z',
            },
            {
                id: 'att-math-learn-ip',
                test_id: 'math-d6',
                status: 'in_progress',
                attempt_mode: 'instant',
                score: 0,
                accuracy: 0,
                time_taken_seconds: 45,
                start_time: '2026-12-29T11:00:00Z',
                end_time: null,
                created_at: '2026-12-29T11:00:00Z',
            },
        ];

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.SERIES) return createChain({ data: seriesPayload, error: null });
            if (table === DB_TABLES.MOCK.TESTS) return createChain({ data: publishedTests, error: null });
            if (table === DB_TABLES.MOCK.ATTEMPTS) return createChain({ data: attempts, error: null });
            if (table === DB_TABLES.BILLING.ENTITLEMENTS) return createChain({ data: [], error: null });
            return createChain({ data: [], error: null });
        });
        rpcMock.mockImplementation((fn: string) => {
            if (fn === DB_RPCS.GET_SERIES_UPCOMING_TESTS_PREVIEW) {
                return Promise.resolve({ data: [], error: null });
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
            expect(screen.getByTestId('mock-test-card-math-d6')).toBeTruthy();
        });

        // Default is Mock Mode: completed Mock result shows cleanly, paused Learning is hidden, no Switch Mode button
        const mathCard = screen.getByTestId('mock-test-card-math-d6');
        expect(mathCard.textContent).toContain('Best: 6/10');
        expect(mathCard.textContent).toContain('View Result');
        expect(mathCard.textContent).not.toContain('Learning Paused');
        expect(mathCard.textContent).not.toContain('Switch Mode');
        expect(screen.getByTestId('series-tests-heading').textContent).toContain('(1/2)');
        expect(screen.getByTestId('series-progress-active-mode-badge').textContent).toBe('Mock Mode');
        expect(screen.queryByTestId('series-progress-mode-all')).toBeNull();

        // Open Settings sheet and switch ALL tests to Learning Mode at once
        fireEvent.click(screen.getByTestId('series-view-settings-btn'));
        await waitFor(() => {
            expect(screen.getByTestId('series-attempt-mode-toggle')).toBeTruthy();
            expect(screen.getByTestId('series-attempt-mode-mock').getAttribute('aria-pressed')).toBe('true');
        });

        fireEvent.click(screen.getByTestId('series-attempt-mode-instant'));
        await waitFor(() => {
            expect(screen.getByTestId('series-attempt-mode-instant').getAttribute('aria-pressed')).toBe('true');
            expect(screen.getByTestId('mock-test-card-math-d6').textContent).toContain('Learning Paused');
            expect(screen.getByTestId('mock-test-card-math-d6').textContent).toContain('Resume Test');
            expect(screen.getByTestId('mock-test-card-math-d6').textContent).not.toContain('Best: 6/10');
            expect(screen.getByTestId('mock-test-card-rc-d6').textContent).toContain('Start Test');
            expect(screen.getByTestId('mock-test-card-rc-d6').textContent).toContain('Untimed');
            expect(screen.getByTestId('series-tests-heading').textContent).toContain('(0/2)');
            expect(screen.getByTestId('series-progress-active-mode-badge').textContent).toBe('Learning Mode');
        });

        expect(
            window.localStorage.getItem(`mindflow_series_attempt_mode_v1_${TRE4_SERIES_ID}`)
        ).toBe('instant');
        expect(telemetryEmitMock).toHaveBeenCalledWith('attempt_mode_switched', {
            testId: `series:${TRE4_SERIES_ID}`,
            fromMode: 'mock',
            toMode: 'instant',
            resumedExisting: false,
        });

        // Switch back to Mock Mode
        fireEvent.click(screen.getByTestId('series-attempt-mode-mock'));
        await waitFor(() => {
            expect(screen.getByTestId('mock-test-card-math-d6').textContent).toContain('Best: 6/10');
            expect(screen.getByTestId('mock-test-card-math-d6').textContent).not.toContain('Learning Paused');
            expect(screen.getByTestId('series-tests-heading').textContent).toContain('(1/2)');
        });
    });

    it('surfaces the Settings trigger on flat dual-mode series so users can always switch Test Mode', async () => {
        const flatSeries = {
            id: 'flat-dual-series',
            name: 'Flat Dual Practice',
            series_type: 'MOCK',
            course_type: 'mock_series',
            price_inr: 0,
            is_premium: false,
            is_published: true,
            category_id: 'cat-flat',
            mock_categories: { id: 'cat-flat', name: 'Practice', is_active: true },
        };
        const flatTests = [
            {
                id: 'flat-t1',
                series_id: 'flat-dual-series',
                name: 'Practice Set 1',
                test_type: 'MOCK',
                attempt_mode: 'both',
                duration_minutes: 20,
                total_marks: 20,
                question_ids: ['q1'],
                is_published: true,
            },
        ];

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.SERIES) return createChain({ data: flatSeries, error: null });
            if (table === DB_TABLES.MOCK.TESTS) return createChain({ data: flatTests, error: null });
            return createChain({ data: [], error: null });
        });
        rpcMock.mockResolvedValue({ data: [], error: null });

        render(
            <MemoryRouter initialEntries={[ROUTES.TEST_SERIES.SERIES('flat-dual-series')]}>
                <Routes>
                    <Route path={ROUTES.TEST_SERIES.SERIES(':seriesId')} element={<TestsListPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByTestId('mock-test-card-flat-t1')).toBeTruthy();
        });
        expect(screen.getByTestId('series-view-settings-btn')).toBeTruthy();
        expect(screen.getByText('Mode: Mock Mode')).toBeTruthy();
    });
});
