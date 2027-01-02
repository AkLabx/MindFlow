/**
 * @vitest-environment jsdom
 */
import React, { useState } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DB_TABLES } from '@/config/dbTables';
import {
  saveQuestion,
  type QuestionRecord,
} from '../services/adminQuestionsService';
import {
  collectV4BilingualWarnings,
  collectV4FormattingWarnings,
  createDefaultExplanationBlock,
  detectV4FormattingIssues,
  EXPLANATION_BLOCK_META,
  sanitizeExplanationV4ForSave,
  sanitizeOptionsWhyWrong,
  syncCorrectIdsFromOptions,
} from '../utils/explanationV4Validation';
import { ExplanationV4Editor } from '../components/ExplanationV4Editor';
import { AdminEditQuestionModal } from '@/features/admin/components/AdminEditQuestionModal';
import type { Question } from '@/types/models';
import type { ExplanationV4, OptionsWhyWrongV4 } from '@/types/quizV4';

const {
  fromMock,
  updateQuestionMock,
  showToastMock,
  invalidateQueriesSpy,
} = vi.hoisted(() => ({
  fromMock: vi.fn(),
  updateQuestionMock: vi.fn(),
  showToastMock: vi.fn(),
  invalidateQueriesSpy: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => fromMock(...args),
    functions: { invoke: vi.fn() },
  },
}));

vi.mock('@/lib/db', () => ({
  db: {
    deleteQuizMetadataCache: vi.fn().mockResolvedValue(undefined),
    deleteCacheEntriesByPrefix: vi.fn().mockResolvedValue(undefined),
    getQuizMetadataCache: vi.fn().mockResolvedValue([]),
    getCacheEntry: vi.fn().mockResolvedValue(null),
    setCacheEntry: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/lib/queryClient', () => ({
  queryClient: {
    invalidateQueries: invalidateQueriesSpy,
  },
}));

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

vi.mock('@/features/quiz/components/AdminQuestionImage', () => ({
  AdminQuestionImage: () => <div data-testid="mock-admin-image" />,
}));

vi.mock('@/features/quiz/hooks/useQuestionMetadata', () => ({
  invalidateQuestionMetadataMemoryCache: vi.fn(),
}));

vi.mock('@/features/admin/question-builder/api/questionBuilderApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/admin/question-builder/api/questionBuilderApi')>();
  return {
    ...actual,
    clearFilterOptionsCache: vi.fn(),
  };
});

vi.mock('@/features/admin/test-series/api/adminTestSeriesApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/admin/test-series/api/adminTestSeriesApi')>();
  return {
    ...actual,
    invalidateMockTestAnalyticsCache: vi.fn(),
  };
});

vi.mock('@/features/mock-tests/api/mockTestsApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/mock-tests/api/mockTestsApi')>();
  return {
    ...actual,
    invalidatePreparedMockQuestionCaches: vi.fn(),
  };
});

vi.mock('@/lib/telemetry', () => ({
  telemetry: { emit: vi.fn() },
}));

const sampleV4Explanation: ExplanationV4 = {
  hook: { en: 'Original Hook Headline', hi: 'मूल हुक शीर्षक' },
  blocks: [
    {
      type: 'concept',
      title: { en: 'Core Idea', hi: 'मूल विचार' },
      text: { en: 'Article ==356== concerns President Rule.', hi: 'अनुच्छेद ==356== राष्ट्रपति शासन से संबंधित है।' },
    },
  ],
  trap: { en: 'Do not confuse with Article 352.', hi: 'अनुच्छेद 352 से भ्रमित न हों।' },
  takeaway: { en: '356 = State Emergency.', hi: '356 = राज्य आपातकाल।' },
  quick_check: {
    q: { en: 'Which article is National Emergency?', hi: 'राष्ट्रीय आपातकाल किस अनुच्छेद में है?' },
    a: { en: 'Article 352.', hi: 'अनुच्छेद 352।' },
  },
  ncert_ref: 'NCERT Class 11 Polity',
};

const makeV4Question = (overrides: Partial<Question> = {}): Question => ({
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
  v1_id: 'POL-V4-01',
  question: 'Which Article deals with President Rule?',
  question_hi: 'कौन सा अनुच्छेद राष्ट्रपति शासन से संबंधित है?',
  options: ['Article 352', 'Article 356', 'Article 360', 'Article 370'],
  options_hi: ['अनुच्छेद 352', 'अनुच्छेद 356', 'अनुच्छेद 360', 'अनुच्छेद 370'],
  correct: 'Article 356',
  correct_ids: ['b'],
  official_key_status: 'STANDARD',
  verified: true,
  schema_version: 4,
  as_of: '2026-06',
  render_meta: { lang_mode: 'BI', has_latex: false },
  stem_blocks: [{ type: 'statements', items: [{ en: 'Statement 1', hi: 'कथन 1' }] }],
  options_why_wrong: {
    a: { en: '352 is National Emergency', hi: '352 राष्ट्रीय आपातकाल है' },
    c: { en: '360 is Financial Emergency', hi: '360 वित्तीय आपातकाल है' },
  },
  explanation_v4: sampleV4Explanation,
  explanation: {
    summary: 'Legacy summary fallback',
    analysis_correct: 'Legacy correct',
    analysis_incorrect: 'Legacy incorrect',
    conclusion: 'Legacy conclusion',
    fact: 'Legacy fact',
  },
  subject: 'Polity',
  topic: 'Constitutional Framework',
  subTopic: 'Emergency Provisions',
  tags: ['Polity'],
  sourceInfo: { examName: 'BPSC CCE PRE', examYear: 2025 },
  classification: {
    subject: 'Polity',
    topic: 'Constitutional Framework',
    subTopic: 'Emergency Provisions',
  },
  properties: { difficulty: 'Medium', questionType: 'MCQ' },
  ...overrides,
});

const createWrapper = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
};

describe('PR 1: Shared ExplanationV4Editor, AdminEditQuestionModal & saveQuestion v4 safety', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateQuestionMock.mockImplementation((_payload, opts) => {
      opts?.onSuccess?.();
    });
    fromMock.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          is: () => ({
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          }),
        }),
      }),
    }));
  });

  afterEach(() => {
    cleanup();
  });

  it('validates all 12 block types, catches formatting violations (\\ce{}, raw HTML), and syncs correct_ids', () => {
    expect(EXPLANATION_BLOCK_META).toHaveLength(12);
    for (const meta of EXPLANATION_BLOCK_META) {
      const created = createDefaultExplanationBlock(meta.type);
      expect(created.type).toBe(meta.type);
    }

    const badFormat = detectV4FormattingIssues('Water is $\\ce{H2O}$ and <div>bad</div>');
    expect(badFormat).toHaveLength(2);

    const safeCompare = detectV4FormattingIssues('When x < 5 and y > 2, use `<b>literal</b>`');
    expect(safeCompare).toHaveLength(0);

    const badBlock = sanitizeExplanationV4ForSave({
      blocks: [{ type: 'unknown_future_block', text: 'oops' }],
    });
    expect(badBlock.errors.length).toBeGreaterThan(0);
    expect(badBlock.value).toBeNull();

    const emptyV4 = sanitizeExplanationV4ForSave({});
    expect(emptyV4.errors.length).toBeGreaterThan(0);

    const warnings = collectV4FormattingWarnings({
      hook: { en: 'Formula $\\ce{CO2}$' },
      blocks: [{ type: 'formula', latex: '\\ce{H2O}' }],
    });
    expect(warnings.length).toBeGreaterThanOrEqual(2);

    expect(
      syncCorrectIdsFromOptions(['A1', 'B2', 'C3'], 'Multiple Accepted: A1 | C3', 'MULTIPLE_ACCEPTED')
    ).toEqual(['a', 'c']);
    expect(syncCorrectIdsFromOptions(['A1', 'B2'], 'Deleted', 'DELETED_BY_BOARD')).toEqual([]);
    expect(sanitizeOptionsWhyWrong({ z: { en: 'Invalid slot' } }).errors.length).toBeGreaterThan(0);

    // Track 2: timeline.when accepts both plain string and bilingual { en, hi }
    const timelineStr = sanitizeExplanationV4ForSave({
      blocks: [{ type: 'timeline', items: [{ when: '1748', what: { en: 'Treaty', hi: 'संधि' } }] }],
    });
    expect(timelineStr.errors).toEqual([]);
    expect((timelineStr.value?.blocks[0] as any).items[0].when).toBe('1748');

    const timelineBi = sanitizeExplanationV4ForSave({
      blocks: [
        {
          type: 'timeline',
          items: [
            {
              when: { en: 'January 9, 1915', hi: '9 जनवरी 1915' },
              what: { en: 'Return', hi: 'आगमन' },
            },
          ],
        },
      ],
    });
    expect(timelineBi.errors).toEqual([]);
    expect((timelineBi.value?.blocks[0] as any).items[0].when).toEqual({
      en: 'January 9, 1915',
      hi: '9 जनवरी 1915',
    });

    // Track 3: non-blocking bilingual warnings flag BI plain EN table cells, skip HI, skip EN stem_blocks
    const biWarnings = collectV4BilingualWarnings(
      {
        hook: { en: 'Hook', hi: 'हुक' },
        blocks: [
          {
            type: 'table',
            columns: [{ en: 'Area', hi: 'क्षेत्र' }],
            rows: [['First Carnatic War']],
          },
        ],
      },
      null,
      [{ type: 'table', columns: ['List I'], rows: [['Madras Presidency']] }],
      'BI'
    );
    expect(biWarnings.some((w) => w.includes('blocks[0].rows[0][0]'))).toBe(true);
    expect(biWarnings.some((w) => w.includes('stem_blocks[0].rows[0][0]'))).toBe(true);

    expect(
      collectV4BilingualWarnings(
        { hook: 'हिंदी केवल हुक', blocks: [{ type: 'concept', text: 'केवल हिंदी व्याख्या' }] },
        null,
        null,
        'HI'
      )
    ).toEqual([]);

    const enWarnings = collectV4BilingualWarnings(
      {
        hook: { en: 'English hook', hi: 'अंग्रेजी हुक' },
        blocks: [{ type: 'concept', text: { en: 'Body', hi: 'विवरण' } }],
      },
      null,
      [{ type: 'table', columns: ['Item'], rows: [['Grammar rule']] }],
      'EN'
    );
    expect(enWarnings).toEqual([]);
  });

  it('saveQuestion omits absent explanation & v4 columns on partial update so live explanation_v4 is never nulled', async () => {
    let capturedUpdate: Record<string, any> | null = null;
    fromMock.mockImplementation((table: string) => {
      expect(table).toBe(DB_TABLES.BANK.QUESTIONS);
      return {
        update: vi.fn((fields: Record<string, any>) => {
          capturedUpdate = fields;
          return {
            eq: vi.fn(() => ({
              select: vi.fn(() => ({
                single: vi.fn(async () => ({
                  data: { id: 'q-1', question: 'Updated stem' },
                  error: null,
                })),
              })),
            })),
          };
        }),
      };
    });

    await saveQuestion({ id: 'q-1', question: 'Updated stem' });
    expect(capturedUpdate).not.toBeNull();
    expect('explanation' in capturedUpdate!).toBe(false);
    expect('explanation_v4' in capturedUpdate!).toBe(false);
    expect('options_why_wrong' in capturedUpdate!).toBe(false);
    expect('stem_blocks' in capturedUpdate!).toBe(false);
    expect('render_meta' in capturedUpdate!).toBe(false);
    expect('as_of' in capturedUpdate!).toBe(false);
    expect('schema_version' in capturedUpdate!).toBe(false);

    // Rejects invalid/empty explanation_v4 object instead of silently wiping DB column
    await expect(
      saveQuestion({ id: 'q-1', explanation_v4: { blocks: [] } })
    ).rejects.toThrow(/Invalid explanation_v4/i);

    // Explicitly passing valid v4 payload persists all v4 columns cleanly
    await saveQuestion({
      id: 'q-1',
      explanation_v4: sampleV4Explanation,
      schema_version: 4,
      as_of: '2026-07',
      render_meta: { lang_mode: 'BI', has_latex: true },
    });
    expect(capturedUpdate!.explanation_v4.hook.en).toBe('Original Hook Headline');
    expect(capturedUpdate!.schema_version).toBe(4);
    expect(capturedUpdate!.as_of).toBe('2026-07');
    expect(capturedUpdate!.render_meta).toEqual({ lang_mode: 'BI', has_latex: true });
  });

  it('<ExplanationV4Editor /> shows amber legacy warning when v4 active, renders draft in Preview, and supports add/remove/reorder + options_why_wrong', () => {
    const Harness: React.FC = () => {
      const [v4, setV4] = useState<ExplanationV4 | null>(sampleV4Explanation);
      const [why, setWhy] = useState<OptionsWhyWrongV4 | null>({
        a: { en: 'Wrong A', hi: 'गलत A' },
      });
      const [legacy, setLegacy] = useState<Record<string, any>>({ summary: 'Legacy sum' });

      return (
        <ExplanationV4Editor
          idPrefix="test"
          questionContext={{
            id: 'q-v4',
            subject: 'Polity',
            options: ['Opt A', 'Opt B', 'Opt C', 'Opt D'],
            correct: 'Opt B',
            correct_ids: ['b'],
            official_key_status: 'STANDARD',
            verified: true,
            as_of: '2026-06',
            render_meta: { lang_mode: 'BI', has_latex: false },
            stem_blocks: null,
          }}
          explanationV4={v4}
          onChangeExplanationV4={setV4}
          optionsWhyWrong={why}
          onChangeOptionsWhyWrong={setWhy}
          legacyExplanation={legacy}
          onChangeLegacyExplanation={setLegacy}
        />
      );
    };

    render(<Harness />);

    // Edit hook draft and verify live Preview uses draft (NOT stale initial prop)
    const hookEn = screen.getByLabelText('Hook (One-Line Takeaway Headline) (English)') as HTMLTextAreaElement;
    fireEvent.change(hookEn, { target: { value: 'LIVE DRAFT HOOK 999' } });

    // Edit distractor rationale inline
    const whyCEn = screen.getByLabelText('Why Option C is wrong (English)') as HTMLInputElement;
    fireEvent.change(whyCEn, { target: { value: 'Option C is incorrect rationale' } });

    // Add a shortcut block and reorder up
    fireEvent.change(screen.getByLabelText('Block type to add'), { target: { value: 'shortcut' } });
    fireEvent.click(screen.getByTestId('test-add-block-btn'));
    expect(screen.getByTestId('v4-editor-block-1')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Move block 2 up'));
    expect(screen.getByTestId('v4-editor-block-0').textContent).toContain('Shortcut');

    // Fill the shortcut body so preview renders it cleanly
    fireEvent.change(screen.getAllByLabelText('Body Text (English)')[0], {
      target: { value: 'Shortcut tip text' },
    });

    // Switch to Preview -> must display LIVE DRAFT HOOK 999 + distractor rationale
    fireEvent.click(screen.getByTestId('test-mode-preview'));
    expect(screen.getByText('LIVE DRAFT HOOK 999')).toBeTruthy();
    expect(screen.getByText('Option C is incorrect rationale')).toBeTruthy();

    // Expand Legacy v3 (Fallback) -> must display amber shadowed warning banner
    fireEvent.click(screen.getByTestId('test-legacy-toggle'));
    expect(screen.getByTestId('test-legacy-shadow-warning')).toBeTruthy();
  });

  it('<AdminEditQuestionModal> edits explanation_v4, options_why_wrong, as_of, render_meta, stem_blocks and persists all v4 fields', async () => {
    const q = makeV4Question();
    const onQuestionUpdated = vi.fn();
    const Wrapper = createWrapper();

    render(
      <Wrapper>
        <AdminEditQuestionModal
          isOpen={true}
          onClose={vi.fn()}
          question={q}
          onQuestionUpdated={onQuestionUpdated}
        />
      </Wrapper>
    );

    // Tab 2: Update `as_of` and `render_meta.lang_mode`
    fireEvent.click(screen.getByTestId('admin-edit-tab-btn-classification'));
    fireEvent.change(screen.getByLabelText(/As-Of Date/i), { target: { value: '2026-12' } });
    fireEvent.change(screen.getByLabelText(/Language Lock/i), { target: { value: 'EN' } });

    // Edit visual stem_blocks statement
    fireEvent.change(screen.getByLabelText('Statement 1 (English)'), {
      target: { value: 'Updated Statement 1' },
    });

    // Tab 3: Edit hook, options_why_wrong[d], and verify live draft Preview
    fireEvent.click(screen.getByTestId('admin-edit-tab-btn-explanations'));
    fireEvent.change(screen.getByLabelText('Hook (One-Line Takeaway Headline) (English)'), {
      target: { value: 'Edited v4 Hook Saved' },
    });
    fireEvent.change(screen.getByLabelText('Why Option D is wrong (English)'), {
      target: { value: 'Article 370 was repealed provision.' },
    });
    fireEvent.change(screen.getByLabelText('Why Option D is wrong (Hindi)'), {
      target: { value: 'अनुच्छेद 370 निरस्त प्रावधान था।' },
    });

    fireEvent.click(screen.getByTestId('admin-edit-mode-preview'));
    expect(screen.getByText('Edited v4 Hook Saved')).toBeTruthy();

    // Switch to JSON v4 -> invalid JSON must block save
    fireEvent.click(screen.getByTestId('admin-edit-mode-json'));
    fireEvent.change(screen.getByTestId('admin-edit-json-v4-textarea'), {
      target: { value: '{ broken json' },
    });
    fireEvent.click(screen.getByTestId('admin-edit-save-btn'));
    expect(updateQuestionMock).not.toHaveBeenCalled();
    expect(screen.getByTestId('admin-edit-v4-error')).toBeTruthy();

    // Restore valid JSON v4 and Save Changes
    fireEvent.change(screen.getByTestId('admin-edit-json-v4-textarea'), {
      target: {
        value: JSON.stringify({
          ...sampleV4Explanation,
          hook: { en: 'Edited v4 Hook Saved', hi: 'मूल हुक शीर्षक' },
        }),
      },
    });
    fireEvent.click(screen.getByTestId('admin-edit-save-btn'));

    await waitFor(() => {
      expect(updateQuestionMock).toHaveBeenCalledTimes(1);
    });

    const sentPayload = updateQuestionMock.mock.calls[0][0];
    expect(sentPayload.schema_version).toBe(4);
    expect(sentPayload.explanation_v4.hook.en).toBe('Edited v4 Hook Saved');
    expect(sentPayload.options_why_wrong.d).toEqual({
      en: 'Article 370 was repealed provision.',
      hi: 'अनुच्छेद 370 निरस्त प्रावधान था।',
    });
    expect(sentPayload.as_of).toBe('2026-12');
    expect(sentPayload.render_meta).toEqual({ lang_mode: 'EN', has_latex: false });
    expect(sentPayload.stem_blocks[0].items[0].en).toBe('Updated Statement 1');
    // Legacy 5-key fallback remains preserved
    expect(sentPayload.explanation.summary).toBe('Legacy summary fallback');
    expect(onQuestionUpdated).toHaveBeenCalledTimes(1);
  });
});
