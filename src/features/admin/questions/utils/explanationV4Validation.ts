import { hasV4Explanation, normalizeV4QuestionFields } from '@/features/quiz/utils/quizV4Adapter';
import type {
  BiText,
  ExplanationBlock,
  ExplanationBlockType,
  ExplanationV4,
  LangMode,
  OfficialKeyStatus,
  OptionIdV4,
  OptionsWhyWrongV4,
  RenderMetaV4,
  StemBlock,
} from '@/types/quizV4';

export interface ExplanationBlockMeta {
  type: ExplanationBlockType;
  label: string;
  shortHint: string;
}

export const EXPLANATION_BLOCK_META: ReadonlyArray<ExplanationBlockMeta> = [
  { type: 'concept', label: 'Concept', shortHint: 'Core idea in bilingual prose' },
  { type: 'timeline', label: 'Timeline', shortHint: 'Chronological events (when + what)' },
  { type: 'flow', label: 'Flow', shortHint: 'Sequence of process nodes' },
  { type: 'table', label: 'Table', shortHint: 'Structured comparison grid' },
  { type: 'formula', label: 'Formula', shortHint: 'Display KaTeX equation + note' },
  { type: 'steps', label: 'Steps', shortHint: 'Numbered solution steps' },
  { type: 'shortcut', label: 'Shortcut', shortHint: 'Fast exam elimination / trick' },
  { type: 'rule', label: 'Rule', shortHint: 'Grammar/usage rule, wrong vs right' },
  { type: 'words', label: 'Words', shortHint: 'Vocabulary with syn/ant' },
  { type: 'mnemonic', label: 'Mnemonic', shortHint: 'Memory hook or acronym' },
  { type: 'code', label: 'Code', shortHint: 'Syntax-clean monospace snippet' },
  { type: 'image', label: 'Image', shortHint: 'Diagram URL + bilingual alt text' },
] as const;

export const VALID_EXPLANATION_BLOCK_TYPES = new Set<ExplanationBlockType>(
  EXPLANATION_BLOCK_META.map((item) => item.type)
);

export const VALID_OPTION_IDS: ReadonlyArray<OptionIdV4> = ['a', 'b', 'c', 'd', 'e', 'f'];
const VALID_OPTION_ID_SET = new Set<string>(VALID_OPTION_IDS);
const VALID_LANG_MODES = new Set<LangMode>(['BI', 'EN', 'HI']);
const VALID_KEY_STATUSES = new Set<OfficialKeyStatus>([
  'STANDARD',
  'MULTIPLE_ACCEPTED',
  'DELETED_BY_BOARD',
]);

export interface V4FormattingSnippet {
  id: string;
  label: string;
  title: string;
  prefix: string;
  suffix: string;
  placeholder: string;
}

export const V4_FORMATTING_SNIPPETS: ReadonlyArray<V4FormattingSnippet> = [
  { id: 'bold', label: 'B', title: 'Bold (**text**)', prefix: '**', suffix: '**', placeholder: 'bold' },
  { id: 'italic', label: 'I', title: 'Italic (*text*)', prefix: '*', suffix: '*', placeholder: 'italic' },
  { id: 'underline', label: 'U', title: 'Underline (++text++)', prefix: '++', suffix: '++', placeholder: 'underline' },
  { id: 'highlight', label: 'HL', title: 'Highlight (==text==)', prefix: '==', suffix: '==', placeholder: 'highlight' },
  { id: 'box', label: 'box', title: 'Boxed term ({{box:word}})', prefix: '{{box:', suffix: '}}', placeholder: 'word' },
  { id: 'ok', label: 'ok', title: 'Positive chip ({{ok:text}})', prefix: '{{ok:', suffix: '}}', placeholder: 'correct' },
  { id: 'bad', label: 'bad', title: 'Negative chip ({{bad:text}})', prefix: '{{bad:', suffix: '}}', placeholder: 'wrong' },
  { id: 'accent', label: 'accent', title: 'Accent chip ({{accent:text}})', prefix: '{{accent:', suffix: '}}', placeholder: 'term' },
  { id: 'katex', label: '$x$', title: 'KaTeX math ($formula$ — no \\ce{})', prefix: '$', suffix: '$', placeholder: 'x^2' },
] as const;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const CODE_SEGMENT_RE = /(```[\s\S]*?```|`[^`\n]*`)/g;
const CHEM_CE_RE = /\\ce\s*\{/;
const RAW_HTML_TAG_RE = /<\/?(?:a|abbr|b|blockquote|br|code|div|em|font|h[1-6]|hr|i|iframe|img|li|mark|ol|p|pre|s|script|section|small|span|strong|style|sub|sup|table|tbody|td|th|thead|tr|u|ul)\b[^>]*>/i;
const LATEX_TOKEN_RE = /(?<!\\)\$(?!\s)(?:\\.|[^$\n])+?(?<!\s)\$|\\\(|\\\[|\\frac\s*\{|\\sqrt\s*\{|\\sum\b|\\int\b|\\alpha\b|\\beta\b|\\theta\b|\\pi\b|\\times\b|\\leq\b|\\geq\b|\\neq\b|\\mathrm\s*\{/;

export function getBiTextEn(value: BiText | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  return typeof value.en === 'string' ? value.en : '';
}

export function getBiTextHi(value: BiText | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return '';
  return typeof value.hi === 'string' ? value.hi : '';
}

export function isBiTextPlainString(value: BiText | null | undefined): boolean {
  return typeof value === 'string';
}

/**
 * Updates a `BiText` field while keeping plain strings compact when Hindi is empty.
 */
export function buildBiTextUpdate(
  prev: BiText | undefined,
  nextEn: string,
  nextHi: string
): BiText | undefined {
  const hasHi = nextHi.length > 0;
  if (!hasHi && (prev === undefined || typeof prev === 'string')) {
    return nextEn;
  }
  const out: { en?: string; hi?: string } = {};
  if (nextEn.length > 0) out.en = nextEn;
  if (hasHi) out.hi = nextHi;
  if (!out.en && !out.hi) return typeof prev === 'string' ? '' : { en: '', hi: '' };
  return out;
}

export function hasNonEmptyBiTextValue(value: unknown): boolean {
  if (typeof value === 'string') return value.trim().length > 0;
  if (isPlainObject(value)) {
    const en = typeof value.en === 'string' ? value.en.trim() : '';
    const hi = typeof value.hi === 'string' ? value.hi.trim() : '';
    return en.length > 0 || hi.length > 0;
  }
  return false;
}

function isBiTextValidShape(value: unknown): value is BiText {
  if (typeof value === 'string') return true;
  if (!isPlainObject(value)) return false;
  const enOk = value.en === undefined || typeof value.en === 'string';
  const hiOk = value.hi === undefined || typeof value.hi === 'string';
  return enOk && hiOk;
}

function cleanBiText(value: unknown): BiText | null {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }
  if (!isPlainObject(value)) return null;
  const en = typeof value.en === 'string' ? value.en.trim() : '';
  const hi = typeof value.hi === 'string' ? value.hi.trim() : '';
  if (!en && !hi) return null;
  if (en && !hi) return { en };
  if (!en && hi) return { hi };
  return { en, hi };
}

/**
 * Flags unsupported `\ce{...}` chemistry macros and raw HTML tags outside code spans.
 */
export function detectV4FormattingIssues(text: string): string[] {
  if (!text || (!text.includes('\\ce') && !text.includes('<'))) return [];
  const issues: string[] = [];
  const outsideCode = text
    .split(CODE_SEGMENT_RE)
    .filter((_, idx) => idx % 2 === 0)
    .join('\n');

  if (CHEM_CE_RE.test(outsideCode)) {
    issues.push('Avoid \\ce{...} (mhchem is unsupported in KaTeX); use $\\mathrm{...}$ with subscripts.');
  }
  if (RAW_HTML_TAG_RE.test(outsideCode)) {
    issues.push('Raw HTML tags are disabled; use Markdown or v4 tokens (==, ++, {{ok/bad/accent/box:...}}).');
  }
  return issues;
}

function collectBiTextFormattingWarnings(
  value: unknown,
  path: string,
  out: Set<string>
): void {
  if (typeof value === 'string') {
    for (const issue of detectV4FormattingIssues(value)) out.add(`${path}: ${issue}`);
  } else if (isPlainObject(value)) {
    if (typeof value.en === 'string') {
      for (const issue of detectV4FormattingIssues(value.en)) out.add(`${path}.en: ${issue}`);
    }
    if (typeof value.hi === 'string') {
      for (const issue of detectV4FormattingIssues(value.hi)) out.add(`${path}.hi: ${issue}`);
    }
  }
}

export function collectV4FormattingWarnings(
  explanation: ExplanationV4 | null | undefined,
  whyWrong?: OptionsWhyWrongV4 | null,
  stemBlocks?: StemBlock[] | null
): string[] {
  const warnings = new Set<string>();

  if (explanation && isPlainObject(explanation)) {
    collectBiTextFormattingWarnings(explanation.hook, 'hook', warnings);
    collectBiTextFormattingWarnings(explanation.trap, 'trap', warnings);
    collectBiTextFormattingWarnings(explanation.takeaway, 'takeaway', warnings);
    if (explanation.quick_check && isPlainObject(explanation.quick_check)) {
      collectBiTextFormattingWarnings(explanation.quick_check.q, 'quick_check.q', warnings);
      collectBiTextFormattingWarnings(explanation.quick_check.a, 'quick_check.a', warnings);
    }
    if (Array.isArray(explanation.blocks)) {
      explanation.blocks.forEach((block, idx) => {
        if (!block || typeof block !== 'object') return;
        const p = `blocks[${idx}]`;
        if ('title' in block) collectBiTextFormattingWarnings(block.title, `${p}.title`, warnings);
        switch (block.type) {
          case 'concept':
          case 'shortcut':
          case 'mnemonic':
            collectBiTextFormattingWarnings(block.text, `${p}.text`, warnings);
            break;
          case 'timeline':
            (block.items || []).forEach((it, j) => {
              collectBiTextFormattingWarnings(it?.when, `${p}.items[${j}].when`, warnings);
              collectBiTextFormattingWarnings(it?.what, `${p}.items[${j}].what`, warnings);
            });
            break;
          case 'flow':
            (block.nodes || []).forEach((n, j) =>
              collectBiTextFormattingWarnings(n, `${p}.nodes[${j}]`, warnings)
            );
            break;
          case 'table':
            (block.columns || []).forEach((c, j) =>
              collectBiTextFormattingWarnings(c, `${p}.columns[${j}]`, warnings)
            );
            (block.rows || []).forEach((r, rIdx) => {
              (r || []).forEach((cell, cIdx) =>
                collectBiTextFormattingWarnings(cell, `${p}.rows[${rIdx}][${cIdx}]`, warnings)
              );
            });
            break;
          case 'formula':
            if (typeof block.latex === 'string' && CHEM_CE_RE.test(block.latex)) {
              warnings.add(`${p}.latex: Avoid \\ce{...}; use $\\mathrm{...}$ instead.`);
            }
            collectBiTextFormattingWarnings(block.note, `${p}.note`, warnings);
            break;
          case 'steps':
            (block.items || []).forEach((it, j) =>
              collectBiTextFormattingWarnings(it, `${p}.items[${j}]`, warnings)
            );
            break;
          case 'rule':
            collectBiTextFormattingWarnings(block.text, `${p}.text`, warnings);
            if (typeof block.wrong === 'string') {
              collectBiTextFormattingWarnings(block.wrong, `${p}.wrong`, warnings);
            }
            if (typeof block.right === 'string') {
              collectBiTextFormattingWarnings(block.right, `${p}.right`, warnings);
            }
            (block.examples || []).forEach((ex, j) =>
              collectBiTextFormattingWarnings(ex, `${p}.examples[${j}]`, warnings)
            );
            break;
          case 'words':
            (block.items || []).forEach((it, j) => {
              collectBiTextFormattingWarnings(it?.meaning, `${p}.items[${j}].meaning`, warnings);
            });
            break;
          case 'image':
            collectBiTextFormattingWarnings(block.alt, `${p}.alt`, warnings);
            break;
          case 'code':
            // Intentionally skip code blocks (raw HTML tags/syntax are valid literal code).
            break;
          default:
            break;
        }
      });
    }
  }

  if (whyWrong && isPlainObject(whyWrong)) {
    for (const [slot, val] of Object.entries(whyWrong)) {
      collectBiTextFormattingWarnings(val, `options_why_wrong.${slot}`, warnings);
    }
  }

  if (Array.isArray(stemBlocks)) {
    stemBlocks.forEach((sb, idx) => {
      if (!sb || typeof sb !== 'object') return;
      const p = `stem_blocks[${idx}]`;
      if (sb.type === 'statements') {
        (sb.items || []).forEach((it, j) =>
          collectBiTextFormattingWarnings(it, `${p}.items[${j}]`, warnings)
        );
      } else if (sb.type === 'table') {
        (sb.columns || []).forEach((c, j) =>
          collectBiTextFormattingWarnings(c, `${p}.columns[${j}]`, warnings)
        );
        (sb.rows || []).forEach((r, rIdx) => {
          (r || []).forEach((cell, cIdx) =>
            collectBiTextFormattingWarnings(cell, `${p}.rows[${rIdx}][${cIdx}]`, warnings)
          );
        });
      } else if (sb.type === 'image') {
        collectBiTextFormattingWarnings(sb.alt, `${p}.alt`, warnings);
      }
    });
  }

  return Array.from(warnings);
}

/**
 * Creates a clean empty block template for any of the 12 v4 explanation block types.
 */
export function createDefaultExplanationBlock(type: ExplanationBlockType): ExplanationBlock {
  switch (type) {
    case 'concept':
      return { type: 'concept', title: { en: '', hi: '' }, text: { en: '', hi: '' } };
    case 'timeline':
      return {
        type: 'timeline',
        title: { en: '', hi: '' },
        items: [{ when: { en: '', hi: '' }, what: { en: '', hi: '' } }],
      };
    case 'flow':
      return {
        type: 'flow',
        title: { en: '', hi: '' },
        nodes: [{ en: '', hi: '' }, { en: '', hi: '' }],
      };
    case 'table':
      return {
        type: 'table',
        title: { en: '', hi: '' },
        columns: [{ en: '', hi: '' }, { en: '', hi: '' }],
        rows: [[{ en: '', hi: '' }, { en: '', hi: '' }]],
      };
    case 'formula':
      return { type: 'formula', title: { en: '', hi: '' }, latex: '', note: { en: '', hi: '' } };
    case 'steps':
      return { type: 'steps', title: { en: '', hi: '' }, items: [{ en: '', hi: '' }] };
    case 'shortcut':
      return { type: 'shortcut', title: { en: '', hi: '' }, text: { en: '', hi: '' } };
    case 'rule':
      return {
        type: 'rule',
        title: { en: '', hi: '' },
        text: { en: '', hi: '' },
        wrong: '',
        right: '',
        examples: [],
      };
    case 'words':
      return {
        type: 'words',
        title: { en: '', hi: '' },
        items: [{ word: '', meaning: { en: '', hi: '' }, synonyms: [], antonyms: [] }],
      };
    case 'mnemonic':
      return { type: 'mnemonic', title: { en: '', hi: '' }, text: { en: '', hi: '' } };
    case 'code':
      return { type: 'code', title: { en: '', hi: '' }, language: 'python', code: '' };
    case 'image':
      return { type: 'image', title: { en: '', hi: '' }, url: '', alt: { en: '', hi: '' } };
  }
}

/**
 * Bootstraps an editable v4 explanation from an existing legacy 5-key v3 explanation.
 */
export function createStarterExplanationV4(
  legacy?: Record<string, any> | null
): ExplanationV4 {
  const summary = typeof legacy?.summary === 'string' ? legacy.summary.trim() : '';
  const analysisCorrect =
    typeof legacy?.analysis_correct === 'string' ? legacy.analysis_correct.trim() : '';
  const conclusion = typeof legacy?.conclusion === 'string' ? legacy.conclusion.trim() : '';
  const fact = typeof legacy?.fact === 'string' ? legacy.fact.trim() : '';

  const blocks: ExplanationBlock[] = [];
  if (analysisCorrect) {
    blocks.push({ type: 'concept', title: { en: 'Core Concept' }, text: { en: analysisCorrect } });
  }
  if (fact) {
    blocks.push({ type: 'mnemonic', title: { en: 'Key Fact' }, text: { en: fact } });
  }
  if (blocks.length === 0) {
    blocks.push({ type: 'concept', title: { en: 'Core Concept', hi: '' }, text: { en: '', hi: '' } });
  }

  return {
    hook: { en: summary, hi: '' },
    blocks,
    ...(conclusion ? { takeaway: { en: conclusion } } : {}),
  };
}

export function detectHasLatexInText(text: string): boolean {
  if (!text) return false;
  return LATEX_TOKEN_RE.test(text);
}

export function detectQuestionHasLatex(parts: {
  question?: string | null;
  question_hi?: string | null;
  options?: string[] | null;
  options_hi?: string[] | null;
  explanationV4?: ExplanationV4 | null;
  stemBlocks?: StemBlock[] | null;
  optionsWhyWrong?: OptionsWhyWrongV4 | null;
}): boolean {
  const candidates: string[] = [
    parts.question ?? '',
    parts.question_hi ?? '',
    ...(parts.options ?? []),
    ...(parts.options_hi ?? []),
  ];
  if (Array.isArray(parts.explanationV4?.blocks)) {
    for (const block of parts.explanationV4!.blocks) {
      if (block?.type === 'formula' && typeof block.latex === 'string' && block.latex.trim()) {
        return true;
      }
    }
  }
  if (candidates.some((c) => detectHasLatexInText(c))) return true;
  if (parts.explanationV4 && detectHasLatexInText(JSON.stringify(parts.explanationV4))) return true;
  if (parts.stemBlocks && detectHasLatexInText(JSON.stringify(parts.stemBlocks))) return true;
  if (parts.optionsWhyWrong && detectHasLatexInText(JSON.stringify(parts.optionsWhyWrong))) return true;
  return false;
}

const isSafeBlockImageUrl = (url: string): boolean =>
  /^(https?:\/\/|\/(?!\/)|data:image\/(?!svg\+xml))/i.test(url.trim());

/**
 * Validates and cleans an `ExplanationV4` payload for safe DB persistence & JSON editing.
 * Rejects unknown block types, non-objects, and empty `{}` payloads so valid live v4 rows
 * are never silently overwritten with unrenderable data.
 */
export function sanitizeExplanationV4ForSave(input: unknown): {
  value: ExplanationV4 | null;
  errors: string[];
  warnings: string[];
} {
  if (input === null || input === undefined) {
    return { value: null, errors: [], warnings: [] };
  }
  if (!isPlainObject(input)) {
    return {
      value: null,
      errors: ['explanation_v4 must be a JSON object.'],
      warnings: [],
    };
  }

  const errors: string[] = [];
  const cleaned: ExplanationV4 = { blocks: [] };

  if (input.hook !== undefined && input.hook !== null) {
    if (!isBiTextValidShape(input.hook)) {
      errors.push('hook must be a string or { en?, hi? } object.');
    } else {
      const hookVal = cleanBiText(input.hook);
      if (hookVal) cleaned.hook = hookVal;
    }
  }

  if (input.blocks !== undefined && input.blocks !== null) {
    if (!Array.isArray(input.blocks)) {
      errors.push('blocks must be an array.');
    } else {
      const cleanBlocks: ExplanationBlock[] = [];
      input.blocks.forEach((rawBlock, idx) => {
        const label = `blocks[${idx}]`;
        if (!isPlainObject(rawBlock) || typeof rawBlock.type !== 'string') {
          errors.push(`${label} must be an object with a valid "type".`);
          return;
        }
        const type = rawBlock.type as ExplanationBlockType;
        if (!VALID_EXPLANATION_BLOCK_TYPES.has(type)) {
          errors.push(`${label}: unknown block type "${String(rawBlock.type)}".`);
          return;
        }
        let titleVal: BiText | null = null;
        if (rawBlock.title !== undefined && rawBlock.title !== null) {
          if (!isBiTextValidShape(rawBlock.title)) {
            errors.push(`${label}.title must be a string or { en?, hi? }.`);
            return;
          }
          titleVal = cleanBiText(rawBlock.title);
        }
        const withTitle = <T extends Record<string, any>>(obj: T): T =>
          titleVal ? { ...obj, title: titleVal } : obj;

        switch (type) {
          case 'concept':
          case 'shortcut':
          case 'mnemonic': {
            if (!isBiTextValidShape(rawBlock.text)) {
              errors.push(`${label}.text must be a string or { en?, hi? }.`);
              return;
            }
            const textVal = cleanBiText(rawBlock.text);
            if (!textVal) {
              errors.push(`${label} (${type}) requires non-empty text.`);
              return;
            }
            cleanBlocks.push(withTitle({ type, text: textVal }));
            break;
          }
          case 'timeline': {
            if (!Array.isArray(rawBlock.items) || rawBlock.items.length === 0) {
              errors.push(`${label} (timeline) requires at least 1 item.`);
              return;
            }
            const items: Array<{ when: BiText; what: BiText }> = [];
            rawBlock.items.forEach((it, j) => {
              if (!isPlainObject(it)) {
                errors.push(`${label}.items[${j}] must be an object.`);
                return;
              }
              if (it.when !== undefined && it.when !== null && !isBiTextValidShape(it.when)) {
                errors.push(`${label}.items[${j}].when must be a string or { en?, hi? }.`);
                return;
              }
              const when = isBiTextValidShape(it.when) ? cleanBiText(it.when) : null;
              const what = isBiTextValidShape(it.what) ? cleanBiText(it.what) : null;
              if (!when && !what) return;
              items.push({ when: when ?? '', what: what ?? '' });
            });
            if (items.length === 0) {
              errors.push(`${label} (timeline) has no non-empty entries.`);
              return;
            }
            cleanBlocks.push(withTitle({ type: 'timeline', items }));
            break;
          }
          case 'flow': {
            if (!Array.isArray(rawBlock.nodes)) {
              errors.push(`${label}.nodes must be an array.`);
              return;
            }
            const nodes = rawBlock.nodes
              .map((n) => (isBiTextValidShape(n) ? cleanBiText(n) : null))
              .filter((n): n is BiText => n !== null);
            if (nodes.length === 0) {
              errors.push(`${label} (flow) requires at least 1 non-empty node.`);
              return;
            }
            cleanBlocks.push(withTitle({ type: 'flow', nodes }));
            break;
          }
          case 'table': {
            const cols = Array.isArray(rawBlock.columns)
              ? rawBlock.columns
                  .map((c) => (isBiTextValidShape(c) ? cleanBiText(c) ?? '' : ''))
              : [];
            const rows = Array.isArray(rawBlock.rows)
              ? rawBlock.rows
                  .filter((r) => Array.isArray(r))
                  .map((r: unknown[]) =>
                    r.map((cell) => (isBiTextValidShape(cell) ? cleanBiText(cell) ?? '' : ''))
                  )
                  .filter((r) => r.some((cell) => hasNonEmptyBiTextValue(cell)))
              : [];
            if (!cols.some((c) => hasNonEmptyBiTextValue(c)) && rows.length === 0) {
              errors.push(`${label} (table) requires non-empty columns or rows.`);
              return;
            }
            cleanBlocks.push(withTitle({ type: 'table', columns: cols, rows }));
            break;
          }
          case 'formula': {
            const latex = typeof rawBlock.latex === 'string' ? rawBlock.latex.trim() : '';
            if (!latex) {
              errors.push(`${label} (formula) requires non-empty latex.`);
              return;
            }
            const note =
              rawBlock.note !== undefined && rawBlock.note !== null && isBiTextValidShape(rawBlock.note)
                ? cleanBiText(rawBlock.note)
                : null;
            cleanBlocks.push(
              withTitle({ type: 'formula', latex, ...(note ? { note } : {}) })
            );
            break;
          }
          case 'steps': {
            if (!Array.isArray(rawBlock.items)) {
              errors.push(`${label}.items must be an array.`);
              return;
            }
            const items = rawBlock.items
              .map((it) => (isBiTextValidShape(it) ? cleanBiText(it) : null))
              .filter((it): it is BiText => it !== null);
            if (items.length === 0) {
              errors.push(`${label} (steps) requires at least 1 non-empty step.`);
              return;
            }
            cleanBlocks.push(withTitle({ type: 'steps', items }));
            break;
          }
          case 'rule': {
            const textVal =
              rawBlock.text !== undefined && rawBlock.text !== null && isBiTextValidShape(rawBlock.text)
                ? cleanBiText(rawBlock.text)
                : null;
            const wrong = typeof rawBlock.wrong === 'string' ? rawBlock.wrong.trim() : '';
            const right = typeof rawBlock.right === 'string' ? rawBlock.right.trim() : '';
            const examples = Array.isArray(rawBlock.examples)
              ? rawBlock.examples
                  .map((ex) => (typeof ex === 'string' ? ex.trim() : ''))
                  .filter(Boolean)
              : [];
            if (!textVal && !wrong && !right && examples.length === 0) {
              errors.push(`${label} (rule) requires text, wrong/right example, or examples.`);
              return;
            }
            cleanBlocks.push(
              withTitle({
                type: 'rule',
                text: textVal ?? '',
                ...(wrong ? { wrong } : {}),
                ...(right ? { right } : {}),
                ...(examples.length > 0 ? { examples } : {}),
              })
            );
            break;
          }
          case 'words': {
            if (!Array.isArray(rawBlock.items) || rawBlock.items.length === 0) {
              errors.push(`${label} (words) requires at least 1 item.`);
              return;
            }
            const items: Array<{
              word: string;
              meaning: BiText;
              synonyms?: string[];
              antonyms?: string[];
            }> = [];
            rawBlock.items.forEach((it) => {
              if (!isPlainObject(it)) return;
              const word = typeof it.word === 'string' ? it.word.trim() : '';
              const meaning = isBiTextValidShape(it.meaning) ? cleanBiText(it.meaning) : null;
              if (!word && !meaning) return;
              const synonyms = Array.isArray(it.synonyms)
                ? it.synonyms.map((s) => String(s ?? '').trim()).filter(Boolean)
                : [];
              const antonyms = Array.isArray(it.antonyms)
                ? it.antonyms.map((s) => String(s ?? '').trim()).filter(Boolean)
                : [];
              items.push({
                word,
                meaning: meaning ?? '',
                ...(synonyms.length > 0 ? { synonyms } : {}),
                ...(antonyms.length > 0 ? { antonyms } : {}),
              });
            });
            if (items.length === 0) {
              errors.push(`${label} (words) has no non-empty word entries.`);
              return;
            }
            cleanBlocks.push(withTitle({ type: 'words', items }));
            break;
          }
          case 'code': {
            const language = typeof rawBlock.language === 'string' ? rawBlock.language.trim() || 'text' : 'text';
            const code = typeof rawBlock.code === 'string' ? rawBlock.code.replace(/\r\n/g, '\n').trim() : '';
            if (!code) {
              errors.push(`${label} (code) requires non-empty code.`);
              return;
            }
            cleanBlocks.push(withTitle({ type: 'code', language, code }));
            break;
          }
          case 'image': {
            const url = typeof rawBlock.url === 'string' ? rawBlock.url.trim() : '';
            if (!url || !isSafeBlockImageUrl(url)) {
              errors.push(`${label} (image) requires a safe https://, /, or non-SVG data:image/ URL.`);
              return;
            }
            const alt = isBiTextValidShape(rawBlock.alt) ? cleanBiText(rawBlock.alt) : null;
            cleanBlocks.push(withTitle({ type: 'image', url, alt: alt ?? '' }));
            break;
          }
        }
      });
      cleaned.blocks = cleanBlocks;
    }
  }

  if (input.trap !== undefined && input.trap !== null) {
    if (!isBiTextValidShape(input.trap)) {
      errors.push('trap must be a string or { en?, hi? } object.');
    } else {
      const trapVal = cleanBiText(input.trap);
      if (trapVal) cleaned.trap = trapVal;
    }
  }

  if (input.takeaway !== undefined && input.takeaway !== null) {
    if (!isBiTextValidShape(input.takeaway)) {
      errors.push('takeaway must be a string or { en?, hi? } object.');
    } else {
      const takeawayVal = cleanBiText(input.takeaway);
      if (takeawayVal) cleaned.takeaway = takeawayVal;
    }
  }

  if (input.quick_check !== undefined && input.quick_check !== null) {
    if (!isPlainObject(input.quick_check)) {
      errors.push('quick_check must be an object with { q, a }.');
    } else {
      const qVal = isBiTextValidShape(input.quick_check.q) ? cleanBiText(input.quick_check.q) : null;
      const aVal = isBiTextValidShape(input.quick_check.a) ? cleanBiText(input.quick_check.a) : null;
      if (qVal || aVal) {
        if (!qVal || !aVal) {
          errors.push('quick_check requires both question (q) and answer (a) when provided.');
        } else {
          cleaned.quick_check = { q: qVal, a: aVal };
        }
      }
    }
  }

  if (input.ncert_ref !== undefined) {
    if (input.ncert_ref === null) {
      cleaned.ncert_ref = null;
    } else if (typeof input.ncert_ref === 'string') {
      const trimmedRef = input.ncert_ref.trim();
      if (trimmedRef) cleaned.ncert_ref = trimmedRef;
    } else {
      errors.push('ncert_ref must be a string or null.');
    }
  }

  if (errors.length === 0 && !hasV4Explanation({ explanation_v4: cleaned })) {
    errors.push('explanation_v4 must include a non-empty hook or at least one valid block.');
  }

  const warnings = collectV4FormattingWarnings(cleaned);
  return {
    value: errors.length === 0 ? cleaned : null,
    errors,
    warnings,
  };
}

export function sanitizeOptionsWhyWrong(input: unknown): {
  value: OptionsWhyWrongV4 | null;
  errors: string[];
  warnings: string[];
} {
  if (input === null || input === undefined) {
    return { value: null, errors: [], warnings: [] };
  }
  if (!isPlainObject(input)) {
    return { value: null, errors: ['options_why_wrong must be an object keyed by a..f.'], warnings: [] };
  }
  const errors: string[] = [];
  const out: OptionsWhyWrongV4 = {};
  for (const [rawKey, rawVal] of Object.entries(input)) {
    const key = rawKey.trim().toLowerCase() as OptionIdV4;
    if (!VALID_OPTION_ID_SET.has(key)) {
      errors.push(`options_why_wrong has invalid option slot "${rawKey}" (allowed: a..f).`);
      continue;
    }
    if (rawVal === null || rawVal === undefined) continue;
    if (!isBiTextValidShape(rawVal)) {
      errors.push(`options_why_wrong.${key} must be a string or { en?, hi? }.`);
      continue;
    }
    const cleaned = cleanBiText(rawVal);
    if (cleaned) out[key] = cleaned;
  }
  const finalVal = Object.keys(out).length > 0 ? out : null;
  const warnings = collectV4FormattingWarnings(null, finalVal, null);
  return { value: errors.length === 0 ? finalVal : null, errors, warnings };
}

export function sanitizeStemBlocks(input: unknown): {
  value: StemBlock[] | null;
  errors: string[];
  warnings: string[];
} {
  if (input === null || input === undefined) {
    return { value: null, errors: [], warnings: [] };
  }
  if (!Array.isArray(input)) {
    return { value: null, errors: ['stem_blocks must be an array.'], warnings: [] };
  }
  const errors: string[] = [];
  const out: StemBlock[] = [];
  input.forEach((item, idx) => {
    const label = `stem_blocks[${idx}]`;
    if (!isPlainObject(item) || typeof item.type !== 'string') {
      errors.push(`${label} must be an object with type "statements" | "table" | "image".`);
      return;
    }
    if (item.type === 'statements') {
      if (!Array.isArray(item.items)) {
        errors.push(`${label}.items must be an array.`);
        return;
      }
      const items = item.items
        .map((it) => (isBiTextValidShape(it) ? cleanBiText(it) : null))
        .filter((it): it is BiText => it !== null);
      if (items.length === 0) {
        errors.push(`${label} (statements) requires at least 1 non-empty statement.`);
        return;
      }
      out.push({ type: 'statements', items });
    } else if (item.type === 'table') {
      if (!Array.isArray(item.columns) || !Array.isArray(item.rows)) {
        errors.push(`${label} (table) requires columns[] and rows[][].`);
        return;
      }
      const columns = item.columns.map((c) => (isBiTextValidShape(c) ? cleanBiText(c) ?? '' : ''));
      const rows = item.rows
        .filter((r) => Array.isArray(r))
        .map((r: unknown[]) =>
          r.map((cell) => (isBiTextValidShape(cell) ? cleanBiText(cell) ?? '' : ''))
        )
        .filter((r) => r.some((cell) => hasNonEmptyBiTextValue(cell)));
      if (!columns.some((c) => hasNonEmptyBiTextValue(c)) && rows.length === 0) {
        errors.push(`${label} (table) requires non-empty columns or rows.`);
        return;
      }
      out.push({ type: 'table', columns, rows });
    } else if (item.type === 'image') {
      const url = typeof item.url === 'string' ? item.url.trim() : '';
      if (!url || !isSafeBlockImageUrl(url)) {
        errors.push(`${label} (image) requires a safe https://, /, or non-SVG data:image/ URL.`);
        return;
      }
      const alt = isBiTextValidShape(item.alt) ? cleanBiText(item.alt) : null;
      out.push({ type: 'image', url, alt: alt ?? '' });
    } else {
      errors.push(`${label}: unknown stem_block type "${item.type}".`);
    }
  });
  const finalVal = out.length > 0 ? out : null;
  const warnings = collectV4FormattingWarnings(null, null, finalVal);
  return { value: errors.length === 0 ? finalVal : null, errors, warnings };
}

export function sanitizeRenderMeta(input: unknown): {
  value: RenderMetaV4 | null;
  errors: string[];
} {
  if (input === null || input === undefined) {
    return { value: null, errors: [] };
  }
  if (!isPlainObject(input)) {
    return { value: null, errors: ['render_meta must be an object { lang_mode, has_latex }.'] };
  }
  const langMode = typeof input.lang_mode === 'string' ? (input.lang_mode.trim().toUpperCase() as LangMode) : ('' as LangMode);
  if (!VALID_LANG_MODES.has(langMode)) {
    return { value: null, errors: ['render_meta.lang_mode must be "BI", "EN", or "HI".'] };
  }
  return {
    value: { lang_mode: langMode, has_latex: Boolean(input.has_latex) },
    errors: [],
  };
}

export function sanitizeAsOf(input: unknown): {
  value: string | null;
  errors: string[];
} {
  if (input === null || input === undefined) return { value: null, errors: [] };
  if (typeof input !== 'string') {
    return { value: null, errors: ['as_of must be a string (e.g. "2026-06" or "2026-06-15") or null.'] };
  }
  const trimmed = input.trim();
  return { value: trimmed || null, errors: [] };
}

export function remapOptionsWhyWrongOnEdit(
  prev: OptionsWhyWrongV4 | null,
  index: number,
  prevText: string,
  nextText: string
): { next: OptionsWhyWrongV4 | null; clearedSlot: string | null } {
  const slotId = String.fromCharCode(97 + index) as OptionIdV4;
  if (!prev || nextText.trim() === prevText.trim() || !prev[slotId]) {
    return { next: prev, clearedSlot: null };
  }
  const copy = { ...prev };
  delete copy[slotId];
  return {
    next: Object.keys(copy).length > 0 ? copy : null,
    clearedSlot: slotId.toUpperCase(),
  };
}

export function remapOptionsWhyWrongOnRemove(
  prev: OptionsWhyWrongV4 | null,
  totalLength: number,
  removeIndex: number
): { next: OptionsWhyWrongV4 | null; clearedSlot: string | null } {
  if (!prev) return { next: null, clearedSlot: null };
  const removedSlot = String.fromCharCode(97 + removeIndex) as OptionIdV4;
  const clearedSlot = prev[removedSlot] ? removedSlot.toUpperCase() : null;
  const remapped: OptionsWhyWrongV4 = {};
  for (let i = 0; i < totalLength; i++) {
    if (i === removeIndex) continue;
    const oldSlot = String.fromCharCode(97 + i) as OptionIdV4;
    const newIdx = i > removeIndex ? i - 1 : i;
    const newSlot = String.fromCharCode(97 + newIdx) as OptionIdV4;
    if (prev[oldSlot]) {
      remapped[newSlot] = prev[oldSlot];
    }
  }
  return {
    next: Object.keys(remapped).length > 0 ? remapped : null,
    clearedSlot,
  };
}

export function compactOptionsWhyWrong(
  whyWrong: OptionsWhyWrongV4 | null,
  keptPairs: ReadonlyArray<{ en: string; origIdx: number }>,
  origEnOptions?: ReadonlyArray<string>
): OptionsWhyWrongV4 | null {
  if (!whyWrong || typeof whyWrong !== 'object') return null;
  const out: OptionsWhyWrongV4 = {};
  for (let i = 0; i < keptPairs.length && i < 6; i++) {
    const { origIdx, en } = keptPairs[i];
    if (origEnOptions && (origEnOptions[origIdx] ?? '').trim() !== en.trim()) continue;
    const origSlot = String.fromCharCode(97 + origIdx) as OptionIdV4;
    const newSlot = String.fromCharCode(97 + i) as OptionIdV4;
    const cleaned = cleanBiText(whyWrong[origSlot]);
    if (cleaned) out[newSlot] = cleaned;
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function syncCorrectIdsFromOptions(
  cleanOptions: ReadonlyArray<string>,
  correctAnswer: string,
  officialKeyStatus: OfficialKeyStatus
): string[] {
  if (officialKeyStatus === 'DELETED_BY_BOARD') return [];
  const lowered = cleanOptions.map((o) => o.trim().toLowerCase());
  const raw = correctAnswer.trim();
  if (officialKeyStatus === 'MULTIPLE_ACCEPTED') {
    const colonIdx = raw.indexOf(':');
    const payloadText = colonIdx >= 0 ? raw.slice(colonIdx + 1) : raw;
    const tokens = payloadText
      .split('|')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    const ids: string[] = [];
    for (const tok of tokens) {
      const idx = lowered.indexOf(tok);
      if (idx >= 0 && idx < 6) {
        const cid = String.fromCharCode(97 + idx);
        if (!ids.includes(cid)) ids.push(cid);
      }
    }
    return ids;
  }
  const exactIdx = lowered.indexOf(raw.toLowerCase());
  return exactIdx >= 0 && exactIdx < 6 ? [String.fromCharCode(97 + exactIdx)] : [];
}

/**
 * Validates optional Hybrid v4 fields on import rows while keeping legacy v3 rows 100% backward compatible.
 */
export function validateV4ImportFields(row: Record<string, any>): {
  fields: Record<string, any>;
  errors: string[];
  warnings: string[];
  hasV4: boolean;
} {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fields: Record<string, any> = {};

  const hasExplicitV4Signal =
    row.schema_version !== undefined ||
    row.explanation_v4 !== undefined ||
    row.options_why_wrong !== undefined ||
    row.stem_blocks !== undefined ||
    row.render_meta !== undefined ||
    row.as_of !== undefined ||
    row.official_key_status !== undefined ||
    row.correct_ids !== undefined ||
    row.verified !== undefined;

  if (!hasExplicitV4Signal) {
    return { fields, errors, warnings, hasV4: false };
  }

  let schemaVersion: 1 | 4 | undefined;
  if (row.schema_version !== undefined && row.schema_version !== null) {
    const num = Number(row.schema_version);
    if (num !== 1 && num !== 4) {
      errors.push(`Invalid schema_version "${String(row.schema_version)}" (allowed: 1 or 4).`);
    } else {
      schemaVersion = num;
    }
  }

  if (row.explanation_v4 !== undefined) {
    const expRes = sanitizeExplanationV4ForSave(row.explanation_v4);
    errors.push(...expRes.errors);
    warnings.push(...expRes.warnings);
    if (expRes.errors.length === 0) {
      fields.explanation_v4 = expRes.value;
      if (expRes.value && schemaVersion === undefined) {
        schemaVersion = 4;
      }
    }
  }

  if (row.options_why_wrong !== undefined) {
    const whyRes = sanitizeOptionsWhyWrong(row.options_why_wrong);
    errors.push(...whyRes.errors);
    warnings.push(...whyRes.warnings);
    if (whyRes.errors.length === 0) {
      fields.options_why_wrong = whyRes.value;
    }
  }

  if (row.stem_blocks !== undefined) {
    const stemRes = sanitizeStemBlocks(row.stem_blocks);
    errors.push(...stemRes.errors);
    warnings.push(...stemRes.warnings);
    if (stemRes.errors.length === 0) {
      fields.stem_blocks = stemRes.value;
    }
  }

  if (row.render_meta !== undefined) {
    const rmRes = sanitizeRenderMeta(row.render_meta);
    errors.push(...rmRes.errors);
    if (rmRes.errors.length === 0) {
      fields.render_meta = rmRes.value;
    }
  }

  if (row.as_of !== undefined) {
    const asOfRes = sanitizeAsOf(row.as_of);
    errors.push(...asOfRes.errors);
    if (asOfRes.errors.length === 0) {
      fields.as_of = asOfRes.value;
    }
  }

  if (row.official_key_status !== undefined && row.official_key_status !== null) {
    const status = String(row.official_key_status).trim().toUpperCase() as OfficialKeyStatus;
    if (!VALID_KEY_STATUSES.has(status)) {
      errors.push(
        `Invalid official_key_status "${String(row.official_key_status)}" (allowed: STANDARD, MULTIPLE_ACCEPTED, DELETED_BY_BOARD).`
      );
    } else {
      fields.official_key_status = status;
    }
  }

  if (row.correct_ids !== undefined) {
    if (row.correct_ids === null) {
      fields.correct_ids = null;
    } else if (!Array.isArray(row.correct_ids)) {
      errors.push('correct_ids must be an array of lowercase option IDs ("a".."f").');
    } else {
      const normalizedIds = row.correct_ids.map((id: unknown) => String(id ?? '').trim().toLowerCase());
      const invalidId = normalizedIds.find((id) => !VALID_OPTION_ID_SET.has(id));
      if (invalidId !== undefined) {
        errors.push(`correct_ids contains invalid slot "${invalidId}" (allowed: a..f).`);
      } else {
        fields.correct_ids = Array.from(new Set(normalizedIds));
      }
    }
  }

  if (row.verified !== undefined) {
    if (typeof row.verified !== 'boolean') {
      errors.push('verified must be a boolean.');
    } else {
      fields.verified = row.verified;
    }
  }

  if (schemaVersion === 4 && !fields.explanation_v4) {
    warnings.push('schema_version is 4 but explanation_v4 is empty/missing; students will fall back to Legacy v3.');
  }

  if (schemaVersion !== undefined) {
    fields.schema_version = schemaVersion;
  }

  // Keep adapter normalizer referenced for runtime parity on clean objects
  if (errors.length === 0 && fields.explanation_v4) {
    const check = normalizeV4QuestionFields({ explanation_v4: fields.explanation_v4 });
    if (!check.explanation_v4) {
      warnings.push('explanation_v4 has no renderable hook or block recognized by student renderer.');
    }
  }

  if (errors.length === 0) {
    const langMode: LangMode =
      (fields.render_meta?.lang_mode as LangMode | undefined) ?? 'BI';
    warnings.push(
      ...collectV4BilingualWarnings(
        fields.explanation_v4 ?? null,
        fields.options_why_wrong ?? null,
        fields.stem_blocks ?? null,
        langMode
      )
    );
  }

  return {
    fields,
    errors,
    warnings,
    hasV4: Boolean(schemaVersion === 4 || fields.explanation_v4),
  };
}

const DEVANAGARI_CHAR_RE = /[\u0900-\u097F]/;
const LATIN_WORD_RE = /[A-Za-z]{3,}/;
const SHORT_ACRONYM_RE = /^[A-Z0-9_./+\-()]{1,12}$/;
const MARKUP_SCRUB_RE = /(\*\*|==|\+\+|\{\{[a-z]+:|\}\}|\$[^$]*\$|[`~])/g;

function checkBiTextBilingualWarning(
  value: unknown,
  path: string,
  out: string[]
): void {
  if (value === null || value === undefined) return;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return;
    const noMath = trimmed.replace(/\$[^$]*\$/g, '');
    const hasDev = DEVANAGARI_CHAR_RE.test(noMath);
    const hasLat = LATIN_WORD_RE.test(noMath);
    if (hasDev && hasLat) {
      out.push(`${path}: Mixed Hindi/English single string; prefer { en, hi }.`);
    } else if (hasDev && !/[A-Za-z]{2,}/.test(noMath)) {
      out.push(`${path}: Plain Hindi string missing English ({ en, hi }).`);
    } else if (!hasDev && hasLat) {
      const bare = trimmed.replace(MARKUP_SCRUB_RE, '').trim();
      if (!SHORT_ACRONYM_RE.test(bare)) {
        out.push(`${path}: Plain English prose missing Hindi translation ({ en, hi }).`);
      }
    }
    return;
  }
  if (!isPlainObject(value)) return;
  const en = typeof value.en === 'string' ? value.en.trim() : '';
  const hi = typeof value.hi === 'string' ? value.hi.trim() : '';
  if (!en && !hi) {
    out.push(`${path}: Empty bilingual object {}.`);
    return;
  }
  const enNoMath = en.replace(/\$[^$]*\$/g, '');
  const hiNoMath = hi.replace(/\$[^$]*\$/g, '');
  if (en && !hi && /[A-Za-z]{2,}/.test(enNoMath) && !DEVANAGARI_CHAR_RE.test(enNoMath)) {
    const bareEn = en.replace(MARKUP_SCRUB_RE, '').trim();
    if (!SHORT_ACRONYM_RE.test(bareEn)) {
      out.push(`${path}: Missing Hindi (hi) value.`);
    }
  } else if (en && !hi && DEVANAGARI_CHAR_RE.test(enNoMath)) {
    out.push(`${path}: Hindi text placed inside "en" with missing English.`);
  } else if (!en && hi) {
    out.push(`${path}: Missing English (en) value.`);
  } else if (en && DEVANAGARI_CHAR_RE.test(enNoMath) && !/[A-Za-z]/.test(enNoMath)) {
    out.push(`${path}: "en" contains Devanagari-only text.`);
  } else if (hi && !DEVANAGARI_CHAR_RE.test(hiNoMath) && LATIN_WORD_RE.test(hiNoMath)) {
    const bareHi = hi.replace(MARKUP_SCRUB_RE, '').replace(/\*/g, '').trim();
    const words = bareHi ? bareHi.split(/\s+/).length : 0;
    if (words >= 4 && !/^\*[^*]+\*$/.test(hi)) {
      out.push(`${path}: "hi" appears to contain untranslated English prose.`);
    }
  }
}

/**
 * Emits non-blocking bilingual completeness warnings for BI and EN questions.
 * - Skips HI-locked (Hindi subject) questions completely.
 * - Never warns on EN-locked stem_blocks (English stems/options must stay English-only).
 */
export function collectV4BilingualWarnings(
  explanation: ExplanationV4 | null | undefined,
  whyWrong?: OptionsWhyWrongV4 | null,
  stemBlocks?: StemBlock[] | null,
  langMode: LangMode = 'BI'
): string[] {
  if (langMode === 'HI') return [];
  const raw: string[] = [];

  if (explanation && isPlainObject(explanation)) {
    checkBiTextBilingualWarning(explanation.hook, 'hook', raw);
    checkBiTextBilingualWarning(explanation.trap, 'trap', raw);
    checkBiTextBilingualWarning(explanation.takeaway, 'takeaway', raw);
    if (explanation.quick_check && isPlainObject(explanation.quick_check)) {
      checkBiTextBilingualWarning(explanation.quick_check.q, 'quick_check.q', raw);
      checkBiTextBilingualWarning(explanation.quick_check.a, 'quick_check.a', raw);
    }
    if (Array.isArray(explanation.blocks)) {
      explanation.blocks.forEach((block, idx) => {
        if (!block || typeof block !== 'object') return;
        const p = `blocks[${idx}]`;
        if ('title' in block) checkBiTextBilingualWarning(block.title, `${p}.title`, raw);
        switch (block.type) {
          case 'concept':
          case 'shortcut':
          case 'mnemonic':
          case 'rule':
            checkBiTextBilingualWarning(block.text, `${p}.text`, raw);
            break;
          case 'timeline':
            (block.items || []).forEach((it, j) => {
              checkBiTextBilingualWarning(it?.when, `${p}.items[${j}].when`, raw);
              checkBiTextBilingualWarning(it?.what, `${p}.items[${j}].what`, raw);
            });
            break;
          case 'flow':
            (block.nodes || []).forEach((n, j) =>
              checkBiTextBilingualWarning(n, `${p}.nodes[${j}]`, raw)
            );
            break;
          case 'table':
            (block.columns || []).forEach((c, j) =>
              checkBiTextBilingualWarning(c, `${p}.columns[${j}]`, raw)
            );
            (block.rows || []).forEach((r, rIdx) => {
              (r || []).forEach((cell, cIdx) =>
                checkBiTextBilingualWarning(cell, `${p}.rows[${rIdx}][${cIdx}]`, raw)
              );
            });
            break;
          case 'formula':
            checkBiTextBilingualWarning(block.note, `${p}.note`, raw);
            break;
          case 'steps':
            (block.items || []).forEach((it, j) =>
              checkBiTextBilingualWarning(it, `${p}.items[${j}]`, raw)
            );
            break;
          case 'words':
            (block.items || []).forEach((it, j) => {
              checkBiTextBilingualWarning(it?.meaning, `${p}.items[${j}].meaning`, raw);
            });
            break;
          case 'image':
            checkBiTextBilingualWarning(block.alt, `${p}.alt`, raw);
            break;
          case 'code':
            break;
        }
      });
    }
  }

  if (whyWrong && isPlainObject(whyWrong)) {
    for (const [slot, val] of Object.entries(whyWrong)) {
      checkBiTextBilingualWarning(val, `options_why_wrong.${slot}`, raw);
    }
  }

  // Only audit stem_blocks for BI questions; EN-locked stems/tables must remain English-only.
  if (langMode === 'BI' && Array.isArray(stemBlocks)) {
    stemBlocks.forEach((sb, idx) => {
      if (!sb || typeof sb !== 'object') return;
      const p = `stem_blocks[${idx}]`;
      if (sb.type === 'statements') {
        (sb.items || []).forEach((it, j) =>
          checkBiTextBilingualWarning(it, `${p}.items[${j}]`, raw)
        );
      } else if (sb.type === 'table') {
        (sb.columns || []).forEach((c, j) =>
          checkBiTextBilingualWarning(c, `${p}.columns[${j}]`, raw)
        );
        (sb.rows || []).forEach((r, rIdx) => {
          (r || []).forEach((cell, cIdx) =>
            checkBiTextBilingualWarning(cell, `${p}.rows[${rIdx}][${cIdx}]`, raw)
          );
        });
      } else if (sb.type === 'image') {
        checkBiTextBilingualWarning(sb.alt, `${p}.alt`, raw);
      }
    });
  }

  if (raw.length <= 8) return raw;
  return [...raw.slice(0, 8), `(+${raw.length - 8} more bilingual warnings)`];
}
