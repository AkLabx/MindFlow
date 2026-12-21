/**
 * Question Text Formatter & Sanitizer
 *
 * Performs proactive cleanup of question strings to ensure clean, legible rendering in Quiz UI:
 * 1. Corrects OCR-generated Roman numeral artifacts (e.g., 'List 11' -> 'List II', 'List 111' -> 'List III').
 * 2. Cleans up common option OCR typos (e.g., 'D-l' -> 'D-1').
 * 3. Injects clear line breaks for squashed Assertion-Reason, Statement I/II, and Match-List items.
 */

export function formatQuestionText(text?: string | null): string {
    if (!text) return '';

    let formatted = text;

    // 1. Correct OCR Roman numeral confusions for lists & columns
    formatted = formatted
        .replace(/\bList\s+11\b/gi, 'List II')
        .replace(/\bList\s+111\b/gi, 'List III')
        .replace(/\bList-11\b/gi, 'List-II')
        .replace(/\bList-111\b/gi, 'List-III')
        .replace(/\bColumn\s+11\b/gi, 'Column II')
        .replace(/\bColumn\s+111\b/gi, 'Column III')
        .replace(/\bसूची\s+11\b/gi, 'सूची II')
        .replace(/\bसूची\s+111\b/gi, 'सूची III')
        .replace(/\bसूची-11\b/gi, 'सूची-II')
        .replace(/\bसूची-111\b/gi, 'सूची-III');

    // 2. If the text contains structured exam sections squashed on a single line, inject clear paragraph breaks
    if (!formatted.includes('|') && !formatted.includes('\n')) {
        // Assertion-Reason & Statement I/II formatting (English & Hindi)
        formatted = formatted
            .replace(/\s+(Assertion\s*\(?A\)?\s*:)/gi, '\n\n**$1**')
            .replace(/\s+(Reason\s*\(?R\)?\s*:)/gi, '\n\n**$1**')
            .replace(/\s+(Statement\s+(?:I|II|III|IV|1|2|3|4)\s*:)/gi, '\n\n**$1**')
            .replace(/\s+(अभिकथन\s*\(?A\)?\s*:)/g, '\n\n**$1**')
            .replace(/\s+(कथन\s*(?:\(?A\)?|I|II|III|1|2|3)?\s*:)/g, '\n\n**$1**')
            .replace(/\s+(कारण\s*\(?R\)?\s*:)/g, '\n\n**$1**')
            // Break List I / List II into clear sections if flattened
            .replace(/\s+(List\s+[I|1|II|2|A|B])/gi, '\n\n$1')
            .replace(/\s+(Column\s+[I|1|II|2|A|B])/gi, '\n\n$1')
            .replace(/\s+(सूची\s+[I|1|II|2|A|B])/gi, '\n\n$1')
            .replace(/\s+(कॉलम\s+[I|1|II|2|A|B])/gi, '\n\n$1')
            .replace(/\s+([I|V|X]+\.\s+[A-Za-z0-9])/g, '\n- $1')
            .replace(/\s+([1-9]\.\s+[A-Za-z0-9])/g, '\n- $1');
    }

    return formatted;
}

/**
 * Sanitizes option text, fixing common OCR digit/letter mixups.
 */
export function formatOptionText(option?: string | null): string {
    if (!option) return '';

    return option
        .replace(/([A-Da-d])-l\b/g, '$1-1') // Replace letter l with digit 1 in code matching (e.g. D-l -> D-1)
        // Only normalize OCR Roman-numeral prefixes in list-matching codes (e.g. "11-a", "1-b, 2-a"),
        // never corrupt pure numeric ranges/expressions like "1-4" or "$1-x$".
        .replace(/(^|[\s,])11-([a-zA-Z])/g, '$1II-$2')
        .replace(/(^|[\s,])111-([a-zA-Z])/g, '$1III-$2')
        .replace(/(^|[\s,])1-([a-zA-Z])/g, '$1I-$2')
        .trim();
}
