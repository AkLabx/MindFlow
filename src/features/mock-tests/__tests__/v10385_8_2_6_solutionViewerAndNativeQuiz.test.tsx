/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import { ROUTES } from '@/config/routes';
import { resolveHardwareBackNavigationState, resolveHardwareBackTarget } from '@/hooks/useHardwareBackButton';
import { useSyncStore } from '@/features/quiz/stores/useSyncStore';
import { syncService } from '@/lib/syncService';
import {
    SSC_CGL_CBT_SKIN_STORAGE_KEY,
    getAvailableCbtSkinOptions,
    resolveDefaultExamCbtSkin,
    resolveExamCbtSkin,
} from '../components/cbt/types';
import { MindFlowQuizExamShell } from '../components/cbt/MindFlowQuizExamShell';
import { TestDetailPage } from '../pages/TestDetailPage';
import { PreparedMockResultPage } from '../pages/PreparedMockResultPage';
import { PreparedMockSolutionPage } from '../pages/PreparedMockSolutionPage';
import {
    SolutionAskAiCard,
    clearSessionDoubtThreads,
} from '../components/SolutionAskAiCard';
import { AdminReportsQueue } from '@/features/admin/components/AdminReportsQueue';
import {
    QUESTION_REPORT_REASONS,
    cachePreparedMockAttemptDetail,
    classifyQuestionPace,
    clearPreparedMockTestsCache,
    fetchMockTestQuestionStats,
    isQuestionOvertime,
    resolvePaceSmileyStatus,
    submitPreparedMockAttempt,
} from '../api/mockTestsApi';
import type { Question } from '@/types/models';

const {
    fromMock,
    rpcMock,
    functionsInvokeMock,
    getCacheEntryMock,
    setCacheEntryMock,
    mockUser,
    mockProfile,
    showToastMock,
} = vi.hoisted(() => ({
    fromMock: vi.fn(),
    rpcMock: vi.fn(),
    functionsInvokeMock: vi.fn(),
    getCacheEntryMock: vi.fn(),
    setCacheEntryMock: vi.fn(),
    mockUser: { id: '00000000-0000-4000-8000-000000000111', email: 'student@mindflow.app' },
    mockProfile: {
        id: '00000000-0000-4000-8000-000000000111',
        role: 'admin',
        student_id: 'MIND-826001',
        full_name: 'Student Tester',
    },
    showToastMock: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
    SUPABASE_URL: 'https://sjcfagpjstbfxuiwhlps.supabase.co',
    supabase: {
        from: fromMock,
        rpc: rpcMock,
        functions: {
            invoke: functionsInvokeMock,
        },
        auth: {
            getSession: vi.fn().mockResolvedValue({
                data: { session: { user: mockUser, access_token: 'mock-access-token' } },
                error: null,
            }),
        },
    },
}));

vi.mock('@/lib/db', () => ({
    db: {
        getCacheEntry: getCacheEntryMock,
        setCacheEntry: setCacheEntryMock,
        deleteCacheEntriesByPrefix: vi.fn().mockResolvedValue(undefined),
        clearActiveSession: vi.fn().mockResolvedValue(undefined),
        saveActiveSession: vi.fn().mockResolvedValue(undefined),
        getAllBookmarks: vi.fn().mockResolvedValue([]),
        saveBookmark: vi.fn().mockResolvedValue(undefined),
        removeBookmark: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('@/features/auth', () => ({
    useAuth: () => ({
        user: mockUser,
        profile: mockProfile,
        roles: ['admin'],
        isAdmin: true,
        loading: false,
    }),
}));

vi.mock('@/features/auth/context/AuthContext', () => ({
    useAuth: () => ({
        user: mockUser,
        profile: mockProfile,
        roles: ['admin'],
        isAdmin: true,
        loading: false,
    }),
}));

vi.mock('@/lib/haptics', () => ({
    triggerHaptic: vi.fn(),
}));

vi.mock('@/hooks/useNotification', () => ({
    useNotification: () => ({
        showToast: showToastMock,
    }),
}));

vi.mock('@/features/community/api/reportsApi', () => ({
    fetchAllReports: vi.fn().mockResolvedValue([]),
    updateReportStatus: vi.fn().mockResolvedValue(undefined),
    deleteContentByAdmin: vi.fn().mockResolvedValue(undefined),
    restoreContentByAdmin: vi.fn().mockResolvedValue(undefined),
}));

const LocationDisplay: React.FC = () => {
    const loc = useLocation();
    return (
        <div data-testid="location-display">
            {loc.pathname}::{JSON.stringify(loc.state ?? null)}
        </div>
    );
};

const TEST_UUID = '11111111-1111-4111-8111-111111111111';
const ATTEMPT_UUID = '22222222-2222-4222-8222-222222222222';
const Q1_UUID = '33333333-3333-4333-8333-333333333301';
const Q2_UUID = '33333333-3333-4333-8333-333333333302';
const Q3_UUID = '33333333-3333-4333-8333-333333333303';
const SERIES_UUID = '44444444-4444-4444-8444-444444444444';

const buildQuestions = (): Question[] => [
    {
        id: Q1_UUID,
        subject: 'Computer',
        question: 'Which unit processes instructions inside the CPU?',
        question_hi: 'सीपीयू के भीतर निर्देशों को कौन सी इकाई संसाधित करती है?',
        options: ['Control Unit & ALU', 'Hard Disk', 'Monitor', 'Plotter'],
        options_hi: ['कंट्रोल यूनिट और एएलयू', 'हार्ड डिस्क', 'मॉनिटर', 'प्लॉटर'],
        correct: 'Control Unit & ALU',
        explanation: { summary: 'ALU and Control Unit form the CPU core.' },
        tags: [],
        sourceInfo: { examName: 'SSC CGL', examYear: 2025 },
        classification: { subject: 'Computer', topic: 'Hardware' },
        properties: { difficulty: 'Easy', questionType: 'MCQ' },
    },
    {
        id: Q2_UUID,
        subject: 'Computer',
        question: 'Troubleshooting is a systematic trial-and-error workflow.',
        options: ['True', 'False', 'Never', 'Undefined'],
        correct: 'True',
        explanation: { summary: 'Troubleshooting isolates root cause step by step.' },
        tags: [],
        sourceInfo: { examName: 'SSC CGL', examYear: 2025 },
        classification: { subject: 'Computer', topic: 'Basics' },
        properties: { difficulty: 'Medium', questionType: 'MCQ' },
    },
    {
        id: Q3_UUID,
        subject: 'Reasoning',
        question: 'Shortcut to insert a note in an Excel cell?',
        options: ['Shift + F2', 'Ctrl + N', 'Alt + F4', 'F1'],
        correct: 'Shift + F2',
        explanation: { summary: 'Shift + F2 inserts or edits a cell note.' },
        tags: [],
        sourceInfo: { examName: 'SSC CGL', examYear: 2025 },
        classification: { subject: 'Reasoning', topic: 'Shortcuts' },
        properties: { difficulty: 'Easy', questionType: 'MCQ' },
    },
];

describe('v1.0.385.8.2.6 Mock Solution Page, Reattempt Mode, Peer Stats, Reports & MindFlow Native Quiz UI', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        clearPreparedMockTestsCache();
        getCacheEntryMock.mockResolvedValue(null);
        setCacheEntryMock.mockResolvedValue(undefined);
    });

    afterEach(() => {
        cleanup();
    });

    it('exposes 3 clean Mock CBT skins (bpsc_default, ssc_cgl_eduquity, ssc_cgl_tcs_ion) without redundant mindflow_quiz option', () => {
        const bpscTest = {
            id: 'bpsc-1',
            name: 'BPSC 71st Prelims GS Full Test',
            mock_series: { id: 's-1', name: 'BPSC Series', mock_categories: { name: 'BPSC' } },
        };
        const sscTest = {
            id: 'ssc-1',
            name: 'SSC CGL Tier-1 Mock 1',
            mock_series: { id: 's-2', name: 'SSC CGL 2025', mock_categories: { name: 'SSC CGL' } },
        };

        expect(resolveDefaultExamCbtSkin(bpscTest)).toBe('bpsc_default');
        expect(resolveDefaultExamCbtSkin(sscTest)).toBe('ssc_cgl_tcs_ion');

        expect(getAvailableCbtSkinOptions(bpscTest).map((o) => o.id)).toEqual(['bpsc_default']);
        expect(getAvailableCbtSkinOptions(sscTest).map((o) => o.id)).toEqual([
            'ssc_cgl_eduquity',
            'ssc_cgl_tcs_ion',
        ]);
        expect(resolveExamCbtSkin({ test: bpscTest, requestedSkin: 'mindflow_quiz' })).toBe(
            'bpsc_default'
        );
        expect(resolveExamCbtSkin({ test: sscTest, requestedSkin: 'mindflow_quiz' })).toBe(
            'ssc_cgl_tcs_ion'
        );

        const qs = buildQuestions();
        const selectOptionMock = vi.fn();
        const nextMock = vi.fn();

        render(
            <MindFlowQuizExamShell
                test={{ id: TEST_UUID, name: 'BPSC Native Test', total_marks: 150, negative_marks: 0.33 }}
                questions={qs}
                attemptState={{
                    attemptId: ATTEMPT_UUID,
                    testId: TEST_UUID,
                    userId: mockUser.id,
                    status: 'in_progress',
                    answers: { [Q1_UUID]: 'Control Unit & ALU' },
                    markedForReview: [],
                    visitedQuestionIds: [Q1_UUID],
                    currentIndex: 0,
                    totalDurationSeconds: 1800,
                    remainingSeconds: 1800,
                    elapsedSeconds: 120,
                    timeSpentByQuestion: {},
                    startedAt: '2026-12-01T10:00:00Z',
                    updatedAt: '2026-12-01T10:02:00Z',
                    remotePersisted: true,
                }}
                currentIndex={0}
                activeQuestion={qs[0]}
                selectedAnswer="Control Unit & ALU"
                isCurrentMarked={false}
                activePaletteStatus="answered"
                paletteCounts={{
                    answered: 1,
                    notAnswered: 0,
                    markedForReview: 0,
                    answeredAndMarked: 0,
                    notVisited: 2,
                }}
                filteredPaletteItems={[]}
                paletteFilter="all"
                setPaletteFilter={vi.fn()}
                sections={[
                    {
                        id: 'sec-0',
                        name: 'Computer',
                        startIndex: 0,
                        indices: [0, 1],
                        totalCount: 2,
                        answeredCount: 1,
                        markedCount: 0,
                        answeredAndMarkedCount: 0,
                        notAnsweredCount: 0,
                        notVisitedCount: 1,
                    },
                ]}
                languageMode="bilingual"
                onCycleLanguage={vi.fn()}
                setLanguageMode={vi.fn()}
                hasHindiContent={true}
                zoomScale={1}
                setZoomScale={vi.fn()}
                studentName="Student Tester"
                studentId="MIND-826001"
                isOfflineMode={false}
                isSubmitting={false}
                isPaletteDrawerOpen={false}
                setIsPaletteDrawerOpen={vi.fn()}
                isExitDialogOpen={false}
                setIsExitDialogOpen={vi.fn()}
                isSubmitDialogOpen={false}
                setIsSubmitDialogOpen={vi.fn()}
                formatCountdown={() => '30:00'}
                onSelectOption={selectOptionMock}
                onToggleMarkForReview={vi.fn()}
                onClearResponse={vi.fn()}
                onSaveAndNext={nextMock}
                onPrevious={vi.fn()}
                onJumpToIndex={vi.fn()}
                onConfirmPauseAndExit={vi.fn()}
                onConfirmSubmit={vi.fn()}
            />
        );

        const shell = screen.getByTestId('cbt-skin-mindflow-quiz');
        expect(shell.className).toContain('overflow-x-clip');
        const radioOptions = within(shell).getAllByRole('radio');
        fireEvent.click(radioOptions[1]);
        expect(selectOptionMock).toHaveBeenCalledWith('Hard Disk');
        fireEvent.click(screen.getByTestId('cbt-save-next-btn'));
        expect(nextMock).toHaveBeenCalledTimes(1);
    });

    it('keeps BPSC TestDetailPage clean on Standard CBT without redundant pattern switcher and launches with bpsc_default', async () => {
        const bpscTestRow = {
            id: TEST_UUID,
            series_id: SERIES_UUID,
            name: 'BPSC Optional Interface Mock',
            duration_minutes: 60,
            total_marks: 100,
            negative_marks: 0.25,
            question_ids: [Q1_UUID, Q2_UUID],
            is_published: true,
            is_free_demo: true,
            mock_series: {
                id: SERIES_UUID,
                name: 'BPSC Series',
                is_published: true,
                is_premium: false,
                mock_categories: { id: 'cat-1', name: 'BPSC', is_active: true },
            },
        };

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.TESTS) {
                return {
                    select: vi.fn().mockReturnValue({
                        eq: vi.fn().mockReturnThis(),
                        maybeSingle: vi.fn().mockResolvedValue({ data: bpscTestRow, error: null }),
                    }),
                };
            }
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return {
                    select: vi.fn().mockReturnValue({
                        eq: vi.fn().mockReturnThis(),
                        order: vi.fn().mockResolvedValue({ data: [], error: null }),
                    }),
                };
            }
            return {
                select: vi.fn().mockReturnThis(),
                eq: vi.fn().mockReturnThis(),
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                order: vi.fn().mockResolvedValue({ data: [], error: null }),
            };
        });

        render(
            <MemoryRouter initialEntries={[`/mcqs/test-series/test/${TEST_UUID}`]}>
                <Routes>
                    <Route path="/mcqs/test-series/test/:testId" element={<TestDetailPage />} />
                    <Route path="/exam/:testId" element={<LocationDisplay />} />
                </Routes>
            </MemoryRouter>
        );

        const startBtn = await screen.findByTestId('test-detail-primary-cta');
        expect(screen.queryByTestId('change-cbt-pattern-btn')).toBeNull();
        expect(screen.queryByTestId('ssc-cgl-cbt-skin-dialog')).toBeNull();
        expect(screen.queryByTestId('onboarding-next-btn')).toBeNull();
        expect(localStorage.getItem(SSC_CGL_CBT_SKIN_STORAGE_KEY)).toBeNull();

        fireEvent.click(startBtn);

        await waitFor(() => {
            expect(screen.getByTestId('location-display').textContent).toContain(
                `"startFresh":true`
            );
        });
    });

    it('computes peer question stats, overtime pace helpers, and submits clean question_times', async () => {
        expect(isQuestionOvertime(35, 20)).toBe(true);
        expect(isQuestionOvertime(12, 20)).toBe(false);
        expect(isQuestionOvertime(null, 20)).toBe(false);

        expect(
            classifyQuestionPace({
                selectedAnswer: 'A',
                correctAnswer: 'A',
                userSeconds: 10,
                avgSeconds: 20,
            })
        ).toBe('fast_correct');
        expect(
            classifyQuestionPace({
                selectedAnswer: 'B',
                correctAnswer: 'A',
                userSeconds: 30,
                avgSeconds: 20,
            })
        ).toBe('slow_wrong');

        rpcMock.mockResolvedValueOnce({
            data: [
                {
                    question_id: Q1_UUID,
                    total_participants: 40,
                    answered_count: 35,
                    correct_count: 28,
                    correct_percentage: 70,
                    avg_time_seconds: 15,
                },
            ],
            error: null,
        });

        const stats = await fetchMockTestQuestionStats(TEST_UUID);
        expect(rpcMock).toHaveBeenCalledWith(DB_RPCS.GET_MOCK_TEST_QUESTION_STATS, {
            p_test_id: TEST_UUID,
        });
        expect(stats[Q1_UUID]?.correct_percentage).toBe(70);
        expect(stats[Q1_UUID]?.avg_time_seconds).toBe(15);

        const updatePayloadCalls: any[] = [];
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return {
                    update: (payload: any) => {
                        updatePayloadCalls.push(payload);
                        return {
                            eq: () => ({
                                eq: vi.fn().mockResolvedValue({ error: null }),
                            }),
                        };
                    },
                };
            }
            return {
                upsert: vi.fn().mockResolvedValue({ error: null }),
            };
        });

        await submitPreparedMockAttempt({
            state: {
                attemptId: ATTEMPT_UUID,
                testId: TEST_UUID,
                userId: mockUser.id,
                status: 'in_progress',
                answers: { [Q1_UUID]: 'Control Unit & ALU' },
                markedForReview: [],
                visitedQuestionIds: [Q1_UUID],
                currentIndex: 0,
                totalDurationSeconds: 1800,
                remainingSeconds: 1700,
                elapsedSeconds: 100,
                timeSpentByQuestion: { [Q1_UUID]: 18 },
                startedAt: '2026-12-01T10:00:00Z',
                updatedAt: '2026-12-01T10:01:40Z',
                remotePersisted: true,
            },
            test: { total_marks: 30, negative_marks: 0, passing_marks: 10 },
            questions: buildQuestions(),
        });

        expect(updatePayloadCalls[0]?.question_times).toEqual({ [Q1_UUID]: 18 });
        expect(updatePayloadCalls[0]?.answers).not.toHaveProperty('__cbt_meta');
    });

    it('renders compact Solutions list in Result Hub and full edge-to-edge PreparedMockSolutionPage with swipe, Q# bar, Reattempt Mode, Report Dialog, Helpful Vote & HW Back', async () => {
        const qs = buildQuestions();
        const attemptAnswers = {
            [Q1_UUID]: 'Control Unit & ALU', // Correct, 10s vs avg 15s (fast -> happy green)
            [Q2_UUID]: 'False', // Incorrect, 35s vs avg 20s (overtime -> sad red)
            // Q3_UUID unattempted
        };
        const attemptTiming = {
            [Q1_UUID]: 10,
            [Q2_UUID]: 35,
            [Q3_UUID]: 0,
        };

        cachePreparedMockAttemptDetail({
            id: ATTEMPT_UUID,
            test_id: TEST_UUID,
            user_id: mockUser.id,
            start_time: '2026-12-01T10:00:00Z',
            end_time: '2026-12-01T10:05:00Z',
            time_taken_seconds: 300,
            score: 0.75,
            accuracy: 50,
            status: 'completed',
            answers: attemptAnswers,
            time_spent_by_question: attemptTiming,
        });

        const testRow = {
            id: TEST_UUID,
            name: 'Computer Full Solution Test',
            series_name: 'TEST',
            duration_minutes: 20,
            total_marks: 3,
            negative_marks: 0.25,
            passing_marks: 1,
            question_ids: [Q1_UUID, Q2_UUID, Q3_UUID],
            is_published: true,
        };

        const feedbackUpsertMock = vi.fn().mockResolvedValue({ error: null });

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.TESTS) {
                return {
                    select: vi.fn().mockReturnValue({
                        eq: vi.fn().mockReturnThis(),
                        maybeSingle: vi.fn().mockResolvedValue({ data: testRow, error: null }),
                    }),
                };
            }
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return {
                    select: vi.fn().mockReturnValue({
                        eq: vi.fn().mockReturnThis(),
                        maybeSingle: vi.fn().mockResolvedValue({
                            data: {
                                id: ATTEMPT_UUID,
                                test_id: TEST_UUID,
                                user_id: mockUser.id,
                                score: 0.75,
                                accuracy: 50,
                                time_taken_seconds: 300,
                                status: 'completed',
                                answers: attemptAnswers,
                                question_times: attemptTiming,
                                created_at: '2026-12-01T10:00:00Z',
                            },
                            error: null,
                        }),
                    }),
                };
            }
            if (table === DB_TABLES.BANK.QUESTIONS) {
                return {
                    select: vi.fn().mockReturnValue({
                        in: vi.fn().mockReturnValue({
                            is: vi.fn().mockResolvedValue({ data: qs, error: null }),
                        }),
                    }),
                };
            }
            if (table === DB_TABLES.BANK.SOLUTION_FEEDBACK) {
                return {
                    select: vi.fn().mockReturnValue({
                        eq: vi.fn().mockReturnValue({
                            in: vi.fn().mockResolvedValue({ data: [], error: null }),
                        }),
                    }),
                    upsert: feedbackUpsertMock,
                };
            }
            return {
                select: vi.fn().mockReturnThis(),
                eq: vi.fn().mockReturnThis(),
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            };
        });

        rpcMock.mockImplementation(async (fnName: string, args: any) => {
            if (fnName === DB_RPCS.GET_MOCK_TEST_QUESTION_STATS) {
                return {
                    data: [
                        {
                            question_id: Q1_UUID,
                            total_participants: 50,
                            answered_count: 45,
                            correct_count: 35,
                            correct_percentage: 70,
                            avg_time_seconds: 15,
                        },
                        {
                            question_id: Q2_UUID,
                            total_participants: 50,
                            answered_count: 40,
                            correct_count: 25,
                            correct_percentage: 50,
                            avg_time_seconds: 20,
                        },
                        {
                            question_id: Q3_UUID,
                            total_participants: 50,
                            answered_count: 20,
                            correct_count: 8,
                            correct_percentage: 16,
                            avg_time_seconds: 25,
                        },
                    ],
                    error: null,
                };
            }
            if (fnName === DB_RPCS.SUBMIT_QUESTION_REPORT) {
                return {
                    data: { id: 'rep-826', deduplicated: false, status: 'pending' },
                    error: null,
                };
            }
            return { data: null, error: null };
        });

        // 1. Hardware Back Target check for Solution Route -> Result Hub
        expect(
            resolveHardwareBackTarget(
                ROUTES.TEST_SERIES.SOLUTION(TEST_UUID, ATTEMPT_UUID),
                null
            )
        ).toBe(ROUTES.TEST_SERIES.RESULT(TEST_UUID, ATTEMPT_UUID));

        // 2. Render Result Hub -> switch to Solutions tab
        render(
            <MemoryRouter
                initialEntries={[ROUTES.TEST_SERIES.RESULT(TEST_UUID, ATTEMPT_UUID)]}
            >
                <Routes>
                    <Route
                        path={ROUTES.TEST_SERIES.RESULT(':testId', ':attemptId')}
                        element={<PreparedMockResultPage />}
                    />
                    <Route
                        path={ROUTES.TEST_SERIES.SOLUTION(':testId', ':attemptId')}
                        element={<PreparedMockSolutionPage />}
                    />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Computer Full Solution Test')).toBeTruthy();
        });

        fireEvent.click(screen.getByRole('tab', { name: 'Solutions' }));

        await waitFor(() => {
            expect(screen.getByTestId('solutions-compact-list')).toBeTruthy();
            expect(screen.getByText(/70% got it right/i)).toBeTruthy();
        });

        // Verify compact cards show smiley pace & Overtime filter pill works
        expect(screen.getByRole('button', { name: /Overtime \(1\)/i })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /Overtime \(1\)/i }));
        expect(screen.getByText('1 Question')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: /All \(3\)/i }));

        // Tap Card #1 View solution -> opens Dedicated Solution Page
        fireEvent.click(screen.getByTestId('view-solution-card-btn-1'));

        await waitFor(() => {
            expect(screen.getByTestId('dedicated-solution-page')).toBeTruthy();
        });

        // Header strictly holds Back, Title, Language, Menu — NO Bookmark or Report inside <header>
        const solPage = screen.getByTestId('dedicated-solution-page');
        const headerEl = solPage.querySelector('header');
        expect(headerEl).toBeTruthy();
        expect(within(headerEl!).queryByTestId('solution-bookmark-toggle')).toBeNull();
        expect(within(headerEl!).queryByTestId('solution-report-btn')).toBeNull();
        expect(screen.queryByText(/Attach Explanation Diagram/i)).toBeNull();

        // Check top scrollable Q# bar colors (Q1 green, Q2 red, Q3 gray) + synced active pointer arrow
        const pill1 = screen.getByTestId('solution-num-pill-1');
        const pill2 = screen.getByTestId('solution-num-pill-2');
        const pill3 = screen.getByTestId('solution-num-pill-3');
        expect(pill1.querySelector('span')?.className).toContain('bg-emerald-500');
        expect(pill2.querySelector('span')?.className).toContain('bg-rose-500');
        expect(pill3.querySelector('span')?.className).toContain('bg-slate-200');
        expect(within(pill1).getByTestId('active-pill-pointer')).toBeTruthy();

        // Check meta row: green circle '1', fast smiley, '+1.0 -0.25' marks, summary bar, and Question-level Report/Bookmark
        const metaCircle = screen.getByTestId('question-meta-circle');
        expect(metaCircle.textContent?.trim()).toBe('1');
        expect(metaCircle.className).toContain('bg-emerald-500');
        expect(screen.queryByText(/^Question 1$/i)).toBeNull();
        expect(screen.getByTestId('solution-bookmark-toggle')).toBeTruthy();
        expect(screen.getByTestId('solution-report-btn')).toBeTruthy();

        const paceIndicator = screen.getByTestId('solution-pace-indicator');
        expect(paceIndicator.querySelector('[data-pace-status="fast"]')).toBeTruthy();

        const marksPair1 = screen.getByTestId('question-marks-pair');
        expect(marksPair1.textContent).toContain('+1.0');
        expect(marksPair1.textContent).toContain('-0.25');
        expect(marksPair1.children[0].className).toContain('text-emerald-600');
        expect(marksPair1.children[1].className).toContain('text-slate-400');

        const summaryBar = screen.getByTestId('solution-summary-bar');
        expect(summaryBar.textContent).toContain('Correct Answer Is:');
        expect(summaryBar.textContent).toContain('70% got this right');

        // Swipe Left to navigate Q1 -> Q2 (overtime -> sad red smiley, -0.25 red, pointer syncs to Q2)
        const swipeViewport = screen.getByTestId('solution-swipe-viewport');
        fireEvent.touchStart(swipeViewport, {
            touches: [{ clientX: 280, clientY: 200 }],
        });
        fireEvent.touchMove(swipeViewport, {
            touches: [{ clientX: 170, clientY: 205 }],
        });
        fireEvent.touchEnd(swipeViewport, {
            changedTouches: [{ clientX: 170, clientY: 205 }],
        });

        await waitFor(() => {
            expect(screen.getByTestId('question-meta-circle').textContent?.trim()).toBe('2');
            expect(within(screen.getByTestId('solution-num-pill-2')).getByTestId('active-pill-pointer')).toBeTruthy();
            expect(
                screen.getByTestId('solution-pace-indicator').querySelector('[data-pace-status="slow"]')
            ).toBeTruthy();
            const marksPair2 = screen.getByTestId('question-marks-pair');
            expect(marksPair2.children[0].className).toContain('text-slate-400');
            expect(marksPair2.children[1].className).toContain('text-rose-600');
        });

        // Test Filters Bottom Sheet (Incorrect, Unattempted, Correct, Saved checkboxes + Overtime switch)
        fireEvent.click(screen.getByTestId('solution-filters-open-btn'));
        const filtersSheet = await screen.findByTestId('solution-filters-sheet');
        expect(filtersSheet).toBeTruthy();
        fireEvent.click(screen.getByTestId('filter-checkbox-saved'));
        fireEvent.click(screen.getByTestId('filter-checkbox-incorrect'));
        fireEvent.click(screen.getByTestId('filter-apply-btn'));
        await waitFor(() => {
            expect(screen.getByTestId('filters-active-badge').textContent).toBe('2');
            expect(screen.getByTestId('question-meta-circle').textContent?.trim()).toBe('2');
        });
        fireEvent.click(screen.getByTestId('solution-filters-open-btn'));
        fireEvent.click(screen.getByTestId('filter-clear-all-btn'));
        await waitFor(() => {
            expect(screen.queryByTestId('filters-active-badge')).toBeNull();
        });

        // Test Slide-Over Question Map Drawer (SS 4 Expanded & SS 5 Folded Accordion)
        fireEvent.click(screen.getByTestId('solution-palette-open-btn'));
        const drawer = await screen.findByTestId('question-map-drawer');
        expect(drawer).toBeTruthy();
        expect(screen.getByTestId('drawer-section-counts-0').textContent).toContain('1');
        const sectionToggle0 = screen.getByTestId('drawer-section-toggle-0');
        expect(sectionToggle0.getAttribute('aria-expanded')).toBe('true');
        fireEvent.click(sectionToggle0);
        expect(sectionToggle0.getAttribute('aria-expanded')).toBe('false');
        fireEvent.click(sectionToggle0);
        expect(sectionToggle0.getAttribute('aria-expanded')).toBe('true');
        fireEvent.click(screen.getByTestId('drawer-question-row-2'));
        await waitFor(() => {
            expect(screen.getByTestId('question-meta-circle').textContent?.trim()).toBe('2');
        });

        // Toggle Reattempt Mode ON (Option A: preserves strip/circle color, hides options highlight & explanation, zero top pill/banner)
        const reattemptSwitch = screen.getByTestId('reattempt-mode-switch');
        expect(reattemptSwitch.getAttribute('aria-checked')).toBe('false');
        const lsCountBeforeReattempt = localStorage.length;

        fireEvent.click(reattemptSwitch);
        expect(reattemptSwitch.getAttribute('aria-checked')).toBe('true');
        expect(screen.queryByTestId('reattempt-active-pill')).toBeNull();
        expect(screen.queryByTestId('solution-explanation-section')).toBeNull();
        expect(screen.getByTestId('reattempt-view-solution-btn')).toBeTruthy();
        expect(screen.getAllByText(/Re-attempt mode is ON\./i).length).toBeGreaterThan(0);
        // Option A keeps strip pill 2 & circle 2 rose
        expect(screen.getByTestId('solution-num-pill-2').querySelector('span')?.className).toContain('bg-rose-500');
        expect(screen.getByTestId('question-meta-circle').className).toContain('bg-rose-500');

        // Pick temporary option on Q2 (correct 'True') -> unlocks explanation immediately without DB writes
        fireEvent.click(screen.getByTestId('reattempt-option-0'));
        await waitFor(() => {
            expect(screen.getByTestId('solution-explanation-section')).toBeTruthy();
        });
        expect(localStorage.length).toBe(lsCountBeforeReattempt);

        // Hide Solution / View Solution toggle works cleanly
        fireEvent.click(screen.getByTestId('solution-visibility-toggle-btn'));
        expect(screen.queryByTestId('solution-explanation-section')).toBeNull();
        fireEvent.click(screen.getByTestId('solution-visibility-toggle-btn'));
        expect(screen.getByTestId('solution-explanation-section')).toBeTruthy();

        // Turn Reattempt Mode OFF -> immediately restores real historical attempt
        fireEvent.click(reattemptSwitch);
        expect(reattemptSwitch.getAttribute('aria-checked')).toBe('false');
        expect(screen.getByTestId('solution-explanation-section')).toBeTruthy();

        // Test inline Ask MindFlow AI Card live SSE streaming
        const originalFetch = globalThis.fetch;
        globalThis.fetch = vi.fn().mockResolvedValue({
            ok: true,
            body: {
                getReader: () => {
                    const encoder = new TextEncoder();
                    let sent = false;
                    return {
                        read: async () => {
                            if (sent) return { done: true, value: undefined };
                            sent = true;
                            return {
                                done: false,
                                value: encoder.encode(
                                    'data: {"candidates":[{"content":{"parts":[{"text":"Step 1: Troubleshooting isolates faults systematically."}]}}]}\n\ndata: [DONE]\n\n'
                                ),
                            };
                        },
                    };
                },
            },
        } as any);

        try {
            clearSessionDoubtThreads();
            const askAiCard = screen.getByTestId('solution-ask-ai-card');
            expect(askAiCard).toBeTruthy();
            fireEvent.click(within(askAiCard).getByText('Why are other options traps?'));
            expect(await screen.findByText(/Troubleshooting isolates faults systematically\./i)).toBeTruthy();
        } finally {
            clearSessionDoubtThreads();
            globalThis.fetch = originalFetch;
        }

        // Rate solution helpful ("Was this solution helpful?") -> persists via Supabase table upsert
        fireEvent.click(screen.getByTestId('solution-helpful-yes-btn'));
        await waitFor(() => {
            expect(feedbackUpsertMock).toHaveBeenCalledWith(
                expect.objectContaining({
                    user_id: mockUser.id,
                    question_id: Q2_UUID,
                    is_helpful: true,
                }),
                { onConflict: 'user_id,question_id' }
            );
        });

        // Open Report Question dialog via AlertTriangle button & submit prefilled issue + note
        fireEvent.click(screen.getByTestId('solution-report-btn'));
        const reportDialog = await screen.findByTestId('question-report-dialog');
        expect(reportDialog).toBeTruthy();
        for (const reason of QUESTION_REPORT_REASONS) {
            expect(within(reportDialog).getByText(reason)).toBeTruthy();
        }
        fireEvent.click(within(reportDialog).getByText('Wrong Translation'));
        fireEvent.change(screen.getByTestId('question-report-note-input'), {
            target: { value: 'Hindi translation is unclear.' },
        });
        fireEvent.click(screen.getByTestId('submit-question-report-btn'));

        await waitFor(() => {
            expect(rpcMock).toHaveBeenCalledWith(DB_RPCS.SUBMIT_QUESTION_REPORT, {
                p_question_id: Q2_UUID,
                p_reason: 'Wrong Translation',
                p_custom_note: 'Hindi translation is unclear.',
                p_test_id: TEST_UUID,
                p_attempt_id: ATTEMPT_UUID,
                p_question_number: 2,
            });
        });
    });

    it('supports Question Issues moderation queue inside AdminReportsQueue', async () => {
        const updateStatusMock = vi.fn().mockResolvedValue({ error: null });
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.BANK.QUESTION_REPORTS) {
                return {
                    select: vi.fn().mockReturnValue({
                        order: vi.fn().mockReturnValue({
                            limit: vi.fn().mockResolvedValue({
                                data: [
                                    {
                                        id: 'qr-1',
                                        question_id: Q1_UUID,
                                        reporter_id: mockUser.id,
                                        test_id: TEST_UUID,
                                        attempt_id: ATTEMPT_UUID,
                                        question_number: 1,
                                        reason: 'No Solution',
                                        custom_note: 'Needs derivation',
                                        question_snippet: 'Which unit processes instructions?',
                                        subject: 'Computer',
                                        status: 'pending',
                                        admin_conclusion: null,
                                        created_at: '2026-12-01T12:00:00Z',
                                        updated_at: '2026-12-01T12:00:00Z',
                                    },
                                ],
                                error: null,
                            }),
                        }),
                    }),
                    update: (payload: any) => ({
                        eq: (col: string, val: string) => {
                            updateStatusMock(payload, col, val);
                            return Promise.resolve({ error: null });
                        },
                    }),
                };
            }
            return {
                select: vi.fn().mockReturnThis(),
                order: vi.fn().mockResolvedValue({ data: [], error: null }),
            };
        });

        const qc = new QueryClient({
            defaultOptions: { queries: { retry: false } },
        });

        render(
            <QueryClientProvider client={qc}>
                <MemoryRouter>
                    <AdminReportsQueue />
                </MemoryRouter>
            </QueryClientProvider>
        );

        const qIssuesTab = await screen.findByTestId('queue-scope-questions');
        fireEvent.click(qIssuesTab);

        expect(await screen.findByText('No Solution')).toBeTruthy();
        expect(screen.getByText('Which unit processes instructions?')).toBeTruthy();

        fireEvent.click(screen.getByRole('button', { name: 'Review' }));
        fireEvent.click(screen.getByRole('button', { name: 'resolved' }));
        fireEvent.click(screen.getByTestId('save-question-report-action-btn'));

        await waitFor(() => {
            expect(updateStatusMock).toHaveBeenCalledWith(
                expect.objectContaining({ status: 'resolved' }),
                'id',
                'qr-1'
            );
        });
    });

    it('v1.0.385.8.3 audit: neutral pace smiley & Overtime empty-state when peer avg_time_seconds is null, plus HW-back state preservation', async () => {
        expect(resolvePaceSmileyStatus({ userSeconds: 25, avgSeconds: null, isAnswered: true })).toBe('neutral');
        expect(resolvePaceSmileyStatus({ userSeconds: 25, avgSeconds: undefined, isAnswered: true })).toBe('neutral');
        expect(resolvePaceSmileyStatus({ userSeconds: 25, avgSeconds: 20, isAnswered: true })).toBe('slow');
        expect(resolvePaceSmileyStatus({ userSeconds: 15, avgSeconds: 20, isAnswered: true })).toBe('fast');
        expect(resolvePaceSmileyStatus({ userSeconds: 15, avgSeconds: 20, isAnswered: false })).toBe('neutral');

        expect(
            resolveHardwareBackNavigationState(
                ROUTES.TEST_SERIES.SOLUTION(TEST_UUID, ATTEMPT_UUID),
                { resultReturnTo: '/mcqs/test-series/series/s-1' }
            )
        ).toEqual({
            initialTab: 'solutions',
            returnTo: '/mcqs/test-series/series/s-1',
        });

        const qs = buildQuestions();
        cachePreparedMockAttemptDetail({
            id: ATTEMPT_UUID,
            test_id: TEST_UUID,
            user_id: mockUser.id,
            start_time: '2026-12-01T10:00:00Z',
            end_time: '2026-12-01T10:05:00Z',
            time_taken_seconds: 300,
            score: 1,
            accuracy: 100,
            status: 'completed',
            answers: { [Q1_UUID]: 'Control Unit & ALU' },
            time_spent_by_question: { [Q1_UUID]: 18 },
        });

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.TESTS) {
                return {
                    select: vi.fn().mockReturnValue({
                        eq: vi.fn().mockReturnThis(),
                        maybeSingle: vi.fn().mockResolvedValue({
                            data: {
                                id: TEST_UUID,
                                name: 'Null Peer Timing Test',
                                series_name: 'TEST',
                                duration_minutes: 20,
                                total_marks: 3,
                                negative_marks: 0,
                                passing_marks: 1,
                                question_ids: [Q1_UUID, Q2_UUID, Q3_UUID],
                                is_published: true,
                            },
                            error: null,
                        }),
                    }),
                };
            }
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return {
                    select: vi.fn().mockReturnValue({
                        eq: vi.fn().mockReturnThis(),
                        maybeSingle: vi.fn().mockResolvedValue({
                            data: {
                                id: ATTEMPT_UUID,
                                test_id: TEST_UUID,
                                user_id: mockUser.id,
                                score: 1,
                                accuracy: 100,
                                time_taken_seconds: 300,
                                status: 'completed',
                                answers: { [Q1_UUID]: 'Control Unit & ALU' },
                                question_times: { [Q1_UUID]: 18 },
                                created_at: '2026-12-01T10:00:00Z',
                            },
                            error: null,
                        }),
                    }),
                };
            }
            if (table === DB_TABLES.BANK.QUESTIONS) {
                return {
                    select: vi.fn().mockReturnValue({
                        in: vi.fn().mockReturnValue({
                            is: vi.fn().mockResolvedValue({ data: qs, error: null }),
                        }),
                    }),
                };
            }
            return {
                select: vi.fn().mockReturnThis(),
                eq: vi.fn().mockReturnThis(),
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            };
        });

        rpcMock.mockImplementation(async (fnName: string) => {
            if (fnName === DB_RPCS.GET_MOCK_TEST_QUESTION_STATS) {
                return {
                    data: [
                        {
                            question_id: Q1_UUID,
                            total_participants: 1,
                            answered_count: 1,
                            correct_count: 1,
                            correct_percentage: 100,
                            avg_time_seconds: null,
                        },
                    ],
                    error: null,
                };
            }
            if (
                fnName === DB_RPCS.GET_EXAM_QUESTIONS_FOR_ATTEMPT ||
                fnName === DB_RPCS.GET_EXAM_SOLUTIONS_FOR_ATTEMPT
            ) {
                return { data: qs, error: null };
            }
            return { data: [], error: null };
        });

        render(
            <MemoryRouter initialEntries={[ROUTES.TEST_SERIES.RESULT(TEST_UUID, ATTEMPT_UUID)]}>
                <Routes>
                    <Route
                        path={ROUTES.TEST_SERIES.RESULT(':testId', ':attemptId')}
                        element={<PreparedMockResultPage />}
                    />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText('Null Peer Timing Test')).toBeTruthy();
        });

        fireEvent.click(screen.getByRole('tab', { name: 'Solutions' }));
        const card1 = await screen.findByTestId('compact-solution-card-1');
        expect(card1.querySelector('[data-pace-status="neutral"]')).toBeTruthy();
        expect(card1.querySelector('[data-pace-status="fast"]')).toBeNull();

        fireEvent.click(screen.getByRole('button', { name: /Overtime \(0\)/i }));
        expect(
            screen.getByText(/Peer average timing is still collecting for this test/i)
        ).toBeTruthy();
    });

    it('v1.0.385.8.3 audit: MindFlowQuizExamShell visible header/Prev without xs: classes & touchCancel safety', () => {
        const qs = buildQuestions();
        const prevMock = vi.fn();
        render(
            <MindFlowQuizExamShell
                test={{ id: TEST_UUID, name: 'Visible Header Test', total_marks: 30, negative_marks: 0 }}
                questions={qs}
                attemptState={{
                    attemptId: ATTEMPT_UUID,
                    testId: TEST_UUID,
                    userId: mockUser.id,
                    status: 'in_progress',
                    answers: {},
                    markedForReview: [],
                    visitedQuestionIds: [Q2_UUID],
                    currentIndex: 1,
                    totalDurationSeconds: 1800,
                    remainingSeconds: 1700,
                    elapsedSeconds: 100,
                    timeSpentByQuestion: {},
                    startedAt: '2026-12-01T10:00:00Z',
                    updatedAt: '2026-12-01T10:01:40Z',
                    remotePersisted: true,
                }}
                currentIndex={1}
                activeQuestion={qs[1]}
                selectedAnswer={undefined}
                isCurrentMarked={false}
                activePaletteStatus="not_answered"
                paletteCounts={{ answered: 0, notAnswered: 1, markedForReview: 0, answeredAndMarked: 0, notVisited: 2 }}
                filteredPaletteItems={[]}
                paletteFilter="all"
                setPaletteFilter={vi.fn()}
                sections={[]}
                languageMode="bilingual"
                onCycleLanguage={vi.fn()}
                setLanguageMode={vi.fn()}
                hasHindiContent={false}
                zoomScale={1}
                setZoomScale={vi.fn()}
                studentName="Student Tester"
                studentId="MIND-826001"
                isOfflineMode={false}
                isSubmitting={false}
                isPaletteDrawerOpen={false}
                setIsPaletteDrawerOpen={vi.fn()}
                isExitDialogOpen={false}
                setIsExitDialogOpen={vi.fn()}
                isSubmitDialogOpen={false}
                setIsSubmitDialogOpen={vi.fn()}
                formatCountdown={() => '28:20'}
                onSelectOption={vi.fn()}
                onToggleMarkForReview={vi.fn()}
                onClearResponse={vi.fn()}
                onSaveAndNext={vi.fn()}
                onPrevious={prevMock}
                onJumpToIndex={vi.fn()}
                onConfirmPauseAndExit={vi.fn()}
                onConfirmSubmit={vi.fn()}
            />
        );

        const shell = screen.getByTestId('cbt-skin-mindflow-quiz');
        const heading = within(shell).getByRole('heading', { level: 1, name: 'Visible Header Test' });
        expect(heading.closest('.xs\\:block')).toBeNull();
        expect(shell.innerHTML).not.toContain('xs:');

        const main = shell.querySelector('main')!;
        fireEvent.touchStart(main, { touches: [{ clientX: 220, clientY: 100 }] });
        fireEvent.touchCancel(main);
        fireEvent.touchEnd(main, { changedTouches: [{ clientX: 320, clientY: 100 }] });
        expect(prevMock).not.toHaveBeenCalled();
    });

    it('v1.0.385.8.3 audit: SolutionAskAiCard handles offline guard, Stop cancellation & trailing SSE chunk flush', async () => {
        const qs = buildQuestions();
        const originalOnLine = navigator.onLine;
        Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });

        clearSessionDoubtThreads();
        try {
            render(
                <SolutionAskAiCard
                    question={qs[0]}
                    correctOptionNumber={1}
                    languageMode="bilingual"
                />
            );
            fireEvent.click(screen.getByText('Why are other options traps?'));
            expect(await screen.findByRole('alert')).toBeTruthy();
            expect(screen.getByText(/You appear to be offline/i)).toBeTruthy();
            expect(screen.getByTestId('solution-ai-retry-btn')).toBeTruthy();
        } finally {
            Object.defineProperty(navigator, 'onLine', { value: originalOnLine, configurable: true });
        }

        const originalFetch = globalThis.fetch;
        try {
            // Trailing SSE buffer without trailing newline
            globalThis.fetch = vi.fn().mockResolvedValue({
                ok: true,
                body: {
                    getReader: () => {
                        const encoder = new TextEncoder();
                        let sent = false;
                        return {
                            read: async () => {
                                if (sent) return { done: true, value: undefined };
                                sent = true;
                                return {
                                    done: false,
                                    value: encoder.encode(
                                        'data: {"candidates":[{"content":{"parts":[{"text":"Final chunk without newline"}]}}]}'
                                    ),
                                };
                            },
                        };
                    },
                },
            } as any);

            fireEvent.click(screen.getByTestId('solution-ai-retry-btn'));
            expect(await screen.findByText(/Final chunk without newline/i)).toBeTruthy();

            // Stop button cancels active follow-up stream cleanly in multi-turn chat mode
            globalThis.fetch = vi.fn().mockResolvedValue({
                ok: true,
                body: {
                    getReader: () => ({
                        read: () => new Promise(() => {}),
                    }),
                },
            } as any);

            fireEvent.change(screen.getByTestId('solution-ai-doubt-input'), {
                target: { value: 'Give me a follow-up memory trick' },
            });
            fireEvent.click(screen.getByTestId('solution-ai-send-btn'));
            const stopBtn = await screen.findByTestId('solution-ai-stop-btn');
            fireEvent.click(stopBtn);
            await waitFor(() => {
                expect(screen.queryByTestId('solution-ai-stop-btn')).toBeNull();
            });
        } finally {
            clearSessionDoubtThreads();
            globalThis.fetch = originalFetch;
        }
    });

    it('v1.0.385.8.3 audit: syncService strips __cbt_meta/invalid question_times on replay, submit fallback upserts, and AdminReportsQueue shows Retry on error', async () => {
        // 1. syncService defensive replay sanitization (now routed via SUBMIT_MOCK_TEST_ATTEMPT RPC)
        const rpcSubmitMock = vi.fn().mockResolvedValue({
            data: { id: ATTEMPT_UUID, test_id: TEST_UUID, status: 'completed', score: 1, accuracy: 100 },
            error: null,
        });
        rpcMock.mockImplementation((fnName: string, args: any) => {
            if (fnName === DB_RPCS.SUBMIT_MOCK_TEST_ATTEMPT) {
                return rpcSubmitMock(args);
            }
            return Promise.resolve({ data: [], error: null });
        });
        const syncUpsertMock = vi.fn().mockResolvedValue({ error: null });
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return { upsert: syncUpsertMock };
            }
            return { select: vi.fn().mockReturnThis() };
        });

        useSyncStore.getState().clearQueue();
        useSyncStore.getState().addEvent({
            type: 'mock_test_attempt_submit',
            payload: {
                id: ATTEMPT_UUID,
                user_id: mockUser.id,
                test_id: TEST_UUID,
                status: 'completed',
                attempt_mode: 'mock',
                answers: { [Q1_UUID]: 'Control Unit & ALU', __cbt_meta: { leaked: true } },
                question_times: { [Q1_UUID]: 14, badKey: -5, nanKey: 'oops' },
            },
        });

        await syncService.processEventQueue(mockUser.id);
        expect(rpcSubmitMock).toHaveBeenCalledWith(
            expect.objectContaining({
                p_attempt_id: ATTEMPT_UUID,
                p_answers: { [Q1_UUID]: 'Control Unit & ALU' },
                p_question_times: { [Q1_UUID]: 14 },
            })
        );
        expect(rpcSubmitMock.mock.calls[0][0].p_answers).not.toHaveProperty('__cbt_meta');

        // 2. submitPreparedMockAttempt calls idempotent server RPC directly
        rpcSubmitMock.mockClear();
        const fallbackUpsertMock = vi.fn().mockResolvedValue({ error: null });
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return {
                    update: () => ({
                        eq: () => ({
                            eq: () => ({
                                select: () => ({
                                    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                                }),
                            }),
                        }),
                    }),
                    upsert: fallbackUpsertMock,
                };
            }
            return { upsert: vi.fn().mockResolvedValue({ error: null }) };
        });

        const submitRes = await submitPreparedMockAttempt({
            state: {
                attemptId: ATTEMPT_UUID,
                testId: TEST_UUID,
                userId: mockUser.id,
                status: 'in_progress',
                answers: { [Q1_UUID]: 'Control Unit & ALU' },
                markedForReview: [],
                visitedQuestionIds: [Q1_UUID],
                currentIndex: 0,
                totalDurationSeconds: 1800,
                remainingSeconds: 1700,
                elapsedSeconds: 100,
                timeSpentByQuestion: { [Q1_UUID]: 12 },
                startedAt: '2026-12-01T10:00:00Z',
                updatedAt: '2026-12-01T10:01:40Z',
                remotePersisted: true,
            },
            test: { total_marks: 30, negative_marks: 0, passing_marks: 10 },
            questions: buildQuestions(),
        });
        expect(submitRes.remoteSynced).toBe(true);
        expect(rpcSubmitMock).toHaveBeenCalledTimes(1);

        // 3. AdminReportsQueue error + Retry recovery
        let shouldFail = true;
        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.BANK.QUESTION_REPORTS) {
                return {
                    select: vi.fn().mockReturnValue({
                        order: vi.fn().mockReturnValue({
                            limit: vi.fn().mockImplementation(async () => {
                                if (shouldFail) {
                                    return { data: null, error: new Error('Temporary DB error') };
                                }
                                return {
                                    data: [
                                        {
                                            id: 'qr-retry-1',
                                            question_id: Q1_UUID,
                                            reporter_id: mockUser.id,
                                            test_id: TEST_UUID,
                                            attempt_id: ATTEMPT_UUID,
                                            question_number: 1,
                                            reason: 'Formatting / Math Issue',
                                            custom_note: null,
                                            question_snippet: 'Recovered snippet',
                                            subject: 'Computer',
                                            status: 'pending',
                                            admin_conclusion: null,
                                            created_at: '2026-12-01T12:00:00Z',
                                            updated_at: '2026-12-01T12:00:00Z',
                                        },
                                    ],
                                    error: null,
                                };
                            }),
                        }),
                    }),
                };
            }
            return { select: vi.fn().mockReturnThis(), order: vi.fn().mockResolvedValue({ data: [], error: null }) };
        });

        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(
            <QueryClientProvider client={qc}>
                <MemoryRouter>
                    <AdminReportsQueue />
                </MemoryRouter>
            </QueryClientProvider>
        );

        fireEvent.click(await screen.findByTestId('queue-scope-questions'));
        expect(await screen.findByTestId('reports-queue-error')).toBeTruthy();

        shouldFail = false;
        fireEvent.click(screen.getByTestId('reports-queue-retry-btn'));
        expect(await screen.findByText('Recovered snippet')).toBeTruthy();
    });

    it('v1.0.385.8.3 audit: PreparedMockSolutionPage renders KaTeX/Markdown options, Hindi fallback, Diagram h2, touchCancel, & vote rollback', async () => {
        const mathQs: Question[] = [
            {
                id: Q1_UUID,
                subject: 'Mathematics',
                question: 'Solve $x^2 = 9$ for $x > 0$.',
                options: ['$x = 3$', '$x = -3$', '$x = 9$', '$x = 0$'],
                options_hi: ['३', '-३', '९', '०'],
                correct: '$x = 3$',
                explanation: { summary: '$3^2 = 9$.' },
                question_image_url: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
                tags: [],
                sourceInfo: { examName: 'SSC CGL', examYear: 2025 },
                classification: { subject: 'Mathematics', topic: 'Algebra' },
                properties: { difficulty: 'Easy', questionType: 'MCQ' },
            },
            {
                id: Q2_UUID,
                subject: 'Mathematics',
                question: 'Second question',
                options: ['1', '2', '3', '4'],
                correct: '1',
                explanation: { summary: '1 is first.' },
                tags: [],
                sourceInfo: { examName: 'SSC CGL', examYear: 2025 },
                classification: { subject: 'Mathematics', topic: 'Numbers' },
                properties: { difficulty: 'Easy', questionType: 'MCQ' },
            },
        ];

        cachePreparedMockAttemptDetail({
            id: ATTEMPT_UUID,
            test_id: TEST_UUID,
            user_id: mockUser.id,
            start_time: '2026-12-01T10:00:00Z',
            end_time: '2026-12-01T10:05:00Z',
            time_taken_seconds: 300,
            score: 1,
            accuracy: 100,
            status: 'completed',
            answers: { [Q1_UUID]: '$x = 3$' },
            time_spent_by_question: { [Q1_UUID]: 10 },
        });

        fromMock.mockImplementation((table: string) => {
            if (table === DB_TABLES.MOCK.TESTS) {
                return {
                    select: vi.fn().mockReturnValue({
                        eq: vi.fn().mockReturnThis(),
                        maybeSingle: vi.fn().mockResolvedValue({
                            data: {
                                id: TEST_UUID,
                                name: 'Math Audit Test',
                                series_name: 'TEST',
                                duration_minutes: 20,
                                total_marks: 2,
                                negative_marks: 0,
                                passing_marks: 1,
                                question_ids: [Q1_UUID, Q2_UUID],
                                is_published: true,
                            },
                            error: null,
                        }),
                    }),
                };
            }
            if (table === DB_TABLES.MOCK.ATTEMPTS) {
                return {
                    select: vi.fn().mockReturnValue({
                        eq: vi.fn().mockReturnThis(),
                        maybeSingle: vi.fn().mockResolvedValue({
                            data: {
                                id: ATTEMPT_UUID,
                                test_id: TEST_UUID,
                                user_id: mockUser.id,
                                score: 1,
                                accuracy: 100,
                                time_taken_seconds: 300,
                                status: 'completed',
                                answers: { [Q1_UUID]: '$x = 3$' },
                                question_times: { [Q1_UUID]: 10 },
                                created_at: '2026-12-01T10:00:00Z',
                            },
                            error: null,
                        }),
                    }),
                };
            }
            if (table === DB_TABLES.BANK.QUESTIONS) {
                return {
                    select: vi.fn().mockReturnValue({
                        in: vi.fn().mockReturnValue({
                            is: vi.fn().mockResolvedValue({ data: mathQs, error: null }),
                        }),
                    }),
                };
            }
            if (table === DB_TABLES.BANK.SOLUTION_FEEDBACK) {
                return {
                    select: vi.fn().mockReturnValue({
                        eq: vi.fn().mockReturnValue({
                            in: vi.fn().mockResolvedValue({ data: [], error: null }),
                        }),
                    }),
                    upsert: vi.fn().mockResolvedValue({ error: new Error('Vote failed') }),
                };
            }
            return {
                select: vi.fn().mockReturnThis(),
                eq: vi.fn().mockReturnThis(),
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            };
        });

        rpcMock.mockImplementation(async (fnName: string) => {
            if (
                fnName === DB_RPCS.GET_EXAM_QUESTIONS_FOR_ATTEMPT ||
                fnName === DB_RPCS.GET_EXAM_SOLUTIONS_FOR_ATTEMPT
            ) {
                return { data: mathQs, error: null };
            }
            return { data: [], error: null };
        });

        render(
            <MemoryRouter initialEntries={[ROUTES.TEST_SERIES.SOLUTION(TEST_UUID, ATTEMPT_UUID)]}>
                <Routes>
                    <Route
                        path={ROUTES.TEST_SERIES.SOLUTION(':testId', ':attemptId')}
                        element={<PreparedMockSolutionPage />}
                    />
                </Routes>
            </MemoryRouter>
        );

        const solPage = await screen.findByTestId('dedicated-solution-page');
        // KaTeX rendered inside options (not raw '$x = 3$' string)
        await waitFor(() => {
            expect(solPage.querySelector('.katex')).toBeTruthy();
        });

        // Switch to Hindi mode -> falls back to English stem when question_hi is absent & shows Hindi option
        fireEvent.click(screen.getByTestId('solution-language-toggle')); // bilingual -> english
        fireEvent.click(screen.getByTestId('solution-language-toggle')); // english -> hindi
        expect(screen.getByText('३')).toBeTruthy();
        expect(solPage.textContent).toContain('Solve');

        // Diagram Zoom Lightbox uses accessible <h2>
        fireEvent.click(screen.getByRole('button', { name: 'Zoom question diagram' }));
        expect(screen.getByRole('heading', { level: 2, name: 'Diagram Preview' })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Close diagram preview' }));

        // Helpful vote error rolls back aria-pressed
        const yesBtn = screen.getByTestId('solution-helpful-yes-btn');
        fireEvent.click(yesBtn);
        await waitFor(() => {
            expect(yesBtn.getAttribute('aria-pressed')).toBe('false');
        });

        // touchCancel resets track transform cleanly
        const swipeViewport = screen.getByTestId('solution-swipe-viewport');
        fireEvent.touchStart(swipeViewport, { touches: [{ clientX: 280, clientY: 150 }] });
        fireEvent.touchMove(swipeViewport, { touches: [{ clientX: 200, clientY: 150 }] });
        fireEvent.touchCancel(swipeViewport);
        const track = screen.getByTestId('solution-swipe-track') as HTMLDivElement;
        expect(track.style.transform).toBe('translate3d(0px, 0px, 0px)');
    });
});
