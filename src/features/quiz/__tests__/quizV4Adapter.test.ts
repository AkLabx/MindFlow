// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
    },
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockResolvedValue({ data: [], error: null }),
    })),
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
  },
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-test-key',
}));

import {
  computePracticeAccuracyStats,
  flattenExplanationV4ToText,
  getBiText,
  getBiTextParts,
  hasV4Explanation,
  isQuestionAnswerCorrectV4,
  normalizeDifficultyV4,
  normalizeV4QuestionFields,
  recomputeScoreOnAnswerChange,
  resolveOfficialKeyStatusV4,
  resolveQuestionOptionKeyV4,
} from '../utils/quizV4Adapter';
import {
  SUBJECT_ACCENTS,
  getSubjectAccent,
  getSubjectDefaultLangMode,
} from '../constants/subjectAccents';
import { CANONICAL_SUBJECTS } from '../services/questionTaxonomyService';
import { quizReducer, initialState as reducerInitialState } from '../stores/quizReducer';
import { useQuizSessionStore, initialState as sessionInitialState } from '../stores/useQuizSessionStore';
import {
  isQuestionAnswerCorrect,
  resolveOfficialKeyStatus,
} from '@/features/mock-tests/api/scoringAndAnalytics';
import { normalizePreparedMockQuestion } from '@/features/mock-tests/api/examQuestionsAndAttempts';
import type { Question } from '@/types/models';
import type { ExplanationV4 } from '@/types/quizV4';
import type { QuizRuntimeState } from '../types/store';

const makeQuestion = (overrides: Partial<Question> = {}): Question => ({
  id: 'q-1',
  v1_id: 'HIS1',
  sourceInfo: { examName: 'BPSC', examYear: 2024 },
  classification: { subject: 'History', topic: 'Modern' },
  tags: [],
  properties: { difficulty: 'Medium', questionType: 'MCQ' },
  question: 'Sample question?',
  options: ['Alpha', 'Beta', 'Gamma', 'Delta'],
  correct: 'Beta',
  explanation: {},
  ...overrides,
});

describe('quizV4Adapter — localization & language locks', () => {
  it('resolves plain strings, numbers, and empty values safely', () => {
    expect(getBiText('1857', 'hi', 'BI')).toBe('1857');
    expect(getBiText(72, 'en', 'HI')).toBe('72');
    expect(getBiText(null, 'bilingual', 'BI')).toBe('');
    expect(getBiText(undefined, 'en', 'BI')).toBe('');
  });

  it('honors en, hi, and bilingual modes for BI questions', () => {
    const val = { en: 'Battle of Plassey', hi: 'प्लासी का युद्ध' };
    expect(getBiText(val, 'en', 'BI')).toBe('Battle of Plassey');
    expect(getBiText(val, 'hi', 'BI')).toBe('प्लासी का युद्ध');
    expect(getBiText(val, 'bilingual', 'BI')).toBe('Battle of Plassey / प्लासी का युद्ध');
    expect(getBiTextParts(val, 'bilingual', 'BI')).toEqual({
      primary: 'Battle of Plassey',
      secondary: 'प्लासी का युद्ध',
    });
  });

  it('deduplicates identical EN/HI text in bilingual mode and falls back when one side is absent', () => {
    expect(getBiTextParts({ en: 'DNA', hi: 'dna' }, 'bilingual', 'BI')).toEqual({
      primary: 'DNA',
      secondary: null,
    });
    expect(getBiText({ en: 'Article 110' }, 'hi', 'BI')).toBe('Article 110');
    expect(getBiText({ hi: 'अनुच्छेद 110' }, 'en', 'BI')).toBe('अनुच्छेद 110');
  });

  it('locks EN stems/options to English while letting explanations follow user mode, and locks HI everywhere', () => {
    const val = { en: 'Select the synonym', hi: 'पर्यायवाची चुनें' };
    expect(getBiText(val, 'hi', 'EN', true)).toBe('Select the synonym');
    expect(getBiText(val, 'bilingual', 'EN', true)).toBe('Select the synonym');
    expect(getBiText(val, 'hi', 'EN', false)).toBe('पर्यायवाची चुनें');
    expect(getBiText(val, 'bilingual', 'EN', false)).toBe('Select the synonym / पर्यायवाची चुनें');

    expect(getBiText(val, 'en', 'HI', true)).toBe('पर्यायवाची चुनें');
    expect(getBiText(val, 'en', 'HI', false)).toBe('पर्यायवाची चुनें');
    expect(getBiText(val, 'bilingual', 'HI', false)).toBe('पर्यायवाची चुनें');
  });

  it('normalizes canonical difficulty casing with Unrated fallback', () => {
    expect(normalizeDifficultyV4('easy')).toBe('Easy');
    expect(normalizeDifficultyV4('MEDIUM')).toBe('Medium');
    expect(normalizeDifficultyV4('Hard')).toBe('Hard');
    expect(normalizeDifficultyV4('unknown')).toBe('Unrated');
    expect(normalizeDifficultyV4(null)).toBe('Unrated');
  });
});

describe('subjectAccents — all 15 canonical subjects', () => {
  it('defines valid hex accent and lang_mode for every CANONICAL_SUBJECTS entry', () => {
    expect(Object.keys(SUBJECT_ACCENTS).sort()).toEqual([...CANONICAL_SUBJECTS].sort());
    for (const subject of CANONICAL_SUBJECTS) {
      expect(SUBJECT_ACCENTS[subject].hex).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(getSubjectDefaultLangMode('English')).toBe('EN');
    expect(getSubjectDefaultLangMode('Hindi')).toBe('HI');
    expect(getSubjectDefaultLangMode('History')).toBe('BI');
    expect(getSubjectAccent('maths').hex).toBe('#1d4ed8');
    expect(getSubjectAccent('Unlisted Subject').defaultLangMode).toBe('BI');
  });
});

describe('quizV4Adapter — option key resolution & parity with Phase 2 scoring', () => {
  it('prevents single-letter option collision by matching literal option text before option IDs', () => {
    const q = makeQuestion({
      options: ['B', 'A', 'C', 'D'],
      correct: 'A',
      correct_ids: ['b'],
      official_key_status: 'STANDARD',
    });
    expect(isQuestionAnswerCorrectV4(q, 'A')).toBe(true);
    expect(isQuestionAnswerCorrectV4(q, 'B')).toBe(false);
    expect(isQuestionAnswerCorrectV4(q, 'b')).toBe(false);
    expect(isQuestionAnswerCorrect(q, 'A')).toBe(true);
    expect(isQuestionAnswerCorrect(q, 'B')).toBe(false);
  });

  it('handles MULTIPLE_ACCEPTED with correct_ids and legacy pipe-delimited fallback identically', () => {
    const withIds = makeQuestion({
      options: [
        'Between the Beas and the Jhelum',
        'Between the Ravi and the Jhelum',
        'Between the Sutlej and the Beas',
        'None',
      ],
      correct:
        'Multiple Accepted (BPSC Official Key): Between the Beas and the Jhelum | Between the Ravi and the Jhelum',
      correct_ids: ['a', 'b'],
      official_key_status: 'MULTIPLE_ACCEPTED',
    });
    const legacy = makeQuestion({
      ...withIds,
      correct_ids: undefined,
      official_key_status: undefined,
    });

    for (const q of [withIds, legacy]) {
      const key = resolveQuestionOptionKeyV4(q);
      expect(key.isMultiAccepted).toBe(true);
      expect(key.isDeleted).toBe(false);
      expect(key.correctIds).toEqual(['a', 'b']);
      expect(resolveOfficialKeyStatusV4(q)).toBe(resolveOfficialKeyStatus(q));
      expect(key.isAnswerCorrect('Between the Beas and the Jhelum')).toBe(true);
      expect(key.isAnswerCorrect('Between the Ravi and the Jhelum')).toBe(true);
      expect(key.isAnswerCorrect('Between the Sutlej and the Beas')).toBe(false);
      expect(isQuestionAnswerCorrectV4(q, 'Between the Ravi and the Jhelum')).toBe(
        isQuestionAnswerCorrect(q, 'Between the Ravi and the Jhelum')
      );
    }
  });

  it('handles DELETED_BY_BOARD and excludes it from Practice score & accuracy stats', () => {
    const deletedQ = makeQuestion({
      id: 'q-del',
      correct: 'Deleted by UPPSC Official Key',
      correct_ids: [],
      official_key_status: 'DELETED_BY_BOARD',
    });
    const normalQ = makeQuestion({ id: 'q-ok', correct_ids: ['b'] });
    const multiQ = makeQuestion({
      id: 'q-multi',
      correct: 'Multiple Accepted (BPSC Official Key): Alpha | Gamma',
      correct_ids: ['a', 'c'],
      official_key_status: 'MULTIPLE_ACCEPTED',
    });

    expect(resolveQuestionOptionKeyV4(deletedQ).isDeleted).toBe(true);
    expect(isQuestionAnswerCorrectV4(deletedQ, 'Alpha')).toBe(false);
    expect(isQuestionAnswerCorrectV4(deletedQ, 'a')).toBe(false);
    expect(recomputeScoreOnAnswerChange(deletedQ, undefined, 'Beta', 2)).toBe(2);

    const stats = computePracticeAccuracyStats([deletedQ, normalQ, multiQ], {
      'q-del': 'Alpha',
      'q-ok': 'Beta',
      'q-multi': 'Gamma',
    });
    expect(stats).toEqual({
      totalQuestions: 3,
      evaluableQuestions: 2,
      deletedCount: 1,
      attempted: 2,
      correct: 2,
      incorrect: 0,
      skipped: 0,
      attemptedAccuracy: 100,
      overallAccuracy: 100,
    });
  });

  it('updates quizReducer score safely for DELETED_BY_BOARD and MULTIPLE_ACCEPTED', () => {
    const deletedQ = makeQuestion({
      id: 'q-del',
      correct: 'Deleted by BPSC Official Key',
      correct_ids: [],
      official_key_status: 'DELETED_BY_BOARD',
    });
    const multiQ = makeQuestion({
      id: 'q-multi',
      correct_ids: ['a', 'c'],
      official_key_status: 'MULTIPLE_ACCEPTED',
    });

    let state: QuizRuntimeState = {
      ...reducerInitialState,
      status: 'quiz',
      activeQuestions: [deletedQ, multiQ],
    };

    state = quizReducer(state, {
      type: 'ANSWER_QUESTION',
      payload: { questionId: 'q-del', answer: 'Alpha', timeTaken: 1000 },
    });
    expect(state.answers['q-del']).toBe('Alpha');
    expect(state.timeTaken['q-del']).toBe(1000);
    expect(state.score).toBe(0);

    state = quizReducer(state, {
      type: 'ANSWER_QUESTION',
      payload: { questionId: 'q-multi', answer: 'Alpha', timeTaken: 500 },
    });
    expect(state.score).toBe(1);

    // Switching to another accepted answer preserves score
    state = quizReducer(state, {
      type: 'ANSWER_QUESTION',
      payload: { questionId: 'q-multi', answer: 'Gamma', timeTaken: 500 },
    });
    expect(state.score).toBe(1);

    // Switching to a wrong answer decrements score
    state = quizReducer(state, {
      type: 'ANSWER_QUESTION',
      payload: { questionId: 'q-multi', answer: 'Delta', timeTaken: 500 },
    });
    expect(state.score).toBe(0);
  });

  it('updates useQuizSessionStore score safely for DELETED_BY_BOARD and MULTIPLE_ACCEPTED', () => {
    const deletedQ = makeQuestion({
      id: 's-del',
      correct: 'Deleted by UPPSC Official Key',
      correct_ids: [],
      official_key_status: 'DELETED_BY_BOARD',
    });
    const multiQ = makeQuestion({
      id: 's-multi',
      correct_ids: ['a', 'c'],
      official_key_status: 'MULTIPLE_ACCEPTED',
    });

    useQuizSessionStore.setState({
      ...sessionInitialState,
      status: 'quiz',
      quizId: undefined,
      activeQuestions: [deletedQ, multiQ],
    });

    useQuizSessionStore.getState().answerQuestion('s-del', 'Alpha', 400);
    expect(useQuizSessionStore.getState().answers['s-del']).toBe('Alpha');
    expect(useQuizSessionStore.getState().score).toBe(0);

    useQuizSessionStore.getState().answerQuestion('s-multi', 'Alpha', 300);
    expect(useQuizSessionStore.getState().score).toBe(1);

    useQuizSessionStore.getState().answerQuestion('s-multi', 'Gamma', 300);
    expect(useQuizSessionStore.getState().score).toBe(1);

    useQuizSessionStore.getState().answerQuestion('s-multi', 'Delta', 300);
    expect(useQuizSessionStore.getState().score).toBe(0);
  });
});

describe('quizV4Adapter — normalization, anti-cheat preservation & flattening', () => {
  it('preserves undefined on stripped exam-mode payloads and drops malformed JSONB to null', () => {
    const stripped = normalizePreparedMockQuestion({
      id: 'mock-1',
      question: 'Exam Q',
      options: ['A1', 'B1'],
      schema_version: 4,
      official_key_status: 'STANDARD',
      render_meta: { lang_mode: 'BI', has_latex: false },
    });
    expect(stripped.schema_version).toBe(4);
    expect(stripped.official_key_status).toBe('STANDARD');
    expect('correct_ids' in stripped).toBe(false);
    expect('options_why_wrong' in stripped).toBe(false);
    expect('explanation_v4' in stripped).toBe(false);

    const malformed = normalizeV4QuestionFields({
      schema_version: 99,
      render_meta: { lang_mode: 'FR' },
      stem_blocks: { not: 'an-array' },
      options_why_wrong: ['bad'],
      explanation_v4: { blocks: 'not-an-array' },
      as_of: '   ',
    });
    expect(malformed.schema_version).toBeUndefined();
    expect(malformed.render_meta).toBeNull();
    expect(malformed.stem_blocks).toBeNull();
    expect(malformed.options_why_wrong).toBeNull();
    expect(malformed.explanation_v4).toBeNull();
    expect(malformed.as_of).toBeNull();
  });

  it('requires real hook or non-empty blocks for hasV4Explanation', () => {
    expect(hasV4Explanation(makeQuestion({ schema_version: 4, explanation_v4: null }))).toBe(false);
    expect(
      hasV4Explanation(makeQuestion({ schema_version: 4, explanation_v4: { blocks: [] } }))
    ).toBe(false);
    expect(
      hasV4Explanation(
        makeQuestion({ schema_version: 4, explanation_v4: { hook: 'Key insight', blocks: [] } })
      )
    ).toBe(true);
  });

  it('flattens hook, all 12 explanation block types, trap, takeaway, quick_check, and ncert_ref', () => {
    const exp: ExplanationV4 = {
      hook: { en: 'Core hook', hi: 'मुख्य बिंदु' },
      blocks: [
        { type: 'concept', title: 'Concept', text: 'Body text' },
        { type: 'timeline', items: [{ when: '1857', what: 'Revolt' }] },
        { type: 'flow', nodes: ['Input', 'Output'] },
        { type: 'table', columns: ['A', 'B'], rows: [['1', '2']] },
        { type: 'formula', latex: 'E=mc^2', note: 'Energy' },
        { type: 'steps', items: ['Step one', 'Step two'] },
        { type: 'shortcut', text: 'Divide by 2' },
        {
          type: 'rule',
          text: 'Use singular verb',
          wrong: 'They goes',
          right: 'They go',
          examples: ['She goes'],
        },
        {
          type: 'words',
          items: [{ word: 'Lucid', meaning: 'Clear', synonyms: ['Plain'], antonyms: ['Vague'] }],
        },
        { type: 'mnemonic', text: 'VIBGYOR' },
        { type: 'code', language: 'sql', code: 'SELECT 1;' },
        { type: 'image', url: 'https://example.com/a.webp', alt: 'River map' },
      ],
      trap: 'Watch the word NOT',
      takeaway: 'Remember key date',
      quick_check: { q: 'Year?', a: '1857' },
      ncert_ref: 'Class 12 History Ch. 10',
    };

    const flattened = flattenExplanationV4ToText(exp, 'en', 'BI');
    expect(flattened).toContain('Core hook');
    expect(flattened).toContain('Body text');
    expect(flattened).toContain('1857: Revolt');
    expect(flattened).toContain('Input -> Output');
    expect(flattened).toContain('A | B');
    expect(flattened).toContain('E=mc^2');
    expect(flattened).toContain('1. Step one');
    expect(flattened).toContain('Shortcut: Divide by 2');
    expect(flattened).toContain('Wrong: They goes');
    expect(flattened).toContain('Right: They go');
    expect(flattened).toContain('Lucid: Clear | Syn: Plain | Ant: Vague');
    expect(flattened).toContain('Mnemonic: VIBGYOR');
    expect(flattened).toContain('SELECT 1;');
    expect(flattened).toContain('[Image: River map]');
    expect(flattened).toContain('Trap: Watch the word NOT');
    expect(flattened).toContain('Takeaway: Remember key date');
    expect(flattened).toContain('Quick Check: Year?');
    expect(flattened).toContain('Source: Class 12 History Ch. 10');
  });

  it('flattens bilingual timeline.items[].when in en, hi, and bilingual modes', () => {
    const exp: ExplanationV4 = {
      blocks: [
        {
          type: 'timeline',
          items: [
            {
              when: { en: 'January 9, 1915', hi: '9 जनवरी 1915' },
              what: { en: 'Gandhi returned to India', hi: 'गांधीजी भारत लौटे' },
            },
            {
              when: '1942',
              what: { en: 'Quit India Movement', hi: 'भारत छोड़ो आंदोलन' },
            },
          ],
        },
      ],
    };

    expect(flattenExplanationV4ToText(exp, 'en', 'BI')).toContain(
      'January 9, 1915: Gandhi returned to India'
    );
    expect(flattenExplanationV4ToText(exp, 'hi', 'BI')).toContain(
      '9 जनवरी 1915: गांधीजी भारत लौटे'
    );
    expect(flattenExplanationV4ToText(exp, 'bilingual', 'BI')).toContain(
      'January 9, 1915 / 9 जनवरी 1915: Gandhi returned to India / गांधीजी भारत लौटे'
    );
    expect(flattenExplanationV4ToText(exp, 'hi', 'BI')).toContain('1942: भारत छोड़ो आंदोलन');
  });
});
