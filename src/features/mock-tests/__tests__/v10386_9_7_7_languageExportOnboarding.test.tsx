import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import type { Question } from '@/types/models';
import {
    hasAnySwitchableHindiContent,
    isEnglishOnlySubject,
    resolveQuestionLanguagePresentation,
} from '@/features/quiz/utils/questionLanguagePolicy';
import {
    buildAiAnalysisExportText,
    buildSafeAiExportFilename,
    getAiExportScopeCounts,
} from '../utils/resultAiExport';
import { MockOnboardingOverlay } from '../components/MockOnboardingOverlay';
import { UnifiedResultHubView } from '../components/UnifiedResultHubView';
import { UnifiedSolutionViewerView } from '../components/UnifiedSolutionViewerView';
import { QuizQuestionDisplay } from '@/features/quiz/components/QuizQuestionDisplay';
import { BpscDefaultExamShell } from '../components/cbt/BpscDefaultExamShell';
import type { ExamRunnerSkinProps } from '../components/cbt/types';

const mockShowToast = vi.fn();

vi.mock('@/hooks/useNotification', () => ({
    useNotification: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/stores/useNotificationStore', () => ({
    useNotificationStore: (selector: any) => selector({ showToast: mockShowToast }),
    useNotification: () => ({ showToast: mockShowToast }),
}));

afterEach(() => {
    cleanup();
});

vi.mock('@/features/auth', () => ({
    useAuth: () => ({
        user: { id: 'user-1', email: 'student@example.com' },
        profile: { student_id: 'MIND-100001' },
        isAdmin: false,
    }),
}));

vi.mock('@/features/auth/context/AuthContext', () => ({
    useAuth: () => ({
        user: { id: 'user-1', email: 'student@example.com' },
        profile: { student_id: 'MIND-100001' },
        isAdmin: false,
    }),
}));

vi.mock('@/lib/haptics', () => ({
    triggerHaptic: vi.fn(),
}));

const makeQuestion = (partial: Partial<Question> & Pick<Question, 'id' | 'question' | 'options' | 'correct'>): Question => ({
    sourceInfo: { examName: 'SSC CGL', examYear: 2026 },
    classification: { subject: partial.subject ?? 'General', topic: partial.topic ?? 'General' },
    tags: [],
    properties: { difficulty: 'Medium', questionType: 'MCQ' },
    explanation: {},
    ...partial,
});

const englishLegacyQuestion: Question = makeQuestion({
    id: 'q-en-1',
    subject: 'English',
    topic: 'Sentence & Error Skills',
    question: "Spot the error: 'He go to school every day.'",
    question_hi: "त्रुटि पहचानें: 'He go to school every day.'",
    options: ['He go', 'to school', 'every day', 'No error'],
    options_hi: ['वह जाता', 'स्कूल को', 'हर दिन', 'कोई त्रुटि नहीं'],
    correct: 'He go',
    explanation: {
        summary: "Correct Answer: A ('He go')\n\nसही उत्तर: A ('He go')",
        analysis_correct:
            "With singular third-person subject 'He', the verb takes '-es' ('goes').\n\nएकवचन कर्ता 'He' के साथ क्रिया में '-es' ('goes') लगता है।",
    },
});

const englishPassageQuestion: Question = makeQuestion({
    id: 'q-en-rc-1',
    subject: 'English',
    topic: 'Comprehension & Usage',
    question:
        '**Direction:** Read the passage carefully.\n\n> Kerala is famous for its backwaters, greenery, and spices that attract travelers worldwide every winter.\n\n**Question:** What is Kerala famous for?',
    question_hi:
        '**निर्देश:** गद्यांश को ध्यान से पढ़ें।\n\n> केरल अपने बैकवाटर और मसालों के लिए प्रसिद्ध है।\n\n**Question:** केरल किसके लिए प्रसिद्ध है?',
    options: ['Backwaters and spices', 'Deserts', 'Snow', 'Tundra'],
    options_hi: ['बैकवाटर और मसाले', 'रेगिस्तान', 'बर्फ', 'टुंड्रा'],
    correct: 'Backwaters and spices',
    explanation: {
        summary: 'Kerala is famous for backwaters.\n\nकेरल बैकवाटर के लिए प्रसिद्ध है।',
    },
});

const historyMissingHindiQuestion: Question = makeQuestion({
    id: 'q-hist-1',
    subject: 'History',
    topic: 'Modern India',
    question: 'Who founded the Brahmo Samaj?',
    question_hi: '',
    options: ['Raja Ram Mohan Roy', 'Swami Vivekananda', 'Dayananda Saraswati', 'Jyotiba Phule'],
    options_hi: ['', '', '', ''],
    correct: 'Raja Ram Mohan Roy',
    explanation: {
        summary: 'Raja Ram Mohan Roy founded Brahmo Samaj in 1828.',
    },
});

const gkBilingualQuestion: Question = makeQuestion({
    id: 'q-gk-1',
    subject: 'Polity',
    topic: 'Constitution',
    question: 'Which Article deals with Equality before Law?',
    question_hi: 'कौन-सा अनुच्छेद विधि के समक्ष समता से संबंधित है?',
    options: ['Article 14', 'Article 19', 'Article 21', 'Article 32'],
    options_hi: ['अनुच्छेद 14', 'अनुच्छेद 19', 'अनुच्छेद 21', 'अनुच्छेद 32'],
    correct: 'Article 14',
    explanation: {
        summary: 'Article 14 guarantees equality.\n\nअनुच्छेद 14 समानता की गारंटी देता है।',
    },
});

const hindiTrackQuestion: Question = makeQuestion({
    id: 'q-hi-track-1',
    subject: 'Hindi',
    topic: 'व्याकरण',
    question: '[Hindi Language Question] संधि विच्छेद कीजिए।',
    question_hi: 'संधि विच्छेद कीजिए।',
    options: ['अ + आ', 'इ + ई', 'उ + ऊ', 'ए + ऐ'],
    options_hi: ['अ + आ', 'इ + ई', 'उ + ऊ', 'ए + ऐ'],
    correct: 'अ + आ',
    explanation: {
        summary: 'सही उत्तर A है।',
    },
});

describe('v1.0.386.9.7.7 — SSOT Question Language Policy', () => {
    it('identifies English-only subjects case-insensitively', () => {
        expect(isEnglishOnlySubject('English')).toBe(true);
        expect(isEnglishOnlySubject('  english language  ')).toBe(true);
        expect(isEnglishOnlySubject('General English')).toBe(true);
        expect(isEnglishOnlySubject('History')).toBe(false);
        expect(isEnglishOnlySubject('Hindi')).toBe(false);
    });

    it('locks subject="English" stem, passage & options to English-only even when legacy DB question_hi/options_hi exist, while keeping explanations switchable', () => {
        const hiMode = resolveQuestionLanguagePresentation(englishLegacyQuestion, 'hi');
        expect(hiMode.isEnglishLocked).toBe(true);
        expect(hiMode.showEnglishStem).toBe(true);
        expect(hiMode.showHindiStem).toBe(false);
        expect(hiMode.explanationLanguageMode).toBe('hindi');
        expect(hiMode.ttsLang).toBe('en-IN');
        expect(hiMode.englishMockBadgeLabel).toBe('English Only');
        expect(hiMode.englishExplanationCueLabel).toBe('English Q · Explanation: हिं');

        const optDisplay = hiMode.getOptionDisplay('He go', 'वह जाता');
        expect(optDisplay).toEqual({ showEnglishOption: true, showHindiOption: false });

        const biMode = resolveQuestionLanguagePresentation(englishPassageQuestion, 'bilingual');
        expect(biMode.showEnglishStem).toBe(true);
        expect(biMode.showHindiStem).toBe(false);
        expect(biMode.activePassage?.passageText).toContain('Kerala is famous');
        expect(biMode.explanationLanguageMode).toBe('bilingual');
        expect(biMode.englishExplanationCueLabel).toBe('English Q · Explanation: EN+हिं');
    });

    it('falls back seamlessly to English for non-English subjects when Hindi translation is missing', () => {
        const res = resolveQuestionLanguagePresentation(historyMissingHindiQuestion, 'hi');
        expect(res.isEnglishLocked).toBe(false);
        expect(res.showEnglishStem).toBe(true);
        expect(res.showHindiStem).toBe(false);
        expect(res.getOptionDisplay('Raja Ram Mohan Roy', '')).toEqual({
            showEnglishOption: true,
            showHindiOption: false,
        });
    });

    it('preserves Part-I Hindi language-track behavior and mixed-paper switcher visibility', () => {
        const hiTrack = resolveQuestionLanguagePresentation(hindiTrackQuestion, 'en');
        expect(hiTrack.isHindiTrackLocked).toBe(true);
        expect(hiTrack.showEnglishStem).toBe(false);
        expect(hiTrack.showHindiStem).toBe(true);

        // Mixed SSC CGL paper (English + Polity) keeps switcher visible in Mock mode
        expect(
            hasAnySwitchableHindiContent([englishLegacyQuestion, gkBilingualQuestion], {
                includeExplanations: false,
            })
        ).toBe(true);

        // Pure English paper hides switcher in Mock mode (no Hindi Qs), but shows it in Learning/Solution mode when Hindi explanations exist
        expect(
            hasAnySwitchableHindiContent([englishLegacyQuestion], { includeExplanations: false })
        ).toBe(false);
        expect(
            hasAnySwitchableHindiContent([englishLegacyQuestion], { includeExplanations: true })
        ).toBe(true);
    });

    it('detects Hindi v4 explanations even when legacy explanation is NULL (Phase 7 compaction safety)', () => {
        const englishV4CompactedQuestion: Question = makeQuestion({
            id: 'q-en-v4-compact',
            subject: 'English',
            topic: 'Grammar',
            question: "Identify the error: 'She do not like coffee.'",
            options: ['She do', 'not like', 'coffee', 'No error'],
            correct: 'She do',
            schema_version: 4,
            explanation: null as unknown as Question['explanation'],
            explanation_v4: {
                hook: {
                    en: "Use **does** with singular third-person subject 'She'.",
                    hi: "एकवचन कर्ता 'She' के साथ **does** का प्रयोग करें।",
                },
                blocks: [
                    {
                        type: 'concept',
                        text: {
                            en: 'Subject-verb agreement in present simple tense.',
                            hi: 'सामान्य वर्तमान काल में कर्ता-क्रिया संगति।',
                        },
                    },
                ],
            },
        });

        const presentation = resolveQuestionLanguagePresentation(
            englishV4CompactedQuestion,
            'bilingual'
        );
        expect(presentation.isEnglishLocked).toBe(true);
        expect(presentation.hasHindiExplanation).toBe(true);
        expect(
            hasAnySwitchableHindiContent([englishV4CompactedQuestion], {
                includeExplanations: true,
            })
        ).toBe(true);
        expect(
            hasAnySwitchableHindiContent([englishV4CompactedQuestion], {
                includeExplanations: false,
            })
        ).toBe(false);
    });
});

describe('v1.0.386.9.7.7 — UI Language Enforcement Across Exam, Learning & Solution Surfaces', () => {
    beforeEach(() => {
        mockShowToast.mockClear();
    });

    it('keeps English question & options in English in Full Solution Viewer while switching explanation to Hindi', () => {
        render(
            <UnifiedSolutionViewerView
                sessionKey="sess-en-1"
                title="SSC CGL Mock 1"
                questions={[englishLegacyQuestion, gkBilingualQuestion]}
                userAnswers={{ 'q-en-1': 'to school', 'q-gk-1': 'Article 14' }}
                timeSpentSecondsByQId={{ 'q-en-1': 35, 'q-gk-1': 18 }}
                totalMarks={4}
                negativeMarks={0.5}
                initialLanguage="hindi"
                onBack={vi.fn()}
            />
        );

        // English stem & options stay strictly English — Hindi question_hi/options_hi MUST NOT render
        expect(screen.getByText(/Spot the error/i)).toBeInTheDocument();
        expect(screen.queryByText(/त्रुटि पहचानें/)).not.toBeInTheDocument();
        expect(screen.queryByText('वह जाता')).not.toBeInTheDocument();

        // Subtle cue tells the user explanation is still in Hindi
        expect(screen.getByTestId('english-explanation-cue-badge')).toHaveTextContent(
            'English Q · Explanation: हिं'
        );
        // Hindi explanation DOES render
        expect(screen.getByText(/एकवचन कर्ता/)).toBeInTheDocument();

        // Export for AI button is present in Full Solution Viewer header
        expect(screen.getByTestId('solution-export-ai-btn')).toBeInTheDocument();
    });

    it('keeps English stem & options in English inside QuizQuestionDisplay (Learning Mode)', () => {
        render(
            <QuizQuestionDisplay
                question={englishLegacyQuestion}
                selectedAnswer="He go"
                onAnswerSelect={vi.fn()}
                zoomLevel={1}
                isMockMode={false}
                languageMode="hi"
                questionNumber={1}
            />
        );

        expect(screen.getByText(/Spot the error/i)).toBeInTheDocument();
        expect(screen.queryByText(/त्रुटि पहचानें/)).not.toBeInTheDocument();
        expect(screen.queryByText('वह जाता')).not.toBeInTheDocument();
        expect(screen.getByTestId('english-explanation-cue-badge')).toHaveTextContent(
            'English Q · Explanation: हिं'
        );
    });

    it('keeps English stem & options in English inside BpscDefaultExamShell and shows English Only badge + toast on Hindi switch', () => {
        const onCycleLanguage = vi.fn();
        const props: ExamRunnerSkinProps = {
            test: { id: 't-1', name: 'SSC CGL Mock', total_marks: 4, negative_marks: 0.5 },
            questions: [englishLegacyQuestion, gkBilingualQuestion],
            attemptState: {
                attemptId: 'att-1',
                testId: 't-1',
                userId: 'user-1',
                status: 'in_progress',
                attemptMode: 'mock',
                answers: {},
                markedForReview: [],
                visitedQuestionIds: ['q-en-1'],
                currentIndex: 0,
                totalDurationSeconds: 3600,
                remainingSeconds: 3500,
                elapsedSeconds: 100,
                timeSpentByQuestion: {},
                startedAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                remotePersisted: false,
            },
            currentIndex: 0,
            activeQuestion: englishLegacyQuestion,
            selectedAnswer: undefined,
            isCurrentMarked: false,
            activePaletteStatus: 'not_answered',
            paletteCounts: {
                answered: 0,
                notAnswered: 1,
                markedForReview: 0,
                answeredAndMarked: 0,
                notVisited: 1,
            },
            filteredPaletteItems: [],
            paletteFilter: 'all',
            setPaletteFilter: vi.fn(),
            sections: [],
            languageMode: 'hi',
            onCycleLanguage,
            setLanguageMode: vi.fn(),
            hasHindiContent: true,
            zoomScale: 1,
            setZoomScale: vi.fn(),
            studentName: 'Student',
            studentId: 'MIND-100001',
            isOfflineMode: false,
            isSubmitting: false,
            isPaletteDrawerOpen: false,
            setIsPaletteDrawerOpen: vi.fn(),
            isExitDialogOpen: false,
            setIsExitDialogOpen: vi.fn(),
            isSubmitDialogOpen: false,
            setIsSubmitDialogOpen: vi.fn(),
            formatCountdown: (s) => `${s}s`,
            onSelectOption: vi.fn(),
            onToggleMarkForReview: vi.fn(),
            onClearResponse: vi.fn(),
            onSaveAndNext: vi.fn(),
            onPrevious: vi.fn(),
            onJumpToIndex: vi.fn(),
            onConfirmPauseAndExit: vi.fn(),
            onConfirmSubmit: vi.fn(),
        };

        render(<BpscDefaultExamShell {...props} />);
        expect(screen.getByText(/Spot the error/i)).toBeInTheDocument();
        expect(screen.queryByText(/त्रुटि पहचानें/)).not.toBeInTheDocument();
        expect(screen.queryByText('वह जाता')).not.toBeInTheDocument();
        expect(screen.getByTestId('english-only-section-badge')).toHaveTextContent('English Only');
    });
});

describe('v1.0.386.9.7.7 — AI-Ready Test Result Export & Quick-Jump Palette Fix', () => {
    it('builds structured, zero-PII AI mentor export text for All vs Mistakes & Skipped', () => {
        const questions = [englishLegacyQuestion, gkBilingualQuestion, historyMissingHindiQuestion];
        const userAnswers = {
            'q-en-1': 'to school', // incorrect
            'q-gk-1': 'Article 14', // correct
            // q-hist-1 skipped
        };
        const counts = getAiExportScopeCounts(questions, userAnswers);
        expect(counts).toEqual({
            all: 3,
            mistakesAndSkipped: 2,
            correct: 1,
            incorrect: 1,
            skipped: 1,
        });

        const mistakesOnlyText = buildAiAnalysisExportText({
            title: 'SSC CGL Tier 1 Mock #4',
            attemptMode: 'mock',
            questions,
            userAnswers,
            timeSpentSecondsByQId: { 'q-en-1': 45, 'q-gk-1': 20 },
            totalTimeSeconds: 65,
            totalMarks: 6,
            negativeMarks: 0.5,
            scope: 'mistakes_and_skipped',
            includeExplanations: false,
        });

        expect(mistakesOnlyText).toContain('AI MENTOR ANALYSIS PROMPT');
        expect(mistakesOnlyText).toContain('TEST RESULT SUMMARY');
        expect(mistakesOnlyText).toContain('SSC CGL Tier 1 Mock #4');
        expect(mistakesOnlyText).toContain('Q.1 [English > Sentence & Error Skills] — Status: INCORRECT | Time: 45s');
        expect(mistakesOnlyText).toContain('Your Attempt: B) to school');
        expect(mistakesOnlyText).toContain('Correct Answer: A) He go');
        expect(mistakesOnlyText).toContain('Q.3 [History > Modern India] — Status: SKIPPED');
        expect(mistakesOnlyText).toContain('Your Attempt: Unattempted');
        // Correct Q.2 should be omitted in mistakes_and_skipped scope
        expect(mistakesOnlyText).not.toContain('Which Article deals with Equality before Law?');
        // Explanations OFF by default
        expect(mistakesOnlyText).not.toContain('Explanation:');
        // Zero PII
        expect(mistakesOnlyText).not.toContain('student@example.com');
        expect(mistakesOnlyText).not.toContain('MIND-100001');

        const withExpText = buildAiAnalysisExportText({
            title: 'SSC CGL Tier 1 Mock #4',
            attemptMode: 'mock',
            questions,
            userAnswers,
            timeSpentSecondsByQId: {},
            totalTimeSeconds: 65,
            totalMarks: 6,
            negativeMarks: 0.5,
            scope: 'all',
            includeExplanations: true,
        });
        expect(withExpText).toContain('Which Article deals with Equality before Law?');
        expect(withExpText).toContain('Explanation:');

        const fname = buildSafeAiExportFilename('SSC CGL Tier-1 Mock #4!', 'mistakes_and_skipped');
        expect(fname).toMatch(/^mindflow-ai-ssc-cgl-tier-1-mock-4-mistakes-\d{4}-\d{2}-\d{2}\.txt$/);
    });

    it('opens AI Export dialog from Result Hub AND renders non-blank Quick-Jump Palette when a Speed-vs-Accuracy quadrant filter is active (Bonus Fix A)', async () => {
        render(
            <UnifiedResultHubView
                title="SSC CGL Mock 1"
                questions={[englishLegacyQuestion, gkBilingualQuestion]}
                userAnswers={{ 'q-en-1': 'to school', 'q-gk-1': 'Article 14' }}
                timeSpentSecondsByQId={{ 'q-en-1': 10, 'q-gk-1': 15 }}
                totalTimeSeconds={25}
                totalMarks={4}
                negativeMarks={0.5}
                showLeaderboard={false}
                peerStatsByQId={{
                    'q-en-1': { avg_time_seconds: 30, correct_percentage: 60 },
                    'q-gk-1': { avg_time_seconds: 30, correct_percentage: 80 },
                }}
                onBack={vi.fn()}
                onReattempt={vi.fn()}
                onOpenSolution={vi.fn()}
            />
        );

        // Open AI Export Dialog from header button
        fireEvent.click(screen.getByTestId('result-export-ai-btn'));
        expect(screen.getByTestId('result-ai-export-dialog')).toBeInTheDocument();
        expect(screen.getByTestId('ai-export-scope-all')).toBeInTheDocument();
        expect(screen.getByTestId('ai-export-scope-mistakes')).toBeInTheDocument();
        expect(screen.getByTestId('ai-export-download-btn')).toBeInTheDocument();
        expect(screen.getByTestId('ai-export-copy-btn')).toBeInTheDocument();

        // Close dialog, click "Rushed & Wrong" pace quadrant (fast_wrong), then open Quick-Jump Palette
        fireEvent.click(screen.getByLabelText('Close export dialog'));
        fireEvent.click(screen.getByTestId('pace-quadrant-fast-wrong'));
        fireEvent.click(screen.getByLabelText('Open Question Palette Grid'));

        // Bonus Fix A regression assertion: palette MUST render numbered question buttons, never blank booleans!
        await waitFor(() => {
            expect(screen.getByText('Jump to Question')).toBeInTheDocument();
        });
        const paletteButtons = screen
            .getAllByRole('button')
            .filter((btn) => btn.textContent === '1' || btn.textContent === '2');
        expect(paletteButtons.length).toBeGreaterThanOrEqual(2);
    });
});

describe('v1.0.386.9.7.7 — MockOnboardingOverlay Declaration Auto-Scroll & Bonus Fixes', () => {
    beforeEach(() => {
        mockShowToast.mockClear();
    });

    it('scrolls to declaration, shows inline alert + toast when Start Test is tapped unchecked, and starts once checked', () => {
        const onStart = vi.fn();
        const scrollIntoViewMock = vi.fn();
        Element.prototype.scrollIntoView = scrollIntoViewMock;

        render(
            <MockOnboardingOverlay
                isOpen={true}
                test={{
                    id: 'test-1',
                    name: 'BPSC TRE Mock',
                    duration_minutes: 150,
                    total_marks: 150,
                    negative_marks: 0,
                    attempt_mode: 'mock_only',
                    question_ids: Array.from({ length: 194 }, (_, i) => `q-${i + 1}`),
                    sections: [
                        {
                            id: 'part-1',
                            title: 'Part-I Language',
                            role: 'qualifying',
                            questionIds: Array.from({ length: 8 }, (_, i) => `q-${i + 1}`),
                            languageTracks: {
                                defaultTrackId: 'hindi',
                                tracks: [
                                    {
                                        id: 'hindi',
                                        label: 'Hindi',
                                        questionIds: Array.from({ length: 22 }, (_, i) => `q-h-${i + 1}`),
                                    },
                                    {
                                        id: 'urdu',
                                        label: 'Urdu',
                                        questionIds: Array.from({ length: 22 }, (_, i) => `q-u-${i + 1}`),
                                    },
                                    {
                                        id: 'bengali',
                                        label: 'Bengali',
                                        questionIds: Array.from({ length: 22 }, (_, i) => `q-b-${i + 1}`),
                                    },
                                ],
                            },
                        },
                        {
                            id: 'part-2',
                            title: 'Part-II GS',
                            role: 'merit',
                            questionIds: Array.from({ length: 120 }, (_, i) => `q-gs-${i + 1}`),
                        },
                    ],
                }}
                isQuestionsReady={true}
                initialLanguage="en"
                onStart={onStart}
                onCancel={vi.fn()}
            />
        );

        // Bonus Fix C: Multi-track test displays active slice count (8 + 22 + 120 = 150 Qs), not raw 194
        expect(screen.getByText('150 Qs')).toBeInTheDocument();

        // Start Test button is tappable even before ticking checkbox
        const startBtn = screen.getByTestId('mock-onboarding-start-btn');
        expect(startBtn).not.toBeDisabled();
        expect(startBtn).toHaveAttribute('aria-disabled', 'true');

        fireEvent.click(startBtn);

        expect(onStart).not.toHaveBeenCalled();
        expect(scrollIntoViewMock).toHaveBeenCalled();
        expect(screen.getByTestId('onboarding-declaration-alert')).toHaveAttribute('role', 'alert');
        expect(mockShowToast).toHaveBeenCalledWith(
            expect.objectContaining({
                variant: 'warning',
                title: 'Confirm Exam Rules First',
            })
        );

        // Tick checkbox -> alert clears and Start Test launches
        fireEvent.click(screen.getByTestId('onboarding-declaration-checkbox'));
        expect(screen.queryByTestId('onboarding-declaration-alert')).not.toBeInTheDocument();
        expect(startBtn).toHaveAttribute('aria-disabled', 'false');

        fireEvent.click(startBtn);
        expect(onStart).toHaveBeenCalledTimes(1);
    });

    it('resets selectedLanguage cleanly when reopened with a different initialLanguage (Bonus Fix B)', () => {
        const testObj = {
            id: 'test-2',
            name: 'SSC CGL Mock',
            duration_minutes: 60,
            total_marks: 200,
            question_ids: ['q1', 'q2'],
            attempt_mode: 'mock_only',
        };

        const { rerender } = render(
            <MockOnboardingOverlay
                isOpen={true}
                test={testObj}
                isQuestionsReady={true}
                initialLanguage="en"
                onStart={vi.fn()}
                onCancel={vi.fn()}
            />
        );

        expect(screen.getByTestId('onboarding-lang-en')).toHaveAttribute('aria-checked', 'true');

        // Close and reopen with Hindi
        rerender(
            <MockOnboardingOverlay
                isOpen={false}
                test={testObj}
                isQuestionsReady={true}
                initialLanguage="hi"
                onStart={vi.fn()}
                onCancel={vi.fn()}
            />
        );
        rerender(
            <MockOnboardingOverlay
                isOpen={true}
                test={testObj}
                isQuestionsReady={true}
                initialLanguage="hi"
                onStart={vi.fn()}
                onCancel={vi.fn()}
            />
        );

        expect(screen.getByTestId('onboarding-lang-hi')).toHaveAttribute('aria-checked', 'true');
    });
});

describe('v1.0.393.6 — Result Hub Toggle Scope (DEC-0093) & Text Selection / Copy UX', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('hides solutions-list-lang-toggle on pure English-only papers while keeping compact stems selectable and suppressing click navigation during active text selection', () => {
        const onOpenSolution = vi.fn();

        render(
            <UnifiedResultHubView
                title="BPSC TRE English Mock"
                questions={[englishLegacyQuestion]}
                userAnswers={{ 'q-en-1': 'He go' }}
                timeSpentSecondsByQId={{ 'q-en-1': 12 }}
                totalTimeSeconds={12}
                totalMarks={1}
                negativeMarks={0}
                showLeaderboard={false}
                initialTab="solutions"
                onBack={vi.fn()}
                onReattempt={vi.fn()}
                onOpenSolution={onOpenSolution}
            />
        );

        // Toggle stays hidden on pure English papers (original v1.0.386.9.7.7 DEC-0093 design)
        expect(screen.queryByTestId('solutions-list-lang-toggle')).not.toBeInTheDocument();

        // Compact question stem MUST still be inside .selectable-text
        const stemEl = screen.getByText(/Spot the error/i);
        expect(stemEl.closest('.selectable-text')).not.toBeNull();

        // Active text selection must prevent card click from navigating away
        vi.spyOn(window, 'getSelection').mockReturnValue({
            isCollapsed: false,
            toString: () => 'Spot the error',
        } as Selection);
        fireEvent.click(screen.getByTestId('compact-solution-card-1'));
        expect(onOpenSolution).not.toHaveBeenCalled();

        // Once selection collapses, clicking the card navigates cleanly
        vi.spyOn(window, 'getSelection').mockReturnValue({
            isCollapsed: true,
            toString: () => '',
        } as Selection);
        fireEvent.click(screen.getByTestId('compact-solution-card-1'));
        expect(onOpenSolution).toHaveBeenCalledWith('q-en-1', 'all', 'bilingual');
    });

    it('shows solutions-list-lang-toggle on bilingual/mixed papers and forwards selected language to Full Solution Viewer', () => {
        const onOpenSolution = vi.fn();

        render(
            <UnifiedResultHubView
                title="SSC CGL Mixed Mock"
                questions={[englishLegacyQuestion, gkBilingualQuestion]}
                userAnswers={{ 'q-en-1': 'He go', 'q-gk-1': 'Article 14' }}
                timeSpentSecondsByQId={{ 'q-en-1': 12, 'q-gk-1': 18 }}
                totalTimeSeconds={30}
                totalMarks={2}
                negativeMarks={0}
                showLeaderboard={false}
                initialTab="solutions"
                onBack={vi.fn()}
                onReattempt={vi.fn()}
                onOpenSolution={onOpenSolution}
            />
        );

        const langToggle = screen.getByTestId('solutions-list-lang-toggle');
        expect(langToggle).toBeInTheDocument();
        expect(langToggle).toHaveTextContent('EN+हिं');

        fireEvent.click(langToggle);
        expect(langToggle).toHaveTextContent('EN');
        fireEvent.click(langToggle);
        expect(langToggle).toHaveTextContent('हिं');

        fireEvent.click(screen.getByTestId('open-full-solution-viewer-btn'));
        expect(onOpenSolution).toHaveBeenCalledWith('q-en-1', 'all', 'hindi');
    });

    it('makes English stem, Hindi stem, revealed options, answer summary, and fallback Hindi explanation selectable in Full Solution Viewer and ignores swipe while text is selected', () => {
        const questionWithFallbackHi = makeQuestion({
            ...gkBilingualQuestion,
            id: 'q-gk-hi-exp',
            explanation_hi: 'अनुच्छेद 14 सभी नागरिकों को कानून के समक्ष समानता प्रदान करता है।',
        } as any);

        render(
            <UnifiedSolutionViewerView
                sessionKey="sess-select-1"
                title="BPSC Prelims Mock"
                questions={[questionWithFallbackHi, historyMissingHindiQuestion]}
                userAnswers={{ 'q-gk-hi-exp': 'Article 19' }}
                timeSpentSecondsByQId={{ 'q-gk-hi-exp': 20 }}
                totalMarks={2}
                negativeMarks={0.33}
                initialLanguage="bilingual"
                onBack={vi.fn()}
            />
        );

        expect(screen.getByTestId('solution-language-toggle')).toBeInTheDocument();
        expect(screen.getByText(/Which Article deals with Equality before Law/i).closest('.selectable-text')).not.toBeNull();
        expect(screen.getByText(/कौन-सा अनुच्छेद विधि के समक्ष समता से संबंधित है/i).closest('.selectable-text')).not.toBeNull();
        expect(screen.getByText('Article 14').closest('.selectable-text')).not.toBeNull();
        expect(screen.getByText('अनुच्छेद 14').closest('.selectable-text')).not.toBeNull();
        expect(
            screen.getByTestId('solution-summary-bar').querySelector('.selectable-text')
        ).not.toBeNull();
        expect(screen.getByText(/सभी नागरिकों को कानून के समक्ष समानता/i).closest('.selectable-text')).not.toBeNull();

        // Horizontal swipe must be ignored while user has an active non-collapsed selection
        vi.spyOn(window, 'getSelection').mockReturnValue({
            isCollapsed: false,
            toString: () => 'Article 14',
        } as Selection);
        const viewport = screen.getByTestId('solution-swipe-viewport');
        const track = screen.getByTestId('solution-swipe-track');
        fireEvent.touchStart(viewport, { touches: [{ clientX: 300, clientY: 200 }] });
        fireEvent.touchMove(viewport, { touches: [{ clientX: 180, clientY: 200 }] });
        expect(track.style.transform).not.toContain('-120px');
    });
});

