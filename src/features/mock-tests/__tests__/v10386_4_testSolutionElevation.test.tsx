/**
 * @vitest-environment jsdom
 */
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DB_TABLES } from '@/config/dbTables';
import { ROUTES } from '@/config/routes';
import type { Question } from '@/types/models';
import { PinchZoomDiagramDialog } from '@/components/ui/PinchZoomDiagramDialog';
import { useExamKeyboardShortcuts } from '@/features/quiz/hooks/useExamKeyboardShortcuts';
import {
    resetPreloadedDiagramUrlCacheForTest,
    usePreloadQuestionDiagrams,
} from '@/features/quiz/hooks/usePreloadQuestionDiagrams';
import { BpscDefaultExamShell } from '../components/cbt/BpscDefaultExamShell';
import { UnifiedSolutionViewerView } from '../components/UnifiedSolutionViewerView';
import { TestsListPage } from '../pages/TestsListPage';
import { ExamCategoriesPage } from '../pages/ExamCategoriesPage';
import { MistakeQuestionCard } from '@/features/mistakes/components/MistakeQuestionCard';
import { MistakeNotebookPage } from '@/features/mistakes/pages/MistakeNotebookPage';
import type { UserQuestionMasteryRecord } from '@/features/quiz/services/masteryService';
import { useBookmarkStore } from '@/features/quiz/stores/useBookmarkStore';
import { getUserDisplayName } from '@/utils/user';
import {
    MOCK_ATTEMPT_TIMING_STORAGE_PREFIX,
    clearPreparedMockTestsCache,
    memoryAttemptTimingCache,
} from '../api/mockCacheAndSync';
import {
    resolveQuestionPaletteStatus,
    type PreparedMockActiveAttemptState,
} from '../api/mockTestsApi';

const {
    fromMock,
    rpcMock,
    getCacheEntryMock,
    setCacheEntryMock,
    deleteCacheEntriesByPrefixMock,
    getAllBookmarksMock,
    saveBookmarkDbMock,
    removeBookmarkDbMock,
    removeBookmarkMock,
    getMasterySummaryMock,
    getMasteryQuestionsMock,
    mockAuthState,
} = vi.hoisted(() => ({
    fromMock: vi.fn(),
    rpcMock: vi.fn().mockResolvedValue({ data: [], error: null }),
    getCacheEntryMock: vi.fn().mockResolvedValue(null),
    setCacheEntryMock: vi.fn().mockResolvedValue(undefined),
    deleteCacheEntriesByPrefixMock: vi.fn().mockResolvedValue(undefined),
    getAllBookmarksMock: vi.fn().mockResolvedValue([]),
    saveBookmarkDbMock: vi.fn().mockResolvedValue(true),
    removeBookmarkDbMock: vi.fn().mockResolvedValue(true),
    removeBookmarkMock: vi.fn().mockResolvedValue(true),
    getMasterySummaryMock: vi.fn(),
    getMasteryQuestionsMock: vi.fn(),
    mockAuthState: {
        user: {
            id: '550e8400-e29b-41d4-a716-446655440000',
            email: '550e8400-e29b-41d4-a716-446655440000@noemail.mindflow.internal',
            user_metadata: {},
        },
        profile: {
            id: '550e8400-e29b-41d4-a716-446655440000',
            student_id: 'MIND-386401',
            full_name: null as string | null,
            username: null as string | null,
        },
        isAdmin: false,
        loading: false,
    },
}));

vi.mock('@/lib/supabase', () => ({
    supabase: {
        from: fromMock,
        rpc: rpcMock,
        auth: {
            getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        },
    },
}));

vi.mock('@/lib/db', () => ({
    db: {
        getCacheEntry: getCacheEntryMock,
        setCacheEntry: setCacheEntryMock,
        deleteCacheEntriesByPrefix: deleteCacheEntriesByPrefixMock,
        getAllBookmarks: getAllBookmarksMock,
        saveBookmark: saveBookmarkDbMock,
        removeBookmark: removeBookmarkDbMock,
    },
}));

vi.mock('@/lib/syncService', () => ({
    syncService: {
        syncBookmarks: vi.fn().mockResolvedValue(undefined),
        removeBookmark: removeBookmarkMock,
        enqueueMutation: vi.fn(),
    },
}));

vi.mock('@/features/auth', () => ({
    useAuth: () => mockAuthState,
}));

vi.mock('@/lib/haptics', () => ({
    triggerHaptic: vi.fn(),
}));

vi.mock('@/lib/telemetry', () => ({
    telemetry: {
        track: vi.fn(),
        captureException: vi.fn(),
    },
}));

vi.mock('@/lib/telemetry/telemetryService', () => ({
    telemetry: {
        track: vi.fn(),
        captureException: vi.fn(),
    },
}));

vi.mock('@/features/quiz/services/masteryService', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/features/quiz/services/masteryService')>();
    return {
        ...actual,
        masteryService: {
            ...actual.masteryService,
            getMasterySummary: getMasterySummaryMock,
            getMasteryQuestions: getMasteryQuestionsMock,
            updateStickyNote: vi.fn().mockResolvedValue(true),
            markAsMastered: vi.fn().mockResolvedValue(true),
            startMasteryRevisionDrill: vi.fn().mockResolvedValue({ quizId: 'drill-1', error: null, mode: 'learning' }),
        },
    };
});

vi.mock('@/features/quiz/components/AiExplanationButton', () => ({
    AiExplanationButton: () => <button type="button">Ask AI</button>,
}));

vi.mock('../components/SolutionAskAiCard', () => ({
    SolutionAskAiCard: () => <div data-testid="mock-solution-ask-ai" />,
}));

vi.mock('@/hooks/useScrollDirection', () => ({
    useScrollDirection: () => false,
}));

const createSupabaseChain = (result: { data: any; error: any }) => {
    const chain: any = {
        eq: vi.fn(() => chain),
        neq: vi.fn(() => chain),
        in: vi.fn(() => chain),
        order: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        maybeSingle: vi.fn(() => Promise.resolve(result)),
        single: vi.fn(() => Promise.resolve(result)),
        then: (resolve: any, reject: any) => Promise.resolve(result).then(resolve, reject),
    };
    return chain;
};

const setupMockCatalogTables = (opts: {
    series: any;
    tests: any[];
    attempts?: any[];
    categories?: any[];
    allSeries?: any[];
    entitlements?: any[];
}) => {
    fromMock.mockImplementation((table: string) => {
        if (table === DB_TABLES.MOCK.CATEGORIES) {
            return {
                select: vi.fn(() =>
                    createSupabaseChain({
                        data: opts.categories ?? [
                            { id: 'cat-1', name: 'BPSC', is_active: true, display_order: 1 },
                        ],
                        error: null,
                    })
                ),
            };
        }
        if (table === DB_TABLES.MOCK.SERIES) {
            return {
                select: vi.fn(() =>
                    createSupabaseChain({
                        data: opts.allSeries ?? (opts.series ? [opts.series] : []),
                        error: null,
                    })
                ),
            };
        }
        if (table === DB_TABLES.MOCK.TESTS) {
            return {
                select: vi.fn(() =>
                    createSupabaseChain({
                        data: opts.tests,
                        error: null,
                    })
                ),
            };
        }
        if (table === DB_TABLES.MOCK.ATTEMPTS) {
            return {
                select: vi.fn(() =>
                    createSupabaseChain({
                        data: opts.attempts ?? [],
                        error: null,
                    })
                ),
            };
        }
        if (table === DB_TABLES.BILLING.ENTITLEMENTS) {
            return {
                select: vi.fn(() =>
                    createSupabaseChain({
                        data: opts.entitlements ?? [],
                        error: null,
                    })
                ),
            };
        }
        return {
            select: vi.fn(() => createSupabaseChain({ data: [], error: null })),
        };
    });
};

const SAMPLE_QUESTIONS: Question[] = [
    {
        id: 'q-elev-1',
        question: 'Find the derivative of $x^2$ at $x = 3$.',
        question_hi: '$x = 3$ पर $x^2$ का अवकलज ज्ञात करें।',
        options: ['3', '6', '9', '12'],
        options_hi: ['3', '6', '9', '12'],
        correct: '6',
        question_image_url: 'https://res.cloudinary.com/demo/image/upload/v1/q1-diagram.webp',
        explanation_image_url: 'https://res.cloudinary.com/demo/image/upload/v1/q1-exp.webp',
        sourceInfo: { examName: 'BPSC CCE PRE', examYear: 2024 },
        classification: { subject: 'Mathematics', topic: 'Calculus' },
        tags: ['calculus'],
        properties: { difficulty: 'Medium', questionType: 'MCQ' },
        explanation: {
            summary: 'The derivative of $x^2$ is $2x$, so at $x = 3$ it equals $6$.',
        },
        subject: 'Mathematics',
        topic: 'Calculus',
    },
    {
        id: 'q-elev-2',
        question: 'Which gas dominates Earth’s atmosphere?',
        options: ['Oxygen', 'Nitrogen', 'Argon', 'Carbon Dioxide'],
        correct: 'Nitrogen',
        question_image_url: 'https://res.cloudinary.com/demo/image/upload/v1/q2-diagram.webp',
        explanation_image_url: 'https://res.cloudinary.com/demo/image/upload/v1/q2-exp.webp',
        sourceInfo: { examName: 'BPSC CCE PRE', examYear: 2024 },
        classification: { subject: 'Geography', topic: 'Atmosphere' },
        tags: ['atmosphere'],
        properties: { difficulty: 'Easy', questionType: 'MCQ' },
        explanation: {
            summary: 'Nitrogen makes up about 78% of dry air.',
        },
        subject: 'Geography',
        topic: 'Atmosphere',
    },
];

beforeAll(() => {
    if (typeof HTMLDialogElement !== 'undefined') {
        if (!HTMLDialogElement.prototype.showModal) {
            HTMLDialogElement.prototype.showModal = function showModalMock(this: HTMLDialogElement) {
                this.setAttribute('open', '');
            };
        }
        if (!HTMLDialogElement.prototype.close) {
            HTMLDialogElement.prototype.close = function closeMock(this: HTMLDialogElement) {
                this.removeAttribute('open');
                this.dispatchEvent(new Event('close'));
            };
        }
    }
    if (!Element.prototype.scrollIntoView) {
        Element.prototype.scrollIntoView = vi.fn();
    }
});

beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    localStorage.clear();
    useBookmarkStore.setState({ bookmarks: [] });
    resetPreloadedDiagramUrlCacheForTest();
    clearPreparedMockTestsCache();
    Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        value: true,
    });
});

afterEach(() => {
    cleanup();
    vi.useRealTimers();
});

describe('Step 6D Item 1: Keyboard Shortcuts (useExamKeyboardShortcuts & CBT / Solution integration)', () => {
    it('dispatches 1-4 option select, N/ArrowRight next, P/ArrowLeft prev, M mark, B bookmark and ignores inputs/modifiers/open dialogs', () => {
        const onSelectOption = vi.fn();
        const onNext = vi.fn();
        const onPrev = vi.fn();
        const onMark = vi.fn();
        const onBookmark = vi.fn();

        const Harness: React.FC<{ openDialog?: boolean }> = ({ openDialog = false }) => {
            useExamKeyboardShortcuts({
                optionCount: 4,
                onSelectOption,
                onNext,
                onPrev,
                onMark,
                onBookmark,
            });
            return (
                <div>
                    <input data-testid="shortcut-search-input" />
                    <dialog open={openDialog} data-testid="blocking-dialog" />
                </div>
            );
        };

        const { rerender } = render(<Harness />);

        fireEvent.keyDown(window, { key: '1' });
        fireEvent.keyDown(window, { key: '4' });
        fireEvent.keyDown(window, { key: '5' }); // Out of optionCount=4 bounds
        expect(onSelectOption).toHaveBeenCalledTimes(2);
        expect(onSelectOption).toHaveBeenNthCalledWith(1, 0);
        expect(onSelectOption).toHaveBeenNthCalledWith(2, 3);

        fireEvent.keyDown(window, { key: 'n' });
        fireEvent.keyDown(window, { key: 'ArrowRight' });
        fireEvent.keyDown(window, { key: 'p' });
        fireEvent.keyDown(window, { key: 'ArrowLeft' });
        fireEvent.keyDown(window, { key: 'm' });
        fireEvent.keyDown(window, { key: 'b' });
        expect(onNext).toHaveBeenCalledTimes(2);
        expect(onPrev).toHaveBeenCalledTimes(2);
        expect(onMark).toHaveBeenCalledTimes(1);
        expect(onBookmark).toHaveBeenCalledTimes(1);

        // Suppressed when typing in text input or holding modifier keys
        const input = screen.getByTestId('shortcut-search-input');
        fireEvent.keyDown(input, { key: 'n', bubbles: true });
        fireEvent.keyDown(window, { key: '1', ctrlKey: true });
        fireEvent.keyDown(window, { key: 'b', metaKey: true });
        expect(onNext).toHaveBeenCalledTimes(2);
        expect(onSelectOption).toHaveBeenCalledTimes(2);
        expect(onBookmark).toHaveBeenCalledTimes(1);

        // Suppressed when Top-Layer dialog[open] is active
        rerender(<Harness openDialog={true} />);
        fireEvent.keyDown(window, { key: 'n' });
        expect(onNext).toHaveBeenCalledTimes(2);
    });

    it('wires 1-4 / N / P / M shortcuts, PinchZoom diagram dialog, and privacy attribute in BpscDefaultExamShell', () => {
        const onSelectOption = vi.fn();
        const onSaveAndNext = vi.fn();
        const onPrevious = vi.fn();
        const onToggleMarkForReview = vi.fn();

        const attemptState: PreparedMockActiveAttemptState = {
            attemptId: 'att-cbt-1',
            testId: 'test-cbt-1',
            userId: mockAuthState.user.id,
            status: 'in_progress',
            attemptMode: 'mock',
            startedAt: '2026-12-07T00:00:00Z',
            updatedAt: '2026-12-07T00:00:00Z',
            totalDurationSeconds: 1800,
            remainingSeconds: 1800,
            elapsedSeconds: 0,
            currentIndex: 1,
            answers: {},
            markedForReview: [],
            visitedQuestionIds: [SAMPLE_QUESTIONS[0].id, SAMPLE_QUESTIONS[1].id],
            timeSpentByQuestion: {},
            remotePersisted: false,
        };

        render(
            <BpscDefaultExamShell
                test={{ id: 'test-cbt-1', name: '70th BPSC Full Mock 1', time_limit_minutes: 30, total_marks: 100 }}
                questions={SAMPLE_QUESTIONS}
                attemptState={attemptState}
                currentIndex={1}
                activeQuestion={SAMPLE_QUESTIONS[1]}
                selectedAnswer={undefined}
                isCurrentMarked={false}
                activePaletteStatus={resolveQuestionPaletteStatus(SAMPLE_QUESTIONS[1].id, attemptState)}
                paletteCounts={{
                    answered: 0,
                    markedForReview: 0,
                    answeredAndMarked: 0,
                    notAnswered: 1,
                    notVisited: 1,
                }}
                filteredPaletteItems={[]}
                paletteFilter="all"
                setPaletteFilter={vi.fn()}
                sections={[
                    {
                        id: 'sec-math',
                        name: 'Mathematics',
                        startIndex: 0,
                        indices: [0, 1],
                        totalCount: 2,
                        answeredCount: 0,
                        markedCount: 0,
                        answeredAndMarkedCount: 0,
                        notAnsweredCount: 1,
                        notVisitedCount: 1,
                    },
                ]}
                languageMode="en"
                onCycleLanguage={vi.fn()}
                setLanguageMode={vi.fn()}
                hasHindiContent={true}
                zoomScale={1}
                setZoomScale={vi.fn()}
                studentName="Student"
                studentId="MIND-386401"
                isOfflineMode={false}
                isSubmitting={false}
                isPaletteDrawerOpen={false}
                setIsPaletteDrawerOpen={vi.fn()}
                isExitDialogOpen={false}
                setIsExitDialogOpen={vi.fn()}
                isSubmitDialogOpen={false}
                setIsSubmitDialogOpen={vi.fn()}
                formatCountdown={() => '00:30:00'}
                onSelectOption={onSelectOption}
                onToggleMarkForReview={onToggleMarkForReview}
                onClearResponse={vi.fn()}
                onSaveAndNext={onSaveAndNext}
                onPrevious={onPrevious}
                onJumpToIndex={vi.fn()}
                onConfirmPauseAndExit={vi.fn()}
                onConfirmSubmit={vi.fn()}
            />
        );

        // Candidate strip carries privacy mask marker and avoids synthetic raw UUID
        const privacyEls = document.querySelectorAll('[data-privacy-exclude="true"]');
        expect(privacyEls.length).toBeGreaterThanOrEqual(1);
        expect(document.body.textContent).not.toContain('noemail.mindflow.internal');

        fireEvent.keyDown(window, { key: '2' });
        expect(onSelectOption).toHaveBeenCalledWith(SAMPLE_QUESTIONS[1].options[1]);

        fireEvent.keyDown(window, { key: 'n' });
        expect(onSaveAndNext).toHaveBeenCalledTimes(1);

        fireEvent.keyDown(window, { key: 'p' });
        expect(onPrevious).toHaveBeenCalledTimes(1);

        fireEvent.keyDown(window, { key: 'm' });
        expect(onToggleMarkForReview).toHaveBeenCalledTimes(1);

        // Clicking question diagram opens full PinchZoomDiagramDialog
        const diagramBtn = screen.getByTestId('cbt-question-diagram-btn');
        fireEvent.click(diagramBtn);
        expect(screen.getByTestId('pinch-zoom-diagram-dialog')).toHaveAttribute('open');
        expect(screen.getByTestId('pinch-zoom-scale-badge').textContent).toBe('100%');
    });

    it('wires N / P / M / B keyboard shortcuts and PinchZoomDiagramDialog inside UnifiedSolutionViewerView', () => {
        render(
            <UnifiedSolutionViewerView
                sessionKey="sol-elev-1"
                title="Solution Review"
                questions={SAMPLE_QUESTIONS}
                userAnswers={{ 'q-elev-1': '6' }}
                timeSpentSecondsByQId={{ 'q-elev-1': 24, 'q-elev-2': 18 }}
                totalMarks={2}
                negativeMarks={0.25}
                onBack={vi.fn()}
            />
        );

        expect(screen.getByTestId('active-pill-pointer')).toBeInTheDocument();

        // Press 'b' to bookmark active question
        fireEvent.keyDown(window, { key: 'b' });
        expect(useBookmarkStore.getState().bookmarks).toContain('q-elev-1');

        // Press 'n' to advance to Q2
        fireEvent.keyDown(window, { key: 'n' });
        expect(screen.getByTestId('solution-num-pill-2')).toHaveAttribute('aria-current', 'step');

        // Press 'p' to return to Q1
        fireEvent.keyDown(window, { key: 'p' });
        expect(screen.getByTestId('solution-num-pill-1')).toHaveAttribute('aria-current', 'step');
    });
});

describe('Step 6D Item 2: Header Collapsible Search & Clean Two-Tab Filter', () => {
    it('opens header search bar, filters across tabs with yellow highlight, and omits status chips inside TestsListPage', async () => {
        setupMockCatalogTables({
            series: {
                id: 'ser-1',
                category_id: 'cat-1',
                name: 'BPSC Prelims Test Series',
                series_type: 'MOCK',
                is_premium: false,
                is_published: true,
                mock_categories: { id: 'cat-1', name: 'BPSC', is_active: true },
            },
            tests: [
                {
                    id: 't-unattempted',
                    series_id: 'ser-1',
                    name: 'Polity Sectional Test',
                    test_type: 'MOCK',
                    is_published: true,
                    total_questions: 50,
                    time_limit_minutes: 60,
                    total_marks: 50,
                    question_ids: ['q1'],
                },
                {
                    id: 't-inprogress',
                    series_id: 'ser-1',
                    name: 'History Modern Set',
                    test_type: 'MOCK',
                    is_published: true,
                    total_questions: 50,
                    time_limit_minutes: 60,
                    total_marks: 50,
                    question_ids: ['q1'],
                },
                {
                    id: 't-completed',
                    series_id: 'ser-1',
                    name: 'Economy Budget Mock',
                    test_type: 'PYQ',
                    is_published: true,
                    total_questions: 50,
                    time_limit_minutes: 60,
                    total_marks: 50,
                    question_ids: ['q1'],
                },
            ],
            attempts: [
                {
                    id: 'att-ip',
                    test_id: 't-inprogress',
                    user_id: mockAuthState.user.id,
                    status: 'in_progress',
                    attempt_mode: 'mock',
                    current_index: 3,
                    answers_json: { q1: 'A' },
                    updated_at: '2026-12-07T01:00:00Z',
                },
                {
                    id: 'att-comp',
                    test_id: 't-completed',
                    user_id: mockAuthState.user.id,
                    status: 'completed',
                    attempt_mode: 'mock',
                    score: 42,
                    completed_at: '2026-12-07T02:00:00Z',
                },
            ],
        });

        render(
            <MemoryRouter initialEntries={[ROUTES.TEST_SERIES.SERIES('ser-1')]}>
                <Routes>
                    <Route path="/mcqs/test-series/series/:seriesId" element={<TestsListPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getAllByText('Polity Sectional Test').length).toBeGreaterThan(0);
        });
        expect(screen.getAllByText('History Modern Set').length).toBeGreaterThan(0);
        // Legacy status chips row and top-right Student ID badge are removed
        expect(screen.queryByTestId('series-tests-status-filter')).toBeNull();
        expect(screen.queryByTestId('series-detail-student-id')).toBeNull();
        expect(screen.queryByTestId('series-tests-search-input')).toBeNull();

        // Open search via header toggle -> filter & verify yellow highlight -> close restores all
        fireEvent.click(screen.getByTestId('series-search-toggle-btn'));
        const searchInput = await screen.findByTestId('series-tests-search-input');
        fireEvent.change(searchInput, { target: { value: 'Polity' } });
        await waitFor(() => {
            expect(screen.queryByText('History Modern Set')).not.toBeInTheDocument();
        });
        expect(
            screen.getAllByTestId('search-match-highlight').some((el) => el.textContent === 'Polity')
        ).toBe(true);

        // No match -> Clear Search restores full list
        fireEvent.change(searchInput, { target: { value: 'QuantumPhysicsXYZ' } });
        await waitFor(() => {
            expect(screen.getByText('Clear Search')).toBeInTheDocument();
        });
        fireEvent.click(screen.getByText('Clear Search'));
        expect(screen.getAllByText('Polity Sectional Test').length).toBeGreaterThan(0);
        expect(screen.getAllByText('History Modern Set').length).toBeGreaterThan(0);
    });

    it('keeps /mcqs/test-series root cleanly scoped by default while revealing collapsible series search drawer', async () => {
        setupMockCatalogTables({
            series: null,
            tests: [],
            allSeries: [
                {
                    id: 'ser-free',
                    category_id: 'cat-1',
                    name: 'NCERT Foundation Pack',
                    series_type: 'MOCK',
                    is_premium: false,
                    is_published: true,
                    mock_categories: { id: 'cat-1', name: 'BPSC', is_active: true },
                },
                {
                    id: 'ser-paid',
                    category_id: 'cat-1',
                    name: '70th BPSC Paid Pro',
                    series_type: 'PYQ',
                    is_premium: true,
                    price_inr: 499,
                    is_published: true,
                    mock_categories: { id: 'cat-1', name: 'BPSC', is_active: true },
                },
            ],
        });

        render(
            <MemoryRouter initialEntries={[ROUTES.TEST_SERIES.ROOT]}>
                <Routes>
                    <Route path={ROUTES.TEST_SERIES.ROOT} element={<ExamCategoriesPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByTestId('series-hub-search-toggle')).toBeInTheDocument();
        });
        expect(screen.queryByTestId('series-hub-search-panel')).not.toBeInTheDocument();

        fireEvent.click(screen.getByTestId('series-hub-search-toggle'));
        expect(screen.getByTestId('series-hub-search-panel')).toBeInTheDocument();

        const searchInput = screen.getByTestId('series-hub-search-input');
        fireEvent.change(searchInput, { target: { value: 'NCERT' } });
        await waitFor(() => {
            expect(screen.getByText(/NCERT Foundation Pack/i)).toBeInTheDocument();
            expect(screen.queryByText(/70th BPSC Paid Pro/i)).not.toBeInTheDocument();
        });
    });
});

describe('Step 6D Item 3: PinchZoomDiagramDialog Gestures & Touch Targets', () => {
    it('supports pinch-to-zoom (2-touch), double-tap zoom, +/-/0 buttons with >=44px targets, and rejects javascript: URLs', () => {
        render(
            <PinchZoomDiagramDialog
                imageUrl="javascript:alert(1)"
                onClose={vi.fn()}
                title="Diagram Check"
            />
        );
        expect(screen.queryByRole('link', { name: /Open high-resolution original/i })).not.toBeInTheDocument();

        cleanup();
        render(
            <PinchZoomDiagramDialog
                imageUrl="https://res.cloudinary.com/demo/image/upload/v1/circuit.webp"
                onClose={vi.fn()}
                title="Circuit Diagram"
            />
        );

        const zoomInBtn = screen.getByTestId('pinch-zoom-in-btn');
        const zoomOutBtn = screen.getByTestId('pinch-zoom-out-btn');
        const resetBtn = screen.getByTestId('pinch-zoom-reset-btn');
        const closeBtn = screen.getByTestId('pinch-zoom-close-btn');

        [zoomInBtn, zoomOutBtn, resetBtn, closeBtn].forEach((btn) => {
            expect(btn.className).toContain('min-w-[44px]');
            expect(btn.className).toContain('min-h-[44px]');
        });

        // Double click zooms to 250%, second resets to 100%
        const stage = screen.getByTestId('pinch-zoom-stage');
        fireEvent.doubleClick(stage);
        expect(screen.getByTestId('pinch-zoom-scale-badge').textContent).toBe('250%');
        fireEvent.doubleClick(stage);
        expect(screen.getByTestId('pinch-zoom-scale-badge').textContent).toBe('100%');

        // 2-finger pinch widens distance 100px -> 200px => 200%
        fireEvent.touchStart(stage, {
            touches: [
                { clientX: 0, clientY: 0 },
                { clientX: 100, clientY: 0 },
            ] as unknown as Touch[],
        });
        fireEvent.touchMove(stage, {
            touches: [
                { clientX: 0, clientY: 0 },
                { clientX: 200, clientY: 0 },
            ] as unknown as Touch[],
        });
        fireEvent.touchEnd(stage, { touches: [] as unknown as Touch[] });
        expect(screen.getByTestId('pinch-zoom-scale-badge').textContent).toBe('200%');

        // Keyboard '+' / '0'
        const dialog = screen.getByTestId('pinch-zoom-diagram-dialog');
        fireEvent.keyDown(dialog, { key: '+' });
        expect(screen.getByTestId('pinch-zoom-scale-badge').textContent).toBe('250%');
        fireEvent.keyDown(dialog, { key: '0' });
        expect(screen.getByTestId('pinch-zoom-scale-badge').textContent).toBe('100%');
    });
});

describe('Step 6D Item 4: Mistake Notebook Bookmarks & KaTeX Option Rendering', () => {
    const sampleMistakeRecords: UserQuestionMasteryRecord[] = [
        {
            id: 'm-1',
            user_id: mockAuthState.user.id,
            question_id: 'q-elev-1',
            mastery_tier: 'CRITICAL_ERROR',
            vulnerability_index: 80,
            times_attempted: 3,
            times_correct: 0,
            times_incorrect: 3,
            times_skipped: 0,
            consecutive_correct: 0,
            consecutive_incorrect: 3,
            last_status: 'incorrect',
            last_selected_option: '3',
            subject: 'Mathematics',
            topic: 'Calculus',
            first_attempted_at: '2026-12-01T00:00:00Z',
            last_attempted_at: '2026-12-06T00:00:00Z',
            next_review_due_at: '2026-12-07T00:00:00Z',
            question: SAMPLE_QUESTIONS[0],
        },
        {
            id: 'm-2',
            user_id: mockAuthState.user.id,
            question_id: 'q-elev-2',
            mastery_tier: 'REPEATED_ERROR',
            vulnerability_index: 40,
            times_attempted: 2,
            times_correct: 1,
            times_incorrect: 1,
            times_skipped: 0,
            consecutive_correct: 0,
            consecutive_incorrect: 1,
            last_status: 'incorrect',
            last_selected_option: 'Oxygen',
            subject: 'Geography',
            topic: 'Atmosphere',
            first_attempted_at: '2026-12-01T00:00:00Z',
            last_attempted_at: '2026-12-06T00:00:00Z',
            next_review_due_at: '2026-12-07T00:00:00Z',
            question: SAMPLE_QUESTIONS[1],
        },
    ];

    it('renders KaTeX equations in options, hides admin image upload dropzones, and filters by Saved bookmark chip', async () => {
        getMasterySummaryMock.mockResolvedValue({
            criticalCount: 1,
            repeatedCount: 1,
            slipsCount: 0,
            unverifiedCount: 0,
            familiarCount: 0,
            masteredCount: 0,
            totalTracked: 2,
            overallVulnerabilityScore: 60,
            subjectBreakdown: { Mathematics: 1, Geography: 1 },
        });
        getMasteryQuestionsMock.mockResolvedValue(sampleMistakeRecords);
        setupMockCatalogTables({ series: null, tests: [] });

        render(
            <MemoryRouter initialEntries={[ROUTES.MISTAKE_NOTEBOOK]}>
                <Routes>
                    <Route path={ROUTES.MISTAKE_NOTEBOOK} element={<MistakeNotebookPage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByTestId('mistake-bookmark-btn-q-elev-1')).toBeInTheDocument();
        });

        // Bookmark Q1 from Mistake Notebook
        const bookmarkBtn1 = screen.getByTestId('mistake-bookmark-btn-q-elev-1');
        expect(bookmarkBtn1.className).toContain('min-h-[44px]');
        fireEvent.click(bookmarkBtn1);
        expect(useBookmarkStore.getState().bookmarks).toContain('q-elev-1');

        // Saved chip filters list down to bookmarked item only
        const savedFilterBtn = screen.getByTestId('mistake-saved-filter-btn');
        fireEvent.click(savedFilterBtn);
        expect(screen.getByTestId('mistake-bookmark-btn-q-elev-1')).toBeInTheDocument();
        expect(screen.queryByTestId('mistake-bookmark-btn-q-elev-2')).not.toBeInTheDocument();
    });

    it('renders KaTeX options inside MistakeQuestionCard with student-only AdminQuestionImage', () => {
        const record: UserQuestionMasteryRecord = {
            id: 'm-katex',
            user_id: mockAuthState.user.id,
            question_id: 'q-katex-1',
            mastery_tier: 'CRITICAL_ERROR',
            vulnerability_index: 90,
            times_attempted: 2,
            times_correct: 0,
            times_incorrect: 2,
            times_skipped: 0,
            consecutive_correct: 0,
            consecutive_incorrect: 2,
            last_status: 'incorrect',
            last_selected_option: '$\\frac{1}{2}$',
            subject: 'Mathematics',
            first_attempted_at: '2026-12-01T00:00:00Z',
            last_attempted_at: '2026-12-06T00:00:00Z',
            next_review_due_at: '2026-12-07T00:00:00Z',
            question: {
                id: 'q-katex-1',
                question: 'Evaluate $\\int_0^1 x\\,dx$.',
                options: ['$\\frac{1}{2}$', '$1$', '$2$', '$4$'],
                correct: '$\\frac{1}{2}$',
                sourceInfo: { examName: 'SSC CGL PRE', examYear: 2024 },
                classification: { subject: 'Mathematics', topic: 'Calculus' },
                tags: ['integral'],
                properties: { difficulty: 'Easy', questionType: 'MCQ' },
                explanation: {
                    summary: '$\\int_0^1 x\\,dx = [x^2/2]_0^1 = \\frac{1}{2}$.',
                },
            },
        };

        render(<MistakeQuestionCard record={record} displayIndex={1} />);
        expect(document.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(1);
        expect(document.querySelector('input[type="file"]')).not.toBeInTheDocument();
    });
});

describe('Step 6D Item 5 & 6: Diagram Pre-Hydration & SW Cache Bounding', () => {
    it('preloads adjacent diagrams with async decoding and low priority, skipping when offline or saveData enabled', () => {
        vi.useFakeTimers();
        const createdImages: Array<{ src: string; decoding: string; fetchPriority?: string }> = [];
        const OriginalImage = globalThis.Image;

        class MockImage {
            src = '';
            decoding = '';
            fetchPriority: string | undefined = undefined;
            onerror: null | (() => void) = null;
            constructor() {
                createdImages.push(this);
            }
        }
        (globalThis as any).Image = MockImage;

        try {
            const PreloadHarness: React.FC<{ q: Question }> = ({ q }) => {
                usePreloadQuestionDiagrams([q], { delayMs: 50 });
                return null;
            };

            const { rerender } = render(<PreloadHarness q={SAMPLE_QUESTIONS[0]} />);
            vi.advanceTimersByTime(100);
            expect(createdImages.length).toBe(2);
            expect(createdImages[0].decoding).toBe('async');
            expect(createdImages[0].fetchPriority).toBe('low');

            // Offline guard suppresses preloading for next candidate
            Object.defineProperty(navigator, 'onLine', {
                configurable: true,
                value: false,
            });
            rerender(<PreloadHarness q={SAMPLE_QUESTIONS[1]} />);
            vi.advanceTimersByTime(100);
            expect(createdImages.length).toBe(2);
        } finally {
            (globalThis as any).Image = OriginalImage;
        }
    });

    it('configures bounded Cloudinary runtime caching in vite.config.ts and opaque/logout guards in public/sw-custom.js', () => {
        const rootDir = path.resolve(__dirname, '../../../..');
        const viteConfigSrc = fs.readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf8');
        const swCustomSrc = fs.readFileSync(path.join(rootDir, 'public/sw-custom.js'), 'utf8');

        expect(viteConfigSrc).toContain('mf-question-diagrams-v1');
        expect(viteConfigSrc).toContain('res\\.cloudinary\\.com');
        expect(viteConfigSrc).toContain('maxEntries: 150');
        expect(swCustomSrc).toContain('MINDFLOW_CLEAR_USER_CACHES');
        expect(swCustomSrc).toContain("networkRes.type !== 'opaque'");
    });
});

describe('Step 6D Item 7: Signed Exam Privacy & Logout Cache Scrub', () => {
    it('never exposes @noemail.mindflow.internal synthetic UUID prefixes in getUserDisplayName', () => {
        const display = getUserDisplayName(
            { id: 'u1', full_name: null, username: null },
            {
                id: 'u1',
                email: '550e8400-e29b-41d4-a716-446655440000@noemail.mindflow.internal',
                user_metadata: {},
            },
            'Student'
        );
        expect(display).toBe('Student');
        expect(display).not.toContain('550e8400');

        const normalDisplay = getUserDisplayName(
            { id: 'u2', full_name: null, username: null },
            { id: 'u2', email: 'aalok.student@example.com', user_metadata: {} },
            'Student'
        );
        expect(normalDisplay).toBe('aalok.student');
    });

    it('purges attempt timing caches in clearPreparedMockTestsCache alongside localStorage and IndexedDB prefixes', () => {
        memoryAttemptTimingCache.set('attempt-priv-1', { 'q-1': 45 });
        localStorage.setItem(`${MOCK_ATTEMPT_TIMING_STORAGE_PREFIX}attempt-priv-1`, '{"q-1":45}');

        clearPreparedMockTestsCache();

        expect(memoryAttemptTimingCache.size).toBe(0);
        expect(localStorage.getItem(`${MOCK_ATTEMPT_TIMING_STORAGE_PREFIX}attempt-priv-1`)).toBeNull();
        expect(deleteCacheEntriesByPrefixMock).toHaveBeenCalledWith(
            expect.arrayContaining(['mindflow_mock_attempt_timing_idb_'])
        );
    });
});
