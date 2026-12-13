/**
 * Psychometric & Structural MCQ Quality Validator (Haladyna/Downing/Rodriguez + NBME).
 *
 * Designed as non-blocking advisory lint for historical PYQ imports (whose commission wording
 * is immutable) and high-signal quality gate for newly authored (`EXPERT`) items.
 */

export interface McqQualityAuditResult {
  errors: string[];
  warnings: string[];
  metrics: {
    evaluatedLength: boolean;
    longestOrTieCorrect: boolean;
    strictlyLongestCorrect: boolean;
    lengthRatioVsMaxDistractor: number | null;
    correctIndex: number;
  };
}

export interface DatasetOptionBalanceSummary {
  totalQuestions: number;
  evaluatedForLength: number;
  strictlyLongestCorrectCount: number;
  strictlyLongestCorrectRate: number;
  letterCounts: Record<string, number>;
  batchWarnings: string[];
}

const BOILERPLATE_OPTIONS = new Set([
  'more than one of the above',
  'none of the above',
  'उपर्युक्त में से एक से अधिक',
  'उपर्युक्त में से कोई नहीं',
  'above two',
  'all of the above',
]);

const STATEMENT_COMBO_REGEX =
  /^(?:only\s+[0-9ivx]+|(?:[0-9ivx]+(?:\s*,\s*[0-9ivx]+)*\s+and\s+[0-9ivx]+)(?:\s+only)?|[0-9ivx]+\s+only|neither\s+.+\s+nor\s+.+|both\s+.+\s+and\s+.+|[A-E]-\d+)/i;

const OPTION_PREFIX_REGEX = /^\s*(?:\([A-Ea-e1-5]\)|[A-Ea-e][\).]\s+|[1-5][\).]\s+|[•●▪]\s*)/;
const RAW_HTML_REGEX = /<\/?(?:b|br|span|div|p|i|strong|em|u|ul|ol|li|table|tr|td|th)\b[^>]*>/i;
const AN_ENDING_REGEX = /\ban(?:\s+_+|\s*\.{3,}|\s*$)/i;
const ABSOLUTES_REGEX =
  /\b(?:always|never|only|exclusively|strictly|solely|all\s+of\s+them|none\s+of\s+them|every\s+single|completely\s+impossible)\b|(?:हमेशा|कभी नहीं|सदैव|एकमात्र|पूर्णतः\s+असंभव|केवल\s+यही)/i;
const RANGE_REGEX = /^\s*(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\s*%?\s*$/;
const PURE_NUMBER_REGEX = /^\s*[-+]?\$?\d+(?:,\d{3})*(?:\.\d+)?%?\s*$/;
const UNBOLDED_NEG_EN_REGEX = /(?<!\*)\b(?:not|incorrect|except|false)\b(?!\*)/;
const UNBOLDED_NEG_HI_REGEX = /(?<!\*)(?:नहीं|असत्य|गलत)(?!\*)/;

const STEM_STOPWORDS = new Set([
  'which', 'what', 'where', 'when', 'whom', 'whose', 'following', 'statement',
  'statements', 'correctly', 'correct', 'incorrect', 'consider', 'regarding',
  'question', 'direction', 'passage', 'according', 'above', 'below', 'between',
  'among', 'through', 'during', 'within', 'without', 'because', 'therefore',
  'there', 'these', 'those', 'their', 'about', 'first', 'second', 'third',
  'india', 'indian', 'bihar', 'context', 'reference', 'select', 'answer',
]);

function isOfficialDeletedKey(correct: string): boolean {
  const lower = correct.toLowerCase();
  return (
    lower.includes('deleted') ||
    lower.includes('cancelled') ||
    lower.includes('dropped') ||
    lower.includes('विलोपित')
  );
}

/**
 * Evaluates structural option hygiene (errors) and psychometric quality cues (warnings).
 */
export function auditMcqQuality(
  input: {
    question?: string;
    question_hi?: string | null;
    options?: unknown;
    correct?: unknown;
    subject?: string | null;
  },
  _opts?: { source?: 'PYQ' | 'EXPERT' }
): McqQualityAuditResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const stem = typeof input.question === 'string' ? input.question.trim() : '';
  const stemHi = typeof input.question_hi === 'string' ? input.question_hi.trim() : '';
  const options = Array.isArray(input.options)
    ? input.options.filter((opt): opt is string => typeof opt === 'string')
    : [];
  const correct = typeof input.correct === 'string' ? input.correct : '';
  const subject = typeof input.subject === 'string' ? input.subject.trim() : '';

  let evaluatedLength = false;
  let longestOrTieCorrect = false;
  let strictlyLongestCorrect = false;
  let lengthRatioVsMaxDistractor: number | null = null;
  const correctIndex = correct ? options.indexOf(correct) : -1;

  if (options.length < 2) {
    return {
      errors,
      warnings,
      metrics: {
        evaluatedLength,
        longestOrTieCorrect,
        strictlyLongestCorrect,
        lengthRatioVsMaxDistractor,
        correctIndex,
      },
    };
  }

  const trimmed = options.map((opt) => opt.trim());
  if (trimmed.some((opt) => !opt)) {
    errors.push('Options contain an empty or whitespace-only entry.');
  }
  if (new Set(trimmed).size !== trimmed.length) {
    errors.push('Options must all be unique (duplicate options found).');
  }

  for (const opt of trimmed) {
    if (OPTION_PREFIX_REGEX.test(opt) && !/^[A-E]-\d+/.test(opt)) {
      warnings.push(`Option "${opt.slice(0, 32)}" retains a label prefix like "(A)" or "1)".`);
    }
    if (RAW_HTML_REGEX.test(opt)) {
      errors.push(`Option "${opt.slice(0, 32)}" contains raw HTML tags; use clean Markdown/KaTeX.`);
    }
  }

  if (stem && RAW_HTML_REGEX.test(stem)) {
    errors.push('Question stem contains raw HTML tags; use clean Markdown/KaTeX.');
  }

  if (correct && correctIndex === -1 && !isOfficialDeletedKey(correct)) {
    // Importer itself also emits the canonical correct-in-options error
    return {
      errors,
      warnings,
      metrics: {
        evaluatedLength,
        longestOrTieCorrect,
        strictlyLongestCorrect,
        lengthRatioVsMaxDistractor,
        correctIndex,
      },
    };
  }

  const contentOptions = trimmed.filter((opt) => !BOILERPLATE_OPTIONS.has(opt.toLowerCase()));
  const correctTrimmed = correct.trim();
  const distractors = contentOptions.filter((opt) => opt !== correctTrimmed);
  const isComboSet = contentOptions.some((opt) => STATEMENT_COMBO_REGEX.test(opt));

  if (correctTrimmed && contentOptions.includes(correctTrimmed) && distractors.length >= 1 && !isComboSet) {
    evaluatedLength = true;
    const clen = correctTrimmed.length;
    const dlens = distractors.map((d) => d.length);
    const maxD = Math.max(...dlens);
    const avgD = dlens.reduce((a, b) => a + b, 0) / dlens.length;
    lengthRatioVsMaxDistractor = Number((clen / Math.max(1, maxD)).toFixed(2));
    longestOrTieCorrect = clen >= maxD;
    strictlyLongestCorrect = clen > maxD;

    if (clen >= 22 && clen / Math.max(1, maxD) >= 1.45 && clen - maxD >= 12) {
      warnings.push(
        `Longest-option bias risk: correct answer (${clen} chars) is much longer than distractors (max ${maxD}, avg ${avgD.toFixed(0)} chars).`
      );
    }

    const endDots = contentOptions.map((opt) => opt.endsWith('.'));
    if (endDots.some(Boolean) && !endDots.every(Boolean)) {
      warnings.push('Parallel punctuation mismatch: some options end with a period while others do not.');
    }

    if (stem && AN_ENDING_REGEX.test(stem)) {
      const vowelStarts = contentOptions.filter((opt) => /^[aeiou]/i.test(opt)).length;
      if (vowelStarts === 1) {
        warnings.push('Grammatical "an" cue in stem matches only one vowel-initial option.');
      }
    }

    const corrAbsolute = ABSOLUTES_REGEX.test(correctTrimmed);
    const distAbsoluteCount = distractors.filter((d) => ABSOLUTES_REGEX.test(d)).length;
    if (!corrAbsolute && distAbsoluteCount >= 2) {
      warnings.push(
        `Asymmetric absolute-term cue: ${distAbsoluteCount} distractors use absolute qualifiers (only/always/never/etc.) absent from the key.`
      );
    }

    if (stem && subject !== 'English' && subject !== 'Hindi') {
      const stemTokens = new Set(
        (stem.toLowerCase().match(/[a-z]{6,}/g) || []).filter((t) => !STEM_STOPWORDS.has(t))
      );
      const corrTokens = new Set(correctTrimmed.toLowerCase().match(/[a-z]{6,}/g) || []);
      const distTokens = new Set(distractors.flatMap((d) => d.toLowerCase().match(/[a-z]{6,}/g) || []));
      const echoed = [...stemTokens].filter((t) => corrTokens.has(t) && !distTokens.has(t));
      if (echoed.length > 0) {
        warnings.push(
          `Clang association risk: stem keyword(s) "${echoed.slice(0, 3).join(', ')}" repeated only in correct option.`
        );
      }
    }

    const parsedRanges = contentOptions
      .map((opt) => {
        const match = opt.match(RANGE_REGEX);
        if (!match) return null;
        const a = parseFloat(match[1]);
        const b = parseFloat(match[2]);
        return { lo: Math.min(a, b), hi: Math.max(a, b), raw: opt };
      })
      .filter((x): x is { lo: number; hi: number; raw: string } => x !== null)
      .sort((a, b) => a.lo - b.lo);
    for (let i = 0; i < parsedRanges.length - 1; i++) {
      if (parsedRanges[i].hi > parsedRanges[i + 1].lo) {
        warnings.push(
          `Overlapping numeric ranges in options: "${parsedRanges[i].raw}" vs "${parsedRanges[i + 1].raw}".`
        );
      }
    }

    if (contentOptions.every((opt) => PURE_NUMBER_REGEX.test(opt))) {
      const nums = contentOptions.map((opt) => parseFloat(opt.replace(/[$,%\s]/g, '')));
      const asc = [...nums].sort((a, b) => a - b);
      const desc = [...nums].sort((a, b) => b - a);
      const isAsc = nums.every((v, i) => v === asc[i]);
      const isDesc = nums.every((v, i) => v === desc[i]);
      if (!isAsc && !isDesc) {
        warnings.push('Purely numeric options are not sorted ascending or descending.');
      }
    }
  }

  if (stem) {
    const tail = stem.split('\n').pop() || stem;
    if (UNBOLDED_NEG_EN_REGEX.test(tail) && !/\*\*(?:NOT|INCORRECT|EXCEPT|FALSE)\*\*/.test(stem)) {
      warnings.push('Negative stem cue ("not/incorrect/except") should be bold/capitalized as **NOT** / **EXCEPT**.');
    }
  }
  if (stemHi) {
    const tailHi = stemHi.split('\n').pop() || stemHi;
    if (UNBOLDED_NEG_HI_REGEX.test(tailHi) && !/\*\*(?:नहीं|असत्य|गलत)\*\*/.test(stemHi)) {
      warnings.push('Hindi negative stem cue ("नहीं/असत्य") should be bolded as **नहीं** / **असत्य**.');
    }
  }

  return {
    errors,
    warnings,
    metrics: {
      evaluatedLength,
      longestOrTieCorrect,
      strictlyLongestCorrect,
      lengthRatioVsMaxDistractor,
      correctIndex,
    },
  };
}

/**
 * Summarizes batch-level option-length skew and key slot distribution (Haladyna Rules 24 & 28).
 */
export function summarizeDatasetOptionBalance(
  audits: readonly McqQualityAuditResult[]
): DatasetOptionBalanceSummary {
  const letterCounts: Record<string, number> = {};
  let evaluatedForLength = 0;
  let strictlyLongestCorrectCount = 0;

  for (const audit of audits) {
    if (audit.metrics.evaluatedLength) {
      evaluatedForLength += 1;
      if (audit.metrics.strictlyLongestCorrect) {
        strictlyLongestCorrectCount += 1;
      }
    }
    if (audit.metrics.correctIndex >= 0 && audit.metrics.correctIndex < 26) {
      const letter = String.fromCharCode(65 + audit.metrics.correctIndex);
      letterCounts[letter] = (letterCounts[letter] || 0) + 1;
    }
  }

  const batchWarnings: string[] = [];
  const strictlyLongestCorrectRate =
    evaluatedForLength > 0 ? strictlyLongestCorrectCount / evaluatedForLength : 0;

  if (evaluatedForLength >= 5 && strictlyLongestCorrectRate > 0.45) {
    batchWarnings.push(
      `Batch option-length skew: correct option is strictly longest in ${strictlyLongestCorrectCount}/${evaluatedForLength} (${(strictlyLongestCorrectRate * 100).toFixed(0)}%) items (>45% threshold).`
    );
  }

  const totalKeyed = Object.values(letterCounts).reduce((a, b) => a + b, 0);
  if (totalKeyed >= 10) {
    for (const [letter, cnt] of Object.entries(letterCounts)) {
      if (cnt / totalKeyed > 0.45) {
        batchWarnings.push(
          `Batch slot skew: option slot "${letter}" holds ${cnt}/${totalKeyed} (${((cnt / totalKeyed) * 100).toFixed(0)}%) of correct keys.`
        );
      }
    }
  }

  return {
    totalQuestions: audits.length,
    evaluatedForLength,
    strictlyLongestCorrectCount,
    strictlyLongestCorrectRate,
    letterCounts,
    batchWarnings,
  };
}
