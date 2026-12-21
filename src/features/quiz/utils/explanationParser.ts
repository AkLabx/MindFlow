import { Explanation } from '../../../types/models';

/**
 * Canonical 5-key Explanation Structure (Pipeline v3.0 / `question_teacher_v1` v3).
 */
export const EXPLANATION_CANONICAL_KEYS = [
  'summary',
  'analysis_correct',
  'analysis_incorrect',
  'conclusion',
  'fact',
] as const;

export type ExplanationCanonicalKey = (typeof EXPLANATION_CANONICAL_KEYS)[number];
export type ExplanationLanguageMode = 'bilingual' | 'english' | 'hindi';

const DEVANAGARI_CHAR_REGEX = /[\u0900-\u097F]/;
const BILINGUAL_LRU_LIMIT = 250;
const bilingualSplitLru = new Map<string, string>();

function setBilingualLru(key: string, value: string): string {
  if (bilingualSplitLru.size >= BILINGUAL_LRU_LIMIT) {
    const oldest = bilingualSplitLru.keys().next().value;
    if (oldest !== undefined) bilingualSplitLru.delete(oldest);
  }
  bilingualSplitLru.set(key, value);
  return value;
}

/**
 * Normalizes any explanation payload into the canonical 5-key `Explanation` shape.
 * Safely unwraps stringified JSON or nested `{ explanation }` / `{ data }` wrappers,
 * and maps legacy `key_takeaway` to `conclusion` on read so older rows still display cleanly.
 */
export function parseExplanationPayload(raw: unknown): Explanation {
  if (!raw) return {};

  let value: unknown = raw;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return {};
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        value = JSON.parse(trimmed);
      } catch {
        return { summary: trimmed };
      }
    } else {
      return { summary: trimmed };
    }
  }

  if (Array.isArray(value)) {
    const joined = value
      .map((item) => (typeof item === 'string' ? item : JSON.stringify(item)))
      .join('\n\n')
      .trim();
    return joined ? { summary: joined } : {};
  }

  if (typeof value !== 'object' || value === null) {
    return {};
  }

  let obj = value as Record<string, unknown>;
  // Unwrap wrapper payloads from older ingestion scripts
  if (
    typeof obj.summary !== 'string' &&
    typeof obj.analysis_correct !== 'string' &&
    typeof obj.explanation === 'object' &&
    obj.explanation !== null
  ) {
    obj = obj.explanation as Record<string, unknown>;
  } else if (
    typeof obj.summary !== 'string' &&
    typeof obj.analysis_correct !== 'string' &&
    typeof obj.data === 'object' &&
    obj.data !== null
  ) {
    obj = obj.data as Record<string, unknown>;
  }

  const pickString = (candidate: unknown): string | undefined => {
    if (typeof candidate === 'string') {
      const t = candidate.trim();
      return t.length > 0 ? t : undefined;
    }
    return undefined;
  };

  const summary = pickString(obj.summary);
  const analysis_correct = pickString(obj.analysis_correct);
  const analysis_incorrect = pickString(obj.analysis_incorrect);
  const conclusion = pickString(obj.conclusion) ?? pickString(obj.key_takeaway);
  const fact = pickString(obj.fact);

  return {
    ...(summary ? { summary } : {}),
    ...(analysis_correct ? { analysis_correct } : {}),
    ...(analysis_incorrect ? { analysis_incorrect } : {}),
    ...(conclusion ? { conclusion } : {}),
    ...(fact ? { fact } : {}),
  };
}

/**
 * Validates that an explanation object strictly provides all 5 canonical v3.0 keys
 * with non-empty trimmed strings and does not contain forbidden legacy keys (`key_takeaway`).
 */
export function validateExplanation5Keys(raw: unknown): {
  valid: boolean;
  missingKeys: ExplanationCanonicalKey[];
  legacyKeys: string[];
  normalized: Required<Record<ExplanationCanonicalKey, string>>;
} {
  const parsedObj =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const legacyKeys: string[] = [];
  if ('key_takeaway' in parsedObj) legacyKeys.push('key_takeaway');

  const normalized = {
    summary: typeof parsedObj.summary === 'string' ? parsedObj.summary.trim() : '',
    analysis_correct:
      typeof parsedObj.analysis_correct === 'string' ? parsedObj.analysis_correct.trim() : '',
    analysis_incorrect:
      typeof parsedObj.analysis_incorrect === 'string' ? parsedObj.analysis_incorrect.trim() : '',
    conclusion: typeof parsedObj.conclusion === 'string' ? parsedObj.conclusion.trim() : '',
    fact: typeof parsedObj.fact === 'string' ? parsedObj.fact.trim() : '',
  };

  const missingKeys = EXPLANATION_CANONICAL_KEYS.filter((k) => !normalized[k]);

  return {
    valid: missingKeys.length === 0 && legacyKeys.length === 0,
    missingKeys,
    legacyKeys,
    normalized,
  };
}

/**
 * Strips inline/display math and URLs before counting Latin prose letters so LaTeX
 * commands like `\text{LCM}` or `\frac{ad - bc}{bc}` do not skew Hindi vs English detection.
 */
function stripMathAndUrls(line: string): string {
  return line
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$[^$\n]+\$/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ');
}

function isBilingualSlashLine(line: string): boolean {
  if (!line.includes(' / ')) return false;
  const parts = line.split(' / ');
  if (parts.length < 2) return false;
  const hasLatinSide = parts.some((p) => {
    const clean = stripMathAndUrls(p);
    return /[A-Za-z]/.test(clean) && !DEVANAGARI_CHAR_REGEX.test(clean);
  });
  const hasHindiSide = parts.some((p) => DEVANAGARI_CHAR_REGEX.test(p));
  return hasLatinSide && hasHindiSide;
}

/**
 * Determines whether a Markdown line is Hindi prose (even when it contains emojis,
 * LaTeX formulas, currency `₹`, numbers, or English exam acronyms like `LCM`, `BPSC`, `SSC`).
 */
function isHindiDominantLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (/^[-_*#|>\s]+$/.test(trimmed)) return false;
  if (!DEVANAGARI_CHAR_REGEX.test(trimmed)) return false;

  // English line that only carries parenthetical Devanagari glosses, e.g. `**Option D (उपर्युक्त...):** Incorrect`
  const withoutParenHindi = trimmed.replace(/\([^()]*[\u0900-\u097F]+[^()]*\)/g, '');
  if (!DEVANAGARI_CHAR_REGEX.test(withoutParenHindi)) {
    return false;
  }

  // Bilingual slash header, e.g. `**Interesting Fact / रोचक तथ्य**` -> keep the chosen side cleanly
  if (isBilingualSlashLine(trimmed)) {
    return false;
  }

  const proseOnly = stripMathAndUrls(withoutParenHindi);
  const devCount = (proseOnly.match(/[\u0900-\u097F]/g) || []).length;
  const latinCount = (proseOnly.match(/[A-Za-z]/g) || []).length;

  if (latinCount === 0) return true;
  if (devCount >= latinCount * 0.5) return true;
  if (devCount >= 6 && latinCount <= 16) return true;

  return false;
}

function stripHindiFromInlineLine(line: string): string {
  // Strip parenthetical Hindi annotations like `(अंग्रेजी शब्द)` or `(सही उत्तर: ...)` (along with preceding space)
  let cleaned = line.replace(/[ \t]*\([^()]*[\u0900-\u097F]+[^()]*\)/g, '');
  // Strip trailing slash-separated Hindi on bilingual headings like `**Meaning / अर्थ:**` -> `**Meaning:**`
  cleaned = cleaned.replace(/\s*\/\s*[\u0900-\u097F][\u0900-\u097F\s,।;-]*(?=:?\*\*|:|\s|$)/g, '');
  // Strip any remaining inline Devanagari runs while keeping spaces tidy
  cleaned = cleaned.replace(/[\u0900-\u097F]+[\u0900-\u097F\s।॥]*/g, '');
  return cleaned
    .replace(/\(\s*\)/g, '')
    .replace(/\*{4}/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trimEnd();
}

function extractHindiFromLine(line: string): string {
  const trimmed = line.trim();
  if (!trimmed) return '';
  if (/^---+$/.test(trimmed)) return '---';
  if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
    // Keep GFM Markdown tables intact so structural alignment never breaks
    return trimmed;
  }
  if (!DEVANAGARI_CHAR_REGEX.test(trimmed)) {
    return trimmed;
  }
  if (isHindiDominantLine(trimmed)) {
    return trimmed;
  }

  // If the line carries inline parenthetical Hindi e.g. `Term (हिंदी अर्थ)` keep parenthetical / Devanagari clauses
  const parenHindiMatches = trimmed.match(/\(([^()]*[\u0900-\u097F]+[^()]*)\)/g);
  if (parenHindiMatches && parenHindiMatches.length > 0 && /^[-*•\d.]/.test(trimmed)) {
    // Bullet line containing inline Hindi annotations — keep full bilingual context or clean Hindi segment
    const devanagariPart = trimmed.replace(/^[\s*>#-]+/, '');
    if (DEVANAGARI_CHAR_REGEX.test(devanagariPart)) {
      return trimmed;
    }
  }

  // Heading like `🤯 **Fascinating Fact / रोचक तथ्य**` -> `🤯 **रोचक तथ्य**`
  if (trimmed.includes(' / ')) {
    const parts = trimmed.split(' / ');
    const hindiSide = parts.find((p) => DEVANAGARI_CHAR_REGEX.test(p));
    if (hindiSide) {
      const prefix = parts[0].match(/^([^\p{L}\p{N}]*(?:#+\s*)?(?:\*\*)?)/u)?.[1] ?? '';
      const hasBold = parts[0].includes('**') && !hindiSide.includes('**');
      return `${prefix}${hindiSide.replace(/^\*+/, '')}${hasBold ? '**' : ''}`.trim();
    }
  }

  return trimmed;
}

function tidyMarkdownDividers(lines: string[]): string[] {
  const result: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^---+$/.test(trimmed)) {
      // Skip leading or consecutive horizontal dividers left after removing a language block
      const prevNonEmpty = [...result].reverse().find((item) => item.trim() !== '');
      if (!prevNonEmpty || /^---+$/.test(prevNonEmpty.trim())) continue;
      result.push('---');
      continue;
    }
    if (!trimmed) {
      if (result.length > 0 && result[result.length - 1] !== '') {
        result.push('');
      }
      continue;
    }
    result.push(line);
  }
  while (result.length > 0 && (result[result.length - 1] === '' || /^---+$/.test(result[result.length - 1].trim()))) {
    result.pop();
  }
  return result;
}

/**
 * Filters inline-bilingual Markdown explanation sections according to the active `languageMode`.
 * - `'bilingual'` returns trimmed Markdown verbatim (Teacher v3.0 default).
 * - `'english'` drops Hindi-dominant lines (even with emojis/LaTeX/acronyms), removes parenthetical
 *   Devanagari glosses, trims orphan `---` dividers, and preserves GFM tables & English formulas.
 * - `'hindi'` emphasizes Devanagari lines/clauses while preserving numeric/formula/table lines for readability.
 */
export function splitBilingualMarkdown(
  text: string | undefined | null,
  languageMode: ExplanationLanguageMode = 'bilingual'
): string {
  if (!text) return '';
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized || languageMode === 'bilingual') {
    return normalized;
  }

  const cacheKey = `${languageMode}:${normalized}`;
  const cached = bilingualSplitLru.get(cacheKey);
  if (cached !== undefined) {
    bilingualSplitLru.delete(cacheKey);
    bilingualSplitLru.set(cacheKey, cached);
    return cached;
  }

  if (!DEVANAGARI_CHAR_REGEX.test(normalized)) {
    return setBilingualLru(cacheKey, normalized);
  }

  const lines = normalized.split('\n');

  if (languageMode === 'english') {
    const out: string[] = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        out.push('');
        continue;
      }
      if (/^---+$/.test(trimmed)) {
        out.push('---');
        continue;
      }
      if (trimmed.startsWith('|')) {
        out.push(stripHindiFromInlineLine(line));
        continue;
      }
      if (trimmed.includes('सही उत्तर:') && !/[A-Za-z]{4,}/.test(trimmed.replace(/सही उत्तर/g, ''))) {
        continue;
      }
      if (isHindiDominantLine(trimmed)) {
        continue;
      }
      const englishLine = stripHindiFromInlineLine(line);
      if (englishLine.trim()) {
        out.push(englishLine);
      }
    }
    const tidied = tidyMarkdownDividers(out);
    return setBilingualLru(cacheKey, tidied.join('\n').replace(/\n{3,}/g, '\n\n').trim() || normalized);
  }

  // 'hindi' mode: keep Devanagari paragraphs, GFM tables, horizontal dividers, and display math blocks;
  // omit pure-English prose paragraphs when Hindi paragraphs are present in the payload.
  const paragraphs = normalized.split(/\n{2,}/);
  const hasAnyHindiParagraph = paragraphs.some((p) => DEVANAGARI_CHAR_REGEX.test(p));
  if (!hasAnyHindiParagraph) {
    return setBilingualLru(cacheKey, normalized);
  }

  const kept: string[] = [];
  for (const para of paragraphs) {
    const trimmedPara = para.trim();
    if (!trimmedPara) continue;
    if (/^---+$/.test(trimmedPara)) {
      if (kept.length > 0 && kept[kept.length - 1] !== '---') {
        kept.push('---');
      }
      continue;
    }
    // Preserve GFM tables & display math blocks intact
    if (trimmedPara.startsWith('|') || /^\$\$[\s\S]+\$\$$/.test(trimmedPara)) {
      kept.push(trimmedPara);
      continue;
    }
    if (DEVANAGARI_CHAR_REGEX.test(trimmedPara)) {
      const filteredLines = trimmedPara
        .split('\n')
        .map((line) => extractHindiFromLine(line))
        .filter((line, idx, arr) => {
          const t = line.trim();
          if (!t) return false;
          if (t.startsWith('|') || /^---+$/.test(t) || DEVANAGARI_CHAR_REGEX.test(t)) return true;
          // Inside a mixed paragraph, drop pure-English lines if another line has Devanagari
          return !arr.some((other, oIdx) => oIdx !== idx && DEVANAGARI_CHAR_REGEX.test(other));
        });
      if (filteredLines.length > 0) {
        kept.push(filteredLines.join('\n'));
      }
    }
  }

  // Strip trailing orphan divider
  while (kept.length > 0 && kept[kept.length - 1] === '---') {
    kept.pop();
  }

  return setBilingualLru(cacheKey, kept.join('\n\n').trim() || normalized);
}
