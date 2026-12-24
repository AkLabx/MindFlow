import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import {
    createExamClockStore,
    ExamCountdownClock,
} from '../components/cbt/ExamCountdownClock';
import { classifyQuestionPace } from '../api/solutionsAndReports';
import {
    MOCK_TEST_QUESTIONS_STORAGE_PREFIX,
    MAX_CACHED_QUESTION_BANKS,
    purgeLockedTestQuestionPayload,
    touchMockQuestionsCacheLru,
} from '../api/mockCacheAndSync';
import { hasAdminRole } from '@/utils/user';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { TestLeaderboardCard } from '../components/TestLeaderboardCard';
import { MockOnboardingOverlay } from '../components/MockOnboardingOverlay';

vi.mock('@/lib/db', () => {
    const cache = new Map<string, { key: string; data: any; updatedAt: number }>();
    return {
        db: {
            getCacheEntry: vi.fn(async (key: string) => cache.get(key) ?? null),
            setCacheEntry: vi.fn(async (key: string, data: any) => {
                cache.set(key, { key, data, updatedAt: Date.now() });
            }),
            deleteCacheEntriesByPrefix: vi.fn(async (prefixes: string[]) => {
                for (const key of Array.from(cache.keys())) {
                    if (prefixes.some((p) => key.startsWith(p))) {
                        cache.delete(key);
                    }
                }
            }),
            saveActiveSession: vi.fn(async () => {}),
            getActiveSession: vi.fn(async () => null),
            clearActiveSession: vi.fn(async () => {}),
            getAllBookmarks: vi.fn(async () => []),
        },
        __testCache: cache,
    };
});

vi.mock('@/lib/supabase', () => ({
    supabase: {
        rpc: vi.fn(async () => ({
            data: [
                {
                    rank: 1,
                    user_id: 'u-top',
                    display_name: 'Aarav Verma',
                    avatar_url: null,
                    score: 142,
                    accuracy: 95,
                    time_taken_seconds: 1800,
                    completed_at: '2026-12-20T10:00:00Z',
                    is_current_user: false,
                },
                {
                    rank: 2,
                    user_id: 'u-me',
                    display_name: 'Meera Singh',
                    avatar_url: null,
                    score: 130,
                    accuracy: 88,
                    time_taken_seconds: 2100,
                    completed_at: '2026-12-20T10:05:00Z',
                    is_current_user: true,
                },
            ],
            error: null,
        })),
        from: vi.fn(() => ({
            select: vi.fn(() => ({ eq: vi.fn(async () => ({ data: [], error: null })) })),
        })),
    },
}));

describe('v1.0.386.9.7.5 Batch B — Core Performance & Structural UX', () => {
    beforeEach(() => {
        window.localStorage.clear();
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('PERF-01: ExamCountdownClock updates via external store and flips urgency at <= 300s without parent state', () => {
        const store = createExamClockStore(305);
        const formatCountdown = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

        render(
            <ExamCountdownClock
                clockStore={store}
                fallbackSeconds={305}
                formatCountdown={formatCountdown}
                variant="bpsc"
            />
        );

        const timer = screen.getByTestId('cbt-countdown-timer');
        expect(timer.textContent).toContain('5:05');
        expect(timer.className).not.toContain('animate-pulse');

        act(() => {
            store.setSeconds(299);
        });
        expect(timer.textContent).toContain('4:59');
        expect(timer.className).toContain('animate-pulse');
    });

    it('PERF-02: LRU eviction caps cached question banks and purges legacy localStorage question keys', async () => {
        window.localStorage.setItem(`${MOCK_TEST_QUESTIONS_STORAGE_PREFIX}old-test`, '{"q":[]}');
        const dbMod = (await import('@/lib/db')) as any;
        const cache: Map<string, any> = dbMod.__testCache;

        for (let i = 1; i <= MAX_CACHED_QUESTION_BANKS + 2; i += 1) {
            cache.set(`mock_test_questions_v1_t-${i}`, { key: `mock_test_questions_v1_t-${i}`, data: { questions: [] }, updatedAt: i });
            await touchMockQuestionsCacheLru(`t-${i}`);
        }

        expect(window.localStorage.getItem(`${MOCK_TEST_QUESTIONS_STORAGE_PREFIX}old-test`)).toBeNull();
        expect(cache.has('mock_test_questions_v1_t-1')).toBe(false);
        expect(cache.has('mock_test_questions_v1_t-2')).toBe(false);
        expect(cache.has(`mock_test_questions_v1_t-${MAX_CACHED_QUESTION_BANKS + 2}`)).toBe(true);

        purgeLockedTestQuestionPayload(`t-${MAX_CACHED_QUESTION_BANKS + 2}`);
    });

    it('UX-06: MockOnboardingOverlay shows Resume Paused Mock banner and invokes onResumePaused', () => {
        const onResumePaused = vi.fn();
        render(
            <MockOnboardingOverlay
                isOpen={true}
                test={{
                    id: 't-resume-1',
                    name: 'BPSC Mock #1',
                    duration_minutes: 60,
                    total_marks: 100,
                    question_count: 50,
                    attempt_mode: 'mock_only',
                }}
                isQuestionsReady={true}
                pausedAttemptBanner={{
                    mode: 'mock',
                    answeredCount: 12,
                    totalQuestions: 50,
                    remainingLabel: '45:10',
                }}
                onResumePaused={onResumePaused}
                onStart={vi.fn()}
                onCancel={vi.fn()}
            />
        );

        expect(screen.getByTestId('mock-onboarding-resume-banner').textContent).toContain('12/50 answered');
        expect(screen.getByTestId('mock-onboarding-resume-banner').textContent).toContain('45:10 left');
        fireEvent.click(screen.getByTestId('mock-onboarding-resume-btn'));
        expect(onResumePaused).toHaveBeenCalledTimes(1);
    });

    it('UX-20: classifyQuestionPace returns unmeasured when untimed or peer avg missing', () => {
        expect(
            classifyQuestionPace({
                selectedAnswer: 'Wrong',
                correctAnswer: 'Right',
                userSeconds: null,
                avgSeconds: 20,
            })
        ).toBe('unmeasured');
        expect(
            classifyQuestionPace({
                selectedAnswer: 'Right',
                correctAnswer: 'Right',
                userSeconds: 0,
                avgSeconds: 20,
            })
        ).toBe('unmeasured');
        expect(
            classifyQuestionPace({
                selectedAnswer: 'Right',
                correctAnswer: 'Right',
                userSeconds: 12,
                avgSeconds: null,
            })
        ).toBe('unmeasured');
        expect(
            classifyQuestionPace({
                selectedAnswer: '',
                correctAnswer: 'Right',
                userSeconds: null,
                avgSeconds: 20,
            })
        ).toBe('unattempted');
    });

    it('UX-25: TestLeaderboardCard displays pinned Your Rank strip, percentile, initials fallback & Refresh', async () => {
        render(
            <TestLeaderboardCard
                tests={[{ id: 'lb-test-1', name: 'Mock 1', total_marks: 150 }]}
                fixedTestId="lb-test-1"
            />
        );

        const rankStrip = await screen.findByTestId('leaderboard-your-rank-strip');
        expect(rankStrip.textContent).toContain('Your Rank');
        expect(rankStrip.textContent).toContain('#2');
        expect(rankStrip.textContent).toContain('Top 100% of 2');
        expect(screen.getByTestId('leaderboard-refresh-btn')).toBeTruthy();
        expect(screen.getAllByText('AV').length).toBeGreaterThanOrEqual(1);
        expect(screen.getAllByText('MS').length).toBeGreaterThanOrEqual(1);
    });

    it('UX-26: hasAdminRole unifies admin/super_admin checks and fetchWithTimeout short-circuits offline', async () => {
        expect(hasAdminRole(false, { role: 'super_admin' })).toBe(true);
        expect(hasAdminRole(false, { role: 'admin' })).toBe(true);
        expect(hasAdminRole(true, { role: 'student' })).toBe(true);
        expect(hasAdminRole(false, { role: 'student' })).toBe(false);
        expect(hasAdminRole(undefined, null)).toBe(false);

        const originalOnline = navigator.onLine;
        const fetchSpy = vi.spyOn(globalThis, 'fetch');
        Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
        try {
            await expect(fetchWithTimeout('https://example.com/api')).rejects.toThrow('Failed to fetch');
            expect(fetchSpy).not.toHaveBeenCalled();
        } finally {
            Object.defineProperty(navigator, 'onLine', { value: originalOnline, configurable: true });
        }
    });
});
