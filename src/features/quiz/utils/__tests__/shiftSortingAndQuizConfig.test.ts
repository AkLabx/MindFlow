/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  compareExamDateShiftsDesc,
  parseExamDateShiftSortKey,
} from '../shiftSorting';
import { Question } from '../../types';

const mockMetadataState = vi.hoisted(() => ({
  metadata: [] as Question[],
  isLoading: false,
  error: null as string | null,
  progress: { current: 0, total: 0 },
  refresh: vi.fn(),
}));

const mockCreateQuiz = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ quizId: 'quiz-123', reused: false })
);

vi.mock('../../hooks/useQuestionMetadata', () => ({
  useQuestionMetadata: () => mockMetadataState,
}));

vi.mock('@/pages/ExamBlueprintsHubPage', () => ({
  ExamBlueprintsHubPage: () => React.createElement('div', null, 'Mock Blueprints'),
}));

vi.mock('../../services/quizCreationService', () => ({
  MAX_QUIZ_QUESTIONS: 300,
  DEFAULT_DRILL_QUESTION_COUNT: 25,
  quizCreationService: {
    createQuiz: mockCreateQuiz,
  },
}));

vi.mock('@/lib/haptics', () => ({
  triggerHaptic: vi.fn(),
}));

vi.mock('@/lib/telemetry', () => ({
  telemetry: { emit: vi.fn() },
}));

vi.mock('@/lib/performance', () => ({
  performanceTracker: {
    measureSync: (_name: string, _budget: number, fn: () => unknown) => fn(),
  },
  PERF_BUDGETS: { FILTER_RECALCULATION: 16 },
}));

import { QuizConfig } from '../../components/QuizConfig';

const makeQuestion = (
  id: string,
  examName: string,
  examYear: number,
  examDateShift: string,
  subject = 'Polity',
  topic = 'Constitution',
  subTopic = 'Preamble',
  difficulty: 'Easy' | 'Medium' | 'Hard' = 'Medium',
  tags: string[] = []
): Question =>
  ({
    id,
    question: `Sample question ${id}`,
    options: ['A', 'B', 'C', 'D'],
    correctAnswer: 'A',
    subject,
    topic,
    subTopic,
    classification: {
      subject,
      topic,
      subTopic,
    },
    properties: {
      difficulty,
      questionType: 'MCQ',
    },
    sourceInfo: {
      examName,
      examYear,
      examDateShift,
    },
    examName,
    examYear,
    examDateShift,
    tags,
  }) as unknown as Question;

function mockMatchMedia(matchesDesktop: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('min-width: 768px') ? matchesDesktop : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('shiftSorting (compareExamDateShiftsDesc)', () => {
  it('parses full dates, date ranges, numeric dates, month-year, editions, shifts, and times', () => {
    const k1 = parseExamDateShiftSortKey('12 Sep 2024 (Shift-3 • 05:00 PM)');
    expect(k1.timestampMs).toBe(Date.UTC(2024, 8, 12));
    expect(k1.shiftNumber).toBe(3);
    expect(k1.timeMinutes).toBe(17 * 60);

    const kRange = parseExamDateShiftSortKey('01–04 Mar 2024');
    expect(kRange.timestampMs).toBe(Date.UTC(2024, 2, 4));

    const kNum = parseExamDateShiftSortKey('30-09-2023');
    expect(kNum.timestampMs).toBe(Date.UTC(2023, 8, 30));

    const kEdition = parseExamDateShiftSortKey('71st BPSC Prelims');
    expect(kEdition.editionNumber).toBe(71);
  });

  it('sorts examDateShift labels chronologically latest-to-oldest across dates, shifts, times, and editions', () => {
    const unsorted = [
      '30-09-2023 (Shift-1)',
      '09 Sep 2024 (Shift-2 • 01:30 PM)',
      '12 Sep 2024 (Shift-1 • 09:00 AM)',
      '12 Sep 2024 (Shift-3 • 05:00 PM)',
      'Jul 2024',
      '01–04 Mar 2024',
    ];

    const sorted = [...unsorted].sort(compareExamDateShiftsDesc);
    expect(sorted).toEqual([
      '12 Sep 2024 (Shift-3 • 05:00 PM)',
      '12 Sep 2024 (Shift-1 • 09:00 AM)',
      '09 Sep 2024 (Shift-2 • 01:30 PM)',
      'Jul 2024',
      '01–04 Mar 2024',
      '30-09-2023 (Shift-1)',
    ]);

    const editions = ['69th BPSC', '71st BPSC', '70th BPSC'];
    expect([...editions].sort(compareExamDateShiftsDesc)).toEqual([
      '71st BPSC',
      '70th BPSC',
      '69th BPSC',
    ]);
  });
});

describe('QuizConfig v1.0.385.5 hierarchy, permutation-safe filters, Tag Search & Mode Sheet', () => {
  beforeEach(() => {
    mockMatchMedia(false); // Mobile default (<768px)
    mockMetadataState.metadata = [
      makeQuestion('q1', 'BPSC CCE PRE', 2023, '30-09-2023 (Shift-1)', 'Polity', 'Constitution', 'Preamble', 'Easy', ['Article 21', 'BPSC PYQ']),
      makeQuestion('q2', 'SSC CGL PRE', 2024, '09 Sep 2024 (Shift-2 • 01:30 PM)', 'Polity', 'Parliament', 'Lok Sabha', 'Medium', ['Parliamentary Session', 'SSC PYQ']),
      makeQuestion('q3', 'SSC CGL PRE', 2024, '12 Sep 2024 (Shift-1 • 09:00 AM)', 'History', 'Ancient History', 'Maurya Empire', 'Hard', ['Ashoka Edicts', 'Maurya Dynasty']),
      makeQuestion('q4', 'SSC CGL PRE', 2024, '12 Sep 2024 (Shift-3 • 05:00 PM)', 'History', 'Modern History', 'Quit India', 'Medium', ['Gandhi Era']),
    ];
    mockMetadataState.isLoading = false;
    mockMetadataState.error = null;
    mockCreateQuiz.mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders 5 color-coded bordered cards, single-open mobile accordion (<768px) and multi-open desktop (>=768px)', () => {
    const { container } = render(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(QuizConfig, { onStart: vi.fn() })
      )
    );

    // 5 color-coded group themes
    expect(container.querySelector('[data-filter-theme="indigo"]')).toBeTruthy();
    expect(container.querySelector('[data-filter-theme="emerald"]')).toBeTruthy();
    expect(container.querySelector('[data-filter-theme="amber"]')).toBeTruthy();
    expect(container.querySelector('[data-filter-theme="sky"]')).toBeTruthy();
    expect(container.querySelector('[data-filter-theme="violet"]')).toBeTruthy();

    // Mobile (<768px): Subject is initially open; tapping Exam Name auto-collapses Subject (lazy unmount)
    expect(screen.getByRole('group', { name: 'Subject' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Exam Shift' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Exam Name/i }));
    expect(screen.queryByRole('group', { name: 'Subject' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Civil Services & State PCS' })).toBeTruthy();

    cleanup();

    // Desktop (>=768px): multi-open allowed
    mockMatchMedia(true);
    render(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(QuizConfig, { onStart: vi.fn() })
      )
    );
    expect(screen.getByRole('group', { name: 'Subject' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Exam Name/i }));
    // Both Subject and Exam Name remain open on Desktop
    expect(screen.getByRole('group', { name: 'Subject' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Civil Services & State PCS' })).toBeTruthy();
  });

  it('keeps examDomainGroups visible after selecting an exam for multi-select and sorts shifts latest-to-oldest', () => {
    mockMatchMedia(true);
    render(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(QuizConfig, { onStart: vi.fn() })
      )
    );

    fireEvent.click(screen.getByRole('button', { name: /Exam Name/i }));

    const civilGroup = screen.getByRole('group', { name: 'Civil Services & State PCS' });
    const sscGroup = screen.getByRole('group', { name: 'SSC Exams' });

    fireEvent.click(within(civilGroup).getByRole('button', { name: /BPSC Civil Services Prelims/i }));
    expect(screen.getByText('Target Exam Active')).toBeTruthy();

    fireEvent.click(within(sscGroup).getByRole('button', { name: /SSC CGL Prelims/i }));
    expect(screen.getByText('2 active')).toBeTruthy();

    fireEvent.click(within(civilGroup).getByRole('button', { name: /BPSC Civil Services Prelims/i }));
    expect(screen.getByText('1 active')).toBeTruthy();

    // Clear user-picked exam via Clear All (must clear examName to [] and NOT auto-expand sibling dbExamNames)
    fireEvent.click(screen.getByRole('button', { name: /^Clear All$/i }));
    expect(screen.queryByText('Target Exam Active')).toBeNull();
    expect(screen.getByText(/4 matching questions/i)).toBeTruthy();

    // Open Exam Shift and confirm chronological latest-to-oldest ordering
    fireEvent.click(screen.getByRole('button', { name: /Exam Shift/i }));
    const shiftGroup = screen.getByRole('group', { name: 'Exam Shift' });
    const shiftLabels = within(shiftGroup)
      .getAllByRole('button')
      .map((btn) => btn.textContent?.replace(/\d+$/, '').trim());

    expect(shiftLabels).toEqual([
      '12 Sep 2024 (Shift-3 • 05:00 PM)',
      '12 Sep 2024 (Shift-1 • 09:00 AM)',
      '09 Sep 2024 (Shift-2 • 01:30 PM)',
      '30-09-2023 (Shift-1)',
    ]);
  });

  it('retains valid topics non-destructively across multi-subject selection and is permutation-commutative (Subject->Topic->Exam == Exam->Subject->Topic)', () => {
    mockMatchMedia(true);

    // Order A: Subject (History) -> Topic (Ancient History) -> add Subject (Polity) -> Exam (SSC CGL PRE)
    render(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(QuizConfig, { onStart: vi.fn() })
      )
    );

    const subjectGroupA = screen.getByRole('group', { name: 'Subject' });
    fireEvent.click(within(subjectGroupA).getByRole('button', { name: /History/i }));

    fireEvent.click(screen.getByRole('button', { name: /^Topic/i }));
    const topicGroupA = screen.getByRole('group', { name: 'Topic' });
    fireEvent.click(within(topicGroupA).getByRole('button', { name: /Ancient History/i }));

    // Adding Polity must NOT wipe Ancient History
    fireEvent.click(within(subjectGroupA).getByRole('button', { name: /Polity/i }));
    expect(screen.getByRole('button', { name: /Remove Topic filter Ancient History/i })).toBeTruthy();

    // Removing History SHOULD prune orphaned Ancient History cleanly
    fireEvent.click(within(subjectGroupA).getByRole('button', { name: /History/i }));
    expect(screen.queryByRole('button', { name: /Remove Topic filter Ancient History/i })).toBeNull();

    // Now test exact commutativity: Subject (History) -> Topic (Ancient History) -> Exam (SSC CGL PRE)
    fireEvent.click(screen.getByRole('button', { name: /^Clear All$/i }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Subject' })).getByRole('button', { name: /History/i }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Topic' })).getByRole('button', { name: /Ancient History/i }));
    fireEvent.click(screen.getByRole('button', { name: /Exam Name/i }));
    fireEvent.click(within(screen.getByRole('group', { name: 'SSC Exams' })).getByRole('button', { name: /SSC CGL Prelims/i }));
    const countOrderA = screen.getByText(/1 matching questions/i).textContent;

    cleanup();

    // Order B: Exam (SSC CGL PRE) -> Topic (Ancient History) -> Subject (History)
    render(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(QuizConfig, { onStart: vi.fn() })
      )
    );
    fireEvent.click(screen.getByRole('button', { name: /Exam Name/i }));
    fireEvent.click(within(screen.getByRole('group', { name: 'SSC Exams' })).getByRole('button', { name: /SSC CGL Prelims/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Topic/i }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Topic' })).getByRole('button', { name: /Ancient History/i }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Subject' })).getByRole('button', { name: /History/i }));
    const countOrderB = screen.getByText(/1 matching questions/i).textContent;

    expect(countOrderA).toBe(countOrderB);
  });

  it('defaults to All Available (up to 300), opens TagSearchBottomSheet with keyword hints, and launches via CreateQuizModeSheet', async () => {
    vi.useFakeTimers();
    try {
      render(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(QuizConfig, { onStart: vi.fn() })
        )
      );

      // Decision 2A: Default All (4) chip is pressed and Create Quiz shows 4 Questions
      const allChip = screen.getByRole('button', { name: /All \(4\)/i });
      expect(allChip.getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByRole('button', { name: /Create Quiz \(4 Questions\)/i })).toBeTruthy();

      // Open TagSearchBottomSheet from header lens
      fireEvent.click(screen.getByRole('button', { name: /Search tags and keywords/i }));
      const sheet = screen.getByTestId('tag-search-bottom-sheet');
      const searchInput = within(sheet).getByRole('searchbox', { name: /Search tags and keywords/i });

      fireEvent.change(searchInput, { target: { value: 'Maurya' } });
      act(() => {
        vi.advanceTimersByTime(160);
      });

      // Topic/Sub-Topic Keyword Hint chip appears above matching tags
      expect(within(sheet).getByRole('button', { name: /Sub-Topic.*Maurya Empire/i })).toBeTruthy();
      // Tag chip with exact intersected count appears
      const tagBtn = within(sheet).getByRole('button', { name: /Maurya Dynasty/i });
      fireEvent.click(tagBtn);

      // Close tag sheet
      fireEvent.click(within(sheet).getByRole('button', { name: /Done/i }));

      // ActiveFiltersBar shows Violet Tag chip and matching count drops to 1
      expect(screen.getByRole('button', { name: /Remove Tag filter Maurya Dynasty/i })).toBeTruthy();
      expect(screen.getByRole('button', { name: /Create Quiz \(1 Question\)/i })).toBeTruthy();

      // Tap Create Quiz -> opens CreateQuizModeSheet (Learning vs Mock + Quiz Name)
      fireEvent.click(screen.getByRole('button', { name: /Create Quiz \(1 Question\)/i }));
      const modeSheet = screen.getByTestId('create-quiz-mode-sheet');
      expect(within(modeSheet).getByRole('button', { name: /^Learning Mode/i })).toBeTruthy();
      expect(within(modeSheet).getByRole('button', { name: /^Mock Exam Mode/i })).toBeTruthy();

      // Switch to Mock Exam Mode, enter optional Quiz Name, and launch
      fireEvent.click(within(modeSheet).getByRole('button', { name: /^Mock Exam Mode/i }));
      fireEvent.change(within(modeSheet).getByLabelText(/Quiz Name/i), {
        target: { value: 'Maurya Sprint' },
      });

      await act(async () => {
        fireEvent.click(within(modeSheet).getByRole('button', { name: /Start Mock Exam \(1 Qs\)/i }));
      });

      expect(mockCreateQuiz).toHaveBeenCalledTimes(1);
      expect(mockCreateQuiz.mock.calls[0][2]).toBe('mock');
      expect(mockCreateQuiz.mock.calls[0][3]).toBe('Maurya Sprint');
    } finally {
      vi.useRealTimers();
    }
  });

  it('preserves initialMode === "god" route for Exam Blueprints', () => {
    render(
      React.createElement(
        MemoryRouter,
        { initialEntries: [{ pathname: '/quiz/config', state: { initialMode: 'god' } }] },
        React.createElement(QuizConfig, { onStart: vi.fn() })
      )
    );
    expect(screen.getByText('Mock Blueprints')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Create Quiz/i })).toBeNull();
  });

  it('preserves route-locked ?exam= context on Clear All until Clear Exam is explicitly tapped', () => {
    render(
      React.createElement(
        MemoryRouter,
        { initialEntries: ['/quiz/config?exam=ssc_cgl'] },
        React.createElement(QuizConfig, { onStart: vi.fn() })
      )
    );

    // Hydrated SSC CGL exam (3 matching questions)
    expect(screen.getByText('Target Exam Active')).toBeTruthy();
    expect(screen.getByText(/3 matching questions/i)).toBeTruthy();

    // Add a subject filter then tap Clear All -> exam lock preserved, subject cleared
    fireEvent.click(within(screen.getByRole('group', { name: 'Subject' })).getByRole('button', { name: /History/i }));
    expect(screen.getByText(/2 matching questions/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Clear All$/i }));
    expect(screen.getByText('Target Exam Active')).toBeTruthy();
    expect(screen.getByText(/3 matching questions/i)).toBeTruthy();

    // Tapping Clear Exam releases the lock and restores all 4 questions
    fireEvent.click(screen.getByRole('button', { name: /Clear Exam/i }));
    expect(screen.queryByText('Target Exam Active')).toBeNull();
    expect(screen.getByText(/4 matching questions/i)).toBeTruthy();
  });

  it('skips 3,000+ tag counting when TagSearchBottomSheet is closed (<16ms) and renders visibleOptions empty state when hideZeroCount hides all options', async () => {
    const { renderHook } = await import('@testing-library/react');
    const { buildQuestionIndex } = await import('../../hooks/useQuestionIndex');
    const { useOptimizedFilterCounts } = await import('../../hooks/useOptimizedFilterCounts');
    const { ScrollableCapsules } = await import('../../components/ui/ScrollableCapsules');

    // Build 500 synthetic questions with 3,000 distinct tags
    const syntheticQuestions: Question[] = Array.from({ length: 500 }, (_, i) =>
      makeQuestion(
        `syn-${i}`,
        i % 2 === 0 ? 'SSC CGL PRE' : 'BPSC CCE PRE',
        2024,
        '12 Sep 2024 (Shift-1 • 09:00 AM)',
        i % 2 === 0 ? 'History' : 'Polity',
        'TopicA',
        'SubTopicA',
        'Medium',
        Array.from({ length: 6 }, (_, k) => `tag_${i}_${k}`)
      )
    );
    const index = buildQuestionIndex(syntheticQuestions);
    const activeFilters = {
      subject: ['History'],
      topic: [],
      subTopic: [],
      difficulty: [],
      questionType: [],
      examName: ['SSC CGL PRE'],
      examYear: [],
      examDateShift: [],
      tags: [],
    };

    const t0 = performance.now();
    const { result: lazyResult } = renderHook(() =>
      useOptimizedFilterCounts({
        allQuestions: syntheticQuestions,
        selectedFilters: activeFilters,
        index,
        includeTags: false,
      })
    );
    const elapsedLazyMs = performance.now() - t0;

    expect(Object.keys(lazyResult.current.tags)).toHaveLength(0);
    expect(lazyResult.current.subject.History).toBe(250);
    expect(elapsedLazyMs).toBeLessThan(16);

    const { result: eagerResult } = renderHook(() =>
      useOptimizedFilterCounts({
        allQuestions: syntheticQuestions,
        selectedFilters: activeFilters,
        index,
        includeTags: true,
      })
    );
    expect(Object.keys(eagerResult.current.tags).length).toBeGreaterThan(1000);

    // ScrollableCapsules renders emptyMessage when options is non-empty but hideZeroCount leaves 0 visibleOptions
    render(
      React.createElement(ScrollableCapsules, {
        label: 'Exam Year',
        options: ['2020', '2021'],
        selectedOptions: [],
        onOptionToggle: vi.fn(),
        counts: { '2020': 0, '2021': 0 },
        hideZeroCount: true,
        emptyMessage: 'No exam years match current filters',
      })
    );
    expect(screen.getByText('No exam years match current filters')).toBeTruthy();
  });
});
