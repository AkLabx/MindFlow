import { stripLanguageTrackStemPrefix } from '@/features/mock-tests/utils/testBlueprint';

export interface ParsedPassageQuestion {
    directionText: string | null;
    passageText: string;
    questionStem: string;
    passageWordCount: number;
    passageKey: string;
}

const DEVANAGARI_CHAR_REGEX = /[\u0900-\u097F]/;

const DIRECTION_PREFIX_REGEX = /^(?:\*\*)?Directions?:(?:\*\*)?\s*/i;
const QUESTION_MARKER_REGEX = /^(?:\*\*)?Question:(?:\*\*)?\s*(.*)$/i;
const LAZY_CONTINUATION_STOP_REGEX =
    /^(?:\*\*)?(?:Questions?|प्रश्न|Directions?|निर्देश|Statements?\s*(?:I|II|III|IV|V|\d+)?|कथन\s*(?:I|II|III|IV|V|\d+)?|Assertion(?:\s*\(?A\)?)?|अभिकथन(?:\s*\(?A\)?)?|Reason(?:\s*\(?R\)?)?|कारण(?:\s*\(?R\)?)?)\s*:(?:\*\*)?|^(?:[-*+]|\d+[.)]|[IVX]+\.)\s+|^(?:#{1,6}\s|---|===|\*\*\*|```)/i;
const DIRECTION_HINT_REGEX =
    /(?:^|\b)(?:directions?|read the (?:passage|following|extract|poem)|निम्नलिखित\s+(?:गद्यांश|अवतरण|काव्यांश)|निर्देश)/i;

function computeFnv1aKey(input: string, wordCount: number): string {
    let hash = 0x811c9dc5;
    for (let i = 0; i < input.length; i += 1) {
        hash ^= input.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return `p-${(hash >>> 0).toString(36)}-${wordCount}`;
}

/**
 * Checks whether a question explanation payload (flat v3 `explanation` or nested v4
 * `explanation_v4` / `options_why_wrong`) contains any Devanagari (Hindi) script,
 * so English passages with Hindi/bilingual explanations expose the language switcher cleanly.
 */
export function hasDevanagariInExplanation(explanation: unknown, depth = 0): boolean {
    if (!explanation || depth > 6) return false;
    if (typeof explanation === 'string') {
        return DEVANAGARI_CHAR_REGEX.test(explanation);
    }
    if (Array.isArray(explanation)) {
        for (const item of explanation) {
            if (hasDevanagariInExplanation(item, depth + 1)) {
                return true;
            }
        }
        return false;
    }
    if (typeof explanation === 'object') {
        for (const value of Object.values(explanation as Record<string, unknown>)) {
            if (hasDevanagariInExplanation(value, depth + 1)) {
                return true;
            }
        }
    }
    return false;
}

/**
 * Parses passage-based Reading Comprehension MCQs (BPSC TRE English & Hindi formats).
 *
 * Supported formats:
 * - Format A: `**Direction:** ... \n\n> passage...\n\n**Question:** stem`
 * - Format B: `Direction: ... \n\n> passage...\n\nQuestion: stem`
 * - Format C: Leading blockquote passage + explicit Question marker or Direction-hinted long blockquote
 *
 * Also handles CommonMark lazy blockquote continuations (non-empty lines immediately
 * following a `>` line without an intervening blank line) so a missing `>` prefix mid-passage
 * never spills paragraphs into the question stem.
 *
 * Safely rejects non-passage stems such as math inequality expressions (`k>0`) or
 * trailing quoted snippets inside regular stems (like `**Question:** ...\n\n> quote`).
 */
export function parsePassageQuestion(rawQuestion?: string | null): ParsedPassageQuestion | null {
    if (!rawQuestion || typeof rawQuestion !== 'string') return null;

    const cleaned = stripLanguageTrackStemPrefix(rawQuestion.replace(/\r\n/g, '\n')).trim();
    if (!cleaned || !cleaned.includes('>')) return null;

    const lines = cleaned.split('\n');

    // Locate the opening blockquote line (only allow optional direction/instruction lines above it)
    let quoteStartIdx = -1;
    const preQuoteLines: string[] = [];

    for (let i = 0; i < lines.length; i += 1) {
        const line = lines[i];
        if (/^\s*>/.test(line)) {
            quoteStartIdx = i;
            break;
        }
        if (line.trim().length > 0) {
            preQuoteLines.push(line.trim());
        }
    }

    if (quoteStartIdx === -1) return null;

    const rawDirection = preQuoteLines.join(' ').trim();
    const hasDirectionHeader = rawDirection.length > 0 && DIRECTION_HINT_REGEX.test(rawDirection);

    // If there is substantial prose before the blockquote that is NOT a direction header,
    // treat any blockquote later in the text as an inline quote rather than a leading passage.
    if (preQuoteLines.length > 0 && !hasDirectionHeader) {
        return null;
    }
    if (preQuoteLines.length > 4) {
        return null;
    }

    // Collect the passage blockquote block; allow blank bridge lines only if the next line continues '>'
    // and accept CommonMark lazy continuation lines immediately following a non-empty quoted/lazy line.
    let quoteEndIdx = quoteStartIdx;
    let canLazyContinue = false;
    const passageLines: string[] = [];

    for (let i = quoteStartIdx; i < lines.length; i += 1) {
        const line = lines[i];
        const trimmed = line.trim();
        if (/^\s*>/.test(line)) {
            const stripped = line.replace(/^\s*>[ \t]?/, '');
            passageLines.push(stripped);
            quoteEndIdx = i;
            canLazyContinue = stripped.trim().length > 0;
            continue;
        }
        if (
            trimmed === '' &&
            i + 1 < lines.length &&
            /^\s*>/.test(lines[i + 1]) &&
            !QUESTION_MARKER_REGEX.test(lines[i + 1].trim())
        ) {
            passageLines.push('');
            quoteEndIdx = i;
            canLazyContinue = false;
            continue;
        }
        if (
            canLazyContinue &&
            trimmed !== '' &&
            !QUESTION_MARKER_REGEX.test(trimmed) &&
            !LAZY_CONTINUATION_STOP_REGEX.test(trimmed)
        ) {
            passageLines.push(trimmed);
            quoteEndIdx = i;
            continue;
        }
        break;
    }

    const passageText = passageLines
        .join('\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    if (!passageText) return null;

    // Collect remainder after the passage blockquote
    const tailLines = lines.slice(quoteEndIdx + 1);
    while (tailLines.length > 0 && tailLines[0].trim() === '') {
        tailLines.shift();
    }
    if (tailLines.length === 0) return null;

    const firstTailTrimmed = tailLines[0].trim();
    const markerMatch = firstTailTrimmed.match(QUESTION_MARKER_REGEX);
    const hasExplicitQuestionMarker = Boolean(markerMatch);

    let questionStem = '';
    if (markerMatch) {
        const remainingTail = [markerMatch[1] ?? '', ...tailLines.slice(1)];
        questionStem = remainingTail.join('\n').trim();
    } else {
        // Without an explicit "Question:" marker, require a Direction header + substantial passage length
        // so short single-line proverbs or inline quotes are never misclassified as RC passages.
        if (!hasDirectionHeader || passageText.length < 180) {
            return null;
        }
        questionStem = tailLines.join('\n').trim();
    }

    if (!questionStem) return null;
    if (!hasExplicitQuestionMarker && passageText.length < 120) return null;
    if (hasExplicitQuestionMarker && !hasDirectionHeader && passageText.length < 80) return null;

    const cleanDirection = rawDirection.replace(DIRECTION_PREFIX_REGEX, '').trim();
    const normalizedForHash = passageText.replace(/\s+/g, ' ').trim();
    const passageWordCount = normalizedForHash.split(/\s+/).filter(Boolean).length;

    return {
        directionText: cleanDirection || null,
        passageText,
        questionStem,
        passageWordCount,
        passageKey: computeFnv1aKey(normalizedForHash, passageWordCount),
    };
}
