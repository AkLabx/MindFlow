import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const mockDb = vi.hoisted(() => ({
  getSyncTimestamp: vi.fn(),
  getQuizMetadataCache: vi.fn(),
  saveQuizMetadataCache: vi.fn(),
  getCacheEntry: vi.fn(),
  setCacheEntry: vi.fn(),
  getAllSavedQuizzes: vi.fn(),
  saveQuiz: vi.fn(),
}));

const mockRpc = vi.hoisted(() => vi.fn());
const mockFrom = vi.hoisted(() => vi.fn());
const mockGetSession = vi.hoisted(() => vi.fn());

vi.mock('@/lib/db', () => ({ db: mockDb }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: mockRpc,
    from: mockFrom,
    auth: { getSession: mockGetSession },
  },
}));
vi.mock('@/lib/haptics', () => ({ triggerHaptic: vi.fn() }));

import {
  dedupeQuestions,
  normalizeDifficulty,
  normalizeSubTopic,
  normalizeSubject,
  normalizeTopic,
} from '../utils/questionNormalizer';
import {
  buildSubjectCounts,
  buildSubjectTaxonomy,
  computeDifficultyCounts,
  filterSubTopicQuestions,
} from '../selectors/taxonomyCountEngine';
import { CANONICAL_EXAMS } from '@/features/dashboard/constants/examRegistry';
import { CANONICAL_SUBJECTS } from '../services/questionTaxonomyService';
import { subjectService } from '@/features/dashboard/services/subjectService';
import { quizProgressService } from '../services/quizProgressService';
import { quizCreationService } from '../services/quizCreationService';
import { QuizStartBottomSheet } from '@/features/dashboard/components/subject/QuizStartBottomSheet';
import { Question } from '../types';

const makeQuestion = (overrides: Partial<Question> & { id: string }): Question => ({
  v1_id: '',
  question: '',
  options: [],
  correct: '',
  explanation: {},
  tags: [],
  classification: {
    subject: 'History',
    topic: 'Ancient History',
    subTopic: 'Gupta Empire',
  },
  sourceInfo: {
    examName: 'SSC CGL PRE',
    examYear: 2024,
  },
  properties: {
    difficulty: 'Medium',
    questionType: 'MCQ',
  },
  ...overrides,
});

describe('questionNormalizer', () => {
  it('trims strings, coalesces blank subTopic to General, and normalizes difficulty without Medium coercion', () => {
    const q = makeQuestion({
      id: 'q1',
      classification: { subject: '  History  ', topic: ' Ancient History ', subTopic: '   ' },
    });
    expect(normalizeSubject(q)).toBe('History');
    expect(normalizeTopic(q)).toBe('Ancient History');
    expect(normalizeSubTopic(q)).toBe('General');
    expect(normalizeDifficulty('  easy ')).toBe('Easy');
    expect(normalizeDifficulty('MEDIUM')).toBe('Medium');
    expect(normalizeDifficulty('Hard')).toBe('Hard');
    expect(normalizeDifficulty(null)).toBe('Unrated');
    expect(normalizeDifficulty('')).toBe('Unrated');
  });

  it('deduplicates questions by trimmed v1_id falling back to id', () => {
    const items = [
      makeQuestion({ id: 'uuid-1', v1_id: ' HIS1 ' }),
      makeQuestion({ id: 'uuid-2', v1_id: 'HIS1' }),
      makeQuestion({ id: 'uuid-3', v1_id: '' }),
      makeQuestion({ id: 'uuid-4', v1_id: null as any }),
    ];
    expect(dedupeQuestions(items)).toHaveLength(3);
  });
});

describe('taxonomyCountEngine cross-view parity', () => {
  const sscCgl = CANONICAL_EXAMS.find((e) => e.id === 'ssc_cgl')!;
  const bpsc = CANONICAL_EXAMS.find((e) => e.id === 'bpsc')!;

  const sampleMetadata: Question[] = [
    makeQuestion({ id: '1', v1_id: 'HIS1', properties: { difficulty: 'Easy', questionType: 'MCQ' } }),
    makeQuestion({ id: '2', v1_id: 'HIS2', properties: { difficulty: 'Medium', questionType: 'MCQ' } }),
    makeQuestion({ id: '3', v1_id: 'HIS3', properties: { difficulty: 'Hard', questionType: 'MCQ' } }),
    // Duplicate v1_id should count once across ALL views
    makeQuestion({ id: '3-dup', v1_id: 'HIS3', properties: { difficulty: 'Hard', questionType: 'MCQ' } }),
    // Dynamic BPSC exams missing from static dbExamNames
    makeQuestion({
      id: '4',
      v1_id: 'HIS4',
      sourceInfo: { examName: 'BPSC ASO', examYear: 2024 },
      properties: { difficulty: 'Hard', questionType: 'MCQ' },
    }),
    makeQuestion({
      id: '5',
      v1_id: 'HIS5',
      sourceInfo: { examName: 'BPSC SWMO', examYear: 2024 },
      properties: { difficulty: 'Easy', questionType: 'MCQ' },
    }),
    // Subjects previously hidden from SubjectsPage
    makeQuestion({
      id: '6',
      v1_id: 'CUR1',
      classification: { subject: 'Current Affairs', topic: 'National', subTopic: 'Schemes' },
      sourceInfo: { examName: 'SSC CGL PRE', examYear: 2025 },
    }),
    makeQuestion({
      id: '7',
      v1_id: 'MAT1',
      classification: { subject: 'Mathematics', topic: 'Algebra', subTopic: 'Linear' },
      sourceInfo: { examName: 'SSC CGL PRE', examYear: 2025 },
    }),
  ];

  it('includes all 15 canonical subjects and maintains exact Subject === Topics === Drawer parity', () => {
    const counts = buildSubjectCounts(sampleMetadata, sscCgl, CANONICAL_SUBJECTS);
    expect(Object.keys(counts)).toHaveLength(15);
    expect(counts['Current Affairs']).toBe(1);
    expect(counts['Mathematics']).toBe(1);
    expect(counts['Computer']).toBe(0);
    expect(counts['Ecology & Environment']).toBe(0);
    expect(counts['Reasoning']).toBe(0);

    const historyTax = buildSubjectTaxonomy(sampleMetadata, 'History', sscCgl);
    expect(counts.History).toBe(3);
    expect(historyTax.totalQuestions).toBe(counts.History);

    const subQuestions = filterSubTopicQuestions(sampleMetadata, 'History', 'Ancient History', 'Gupta Empire', sscCgl);
    const diffCounts = computeDifficultyCounts(subQuestions);
    expect(diffCounts.All).toBe(historyTax.counts['Ancient History']['Gupta Empire']);
    expect(diffCounts.Easy + diffCounts.Medium + diffCounts.Hard).toBe(diffCounts.All);
  });

  it('matches dynamic catalog exams like BPSC ASO and BPSC SWMO consistently', () => {
    const counts = buildSubjectCounts(sampleMetadata, bpsc, CANONICAL_SUBJECTS);
    expect(counts.History).toBe(2);
    const tax = buildSubjectTaxonomy(sampleMetadata, 'History', bpsc);
    expect(tax.totalQuestions).toBe(2);
  });
});

describe('subjectService cache poisoning prevention', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.getSyncTimestamp.mockResolvedValue(null);
    mockDb.getQuizMetadataCache.mockResolvedValue([]);
    mockDb.getCacheEntry.mockResolvedValue(null);
    mockDb.setCacheEntry.mockResolvedValue(undefined);
    mockDb.saveQuizMetadataCache.mockResolvedValue(undefined);
  });

  it('stores JIT subtopic fetches in sync_metadata and NEVER writes to global quiz_metadata_cache', async () => {
    mockRpc.mockResolvedValue({
      data: [
        {
          id: 'sub-1',
          v1_id: 'HIS10',
          subject: 'History',
          topic: 'Ancient History',
          subTopic: 'Mauryan Empire',
          examName: 'SSC CGL PRE',
          examYear: 2023,
          difficulty: 'Easy',
          questionType: 'MCQ',
          tags: [],
        },
      ],
      error: null,
    });

    const result = await subjectService.fetchSubtopicMetadata('History', 'Ancient History', 'Mauryan Empire');
    expect(result).toHaveLength(1);
    expect(mockDb.saveQuizMetadataCache).not.toHaveBeenCalled();
    expect(mockDb.setCacheEntry).toHaveBeenCalledWith(
      'subtopic_jit_v1:History::Ancient History::Mauryan Empire',
      expect.any(Array)
    );
  });

  it('ignores partial quiz_metadata_cache when quiz_metadata_sync timestamp is absent', async () => {
    mockDb.getSyncTimestamp.mockResolvedValue(null);
    mockDb.getQuizMetadataCache.mockResolvedValue([makeQuestion({ id: 'partial-1', v1_id: 'HIS99' })]);
    mockRpc.mockResolvedValue({
      data: {
        'Ancient History': { total: 5, subtopics: { 'Gupta Empire': 5 } },
      },
      error: null,
    });

    const taxonomy = await subjectService.fetchSubjectTaxonomy('History', null);
    expect(mockRpc).toHaveBeenCalledWith('get_subject_topics_summary', { p_subject: 'History' });
    expect(taxonomy.totalQuestions).toBe(5);
  });
});

describe('quizProgressService & quizCreationService difficulty/exam scoping', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } });
    mockDb.saveQuiz.mockResolvedValue(undefined);
    mockRpc.mockResolvedValue({ error: null });
  });

  it('keeps COMPLETED Easy quiz separate from Medium, Hard, All, and other exams', async () => {
    mockDb.getAllSavedQuizzes.mockResolvedValue([
      {
        id: 'quiz-easy-ssc',
        mode: 'learning',
        createdAt: 1000,
        filters: {
          subject: ['History'],
          topic: ['Ancient History'],
          subTopic: ['Gupta Empire'],
          difficulty: ['Easy'],
          examName: ['SSC CGL PRE', 'SSC CGL MAINS'],
        },
        state: { status: 'result' },
      },
    ]);

    const easySsc = await quizProgressService.getModeStatus('History', 'Ancient History', 'Gupta Empire', 'learning', {
      difficulty: 'Easy',
      examNames: ['SSC CGL PRE', 'SSC CGL MAINS'],
    });
    expect(easySsc.status).toBe('COMPLETED');

    const mediumSsc = await quizProgressService.getModeStatus('History', 'Ancient History', 'Gupta Empire', 'learning', {
      difficulty: 'Medium',
      examNames: ['SSC CGL PRE', 'SSC CGL MAINS'],
    });
    expect(mediumSsc.status).toBe('NOT_STARTED');

    const easyBpsc = await quizProgressService.getModeStatus('History', 'Ancient History', 'Gupta Empire', 'learning', {
      difficulty: 'Easy',
      examNames: ['BPSC CCE PRE'],
    });
    expect(easyBpsc.status).toBe('NOT_STARTED');
  });

  it('does not collide All vs Easy sessions in duplicate detection when question IDs match', async () => {
    const q1 = makeQuestion({ id: 'q1', v1_id: 'HIS1', properties: { difficulty: 'Easy', questionType: 'MCQ' } });
    mockDb.getAllSavedQuizzes.mockResolvedValue([
      {
        id: 'existing-easy',
        mode: 'learning',
        filters: {
          subject: ['History'],
          topic: ['Ancient History'],
          subTopic: ['Gupta Empire'],
          difficulty: ['Easy'],
          questionType: [],
          examName: ['SSC CGL PRE'],
          examYear: [],
          examDateShift: [],
          tags: [],
        },
        questions: [q1],
        state: { status: 'quiz' },
      },
    ]);

    const res = await quizCreationService.createQuiz(
      [q1],
      {
        subject: ['History'],
        topic: ['Ancient History'],
        subTopic: ['Gupta Empire'],
        difficulty: [],
        questionType: [],
        examName: ['SSC CGL PRE'],
        examYear: [],
        examDateShift: [],
        tags: [],
      },
      'learning',
      'Gupta Empire (SSC CGL)'
    );

    expect(res.reused).toBe(false);
    expect(res.quizId).not.toBe('existing-easy');
  });
});

describe('QuizStartBottomSheet UI & state fixes', () => {
  const sscCgl = CANONICAL_EXAMS.find((e) => e.id === 'ssc_cgl')!;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb.getAllSavedQuizzes.mockResolvedValue([]);
    // jsdom lacks native HTMLDialogElement showModal/close
    HTMLDialogElement.prototype.showModal = function () {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function () {
      this.removeAttribute('open');
    };
  });

  it('renders 2x2 difficulty grid, inline mode subtitles, Save for Later + Close buttons, and resets difficulty on subtopic switch', async () => {
    const questionsA = [
      makeQuestion({ id: 'a1', v1_id: 'A1', properties: { difficulty: 'Easy', questionType: 'MCQ' } }),
      makeQuestion({ id: 'a2', v1_id: 'A2', properties: { difficulty: 'Hard', questionType: 'MCQ' } }),
    ];
    const questionsB = [
      makeQuestion({ id: 'b1', v1_id: 'B1', properties: { difficulty: 'Easy', questionType: 'MCQ' } }),
    ];

    const { rerender } = render(
      <MemoryRouter>
        <QuizStartBottomSheet
          isOpen
          onClose={vi.fn()}
          subject="History"
          topic="Ancient History"
          subTopic="Gupta Empire"
          activeExam={sscCgl}
          activeExamNames={sscCgl.dbExamNames}
          questions={questionsA}
          onStartQuiz={vi.fn()}
          onSaveForLater={vi.fn()}
        />
      </MemoryRouter>
    );

    // Inline mode explanations visible without hidden info button
    expect(screen.getByText(/See answers instantly/i)).toBeTruthy();
    expect(screen.getByText(/Timed real-exam test/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Toggle mode information/i })).toBeNull();

    // Close button replaces Discard
    expect(screen.getByRole('button', { name: 'Save for Later' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Discard' })).toBeNull();

    // Select Hard on Subtopic A
    const hardBtn = screen.getByRole('button', { name: /Hard, 1 questions/i });
    fireEvent.click(hardBtn);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Start Quiz — 1 Question/i })).toBeTruthy();
    });

    // Switch to Subtopic B (0 Hard questions) — difficulty MUST reset to All
    rerender(
      <MemoryRouter>
        <QuizStartBottomSheet
          isOpen
          onClose={vi.fn()}
          subject="History"
          topic="Ancient History"
          subTopic="Vedic Age"
          activeExam={sscCgl}
          activeExamNames={sscCgl.dbExamNames}
          questions={questionsB}
          onStartQuiz={vi.fn()}
          onSaveForLater={vi.fn()}
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      const allBtn = screen.getByRole('button', { name: /All, 1 questions/i });
      expect(allBtn.getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByRole('button', { name: /Start Quiz — 1 Question/i })).toBeTruthy();
    });
  });

  it('shows 0 and Retry button on jitFailed instead of ghost expectedCount', async () => {
    const onRetryLoad = vi.fn();
    render(
      <MemoryRouter>
        <QuizStartBottomSheet
          isOpen
          onClose={vi.fn()}
          subject="History"
          topic="Ancient History"
          subTopic="Gupta Empire"
          activeExam={sscCgl}
          activeExamNames={sscCgl.dbExamNames}
          questions={[]}
          expectedCount={24}
          isLoadingQuestions={false}
          jitFailed
          onRetryLoad={onRetryLoad}
          onStartQuiz={vi.fn()}
          onSaveForLater={vi.fn()}
        />
      </MemoryRouter>
    );

    expect(screen.queryByText('24')).toBeNull();
    const retryBtn = screen.getByRole('button', { name: /Retry/i });
    fireEvent.click(retryBtn);
    expect(onRetryLoad).toHaveBeenCalledTimes(1);
  });
});
