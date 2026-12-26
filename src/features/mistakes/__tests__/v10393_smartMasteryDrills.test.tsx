/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { MasteryDrillBar } from '../components/MasteryDrillBar';
import { MistakeNotebookPage } from '../pages/MistakeNotebookPage';
import { AIAdaptiveQuizModal } from '@/features/ai/components/AIAdaptiveQuizModal';
import {
  isStrictCanonicalPracticeSubject,
  rankMasteryRecordsForDrill,
  type UserQuestionMasteryRecord,
} from '@/features/quiz/services/masteryService';
import { ROUTES } from '@/config/routes';

const mockShowToast = vi.fn();
const mockStartDrill = vi.fn();
const mockCreateQuiz = vi.fn();
const mockGetMasterySummary = vi.fn();
const mockGetMasteryQuestions = vi.fn();
const mockGetCachedMastery = vi.fn();
const mockSyncMastery = vi.fn();
const mockNavigate = vi.fn();

vi.mock('@/lib/haptics', () => ({
  triggerHaptic: vi.fn(),
}));

vi.mock('@/stores/useNotificationStore', () => ({
  useNotificationStore: Object.assign(
    (selector?: any) => (selector ? selector({ showToast: mockShowToast }) : { showToast: mockShowToast }),
    { getState: () => ({ showToast: mockShowToast }) }
  ),
}));

vi.mock('@/features/auth', () => ({
  useAuth: () => ({
    user: { id: 'user-drill-1', email: 'student@example.com' },
    isAdmin: false,
  }),
}));

vi.mock('@/lib/db', () => ({
  db: {
    getAllSavedQuizzes: vi.fn().mockResolvedValue([]),
    getAllBookmarks: vi.fn().mockResolvedValue([]),
    getQuizMetadataCache: vi.fn().mockResolvedValue([]),
    getCacheEntry: vi.fn().mockResolvedValue(null),
    setCacheEntry: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/lib/syncService', () => ({
  syncService: {
    removeBookmark: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/features/quiz/services/quizCreationService', () => ({
  quizCreationService: {
    createQuiz: (...args: any[]) => mockCreateQuiz(...args),
  },
}));

vi.mock('@/features/quiz/services/masteryService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/quiz/services/masteryService')>();
  return {
    ...actual,
    masteryService: {
      ...actual.masteryService,
      startMasteryRevisionDrill: (...args: any[]) => mockStartDrill(...args),
      getMasterySummary: (...args: any[]) => mockGetMasterySummary(...args),
      getMasteryQuestions: (...args: any[]) => mockGetMasteryQuestions(...args),
      getCachedMasteryWithLocalQuestions: (...args: any[]) => mockGetCachedMastery(...args),
      syncMasteryRecords: (...args: any[]) => mockSyncMastery(...args),
    },
  };
});

vi.mock('@/features/ai/hooks/useVulnerabilityEngine', () => ({
  useVulnerabilityEngine: () => ({
    isLoading: false,
    activeExam: {
      id: 'ssc_cgl',
      shortCode: 'SSC CGL',
      displayName: 'SSC CGL Prelims',
      dbExamNames: ['SSC CGL PRE'],
    },
    primaryVulnerability: {
      topic: 'Fundamental Rights',
      subject: 'Polity',
      errorCount: 4,
      criticalCount: 2,
      dueCount: 3,
      accuracyPct: 25,
      retrievabilityPct: 48,
      vulnerabilityScore: 95,
      isDiagnostic: false,
      headline: 'Needs Focus: Fundamental Rights',
      subtext: '4 mistakes recorded',
      recommendation: 'Practice 10 Qs',
      suggestedQuestionCount: 10,
      drillFilters: { examName: ['SSC CGL PRE'], subject: ['Polity'], topic: ['Fundamental Rights'] },
    },
    allVulnerabilities: [],
    hasMistakeData: true,
    totalMistakesForExam: 4,
    launchTargetedDrill: mockNavigate,
    refreshVulnerabilities: vi.fn(),
  }),
}));

vi.mock('@/features/quiz/components/AiExplanationButton', () => ({
  AiExplanationButton: () => <button type="button">Ask AI</button>,
}));

const makeQuestion = (id: string, subject = 'Polity', examName = 'SSC CGL PRE') => ({
  id,
  question: `Question ${id}?`,
  options: ['Option A', 'Option B', 'Option C', 'Option D'],
  correct: 'Option A',
  sourceInfo: { examName, examYear: 2024 },
  classification: { subject, topic: 'Fundamental Rights' },
  properties: { difficulty: 'Medium', questionType: 'MCQ' },
  tags: [],
  explanation: { summary: 'Explanation summary.' },
});

const makeRecord = (
  id: string,
  tier: UserQuestionMasteryRecord['mastery_tier'],
  overrides: Partial<UserQuestionMasteryRecord> = {},
  subject = 'Polity'
): UserQuestionMasteryRecord => ({
  id: `m-${id}`,
  user_id: 'user-drill-1',
  question_id: id,
  subject,
  topic: 'Fundamental Rights',
  times_attempted: 3,
  times_correct: tier === 'MASTERED' ? 3 : 1,
  times_incorrect: tier === 'MASTERED' ? 0 : 2,
  times_skipped: 0,
  consecutive_correct: tier === 'MASTERED' ? 3 : 0,
  consecutive_incorrect: tier === 'CRITICAL_ERROR' ? 3 : 1,
  last_status: tier === 'MASTERED' ? 'correct' : 'incorrect',
  vulnerability_index: tier === 'CRITICAL_ERROR' ? 92 : tier === 'REPEATED_ERROR' ? 75 : 50,
  mastery_tier: tier,
  first_attempted_at: '2026-12-01T00:00:00Z',
  last_attempted_at: '2026-12-20T00:00:00Z',
  next_review_due_at: '2026-12-21T00:00:00Z',
  question: makeQuestion(id, subject),
  ...overrides,
});

const LocationSpy = () => {
  const loc = useLocation();
  return <div data-testid="route-spy">{JSON.stringify({ pathname: loc.pathname, state: loc.state })}</div>;
};

describe('v1.0.393 Smart Weak-Topic & Mistake Mastery Drills', () => {
  const originalOnLine = navigator.onLine;

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
    mockStartDrill.mockResolvedValue({ quizId: 'drill-xyz', mode: 'mock' });
    mockCreateQuiz.mockResolvedValue({ quizId: 'created-1', reused: false });
    mockSyncMastery.mockResolvedValue([]);
    mockGetCachedMastery.mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnLine });
  });

  describe('Taxonomy & FSRS Ranking SSOT', () => {
    it('accepts all 15 canonical subjects and Economy alias, rejecting combined/unknown buckets', () => {
      expect(isStrictCanonicalPracticeSubject('History')).toBe('History');
      expect(isStrictCanonicalPracticeSubject('Polity')).toBe('Polity');
      expect(isStrictCanonicalPracticeSubject('Hindi')).toBe('Hindi');
      expect(isStrictCanonicalPracticeSubject('Economy')).toBe('Economics');
      expect(isStrictCanonicalPracticeSubject('Science')).toBe('');
      expect(isStrictCanonicalPracticeSubject('General Studies')).toBe('');
      expect(isStrictCanonicalPracticeSubject('General')).toBe('');
      expect(isStrictCanonicalPracticeSubject('Unknown')).toBe('');
      expect(isStrictCanonicalPracticeSubject('Mixed Subject Drill')).toBe('');
    });

    it('ranks critical & overdue low-retrievability mistakes ahead of guesses and mastered items', () => {
      const now = Date.parse('2026-12-27T00:00:00Z');
      const items = [
        makeRecord('mastered-1', 'MASTERED', { next_review_due_at: '2027-01-20T00:00:00Z' }),
        makeRecord('guess-1', 'UNVERIFIED_GUESS', { next_review_due_at: '2026-12-28T00:00:00Z' }),
        makeRecord('crit-recent', 'CRITICAL_ERROR', {
          last_attempted_at: '2026-12-26T22:00:00Z',
          next_review_due_at: '2026-12-27T00:00:00Z',
          vulnerability_index: 92,
        }),
        makeRecord('crit-stale', 'CRITICAL_ERROR', {
          last_attempted_at: '2026-12-10T00:00:00Z',
          next_review_due_at: '2026-12-12T00:00:00Z',
          vulnerability_index: 90,
        }),
      ];

      const ranked = rankMasteryRecordsForDrill(items, now);
      expect(ranked.map((r) => r.question_id)).toEqual([
        'crit-stale',
        'crit-recent',
        'guess-1',
        'mastered-1',
      ]);
    });

    it('real startMasteryRevisionDrill passes mode/timerConfig and rejects uncached offline payloads', async () => {
      const actualMod = await vi.importActual<typeof import('@/features/quiz/services/masteryService')>(
        '@/features/quiz/services/masteryService'
      );
      const realStart = actualMod.masteryService.startMasteryRevisionDrill.bind(
        actualMod.masteryService
      );
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });

      const uncached = await realStart([{ id: 'q-missing', question: 'Empty?' } as any], 'Offline Drill');
      expect(uncached.quizId).toBe('');
      expect(uncached.error).toMatch(/not cached offline/i);

      const playable = [makeQuestion('q-ok', 'History')];
      const ok = await realStart(playable, 'Timed History', {
        mode: 'mock',
        timerConfig: { mockTotalDurationSeconds: 600 },
        examNames: ['SSC CGL PRE'],
      });
      expect(ok.quizId).toBe('created-1');
      expect(mockCreateQuiz).toHaveBeenCalledWith(
        playable,
        expect.objectContaining({ subject: ['History'], examName: ['SSC CGL PRE'] }),
        'mock',
        'Timed History',
        { timerConfig: { mockTotalDurationSeconds: 600 } }
      );
    });
  });

  describe('MasteryDrillBar', () => {
    it('supports 10/15/25 Q sizing with pure-mistake counts and launches Mock Exam via CreateQuizModeSheet', async () => {
      const records = Array.from({ length: 6 }, (_, i) =>
        makeRecord(`c-${i}`, 'CRITICAL_ERROR')
      );
      records.push(makeRecord('g-1', 'UNVERIFIED_GUESS'));

      render(
        <MemoryRouter initialEntries={[ROUTES.MISTAKE_NOTEBOOK]}>
          <Routes>
            <Route
              path={ROUTES.MISTAKE_NOTEBOOK}
              element={<MasteryDrillBar questions={records} activeSubject="Polity" />}
            />
            <Route path="/quiz/session/mock/:quizId" element={<LocationSpy />} />
          </Routes>
        </MemoryRouter>
      );

      // Default 15 Q: 6 pure critical mistakes -> "6 of 15 Qs"
      const critBtn = screen.getByTestId('mastery-drill-btn-critical');
      expect(critBtn.getAttribute('type')).toBe('button');
      expect(critBtn.textContent).toContain('6 of 15 Qs');
      expect(screen.getByTestId('mastery-drill-size-10').className).toContain('min-h-[44px]');
      expect(screen.getByTestId('mastery-drill-size-25').textContent).toContain('25 Q');

      // Switch to 25 Q
      fireEvent.click(screen.getByTestId('mastery-drill-size-25'));
      expect(critBtn.textContent).toContain('6 of 25 Qs');

      // Open CreateQuizModeSheet -> switch to Mock Exam Mode -> Launch
      fireEvent.click(critBtn);
      await waitFor(() => {
        expect(screen.getByTestId('create-quiz-mode-sheet')).toBeTruthy();
      });

      fireEvent.click(screen.getByRole('button', { name: /^Mock Exam Mode/i }));
      fireEvent.click(screen.getByTestId('create-quiz-launch-btn'));

      await waitFor(() => {
        expect(mockStartDrill).toHaveBeenCalledWith(
          expect.arrayContaining([expect.objectContaining({ id: 'c-0' })]),
          expect.stringContaining('Kill Critical Traps'),
          expect.objectContaining({ mode: 'mock' })
        );
      });

      await waitFor(() => {
        expect(screen.getByTestId('route-spy').textContent).toContain('/quiz/session/mock/drill-xyz');
      });
    });

    it('never renders Unknown/General subject badges on MasteryDrillBar', () => {
      render(
        <MemoryRouter>
          <MasteryDrillBar questions={[makeRecord('x1', 'FRESH_SLIP')]} activeSubject="Unknown" />
        </MemoryRouter>
      );
      expect(screen.queryByText('Unknown')).toBeNull();
    });
  });

  describe('MistakeNotebookPage Integration', () => {
    it('keeps MasteryDrillBar populated on Mastered tab, sorts canonical subjects by syllabus order, and shows Offline Snapshot pill', async () => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      mockGetCachedMastery.mockResolvedValue([
        makeRecord('pol-1', 'CRITICAL_ERROR', {}, 'Polity'),
        makeRecord('his-1', 'MASTERED', {}, 'History'),
        makeRecord('bad-1', 'FRESH_SLIP', {}, 'General'),
      ]);

      render(
        <MemoryRouter initialEntries={[ROUTES.MISTAKE_NOTEBOOK]}>
          <Routes>
            <Route path={ROUTES.MISTAKE_NOTEBOOK} element={<MistakeNotebookPage />} />
          </Routes>
        </MemoryRouter>
      );

      await waitFor(() => {
        expect(screen.getByTestId('mistake-offline-pill')).toBeTruthy();
      });

      // Switch to Mastered tab — MasteryDrillBar must still show Critical Traps (1 of 15 Qs)
      fireEvent.click(screen.getByRole('button', { name: /^Mastered\b/i }));
      expect(screen.getByTestId('mastery-drill-btn-critical').textContent).toContain('1 of 15 Qs');

      // Subject chip excludes non-canonical "General" and orders History before Polity (syllabus sort_order)
      expect(screen.queryByRole('button', { name: 'General' })).toBeNull();
      const historyChip = screen.getByRole('button', { name: 'History' });
      const polityChip = screen.getByRole('button', { name: 'Polity' });
      expect(historyChip.compareDocumentPosition(polityChip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });
  });

  describe('AIAdaptiveQuizModal', () => {
    it('passes the selected 25-question count instead of hardcoded 15', () => {
      const onClose = vi.fn();
      render(
        <MemoryRouter initialEntries={['/ai']}>
          <Routes>
            <Route path="/ai" element={<AIAdaptiveQuizModal isOpen onClose={onClose} />} />
            <Route path={ROUTES.QUIZ.CONFIG} element={<LocationSpy />} />
          </Routes>
        </MemoryRouter>
      );

      fireEvent.click(screen.getByTestId('ai-adaptive-count-25'));
      fireEvent.click(screen.getByTestId('ai-adaptive-launch-btn'));

      expect(onClose).toHaveBeenCalledTimes(1);
      const spy = JSON.parse(screen.getByTestId('route-spy').textContent || '{}');
      expect(spy.pathname).toBe(ROUTES.QUIZ.CONFIG);
      expect(spy.state.questionCount).toBe(25);
      expect(spy.state.initialFilters.subject).toEqual(['Polity']);
    });
  });
});
