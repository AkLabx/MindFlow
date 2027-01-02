/**
 * Pure, deterministic bilingual (English, Hinglish & Hindi Devanagari) voice-end
 * command detector shared across Live Viva, Talk to Mindy, and Ask Live Doubt.
 *
 * Designed for high precision: explicitly triggers on clear call-disconnect or
 * farewell utterances while blocking false positives from normal competitive-exam
 * speech (e.g., "British rule ka end 1858 mein hua", "Narmada bandh", "Option B").
 */

export interface VoiceEndDetectionResult {
    matched: boolean;
    confidence: 'high' | 'medium' | 'none';
    matchedPhrase: string | null;
}

export const VOICE_END_PHRASES_CATALOG = {
    english: [
        'disconnect the call',
        'disconnect call',
        'end the call',
        'end call',
        'cut the call',
        'hang up',
        'close the call',
        'stop the call',
        'end this session',
        'end the viva',
        'stop the viva',
        'i am going, bye',
        "i'm going, bye",
        'i have to go',
        'gotta go',
        'leaving now',
        'bye',
        'bye bye',
        'goodbye',
        'good bye',
        'see you later',
        'see you soon',
        'talk to you later',
        'catch you later',
        'please bye',
        'ok bye',
        'thanks bye',
    ],
    hinglish: [
        'call kaat do',
        'call kat do',
        'call band karo',
        'call band kar do',
        'call disconnect karo',
        'call disconnect kar do',
        'call end karo',
        'call end kar do',
        'disconnect karo',
        'disconnect kar do',
        'viva band karo',
        'viva end karo',
        'quiz band karo',
        'ab main ja raha hoon',
        'ab main ja rahi hoon',
        'main ja raha hoon',
        'main ja rahi hoon',
        'chalta hoon',
        'chalti hoon',
        'baad mein baat karte hain',
        'phir milte hain',
        'alvida',
        'theek hai bye',
        'chalo bye',
    ],
    hindi: [
        'बाय',
        'बाय बाय',
        'गुडबाय',
        'गुड बाय',
        'अलविदा',
        'कॉल काट दो',
        'कॉल बंद करो',
        'कॉल बंद कर दो',
        'कॉल डिस्कनेक्ट करो',
        'डिस्कनेक्ट कर दो',
        'कॉल एंड करो',
        'अब मैं जा रहा हूँ',
        'अब मैं जा रही हूँ',
        'मैं जा रहा हूँ',
        'मैं जा रही हूँ',
        'चलता हूँ',
        'चलती हूँ',
        'बाद में बात करते हैं',
        'फिर मिलते हैं',
        'वीवा बंद करो',
        'क्विज़ बंद करो',
        'बात खत्म करो',
        'कॉल खत्म करो',
        'चलो बाय',
        'ठीक है बाय',
    ],
} as const;

export const VOICE_END_SYSTEM_PROMPT_RULE =
    'CALL DISCONNECT RULE: If the user explicitly says goodbye or asks to disconnect/end the call in English, Hindi, or Hinglish ("bye", "disconnect the call", "I am going", "call kaat do", "call band karo", "ab main ja raha hoon", "बाय", "कॉल बंद करो"), call `end_live_call` immediately, say one warm goodbye sentence, and stop.';

const EXPLICIT_DISCONNECT_PATTERNS: RegExp[] = [
    // English explicit call / session disconnect commands
    /\bdisconnect\s+(?:the\s+|this\s+|my\s+)?(?:call|session|viva|phone)\b/i,
    /\b(?:end|cut|close|terminate|stop)\s+(?:the\s+|this\s+|my\s+)?(?:call|viva|voice\s*chat|session)\b/i,
    /\bhang\s+up(?:\s+now|\s+please|\s+the\s+call)?\b/i,
    /\bwant\s+to\s+(?:disconnect|end|cut|leave|stop)\s+(?:the\s+|this\s+|my\s+)?(?:call|viva|session)\b/i,
    /\b(?:i'm|i\s+am)\s+going\b[\s,.-]*(?:please\s+)?(?:bye|goodbye|disconnect|end|cut|leave)\b/i,
    /\bplease\s+(?:disconnect|end|cut|close)\s+(?:the\s+|this\s+)?(?:call|session|viva)\b/i,
    /\bok(?:ay)?\s+(?:please\s+)?disconnect(?:\s+now|\s+the\s+call)?\b/i,

    // Hinglish explicit call / viva disconnect commands
    /\b(?:call|phone|viva|quiz|session)\s+(?:kaat|kat|band|disconnect|end|khatam|off|close)\s+(?:do|karo|kar\s+do|kijiye|kar\s+dijiye|kardo)\b/i,
    /\bdisconnect\s+(?:karo|kar\s+do|kardo|kijiye|kar\s+dijiye)\b/i,
    /\b(?:ab\s+)?(?:main|mai|mein|hum)\s+(?:ja|jaa)\s+(?:raha|rahi|rahe)\s+(?:hoon|hun|hu|hain)\b/i,
    /\b(?:ab\s+)?(?:chalta|chalti)\s+(?:hoon|hun|hu)\b/i,
    /\bbaad\s+(?:mein|me)\s+baat\s+(?:karte|karenge|karungi|karunga)\b/i,
    /\b(?:phir|fir)\s+milte\s+(?:hain|hai)\b/i,

    // Hindi Devanagari explicit call / viva disconnect commands
    /(?:कॉल|फोन|वीवा|क्विज़|क्विज|सेशन)\s*(?:काट|बंद|डिस्कनेक्ट|एंड|खत्म|ऑफ)\s*(?:दो|करो|कर\s*दो|कीजिए|कर\s*दीजिए)/,
    /डिस्कनेक्ट\s*(?:करो|कर\s*दो|कीजिए|कर\s*दीजिए)/,
    /बात\s*खत्म\s*(?:करो|कर\s*दो|कीजिए)/,
    /(?:अब\s*)?(?:मैं|हम)\s*जा\s*(?:रहा|रही|रहे)\s*(?:हूँ|हूं|हैं)/,
    /(?:अब\s*)?(?:चलता|चलती)\s*(?:हूँ|हूं)/,
    /बाद\s*में\s*बात\s*करते\s*हैं/,
    /फिर\s*मिलते\s*हैं/,
];

const FAREWELL_PATTERNS: RegExp[] = [
    // English & Hinglish closing farewells (strict word boundaries)
    /\b(?:chalo|ok|okay|theek\s+hai|thik\s+hai|accha|acha|please|thanks|thank\s+you|tata|good\s+night)\s+bye(?:\s+bye)?\b/i,
    /\b(?:bye\s+bye|goodbye|good\s+bye|see\s+you\s+later|see\s+you\s+soon|talk\s+to\s+you\s+later|catch\s+you\s+later|gotta\s+go|have\s+to\s+go|leaving\s+now|i'm\s+off|signing\s+off|alvida)\b/i,
    /\bbye\b/i,

    // Hindi Devanagari closing farewells (safe whitespace/punctuation boundaries)
    /(?:^|[\s,।!?])(?:चलो|ठीक\s*है|अच्छा|ओके|शुक्रिया|धन्यवाद|टाटा)\s*बाय(?:\s*बाय)?(?:$|[\s,।!?])/,
    /(?:^|[\s,।!?])(?:बाय\s*बाय|गुडबाय|गुड\s*बाय|अलविदा|बाय)(?:$|[\s,।!?])/,
];

const MCQ_CHOICE_MENTION_RE = /\boption\s+[a-f]\b|विकल्प\s*[a-fअ-ई]/i;
const STRONG_DISCONNECT_TOKEN_RE =
    /\b(?:disconnect|bye|goodbye|alvida|hang\s+up|call\s+(?:kaat|kat|band|end))\b|बाय|गुडबाय|अलविदा|डिस्कनेक्ट|कॉल\s*(?:काट|बंद|एंड|खत्म)/i;

function normalizeVoiceText(raw?: string | null): string {
    if (!raw) return '';
    return String(raw)
        .replace(/[\u200B-\u200D\uFEFF]/g, '')
        .replace(/["'`~()*_#[\]{}<>|/\\—–:;]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/**
 * Detects whether a spoken utterance explicitly asks to disconnect or say goodbye.
 */
export function detectVoiceEndCommand(rawText?: string | null): VoiceEndDetectionResult {
    const cleaned = normalizeVoiceText(rawText);
    if (!cleaned) {
        return { matched: false, confidence: 'none', matchedPhrase: null };
    }

    // Protect normal MCQ answers unless the speaker also explicitly said bye / disconnect
    if (MCQ_CHOICE_MENTION_RE.test(cleaned) && !STRONG_DISCONNECT_TOKEN_RE.test(cleaned)) {
        return { matched: false, confidence: 'none', matchedPhrase: null };
    }

    for (const pattern of EXPLICIT_DISCONNECT_PATTERNS) {
        const match = cleaned.match(pattern);
        if (match?.[0]) {
            return {
                matched: true,
                confidence: 'high',
                matchedPhrase: match[0].trim(),
            };
        }
    }

    for (const pattern of FAREWELL_PATTERNS) {
        const match = cleaned.match(pattern);
        if (match?.[0]) {
            return {
                matched: true,
                confidence: 'high',
                matchedPhrase: match[0].trim(),
            };
        }
    }

    return { matched: false, confidence: 'none', matchedPhrase: null };
}

/**
 * Convenience boolean wrapper returning true only on explicit bilingual farewell/disconnect intent.
 */
export function isExplicitVoiceEndIntent(rawText?: string | null): boolean {
    return detectVoiceEndCommand(rawText).matched;
}
