import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';

const rpcMock = vi.fn();
const fromMock = vi.fn();
const getSessionMock = vi.fn(async () => ({
    data: { session: { user: { id: 'user-sec-1' } } },
}));

vi.mock('@/lib/supabase', () => ({
    supabase: {
        rpc: (...args: any[]) => rpcMock(...args),
        from: (...args: any[]) => fromMock(...args),
        auth: {
            getSession: () => getSessionMock(),
        },
    },
}));

vi.mock('@/features/auth', () => ({
    useAuth: () => ({
        user: { id: 'user-sec-1' },
        profile: { id: 'user-sec-1', role: 'student' },
        isAdmin: false,
    }),
}));

vi.mock('@/lib/db', () => {
    const store = new Map<string, any>();
    return {
        db: {
            getCacheEntry: vi.fn(async (key: string) => store.get(key) ?? null),
            setCacheEntry: vi.fn(async (key: string, data: any) => {
                store.set(key, { data });
            }),
            deleteCacheEntriesByPrefix: vi.fn(async (prefixes: string[]) => {
                for (const key of Array.from(store.keys())) {
                    if (prefixes.some((p) => key.startsWith(p))) {
                        store.delete(key);
                    }
                }
            }),
            saveActiveSession: vi.fn(async () => {}),
            getActiveSession: vi.fn(async () => null),
            clearActiveSession: vi.fn(async () => {}),
            getAllBookmarks: vi.fn(async () => []),
        },
        getChatConversations: vi.fn(async () => []),
        getChatMessages: vi.fn(async () => []),
    };
});

import {
    clearPreparedMockTestsCache,
    computePreparedMockScore,
    fetchPreparedMockTestQuestions,
    getCachedPreparedMockAttemptByIdSnapshot,
    getCachedPreparedTestQuestionsSnapshot,
    submitPreparedMockAttempt,
} from '../api/mockTestsApi';
import { useSyncStore } from '@/features/quiz/stores/useSyncStore';
import { syncService } from '@/lib/syncService';
import { useAntiCheat } from '@/features/quiz/hooks/useAntiCheat';
import { UnifiedResultHubView } from '../components/UnifiedResultHubView';

const TEST_ID = '11111111-1111-4111-8111-111111111111';
const ATTEMPT_ID = '22222222-2222-4222-8222-222222222222';
const Q1_ID = '33333333-3333-4333-8333-333333333331';
const Q2_ID = '33333333-3333-4333-8333-333333333332';

describe('v1.0.386.9.7.6 Batch C — Exam Security, Server Scoring & Telemetry', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        clearPreparedMockTestsCache();
        useSyncStore.getState().clearQueue();
        localStorage.clear();
        Object.defineProperty(navigator, 'onLine', {
            configurable: true,
            value: true,
        });
    });

    it('SEC-01: keeps stripped active-mock questions isolated from full solution cache', async () => {
        rpcMock.mockResolvedValueOnce({
            data: [
                {
                    id: Q1_ID,
                    question: 'Capital of Bihar?',
                    options: ['Patna', 'Gaya', 'Nalanda', 'Darbhanga'],
                    subject: 'Geography',
                    topic: 'Bihar',
                },
            ],
            error: null,
        });

        const activeQuestions = await fetchPreparedMockTestQuestions(TEST_ID, [Q1_ID], {
            attemptId: ATTEMPT_ID,
            attemptMode: 'mock',
            requireSolutions: false,
        });

        expect(rpcMock).toHaveBeenCalledWith(DB_RPCS.GET_EXAM_QUESTIONS_FOR_ATTEMPT, {
            p_test_id: TEST_ID,
            p_attempt_id: ATTEMPT_ID,
        });
        expect(activeQuestions).toHaveLength(1);
        expect(activeQuestions[0].correct).toBe('');
        expect(fromMock).not.toHaveBeenCalled();

        // Active-mock snapshot works offline when requireSolutions=false
        expect(
            getCachedPreparedTestQuestionsSnapshot(TEST_ID, [Q1_ID], { requireSolutions: false })
        ).toHaveLength(1);

        // Solution cache MUST NOT return stripped active-mock rows
        expect(
            getCachedPreparedTestQuestionsSnapshot(TEST_ID, [Q1_ID], { requireSolutions: true })
        ).toBeNull();

        // Fetching solutions hits GET_EXAM_SOLUTIONS_FOR_ATTEMPT
        rpcMock.mockResolvedValueOnce({
            data: [
                {
                    id: Q1_ID,
                    question: 'Capital of Bihar?',
                    options: ['Patna', 'Gaya', 'Nalanda', 'Darbhanga'],
                    correct: 'Patna',
                    explanation: { summary: 'Patna is the capital of Bihar.' },
                    subject: 'Geography',
                    topic: 'Bihar',
                },
            ],
            error: null,
        });

        const solutions = await fetchPreparedMockTestQuestions(TEST_ID, [Q1_ID], {
            attemptId: ATTEMPT_ID,
            attemptMode: 'mock',
            requireSolutions: true,
        });
        expect(rpcMock).toHaveBeenCalledWith(DB_RPCS.GET_EXAM_SOLUTIONS_FOR_ATTEMPT, {
            p_test_id: TEST_ID,
            p_attempt_id: ATTEMPT_ID,
        });
        expect(solutions[0].correct).toBe('Patna');
        expect(
            getCachedPreparedTestQuestionsSnapshot(TEST_ID, [Q1_ID], { requireSolutions: true })?.[0]
                .correct
        ).toBe('Patna');
    });

    it('SEC-01: fails closed on server lock / entitlement RPC errors (never falls back to table SELECT)', async () => {
        rpcMock.mockResolvedValueOnce({
            data: null,
            error: { message: 'Solutions are locked until you submit your mock test' },
        });

        await expect(
            fetchPreparedMockTestQuestions(TEST_ID, [Q1_ID], {
                attemptId: ATTEMPT_ID,
                requireSolutions: true,
            })
        ).rejects.toMatchObject({
            message: 'Solutions are locked until you submit your mock test',
        });

        expect(fromMock).not.toHaveBeenCalled();
    });

    it('SEC-02: submits via submit_mock_test_attempt RPC and uses server-authoritative score', async () => {
        rpcMock.mockResolvedValueOnce({
            data: {
                id: ATTEMPT_ID,
                test_id: TEST_ID,
                user_id: 'user-sec-1',
                status: 'completed',
                attempt_mode: 'mock',
                score: 0.67,
                accuracy: 50,
                is_qualified: true,
                correct_count: 1,
                wrong_count: 1,
                unanswered_count: 0,
                time_taken_seconds: 42,
                end_time: '2026-12-24T03:00:00.000Z',
                integrity_flagged: false,
                tab_switch_count: 2,
                idempotent: false,
            },
            error: null,
        });

        const res = await submitPreparedMockAttempt({
            state: {
                attemptId: ATTEMPT_ID,
                testId: TEST_ID,
                userId: 'user-sec-1',
                status: 'in_progress',
                attemptMode: 'mock',
                startedAt: '2026-12-24T02:59:00.000Z',
                updatedAt: '2026-12-24T02:59:42.000Z',
                totalDurationSeconds: 300,
                remainingSeconds: 258,
                elapsedSeconds: 42,
                currentIndex: 1,
                answers: {
                    [Q1_ID]: 'Patna',
                    [Q2_ID]: 'Wrong',
                    __cbt_meta: 'ignored' as any,
                },
                markedForReview: [],
                visitedQuestionIds: [Q1_ID, Q2_ID],
                timeSpentByQuestion: { [Q1_ID]: 20, [Q2_ID]: 22 },
                remotePersisted: true,
            },
            test: {
                id: TEST_ID,
                name: 'Mock 1',
                total_marks: 2,
                negative_marks: 0.33,
                passing_marks: 1,
                question_ids: [Q1_ID, Q2_ID],
            },
            questions: [
                {
                    id: Q1_ID,
                    question: 'Q1',
                    options: ['Patna', 'Gaya'],
                    correct: '',
                    explanation: {},
                } as any,
                {
                    id: Q2_ID,
                    question: 'Q2',
                    options: ['Right', 'Wrong'],
                    correct: '',
                    explanation: {},
                } as any,
            ],
            tabSwitchCount: 2,
        });

        expect(rpcMock).toHaveBeenCalledWith(DB_RPCS.SUBMIT_MOCK_TEST_ATTEMPT, {
            p_attempt_id: ATTEMPT_ID,
            p_answers: { [Q1_ID]: 'Patna', [Q2_ID]: 'Wrong' },
            p_question_times: { [Q1_ID]: 20, [Q2_ID]: 22 },
            p_test_id: TEST_ID,
            p_attempt_mode: 'mock',
            p_selected_language_track: null,
            p_client_elapsed_seconds: 42,
            p_started_at: '2026-12-24T02:59:00.000Z',
            p_tab_switch_count: 2,
        });
        expect(res.remoteSynced).toBe(true);
        expect(res.attempt.score).toBe(0.67);
        expect(res.attempt.accuracy).toBe(50);
        expect(res.summary.score).toBe(0.67);
        expect(fromMock).not.toHaveBeenCalledWith(DB_TABLES.MOCK.ATTEMPTS);
    });

    it('SEC-02: queues offline mock submit with pending_server_score and replays via RPC on reconnect', async () => {
        Object.defineProperty(navigator, 'onLine', {
            configurable: true,
            value: false,
        });

        const offlineRes = await submitPreparedMockAttempt({
            state: {
                attemptId: ATTEMPT_ID,
                testId: TEST_ID,
                userId: 'user-sec-1',
                status: 'in_progress',
                attemptMode: 'mock',
                startedAt: '2026-12-24T02:59:00.000Z',
                updatedAt: '2026-12-24T02:59:30.000Z',
                totalDurationSeconds: 300,
                remainingSeconds: 270,
                elapsedSeconds: 30,
                currentIndex: 0,
                answers: { [Q1_ID]: 'Patna' },
                markedForReview: [],
                visitedQuestionIds: [Q1_ID],
                timeSpentByQuestion: { [Q1_ID]: 30 },
                remotePersisted: false,
            },
            test: {
                id: TEST_ID,
                name: 'Offline Mock',
                total_marks: 1,
                negative_marks: 0,
                passing_marks: 0,
                question_ids: [Q1_ID],
            },
            questions: [
                { id: Q1_ID, question: 'Q1', options: ['Patna'], correct: '', explanation: {} } as any,
            ],
            tabSwitchCount: 1,
        });

        expect(offlineRes.remoteSynced).toBe(false);
        expect(getCachedPreparedMockAttemptByIdSnapshot(ATTEMPT_ID)?.pending_server_score).toBe(true);
        expect(useSyncStore.getState().queue).toHaveLength(1);
        expect(useSyncStore.getState().queue[0].type).toBe('mock_test_attempt_submit');

        // Reconnect and replay via syncService
        Object.defineProperty(navigator, 'onLine', {
            configurable: true,
            value: true,
        });
        rpcMock.mockResolvedValueOnce({
            data: {
                id: ATTEMPT_ID,
                test_id: TEST_ID,
                user_id: 'user-sec-1',
                status: 'completed',
                attempt_mode: 'mock',
                score: 1,
                accuracy: 100,
                is_qualified: true,
                time_taken_seconds: 30,
                end_time: '2026-12-24T03:01:00.000Z',
                integrity_flagged: false,
                tab_switch_count: 1,
            },
            error: null,
        });

        await syncService.processEventQueue('user-sec-1');

        expect(rpcMock).toHaveBeenCalledWith(DB_RPCS.SUBMIT_MOCK_TEST_ATTEMPT, {
            p_attempt_id: ATTEMPT_ID,
            p_answers: { [Q1_ID]: 'Patna' },
            p_question_times: { [Q1_ID]: 30 },
            p_test_id: TEST_ID,
            p_attempt_mode: 'mock',
            p_selected_language_track: null,
            p_client_elapsed_seconds: 30,
            p_started_at: '2026-12-24T02:59:00.000Z',
            p_tab_switch_count: 1,
        });
        expect(useSyncStore.getState().queue).toHaveLength(0);
        const updatedDetail = getCachedPreparedMockAttemptByIdSnapshot(ATTEMPT_ID);
        expect(updatedDetail?.pending_server_score).toBe(false);
        expect(updatedDetail?.score).toBe(1);
        expect(updatedDetail?.accuracy).toBe(100);
    });

    it('SEC-02: reconciles Result Hub Hero with server-authoritative score and uses case-insensitive scoring', () => {
        const calc = computePreparedMockScore({
            questions: [
                { id: Q1_ID, question: 'Q1', options: ['patna', 'gaya'], correct: 'Patna', explanation: {} } as any,
            ],
            answers: { [Q1_ID]: '  patna ' },
            totalMarks: 1,
            negativeMarks: 0.33,
            passingMarks: 0,
        });
        expect(calc.score).toBe(1);
        expect(calc.accuracy).toBe(100);

        render(
            <MemoryRouter>
                <UnifiedResultHubView
                    title="69th BPSC Prelims"
                    questions={[
                        {
                            id: Q1_ID,
                            question: 'Q1',
                            options: ['A', 'B'],
                            correct: 'B',
                            explanation: {},
                        } as any,
                    ]}
                    userAnswers={{ [Q1_ID]: 'A' }}
                    timeSpentSecondsByQId={{ [Q1_ID]: 15 }}
                    totalTimeSeconds={95}
                    totalMarks={150}
                    negativeMarks={0.33}
                    passingMarks={0}
                    showLeaderboard={false}
                    attemptId={ATTEMPT_ID}
                    attemptMode="mock"
                    serverScore={-0.66}
                    serverAccuracy={0}
                    serverIsQualified={true}
                    onBack={() => {}}
                    onReattempt={() => {}}
                    onOpenSolution={() => {}}
                />
            </MemoryRouter>
        );

        expect(screen.getByText('-0.66')).toBeTruthy();
        expect(screen.getByTestId('server-scored-note')).toBeTruthy();
    });

    it('SEC-03: useAntiCheat telemetryOnly debounces simultaneous visibilitychange + blur without alerts', () => {
        const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
        const onViolation = vi.fn();
        const onMax = vi.fn();

        const { result } = renderHook(() =>
            useAntiCheat({
                isEnabled: true,
                maxViolations: 1,
                telemetryOnly: true,
                debounceMs: 400,
                onViolation,
                onMaxViolationsReached: onMax,
            })
        );

        act(() => {
            Object.defineProperty(document, 'hidden', { configurable: true, value: true });
            document.dispatchEvent(new Event('visibilitychange'));
            window.dispatchEvent(new Event('blur'));
        });

        expect(result.current.violations).toBe(1);
        expect(onViolation).toHaveBeenCalledTimes(1);
        expect(onMax).not.toHaveBeenCalled();
        expect(alertSpy).not.toHaveBeenCalled();

        alertSpy.mockRestore();
        Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    });
});
