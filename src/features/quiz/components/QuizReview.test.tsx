/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { QuizReview } from './QuizReview';
import { useSettingsStore } from '../../../stores/useSettingsStore';
import type { Question } from '../types';

vi.mock('../context/QuizContext', () => ({
  useQuizContext: () => ({ setIsReviewMode: vi.fn() }),
}));

vi.mock('../engine', () => ({
  quizEngine: {
    getPlugin: () => ({
      validateAnswer: (q: Question, ans: string) => q.correct === ans,
    }),
  },
}));

vi.mock('./QuizQuestionDisplay', () => ({
  QuizQuestionDisplay: ({
    question,
    languageMode,
  }: {
    question: Question;
    languageMode?: string;
  }) => (
    <div data-testid="mock-question-display" data-lang={languageMode}>
      {question.question}
    </div>
  ),
}));

vi.mock('./QuizExplanation', () => ({
  QuizExplanation: ({ languageMode }: { languageMode?: string }) => (
    <div data-testid="mock-explanation" data-lang={languageMode}>
      Explanation
    </div>
  ),
}));

vi.mock('./QuizNavigationPanel', () => ({
  QuizNavigationPanel: () => null,
}));

const SAMPLE_QUESTIONS: Question[] = [
  {
    id: 'q-1',
    question: 'What is $x^2$ when $x=3$?',
    options: ['6', '9', '12', '3'],
    correct: '9',
    explanation: { summary: 'Square of 3 is 9.' },
    subject: 'Maths',
    sourceInfo: { examName: 'SSC CGL', examYear: 2024 },
    classification: { subject: 'Maths', topic: 'Algebra' },
    tags: [],
    properties: { difficulty: 'Easy', questionType: 'MCQ' },
  },
  {
    id: 'q-2',
    question: 'Second question',
    options: ['A', 'B', 'C', 'D'],
    correct: 'A',
    explanation: { summary: 'A is correct.' },
    subject: 'Maths',
    sourceInfo: { examName: 'SSC CGL', examYear: 2024 },
    classification: { subject: 'Maths', topic: 'Algebra' },
    tags: [],
    properties: { difficulty: 'Easy', questionType: 'MCQ' },
  },
];

describe('QuizReview bottom-bar & touch-target ergonomics', () => {
  afterEach(() => {
    cleanup();
  });

  it('uses KeyboardAwareBottomBar with !important overrides for z-40/dark palette and >=44px type="button" controls', () => {
    render(
      <QuizReview
        questions={SAMPLE_QUESTIONS}
        userAnswers={{ 'q-1': '9' }}
        bookmarkedQuestions={[]}
        onBackToScore={vi.fn()}
        onGoHome={vi.fn()}
      />
    );

    const cardContainer = document.getElementById('quiz-card-container');
    expect(cardContainer?.className).toContain('pb-28');
    expect(cardContainer?.className).toContain('scroll-mb-28');

    const prevBtn = screen.getByRole('button', { name: 'Previous' });
    const nextBtn = screen.getByRole('button', { name: 'Next' });
    const bottomBar = prevBtn.closest('.fixed') as HTMLElement | null;

    expect(bottomBar).toBeTruthy();
    expect(bottomBar!.className).toContain('!z-40');
    expect(bottomBar!.className).toContain('dark:!bg-gray-800');
    expect(bottomBar!.className).toContain('dark:!border-gray-700');
    expect(bottomBar!.className).toContain('env(safe-area-inset-bottom)');
    expect(bottomBar!.className).toContain('bottom-0');
    expect(bottomBar!.className).toContain('transition-colors');
    expect(bottomBar!.className).not.toContain('transition-all');

    for (const label of ['Score', 'Go Home', 'Enter Full Screen', 'Open Question Map', 'Previous', 'Next']) {
      const btn = screen.getByRole('button', { name: new RegExp(label, 'i') });
      expect(btn.getAttribute('type')).toBe('button');
      expect(btn.className).toContain('min-h-[44px]');
      expect(btn.className).toContain('min-w-[44px]');
    }
  });

  it('forwards preferredLanguageMode from useSettingsStore to QuizQuestionDisplay and QuizExplanation', () => {
    const prevLang = useSettingsStore.getState().preferredLanguageMode;
    useSettingsStore.setState({ preferredLanguageMode: 'hi' });
    try {
      render(
        <QuizReview
          questions={[
            {
              ...SAMPLE_QUESTIONS[0],
              subject: 'History',
              question_hi: 'जब x=3 हो तो x^2 क्या है?',
            },
          ]}
          userAnswers={{ 'q-1': '9' }}
          bookmarkedQuestions={[]}
          onBackToScore={vi.fn()}
          onGoHome={vi.fn()}
        />
      );
      expect(screen.getByTestId('mock-question-display').getAttribute('data-lang')).toBe('hi');
      expect(screen.getByTestId('mock-explanation').getAttribute('data-lang')).toBe('hindi');
    } finally {
      useSettingsStore.setState({ preferredLanguageMode: prevLang });
    }
  });
});
