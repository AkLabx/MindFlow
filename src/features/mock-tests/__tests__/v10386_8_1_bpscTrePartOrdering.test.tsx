/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
    BPSC_TRE_SECTION_TEMPLATES,
    resolveActiveTestPaperSlice,
    resolveEffectiveMeritTotalMarks,
    stripLanguageTrackStemPrefix,
    type MockTestSectionConfig,
} from '../utils/testBlueprint';
import {
    computePreparedMockScore,
    computePreparedMockSubjectBreakdown,
    clearPreparedMockTestsCache,
} from '../api/mockTestsApi';
import { sortQuestionsByOfficialPaperOrder } from '@/features/quiz/services/questionService';
import { BpscDefaultExamShell } from '../components/cbt/BpscDefaultExamShell';
import type { CbtSectionSummary } from '../components/cbt/types';
import { SelectedQuestionsPanel } from '@/features/admin/question-builder/components/SelectedQuestionsPanel';
import { UnifiedResultHubView } from '../components/UnifiedResultHubView';
import { UnifiedSolutionViewerView } from '../components/UnifiedSolutionViewerView';
import type { Question } from '@/types/models';
import type { QuestionLightweight } from '@/features/admin/question-builder/types/questionBuilder.types';

const {
    fromMock,
    rpcMock,
    getCacheEntryMock,
    setCacheEntryMock,
    mockUser,
    mockProfile,
    showToastMock,
} = vi.hoisted(() => ({
    fromMock: vi.fn(),
    rpcMock: vi.fn(),
    getCacheEntryMock: vi.fn().mockResolvedValue(null),
    setCacheEntryMock: vi.fn().mockResolvedValue(undefined),
    mockUser: { id: '00000000-0000-4000-8000-000000000386', email: 'tre3@mindflow.app' },
    mockProfile: {
        id: '00000000-0000-4000-8000-000000000386',
        role: 'student',
        student_id: 'MIND-386801',
        full_name: 'TRE Aspirant',
    },
    showToastMock: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({
    SUPABASE_URL: 'https://sjcfagpjstbfxuiwhlps.supabase.co',
    supabase: {
        from: fromMock,
        rpc: rpcMock,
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
        getActiveSession: vi.fn().mockResolvedValue(null),
        getAllBookmarks: vi.fn().mockResolvedValue([]),
        saveBookmark: vi.fn().mockResolvedValue(undefined),
        removeBookmark: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('@/features/auth', () => ({
    useAuth: () => ({
        user: mockUser,
        profile: mockProfile,
        roles: ['student'],
        isAdmin: false,
        loading: false,
    }),
}));

vi.mock('@/features/auth/context/AuthContext', () => ({
    useAuth: () => ({
        user: mockUser,
        profile: mockProfile,
        roles: ['student'],
        isAdmin: false,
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

vi.mock('@/stores/useNotificationStore', () => {
    const storeState = { showToast: showToastMock, toasts: [] };
    const useNotificationStore = Object.assign(
        (selector?: (state: typeof storeState) => unknown) =>
            typeof selector === 'function' ? selector(storeState) : storeState,
        { getState: () => storeState }
    );
    return {
        useNotificationStore,
        useNotification: () => ({
            showToast: showToastMock,
        }),
    };
});

function makeQuestion(overrides: Partial<Question> & { id: string }): Question {
    const q: Question = {
        id: overrides.id,
        v1_id: overrides.v1_id,
        subject: overrides.subject ?? 'English',
        question: overrides.question ?? `Stem for ${overrides.id}`,
        question_hi: overrides.question_hi ?? `प्रश्न ${overrides.id}`,
        options: overrides.options ?? [
            'Option Alpha',
            'Option Beta',
            'Option Gamma',
            'More than one of the above',
            'None of the above',
        ],
        options_hi: overrides.options_hi ?? [
            'विकल्प A',
            'विकल्प B',
            'विकल्प C',
            'उपर्युक्त में से एक से अधिक',
            'उपर्युक्त में से कोई नहीं',
        ],
        correct: overrides.correct ?? 'Option Alpha',
        explanation: overrides.explanation ?? { summary: `Summary for ${overrides.id}` },
        tags: [],
        sourceInfo: { examName: 'BPSC TRE 3.0', examYear: 2024, examDateShift: 'Class 11-12 (Jul 2024)' },
        classification: { subject: overrides.subject ?? 'English', topic: 'General' },
        properties: { difficulty: 'Medium', questionType: 'MCQ' },
        paper_part: overrides.paper_part ?? null,
        paper_question_no: overrides.paper_question_no ?? null,
        paper_label: overrides.paper_label ?? null,
    };
    return q;
}

function build150QuestionTreDataset() {
    const questions: Question[] = [];
    const part1Ids: string[] = [];
    const part2Ids: string[] = [];
    const part3Ids: string[] = [];

    // Part I (1..30): Q.1..7 ENG1..7, Q.8 LR100, Q.9..30 HIN1..22
    for (let i = 1; i <= 30; i += 1) {
        const id = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
        part1Ids.push(id);
        if (i <= 7) {
            questions.push(
                makeQuestion({
                    id,
                    v1_id: `ENG${i}`,
                    subject: 'English',
                    paper_part: 'Part-I: Language',
                    paper_question_no: i,
                    paper_label: `E-${i}`,
                    question: i === 1 ? 'Why is Kerala just the place for you if you love variety?' : `English Q.${i}`,
                })
            );
        } else if (i === 8) {
            questions.push(
                makeQuestion({
                    id,
                    v1_id: 'LR100',
                    subject: 'Reasoning',
                    paper_part: 'Part-I: Language',
                    paper_question_no: 8,
                    paper_label: 'E-8',
                    question: 'If 30th April is Tuesday, what day of the week would be 10th May?',
                })
            );
        } else {
            const hIdx = i - 8;
            questions.push(
                makeQuestion({
                    id,
                    v1_id: `HIN${hIdx}`,
                    subject: 'Hindi',
                    paper_part: 'Part-I: Language',
                    paper_question_no: i,
                    paper_label: `H-${i}`,
                    question: `[Hindi Language Question] Translate ${hIdx}`,
                    question_hi: `हिन्दी व्याकरण प्रश्न ${i}`,
                })
            );
        }
    }

    // Part II (31..70): 8 Mathematics, 12 Geography, 20 History
    for (let i = 31; i <= 70; i += 1) {
        const id = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
        part2Ids.push(id);
        const subject = i <= 38 ? 'Mathematics' : i <= 50 ? 'Geography' : 'History';
        questions.push(
            makeQuestion({
                id,
                v1_id: subject === 'Mathematics' ? `MAT${i}` : subject === 'Geography' ? `GEO${i}` : `HIS${i}`,
                subject,
                paper_part: 'Part-II: General Studies',
                paper_question_no: i,
                paper_label: `Q.${i}`,
                question: `General Studies Question ${i}`,
            })
        );
    }

    // Part III (71..150): English Subject
    for (let i = 71; i <= 150; i += 1) {
        const id = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
        part3Ids.push(id);
        questions.push(
            makeQuestion({
                id,
                v1_id: `ENG${i - 63}`,
                subject: 'English',
                paper_part: 'Part-III: English Subject',
                paper_question_no: i,
                paper_label: `Q.${i}`,
                question: `English Literature Question ${i}`,
            })
        );
    }

    const sections: MockTestSectionConfig[] = [
        {
            ...BPSC_TRE_SECTION_TEMPLATES[0],
            questionIds: part1Ids,
        },
        {
            ...BPSC_TRE_SECTION_TEMPLATES[1],
            questionIds: part2Ids,
        },
        {
            ...BPSC_TRE_SECTION_TEMPLATES[2],
            title: 'Part-III: English Subject',
            shortTitle: 'Part III · English',
            questionIds: part3Ids,
        },
    ];

    const test = {
        id: 'df6fa93d-392d-496e-a646-fd9a203a1ba2',
        name: 'Language, GS and English-Class 11-12 (Jul 2024)',
        total_marks: 150,
        merit_total_marks: 120,
        passing_marks: 9,
        negative_marks: 0,
        duration_minutes: 150,
        scoring_mode: 'qualifying_plus_merit' as const,
        question_ids: [...part1Ids, ...part2Ids, ...part3Ids],
        sections,
    };

    return { questions, test, part1Ids, part2Ids, part3Ids };
}

describe('v1.0.386.8.1 BPSC TRE Fixed Part Ordering, Qualifying Merit & UI Integration', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        clearPreparedMockTestsCache();
        window.localStorage.clear();
    });

    afterEach(() => {
        cleanup();
    });

    it('resolves exact fixed Part-I -> Part-II -> Part-III paper order even from shuffled DB rows & supports track switching', async () => {
        const { questions, test, part1Ids } = build150QuestionTreDataset();
        const reversedInput = [...questions].reverse();

        const resolved = resolveActiveTestPaperSlice(test, reversedInput);
        expect(resolved.activeQuestions).toHaveLength(150);
        expect(resolved.activeQuestions[0].paper_label).toBe('E-1');
        expect(resolved.activeQuestions[7].v1_id).toBe('LR100');
        expect(resolved.activeQuestions[7].paper_label).toBe('E-8');
        expect(resolved.activeQuestions[8].paper_label).toBe('H-9');
        expect(resolved.activeQuestions[30].paper_label).toBe('Q.31');
        expect(resolved.activeQuestions[70].paper_label).toBe('Q.71');
        expect(resolved.activeQuestions[149].paper_label).toBe('Q.150');
        expect(resolved.sections.map((s) => s.questionIds.length)).toEqual([30, 40, 80]);

        // Test multi-track Part-I switching (Compulsory E-1..E-8 + Track U-9..U-30)
        const urduIds = Array.from({ length: 22 }, (_, idx) => `urdu-${idx + 9}`);
        const urduQuestions = urduIds.map((id, idx) =>
            makeQuestion({
                id,
                subject: 'Urdu',
                question: `Urdu Q.${idx + 9}`,
                paper_label: `U-${idx + 9}`,
                paper_question_no: idx + 9,
            })
        );

        const trackedTest = {
            ...test,
            sections: [
                {
                    ...test.sections[0],
                    questionIds: part1Ids.slice(0, 8),
                    languageTracks: {
                        defaultTrackId: 'hindi',
                        tracks: [
                            { id: 'hindi', label: 'Hindi (H-9 to H-30)', questionIds: part1Ids.slice(8) },
                            { id: 'urdu', label: 'Urdu (U-9 to U-30)', questionIds: urduIds },
                        ],
                    },
                },
                test.sections[1],
                test.sections[2],
            ],
        };

        const urduResolved = resolveActiveTestPaperSlice(
            trackedTest,
            [...questions, ...urduQuestions],
            'urdu'
        );
        expect(urduResolved.hasLanguageTrackChoice).toBe(true);
        expect(urduResolved.selectedTrackId).toBe('urdu');
        expect(urduResolved.activeQuestions).toHaveLength(150);
        expect(urduResolved.activeQuestions[8].id).toBe('urdu-9');
        expect(urduResolved.paperLabelByQId['urdu-9']).toBe('U-9');
        expect(urduResolved.activeQuestions[30].paper_label).toBe('Q.31');

        // Official paper sort utility for Learning / Custom Quiz
        const sortedForQuiz = await sortQuestionsByOfficialPaperOrder(reversedInput);
        expect(sortedForQuiz[0].paper_question_no).toBe(1);
        expect(sortedForQuiz[7].v1_id).toBe('LR100');
        expect(sortedForQuiz[149].paper_question_no).toBe(150);

        expect(resolved.paperLabelByQId[part1Ids[0]]).toBe('E-1');
        expect(resolved.paperLabelByQId[part1Ids[7]]).toBe('E-8');
        expect(resolved.paperLabelByQId[part1Ids[8]]).toBe('H-9');
    });

    it('computes qualifying_plus_merit score out of 120 with 9/30 Part-I threshold & sub-subject GS breakdown', () => {
        const { questions, test } = build150QuestionTreDataset();
        const resolved = resolveActiveTestPaperSlice(test, questions);

        // Give 35 correct in Part-II, 60 correct in Part-III (= 95/120 Merit)
        const meritAnswers: Record<string, string> = {};
        for (let i = 30; i < 65; i += 1) {
            meritAnswers[questions[i].id] = questions[i].correct;
        }
        for (let i = 70; i < 130; i += 1) {
            meritAnswers[questions[i].id] = questions[i].correct;
        }
        // Mark wrong options in remaining questions -> negativeMarks: 0 must not deduct
        meritAnswers[questions[69].id] = 'None of the above';

        // Scenario A: 8 correct in Part-I (< 9) -> NOT QUALIFIED
        const failAnswers = { ...meritAnswers };
        for (let i = 0; i < 8; i += 1) {
            failAnswers[questions[i].id] = questions[i].correct;
        }

        const failScore = computePreparedMockScore({
            questions,
            answers: failAnswers,
            totalMarks: 150,
            passingMarks: 9,
            negativeMarks: 0,
            test,
        });
        expect(resolveEffectiveMeritTotalMarks(test)).toBe(120);
        expect(failScore.scoringMode).toBe('qualifying_plus_merit');
        expect(failScore.isQualified).toBe(false);
        expect(failScore.passed).toBe(false);
        expect(failScore.score).toBe(95);
        expect(failScore.meritScore).toBe(95);
        expect(failScore.meritTotalMarks).toBe(120);
        expect(failScore.rawTotalScore).toBe(103);
        expect(failScore.rawTotalMarks).toBe(150);
        expect(failScore.negativeDeduction).toBe(0);
        expect(failScore.qualifyingSections?.[0].score).toBe(8);
        expect(failScore.qualifyingSections?.[0].qualified).toBe(false);

        // Scenario B: 9 correct in Part-I (exact 30% passing threshold) -> QUALIFIED
        const passAnswers = {
            ...failAnswers,
            [questions[8].id]: questions[8].correct,
        };
        const passScore = computePreparedMockScore({
            questions,
            answers: passAnswers,
            totalMarks: 150,
            passingMarks: 9,
            negativeMarks: 0,
            test,
        });
        expect(passScore.isQualified).toBe(true);
        expect(passScore.passed).toBe(true);
        expect(passScore.score).toBe(95);
        expect(passScore.qualifyingSections?.[0].score).toBe(9);
        expect(passScore.qualifyingSections?.[0].qualified).toBe(true);

        // Part-wise breakdown with nested GS subjects
        const breakdown = computePreparedMockSubjectBreakdown(
            resolved.activeQuestions,
            passAnswers,
            1,
            0,
            null,
            resolved.sections
        );
        expect(breakdown).toHaveLength(3);
        expect(breakdown[0].sectionRole).toBe('qualifying');
        expect(breakdown[0].qualified).toBe(true);
        expect(breakdown[1].subject).toBe('Part-II: General Studies');
        expect(breakdown[1].subRows?.map((r) => r.subject)).toEqual([
            'History',
            'Geography',
            'Mathematics',
        ]);
    });

    it('renders sticky Part tabs rail, A-E options, Part palette grouping & cleans Hindi prefixes in BpscDefaultExamShell', () => {
        const { questions, test } = build150QuestionTreDataset();
        const resolved = resolveActiveTestPaperSlice(test, questions);
        const cbtSections: CbtSectionSummary[] = resolved.sections.map((sec) => ({
            id: sec.id,
            name: sec.title,
            shortName: sec.shortTitle,
            role: sec.role,
            startIndex: sec.startIndex,
            indices: sec.indices,
            totalCount: sec.indices.length,
            answeredCount: 0,
            markedCount: 0,
            answeredAndMarkedCount: 0,
            notAnsweredCount: 0,
            notVisitedCount: sec.indices.length,
        }));

        const onJumpToIndex = vi.fn();
        const activeQuestion = resolved.activeQuestions[8]; // H-9 ([Hindi Language Question] prefix!)

        render(
            <BpscDefaultExamShell
                test={test}
                questions={resolved.activeQuestions}
                attemptState={{
                    attemptId: 'attempt-386',
                    testId: test.id,
                    userId: mockUser.id,
                    attemptMode: 'mock',
                    currentIndex: 8,
                    totalDurationSeconds: 9000,
                    remainingSeconds: 8900,
                    elapsedSeconds: 100,
                    answers: {},
                    markedForReview: [],
                    visitedQuestionIds: [activeQuestion.id],
                    timeSpentByQuestion: {},
                    startedAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                    remotePersisted: true,
                    status: 'in_progress',
                }}
                currentIndex={8}
                activeQuestion={activeQuestion}
                selectedAnswer={undefined}
                isCurrentMarked={false}
                activePaletteStatus="not_answered"
                paletteCounts={{
                    answered: 0,
                    notAnswered: 1,
                    markedForReview: 0,
                    answeredAndMarked: 0,
                    notVisited: 149,
                }}
                filteredPaletteItems={resolved.activeQuestions.map((q, idx) => ({
                    question: q,
                    index: idx,
                    status: idx === 8 ? 'not_answered' : 'not_visited',
                }))}
                paletteFilter="all"
                setPaletteFilter={vi.fn()}
                sections={cbtSections}
                paperLabelByQId={resolved.paperLabelByQId}
                languageMode="bilingual"
                onCycleLanguage={vi.fn()}
                setLanguageMode={vi.fn()}
                hasHindiContent={true}
                zoomScale={1}
                setZoomScale={vi.fn()}
                studentName={mockProfile.full_name}
                studentId={mockProfile.student_id}
                isOfflineMode={false}
                isSubmitting={false}
                isPaletteDrawerOpen={false}
                setIsPaletteDrawerOpen={vi.fn()}
                isExitDialogOpen={false}
                setIsExitDialogOpen={vi.fn()}
                isSubmitDialogOpen={false}
                setIsSubmitDialogOpen={vi.fn()}
                formatCountdown={() => '02:28:20'}
                onSelectOption={vi.fn()}
                onToggleMarkForReview={vi.fn()}
                onClearResponse={vi.fn()}
                onSaveAndNext={vi.fn()}
                onPrevious={vi.fn()}
                onJumpToIndex={onJumpToIndex}
                onConfirmPauseAndExit={vi.fn()}
                onConfirmSubmit={vi.fn()}
            />
        );

        const rail = screen.getByTestId('bpsc-part-tabs-rail');
        expect(rail.getAttribute('data-h-rail')).toBe('true');

        fireEvent.click(screen.getByTestId('bpsc-part-tab-part-2'));
        expect(onJumpToIndex).toHaveBeenCalledWith(30);

        // 5 options A-E
        const radios = screen.getAllByRole('radio');
        expect(radios).toHaveLength(5);
        expect(radios[4].textContent).toContain('E');
        expect(screen.getAllByText('E').length).toBeGreaterThanOrEqual(1);

        // Strips "[Hindi Language Question]" prefix cleanly
        expect(screen.queryByText(/\[Hindi Language Question\]/i)).toBeNull();
        expect(screen.getByText(/हिन्दी व्याकरण प्रश्न 9/i)).toBeTruthy();
        expect(screen.getByText(/H-9/)).toBeTruthy();

        expect(stripLanguageTrackStemPrefix('[Hindi Language Question] शुद्ध वाक्य बताएं')).toBe(
            'शुद्ध वाक्य बताएं'
        );
    });

    it('allows Admin Auto-Map BPSC TRE Parts & #Position quick jumper in SelectedQuestionsPanel', () => {
        const { questions } = build150QuestionTreDataset();
        const subset: QuestionLightweight[] = [
            {
                id: questions[30].id,
                v1_id: questions[30].v1_id ?? 'MAT31',
                subject: 'Mathematics',
                difficulty: 'Medium',
                examName: 'BPSC TRE 3.0',
                examYear: 2024,
                questionType: 'MCQ',
                tags: [],
                question: questions[30].question,
                options: questions[30].options,
                correct: questions[30].correct,
                explanation: questions[30].explanation,
                paper_part: questions[30].paper_part,
                paper_question_no: questions[30].paper_question_no,
                paper_label: questions[30].paper_label,
            },
            {
                id: questions[0].id,
                v1_id: questions[0].v1_id ?? 'ENG1',
                subject: 'English',
                difficulty: 'Medium',
                examName: 'BPSC TRE 3.0',
                examYear: 2024,
                questionType: 'MCQ',
                tags: [],
                question: questions[0].question,
                options: questions[0].options,
                correct: questions[0].correct,
                explanation: questions[0].explanation,
                paper_part: questions[0].paper_part,
                paper_question_no: questions[0].paper_question_no,
                paper_label: questions[0].paper_label,
            },
            {
                id: questions[7].id,
                v1_id: questions[7].v1_id ?? 'LR100',
                subject: 'Reasoning',
                difficulty: 'Medium',
                examName: 'BPSC TRE 3.0',
                examYear: 2024,
                questionType: 'MCQ',
                tags: [],
                question: questions[7].question,
                options: questions[7].options,
                correct: questions[7].correct,
                explanation: questions[7].explanation,
                paper_part: questions[7].paper_part,
                paper_question_no: questions[7].paper_question_no,
                paper_label: questions[7].paper_label,
            },
        ];

        const onSectionsChange = vi.fn();
        const onReorder = vi.fn();

        render(
            <SelectedQuestionsPanel
                selectedQuestions={subset}
                sections={[]}
                scoringMode="qualifying_plus_merit"
                onSectionsChange={onSectionsChange}
                onRemove={vi.fn()}
                onRemoveMultiple={vi.fn()}
                onRemoveAll={vi.fn()}
                onReorder={onReorder}
                onBulkSort={vi.fn()}
                onAdvancedImport={vi.fn().mockResolvedValue(undefined)}
                isImporting={false}
                onUndo={vi.fn()}
                canUndo={false}
            />
        );

        fireEvent.click(screen.getByTestId('auto-map-tre-parts-btn'));
        expect(onSectionsChange).toHaveBeenCalledTimes(1);
        const mapped: MockTestSectionConfig[] = onSectionsChange.mock.calls[0][0];
        // LR100 has paper_part = 'Part-I: Language' -> grouped into Part-I!
        expect(mapped.find((s) => s.id === 'part-1')?.questionIds).toEqual([
            questions[0].id,
            questions[7].id,
        ]);
        expect(mapped.find((s) => s.id === 'part-2')?.questionIds).toEqual([questions[30].id]);

        // #Position jumper: move item #1 to position #2
        fireEvent.click(screen.getByLabelText('Change position of question 1'));
        const posInput = screen.getByLabelText('Target position');
        fireEvent.change(posInput, { target: { value: '2' } });
        fireEvent.click(screen.getByText('Go'));
        expect(onReorder).toHaveBeenCalledTimes(1);
        expect(onReorder.mock.calls[0][0][0].id).toBe(questions[0].id);
        expect(onReorder.mock.calls[0][0][1].id).toBe(questions[30].id);
    });

    it('renders Result Hub Merit /120 & Qualifying Badge and Solution Viewer E-badge & Clean Hindi Stem', async () => {
        const { questions, test } = build150QuestionTreDataset();
        const resolved = resolveActiveTestPaperSlice(test, questions);

        const failAnswers: Record<string, string> = {};
        for (let i = 30; i < 65; i += 1) {
            failAnswers[questions[i].id] = questions[i].correct;
        }
        for (let i = 70; i < 130; i += 1) {
            failAnswers[questions[i].id] = questions[i].correct;
        }
        for (let i = 0; i < 8; i += 1) {
            failAnswers[questions[i].id] = questions[i].correct;
        }

        render(
            <MemoryRouter>
                <UnifiedResultHubView
                    title={test.name}
                    questions={resolved.activeQuestions}
                    userAnswers={failAnswers}
                    timeSpentSecondsByQId={{}}
                    totalTimeSeconds={1800}
                    totalMarks={120}
                    negativeMarks={0}
                    passingMarks={9}
                    test={test}
                    sections={resolved.sections}
                    paperLabelByQId={resolved.paperLabelByQId}
                    selectedLanguageTrack="hindi"
                    onBack={vi.fn()}
                    onReattempt={vi.fn()}
                    onOpenSolution={vi.fn()}
                />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByTestId('result-qualifying-badge').textContent).toMatch(/Not Qualified/i);
        });
        expect(screen.getByTestId('tre-not-qualified-banner')).toBeTruthy();
        expect(screen.getByText(/Total Paper: 103 \/ 150/i)).toBeTruthy();

        cleanup();

        const hindiQ = makeQuestion({
            id: questions[8].id,
            subject: 'Hindi',
            paper_part: 'Part-I: Language',
            paper_question_no: 9,
            paper_label: 'H-9',
            question: '[Hindi Language Question] Translate Q9',
            question_hi: 'सही विकल्प ई चुनें?',
            correct: 'None of the above',
        });

        render(
            <MemoryRouter>
                <UnifiedSolutionViewerView
                    sessionKey="sol-386"
                    title={test.name}
                    questions={[hindiQ]}
                    userAnswers={{ [hindiQ.id]: 'Option Alpha' }}
                    timeSpentSecondsByQId={{}}
                    totalMarks={120}
                    negativeMarks={0}
                    passingMarks={9}
                    sections={resolved.sections}
                    paperLabelByQId={{ [hindiQ.id]: 'H-9' }}
                    initialQuestionId={hindiQ.id}
                    onBack={vi.fn()}
                />
            </MemoryRouter>
        );

        expect(screen.getByTestId('solution-paper-label').textContent).toBe('H-9');
        expect(screen.queryByText(/\[Hindi Language Question\]/i)).toBeNull();
        expect(screen.getByTestId('solution-summary-bar').textContent).toContain('Correct Answer Is: E');
    });
});
