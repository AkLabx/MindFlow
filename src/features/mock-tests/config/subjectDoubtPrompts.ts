/**
 * @file subjectDoubtPrompts.ts
 * @description Scalable, declarative Single Source of Truth (SSOT) for subject-aware
 * "Still confused? Ask MindFlow AI" quick prompt chips across all 15 MindFlow canonical
 * subjects. Uses type-only import of `CanonicalSubject` to remain 100% pure & lightweight.
 *
 * Composition Policy:
 * - 3 Fixed Universal Chips (every subject):
 *   1. Why is [X] correct?
 *   2. Why are other options traps?
 *   6. Similar question
 * - 3 Subject-Specific Chips (slots 3–5): tailored pedagogically to each of the 15
 *   `CANONICAL_SUBJECTS`, with automatic Hindi localization when `languageMode === 'hindi'`.
 */

import type { CanonicalSubject } from '@/features/quiz/services/questionTaxonomyService';

export type DoubtPromptLanguageMode = 'bilingual' | 'english' | 'hindi';

export interface SubjectPromptTemplate {
    id: string;
    label: {
        en: string;
        hi: string;
    };
    /** Concise domain instruction appended to the outbound AI payload (hidden from user bubble). */
    aiInstruction: string;
}

export interface ResolvedDoubtPromptChip {
    id: string;
    label: string;
    aiInstruction: string;
    isUniversal: boolean;
}

export const SUBJECT_DOUBT_PROMPTS: Record<
    CanonicalSubject,
    readonly [SubjectPromptTemplate, SubjectPromptTemplate, SubjectPromptTemplate]
> = {
    Mathematics: [
        {
            id: 'math-step-by-step',
            label: { en: 'Explain step by step', hi: 'स्टेप-बाय-स्टेप हल' },
            aiInstruction:
                'Solve this problem cleanly step by step with intermediate equations so every calculation transition is obvious.',
        },
        {
            id: 'math-shortcut-trick',
            label: { en: 'Shortcut trick', hi: 'शॉर्टकट ट्रिक' },
            aiInstruction:
                'Give the fastest exam-hall shortcut, ratio/option-elimination method, or mental calculation trick to solve this under 20 seconds.',
        },
        {
            id: 'math-formula-concept',
            label: { en: 'Formula & concept', hi: 'सूत्र और कॉन्सेप्ट' },
            aiInstruction:
                'State the core formula, when it applies, and the underlying conceptual intuition so I can apply it to variations.',
        },
    ],
    Reasoning: [
        {
            id: 'reasoning-step-by-step',
            label: { en: 'Explain step by step', hi: 'स्टेप-बाय-स्टेप लॉजिक' },
            aiInstruction:
                'Walk through the logical deduction step by step so the exact pattern or rule is crystal clear.',
        },
        {
            id: 'reasoning-pattern-trick',
            label: { en: 'Pattern / logic trick', hi: 'पैटर्न / लॉजिक ट्रिक' },
            aiInstruction:
                'Show how to spot this reasoning pattern immediately in the exam hall without brute-force trial.',
        },
        {
            id: 'reasoning-fast-elimination',
            label: { en: 'Fast elimination trick', hi: 'तेज़ एलिमिनेशन ट्रिक' },
            aiInstruction:
                'Explain how to eliminate wrong options quickly using boundary checks, direction/parity checks, or constraint shortcuts.',
        },
    ],
    History: [
        {
            id: 'history-chronology',
            label: { en: 'Chronological order', hi: 'कालक्रम / क्रोनोलॉजी' },
            aiInstruction:
                'Lay out the exact chronological timeline of the key events, rulers, or movements connected to this question.',
        },
        {
            id: 'history-memory-trick',
            label: { en: '5-sec memory trick', hi: '5-सेकंड मेमोरी ट्रिक' },
            aiInstruction:
                'Give a punchy 5-second mnemonic or association hook to lock this historical fact/date/personality into memory.',
        },
        {
            id: 'history-dates-pyq',
            label: { en: 'Key dates & PYQ facts', hi: 'प्रमुख तिथियाँ व PYQ तथ्य' },
            aiInstruction:
                'List 3–4 high-yield exam dates, treaties, or connected PYQ facts frequently asked around this topic.',
        },
    ],
    Geography: [
        {
            id: 'geo-map-trick',
            label: { en: 'Map & location trick', hi: 'मैप व लोकेशन ट्रिक' },
            aiInstruction:
                'Give a spatial/map orientation cue (north-to-south, west-to-east, neighboring states/rivers/borders) to visualize this easily.',
        },
        {
            id: 'geo-memory-trick',
            label: { en: '5-sec memory trick', hi: '5-सेकंड मेमोरी ट्रिक' },
            aiInstruction:
                'Give a crisp 5-second mnemonic to remember these geographical names, passes, rivers, or features without confusion.',
        },
        {
            id: 'geo-compare-terms',
            label: { en: 'Compare key terms', hi: 'मुख्य शब्दों की तुलना' },
            aiInstruction:
                'Briefly compare the key geographical terms or regions involved in a compact comparison so I do not mix them up.',
        },
    ],
    Polity: [
        {
            id: 'polity-article-link',
            label: { en: 'Article & amendment link', hi: 'अनुच्छेद व संशोधन लिंक' },
            aiInstruction:
                'Connect this answer to the exact Constitutional Articles, Schedules, Parts, or Amendments tested in Indian exams.',
        },
        {
            id: 'polity-memory-trick',
            label: { en: '5-sec memory trick', hi: '5-सेकंड मेमोरी ट्रिक' },
            aiInstruction:
                'Give a crisp 5-second mnemonic to retain the relevant Article numbers, Schedules, or Constitutional provisions.',
        },
        {
            id: 'polity-constitutional-logic',
            label: { en: 'Constitutional logic', hi: 'संवैधानिक तर्क' },
            aiInstruction:
                'Explain the constitutional principle, separation of powers, or landmark case logic behind why this rule exists.',
        },
    ],
    Economics: [
        {
            id: 'eco-real-life',
            label: { en: 'Real-life example', hi: 'व्यावहारिक उदाहरण' },
            aiInstruction:
                'Explain this economic concept using a simple everyday Indian household or RBI/market example.',
        },
        {
            id: 'eco-concept-logic',
            label: { en: 'Concept & cause-effect', hi: 'कॉन्सेप्ट व प्रभाव' },
            aiInstruction:
                'Break down the cause-and-effect chain (what rises, what falls, and why) clearly for exam MCQs.',
        },
        {
            id: 'eco-memory-trick',
            label: { en: '5-sec memory trick', hi: '5-सेकंड मेमोरी ट्रिक' },
            aiInstruction:
                'Give a 5-second mental shortcut to distinguish this economic term or policy tool from commonly confused ones.',
        },
    ],
    Physics: [
        {
            id: 'physics-step-by-step',
            label: { en: 'Explain step by step', hi: 'स्टेप-बाय-स्टेप हल' },
            aiInstruction:
                'Derive or solve this physics question step by step, clearly showing every law and substitution.',
        },
        {
            id: 'physics-formula-units',
            label: { en: 'Formula & SI units', hi: 'सूत्र व SI मात्रक' },
            aiInstruction:
                'Highlight the core formula, SI units/dimensions, and any unit-conversion traps students fall for.',
        },
        {
            id: 'physics-real-life',
            label: { en: 'Real-life example', hi: 'दैनिक जीवन उदाहरण' },
            aiInstruction:
                'Connect this physical law or phenomenon to an intuitive real-life everyday example so it sticks.',
        },
    ],
    Chemistry: [
        {
            id: 'chem-reaction-logic',
            label: { en: 'Reaction / trend logic', hi: 'अभिक्रिया व प्रवृत्ति' },
            aiInstruction:
                'Explain the chemical reaction, bonding, or periodic trend logic clearly with balanced notation if relevant.',
        },
        {
            id: 'chem-memory-trick',
            label: { en: '5-sec memory trick', hi: '5-सेकंड मेमोरी ट्रिक' },
            aiInstruction:
                'Give a quick 5-second mnemonic to remember this compound, formula, reactivity series, or chemical property.',
        },
        {
            id: 'chem-exceptions',
            label: { en: 'Exceptions & exam facts', hi: 'अपवाद व प्रमुख तथ्य' },
            aiInstruction:
                'Point out common chemistry exceptions, common names, or high-frequency exam facts linked to this concept.',
        },
    ],
    Biology: [
        {
            id: 'bio-pathway-flow',
            label: { en: 'Process / pathway flow', hi: 'प्रक्रिया का क्रम' },
            aiInstruction:
                'Summarize the biological process, organ function, or classification pathway as a crisp arrow-by-arrow flow.',
        },
        {
            id: 'bio-memory-trick',
            label: { en: '5-sec memory trick', hi: '5-सेकंड मेमोरी ट्रिक' },
            aiInstruction:
                'Give a catchy 5-second mnemonic to remember these biological terms, vitamins, diseases, or taxonomy names.',
        },
        {
            id: 'bio-compare-terms',
            label: { en: 'Compare key terms', hi: 'मुख्य शब्दों की तुलना' },
            aiInstruction:
                'Briefly contrast the closely related biological terms in this question so they never get confused.',
        },
    ],
    Computer: [
        {
            id: 'comp-how-it-works',
            label: { en: 'How it works step by step', hi: 'कैसे काम करता है' },
            aiInstruction:
                'Explain how this hardware, OS, networking, or software mechanism works step by step in simple terms.',
        },
        {
            id: 'comp-shortcut-fullform',
            label: { en: 'Shortcut & full form', hi: 'शॉर्टकट व फुल फॉर्म' },
            aiInstruction:
                'List the exact full form, keyboard shortcuts, port numbers, or related computer terminology tested in exams.',
        },
        {
            id: 'comp-compare-terms',
            label: { en: 'Compare key terms', hi: 'मुख्य शब्दों की तुलना' },
            aiInstruction:
                'Give a crisp side-by-side comparison distinguishing this computer term from the distractor terms.',
        },
    ],
    English: [
        {
            id: 'eng-grammar-rule',
            label: { en: 'Grammar rule & usage', hi: 'Grammar नियम व प्रयोग' },
            aiInstruction:
                'Explain the exact English grammar, tense, idiom, or vocabulary rule governing this answer.',
        },
        {
            id: 'eng-wrong-vs-right',
            label: { en: 'Wrong vs Right examples', hi: 'गलत बनाम सही उदाहरण' },
            aiInstruction:
                'Show 2 concise Incorrect vs Correct sentence examples illustrating how to spot and fix this usage immediately.',
        },
        {
            id: 'eng-root-trick',
            label: { en: 'Root word / memory trick', hi: 'रूट वर्ड / मेमोरी ट्रिक' },
            aiInstruction:
                'Provide a quick root-word breakdown, usage cue, or 5-second memory trick to recall this word/rule effortlessly.',
        },
    ],
    Hindi: [
        {
            id: 'hin-vyakaran-rule',
            label: { en: 'व्याकरण नियम (Grammar rule)', hi: 'व्याकरण नियम व पहचान' },
            aiInstruction:
                'इस प्रश्न के पीछे का सटीक हिंदी व्याकरण नियम (संधि, समास, रस, छंद, अलंकार, कारक आदि) सरल शब्दों में समझाएँ।',
        },
        {
            id: 'hin-wrong-vs-right',
            label: { en: 'गलत बनाम सही उदाहरण', hi: 'गलत बनाम सही उदाहरण' },
            aiInstruction:
                '2 स्पष्ट अशुद्ध बनाम शुद्ध (गलत बनाम सही) उदाहरण देकर अंतर और पहचान का तरीका बताएँ।',
        },
        {
            id: 'hin-memory-trick',
            label: { en: '5-सेकंड पहचान ट्रिक', hi: '5-सेकंड पहचान ट्रिक' },
            aiInstruction:
                'परीक्षा में इस हिंदी नियम या शब्द-भेद को 5 सेकंड में पहचानने की एक आसान ट्रिक बताएँ।',
        },
    ],
    'Ecology & Environment': [
        {
            id: 'env-convention-link',
            label: { en: 'Convention / species link', hi: 'संधि व प्रजाति लिंक' },
            aiInstruction:
                'Link this question to the relevant environmental treaty, Act, IUCN/protected-area status, or ecological role.',
        },
        {
            id: 'env-memory-trick',
            label: { en: '5-sec memory trick', hi: '5-सेकंड मेमोरी ट्रिक' },
            aiInstruction:
                'Give a crisp 5-second memory hook to lock in this convention, biosphere reserve, pollutant, or ecological term.',
        },
        {
            id: 'env-compare-terms',
            label: { en: 'Compare key terms', hi: 'मुख्य शब्दों की तुलना' },
            aiInstruction:
                'Briefly contrast the related ecological terms or conventions here so exam distractors cannot trip me up.',
        },
    ],
    'Current Affairs': [
        {
            id: 'ca-background',
            label: { en: 'Background & significance', hi: 'पृष्ठभूमि व महत्व' },
            aiInstruction:
                'Summarize the background, who/what/where, and why this current event is significant for competitive exams.',
        },
        {
            id: 'ca-static-link',
            label: { en: 'Static GK link', hi: 'स्टैटिक GK लिंक' },
            aiInstruction:
                'Connect this current affairs event to the Static GK facts (headquarters, parent body, state/country, ministry) exams love to pair with it.',
        },
        {
            id: 'ca-memory-trick',
            label: { en: '5-sec memory trick', hi: '5-सेकंड मेमोरी ट्रिक' },
            aiInstruction:
                'Give a crisp 5-second association hook to recall this scheme, award, summit, or appointment quickly.',
        },
    ],
    'Static GK': [
        {
            id: 'sgk-memory-trick',
            label: { en: '5-sec memory trick', hi: '5-सेकंड मेमोरी ट्रिक' },
            aiInstruction:
                'Give a sticky 5-second mnemonic or word-association hook to remember this static GK fact effortlessly.',
        },
        {
            id: 'sgk-related-facts',
            label: { en: 'Related PYQ facts', hi: 'संबंधित PYQ तथ्य' },
            aiInstruction:
                'Share 3–4 closely linked static GK facts frequently asked alongside this question in SSC/BPSC/Railway exams.',
        },
        {
            id: 'sgk-quick-compare',
            label: { en: 'Quick comparison', hi: 'त्वरित तुलना' },
            aiInstruction:
                'Give a short comparison separating this fact from the most commonly confused static GK items.',
        },
    ],
};

const FALLBACK_SUBJECT_PROMPTS: readonly [
    SubjectPromptTemplate,
    SubjectPromptTemplate,
    SubjectPromptTemplate,
] = [
    {
        id: 'generic-memory-trick',
        label: { en: '5-sec memory trick', hi: '5-सेकंड मेमोरी ट्रिक' },
        aiInstruction:
            'Give a crisp 5-second memory trick or mnemonic to retain this concept permanently.',
    },
    {
        id: 'generic-explain-simply',
        label: { en: 'Explain simply', hi: 'सरल शब्दों में समझाएँ' },
        aiInstruction:
            'Explain the core concept behind this question in simple, jargon-free language with a quick example.',
    },
    {
        id: 'generic-pyq-facts',
        label: { en: 'Related PYQ facts', hi: 'संबंधित PYQ तथ्य' },
        aiInstruction:
            'Share 3 high-yield exam facts closely connected to this question for fast revision.',
    },
];

const NORMALIZED_CANONICAL_MAP: Record<string, CanonicalSubject> = Object.fromEntries(
    (Object.keys(SUBJECT_DOUBT_PROMPTS) as CanonicalSubject[]).map((subject) => [
        subject.toLowerCase(),
        subject,
    ])
);

const SUBJECT_PROMPT_ALIASES: Record<string, CanonicalSubject> = {
    history: 'History',
    'indian history': 'History',
    'modern history': 'History',
    'ancient history': 'History',
    'medieval history': 'History',
    geography: 'Geography',
    'indian geography': 'Geography',
    'world geography': 'Geography',
    economics: 'Economics',
    economy: 'Economics',
    'indian economy': 'Economics',
    polity: 'Polity',
    'indian polity': 'Polity',
    civics: 'Polity',
    physics: 'Physics',
    chemistry: 'Chemistry',
    biology: 'Biology',
    science: 'Biology',
    'general science': 'Biology',
    computer: 'Computer',
    computers: 'Computer',
    'computer awareness': 'Computer',
    'computer science': 'Computer',
    'static gk': 'Static GK',
    'general knowledge': 'Static GK',
    'general awareness': 'Static GK',
    gk: 'Static GK',
    'ecology & environment': 'Ecology & Environment',
    'environment & ecology': 'Ecology & Environment',
    environment: 'Ecology & Environment',
    ecology: 'Ecology & Environment',
    'current affairs': 'Current Affairs',
    mathematics: 'Mathematics',
    math: 'Mathematics',
    maths: 'Mathematics',
    quant: 'Mathematics',
    quantitative: 'Mathematics',
    'quantitative aptitude': 'Mathematics',
    reasoning: 'Reasoning',
    'logical reasoning': 'Reasoning',
    'general intelligence': 'Reasoning',
    'general intelligence & reasoning': 'Reasoning',
    english: 'English',
    'general english': 'English',
    'english language': 'English',
    'english comprehension': 'English',
    hindi: 'Hindi',
    'general hindi': 'Hindi',
    'hindi language': 'Hindi',
};

/**
 * Resolves any raw subject string (canonical or legacy alias) into one of the
 * 15 canonical subjects, or returns `null` when unknown/empty.
 */
export function resolveCanonicalDoubtSubject(
    rawSubject?: string | null
): CanonicalSubject | null {
    const normalized = String(rawSubject ?? '')
        .trim()
        .toLowerCase();
    if (!normalized) return null;
    return NORMALIZED_CANONICAL_MAP[normalized] ?? SUBJECT_PROMPT_ALIASES[normalized] ?? null;
}

/**
 * Builds the 6 contextual prompt chips for a question:
 * - 3 fixed universal chips (`Why is X correct?`, `Why are other options traps?`, `Similar question`)
 * - 3 subject-specific chips tailored to the question's canonical subject
 * Automatically selects Hindi labels when `languageMode === 'hindi'`.
 */
export function getSubjectDoubtPrompts(params: {
    subject?: string | null;
    correctOptionNumber?: number | null;
    languageMode: DoubtPromptLanguageMode;
}): ResolvedDoubtPromptChip[] {
    const { subject, correctOptionNumber, languageMode } = params;
    const isHindiUi = languageMode === 'hindi';

    const optionLabel =
        typeof correctOptionNumber === 'number' &&
        Number.isFinite(correctOptionNumber) &&
        correctOptionNumber >= 1 &&
        correctOptionNumber <= 26
            ? String.fromCharCode(64 + Math.trunc(correctOptionNumber))
            : null;

    const canonicalSubject = resolveCanonicalDoubtSubject(subject);
    const subjectTemplates = canonicalSubject
        ? SUBJECT_DOUBT_PROMPTS[canonicalSubject]
        : FALLBACK_SUBJECT_PROMPTS;

    const whyCorrectChip: ResolvedDoubtPromptChip = {
        id: 'universal-why-correct',
        label: isHindiUi
            ? optionLabel
                ? `विकल्प ${optionLabel} सही क्यों है?`
                : 'यह उत्तर सही क्यों है?'
            : optionLabel
              ? `Why is ${optionLabel} correct?`
              : 'Why is this correct?',
        aiInstruction:
            'Clearly justify why the official answer is correct with direct supporting evidence from the question.',
        isUniversal: true,
    };

    const whyTrapsChip: ResolvedDoubtPromptChip = {
        id: 'universal-why-traps',
        label: isHindiUi ? 'बाकी विकल्प क्यों गलत हैं?' : 'Why are other options traps?',
        aiInstruction:
            'Briefly explain why each distractor option is incorrect and what common exam trap it uses.',
        isUniversal: true,
    };

    const subjectChips: ResolvedDoubtPromptChip[] = subjectTemplates.map((tpl) => ({
        id: tpl.id,
        label: isHindiUi ? tpl.label.hi : tpl.label.en,
        aiInstruction: tpl.aiInstruction,
        isUniversal: false,
    }));

    const similarQuestionChip: ResolvedDoubtPromptChip = {
        id: 'universal-similar-question',
        label: isHindiUi ? 'ऐसा ही एक और प्रश्न' : 'Similar question',
        aiInstruction:
            'Create ONE exam-grade practice MCQ testing the exact same concept/trap with 4 options, and reveal the correct option + a 1-line explanation at the bottom.',
        isUniversal: true,
    };

    return [whyCorrectChip, whyTrapsChip, ...subjectChips, similarQuestionChip];
}
