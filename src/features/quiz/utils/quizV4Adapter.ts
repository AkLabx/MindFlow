/**
 * @file quizV4Adapter.ts
 * @description Pure, zero-cycle leaf adapter for MindFlow Relational-SSOT Hybrid v4.
 * Imports only types so `quiz`, `mock-tests`, `admin`, and `mastery` can share it safely
 * without introducing circular barrel dependencies (`DEC-0055`, `DEC-0099`).
 */

import type { Question } from '@/types/models';
import type {
  BiText,
  DifficultyV4,
  ExplanationBlock,
  ExplanationV4,
  LangMode,
  OfficialKeyStatus,
  OptionIdV4,
  OptionsWhyWrongV4,
  QuestionV4Fields,
  RenderMetaV4,
  StemBlock,
  UiLangMode,
} from '@/types/quizV4';

export interface BiTextParts {
  primary: string;
  secondary: string | null;
}

export interface ResolvedQuestionOptionKeyV4 {
  officialKeyStatus: OfficialKeyStatus;
  correctIds: OptionIdV4[];
  correctOptions: string[];
  isDeleted: boolean;
  isMultiAccepted: boolean;
  isAnswerCorrect: (selectedAnswer: string | null | undefined) => boolean;
}

export interface PracticeAccuracyStats {
  totalQuestions: number;
  evaluableQuestions: number;
  deletedCount: number;
  attempted: number;
  correct: number;
  incorrect: number;
  skipped: number;
  /** Correct / Attempted (%) over evaluable (non-deleted) questions. */
  attemptedAccuracy: number;
  /** Correct / Evaluable (%) over evaluable (non-deleted) questions. */
  overallAccuracy: number;
}

const VALID_OPTION_IDS = new Set<OptionIdV4>(['a', 'b', 'c', 'd', 'e', 'f']);
const VALID_LANG_MODES = new Set<LangMode>(['BI', 'EN', 'HI']);
const VALID_KEY_STATUSES = new Set<OfficialKeyStatus>([
  'STANDARD',
  'MULTIPLE_ACCEPTED',
  'DELETED_BY_BOARD',
]);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isValidBiText = (value: unknown): value is BiText => {
  if (typeof value === 'string') return true;
  if (!isPlainObject(value)) return false;
  const hasEn = value.en === undefined || typeof value.en === 'string';
  const hasHi = value.hi === undefined || typeof value.hi === 'string';
  return hasEn && hasHi && (typeof value.en === 'string' || typeof value.hi === 'string');
};

const hasNonEmptyBiText = (value: unknown): boolean => {
  if (typeof value === 'string') return value.trim().length > 0;
  if (isPlainObject(value)) {
    const en = typeof value.en === 'string' ? value.en.trim() : '';
    const hi = typeof value.hi === 'string' ? value.hi.trim() : '';
    return en.length > 0 || hi.length > 0;
  }
  return false;
};

const normalizeUiLang = (uiLang?: UiLangMode | 'english' | 'hindi' | null): UiLangMode => {
  if (uiLang === 'en' || uiLang === 'english') return 'en';
  if (uiLang === 'hi' || uiLang === 'hindi') return 'hi';
  return 'bilingual';
};

/**
 * Normalizes any raw difficulty string to canonical `DifficultyV4` (`'Easy'|'Medium'|'Hard'|'Unrated'`).
 */
export function normalizeDifficultyV4(raw?: string | null): DifficultyV4 {
  const normalized = String(raw ?? '').trim().toLowerCase();
  if (normalized === 'easy') return 'Easy';
  if (normalized === 'medium') return 'Medium';
  if (normalized === 'hard') return 'Hard';
  return 'Unrated';
}

/**
 * Resolves a `BiText` value into `{ primary, secondary }` parts for stacked bilingual UI rendering,
 * strictly enforcing `lang_mode`:
 * - `'HI'`: Always locked to Devanagari Hindi (falls back to EN only if HI is empty).
 * - `'EN'` with `isStemOrOption = true`: Always locked to English (falls back to HI only if EN is empty).
 * - Otherwise follows `uiLang` (`'en'`, `'hi'`, or `'bilingual'`).
 */
export function getBiTextParts(
  val: BiText | number | null | undefined,
  uiLang: UiLangMode | 'english' | 'hindi' = 'bilingual',
  langMode: LangMode = 'BI',
  isStemOrOption = false
): BiTextParts {
  if (val === null || val === undefined) {
    return { primary: '', secondary: null };
  }
  if (typeof val === 'string' || typeof val === 'number') {
    return { primary: String(val), secondary: null };
  }

  const en = typeof val.en === 'string' ? val.en.trim() : '';
  const hi = typeof val.hi === 'string' ? val.hi.trim() : '';

  if (!en && !hi) return { primary: '', secondary: null };

  if (langMode === 'HI') {
    return { primary: hi || en, secondary: null };
  }
  if (langMode === 'EN' && isStemOrOption) {
    return { primary: en || hi, secondary: null };
  }

  const mode = normalizeUiLang(uiLang);
  if (mode === 'en') {
    return { primary: en || hi, secondary: null };
  }
  if (mode === 'hi') {
    return { primary: hi || en, secondary: null };
  }

  // Bilingual mode: return both only when distinct
  if (en && hi && en.toLowerCase() !== hi.toLowerCase()) {
    return { primary: en, secondary: hi };
  }
  return { primary: en || hi, secondary: null };
}

/**
 * Resolves a `BiText` value to a single readable string (for labels, TTS, AI exports, Markdown).
 * In `'bilingual'` mode when both distinct EN and HI values exist, joins with `' / '`.
 */
export function getBiText(
  val: BiText | number | null | undefined,
  uiLang: UiLangMode | 'english' | 'hindi' = 'bilingual',
  langMode: LangMode = 'BI',
  isStemOrOption = false
): string {
  const { primary, secondary } = getBiTextParts(val, uiLang, langMode, isStemOrOption);
  return secondary ? `${primary} / ${secondary}` : primary;
}

/**
 * Resolves a question's official exam-board key status (`STANDARD | MULTIPLE_ACCEPTED | DELETED_BY_BOARD`),
 * falling back to legacy `correct` text prefixes for older cached IndexedDB records.
 */
export function resolveOfficialKeyStatusV4(
  question?: Partial<Question> | null
): OfficialKeyStatus {
  const status = question?.official_key_status;
  if (status && VALID_KEY_STATUSES.has(status)) {
    return status;
  }
  const rawCorrect = String(question?.correct ?? '').trim();
  if (/^deleted(?:\s|$)/i.test(rawCorrect)) return 'DELETED_BY_BOARD';
  if (/^multiple accepted/i.test(rawCorrect)) return 'MULTIPLE_ACCEPTED';
  return 'STANDARD';
}

const normalizeOptionIdArray = (raw: unknown): OptionIdV4[] => {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<OptionIdV4>();
  const out: OptionIdV4[] = [];
  for (const item of raw) {
    const cid = String(item ?? '').trim().toLowerCase() as OptionIdV4;
    if (VALID_OPTION_IDS.has(cid) && !seen.has(cid)) {
      seen.add(cid);
      out.push(cid);
    }
  }
  return out;
};

const parseMultipleAcceptedTokens = (rawCorrect: string): string[] => {
  const colonIdx = rawCorrect.indexOf(':');
  const payload = colonIdx >= 0 ? rawCorrect.slice(colonIdx + 1) : rawCorrect;
  return payload
    .split('|')
    .map((tok) => tok.trim())
    .filter(Boolean);
};

/**
 * Deterministic answer matcher mirroring PostgreSQL `public._is_question_answer_correct`.
 * - Returns `false` for blank answers and `DELETED_BY_BOARD` questions.
 * - Checks literal option text BEFORE option-ID (`'a'..'f'`) matching so single-letter
 *   option MCQs (e.g. `["B", "A", "C", "D"]`) never collide with option slot IDs.
 */
export function isQuestionAnswerCorrectV4(
  question: Partial<Question> | null | undefined,
  selectedAnswer: string | null | undefined
): boolean {
  if (!question) return false;
  const ans = String(selectedAnswer ?? '').trim().toLowerCase();
  if (!ans) return false;

  const status = resolveOfficialKeyStatusV4(question);
  if (status === 'DELETED_BY_BOARD') return false;

  const options = Array.isArray(question.options)
    ? question.options.map((opt) => String(opt ?? '').trim().toLowerCase())
    : [];
  const correctIds = normalizeOptionIdArray(question.correct_ids);

  if (correctIds.length > 0) {
    const matchesLiteralOption = options.length > 0 && options.includes(ans);
    if (matchesLiteralOption) {
      return correctIds.some((cid) => {
        const idx = cid.charCodeAt(0) - 97;
        return idx >= 0 && idx < options.length && options[idx] === ans;
      });
    }
    if (/^[a-f]$/.test(ans)) {
      return correctIds.includes(ans as OptionIdV4);
    }
    return false;
  }

  const rawCorrect = String(question.correct ?? '').trim();
  if (status === 'MULTIPLE_ACCEPTED' || /^multiple accepted/i.test(rawCorrect)) {
    return parseMultipleAcceptedTokens(rawCorrect)
      .map((tok) => tok.toLowerCase())
      .includes(ans);
  }

  return rawCorrect !== '' && ans === rawCorrect.toLowerCase();
}

/**
 * Resolves full key metadata (`officialKeyStatus`, `correctIds`, `correctOptions`,
 * `isDeleted`, `isMultiAccepted`, and `isAnswerCorrect`) for any legacy v1 or v4 question.
 */
export function resolveQuestionOptionKeyV4(
  question?: Partial<Question> | null
): ResolvedQuestionOptionKeyV4 {
  const officialKeyStatus = resolveOfficialKeyStatusV4(question);
  const isDeleted = officialKeyStatus === 'DELETED_BY_BOARD';
  const isMultiAccepted = officialKeyStatus === 'MULTIPLE_ACCEPTED';

  const options = Array.isArray(question?.options)
    ? question.options.map((opt) => String(opt ?? ''))
    : [];
  const optionsLower = options.map((opt) => opt.trim().toLowerCase());

  if (isDeleted) {
    return {
      officialKeyStatus,
      correctIds: [],
      correctOptions: [],
      isDeleted: true,
      isMultiAccepted: false,
      isAnswerCorrect: () => false,
    };
  }

  let correctIds = normalizeOptionIdArray(question?.correct_ids);
  const rawCorrect = String(question?.correct ?? '').trim();
  let correctOptions: string[] = [];

  if (correctIds.length > 0) {
    correctOptions = correctIds
      .map((cid) => {
        const idx = cid.charCodeAt(0) - 97;
        return idx >= 0 && idx < options.length ? options[idx] : '';
      })
      .filter(Boolean);
  } else if (rawCorrect) {
    const tokens = isMultiAccepted
      ? parseMultipleAcceptedTokens(rawCorrect)
      : [rawCorrect];
    const derivedIds: OptionIdV4[] = [];
    for (const token of tokens) {
      const idx = optionsLower.indexOf(token.trim().toLowerCase());
      if (idx >= 0 && idx < 6) {
        const cid = String.fromCharCode(97 + idx) as OptionIdV4;
        if (!derivedIds.includes(cid)) derivedIds.push(cid);
      }
    }
    correctIds = derivedIds;
    correctOptions = tokens;
  }

  return {
    officialKeyStatus,
    correctIds,
    correctOptions,
    isDeleted,
    isMultiAccepted,
    isAnswerCorrect: (selectedAnswer) => isQuestionAnswerCorrectV4(question, selectedAnswer),
  };
}

/**
 * Computes the updated running practice score when a user answers or changes their answer.
 * `DELETED_BY_BOARD` questions never alter the running score.
 */
export function recomputeScoreOnAnswerChange(
  question: Partial<Question> | null | undefined,
  prevAnswer: string | null | undefined,
  nextAnswer: string | null | undefined,
  currentScore: number
): number {
  const key = resolveQuestionOptionKeyV4(question);
  if (!question || key.isDeleted) return currentScore;

  const isCorrect = key.isAnswerCorrect(nextAnswer);
  if (!prevAnswer) {
    return isCorrect ? currentScore + 1 : currentScore;
  }
  const wasCorrect = key.isAnswerCorrect(prevAnswer);
  if (wasCorrect && !isCorrect) return currentScore - 1;
  if (!wasCorrect && isCorrect) return currentScore + 1;
  return currentScore;
}

/**
 * Computes Practice / Custom Quiz accuracy metrics excluding `DELETED_BY_BOARD` questions
 * from the denominator (`evaluableQuestions`, `attempted`, `correct`, `incorrect`, `skipped`).
 */
export function computePracticeAccuracyStats(
  questions: Array<Partial<Question>>,
  answers: Record<string, string | undefined>
): PracticeAccuracyStats {
  let deletedCount = 0;
  let attempted = 0;
  let correct = 0;
  let incorrect = 0;
  let skipped = 0;

  for (const q of questions) {
    const key = resolveQuestionOptionKeyV4(q);
    if (key.isDeleted) {
      deletedCount++;
      continue;
    }
    const ans = q.id ? answers[q.id] : undefined;
    if (!ans || !String(ans).trim()) {
      skipped++;
      continue;
    }
    attempted++;
    if (key.isAnswerCorrect(ans)) correct++;
    else incorrect++;
  }

  const totalQuestions = questions.length;
  const evaluableQuestions = Math.max(0, totalQuestions - deletedCount);
  const attemptedAccuracy = attempted > 0 ? Math.round((correct / attempted) * 100) : 0;
  const overallAccuracy =
    evaluableQuestions > 0 ? Math.round((correct / evaluableQuestions) * 100) : 0;

  return {
    totalQuestions,
    evaluableQuestions,
    deletedCount,
    attempted,
    correct,
    incorrect,
    skipped,
    attemptedAccuracy,
    overallAccuracy,
  };
}

const KNOWN_EXPLANATION_BLOCK_TYPES = new Set<string>([
  'concept',
  'timeline',
  'flow',
  'table',
  'formula',
  'steps',
  'shortcut',
  'rule',
  'words',
  'mnemonic',
  'code',
  'image',
]);

const isRenderableExplanationBlock = (b: unknown): b is ExplanationBlock => {
  if (!isPlainObject(b) || typeof b.type !== 'string') return false;
  if (!KNOWN_EXPLANATION_BLOCK_TYPES.has(b.type)) return false;
  switch (b.type) {
    case 'concept':
    case 'shortcut':
    case 'mnemonic':
      return hasNonEmptyBiText(b.text);
    case 'timeline':
      return Array.isArray(b.items) && b.items.length > 0;
    case 'flow':
      return Array.isArray(b.nodes) && b.nodes.some((n) => hasNonEmptyBiText(n));
    case 'table':
      return (Array.isArray(b.columns) && b.columns.length > 0) || (Array.isArray(b.rows) && b.rows.length > 0);
    case 'formula':
      return typeof b.latex === 'string' && b.latex.trim().length > 0;
    case 'steps':
      return Array.isArray(b.items) && b.items.some((it) => hasNonEmptyBiText(it));
    case 'rule':
      return (
        hasNonEmptyBiText(b.text) ||
        Boolean(typeof b.wrong === 'string' && b.wrong.trim()) ||
        Boolean(typeof b.right === 'string' && b.right.trim()) ||
        (Array.isArray(b.examples) && b.examples.length > 0)
      );
    case 'words':
      return Array.isArray(b.items) && b.items.length > 0;
    case 'code':
      return typeof b.code === 'string' && b.code.trim().length > 0;
    case 'image':
      return typeof b.url === 'string' && b.url.trim().length > 0;
    default:
      return false;
  }
};

/**
 * Returns `true` only when a question carries a renderable v4 structured explanation
 * (either a non-empty `hook` or at least one known renderable `blocks[]` item). Safely falls back to
 * legacy v3 when `explanation_v4` is `null`, empty, or contains only unknown block types.
 */
export function hasV4Explanation(question?: Partial<Question> | null): boolean {
  const exp = question?.explanation_v4;
  if (!isPlainObject(exp)) return false;
  if (hasNonEmptyBiText(exp.hook)) return true;
  return Array.isArray(exp.blocks) && exp.blocks.some(isRenderableExplanationBlock);
}

const isValidStemBlock = (item: unknown): item is StemBlock => {
  if (!isPlainObject(item) || typeof item.type !== 'string') return false;
  if (item.type === 'statements') return Array.isArray(item.items);
  if (item.type === 'table') return Array.isArray(item.columns) && Array.isArray(item.rows);
  if (item.type === 'image') return typeof item.url === 'string' && item.url.trim().length > 0;
  return false;
};

/**
 * Runtime-safe normalizer for additive v4 fields on DB rows and RPC payloads.
 * Preserves `undefined` when a key is omitted (essential for stripped active-exam payloads
 * returned by `get_exam_questions_for_attempt`) and drops malformed JSONB shapes to `null`.
 */
export function normalizeV4QuestionFields(row: Record<string, any> | null | undefined): QuestionV4Fields {
  if (!row || typeof row !== 'object') return {};
  const out: QuestionV4Fields = {};

  if ('schema_version' in row && row.schema_version !== undefined) {
    const parsed = Number(row.schema_version);
    if (parsed === 4 || parsed === 1) {
      out.schema_version = parsed;
    }
  }

  if ('official_key_status' in row && row.official_key_status !== undefined) {
    const rawStatus = row.official_key_status as OfficialKeyStatus;
    if (VALID_KEY_STATUSES.has(rawStatus)) {
      out.official_key_status = rawStatus;
    }
  }

  if ('correct_ids' in row && row.correct_ids !== undefined) {
    if (row.correct_ids === null) {
      out.correct_ids = null;
    } else if (Array.isArray(row.correct_ids)) {
      out.correct_ids = row.correct_ids
        .map((cid: unknown) => String(cid ?? '').trim().toLowerCase())
        .filter(Boolean);
    }
  }

  if ('as_of' in row && row.as_of !== undefined) {
    if (row.as_of === null) {
      out.as_of = null;
    } else if (typeof row.as_of === 'string' && row.as_of.trim()) {
      out.as_of = row.as_of.trim();
    } else {
      out.as_of = null;
    }
  }

  if ('verified' in row && typeof row.verified === 'boolean') {
    out.verified = row.verified;
  }

  if ('render_meta' in row && row.render_meta !== undefined) {
    const rm = row.render_meta;
    if (
      isPlainObject(rm) &&
      typeof rm.lang_mode === 'string' &&
      VALID_LANG_MODES.has(rm.lang_mode as LangMode)
    ) {
      out.render_meta = {
        lang_mode: rm.lang_mode as LangMode,
        has_latex: Boolean(rm.has_latex),
      } satisfies RenderMetaV4;
    } else {
      out.render_meta = null;
    }
  }

  if ('stem_blocks' in row && row.stem_blocks !== undefined) {
    if (Array.isArray(row.stem_blocks)) {
      const valid = row.stem_blocks.filter(isValidStemBlock);
      out.stem_blocks = valid.length > 0 ? valid : null;
    } else {
      out.stem_blocks = null;
    }
  }

  if ('options_why_wrong' in row && row.options_why_wrong !== undefined) {
    if (isPlainObject(row.options_why_wrong)) {
      const cleaned: OptionsWhyWrongV4 = {};
      let count = 0;
      for (const [k, v] of Object.entries(row.options_why_wrong)) {
        const key = k.trim().toLowerCase() as OptionIdV4;
        if (VALID_OPTION_IDS.has(key) && isValidBiText(v)) {
          cleaned[key] = v;
          count++;
        }
      }
      out.options_why_wrong = count > 0 ? cleaned : null;
    } else {
      out.options_why_wrong = null;
    }
  }

  if ('explanation_v4' in row && row.explanation_v4 !== undefined) {
    const exp = row.explanation_v4;
    if (isPlainObject(exp)) {
      const blocks = Array.isArray(exp.blocks)
        ? (exp.blocks.filter(isRenderableExplanationBlock) as ExplanationBlock[])
        : [];
      const hasHook = isValidBiText(exp.hook) && hasNonEmptyBiText(exp.hook);
      if (hasHook || blocks.length > 0) {
        const normalized: ExplanationV4 = { blocks };
        if (hasHook) normalized.hook = exp.hook as BiText;
        if (isValidBiText(exp.trap) && hasNonEmptyBiText(exp.trap)) {
          normalized.trap = exp.trap;
        }
        if (isValidBiText(exp.takeaway) && hasNonEmptyBiText(exp.takeaway)) {
          normalized.takeaway = exp.takeaway;
        }
        if (isPlainObject(exp.quick_check) && isValidBiText(exp.quick_check.q) && isValidBiText(exp.quick_check.a)) {
          normalized.quick_check = { q: exp.quick_check.q, a: exp.quick_check.a };
        }
        if (exp.ncert_ref === null) {
          normalized.ncert_ref = null;
        } else if (typeof exp.ncert_ref === 'string') {
          normalized.ncert_ref = exp.ncert_ref;
        }
        out.explanation_v4 = normalized;
      } else {
        out.explanation_v4 = null;
      }
    } else {
      out.explanation_v4 = null;
    }
  }

  return out;
}

const flattenBlock = (
  block: ExplanationBlock,
  uiLang: UiLangMode,
  langMode: LangMode
): string[] => {
  const lines: string[] = [];
  const t = (v?: BiText | null) => getBiText(v, uiLang, langMode, false).trim();
  const title = 'title' in block ? t(block.title) : '';
  if (title) lines.push(title);

  switch (block.type) {
    case 'concept': {
      const body = t(block.text);
      if (body) lines.push(body);
      break;
    }
    case 'shortcut': {
      const body = t(block.text);
      if (body) lines.push(`Shortcut: ${body}`);
      break;
    }
    case 'mnemonic': {
      const body = t(block.text);
      if (body) lines.push(`Mnemonic: ${body}`);
      break;
    }
    case 'timeline': {
      for (const item of block.items || []) {
        const when = t(item.when);
        const what = t(item.what);
        if (when || what) lines.push(`${when}: ${what}`.replace(/^:\s*/, ''));
      }
      break;
    }
    case 'flow': {
      const nodes = (block.nodes || []).map((n) => t(n)).filter(Boolean);
      if (nodes.length > 0) lines.push(nodes.join(' -> '));
      break;
    }
    case 'table': {
      const cols = (block.columns || []).map((c) => t(c));
      if (cols.some(Boolean)) lines.push(cols.join(' | '));
      for (const row of block.rows || []) {
        const cells = (row || []).map((cell) => t(cell));
        if (cells.some(Boolean)) lines.push(cells.join(' | '));
      }
      break;
    }
    case 'formula': {
      if (block.latex?.trim()) lines.push(block.latex.trim());
      const note = t(block.note);
      if (note) lines.push(note);
      break;
    }
    case 'steps': {
      (block.items || []).forEach((step, idx) => {
        const text = t(step);
        if (text) lines.push(`${idx + 1}. ${text}`);
      });
      break;
    }
    case 'rule': {
      const body = t(block.text);
      if (body) lines.push(body);
      if (block.wrong) lines.push(`Wrong: ${block.wrong}`);
      if (block.right) lines.push(`Right: ${block.right}`);
      for (const ex of block.examples || []) {
        if (ex?.trim()) lines.push(`- ${ex.trim()}`);
      }
      break;
    }
    case 'words': {
      for (const item of block.items || []) {
        const parts: string[] = [];
        const meaning = t(item.meaning);
        if (item.word || meaning) {
          parts.push(item.word && meaning ? `${item.word}: ${meaning}` : item.word || meaning);
        }
        if (Array.isArray(item.synonyms) && item.synonyms.length > 0) {
          parts.push(`Syn: ${item.synonyms.join(', ')}`);
        }
        if (Array.isArray(item.antonyms) && item.antonyms.length > 0) {
          parts.push(`Ant: ${item.antonyms.join(', ')}`);
        }
        if (parts.length > 0) lines.push(parts.join(' | '));
      }
      break;
    }
    case 'code': {
      if (block.code?.trim()) {
        const lang = block.language?.trim() || '';
        lines.push(`\`\`\`${lang}\n${block.code.trim()}\n\`\`\``);
      }
      break;
    }
    case 'image': {
      const alt = t(block.alt);
      if (alt) lines.push(`[Image: ${alt}]`);
      break;
    }
    default:
      // Unknown future block type: safely omit from flattened text.
      break;
  }

  return lines;
};

const CODE_SEGMENT_SPLIT = /(```[\s\S]*?```|`[^`\n]*`)/g;

/**
 * Strips MindFlow v4 custom inline markup delimiters (`==...==`, `++...++`,
 * `{{ok|bad|accent|box:...}}`) outside code spans so downstream plain-text / LLM
 * consumers (Ask AI, Live Viva, AI Export, PPT, TTS) receive clean prose.
 */
export function stripV4InlineTokens(raw: string): string {
  if (!raw || (!raw.includes('==') && !raw.includes('++') && !raw.includes('{{'))) {
    return raw;
  }
  return raw
    .split(CODE_SEGMENT_SPLIT)
    .map((segment, idx) => {
      if (idx % 2 === 1) return segment;
      return segment
        .replace(/\{\{(?:ok|bad|accent|box):([^{}\n]+)\}\}/g, '$1')
        .replace(/(?<!=)==(?!=)(?=\S)((?:(?!==)[^\n])*?\S)(?<!=)==(?!=)/g, '$1')
        .replace(/(?<![\w+])\+\+(?!\+)(?=\S)((?:(?!\+\+)[^\n])*?\S)(?<!\+)\+\+(?![\w+])/g, '$1');
    })
    .join('');
}

/**
 * Flattens a structured `ExplanationV4` payload into clean plain-text/Markdown sections
 * for downstream consumers (Ask AI, Live Viva, Exports, TTS).
 */
export function flattenExplanationV4ToText(
  explanation: ExplanationV4 | null | undefined,
  uiLang: UiLangMode | 'english' | 'hindi' = 'bilingual',
  langMode: LangMode = 'BI'
): string {
  if (!explanation) return '';
  const mode = normalizeUiLang(uiLang);
  const sections: string[] = [];
  const t = (v?: BiText | null) => stripV4InlineTokens(getBiText(v, mode, langMode, false).trim());

  const hook = t(explanation.hook);
  if (hook) sections.push(hook);

  for (const block of explanation.blocks || []) {
    const blockLines = flattenBlock(block, mode, langMode);
    if (blockLines.length > 0) {
      const joined = blockLines.join('\n');
      sections.push(block.type === 'code' ? joined : stripV4InlineTokens(joined));
    }
  }

  const trap = t(explanation.trap);
  if (trap) sections.push(`Trap: ${trap}`);

  const takeaway = t(explanation.takeaway);
  if (takeaway) sections.push(`Takeaway: ${takeaway}`);

  if (explanation.quick_check) {
    const q = t(explanation.quick_check.q);
    const a = t(explanation.quick_check.a);
    if (q || a) sections.push([q ? `Quick Check: ${q}` : '', a ? `Answer: ${a}` : ''].filter(Boolean).join('\n'));
  }

  if (explanation.ncert_ref?.trim()) {
    sections.push(`Source: ${explanation.ncert_ref.trim()}`);
  }

  return sections.join('\n\n').trim();
}
