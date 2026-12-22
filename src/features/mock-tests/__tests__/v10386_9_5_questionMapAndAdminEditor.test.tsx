import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { QuizNavigationPanel } from '@/features/quiz/components/QuizNavigationPanel';
import { QuestionMapDrawer } from '@/features/mock-tests/components/QuestionMapDrawer';
import { AdminEditQuestionModal } from '@/features/admin/components/AdminEditQuestionModal';
import type { CbtSectionSummary } from '@/features/mock-tests/components/cbt/types';
import type { ResolvedExamSection } from '@/features/mock-tests/utils/testBlueprint';
import type { Question } from '@/features/quiz/types';

const updateQuestionMock = vi.fn();
const showToastMock = vi.fn();
const supabaseFromMock = vi.fn();

vi.mock('@/features/admin/hooks/useAdminUploadGK', () => ({
    useUpdateQuestion: () => ({
        mutate: updateQuestionMock,
        isPending: false,
    }),
}));

vi.mock('@/hooks/useNotification', () => ({
    useNotification: () => ({
        showToast: showToastMock,
    }),
}));

vi.mock('@/lib/supabase', () => ({
    supabase: {
        from: (...args: unknown[]) => supabaseFromMock(...args),
        functions: { invoke: vi.fn() },
    },
}));

vi.mock('@/features/quiz/components/AdminQuestionImage', () => ({
    AdminQuestionImage: ({ initialImageUrl }: { initialImageUrl?: string }) => (
        <div data-testid="mock-admin-question-image">{initialImageUrl || 'no-image'}</div>
    ),
}));

vi.mock('@/features/quiz/components/QuizExplanation', () => ({
    QuizExplanation: ({
        explanation,
        imageUrl,
    }: {
        explanation?: { summary?: string };
        imageUrl?: string;
    }) => (
        <div data-testid="mock-quiz-explanation">
            <span>{explanation?.summary || ''}</span>
            <span data-testid="mock-explanation-preview-img">{imageUrl || 'none'}</span>
        </div>
    ),
}));

const makeQuestions = (count: number): Question[] =>
    Array.from({ length: count }, (_, idx) => {
        const subject = idx < 40 ? 'History' : idx < 80 ? 'Polity' : 'Geography';
        return {
            id: `00000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
            v1_id: `Q${idx + 1}`,
            question: `Question statement ${idx + 1}`,
            question_hi: `प्रश्न कथन ${idx + 1}`,
            options: ['Alpha', 'Beta', 'Gamma', 'Delta'],
            options_hi: ['अल्फा', 'बीटा', 'गामा', 'डेल्टा'],
            correct: 'Alpha',
            subject,
            topic: 'General',
            subTopic: 'Overview',
            tags: [],
            explanation: {
                summary: `Summary ${idx + 1}`,
                analysis_correct: `Correct analysis ${idx + 1}`,
                analysis_incorrect: `Incorrect analysis ${idx + 1}`,
                conclusion: `Conclusion ${idx + 1}`,
                fact: `Fact ${idx + 1}`,
            },
            ask_ai_explanation: {
                correct_answer: 'Alpha',
                reasoning: 'Sample reasoning',
                exam_facts: ['Fact A'],
                recent_news: '',
                interesting_facts: ['Trivia 1'],
                fun_fact: 'Initial mnemonic hook',
            },
            sourceInfo: { examName: 'BPSC CCE PRE', examYear: 2025 },
            classification: { subject, topic: 'General', subTopic: 'Overview' },
            properties: { difficulty: 'Medium', questionType: 'MCQ' },
        };
    });

const createWrapper = () => {
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false } },
    });
    return ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
};

describe('v1.0.386.9.5 — Question Map Accordion & AdminEditQuestionModal', () => {
    const originalMatchMedia = window.matchMedia;

    beforeEach(() => {
        vi.clearAllMocks();
        supabaseFromMock.mockImplementation(() => ({
            select: () => ({
                eq: () => ({
                    is: () => ({
                        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
                    }),
                }),
            }),
        }));
        updateQuestionMock.mockImplementation((_payload, opts) => {
            opts?.onSuccess?.();
        });
    });

    afterEach(() => {
        cleanup();
        window.matchMedia = originalMatchMedia;
    });

    it('1. QuizNavigationPanel keeps newly opened 25-question group open across re-renders (Learning Mode)', () => {
        const questions = makeQuestions(120);
        const onJump = vi.fn();

        const { rerender } = render(
            <QuizNavigationPanel
                isOpen={true}
                onClose={vi.fn()}
                questions={questions}
                userAnswers={{}}
                currentQuestionIndex={23}
                onJumpToQuestion={onJump}
                markedForReview={[]}
                bookmarks={[]}
                onSubmitAndReview={vi.fn()}
                mode="learning"
            />
        );

        // Group 1-25 starts expanded for Q24 (index 23)
        expect(screen.getByRole('button', { name: /Questions 1-25/i }).getAttribute('aria-expanded')).toBe('true');
        expect(screen.getByRole('button', { name: /Questions 51-75/i }).getAttribute('aria-expanded')).toBe('false');

        // Expand Questions 51-75
        fireEvent.click(screen.getByRole('button', { name: /Questions 51-75/i }));
        expect(screen.getByRole('button', { name: /Questions 51-75/i }).getAttribute('aria-expanded')).toBe('true');
        expect(screen.getByRole('button', { name: /Question 60/i })).toBeTruthy();

        // Simulate 1s timer tick parent re-render (sections omitted -> previously snapped shut!)
        rerender(
            <QuizNavigationPanel
                isOpen={true}
                onClose={vi.fn()}
                questions={questions}
                userAnswers={{}}
                currentQuestionIndex={23}
                onJumpToQuestion={onJump}
                markedForReview={[]}
                bookmarks={[]}
                onSubmitAndReview={vi.fn()}
                mode="learning"
            />
        );

        expect(screen.getByRole('button', { name: /Questions 51-75/i }).getAttribute('aria-expanded')).toBe('true');
        fireEvent.click(screen.getByRole('button', { name: /Question 60/i }));
        expect(onJump).toHaveBeenCalledWith(59);
    });

    it('2. QuizNavigationPanel preserves manual Group by 25 selection on multi-part papers and expands subjects cleanly', () => {
        const questions = makeQuestions(120);
        const sections: CbtSectionSummary[] = [
            {
                id: 'part-1',
                name: 'Part I',
                startIndex: 0,
                indices: Array.from({ length: 60 }, (_, i) => i),
                totalCount: 60,
                answeredCount: 0,
                markedCount: 0,
                answeredAndMarkedCount: 0,
                notAnsweredCount: 0,
                notVisitedCount: 60,
            },
            {
                id: 'part-2',
                name: 'Part II',
                startIndex: 60,
                indices: Array.from({ length: 60 }, (_, i) => i + 60),
                totalCount: 60,
                answeredCount: 0,
                markedCount: 0,
                answeredAndMarkedCount: 0,
                notAnsweredCount: 0,
                notVisitedCount: 60,
            },
        ];

        render(
            <QuizNavigationPanel
                isOpen={true}
                onClose={vi.fn()}
                questions={questions}
                userAnswers={{}}
                currentQuestionIndex={114}
                onJumpToQuestion={vi.fn()}
                markedForReview={[]}
                bookmarks={[]}
                onSubmitAndReview={vi.fn()}
                mode="mock"
                sections={sections}
            />
        );

        // Initial auto-selection is By Part
        expect(screen.getByRole('button', { name: /Part II/i }).getAttribute('aria-expanded')).toBe('true');

        // Manually switch to Group by 25 -> must NOT snap back to By Part
        fireEvent.click(screen.getByRole('button', { name: 'Group by 25' }));
        expect(screen.getByRole('button', { name: /Questions 101-120/i }).getAttribute('aria-expanded')).toBe('true');

        // Open Questions 26-50 -> stays open
        fireEvent.click(screen.getByRole('button', { name: /Questions 26-50/i }));
        expect(screen.getByRole('button', { name: /Questions 26-50/i }).getAttribute('aria-expanded')).toBe('true');

        // Switch to By Subject -> all 3 subjects start expanded (not collapsed to index Math.floor(114/25)=4)
        fireEvent.click(screen.getByRole('button', { name: 'By Subject' }));
        expect(screen.getByRole('button', { name: /History/i }).getAttribute('aria-expanded')).toBe('true');
        expect(screen.getByRole('button', { name: /Polity/i }).getAttribute('aria-expanded')).toBe('true');
        expect(screen.getByRole('button', { name: /Geography/i }).getAttribute('aria-expanded')).toBe('true');
    });

    it('3. QuestionMapDrawer preserves user-expanded sections when parent re-renders with new array refs', () => {
        const questions = makeQuestions(10);
        const filteredIds = new Set(questions.map((q) => q.id));
        const globalIndexById = new Map(questions.map((q, i) => [q.id, i]));
        const makeSections = (): ResolvedExamSection[] => [
            {
                id: 'sec-1',
                title: 'Section 1',
                shortTitle: 'S1',
                role: 'standard',
                indices: [0, 1, 2, 3, 4],
                startIndex: 0,
                endIndex: 4,
                questionIds: questions.slice(0, 5).map((q) => q.id),
                compulsoryCount: 5,
            },
            {
                id: 'sec-2',
                title: 'Section 2',
                shortTitle: 'S2',
                role: 'standard',
                indices: [5, 6, 7, 8, 9],
                startIndex: 5,
                endIndex: 9,
                questionIds: questions.slice(5, 10).map((q) => q.id),
                compulsoryCount: 5,
            },
        ];

        const { rerender } = render(
            <QuestionMapDrawer
                isOpen={true}
                onClose={vi.fn()}
                questions={questions}
                filteredQuestionIds={filteredIds}
                activeQuestionId={questions[0].id}
                userAnswers={{}}
                isQuestionSaved={() => false}
                globalIndexById={globalIndexById}
                sections={makeSections()}
                onSelectQuestion={vi.fn()}
            />
        );

        expect(screen.getByTestId('drawer-section-toggle-1').getAttribute('aria-expanded')).toBe('false');
        fireEvent.click(screen.getByTestId('drawer-section-toggle-1'));
        expect(screen.getByTestId('drawer-section-toggle-1').getAttribute('aria-expanded')).toBe('true');

        // Re-render with fresh sections array reference & fresh isQuestionSaved closure
        rerender(
            <QuestionMapDrawer
                isOpen={true}
                onClose={vi.fn()}
                questions={questions}
                filteredQuestionIds={new Set(questions.map((q) => q.id))}
                activeQuestionId={questions[0].id}
                userAnswers={{}}
                isQuestionSaved={() => false}
                globalIndexById={globalIndexById}
                sections={makeSections()}
                onSelectQuestion={vi.fn()}
            />
        );

        expect(screen.getByTestId('drawer-section-toggle-1').getAttribute('aria-expanded')).toBe('true');
    });

    it('4. AdminEditQuestionModal prevents tablist flex-collapse, supports Next/Back stepper, syncs Visual->JSON, and persists fun_fact', async () => {
        const q = makeQuestions(1)[0];
        const Wrapper = createWrapper();

        render(
            <Wrapper>
                <AdminEditQuestionModal
                    isOpen={true}
                    onClose={vi.fn()}
                    question={q}
                />
            </Wrapper>
        );

        // Tab strip must have shrink-0 so overflow-x-auto never collapses it to 0px
        const tablist = screen.getByTestId('admin-edit-tablist');
        expect(tablist.className).toContain('shrink-0');
        expect(screen.getByTestId('admin-edit-tab-btn-content').getAttribute('aria-selected')).toBe('true');

        // Stepper Next: Step 1 -> Step 2 -> Step 3
        fireEvent.click(screen.getByTestId('admin-edit-next-step-btn'));
        expect(screen.getByTestId('admin-edit-tab-btn-classification').getAttribute('aria-selected')).toBe('true');
        expect(screen.getByTestId('admin-edit-prev-step-btn')).toBeTruthy();

        fireEvent.click(screen.getByTestId('admin-edit-next-step-btn'));
        expect(screen.getByTestId('admin-edit-tab-btn-explanations').getAttribute('aria-selected')).toBe('true');

        // Edit Static Summary in Visual mode -> switch to JSON -> must stay synced
        const summaryInput = screen.getByPlaceholderText('High-level overview of the concept...') as HTMLTextAreaElement;
        fireEvent.change(summaryInput, { target: { value: 'Updated bilingual summary' } });
        fireEvent.click(screen.getByRole('button', { name: 'json' }));
        expect((screen.getByDisplayValue(/Updated bilingual summary/) as HTMLTextAreaElement)).toBeTruthy();

        // Switch to Ask AI Tutor Cache and edit fun_fact
        fireEvent.click(screen.getByRole('button', { name: /Ask AI Tutor Cache/i }));
        const funFactInput = screen.getByLabelText('Quick Fun Fact') as HTMLTextAreaElement;
        fireEvent.change(funFactInput, { target: { value: 'Updated memory hook' } });

        // Save Changes
        fireEvent.click(screen.getByTestId('admin-edit-save-btn'));
        await waitFor(() => {
            expect(updateQuestionMock).toHaveBeenCalledTimes(1);
        });

        const payload = updateQuestionMock.mock.calls[0][0];
        expect(payload.explanation.summary).toBe('Updated bilingual summary');
        expect(payload.ask_ai_explanation.fun_fact).toBe('Updated memory hook');
    });

    it('5. AdminEditQuestionModal renders as a bottom-sheet drawer on mobile viewports (<640px)', () => {
        window.matchMedia = vi.fn().mockImplementation((query: string) => ({
            matches: query.includes('max-width: 639px'),
            media: query,
            onchange: null,
            addListener: vi.fn(),
            removeListener: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            dispatchEvent: vi.fn(),
        }));

        const q = makeQuestions(1)[0];
        const Wrapper = createWrapper();

        render(
            <Wrapper>
                <AdminEditQuestionModal
                    isOpen={true}
                    onClose={vi.fn()}
                    question={q}
                />
            </Wrapper>
        );

        const dialog = screen.getByTestId('admin-edit-question-dialog');
        expect(dialog.className).toContain('mf-dialog--bottom-sheet');
    });
});
