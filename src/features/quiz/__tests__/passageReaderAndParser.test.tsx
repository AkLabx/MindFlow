/**
 * @vitest-environment jsdom
 */
import React, { useState } from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import {
    parsePassageQuestion,
    hasDevanagariInExplanation,
} from '../utils/passageParser';
import {
    PASSAGE_STEM_MARKDOWN_CLASS,
    PassageReaderPanel,
    PassageStemDivider,
} from '../components/PassageReaderPanel';
import { QuizQuestionDisplay } from '../components/QuizQuestionDisplay';
import { BpscDefaultExamShell } from '@/features/mock-tests/components/cbt/BpscDefaultExamShell';
import type { ExamRunnerSkinProps } from '@/features/mock-tests/components/cbt/types';
import type { Question } from '../types';

vi.mock('@/lib/supabase', () => ({
    supabase: {
        from: vi.fn(),
        rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
        auth: {
            getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        },
    },
}));

vi.mock('@/lib/db', () => ({
    db: {
        getCacheEntry: vi.fn().mockResolvedValue(null),
        setCacheEntry: vi.fn().mockResolvedValue(undefined),
    },
}));

vi.mock('@/features/auth', () => ({
    useAuth: () => ({
        user: { id: 'student-rc-1', email: 'rc@mindflow.app' },
        profile: { id: 'student-rc-1', role: 'student', student_id: 'MIND-401' },
        roles: ['student'],
        isAdmin: false,
        loading: false,
    }),
}));

vi.mock('@/features/auth/context/AuthContext', () => ({
    useAuth: () => ({
        user: { id: 'student-rc-1', email: 'rc@mindflow.app' },
        profile: { id: 'student-rc-1', role: 'student', student_id: 'MIND-401' },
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
        showToast: vi.fn(),
    }),
}));

vi.mock('@/stores/useNotificationStore', () => {
    const storeState = { showToast: vi.fn(), toasts: [] };
    const useNotificationStore = Object.assign(
        (selector?: (state: typeof storeState) => unknown) =>
            typeof selector === 'function' ? selector(storeState) : storeState,
        { getState: () => storeState }
    );
    return {
        useNotificationStore,
        useNotification: () => ({ showToast: vi.fn() }),
    };
});

vi.mock('../components/AdminQuestionImage', () => ({
    AdminQuestionImage: () => null,
}));

vi.mock('../components/AiExplanationButton', () => ({
    AiExplanationButton: () => <button type="button">Ask AI</button>,
}));

vi.mock('../hooks/useTextToSpeech', () => ({
    useTextToSpeech: () => ({
        speak: vi.fn(),
        stop: vi.fn(),
        isPlaying: false,
        isLoading: false,
        error: null,
    }),
}));

vi.mock('@/features/admin/components/AdminEditQuestionModal', () => ({
    AdminEditQuestionModal: () => null,
}));

vi.mock('@/features/mock-tests/components/QuestionReportDialog', () => ({
    QuestionReportDialog: () => null,
}));

vi.mock('@/features/mock-tests/components/cbt/CbtPauseExitDialog', () => ({
    CbtPauseExitDialog: () => null,
}));

const SHARED_PASSAGE_A =
    'Discipline in public life does not mean blind conformity; rather, it is the steady alignment between personal responsibility and civic duty. When teachers cultivate curiosity alongside patience, classrooms turn into workshops of shared inquiry where students learn to listen carefully, question respectfully, and revise their assumptions in light of reliable evidence.';

const SHARED_PASSAGE_B =
    'Riverine floodplains across Bihar depend on seasonal silt deposition and wetland buffers to absorb monsoon surges. When urban embankments ignore natural drainage channels, floodwaters concentrate downstream and damage crops across neighbouring blocks despite concrete barriers.';

const buildPassageQuestion = (
    id: string,
    passage: string,
    stem: string
): Question => ({
    id,
    v1_id: `ENG-${id}`,
    subject: 'English',
    topic: 'Comprehension & Usage',
    subTopic: 'Reading Comprehension (Passage)',
    examName: 'EXPERT CURATED',
    examYear: 2026,
    sourceInfo: {
        examName: 'EXPERT CURATED',
        examYear: 2026,
        examDateShift: 'BPSC TRE 4 • RC Day 01',
    },
    classification: {
        subject: 'English',
        topic: 'Comprehension & Usage',
        subTopic: 'Reading Comprehension (Passage)',
    },
    properties: {
        difficulty: 'Medium',
        questionType: 'Passage MCQ',
    },
    tags: ['ReadingComprehension', 'BPSCTRE4'],
    question: `**Direction:** Read the passage carefully and answer the following question:\n\n> ${passage}\n\n**Question:** ${stem}`,
    options: [
        'Encouraging shared inquiry',
        'Enforcing blind obedience',
        'Avoiding evidence',
        'More than one of the above',
        'None of the above',
    ],
    correct: 'Encouraging shared inquiry',
    explanation: {
        summary:
            'The passage explicitly links discipline and classroom curiosity to shared inquiry and reliable evidence.\n\nगद्यांश अनुशासन और कक्षा की जिज्ञासा को साझा अन्वेषण और विश्वसनीय प्रमाण से जोड़ता है।',
        analysis_correct: '',
        analysis_incorrect: '',
        conclusion: '',
        fact: '',
    },
});

const Q1_PASSAGE_A = buildPassageQuestion(
    'rc-q1',
    SHARED_PASSAGE_A,
    'According to the passage, what do patient and curious teachers turn classrooms into?'
);

const Q2_PASSAGE_A = buildPassageQuestion(
    'rc-q2',
    SHARED_PASSAGE_A,
    'Which word is closest in meaning to "conformity" as used in the passage?'
);

const Q3_PASSAGE_B = buildPassageQuestion(
    'rc-q3',
    SHARED_PASSAGE_B,
    'Why do floodwaters concentrate downstream despite concrete barriers?'
);

describe('passageParser and bilingual explanation helpers', () => {
    it('extracts direction, passage, stem, word count, and stable passageKey across shared-passage items', () => {
        const parsed1 = parsePassageQuestion(Q1_PASSAGE_A.question);
        const parsed2 = parsePassageQuestion(Q2_PASSAGE_A.question);
        const parsed3 = parsePassageQuestion(Q3_PASSAGE_B.question);

        expect(parsed1).not.toBeNull();
        expect(parsed2).not.toBeNull();
        expect(parsed3).not.toBeNull();

        expect(parsed1?.directionText).toContain('Read the passage carefully');
        expect(parsed1?.passageText).toContain('Discipline in public life');
        expect(parsed1?.questionStem).toBe(
            'According to the passage, what do patient and curious teachers turn classrooms into?'
        );
        expect(parsed1?.passageWordCount).toBeGreaterThan(40);

        expect(parsed2?.passageKey).toBe(parsed1?.passageKey);
        expect(parsed3?.passageKey).not.toBe(parsed1?.passageKey);
    });

    it('supports unbolded Direction/Question headers and Direction-less long blockquote passages', () => {
        const formatB = `Direction: Read the passage and answer the question below:\n\n> ${SHARED_PASSAGE_A}\n\nQuestion: Which attitude does public discipline reject?`;
        const parsedB = parsePassageQuestion(formatB);
        expect(parsedB).not.toBeNull();
        expect(parsedB?.passageText).toContain('Discipline in public life');
        expect(parsedB?.questionStem).toBe('Which attitude does public discipline reject?');

        const formatC = `> ${SHARED_PASSAGE_B}\n\n**Question:** Why do floodwaters concentrate downstream?`;
        const parsedC = parsePassageQuestion(formatC);
        expect(parsedC).not.toBeNull();
        expect(parsedC?.directionText).toBeNull();
        expect(parsedC?.questionStem).toBe('Why do floodwaters concentrate downstream?');
    });

    it('does not treat short blockquotes or ordinary stems as RC passages', () => {
        const shortQuote = parsePassageQuestion('> Always speak the truth.\n\nWho said this proverb?');
        expect(shortQuote).toBeNull();
        const shortLazyQuote = parsePassageQuestion('> Always speak the truth.\nWho said this proverb?');
        expect(shortLazyQuote).toBeNull();
    });

    it('keeps CommonMark lazy blockquote continuations inside the passage and stops at Question/statement markers', () => {
        const day06Malformed = [
            'Direction: Read the passage carefully and answer the following question:',
            '',
            '> Mist rose waist-high off the swollen Kosi as twilight swallowed the mud bank near Kursela ferry. Seated upon an upturned sal plank, old Bhola trimmed the smoked chimney of his kerosene lantern while his granddaughter, Tara, tied two willow baskets beneath the stern. All afternoon, motorised barges had churned past without pausing at the western bend, their steel hulls scattering flocks of river terns.',
            '>',
            '> "Will anyone cross after dark today, Dada?" Tara asked, tucking a stray braid under her cotton scarf.',
            '"Not the hasty merchants with woollen bundles," Bhola murmured, eyeing the slate-grey current. "They trust the new concrete span six miles upriver now. Still, a postman from the island hamlet or a midwife late from market always looks for a steady wick before midnight."',
            '>',
            '> He hung the brass hook upon the bamboo mast. Twenty monsoons earlier, thirty flatboats had jostled at this very landing amid shouting carters and brass bells. Today only cricket song and the muffled thump of water against reed roots answered their oars. Yet neither spoke of dismantling the mooring post; some promises to a river outlast both noise and profit.',
            '',
            'Question: Which details establish the eerie, quiet atmosphere at Kursela ferry at dusk?',
        ].join('\n');

        const parsed = parsePassageQuestion(day06Malformed);
        expect(parsed).not.toBeNull();
        expect(parsed?.passageWordCount).toBe(185);
        expect(parsed?.passageText).toContain('"Not the hasty merchants with woollen bundles,"');
        expect(parsed?.passageText).toContain('He hung the brass hook upon the bamboo mast.');
        expect(parsed?.questionStem).toBe(
            'Which details establish the eerie, quiet atmosphere at Kursela ferry at dusk?'
        );

        const tightQuestionMarker = `Direction: Read the passage carefully:\n\n> ${SHARED_PASSAGE_A}\nQuestion: Evaluate the statements below:\nI. First claim.\nII. Second claim.`;
        const parsedTight = parsePassageQuestion(tightQuestionMarker);
        expect(parsedTight).not.toBeNull();
        expect(parsedTight?.passageText).toBe(SHARED_PASSAGE_A);
        expect(parsedTight?.questionStem).toContain('Evaluate the statements below:');
        expect(parsedTight?.questionStem).not.toMatch(/^Question:/i);

        const tightStatementList = `Direction: Read the passage carefully:\n\n> ${SHARED_PASSAGE_A}\nI. First claim.\nII. Second claim.`;
        const parsedList = parsePassageQuestion(tightStatementList);
        expect(parsedList).not.toBeNull();
        expect(parsedList?.passageText).toBe(SHARED_PASSAGE_A);
        expect(parsedList?.questionStem).toBe('I. First claim.\nII. Second claim.');
    });

    it('detects Devanagari bilingual summaries even when the 4 secondary explanation keys are empty', () => {
        expect(hasDevanagariInExplanation(Q1_PASSAGE_A.explanation)).toBe(true);
        expect(
            hasDevanagariInExplanation({
                summary: 'Pure English explanation without Devanagari.',
                analysis_correct: '',
                analysis_incorrect: '',
                conclusion: '',
                fact: '',
            })
        ).toBe(false);
        expect(
            hasDevanagariInExplanation({
                hook: { en: 'English hook', hi: 'हिंदी हुक' },
                blocks: [{ type: 'concept', text: { en: 'Concept' } }],
            })
        ).toBe(true);
        expect(
            hasDevanagariInExplanation({
                hook: { en: 'English hook' },
                blocks: [{ type: 'concept', text: { en: 'English only', hi: 'केवल हिंदी' } }],
            })
        ).toBe(true);
    });
});

describe('PassageReaderPanel & global passage UX persistence', () => {
    beforeEach(() => {
        cleanup();
    });

    it('renders highlighted panel, divider line, bold high-contrast stem, and persists collapse state across Q1 -> Q2 in QuizQuestionDisplay', () => {
        const Harness: React.FC = () => {
            const [idx, setIdx] = useState(0);
            const [collapsedKeys, setCollapsedKeys] = useState<Record<string, boolean>>({});
            const list = [Q1_PASSAGE_A, Q2_PASSAGE_A, Q3_PASSAGE_B];
            const active = list[idx];
            return (
                <div>
                    <button type="button" onClick={() => setIdx(1)}>
                        Go Q2
                    </button>
                    <button type="button" onClick={() => setIdx(2)}>
                        Go Q3
                    </button>
                    <QuizQuestionDisplay
                        question={active}
                        questionNumber={idx + 1}
                        selectedAnswer={undefined}
                        onAnswerSelect={vi.fn()}
                        zoomLevel={1}
                        collapsedPassageKeys={collapsedKeys}
                        onTogglePassageCollapse={(key) =>
                            setCollapsedKeys((prev) => ({ ...prev, [key]: !prev[key] }))
                        }
                    />
                </div>
            );
        };

        render(<Harness />);

        const panel = screen.getByTestId('passage-reader-panel');
        expect(panel.className).toContain('bg-amber-50/90');
        expect(panel.className).toContain('border-amber-200');
        expect(panel.getAttribute('data-collapsed')).toBe('false');
        expect(screen.getByTestId('passage-reader-body')).toBeTruthy();

        const divider = screen.getByTestId('passage-stem-divider');
        expect(divider.tagName).toBe('HR');

        const stemHeading = screen.getByText(
            'According to the passage, what do patient and curious teachers turn classrooms into?'
        );
        expect(stemHeading.closest('div.prose')?.className).toContain('!font-bold');
        expect(PASSAGE_STEM_MARKDOWN_CLASS).toContain('!text-slate-950');

        const toggleBtn = screen.getByTestId('passage-collapse-toggle-btn');
        expect(toggleBtn.tagName).toBe('BUTTON');
        expect(toggleBtn.className).toContain('min-h-[44px]');
        expect(toggleBtn.getAttribute('aria-expanded')).toBe('true');

        // Collapse passage on Q1
        fireEvent.click(toggleBtn);
        expect(screen.getByTestId('passage-reader-panel').getAttribute('data-collapsed')).toBe('true');
        expect(screen.queryByTestId('passage-reader-body')).toBeNull();
        expect(screen.getByTestId('passage-collapse-toggle-btn').getAttribute('aria-expanded')).toBe('false');

        // Navigate to Q2 sharing the SAME passage -> stays collapsed
        fireEvent.click(screen.getByRole('button', { name: 'Go Q2' }));
        expect(screen.getByTestId('passage-reader-panel').getAttribute('data-collapsed')).toBe('true');
        expect(screen.queryByTestId('passage-reader-body')).toBeNull();
        expect(
            screen.getByText(
                'Which word is closest in meaning to "conformity" as used in the passage?'
            )
        ).toBeTruthy();

        // Navigate to Q3 with a DIFFERENT passage -> expands independently
        fireEvent.click(screen.getByRole('button', { name: 'Go Q3' }));
        expect(screen.getByTestId('passage-reader-panel').getAttribute('data-collapsed')).toBe('false');
        expect(screen.getByTestId('passage-reader-body')).toBeTruthy();
    });

    it('renders PassageReaderPanel split-aside + divider + bold stem and persists collapse across Q1 -> Q2 in BpscDefaultExamShell', () => {
        const questions = [Q1_PASSAGE_A, Q2_PASSAGE_A];

        const ExamShellHarness: React.FC = () => {
            const [currentIndex, setCurrentIndex] = useState(0);
            const activeQuestion = questions[currentIndex];
            const props: ExamRunnerSkinProps = {
                test: {
                    id: 'tre4-day01',
                    name: 'BPSC TRE 4 Daily RC - Day 01',
                    duration_minutes: 9,
                },
                questions,
                attemptState: {
                    attemptId: 'att-1',
                    testId: 'tre4-day01',
                    userId: 'student-rc-1',
                    status: 'in_progress',
                    attemptMode: 'mock',
                    startedAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                    totalDurationSeconds: 540,
                    remainingSeconds: 500,
                    elapsedSeconds: 40,
                    currentIndex,
                    answers: {},
                    markedForReview: [],
                    visitedQuestionIds: [questions[0].id],
                    timeSpentByQuestion: {},
                    remotePersisted: false,
                },
                currentIndex,
                activeQuestion,
                selectedAnswer: undefined,
                isCurrentMarked: false,
                isInstantAnswerMode: false,
                isAnswerChecked: false,
                activePaletteStatus: 'not_answered',
                paletteCounts: {
                    answered: 0,
                    notAnswered: 1,
                    markedForReview: 0,
                    answeredAndMarked: 0,
                    notVisited: 1,
                },
                filteredPaletteItems: questions.map((q, index) => ({
                    question: q,
                    index,
                    status: index === 0 ? 'not_answered' : 'not_visited',
                })),
                paletteFilter: 'all',
                setPaletteFilter: vi.fn(),
                sections: [
                    {
                        id: 'all',
                        name: 'Reading Comprehension',
                        startIndex: 0,
                        indices: [0, 1],
                        totalCount: 2,
                        answeredCount: 0,
                        markedCount: 0,
                        answeredAndMarkedCount: 0,
                        notAnsweredCount: 1,
                        notVisitedCount: 1,
                    },
                ],
                languageMode: 'en',
                onCycleLanguage: vi.fn(),
                setLanguageMode: vi.fn(),
                hasHindiContent: false,
                zoomScale: 1,
                setZoomScale: vi.fn(),
                studentName: 'TRE Aspirant',
                studentId: 'MIND-401',
                isOfflineMode: false,
                isSubmitting: false,
                isPaletteDrawerOpen: false,
                setIsPaletteDrawerOpen: vi.fn(),
                isExitDialogOpen: false,
                setIsExitDialogOpen: vi.fn(),
                isSubmitDialogOpen: false,
                setIsSubmitDialogOpen: vi.fn(),
                formatCountdown: () => '08:20',
                onSelectOption: vi.fn(),
                onToggleMarkForReview: vi.fn(),
                onClearResponse: vi.fn(),
                onSaveAndNext: () => setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1)),
                onPrevious: () => setCurrentIndex((prev) => Math.max(0, prev - 1)),
                onJumpToIndex: (i) => setCurrentIndex(i),
                onConfirmPauseAndExit: vi.fn(),
                onConfirmSubmit: vi.fn(),
            };
            return <BpscDefaultExamShell {...props} />;
        };

        render(<ExamShellHarness />);

        const panel = screen.getByTestId('passage-reader-panel');
        expect(panel.getAttribute('data-collapsed')).toBe('false');
        // Mobile full natural flow (no height cap or nested scroll trap); desktop keeps split-aside scroll
        expect(panel.className).not.toContain('max-h-[56dvh]');
        expect(panel.className).not.toContain('sm:max-h-[54dvh]');
        expect(panel.className).toContain('lg:max-h-[calc(100dvh-13.5rem)]');
        const body = screen.getByTestId('passage-reader-body');
        expect(body.className).not.toMatch(/(^|\s)overflow-y-auto(\s|$)/);
        expect(body.className).not.toMatch(/(^|\s)overscroll-contain(\s|$)/);
        expect(body.className).toContain('lg:overflow-y-auto');
        expect(body.className).toContain('lg:overscroll-contain');
        expect(body.className).toContain('lg:[scrollbar-gutter:stable]');
        const bottomCollapseBtn = screen.getByTestId('passage-collapse-bottom-btn');
        expect(bottomCollapseBtn.className).toContain('min-h-[44px]');
        expect(bottomCollapseBtn.closest('div')?.className).toContain('lg:hidden');
        expect(screen.getByTestId('passage-stem-divider').tagName).toBe('HR');
        expect(screen.getByText('Question 1 of 2')).toBeTruthy();

        // Source info popover button toggles question metadata popover cleanly
        const sourceBtn = screen.getByTestId('cbt-question-source-info-btn');
        fireEvent.click(sourceBtn);
        expect(screen.getByTestId('cbt-question-source-info-panel')).toBeTruthy();
        fireEvent.click(sourceBtn);
        expect(screen.queryByTestId('cbt-question-source-info-panel')).toBeNull();

        // Collapse via mobile bottom Hide Passage button on Q1
        fireEvent.click(bottomCollapseBtn);
        expect(screen.getByTestId('passage-reader-panel').getAttribute('data-collapsed')).toBe('true');
        expect(screen.queryByTestId('passage-collapse-bottom-btn')).toBeNull();

        // Save & Next to Q2 -> remains collapsed for same passage
        fireEvent.click(screen.getByRole('button', { name: /Save & Next/i }));
        expect(screen.getByTestId('passage-reader-panel').getAttribute('data-collapsed')).toBe('true');
        expect(screen.queryByTestId('passage-reader-body')).toBeNull();

        // Re-expand on Q2
        fireEvent.click(screen.getByTestId('passage-collapse-toggle-btn'));
        expect(screen.getByTestId('passage-reader-panel').getAttribute('data-collapsed')).toBe('false');
        expect(screen.getByTestId('passage-reader-body')).toBeTruthy();
        expect(screen.getByTestId('passage-collapse-bottom-btn')).toBeTruthy();

        // Bottom collapse scrolls panel clear of sticky header and restores focus to top toggle
        const panelEl = screen.getByTestId('passage-reader-panel');
        const scrollIntoViewMock = vi.fn();
        panelEl.scrollIntoView = scrollIntoViewMock;
        vi.spyOn(panelEl, 'getBoundingClientRect').mockReturnValue({
            top: 25,
            bottom: 80,
            left: 0,
            right: 360,
            width: 360,
            height: 55,
            x: 0,
            y: 25,
            toJSON: () => ({}),
        } as DOMRect);
        const origRaf = window.requestAnimationFrame;
        window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
            cb(0);
            return 1;
        }) as typeof window.requestAnimationFrame;
        try {
            fireEvent.click(screen.getByTestId('passage-collapse-bottom-btn'));
            expect(screen.getByTestId('passage-reader-panel').getAttribute('data-collapsed')).toBe('true');
            expect(scrollIntoViewMock).toHaveBeenCalledWith({ block: 'start', behavior: 'auto' });
            expect(document.activeElement).toBe(screen.getByTestId('passage-collapse-toggle-btn'));
        } finally {
            window.requestAnimationFrame = origRaf;
        }
    });
});
