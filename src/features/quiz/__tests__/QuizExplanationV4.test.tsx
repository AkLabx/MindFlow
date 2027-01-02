/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QuizExplanationV4 } from '../components/v4/QuizExplanationV4';
import { BlockRenderer } from '../components/v4/BlockRenderer';
import { QuizExplanation } from '../components/QuizExplanation';
import { QuestionSolutionCard } from '../components/QuestionSolutionCard';
import { LearningSession } from '../learning/LearningSession';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import {
  fetchPreparedMockTestQuestions,
  readPreparedTestQuestionsIndexedDBCache,
} from '@/features/mock-tests/api/examQuestionsAndAttempts';
import {
  MOCK_TEST_QUESTIONS_IDB_PREFIX,
  clearPreparedMockTestsCache,
  memoryTestQuestionsCache,
} from '@/features/mock-tests/api/mockCacheAndSync';
import { resolveInstantOptionVisualState } from '@/features/mock-tests/components/cbt/InstantAnswerReveal';
import { classifyQuestionPace } from '@/features/mock-tests/api/solutionsAndReports';
import { computePreparedMockSubjectBreakdown } from '@/features/mock-tests/api/scoringAndAnalytics';
import { hasV4Explanation, normalizeV4QuestionFields } from '../utils/quizV4Adapter';
import type { ExplanationBlock, ExplanationV4 } from '@/types/quizV4';
import type { Question } from '@/types/models';

const { mockGetCacheEntry, mockSetCacheEntry, mockRpc, mockShowToast, mockUser, mockProfile } =
  vi.hoisted(() => ({
    mockGetCacheEntry: vi.fn(),
    mockSetCacheEntry: vi.fn(),
    mockRpc: vi.fn(),
    mockShowToast: vi.fn(),
    mockUser: { id: '00000000-0000-4000-8000-000000000920', email: 'v4hotfix@mindflow.app' },
    mockProfile: {
      id: '00000000-0000-4000-8000-000000000920',
      role: 'student',
      student_id: 'MIND-920001',
      full_name: 'V4 Hotfix Tester',
    },
  }));

vi.mock('@/lib/supabase', () => ({
  SUPABASE_URL: 'https://sjcfagpjstbfxuiwhlps.supabase.co',
  supabase: {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
    })),
    rpc: mockRpc,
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
    getCacheEntry: mockGetCacheEntry,
    setCacheEntry: mockSetCacheEntry,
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
  useNotification: () => ({ showToast: mockShowToast }),
}));

vi.mock('@/stores/useNotificationStore', () => {
  const storeState = { showToast: mockShowToast, toasts: [] };
  const useNotificationStore = Object.assign(
    (selector?: (state: typeof storeState) => unknown) =>
      typeof selector === 'function' ? selector(storeState) : storeState,
    { getState: () => storeState }
  );
  return {
    useNotificationStore,
    useNotification: () => ({ showToast: mockShowToast }),
  };
});

const makeQuestion = (overrides: Partial<Question> = {}): Question => ({
  id: 'q-v4-1',
  v1_id: 'HIS101',
  sourceInfo: { examName: 'BPSC', examYear: 2025 },
  classification: { subject: 'History', topic: 'Modern History' },
  tags: ['ModernIndia', '1857'],
  properties: { difficulty: 'Medium', questionType: 'MCQ' },
  question: 'Sample question?',
  options: ['A', 'B', 'C', 'D'],
  correct: 'A',
  explanation: {},
  verified: true,
  as_of: '2025-09-13',
  ...overrides,
});

describe('MarkdownRenderer — safe inline ==highlight== and {{ok/bad/accent:...}} without rehypeRaw', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders ==highlight== and {{ok:...}} / {{bad:...}} / {{accent:...}} safely', () => {
    const md =
      'Use ==Article 110== here, {{ok:Correct fact}}, {{bad:Wrong myth}}, and {{accent:Key Date}}.';
    const { container } = render(<MarkdownRenderer content={md} />);

    const mark = container.querySelector('mark');
    expect(mark?.textContent).toBe('Article 110');
    expect(container.querySelector('[data-mf-tag="ok"]')?.textContent).toBe('Correct fact');
    expect(container.querySelector('[data-mf-tag="bad"]')?.textContent).toBe('Wrong myth');
    expect(container.querySelector('[data-mf-tag="accent"]')?.textContent).toBe('Key Date');
  });

  it('never executes HTML inside highlights and never mutates code spans or math', () => {
    const md =
      '==E=mc^2== ==<script>window.__hlXss=true</script>== `{{ok:literal}}` $a==b$ {{bad:<img src=x onerror=alert(1)>}}';
    const { container } = render(<MarkdownRenderer content={md} />);

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect((window as any).__hlXss).toBeUndefined();
    expect(container.querySelector('mark')?.textContent).toBe('E=mc^2');
    expect(container.textContent).toContain('<script>window.__hlXss=true</script>');
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(container.querySelector('code')?.textContent).toBe('{{ok:literal}}');
    expect(container.querySelector('[data-mf-tag="ok"]')).toBeNull();
    expect(container.querySelector('.katex-error')).toBeNull();

    // Ensure JS strict equality `===` in prose never triggers false highlights
    const { container: eqContainer } = render(
      <MarkdownRenderer content="Compare a === b and c === d safely." />
    );
    expect(eqContainer.querySelector('mark')).toBeNull();
  });
});

describe('QuizExplanationV4 & BlockRenderer — all 12 polymorphic blocks', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders hook, all 12 blocks, trap, takeaway, Quick Check <details>, and metadata footer', () => {
    const explanation: ExplanationV4 = {
      hook: { en: 'Plassey shifted power in Bengal.', hi: 'प्लासी ने बंगाल में सत्ता बदल दी।' },
      blocks: [
        { type: 'concept', title: 'Background', text: '==1757== marked Company expansion.' },
        { type: 'timeline', items: [{ when: '1757', what: 'Battle of Plassey' }] },
        { type: 'flow', nodes: ['Conflict', 'Alliance', 'Victory'] },
        { type: 'table', title: 'Comparison', columns: ['Event', 'Year'], rows: [['Plassey', '1757']] },
        { type: 'formula', latex: 'v = u + at', note: 'First equation of motion' },
        { type: 'steps', items: ['Identify forces', 'Compute net acceleration'] },
        { type: 'shortcut', text: 'Check unit cancellation first.' },
        {
          type: 'rule',
          text: 'Singular subject takes singular verb.',
          wrong: 'They goes home.',
          right: 'They go home.',
          examples: ['She goes home.'],
        },
        {
          type: 'words',
          items: [
            { word: 'Lucid', meaning: 'Clear and easy', synonyms: ['Plain'], antonyms: ['Vague'] },
          ],
        },
        { type: 'mnemonic', text: 'VIBGYOR' },
        { type: 'code', language: 'sql', code: 'SELECT 1 AS ok;' },
        { type: 'image', title: 'Diagram', url: 'https://example.com/map.webp', alt: 'River basin' },
      ],
      trap: 'Do not confuse {{bad:1764}} with {{ok:1757}}.',
      takeaway: 'Remember Plassey (1757) precedes Buxar (1764).',
      quick_check: {
        q: { en: 'Who led the British?', hi: 'अंग्रेजों का नेतृत्व किसने किया?' },
        a: { en: 'Robert Clive', hi: 'रॉबर्ट क्लाइव' },
      },
      ncert_ref: 'Class 8 History Ch. 2',
    };

    const { container } = render(
      <QuizExplanationV4 question={makeQuestion({ explanation_v4: explanation })} uiLang="bilingual" />
    );

    expect(screen.getByTestId('quiz-explanation-v4').getAttribute('aria-live')).toBe('polite');
    expect(screen.getByTestId('v4-explanation-hook')).toBeTruthy();
    expect(screen.getByTestId('v4-block-concept')).toBeTruthy();
    expect(screen.getByTestId('v4-block-timeline')).toBeTruthy();
    expect(screen.getByTestId('v4-block-flow')).toBeTruthy();
    expect(screen.getByTestId('v4-block-table')).toBeTruthy();
    expect(screen.getByTestId('v4-block-formula')).toBeTruthy();
    expect(screen.getByTestId('v4-block-steps')).toBeTruthy();
    expect(screen.getByTestId('v4-block-shortcut')).toBeTruthy();
    expect(screen.getByTestId('v4-block-rule')).toBeTruthy();
    expect(screen.getByTestId('v4-block-words')).toBeTruthy();
    expect(screen.getByTestId('v4-block-mnemonic')).toBeTruthy();
    expect(screen.getByTestId('v4-block-code')).toBeTruthy();
    expect(screen.getByTestId('v4-block-image')).toBeTruthy();
    expect(screen.getByTestId('v4-explanation-trap')).toBeTruthy();
    expect(screen.getByTestId('v4-explanation-takeaway')).toBeTruthy();
    expect(screen.getByTestId('v4-explanation-quick-check').tagName).toBe('DETAILS');
    expect(screen.getByTestId('v4-explanation-footer')).toBeTruthy();

    // Verify DEC-0094 horizontal scroll guard on table, flow, and code rails
    const tableRegion = screen.getByTestId('v4-block-table').querySelector('[data-h-rail="true"]');
    expect(tableRegion?.className).toContain('mf-touch-pan-both');
    expect(tableRegion?.querySelector('table')?.className).toContain('mf-touch-pan-both');
    expect(
      screen.getByTestId('v4-block-flow').querySelector('[data-h-rail="true"]')?.className
    ).toContain('mf-touch-pan-both');
    expect(
      screen.getByTestId('v4-block-code').querySelector('[data-h-rail="true"]')?.className
    ).toContain('mf-touch-pan-both');

    // KaTeX rendered cleanly inside FormulaBlock
    expect(container.querySelector('.katex')).toBeTruthy();
    expect(container.querySelector('.katex-error')).toBeNull();

    // Bilingual Quick Check & footer metadata
    expect(screen.getByText('Who led the British?')).toBeTruthy();
    expect(screen.getByText('अंग्रेजों का नेतृत्व किसने किया?')).toBeTruthy();
    expect(screen.getByText('Class 8 History Ch. 2')).toBeTruthy();
    expect(screen.getByText('As of 2025-09-13')).toBeTruthy();
    expect(screen.getByText('Verified')).toBeTruthy();
    expect(screen.getByText('#ModernIndia')).toBeTruthy();

    // Safe image block blocks unsafe URLs on direct render and supports tap-to-zoom button
    expect(screen.getByRole('button', { name: 'Zoom diagram: River basin' })).toBeTruthy();
  });

  it('ignores unknown future block types and unsafe javascript: image URLs gracefully', () => {
    const unknownBlock = { type: 'hologram_3d', payload: {} } as unknown as ExplanationBlock;
    const unsafeImgBlock: ExplanationBlock = {
      type: 'image',
      url: 'javascript:alert(1)',
      alt: 'Bad link',
    };

    const { container } = render(
      <>
        <BlockRenderer block={unknownBlock} uiLang="en" langMode="BI" accentColor="#1d4ed8" />
        <BlockRenderer block={unsafeImgBlock} uiLang="en" langMode="BI" accentColor="#1d4ed8" />
      </>
    );

    expect(container.innerHTML).toBe('');
  });

  it('renders fallback or empty state when explanation_v4 is null/empty', () => {
    const { rerender } = render(
      <QuizExplanationV4
        question={makeQuestion({ schema_version: 4, explanation_v4: null })}
        fallback={<div data-testid="legacy-fallback">Legacy v3</div>}
      />
    );
    expect(screen.getByTestId('legacy-fallback')).toBeTruthy();

    rerender(<QuizExplanationV4 question={makeQuestion({ explanation_v4: null })} />);
    expect(screen.getByTestId('v4-explanation-empty')).toBeTruthy();
  });

  it('locks Hindi explanations when lang_mode is HI and switches cleanly to EN/HI on BI', () => {
    const q = makeQuestion({
      classification: { subject: 'Hindi', topic: 'व्याकरण' },
      render_meta: { lang_mode: 'HI', has_latex: false },
      explanation_v4: {
        hook: { en: 'English hook', hi: 'हिंदी हुक' },
        blocks: [],
      },
    });
    render(<QuizExplanationV4 question={q} uiLang="en" />);
    expect(screen.getByText('हिंदी हुक')).toBeTruthy();
    expect(screen.queryByText('English hook')).toBeNull();
  });

  it('opens PinchZoomDiagramDialog when ImageBlock thumbnail is tapped', () => {
    const q = makeQuestion({
      explanation_v4: {
        blocks: [
          {
            type: 'image',
            title: 'Anatomy',
            url: 'https://example.com/cell.webp',
            alt: 'Cell structure',
          },
        ],
      },
    });

    // JSDOM stub for HTMLDialogElement.showModal / close if missing
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModalMock() {
        this.setAttribute('open', '');
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function closeMock() {
        this.removeAttribute('open');
      };
    }

    render(<QuizExplanationV4 question={q} uiLang="en" />);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom diagram: Cell structure' }));
    expect(screen.getByTestId('pinch-zoom-diagram-dialog')).toBeTruthy();
  });
});

describe('v1.0.393.20 v4 wiring hotfix regressions', () => {
  const SAMPLE_V4_EXP: ExplanationV4 = {
    hook: { en: 'Battle of Plassey changed Bengal.', hi: 'प्लासी के युद्ध ने बंगाल को बदल दिया।' },
    blocks: [{ type: 'concept', title: 'Core Fact', text: 'Fought in ==1757==.' }],
    takeaway: 'Remember 1757 precedes Buxar (1764).',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    clearPreparedMockTestsCache();
    mockGetCacheEntry.mockResolvedValue(null);
    mockSetCacheEntry.mockResolvedValue(undefined);
    mockRpc.mockResolvedValue({ data: [], error: null });
  });

  afterEach(() => {
    cleanup();
  });

  it('LearningSession renders quiz-explanation-v4 and explanation diagram button when explanation_v4 exists', async () => {
    const q = makeQuestion({
      id: '33333333-3333-4333-8333-333333339201',
      schema_version: 4,
      explanation_v4: SAMPLE_V4_EXP,
      explanation_image_url: 'https://example.com/plassey-map.webp',
      options: ['1757', '1764', '1857', '1947'],
      correct: '1757',
      correct_ids: ['a'],
    });

    render(
      <MemoryRouter>
        <LearningSession
          questions={[q]}
          filters={{} as any}
          remainingTimes={{}}
          isPaused={false}
          quizName="History Smoke"
          currentIndex={0}
          answers={{ [q.id]: '1757' }}
          bookmarks={[]}
          timeTaken={{}}
          hiddenOptions={{}}
          onAnswer={vi.fn()}
          onNext={vi.fn()}
          onPrev={vi.fn()}
          onJump={vi.fn()}
          onToggleBookmark={vi.fn()}
          onFiftyFifty={vi.fn()}
          onComplete={vi.fn()}
          onGoHome={vi.fn()}
          onPause={vi.fn()}
          onResume={vi.fn()}
          onSaveTimer={vi.fn()}
        />
      </MemoryRouter>
    );

    expect(await screen.findByTestId('quiz-explanation-v4')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'View explanation diagram' })).toBeTruthy();
  });

  it('QuizExplanation v4 renders imageUrl diagram and suppresses duplicate when same URL is in blocks[]', () => {
    const url = 'https://example.com/shared-diagram.webp';
    const { rerender } = render(
      <QuizExplanation
        showAdminUpload={false}
        imageUrl={url}
        question={makeQuestion({ explanation_v4: SAMPLE_V4_EXP })}
      />
    );

    expect(screen.getByTestId('quiz-explanation-v4')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'View explanation diagram' })).toBeTruthy();

    rerender(
      <QuizExplanation
        showAdminUpload={false}
        imageUrl={url}
        question={makeQuestion({
          explanation_v4: {
            ...SAMPLE_V4_EXP,
            blocks: [{ type: 'image', title: 'Map', url, alt: 'Shared diagram' }],
          },
        })}
      />
    );

    expect(screen.queryByRole('button', { name: 'View explanation diagram' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Zoom diagram: Shared diagram' })).toBeTruthy();
  });

  it('QuestionSolutionCard renders quiz-explanation-v4 with empty legacy explanation and shows Official Key: Deleted', () => {
    const q = makeQuestion({
      id: '33333333-3333-4333-8333-333333339202',
      explanation: {},
      schema_version: 4,
      official_key_status: 'DELETED_BY_BOARD',
      correct_ids: [],
      correct: 'Deleted',
      explanation_v4: SAMPLE_V4_EXP,
    });

    render(<QuestionSolutionCard question={q} displayIndex={1} userAnswer="A" />);

    expect(screen.getByText('Official Key: Deleted')).toBeTruthy();
    expect(screen.getByTestId('quiz-explanation-v4')).toBeTruthy();
  });

  it('readPreparedTestQuestionsIndexedDBCache keeps offline pre-v4Ready bank while marking fetchedAt = 0 for immediate online revalidation', async () => {
    const testId = 'test-v4-cache-1';
    const qId = '33333333-3333-4333-8333-333333339203';
    const legacyRow = {
      id: qId,
      subject: 'History',
      question: 'Old cached question?',
      options: ['1757', '1764'],
      correct: '1757',
      explanation: { summary: 'Legacy' },
    };
    const freshV4Row = {
      ...legacyRow,
      schema_version: 4,
      correct_ids: ['a'],
      official_key_status: 'STANDARD',
      explanation_v4: SAMPLE_V4_EXP,
    };

    mockGetCacheEntry.mockResolvedValueOnce({
      key: `${MOCK_TEST_QUESTIONS_IDB_PREFIX}${testId}`,
      data: {
        questions: [legacyRow],
        questionIdsKey: qId,
        fetchedAt: Date.now(),
        hasSolutions: true,
      },
    });
    mockRpc.mockResolvedValueOnce({ data: [freshV4Row], error: null });

    const offlineRows = await readPreparedTestQuestionsIndexedDBCache(testId, [qId], {
      requireSolutions: true,
    });
    expect(offlineRows?.[0]?.id).toBe(qId);
    expect(memoryTestQuestionsCache.get(testId)?.fetchedAt).toBe(0);

    const onlineRows = await fetchPreparedMockTestQuestions(testId, [qId], {
      requireSolutions: true,
    });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(onlineRows[0]?.explanation_v4?.takeaway).toBe(SAMPLE_V4_EXP.takeaway);
    expect(mockSetCacheEntry).toHaveBeenCalledWith(
      `${MOCK_TEST_QUESTIONS_IDB_PREFIX}${testId}`,
      expect.objectContaining({ v4Ready: true })
    );
  });
});

describe('v1.0.393.21 secondary verifier audit hardening regressions', () => {
  afterEach(() => {
    cleanup();
  });

  it('MarkdownRenderer does not falsely highlight spaced == equality comparisons', () => {
    const { container } = render(
      <MarkdownRenderer content="When a == b and c == d, highlight ==only this==." />
    );
    const marks = container.querySelectorAll('mark');
    expect(marks.length).toBe(1);
    expect(marks[0]?.textContent).toBe('only this');
  });

  it('hasV4Explanation and normalizeV4QuestionFields reject unknown-only blocks[] so legacy v3 fallback activates', () => {
    const rawUnknown = {
      explanation_v4: {
        blocks: [{ type: 'hologram_future', payload: { x: 1 } }],
      },
    };
    expect(hasV4Explanation(rawUnknown as any)).toBe(false);
    expect(normalizeV4QuestionFields(rawUnknown).explanation_v4).toBeNull();
  });

  it('ImageBlock blocks protocol-relative // and data:image/svg+xml URLs', () => {
    const protoRelative: ExplanationBlock = {
      type: 'image',
      url: '//evil.example/tracker.png',
      alt: 'Blocked proto relative',
    };
    const svgData: ExplanationBlock = {
      type: 'image',
      url: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      alt: 'Blocked svg',
    };

    const { container } = render(
      <>
        <BlockRenderer block={protoRelative} uiLang="en" langMode="BI" accentColor="#1d4ed8" />
        <BlockRenderer block={svgData} uiLang="en" langMode="BI" accentColor="#1d4ed8" />
      </>
    );
    expect(container.innerHTML).toBe('');
  });

  it('QuizExplanationV4 renders markdown & KaTeX inside quick_check.q, flow nodes, and rule blocks', () => {
    const q = makeQuestion({
      id: 'q-v4-md-slots',
      explanation_v4: {
        blocks: [
          { type: 'flow', nodes: ['**Input** $x$', '==Output== $x^2$'] },
          {
            type: 'rule',
            text: 'Use **plural** verb.',
            wrong: 'They ==goes==',
            right: 'They **go**',
            examples: ['Formula $a+b$'],
          },
        ],
        quick_check: {
          q: 'Compute **$2^3$**',
          a: '8',
        },
      },
    });
    const { container } = render(<QuizExplanationV4 question={q} uiLang="en" />);
    const qc = screen.getByTestId('v4-explanation-quick-check');
    expect(qc.querySelector('.katex')).toBeTruthy();
    expect(qc.querySelector('strong')).toBeTruthy();
    expect(screen.getByTestId('v4-block-flow').querySelector('mark')?.textContent).toBe('Output');
    const ruleEl = screen.getByTestId('v4-block-rule');
    const ruleStrongs = Array.from(ruleEl.querySelectorAll('strong')).map((el) => el.textContent);
    expect(ruleStrongs).toContain('go');
    expect(ruleEl.querySelector('mark')?.textContent).toBe('goes');
    expect(container.querySelector('.katex-error')).toBeNull();
  });

  it('resolveInstantOptionVisualState honors MULTIPLE_ACCEPTED and neutral DELETED_BY_BOARD', () => {
    const multiQ = makeQuestion({
      options: ['Beas-Jhelum', 'Ravi-Jhelum', 'Chenab-Sutlej', 'Indus-Kabul'],
      correct: 'Multiple Accepted: Beas-Jhelum | Ravi-Jhelum',
      official_key_status: 'MULTIPLE_ACCEPTED',
      correct_ids: ['a', 'b'],
    });
    const secondAccepted = resolveInstantOptionVisualState({
      isInstantAnswerMode: true,
      option: 'Ravi-Jhelum',
      selectedAnswer: 'Ravi-Jhelum',
      correctAnswer: multiQ.correct,
      question: multiQ,
    });
    expect(secondAccepted.isCorrectOption).toBe(true);
    expect(secondAccepted.isSelectedCorrect).toBe(true);
    expect(secondAccepted.isSelectedWrong).toBe(false);

    const deletedQ = makeQuestion({
      options: ['A', 'B', 'C', 'D'],
      correct: 'Deleted',
      official_key_status: 'DELETED_BY_BOARD',
      correct_ids: [],
    });
    const deletedPick = resolveInstantOptionVisualState({
      isInstantAnswerMode: true,
      option: 'A',
      selectedAnswer: 'A',
      correctAnswer: deletedQ.correct,
      question: deletedQ,
    });
    expect(deletedPick.isDeletedKey).toBe(true);
    expect(deletedPick.isSelectedWrong).toBe(false);
    expect(deletedPick.isCorrectOption).toBe(false);
  });

  it('classifyQuestionPace & per-section breakdown respect v4 multi-key and Pro-Rata deleted questions', () => {
    expect(
      classifyQuestionPace({
        selectedAnswer: 'Ravi-Jhelum',
        correctAnswer: 'Multiple Accepted: Beas-Jhelum | Ravi-Jhelum',
        userSeconds: 10,
        avgSeconds: 30,
        isCorrectOverride: true,
      })
    ).toBe('fast_correct');
    expect(
      classifyQuestionPace({
        selectedAnswer: 'A',
        correctAnswer: 'Deleted',
        userSeconds: 10,
        avgSeconds: 30,
        isDeleted: true,
      })
    ).toBe('unmeasured');

    const q1 = makeQuestion({
      id: 'sec-q1',
      options: ['OptA', 'OptB'],
      correct: 'Multiple Accepted: OptA | OptB',
      official_key_status: 'MULTIPLE_ACCEPTED',
      correct_ids: ['a', 'b'],
    });
    const q2 = makeQuestion({
      id: 'sec-q2',
      options: ['Opt1', 'Opt2'],
      correct: 'Deleted',
      official_key_status: 'DELETED_BY_BOARD',
      correct_ids: [],
    });
    const rows = computePreparedMockSubjectBreakdown(
      [q1, q2],
      { 'sec-q1': 'OptB', 'sec-q2': 'Opt1' },
      2,
      0.5,
      null,
      [
        {
          id: 'part-1',
          code: 'P1',
          title: 'Part I',
          shortTitle: 'P1',
          role: 'merit',
          questionIds: ['sec-q1', 'sec-q2'],
          marksPerQuestion: 2,
          negativeMarks: 0.5,
          qualifyingMinMarks: null,
          qualifyingMinPercent: null,
          order: 1,
        } as any,
      ]
    );
    expect(rows[0]?.correctCount).toBe(1);
    expect(rows[0]?.wrongCount).toBe(0);
    // Pro-Rata: 4 max marks across 1 evaluable question -> 4.00 marks
    expect(rows[0]?.marks).toBe(4);
  });

  it('TableBlock renders bilingual { en, hi } cells across en, hi, and bilingual modes', () => {
    const tableQ = makeQuestion({
      id: 'table-bi-q1',
      explanation_v4: {
        blocks: [
          {
            type: 'table',
            title: { en: 'Treaty Provisions', hi: 'संधि के मुख्य प्रावधान' },
            columns: [
              { en: 'Provision Area', hi: 'प्रावधान क्षेत्र' },
              { en: 'Result', hi: 'परिणाम' },
            ],
            rows: [
              [
                { en: 'First Carnatic War', hi: 'प्रथम कर्नाटक युद्ध' },
                { en: 'Ended in 1748', hi: '1748 में समाप्त' },
              ],
            ],
          },
        ],
      },
    });

    const { rerender } = render(<QuizExplanationV4 question={tableQ} uiLang="hi" />);
    expect(screen.getByText('प्रथम कर्नाटक युद्ध')).toBeTruthy();
    expect(screen.getByText('1748 में समाप्त')).toBeTruthy();
    expect(screen.queryByText('First Carnatic War')).toBeNull();

    rerender(<QuizExplanationV4 question={tableQ} uiLang="en" />);
    expect(screen.getByText('First Carnatic War')).toBeTruthy();
    expect(screen.queryByText('प्रथम कर्नाटक युद्ध')).toBeNull();

    rerender(<QuizExplanationV4 question={tableQ} uiLang="bilingual" />);
    expect(screen.getByText('First Carnatic War')).toBeTruthy();
    expect(screen.getByText('प्रथम कर्नाटक युद्ध')).toBeTruthy();
  });

  it('TimelineBlock renders plain string and bilingual { en, hi } when labels with highlight markup', () => {
    const tlQ = makeQuestion({
      id: 'timeline-bi-q1',
      explanation_v4: {
        blocks: [
          {
            type: 'timeline',
            items: [
              {
                when: { en: '==January 9, 1915==', hi: '==9 जनवरी 1915==' },
                what: { en: 'Gandhi returned', hi: 'गांधीजी लौटे' },
              },
              {
                when: '1748',
                what: { en: 'Treaty signed', hi: 'संधि हुई' },
              },
            ],
          },
        ],
      },
    });

    const { rerender } = render(<QuizExplanationV4 question={tlQ} uiLang="hi" />);
    expect(screen.getByTestId('v4-timeline-when-0').textContent).toContain('9 जनवरी 1915');
    expect(screen.getByTestId('v4-timeline-when-0').textContent).not.toContain('January 9');
    expect(screen.getByTestId('v4-timeline-when-1').textContent).toContain('1748');

    rerender(<QuizExplanationV4 question={tlQ} uiLang="en" />);
    expect(screen.getByTestId('v4-timeline-when-0').textContent).toContain('January 9, 1915');
    expect(screen.getByTestId('v4-timeline-when-0').textContent).not.toContain('9 जनवरी');

    rerender(<QuizExplanationV4 question={tlQ} uiLang="bilingual" />);
    const biText = screen.getByTestId('v4-timeline-when-0').textContent || '';
    expect(biText).toContain('January 9, 1915');
    expect(biText).toContain('9 जनवरी 1915');
  });

  it('QuizExplanationV4 renders Hindi chrome labels in uiLang="hi" and langMode="HI" and English otherwise', () => {
    const exp: ExplanationV4 = {
      blocks: [
        { type: 'timeline', items: [{ when: '1757', what: { en: 'Plassey', hi: 'प्लासी' } }] },
        { type: 'table', columns: [{ en: 'A', hi: 'अ' }], rows: [[{ en: '1', hi: '१' }]] },
      ],
      trap: { en: 'Watch out', hi: 'सावधान रहें' },
      takeaway: { en: 'Remember 1757', hi: '1757 याद रखें' },
      quick_check: {
        q: { en: 'Year?', hi: 'वर्ष?' },
        a: { en: '1757', hi: '1757' },
      },
    };

    const { rerender } = render(
      <QuizExplanationV4 question={makeQuestion({ explanation_v4: exp })} uiLang="hi" />
    );
    expect(screen.getByText('कालक्रम')).toBeTruthy();
    expect(screen.getByText('तुलना तालिका')).toBeTruthy();
    expect(screen.getByText('सामान्य भूल / ट्रैप')).toBeTruthy();
    expect(screen.getByText('मुख्य निष्कर्ष')).toBeTruthy();
    expect(screen.getByText('त्वरित जांच')).toBeTruthy();

    rerender(
      <QuizExplanationV4
        question={makeQuestion({ subject: 'Hindi', render_meta: { lang_mode: 'HI', has_latex: false }, explanation_v4: exp })}
        uiLang="bilingual"
      />
    );
    expect(screen.getByText('सामान्य भूल / ट्रैप')).toBeTruthy();
    expect(screen.getByText('मुख्य निष्कर्ष')).toBeTruthy();

    rerender(
      <QuizExplanationV4 question={makeQuestion({ explanation_v4: exp })} uiLang="en" />
    );
    expect(screen.getByText('Common Trap')).toBeTruthy();
    expect(screen.getByText('Key Takeaway')).toBeTruthy();
    expect(screen.getByText('Quick Check')).toBeTruthy();
  });

  it('QuestionSolutionCard forwards languageMode to explanation and keeps English-subject stem/options English-only', () => {
    const engQ = makeQuestion({
      id: 'sol-eng-lock-1',
      subject: 'English',
      question: 'Choose the correct idiom.',
      question_hi: 'सही मुहावरा चुनें।',
      options: ['Break a leg', 'Spill the beans'],
      options_hi: ['शुभकामनाएँ', 'राज खोलना'],
      correct: 'Break a leg',
      explanation: {},
      explanation_v4: {
        hook: { en: 'Good luck idiom.', hi: 'शुभकामना मुहावरा।' },
        blocks: [
          {
            type: 'concept',
            text: { en: 'Used before performances.', hi: 'प्रदर्शन से पहले प्रयुक्त।' },
          },
        ],
      },
    });

    render(<QuestionSolutionCard question={engQ} displayIndex={1} userAnswer="Break a leg" languageMode="hi" />);
    // Stem and options MUST remain strictly English even in hi mode (DEC-0093 / user rule)
    expect(screen.getByText('Choose the correct idiom.')).toBeTruthy();
    expect(screen.queryByText('सही मुहावरा चुनें।')).toBeNull();
    expect(screen.getByText('Break a leg')).toBeTruthy();
    expect(screen.queryByText('शुभकामनाएँ')).toBeNull();
    // Explanation honors hi mode
    expect(screen.getByText('प्रदर्शन से पहले प्रयुक्त।')).toBeTruthy();
    expect(screen.queryByText('Used before performances.')).toBeNull();
  });
});
