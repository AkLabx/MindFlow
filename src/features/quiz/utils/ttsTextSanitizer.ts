import { stripHtml } from '../../../utils/html';
import { formatQuestionText } from './questionFormatter';

export type TtsLangCode = 'hi-IN' | 'en-IN';

const HTML_ENTITY_MAP: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': ' and ',
  '&lt;': ' less than ',
  '&gt;': ' greater than ',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&ndash;': ' to ',
  '&mdash;': ', ',
};

/**
 * Converts common LaTeX / math expressions into natural spoken words so
 * native TTS never reads raw backslashes or braces aloud.
 */
function convertMathToSpeech(input: string, lang: TtsLangCode): string {
  const isHindi = lang.startsWith('hi');
  let out = input;

  // Unwrap inline/block math delimiters ($...$, $$...$$, \(...\), \[...\])
  out = out
    .replace(/\$\$([\s\S]*?)\$\$/g, ' $1 ')
    .replace(/\$([^$\n]+?)\$/g, ' $1 ')
    .replace(/\\\(([\s\S]*?)\\\)/g, ' $1 ')
    .replace(/\\\[([\s\S]*?)\\\]/g, ' $1 ');

  // Fractions: \frac{a}{b} -> "a over b" / "a बटा b"
  out = out.replace(/\\d?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, (_, num, den) =>
    isHindi ? `${num} बटा ${den}` : `${num} over ${den}`
  );

  // Square roots: \sqrt{x} -> "square root of x" / "वर्गमूल x"
  out = out.replace(/\\sqrt\s*\{([^{}]+)\}/g, (_, inner) =>
    isHindi ? `वर्गमूल ${inner}` : `square root of ${inner}`
  );

  // Common LaTeX commands & operators
  out = out
    .replace(/\\times\b/g, isHindi ? ' गुणा ' : ' times ')
    .replace(/\\cdot\b/g, isHindi ? ' गुणा ' : ' times ')
    .replace(/\\div\b/g, isHindi ? ' भाग ' : ' divided by ')
    .replace(/\\pm\b/g, isHindi ? ' प्लस माइनस ' : ' plus or minus ')
    .replace(/\\leq?\b/g, isHindi ? ' से कम या बराबर ' : ' less than or equal to ')
    .replace(/\\geq?\b/g, isHindi ? ' से अधिक या बराबर ' : ' greater than or equal to ')
    .replace(/\\neq?\b/g, isHindi ? ' बराबर नहीं ' : ' not equal to ')
    .replace(/\\approx\b/g, isHindi ? ' लगभग ' : ' approximately ')
    .replace(/\\pi\b/g, isHindi ? ' पाई ' : ' pi ')
    .replace(/\\theta\b/g, isHindi ? ' थीटा ' : ' theta ')
    .replace(/\\alpha\b/g, isHindi ? ' अल्फा ' : ' alpha ')
    .replace(/\\beta\b/g, isHindi ? ' बीटा ' : ' beta ')
    .replace(/\\degree\b|\\circ\b|\^\s*\\circ/g, isHindi ? ' डिग्री ' : ' degrees ')
    .replace(/\^\s*\{?2\}?\b/g, isHindi ? ' वर्ग ' : ' squared ')
    .replace(/\^\s*\{?3\}?\b/g, isHindi ? ' घन ' : ' cubed ')
    .replace(/\^\s*\{([^}]+)\}/g, (_, exp) => (isHindi ? ` घात ${exp} ` : ` to the power of ${exp} `))
    .replace(/\\text\s*\{([^{}]+)\}/g, '$1')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[{}]/g, ' ');

  // Percent & unicode math operators
  out = out
    .replace(/%/g, isHindi ? ' प्रतिशत' : ' percent')
    .replace(/×/g, isHindi ? ' गुणा ' : ' times ')
    .replace(/÷/g, isHindi ? ' भाग ' : ' divided by ')
    .replace(/°/g, isHindi ? ' डिग्री' : ' degrees');

  return out;
}

/**
 * Strips HTML, Markdown formatting (bold/italics/headings/code/tables/links),
 * and LaTeX syntax from a quiz question string, returning clean, natural prose
 * suitable for Web Speech API / Android native TTS.
 */
export function prepareQuestionTextForTts(
  rawText?: string | null,
  lang: TtsLangCode = 'en-IN'
): string {
  if (!rawText) return '';

  // 1. Run OCR/list formatting first so "List 11" -> "List II" before speech
  let text = formatQuestionText(rawText);

  // 2. Replace <br> and block HTML tags with pauses before stripping tags
  text = text
    .replace(/<br\s*\/?>/gi, '. ')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '. ');
  text = stripHtml(text);

  // 3. Decode common HTML entities
  for (const [entity, replacement] of Object.entries(HTML_ENTITY_MAP)) {
    text = text.split(entity).join(replacement);
  }

  // 3b. Strip v4 inline semantic tokens BEFORE math-brace removal so `{{box:Term}}` never leaves `box:Term`
  text = text
    .replace(/\{\{(?:ok|bad|accent|box):([^{}\n]+)\}\}/g, '$1')
    .replace(/(?<!=)==(?!=)(?=\S)((?:(?!==)[^\n])*?\S)(?<!=)==(?!=)/g, '$1')
    .replace(/(?<![\w+])\+\+(?!\+)(?=\S)((?:(?!\+\+)[^\n])*?\S)(?<!\+)\+\+(?![\w+])/g, '$1');

  // 4. Convert LaTeX / math symbols to spoken phrases
  text = convertMathToSpeech(text, lang);

  // 5. Strip Markdown syntax cleanly while preserving readable text
  text = text
    // Markdown links/images: ![alt](url) or [label](url) -> label
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // Markdown table divider rows like | --- | :---: |
    .replace(/^\s*\|?[\s:-]+\|[\s|:-]*$/gm, ' ')
    // Table pipes -> natural pause
    .replace(/\|/g, ', ')
    // Fenced code blocks & inline code backticks
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    // Headings & blockquotes & list bullets
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    // Emphasis markers (**bold**, __bold__, *italic*, _italic_, ~~strike~~)
    .replace(/(\*\*|__|~~)/g, '')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?;:।]|$)/g, '$1$2')
    .replace(/(^|\s)_([^_\n]+)_(?=\s|[.,!?;:।]|$)/g, '$1$2')
    // Horizontal rules / repeated underscores (blanks in fill-in-the-blank)
    .replace(/_{3,}/g, lang.startsWith('hi') ? ' रिक्त स्थान ' : ' blank ')
    .replace(/[-=]{3,}/g, ' ');

  // 6. Convert newlines into clean sentence pauses and normalize whitespace
  text = text
    .replace(/\r?\n+/g, '. ')
    .replace(/\s*,\s*,+/g, ', ')
    .replace(/\.\s*\.+/g, '. ')
    .replace(/।\s*\.+/g, '। ')
    .replace(/\s+/g, ' ')
    .trim();

  return text;
}

/**
 * Splits long TTS strings into <= maxChars chunks along sentence boundaries
 * (Hindi purna viram `।`, periods, question/exclamation marks, or commas) so
 * Chrome / Android WebView `speechSynthesis` never truncates mid-question.
 */
export function chunkTtsText(text: string, maxChars = 180): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars) return [trimmed];

  // Split into sentence-like segments keeping trailing delimiters
  const rawSegments = trimmed.match(/[^।.?!\n]+[।.?!\n]*/g) ?? [trimmed];
  const chunks: string[] = [];
  let current = '';

  const flushCurrent = () => {
    const clean = current.trim();
    if (clean) chunks.push(clean);
    current = '';
  };

  for (const seg of rawSegments) {
    const cleanSeg = seg.trim();
    if (!cleanSeg) continue;

    if (cleanSeg.length > maxChars) {
      flushCurrent();
      // Break an overly long sentence on commas or word boundaries
      const words = cleanSeg.split(/\s+/);
      let part = '';
      for (const word of words) {
        if ((part + ' ' + word).trim().length > maxChars) {
          if (part.trim()) chunks.push(part.trim());
          part = word;
        } else {
          part = part ? `${part} ${word}` : word;
        }
      }
      if (part.trim()) chunks.push(part.trim());
      continue;
    }

    if ((current + ' ' + cleanSeg).trim().length > maxChars) {
      flushCurrent();
      current = cleanSeg;
    } else {
      current = current ? `${current} ${cleanSeg}` : cleanSeg;
    }
  }

  flushCurrent();
  return chunks;
}
