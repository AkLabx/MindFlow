/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { DB_TABLES } from '@/config/dbTables';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { QuestionInspectorDrawer } from '../components/QuestionInspectorDrawer';
import { evaluateQuestionImportRow } from '@/features/admin/components/UniversalContentImporter';
import type { QuestionRecord } from '../services/adminQuestionsService';
import type { ExplanationV4 } from '@/types/quizV4';

const { fromMock, invalidateQueriesSpy } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  invalidateQueriesSpy: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => fromMock(...args),
    rpc: vi.fn(),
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
  queryClient: { invalidateQueries: invalidateQueriesSpy },
}));

vi.mock('@/features/quiz/hooks/useQuestionMetadata', () => ({
  invalidateQuestionMetadataMemoryCache: vi.fn(),
}));

vi.mock('@/features/admin/question-builder/api/questionBuilderApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/admin/question-builder/api/questionBuilderApi')>();
  return { ...actual, clearFilterOptionsCache: vi.fn() };
});

vi.mock('@/features/admin/test-series/api/adminTestSeriesApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/admin/test-series/api/adminTestSeriesApi')>();
  return { ...actual, invalidateMockTestAnalyticsCache: vi.fn() };
});

vi.mock('@/features/mock-tests/api/mockTestsApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/mock-tests/api/mockTestsApi')>();
  return { ...actual, invalidatePreparedMockQuestionCaches: vi.fn() };
});

vi.mock('@/lib/telemetry', () => ({
  telemetry: { emit: vi.fn() },
}));

const V3_SAMPLE = {
  summary: 'Legacy summary text',
  analysis_correct: 'Legacy correct explanation',
  analysis_incorrect: 'Legacy incorrect explanation',
  conclusion: 'Legacy conclusion text',
  fact: 'Legacy interesting fact',
};

const V4_SAMPLE: ExplanationV4 = {
  hook: { en: 'Inspector v4 Hook', hi: 'इंस्पेक्टर v4 हुक' },
  blocks: [
    {
      type: 'concept',
      title: { en: 'Rule', hi: 'नियम' },
      text: { en: 'Key concept ==highlighted==.', hi: 'मुख्य अवधारणा ==हाइलाइट==।' },
    },
  ],
  trap: { en: 'Common trap.', hi: 'सामान्य जाल।' },
  takeaway: { en: 'Takeaway line.', hi: 'मुख्य निष्कर्ष।' },
};

const makeHybridQuestion = (overrides: Partial<QuestionRecord> = {}): QuestionRecord => ({
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-000000000001',
  v1_id: 'HYB-01',
  subject: 'Polity',
  topic: 'Constitutional Framework',
  subTopic: 'Preamble',
  examName: 'BPSC CCE PRE',
  examYear: 2025,
  difficulty: 'Medium',
  question_source: 'PYQ',
  question: 'Which term was added by the 42nd Amendment?',
  question_hi: '42वें संशोधन द्वारा कौन सा शब्द जोड़ा गया?',
  options: ['Secular', 'Federal', 'Unitary', 'Presidential'],
  options_hi: ['पंथनिरपेक्ष', 'संघीय', 'एकात्मक', 'अध्यक्षीय'],
  correct: 'Secular',
  correct_ids: ['a'],
  official_key_status: 'STANDARD',
  verified: false,
  schema_version: 4,
  as_of: '2026-06',
  render_meta: { lang_mode: 'BI', has_latex: false },
  stem_blocks: null,
  options_why_wrong: {
    b: { en: 'Federal was not added.', hi: 'संघीय शब्द नहीं जोड़ा गया।' },
    c: { en: 'Unitary was not added.', hi: 'एकात्मक शब्द नहीं जोड़ा गया।' },
  },
  explanation_v4: V4_SAMPLE,
  explanation: V3_SAMPLE,
  tags: ['Polity'],
  ...overrides,
});

describe('PR 2: QuestionInspectorDrawer & UniversalContentImporter Hybrid v4', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useNotificationStore.setState({ toasts: [], activePopup: null });
  });

  afterEach(() => {
    cleanup();
  });

  it('<QuestionInspectorDrawer> edits v4 explanation, options_why_wrong + slot remap, official_key_status, verified, metadata, and persists via saveQuestion', async () => {
    let savedFields: Record<string, any> | null = null;
    const baseQ = makeHybridQuestion();

    fromMock.mockImplementation((table: string) => {
      expect(table).toBe(DB_TABLES.BANK.QUESTIONS);
      return {
        update: vi.fn((fields: Record<string, any>) => {
          savedFields = fields;
          return {
            eq: vi.fn(() => ({
              select: vi.fn(() => ({
                single: vi.fn(async () => ({
                  data: { ...baseQ, ...fields },
                  error: null,
                })),
              })),
            })),
          };
        }),
      };
    });

    const onUpdated = vi.fn();
    render(
      <QuestionInspectorDrawer
        question={baseQ}
        isOpen={true}
        onClose={vi.fn()}
        onQuestionUpdated={onUpdated}
        initialEditMode={true}
      />
    );

    // Toggle Verified & switch key status
    fireEvent.click(screen.getByLabelText('Verified question'));
    fireEvent.change(screen.getByLabelText('Official key status'), {
      target: { value: 'MULTIPLE_ACCEPTED' },
    });

    // Edit Option B text -> triggers stale options_why_wrong['b'] clear warning
    fireEvent.change(screen.getByLabelText('Option B English'), {
      target: { value: 'Federal Amended' },
    });
    expect(screen.getByTestId('inspector-why-wrong-cleared-warning')).toBeTruthy();

    // Fill inline bilingual rationale for Option D
    fireEvent.change(screen.getByLabelText('Why Option D is wrong (English)'), {
      target: { value: 'Presidential form is not Indian model.' },
    });
    fireEvent.change(screen.getByLabelText('Why Option D is wrong (Hindi)'), {
      target: { value: 'अध्यक्षीय प्रणाली भारत में नहीं है।' },
    });

    // Edit Hook in Visual v4 & verify Preview shows draft
    fireEvent.change(screen.getByLabelText('Hook (One-Line Takeaway Headline) (English)'), {
      target: { value: 'DRAFT INSPECTOR HOOK' },
    });
    fireEvent.click(screen.getByTestId('inspector-mode-preview'));
    expect(screen.getByText('DRAFT INSPECTOR HOOK')).toBeTruthy();

    // Invalid JSON v4 blocks save
    fireEvent.click(screen.getByTestId('inspector-mode-json'));
    fireEvent.change(screen.getByTestId('inspector-json-v4-textarea'), {
      target: { value: '{ not valid' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    expect(savedFields).toBeNull();
    expect(screen.getByTestId('inspector-v4-error')).toBeTruthy();

    // Restore valid JSON v4 & update metadata as_of / lang_mode
    fireEvent.change(screen.getByTestId('inspector-json-v4-textarea'), {
      target: {
        value: JSON.stringify({
          ...V4_SAMPLE,
          hook: { en: 'DRAFT INSPECTOR HOOK', hi: 'इंस्पेक्टर v4 हुक' },
        }),
      },
    });
    fireEvent.change(screen.getByLabelText(/As-Of Date/i), { target: { value: '2026-11' } });
    fireEvent.change(screen.getByLabelText(/Language Lock/i), { target: { value: 'HI' } });

    // Remove Option B -> shifts Option C rationale down to slot 'b', Option D down to slot 'c'
    fireEvent.click(screen.getByRole('button', { name: 'Remove option B' }));

    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    await waitFor(() => {
      expect(savedFields).not.toBeNull();
    });

    expect(savedFields!.schema_version).toBe(4);
    expect(savedFields!.verified).toBe(true);
    expect(savedFields!.official_key_status).toBe('MULTIPLE_ACCEPTED');
    expect(savedFields!.correct_ids).toEqual(['a']);
    expect(savedFields!.explanation_v4.hook.en).toBe('DRAFT INSPECTOR HOOK');
    expect(savedFields!.as_of).toBe('2026-11');
    expect(savedFields!.render_meta).toEqual({ lang_mode: 'HI', has_latex: false });
    expect(savedFields!.options_why_wrong).toEqual({
      b: { en: 'Unitary was not added.', hi: 'एकात्मक शब्द नहीं जोड़ा गया।' },
      c: {
        en: 'Presidential form is not Indian model.',
        hi: 'अध्यक्षीय प्रणाली भारत में नहीं है।',
      },
    });
    expect(savedFields!.explanation.summary).toBe('Legacy summary text');
    expect(onUpdated).toHaveBeenCalledTimes(1);
  });

  it('UniversalContentImporter keeps legacy 5-key v3 rows backward compatible and omits v4 keys when absent', () => {
    const res = evaluateQuestionImportRow(
      {
        examName: 'BPSC CCE PRE',
        examYear: 2025,
        subject: 'Polity',
        topic: 'Constitutional Framework',
        subTopic: 'Preamble',
        question: 'Which amendment added Socialist?',
        question_hi: 'किस संशोधन ने समाजवादी शब्द जोड़ा?',
        options: ['42nd', '44th', '52nd', '61st'],
        options_hi: ['42वां', '44वां', '52वां', '61वां'],
        correct: '42nd',
        explanation: V3_SAMPLE,
      },
      'PYQ'
    );

    expect(res.errors).toEqual([]);
    expect(res.hasV4).toBe(false);
    expect(res.track).toBe('TRACK_B_ENRICHED');
    expect('explanation_v4' in (res.payload || {})).toBe(false);
    expect('schema_version' in (res.payload || {})).toBe(false);
  });

  it('UniversalContentImporter validates optional Hybrid v4 payloads, accepts MULTIPLE_ACCEPTED/DELETED_BY_BOARD, rejects malformed v4, and warns on \\ce{}/raw HTML', () => {
    const validV4 = evaluateQuestionImportRow(
      {
        examName: 'SSC CGL PRE',
        examYear: 2026,
        subject: 'Polity',
        topic: 'Constitutional Framework',
        subTopic: 'Preamble',
        question: 'Sample v4 import question?',
        question_hi: 'नमूना v4 आयात प्रश्न?',
        options: ['Option One', 'Option Two', 'Option Three', 'Option Four'],
        options_hi: ['विकल्प एक', 'विकल्प दो', 'विकल्प तीन', 'विकल्प चार'],
        correct: 'Multiple Accepted: Option One | Option Three',
        official_key_status: 'MULTIPLE_ACCEPTED',
        correct_ids: ['a', 'c'],
        verified: true,
        schema_version: 4,
        as_of: '2026-09',
        render_meta: { lang_mode: 'BI', has_latex: false },
        stem_blocks: [{ type: 'statements', items: [{ en: 'S1', hi: 'क1' }] }],
        options_why_wrong: { b: { en: 'Wrong B', hi: 'गलत B' } },
        explanation: V3_SAMPLE,
        explanation_v4: {
          ...V4_SAMPLE,
          hook: { en: 'Uses $\\ce{H2O}$ and <span>html</span>', hi: 'हुक' },
        },
      },
      'PYQ'
    );

    expect(validV4.errors).toEqual([]);
    expect(validV4.hasV4).toBe(true);
    expect(validV4.payload?.schema_version).toBe(4);
    expect(validV4.payload?.correct_ids).toEqual(['a', 'c']);
    expect(validV4.payload?.official_key_status).toBe('MULTIPLE_ACCEPTED');
    expect(validV4.payload?.verified).toBe(true);
    expect(validV4.warnings?.some((w) => w.includes('\\ce'))).toBe(true);
    expect(validV4.warnings?.some((w) => w.includes('Raw HTML'))).toBe(true);

    const invalidV4 = evaluateQuestionImportRow(
      {
        examName: 'SSC CGL PRE',
        examYear: 2026,
        subject: 'Polity',
        topic: 'Constitutional Framework',
        subTopic: 'Preamble',
        question: 'Bad v4 import?',
        options: ['A1', 'B2'],
        correct: 'A1',
        schema_version: 2,
        options_why_wrong: { z: { en: 'Bad slot' } },
        explanation_v4: { blocks: [{ type: 'invalid_block' }] },
      },
      'PYQ'
    );

    expect(invalidV4.errors.some((e) => e.includes('schema_version'))).toBe(true);
    expect(invalidV4.errors.some((e) => e.includes('invalid option slot'))).toBe(true);
    expect(invalidV4.errors.some((e) => e.includes('unknown block type'))).toBe(true);
  });

  it('UniversalContentImporter strips legacy question_hi/options_hi on English rows and keeps them Track-B ready', () => {
    const res = evaluateQuestionImportRow(
      {
        examName: 'BPSC CCE PRE',
        examYear: 2025,
        subject: 'English',
        topic: 'Vocabulary',
        subTopic: 'Antonyms',
        question: 'The opposite of Hyperbole is ___.',
        question_hi: 'Hyperbole का विपरीत क्या है?',
        options: ['Litotes', 'Oxymoron', 'Metaphor', 'Simile'],
        options_hi: ['Litotes', 'Oxymoron', 'Metaphor', 'उपर्युक्त में से कोई नहीं'],
        correct: 'Litotes',
        explanation: V3_SAMPLE,
      },
      'PYQ'
    );

    expect(res.errors).toEqual([]);
    expect(res.payload?.question_hi).toBeNull();
    expect(res.payload?.options_hi).toBeNull();
    expect(res.payload?.enrichment_progress?.translation).toBe(true);
    expect(res.track).toBe('TRACK_B_ENRICHED');
    expect(res.warnings.some((w) => w.includes('English-only subject row'))).toBe(true);
  });

  it('<QuestionInspectorDrawer> disables Hindi stem/options and sends NULL on save for English rows while keeping Explanation v4 bilingual', async () => {
    let savedFields: Record<string, any> | null = null;
    const engQ = makeHybridQuestion({
      id: 'cccccccc-cccc-4ccc-8ccc-000000000001',
      v1_id: 'ENG-99',
      subject: 'English',
      topic: 'Vocabulary',
      subTopic: 'Synonyms',
      question: 'Choose the synonym of Lucid.',
      question_hi: 'पुराना हिंदी पाठ',
      options: ['Clear', 'Vague', 'Dark', 'Noisy'],
      options_hi: ['स्पष्ट', 'अस्पष्ट', 'अंधेरा', 'शोर'],
      correct: 'Clear',
      render_meta: { lang_mode: 'EN', has_latex: false },
    });

    fromMock.mockImplementation(() => ({
      update: vi.fn((fields: Record<string, any>) => {
        savedFields = fields;
        return {
          eq: vi.fn(() => ({
            select: vi.fn(() => ({
              single: vi.fn(async () => ({
                data: { ...engQ, ...fields },
                error: null,
              })),
            })),
          })),
        };
      }),
    }));

    render(
      <QuestionInspectorDrawer
        question={engQ}
        isOpen={true}
        onClose={vi.fn()}
        onQuestionUpdated={vi.fn()}
        initialEditMode={true}
      />
    );

    expect(screen.getByTestId('inspector-english-only-note')).toBeTruthy();
    expect((screen.getByLabelText('Hindi Translation Text') as HTMLTextAreaElement).disabled).toBe(true);
    expect((screen.getByLabelText('Option A Hindi') as HTMLInputElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /Save/i }));
    await waitFor(() => {
      expect(savedFields).not.toBeNull();
    });

    expect(savedFields!.question_hi).toBeNull();
    expect(savedFields!.options_hi).toBeNull();
    expect(savedFields!.explanation_v4.hook.hi).toBe('इंस्पेक्टर v4 हुक');
  });
});
