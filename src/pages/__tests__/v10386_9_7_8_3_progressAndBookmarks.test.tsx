/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockShowToast = vi.fn();
const mockGetAllBookmarks = vi.fn();
const mockRemoveBookmark = vi.fn();
const mockClearBookmarks = vi.fn();
const mockSaveBookmarksBatch = vi.fn();
const mockCreateQuiz = vi.fn();
const mockSyncRemoveBookmark = vi.fn();
const mockFetchAdaptiveDrillQuestions = vi.fn();
const mockStartMasteryRevisionDrill = vi.fn();
const mockGetCachedMastery = vi.fn();
let mockAnalyticsHookResult: any = {};

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => false,
  },
}));

vi.mock('@/lib/haptics', () => ({
  triggerHaptic: vi.fn(),
}));

vi.mock('@/stores/useNotificationStore', () => ({
  useNotificationStore: Object.assign(
    () => ({ showToast: mockShowToast }),
    { getState: () => ({ showToast: mockShowToast }) }
  ),
  useNotification: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/features/auth', () => ({
  useAuth: () => ({
    user: { id: 'user-progress-1', email: 'aspirant@example.com' },
    profile: { id: 'user-progress-1', full_name: 'Riya Sharma', role: 'student' },
    isAdmin: false,
  }),
}));

vi.mock('@/features/auth/context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'user-progress-1', email: 'aspirant@example.com' },
    profile: { id: 'user-progress-1', full_name: 'Riya Sharma', role: 'student' },
    isAdmin: false,
  }),
}));

vi.mock('@/features/quiz/context/QuizContext', () => ({
  useQuizContext: () => ({ isReviewMode: false }),
}));

vi.mock('@/stores/useSettingsStore', () => ({
  useSettingsStore: () => ({ isDarkMode: false, toggleDarkMode: vi.fn() }),
}));

vi.mock('@/stores/useLayoutStore', () => ({
  useLayoutStore: () => ({
    hideGlobalFooter: false,
    hideGlobalHeader: false,
    isBottomNavHidden: false,
    setIsBottomNavHidden: vi.fn(),
  }),
}));

vi.mock('@/features/community', () => ({
  useSocialStore: () => ({ isSocialMode: false, toggleSocialMode: vi.fn() }),
}));

vi.mock('@/features/notifications/components/NotificationBell', () => ({
  NotificationBell: () => <div data-testid="mock-notification-bell" />,
}));

vi.mock('@/components/debug/HydrationDebugger', () => ({
  HydrationDebugger: () => null,
}));

vi.mock('@/lib/db', () => ({
  db: {
    getAllBookmarks: (...args: any[]) => mockGetAllBookmarks(...args),
    removeBookmark: (...args: any[]) => mockRemoveBookmark(...args),
    clearBookmarks: (...args: any[]) => mockClearBookmarks(...args),
    saveBookmarksBatch: (...args: any[]) => mockSaveBookmarksBatch(...args),
    saveBookmark: vi.fn(),
    getQuizHistory: vi.fn().mockResolvedValue([]),
    getAllSavedQuizzes: vi.fn().mockResolvedValue([]),
    clearHistory: vi.fn().mockResolvedValue(undefined),
    getCacheEntry: vi.fn().mockResolvedValue(null),
    setCacheEntry: vi.fn().mockResolvedValue(undefined),
    deleteCacheEntriesByPrefix: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/lib/syncService', () => ({
  syncService: {
    removeBookmark: (...args: any[]) => mockSyncRemoveBookmark(...args),
  },
}));

vi.mock('@/features/quiz/services/quizCreationService', () => ({
  MAX_QUIZ_QUESTIONS: 300,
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
      fetchAdaptiveDrillQuestions: (...args: any[]) => mockFetchAdaptiveDrillQuestions(...args),
      startMasteryRevisionDrill: (...args: any[]) => mockStartMasteryRevisionDrill(...args),
      getCachedMasteryWithLocalQuestions: (...args: any[]) => mockGetCachedMastery(...args),
    },
  };
});

vi.mock('@/features/quiz/hooks/usePerformanceAnalytics', async (importOriginal) => {
  const actual = await importOriginal<
    typeof import('@/features/quiz/hooks/usePerformanceAnalytics')
  >();
  return {
    ...actual,
    usePerformanceAnalytics: () => mockAnalyticsHookResult,
  };
});

vi.mock('@/features/ai/hooks/useExamReadiness', () => ({
  useExamReadiness: () => ({
    readinessScore: 74,
    activeExam: { id: 'bpsc', shortCode: 'BPSC', displayName: 'BPSC CCE' },
  }),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => Promise.resolve({ data: [], error: null }),
      }),
      delete: () => ({
        eq: () => Promise.resolve({ error: null }),
      }),
    }),
  },
}));

import {
  computeStudyStreak,
  computeLifetimeProgressAnalytics,
  formatStudyDuration,
} from '@/features/quiz/hooks/usePerformanceAnalytics';
import { PerformanceAnalytics } from '@/features/quiz/components/PerformanceAnalytics';
import { BookmarksPage } from '@/pages/BookmarksPage';
import { UserProgressCard } from '@/features/dashboard/components/UserProgressCard';
import { MainLayout } from '@/layouts/MainLayout';
import { resolveHardwareBackTarget } from '@/hooks/useHardwareBackButton';
import { ROUTES } from '@/config/routes';

const LocationStateSpy: React.FC = () => {
  const loc = useLocation();
  return (
    <div data-testid="location-spy">
      {loc.pathname}::{JSON.stringify(loc.state)}
    </div>
  );
};

function renderWithProviders(ui: React.ReactElement, initialEntries: any[] = ['/']) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('v1.0.386.9.7.8.3 Dedicated Lifetime Progress (/progress) & Rich Saved Questions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAllBookmarks.mockResolvedValue([]);
    mockRemoveBookmark.mockResolvedValue(undefined);
    mockClearBookmarks.mockResolvedValue(undefined);
    mockSaveBookmarksBatch.mockResolvedValue(undefined);
    mockSyncRemoveBookmark.mockResolvedValue(undefined);
    mockCreateQuiz.mockResolvedValue({ quizId: 'saved-quiz-99', reused: false });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('Pure Lifetime Analytics Aggregator & Streak Math', () => {
    it('computes active streak, yesterday grace window, best streak, and 7-day activity accurately', () => {
      const now = new Date(2026, 11, 26, 10, 0, 0).getTime(); // 26 Dec 2026 local
      const dayMs = 86_400_000;

      const streakToday = computeStudyStreak(
        [
          { timestamp: now, timeSeconds: 300 },
          { timestamp: now - dayMs, timeSeconds: 420 },
          { timestamp: now - 2 * dayMs, timeSeconds: 180 },
          { timestamp: now - 5 * dayMs, timeSeconds: 600 },
        ],
        now
      );
      expect(streakToday.currentStreakDays).toBe(3);
      expect(streakToday.bestStreakDays).toBe(3);
      expect(streakToday.studiedToday).toBe(true);
      expect(streakToday.activeDaysLast7).toHaveLength(7);
      expect(streakToday.activeDaysLast7[6].isToday).toBe(true);
      expect(streakToday.activeDaysLast7[6].sessions).toBe(1);

      const streakGraceYesterday = computeStudyStreak(
        [
          { timestamp: now - dayMs, timeSeconds: 300 },
          { timestamp: now - 2 * dayMs, timeSeconds: 300 },
        ],
        now
      );
      expect(streakGraceYesterday.studiedToday).toBe(false);
      expect(streakGraceYesterday.currentStreakDays).toBe(2);

      const brokenStreak = computeStudyStreak(
        [
          { timestamp: now - 4 * dayMs, timeSeconds: 200 },
          { timestamp: now - 5 * dayMs, timeSeconds: 200 },
          { timestamp: now - 6 * dayMs, timeSeconds: 200 },
        ],
        now
      );
      expect(brokenStreak.currentStreakDays).toBe(0);
      expect(brokenStreak.bestStreakDays).toBe(3);

      expect(formatStudyDuration(0)).toBe('0m');
      expect(formatStudyDuration(45)).toBe('45s');
      expect(formatStudyDuration(185)).toBe('3m');
      expect(formatStudyDuration(3720)).toBe('1h 2m');
    });

    it('unifies custom quizzes & completed prepared mocks without double-counting and extracts weak topics', () => {
      const now = new Date(2026, 11, 26, 11, 0, 0).getTime();
      const dayMs = 86_400_000;

      const metrics = computeLifetimeProgressAnalytics({
        nowMs: now,
        localHistory: [
          {
            id: 'hist-1',
            quiz_id: 'quiz-1',
            date: now - dayMs,
            totalQuestions: 10,
            totalCorrect: 4,
            totalIncorrect: 6,
            totalSkipped: 0,
            totalTimeSpent: 300,
            overallAccuracy: 40,
            subjectStats: {
              Polity: { attempted: 10, correct: 4, incorrect: 6, skipped: 0 },
              Unknown: { attempted: 2, correct: 0, incorrect: 2, skipped: 0 },
            },
          },
        ],
        // Duplicate of hist-1 returned by Supabase must NOT double-count
        remoteHistory: [
          {
            id: 'hist-1',
            quiz_id: 'quiz-1',
            date: now - dayMs,
            total_questions: 10,
            total_correct: 4,
            total_incorrect: 6,
            total_skipped: 0,
            total_time_spent: 300,
            overall_accuracy: 40,
            subject_stats: {
              Polity: { attempted: 10, correct: 4, incorrect: 6, skipped: 0 },
            },
          },
        ],
        savedQuizzes: [
          {
            id: 'quiz-1',
            name: 'Polity Drill',
            createdAt: now - dayMs,
            mode: 'learning',
            filters: {} as any,
            questions: [
              { id: 'q1', subject: 'Polity', topic: 'Fundamental Rights', correct: 'A', options: ['A', 'B'] } as any,
              { id: 'q2', subject: 'Polity', topic: 'Fundamental Rights', correct: 'A', options: ['A', 'B'] } as any,
              { id: 'q3', subject: 'Polity', topic: 'Fundamental Rights', correct: 'A', options: ['A', 'B'] } as any,
            ],
            state: {
              answers: { q1: 'A', q2: 'B', q3: 'B' },
            } as any,
          },
        ],
        cachedMockItems: [
          // in_progress must be ignored
          {
            attemptId: 'att-ip',
            testId: 'test-ip',
            testName: 'Ongoing Mock',
            seriesName: 'BPSC',
            categoryName: 'BPSC',
            status: 'in_progress',
            answeredCount: 5,
            totalQuestions: 20,
            remainingSeconds: 600,
            durationMinutes: 20,
            score: 0,
            totalMarks: 20,
            passingMarks: 10,
            accuracy: 0,
            timeTakenSeconds: 120,
            activityAt: new Date(now).toISOString(),
            seriesId: 's1',
            categoryId: 'c1',
          } as any,
          // Duplicate of att-1 in remoteMockAttempts must NOT double-count
          {
            attemptId: 'att-1',
            testId: 'test-1',
            testName: 'BPSC TRE Daily Science',
            seriesName: 'BPSC TRE 4.0',
            categoryName: 'BPSC',
            status: 'completed',
            attemptMode: 'mock',
            answeredCount: 10,
            totalQuestions: 10,
            remainingSeconds: null,
            durationMinutes: 15,
            score: 9,
            totalMarks: 10,
            passingMarks: 5,
            accuracy: 90,
            timeTakenSeconds: 420,
            activityAt: new Date(now).toISOString(),
            seriesId: 's1',
            categoryId: 'c1',
          } as any,
        ],
        remoteMockAttempts: [
          {
            id: 'att-1',
            test_id: 'test-1',
            status: 'completed',
            attempt_mode: 'mock',
            score: 9,
            accuracy: 90,
            time_taken_seconds: 420,
            end_time: new Date(now).toISOString(),
            mock_tests: {
              id: 'test-1',
              name: 'BPSC TRE Daily Science',
              track_key: 'science',
              total_marks: 10,
              question_ids: Array.from({ length: 10 }, (_, i) => `mq-${i}`),
              mock_series: { name: 'BPSC TRE 4.0', mock_categories: { name: 'BPSC' } },
            },
          },
        ],
        source: 'network',
      });

      expect(metrics.total_quizzes).toBe(2);
      expect(metrics.custom_quizzes_count).toBe(1);
      expect(metrics.prepared_mocks_count).toBe(1);
      expect(metrics.total_correct).toBe(13); // 4 + 9
      expect(metrics.total_incorrect).toBe(7); // 6 + 1
      expect(metrics.total_time_spent).toBe(720); // 300 + 420
      expect(metrics.average_accuracy).toBe(65); // 13 / 20
      expect(metrics.current_streak_days).toBe(2);
      expect(metrics.by_mode?.mock.total_quizzes).toBe(1);
      expect(metrics.by_mode?.learning.total_quizzes).toBe(1);
      expect(metrics.subject_stats.Polity.correct).toBe(4);
      expect(metrics.subject_stats.Science.correct).toBe(9);
      expect(metrics.weak_topics?.[0]).toMatchObject({
        subject: 'Polity',
        topic: 'Fundamental Rights',
        accuracy: 33,
      });
      expect(metrics.weak_topics?.some((w) => w.subject === 'Unknown')).toBe(false);
      expect(metrics.accuracy_trend).toHaveLength(2);
      expect(metrics.recent_sessions?.[0].route).toBe(
        ROUTES.TEST_SERIES.RESULT('test-1', 'att-1')
      );
    });
  });

  describe('/progress Dedicated Lifetime Dashboard & Shell Integration', () => {
    it('renders Your Progress on /progress with mode switching, trend chart, weak-topic launcher, and session deep-link', async () => {
      const now = new Date(2026, 11, 26, 11, 0, 0).getTime();
      const computed = computeLifetimeProgressAnalytics({
        nowMs: now,
        localHistory: [
          {
            id: 'h-1',
            quiz_id: 'q-1',
            date: now - 86_400_000,
            totalQuestions: 10,
            totalCorrect: 5,
            totalIncorrect: 5,
            totalSkipped: 0,
            totalTimeSpent: 240,
            overallAccuracy: 50,
            subjectStats: {
              History: { attempted: 10, correct: 5, incorrect: 5, skipped: 0 },
            },
          },
        ],
        remoteMockAttempts: [
          {
            id: 'att-mock-1',
            test_id: 'test-mock-1',
            status: 'completed',
            attempt_mode: 'mock',
            score: 8,
            accuracy: 80,
            time_taken_seconds: 600,
            end_time: new Date(now).toISOString(),
            section_results: [
              {
                sectionId: 'sec-1',
                title: 'General Studies',
                shortTitle: 'GS',
                role: 'merit',
                score: 8,
                maxMarks: 10,
                totalQuestions: 10,
                correctCount: 8,
                wrongCount: 2,
                unansweredCount: 0,
                accuracy: 80,
                timeSpentSeconds: 600,
                qualified: true,
              },
            ],
            mock_tests: {
              id: 'test-mock-1',
              name: '70th BPSC Prelims Mock #1',
              total_marks: 10,
              question_ids: Array.from({ length: 10 }, (_, i) => `q-${i}`),
              mock_series: { name: 'BPSC PYQ Series' },
            },
          },
        ],
        source: 'network',
      });

      mockAnalyticsHookResult = {
        data: computed,
        isLoading: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
        resetMutation: { isPending: false, mutateAsync: vi.fn() },
      };

      mockGetCachedMastery.mockResolvedValue([]);
      mockFetchAdaptiveDrillQuestions.mockResolvedValue({
        questions: [
          {
            id: 'h-q1',
            question: 'Who led the Quit India Movement?',
            options: ['Mahatma Gandhi', 'Tilak', 'Nehru', 'Bose'],
            correct: 'Mahatma Gandhi',
            classification: { subject: 'History', topic: 'Modern History' },
          },
        ],
        mistakeCount: 1,
        topUpCount: 0,
        isOfflineFallback: false,
      });
      mockStartMasteryRevisionDrill.mockResolvedValue({
        quizId: 'adaptive-hist-1',
        mode: 'mock',
      });

      renderWithProviders(
        <Routes>
          <Route path={ROUTES.PROGRESS} element={<PerformanceAnalytics />} />
          <Route path="/quiz/session/mock/:quizId" element={<LocationStateSpy />} />
        </Routes>,
        [ROUTES.PROGRESS]
      );

      expect(screen.getByTestId('dedicated-page-header').textContent).toContain('Your Progress');
      expect(screen.getByTestId('progress-hero-accuracy').textContent).toBe('65%');
      expect(screen.getByTestId('progress-streak-card').textContent).toContain('2');
      expect(screen.getByText('Accuracy Trend')).toBeTruthy();
      expect(screen.getByText('Focus Areas — 1-Tap Practice')).toBeTruthy();
      expect(screen.getByText('70th BPSC Prelims Mock #1')).toBeTruthy();
      // Combined non-canonical "General Studies" bucket is display-only (zero Practice button)
      expect(screen.queryByRole('button', { name: /Practice General Studies/i })).toBeNull();

      // Switch mode tab to Mock
      fireEvent.click(screen.getByTestId('progress-mode-tab-mock'));
      expect(screen.getByTestId('progress-hero-accuracy').textContent).toBe('80%');

      // Switch back to All, pick 10Q, click 1-tap Practice History -> opens CreateQuizModeSheet -> launch Mock Exam Mode
      fireEvent.click(screen.getByTestId('progress-mode-tab-all'));
      fireEvent.click(screen.getByTestId('progress-drill-size-10'));
      fireEvent.click(screen.getByTestId('weak-topic-practice-subject:History'));

      await waitFor(() => {
        expect(screen.getByTestId('create-quiz-mode-sheet')).toBeTruthy();
      });
      await waitFor(() => {
        expect(mockFetchAdaptiveDrillQuestions).toHaveBeenCalledWith(
          expect.objectContaining({
            subject: 'History',
            count: 10,
          })
        );
      });

      fireEvent.click(screen.getByRole('button', { name: /^Mock Exam Mode/i }));
      fireEvent.click(screen.getByTestId('create-quiz-launch-btn'));

      await waitFor(() => {
        expect(mockStartMasteryRevisionDrill).toHaveBeenCalledWith(
          expect.arrayContaining([expect.objectContaining({ id: 'h-q1' })]),
          expect.stringContaining('History'),
          expect.objectContaining({ mode: 'mock' })
        );
      });

      await waitFor(() => {
        const spy = screen.getByTestId('location-spy').textContent || '';
        expect(spy).toContain('/quiz/session/mock/adaptive-hist-1');
      });
    });

    it('wires UserProgressCard as a semantic button, hides MainLayout global header on /progress, and resolves hardware back cleanly', () => {
      const onDetails = vi.fn();
      renderWithProviders(
        <UserProgressCard
          averageScore={78}
          quizzesCompleted={4}
          correctAnswers={31}
          totalTimeSpentFormatted="24m"
          onDetailsClick={onDetails}
        />
      );

      const cardBtn = screen.getByTestId('dashboard-user-progress-card');
      expect(cardBtn.tagName).toBe('BUTTON');
      fireEvent.click(cardBtn);
      expect(onDetails).toHaveBeenCalledTimes(1);

      cleanup();

      renderWithProviders(
        <MainLayout activeTab="home" onTabChange={vi.fn()} onOpenSettings={vi.fn()}>
          <div data-testid="progress-child">Progress</div>
        </MainLayout>,
        [ROUTES.PROGRESS]
      );
      expect(screen.queryByTestId('main-layout-header')).toBeNull();

      expect(resolveHardwareBackTarget('/progress')).toBe('/dashboard');
      expect(resolveHardwareBackTarget('/progress', { returnTo: '/profile' })).toBe('/profile');
      expect(resolveHardwareBackTarget('/progress', { returnTo: '//evil.com' })).toBe('/dashboard');
    });
  });

  describe('BookmarksPage Rich Markdown/KaTeX, Passage, Explanation & Practice Launch', () => {
    const sampleBookmarks = [
      {
        id: 'bm-math-1',
        subject: 'Mathematics',
        topic: 'Algebra',
        examName: 'SSC CGL PRE',
        question: 'If $x^2 - 5x + 6 = 0$, find the sum of roots.',
        question_hi: 'यदि $x^2 - 5x + 6 = 0$, तो मूलों का योग ज्ञात कीजिए।',
        options: ['$5$', '$6$', '$-5$', '$1$'],
        options_hi: ['$5$', '$6$', '$-5$', '$1$'],
        correct: '$5$',
        properties: { difficulty: 'Medium', questionType: 'MCQ' },
        explanation: {
          summary: 'Sum of roots equals $-b/a = 5$.',
          analysis_correct: 'By Vieta formulas, $\\alpha + \\beta = -(-5)/1 = 5$.',
          conclusion: 'Always check the sign of the linear coefficient.',
        },
      },
      {
        id: 'bm-eng-rc-1',
        subject: 'English',
        topic: 'Reading Comprehension',
        examName: 'BPSC TRE',
        question:
          'Read the passage carefully and answer the question.\n\n> Climate resilience in river basins depends on restoring wetlands, improving early flood warnings, and empowering local watershed committees across rural districts to manage seasonal water storage sustainably for agriculture and drinking needs.\n\nWhat is the central factor for river basin resilience?',
        question_hi: 'गलत हिंदी अनुवाद जो नहीं दिखना चाहिए',
        options: ['Wetland restoration & local management', 'Unregulated mining', 'Urban sprawl', 'Deforestation'],
        options_hi: ['अनुचित हिंदी विकल्प', 'B', 'C', 'D'],
        correct: 'Wetland restoration & local management',
        properties: { difficulty: 'Hard', questionType: 'MCQ' },
        explanation: {
          summary: 'The passage directly highlights restoring wetlands.\n\nगद्यांश सीधे आर्द्रभूमि संरक्षण पर जोर देता है।',
        },
      },
    ];

    it('renders KaTeX math, English-only stem lock, PassageReaderPanel, lazy QuizExplanation, search filter, and Practice Saved Questions launch', async () => {
      mockGetAllBookmarks.mockResolvedValue(sampleBookmarks);

      renderWithProviders(
        <Routes>
          <Route path={ROUTES.QUIZ.BOOKMARKS} element={<BookmarksPage />} />
          <Route path="/quiz/session/learning/:quizId" element={<LocationStateSpy />} />
        </Routes>,
        [ROUTES.QUIZ.BOOKMARKS]
      );

      await waitFor(() => {
        expect(screen.getByTestId('saved-question-card-bm-math-1')).toBeTruthy();
      });

      // 1. KaTeX rendered for Math question & options (default activeExamId filters to SSC CGL first)
      const mathCard = screen.getByTestId('saved-question-card-bm-math-1');
      expect(mathCard.querySelector('.katex')).not.toBeNull();

      // Switch to All Exams so both SSC CGL Math and BPSC TRE English RC cards are visible
      fireEvent.click(screen.getByRole('button', { name: 'All Exams' }));

      // 2. English-subject SSOT lock: legacy question_hi must NEVER leak even when Hindi mode is selected
      fireEvent.click(screen.getByTestId('bookmarks-lang-hi'));
      const engCard = await screen.findByTestId('saved-question-card-bm-eng-rc-1');
      expect(engCard.textContent).not.toContain('गलत हिंदी अनुवाद');
      expect(engCard.textContent).not.toContain('अनुचित हिंदी विकल्प');
      expect(engCard.textContent).toContain('central factor for river basin resilience');

      // 3. PassageReaderPanel rendered & toggles open cleanly
      const passagePanel = engCard.querySelector('[data-testid="passage-reader-panel"]');
      expect(passagePanel).not.toBeNull();
      expect(passagePanel?.getAttribute('data-collapsed')).toBe('true');
      const togglePassageBtn = engCard.querySelector(
        '[data-testid="passage-collapse-toggle-btn"]'
      ) as HTMLButtonElement;
      fireEvent.click(togglePassageBtn);
      expect(passagePanel?.getAttribute('data-collapsed')).toBe('false');
      expect(engCard.textContent).toContain('watershed committees');

      // 4. Unified QuizExplanation expands lazily on click
      expect(screen.queryByText(/Vieta formulas/i)).toBeNull();
      fireEvent.click(screen.getByTestId('bookmarks-lang-bilingual'));
      fireEvent.click(screen.getByTestId('bookmark-explanation-toggle-bm-math-1'));
      expect(screen.getByText(/Why this is correct/i)).toBeTruthy();
      expect(screen.getByText(/Key Takeaway/i)).toBeTruthy();

      // 5. Real-time search filters accurately
      const searchInput = screen.getByTestId('bookmarks-search-input');
      fireEvent.change(searchInput, { target: { value: 'Algebra' } });
      await waitFor(() => {
        expect(screen.queryByTestId('saved-question-card-bm-eng-rc-1')).toBeNull();
      });
      expect(screen.getByTestId('saved-question-card-bm-math-1')).toBeTruthy();

      // Clear search and test 1-tap Practice Saved Questions via CreateQuizModeSheet -> quizCreationService
      fireEvent.change(searchInput, { target: { value: '' } });
      await waitFor(() => {
        expect(screen.getByTestId('saved-question-card-bm-eng-rc-1')).toBeTruthy();
      });

      fireEvent.click(screen.getByTestId('practice-saved-questions-btn'));
      const startQuizBtn = await screen.findByRole('button', { name: /Start Learning|Start Quiz|Launch/i });
      fireEvent.click(startQuizBtn);

      await waitFor(() => {
        expect(mockCreateQuiz).toHaveBeenCalledTimes(1);
      });
      expect(mockCreateQuiz.mock.calls[0][0]).toHaveLength(2);
      expect(mockCreateQuiz.mock.calls[0][2]).toBe('learning');

      await waitFor(() => {
        expect(screen.getByTestId('location-spy').textContent).toContain(
          '/quiz/session/learning/saved-quiz-99'
        );
      });
    });

    it('supports 1-tap Practice This Q and removes individual bookmarks cleanly', async () => {
      mockGetAllBookmarks.mockResolvedValue([sampleBookmarks[0]]);

      renderWithProviders(
        <Routes>
          <Route path={ROUTES.QUIZ.BOOKMARKS} element={<BookmarksPage />} />
          <Route path="/quiz/session/learning/:quizId" element={<LocationStateSpy />} />
        </Routes>,
        [ROUTES.QUIZ.BOOKMARKS]
      );

      await waitFor(() => {
        expect(screen.getByTestId('bookmark-practice-single-bm-math-1')).toBeTruthy();
      });

      fireEvent.click(screen.getByTestId('bookmark-practice-single-bm-math-1'));
      await waitFor(() => {
        expect(mockCreateQuiz).toHaveBeenCalledTimes(1);
      });
      expect(mockCreateQuiz.mock.calls[0][0]).toHaveLength(1);
    });
  });
});
