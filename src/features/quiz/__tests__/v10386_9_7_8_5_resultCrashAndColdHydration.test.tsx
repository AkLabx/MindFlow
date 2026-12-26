import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, act, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockDb = vi.hoisted(() => ({
  getQuiz: vi.fn(),
  saveQuiz: vi.fn().mockResolvedValue(undefined),
  getAllBookmarks: vi.fn().mockResolvedValue([]),
  saveBookmarksBatch: vi.fn().mockResolvedValue(undefined),
  saveBookmark: vi.fn().mockResolvedValue(undefined),
  removeBookmark: vi.fn().mockResolvedValue(undefined),
  saveQuizHistory: vi.fn().mockResolvedValue(undefined),
  getQuizHistory: vi.fn().mockResolvedValue([]),
  saveSynonymInteraction: vi.fn().mockResolvedValue(undefined),
  saveOWSInteraction: vi.fn().mockResolvedValue(undefined),
  saveIdiomInteraction: vi.fn().mockResolvedValue(undefined),
  getAllSavedQuizzes: vi.fn().mockResolvedValue([]),
  enforceStorageQuota: vi.fn().mockResolvedValue(undefined),
}));

const mockSupabaseState = vi.hoisted(() => ({
  userId: 'user-cold-1',
  sessionRow: null as any,
  questionRows: [] as any[],
  historyRows: [] as any[],
  bookmarkRows: [] as any[],
  fromCalls: [] as string[],
}));

const makeChain = (table: string) => {
  const resultForTable = () => {
    if (table === 'quiz_sessions') {
      return { data: mockSupabaseState.sessionRow, error: mockSupabaseState.sessionRow ? null : { message: 'missing' } };
    }
    if (table === 'questions') {
      return { data: mockSupabaseState.questionRows, error: null };
    }
    if (table === 'quiz_session_results') {
      return { data: mockSupabaseState.historyRows, error: null };
    }
    if (table === 'user_bookmarks') {
      return { data: mockSupabaseState.bookmarkRows, error: null };
    }
    return { data: [], error: null };
  };

  const chain: any = {
    select: () => chain,
    eq: () => chain,
    neq: () => chain,
    is: () => chain,
    in: () => Promise.resolve(resultForTable()),
    order: () => chain,
    limit: () => Promise.resolve({ data: [], error: null }),
    single: () => Promise.resolve(resultForTable()),
    maybeSingle: () => Promise.resolve(resultForTable()),
    then: (resolve: any, reject: any) => Promise.resolve(resultForTable()).then(resolve, reject),
  };
  return chain;
};

vi.mock('@/lib/db', () => ({ db: mockDb }));
vi.mock('../../../lib/db', () => ({ db: mockDb }));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({
        data: { session: { user: { id: mockSupabaseState.userId } } },
        error: null,
      })),
    },
    from: vi.fn((table: string) => {
      mockSupabaseState.fromCalls.push(table);
      return makeChain(table);
    }),
  },
}));
vi.mock('../../../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({
        data: { session: { user: { id: mockSupabaseState.userId } } },
        error: null,
      })),
    },
    from: vi.fn((table: string) => {
      mockSupabaseState.fromCalls.push(table);
      return makeChain(table);
    }),
  },
}));

const mockFetchQuestionsByIds = vi.hoisted(() => vi.fn(async (_ids: string[]) => [] as any[]));
vi.mock('@/features/quiz/services/questionService', () => ({
  fetchQuestionsByIds: mockFetchQuestionsByIds,
}));
vi.mock('../services/questionService', () => ({
  fetchQuestionsByIds: mockFetchQuestionsByIds,
}));

const mockUseAuth = vi.hoisted(() => vi.fn(() => ({ user: { id: 'user-cold-1' } })));
vi.mock('@/features/auth/context/AuthContext', () => ({ useAuth: mockUseAuth }));
vi.mock('../context/AuthContext', () => ({ useAuth: mockUseAuth }));

const mockFetchContinueLearning = vi.hoisted(() => vi.fn(async () => []));
vi.mock('@/features/mock-tests/api/mockTestsApi', () => ({
  MOCK_CACHE_INVALIDATED_EVENT: 'mindflow-mock-cache-invalidated',
  fetchContinueLearningItems: mockFetchContinueLearning,
  getCachedContinueLearningSnapshot: vi.fn(() => null),
  readContinueLearningIndexedDBCache: vi.fn(async () => null),
  cachePreparedMockAttemptDetail: vi.fn(),
  invalidatePreparedMockPostReplayCaches: vi.fn(),
  isTestAttemptLocallyCompleted: vi.fn(() => false),
  reconcileCourseEntitlementsOnReconnect: vi.fn(),
  sanitizeTimeSpentMap: vi.fn((v) => v),
}));

import { classifyVendorChunk } from '../../../../vite.vendorChunks';
import { ResultGuard, isFullyHydratedQuestionList } from '../components/ResultGuard';
import { useQuizSessionStore } from '../stores/useQuizSessionStore';
import { useBookmarkStore } from '../stores/useBookmarkStore';
import { useExamContextStore } from '@/stores/useExamContextStore';
import { useProfileStats } from '@/features/auth/hooks/useProfileStats';
import { syncService } from '@/lib/syncService';
import { queryClient as appQueryClient } from '@/lib/queryClient';

const makeQuestion = (id: string, text = `Question ${id}`) => ({
  id,
  v1_id: `V1-${id}`,
  question: text,
  options: ['A', 'B', 'C', 'D'],
  correct: 'A',
  sourceInfo: { examName: 'BPSC CCE PRE', examYear: 2024 },
  classification: { subject: 'Polity', topic: 'FR' },
  tags: [],
  properties: { difficulty: 'Medium', questionType: 'MCQ' },
  explanation: { summary: 'Explanation' },
});

describe('v1.0.386.9.7.8.5 Result TDZ circular-chunk fix & cold-device hydration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    mockSupabaseState.sessionRow = null;
    mockSupabaseState.questionRows = [];
    mockSupabaseState.historyRows = [];
    mockSupabaseState.bookmarkRows = [];
    mockSupabaseState.fromCalls = [];
    useQuizSessionStore.getState().resetStore();
    useBookmarkStore.getState().resetStore();
    useExamContextStore.getState().resetExamContext();
    localStorage.removeItem('mindflow_exam_context_v1');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('classifies shared Unified/HAST packages into vendor-markdown and isolates vendor-syntax one-way', () => {
    const markdownModules = [
      'D:/app/node_modules/property-information/lib/html.js',
      'D:/app/node_modules/hastscript/lib/index.js',
      'D:/app/node_modules/hast-util-parse-selector/index.js',
      'D:/app/node_modules/comma-separated-tokens/index.js',
      'D:/app/node_modules/space-separated-tokens/index.js',
      'D:/app/node_modules/decode-named-character-reference/index.js',
      'D:/app/node_modules/parse-entities/index.js',
      'D:/app/node_modules/is-alphabetical/index.js',
      'D:/app/node_modules/character-entities/index.js',
      'D:/app/node_modules/react-markdown/index.js',
      'D:/app/node_modules/rehype-katex/index.js',
      'D:/app/node_modules/katex/dist/katex.mjs',
    ];
    for (const id of markdownModules) {
      expect(classifyVendorChunk(id)).toBe('vendor-markdown');
    }

    const syntaxModules = [
      'D:/app/node_modules/react-syntax-highlighter/dist/esm/prism.js',
      'D:/app/node_modules/refractor/lang/javascript.js',
      'D:/app/node_modules/prismjs/components/prism-core.js',
      'D:/app/node_modules/highlight.js/lib/core.js',
      'D:/app/node_modules/lowlight/lib/core.js',
      'D:/app/node_modules/fault/index.js',
      'D:/app/node_modules/format/index.js',
    ];
    for (const id of syntaxModules) {
      expect(classifyVendorChunk(id)).toBe('vendor-syntax');
    }

    expect(classifyVendorChunk('D:/app/node_modules/date-fns/format.js')).toBeUndefined();
    expect(classifyVendorChunk('D:/app/node_modules/@babel/runtime/helpers/esm/extends.js')).toBe(
      'vendor-react'
    );
  });

  it('has zero static ESM circular chunk cycles in built dist/assets', () => {
    const assetsDir = path.resolve(process.cwd(), 'dist/assets');
    if (!fs.existsSync(assetsDir)) return;

    const jsFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
    expect(jsFiles.length).toBeGreaterThan(0);

    const graph = new Map<string, string[]>();
    // Match minified Rollup imports with or without whitespace (e.g. `}from"./chunk.js"`)
    const importRegex = /from\s*["']\.\/([^"']+\.js)["']|import\s*["']\.\/([^"']+\.js)["']/g;
    for (const file of jsFiles) {
      const content = fs.readFileSync(path.join(assetsDir, file), 'utf8');
      const deps = new Set<string>();
      let match: RegExpExecArray | null;
      while ((match = importRegex.exec(content)) !== null) {
        const dep = match[1] || match[2];
        if (dep) deps.add(dep);
      }
      graph.set(file, [...deps]);

      if (file.startsWith('vendor-markdown-')) {
        for (const dep of deps) {
          expect(dep.startsWith('vendor-syntax-')).toBe(false);
        }
      }
    }

    const visiting = new Set<string>();
    const visited = new Set<string>();
    const cycles: string[][] = [];
    const stack: string[] = [];

    const dfs = (node: string) => {
      visiting.add(node);
      stack.push(node);
      for (const next of graph.get(node) || []) {
        if (!graph.has(next)) continue;
        if (visiting.has(next)) {
          cycles.push([...stack.slice(stack.indexOf(next)), next]);
        } else if (!visited.has(next)) {
          dfs(next);
        }
      }
      stack.pop();
      visiting.delete(node);
      visited.add(node);
    };

    for (const file of jsFiles) {
      if (!visited.has(file)) dfs(file);
    }
    expect(cycles).toEqual([]);
  });

  it('validates question completeness strictly including bilingual Hindi-only records', () => {
    expect(isFullyHydratedQuestionList([])).toBe(false);
    expect(isFullyHydratedQuestionList([{ id: 'q1' }])).toBe(false);
    expect(isFullyHydratedQuestionList([{ id: 'q1', question: '', options: [] }])).toBe(false);
    expect(isFullyHydratedQuestionList([{ id: 'q1', question: 'Q1', options: [] }])).toBe(false);
    expect(isFullyHydratedQuestionList([makeQuestion('q1')])).toBe(true);
    expect(
      isFullyHydratedQuestionList([
        { id: 'q-hi', question: '', question_hi: 'भारत की राजधानी?', options: [], options_hi: ['दिल्ली', 'मुंबई'] },
      ])
    ).toBe(true);
  });

  it('ResultGuard re-hydrates partial sliding-window stubs and writes through to MindFlowDB without duplicating state.activeQuestions', async () => {
    const q1 = makeQuestion('q1');
    const q2 = makeQuestion('q2');
    useQuizSessionStore.setState({
      quizId: 'quiz-partial',
      status: 'result',
      activeQuestions: [q1, { id: 'q2', question: '', options: [] } as any],
    });
    mockDb.getQuiz.mockResolvedValue(undefined);
    mockSupabaseState.sessionRow = {
      id: 'quiz-partial',
      user_id: 'user-cold-1',
      name: 'FR FD Polity Quiz',
      status: 'result',
      mode: 'learning',
      filters: {},
      created_at: '2026-12-26T00:00:00.000Z',
      question_count: 2,
      state: { status: 'result', answers: { q1: 'A' } },
      quiz_session_questions: [
        { question_id: 'q1', sort_order: 0 },
        { question_id: 'q2', sort_order: 1 },
      ],
    };
    mockSupabaseState.questionRows = [q1, q2];

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/result/quiz-partial']}>
          <Routes>
            <Route
              path="/result/:quizId"
              element={
                <ResultGuard>
                  <div data-testid="result-ok">Result Ready</div>
                </ResultGuard>
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getByTestId('result-ok')).toBeInTheDocument());
    expect(useQuizSessionStore.getState().activeQuestions).toHaveLength(2);
    expect(isFullyHydratedQuestionList(useQuizSessionStore.getState().activeQuestions)).toBe(true);
    expect(mockDb.saveQuiz).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'quiz-partial',
        questions: [q1, q2],
        state: expect.objectContaining({ status: 'result', activeQuestions: [] }),
      }),
      { skipRemotePush: true }
    );
  });

  it('ResultGuard renders 0ms from warm MindFlowDB cache without querying Supabase when fully hydrated', async () => {
    const q1 = makeQuestion('q1');
    mockDb.getQuiz.mockResolvedValue({
      id: 'quiz-warm',
      name: 'Warm Cached Quiz',
      createdAt: Date.now(),
      filters: {},
      mode: 'learning',
      questions: [q1],
      state: { status: 'result', answers: { q1: 'A' } },
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={['/result/quiz-warm']}>
          <Routes>
            <Route
              path="/result/:quizId"
              element={
                <ResultGuard>
                  <div data-testid="warm-ok">Warm Ready</div>
                </ResultGuard>
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => expect(screen.getByTestId('warm-ok')).toBeInTheDocument());
    expect(mockSupabaseState.fromCalls).toEqual([]);
    expect(useQuizSessionStore.getState().activeQuestions).toHaveLength(1);
  });

  it('syncOnLogin preserves quiz_id, hydrates useBookmarkStore immediately, batches DB writes, and invalidates dependent queries', async () => {
    const invalidateSpy = vi.spyOn(appQueryClient, 'invalidateQueries');
    mockSupabaseState.historyRows = [
      {
        id: 'hist-1',
        quiz_id: 'quiz-123',
        date: 1735000000000,
        total_questions: 10,
        total_correct: 8,
        total_incorrect: 2,
        total_skipped: 0,
        total_time_spent: 120,
        overall_accuracy: 80,
        difficulty: 'Mixed',
        subject_stats: {},
      },
    ];
    mockSupabaseState.bookmarkRows = [{ question_id: 'bm-1' }];
    const hydratedBm = makeQuestion('bm-1');
    mockFetchQuestionsByIds.mockResolvedValueOnce([hydratedBm]);

    await syncService.syncOnLogin('user-cold-sync-test', false);

    expect(mockDb.saveQuizHistory).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'hist-1', quiz_id: 'quiz-123' }),
      { skipRemotePush: true }
    );
    expect(mockDb.saveBookmarksBatch).toHaveBeenCalledWith([hydratedBm]);
    expect(useBookmarkStore.getState().bookmarks).toContain('bm-1');
    expect(useBookmarkStore.getState().bookmarks).toContain('V1-bm-1');

    const invalidatedKeys = invalidateSpy.mock.calls.map((c) => JSON.stringify(c[0]?.queryKey));
    expect(invalidatedKeys).toContain(JSON.stringify(['bookmarks']));
    expect(invalidatedKeys).toContain(JSON.stringify(['dashboard-bookmark-count']));
    expect(invalidatedKeys).toContain(JSON.stringify(['saved-quizzes']));
    expect(invalidatedKeys).toContain(JSON.stringify(['attempted-quizzes']));
    expect(invalidatedKeys).toContain(JSON.stringify(['latest-paused-quiz']));
    expect(invalidatedKeys).toContain(JSON.stringify(['performance-analytics']));
  });

  it('useExamContextStore restores target_exam only when local storage has no explicit choice', () => {
    expect(localStorage.getItem('mindflow_exam_context_v1')).toBeNull();
    const restored = useExamContextStore.getState().hydrateFromRemoteTargetExam('BPSC');
    expect(restored).toBe(true);
    expect(useExamContextStore.getState().activeExamId).toBe('bpsc');

    // Once user explicitly saved a choice on this device, remote restore must not overwrite it
    useExamContextStore.getState().setActiveExam('rrb_ntpc', 'strip');
    expect(localStorage.getItem('mindflow_exam_context_v1')).not.toBeNull();
    const overwritten = useExamContextStore.getState().hydrateFromRemoteTargetExam('BPSC');
    expect(overwritten).toBe(false);
    expect(useExamContextStore.getState().activeExamId).toBe('rrb_ntpc');
  });

  it('useProfileStats fetches remote quiz history when local is empty and updates on mindflow-sync-complete', async () => {
    mockDb.getQuizHistory.mockResolvedValueOnce([]);
    mockSupabaseState.historyRows = [
      {
        id: 'hist-remote-1',
        quiz_id: 'quiz-99',
        date: 1735000000000,
        total_questions: 20,
        total_correct: 15,
        total_incorrect: 5,
        total_skipped: 0,
        total_time_spent: 300,
        overall_accuracy: 75,
        difficulty: 'Mixed',
        subject_stats: {},
      },
    ];

    const StatsProbe = () => {
      const { stats } = useProfileStats();
      return (
        <div>
          <span data-testid="count">{stats.quizzesCompleted}</span>
          <span data-testid="correct">{stats.correctAnswers}</span>
        </div>
      );
    };

    render(<StatsProbe />);
    await waitFor(() => expect(screen.getByTestId('count').textContent).toBe('1'));
    expect(screen.getByTestId('correct').textContent).toBe('15');
    expect(mockDb.saveQuizHistory).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'hist-remote-1', quiz_id: 'quiz-99' }),
      { skipRemotePush: true }
    );

    mockDb.getQuizHistory.mockResolvedValueOnce([
      {
        id: 'hist-remote-1',
        quiz_id: 'quiz-99',
        totalCorrect: 15,
        totalIncorrect: 5,
        totalTimeSpent: 300,
        subjectStats: {},
      },
      {
        id: 'hist-remote-2',
        quiz_id: 'quiz-100',
        totalCorrect: 10,
        totalIncorrect: 0,
        totalTimeSpent: 100,
        subjectStats: {},
      },
    ]);

    act(() => {
      window.dispatchEvent(new Event('mindflow-sync-complete'));
    });
    await waitFor(() => expect(screen.getByTestId('count').textContent).toBe('2'));
    expect(screen.getByTestId('correct').textContent).toBe('25');
  });
});
