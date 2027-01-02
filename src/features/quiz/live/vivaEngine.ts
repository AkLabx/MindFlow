import type { Question } from '../types';
import { parseExplanationPayload } from '../utils/explanationParser';
import {
    flattenExplanationV4ToText,
    hasV4Explanation,
    resolveQuestionOptionKeyV4,
} from '../utils/quizV4Adapter';
import type { OfficialKeyStatus } from '@/types/quizV4';
import { MINDY_NAME } from '@/features/ai/config/crewPersonas';
import { isExplicitVoiceEndIntent } from '@/features/ai/live/voiceCallCommands';

export type VivaLanguage = 'hinglish' | 'hindi' | 'english';
export type VivaQuestionStyle = 'with_options' | 'blind_viva';
export type VivaFeedbackDepth = 'crisp' | 'detailed' | 'hint_first';
export type VivaVerdict = 'correct' | 'wrong' | 'skipped';

export interface VivaPreferences {
    language: VivaLanguage;
    questionStyle: VivaQuestionStyle;
    feedbackDepth: VivaFeedbackDepth;
    shuffle: boolean;
    startQuestionNumber: number; // 1-based
    autoNextDelayMs: number;
    showQuestionHud: boolean;
}

export interface VivaQuestionRecord {
    questionId: string;
    questionIndex: number; // 0-based index in frozen sessionQuestions
    verdict: VivaVerdict;
    studentAnswerSummary: string;
    selectedLetter: string | null;
    verifiedBy: 'deterministic_option' | 'ai_semantic' | 'manual';
    timestamp: number;
}

export interface ResolvedQuestionOptionKey {
    correctIndex: number;
    correctLetter: string | null;
    correctIndices: number[];
    correctIds: string[];
    officialKeyStatus: OfficialKeyStatus;
    isDeleted: boolean;
    isMultiAccepted: boolean;
    englishAnswer: string;
    hindiAnswer: string;
    englishOptions: string[];
    hindiOptions: string[];
}

export interface VerifiedVivaToolDecision {
    shouldScore: boolean;
    action: 'next' | 'repeat' | 'jump' | 'end' | 'clarify';
    verifiedVerdict: VivaVerdict | null;
    verifiedBy: 'deterministic_option' | 'ai_semantic' | 'manual';
    selectedLetter: string | null;
    studentAnswerSummary: string;
    targetQuestionNumber: number | null;
    wasOverriddenByGroundTruth: boolean;
    resolvedKey: ResolvedQuestionOptionKey;
}

export const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

export function stripHtmlAndMarkdown(raw?: string | null): string {
    if (!raw) return '';
    return String(raw)
        .replace(/<[^>]+>/g, ' ')
        .replace(/[*_`#]+/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function normalizeForMatch(raw?: string | null): string {
    return stripHtmlAndMarkdown(raw)
        .replace(/^\(?[A-Fa-f1-6]\)?[.)\s:-]+/, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
}

/**
 * Resolves the authoritative correct option index & letter using English `q.options`
 * first (DB SSOT for `q.correct`), then maps that index cleanly into `q.options_hi`
 * so Hindi & Hinglish modes never lose the exact option letter.
 */
export function resolveQuestionOptionKey(q: Question): ResolvedQuestionOptionKey {
    const v4Key = resolveQuestionOptionKeyV4(q);
    const englishOptions = Array.isArray(q.options)
        ? q.options.map((opt) => stripHtmlAndMarkdown(opt))
        : [];
    const hindiOptions = Array.isArray(q.options_hi)
        ? q.options_hi.map((opt) => stripHtmlAndMarkdown(opt))
        : [];

    if (v4Key.isDeleted) {
        return {
            correctIndex: -1,
            correctLetter: null,
            correctIndices: [],
            correctIds: [],
            officialKeyStatus: 'DELETED_BY_BOARD',
            isDeleted: true,
            isMultiAccepted: false,
            englishAnswer: 'Deleted by Board',
            hindiAnswer: '',
            englishOptions,
            hindiOptions,
        };
    }

    const correctIndicesFromV4 = v4Key.correctIds
        .map((cid) => cid.charCodeAt(0) - 97)
        .filter((idx) => idx >= 0 && idx < Math.max(englishOptions.length, hindiOptions.length));

    const correctClean = stripHtmlAndMarkdown(q.correct);
    const correctLower = correctClean.toLowerCase();
    const correctNorm = normalizeForMatch(q.correct);

    // 1. Authoritative v4 `correct_ids` / pipe-delimited `MULTIPLE_ACCEPTED` match
    let correctIndex = correctIndicesFromV4[0] ?? -1;

    // 2. Fallback exact case-insensitive match on English options (DB SSOT)
    if (correctIndex < 0) {
        correctIndex = englishOptions.findIndex(
            (opt) => opt.toLowerCase() === correctLower && correctLower.length > 0
        );
    }

    // 3. Normalized match (ignoring leading option markers like "A) ") on English options
    if (correctIndex < 0 && correctNorm.length > 0) {
        correctIndex = englishOptions.findIndex(
            (opt) => normalizeForMatch(opt) === correctNorm
        );
    }

    // 4. Fallback: Hindi-only questions where `q.correct` is in Hindi
    if (correctIndex < 0 && hindiOptions.length > 0 && correctLower.length > 0) {
        correctIndex = hindiOptions.findIndex(
            (opt) =>
                opt.toLowerCase() === correctLower ||
                (correctNorm.length > 0 && normalizeForMatch(opt) === correctNorm)
        );
    }

    // 5. Fallback: `q.correct` stored as standalone letter ("C" / "Option C")
    if (correctIndex < 0) {
        const letterOnly = normalizeChoiceLetter(
            q.correct,
            Math.max(englishOptions.length, hindiOptions.length)
        );
        if (letterOnly) {
            const idx = OPTION_LETTERS.indexOf(letterOnly as (typeof OPTION_LETTERS)[number]);
            if (idx >= 0 && idx < Math.max(englishOptions.length, hindiOptions.length)) {
                correctIndex = idx;
            }
        }
    }

    const correctIndices =
        correctIndicesFromV4.length > 0
            ? correctIndicesFromV4
            : correctIndex >= 0
              ? [correctIndex]
              : [];
    const correctIds = correctIndices.map((idx) => String.fromCharCode(97 + idx));

    const correctLetter =
        correctIndex >= 0 && correctIndex < OPTION_LETTERS.length
            ? OPTION_LETTERS[correctIndex]
            : null;
    const englishAnswer =
        correctIndices.length > 1
            ? correctIndices.map((idx) => englishOptions[idx]).filter(Boolean).join(' / ')
            : correctIndex >= 0 && englishOptions[correctIndex]
              ? englishOptions[correctIndex]
              : correctClean;
    const hindiAnswer =
        correctIndices.length > 1
            ? correctIndices.map((idx) => hindiOptions[idx]).filter(Boolean).join(' / ')
            : correctIndex >= 0 && hindiOptions[correctIndex]
              ? hindiOptions[correctIndex]
              : '';

    return {
        correctIndex,
        correctLetter,
        correctIndices,
        correctIds,
        officialKeyStatus: v4Key.officialKeyStatus,
        isDeleted: false,
        isMultiAccepted: v4Key.isMultiAccepted,
        englishAnswer,
        hindiAnswer,
        englishOptions,
        hindiOptions,
    };
}

/**
 * Normalizes a spoken/tool option choice like "Option C", "c)", "3", "विकल्प B" -> "C" | "B" | null.
 */
export function normalizeChoiceLetter(raw: unknown, optionCount = 6): string | null {
    if (raw === null || raw === undefined) return null;
    const cleaned = String(raw).trim().toUpperCase();
    if (!cleaned || cleaned === 'NONE' || cleaned === 'NULL' || cleaned === 'UNKNOWN' || cleaned === 'N/A') {
        return null;
    }

    const maxCount = Math.max(1, Math.min(OPTION_LETTERS.length, optionCount || OPTION_LETTERS.length));

    // Exact letter or "OPTION C" / "(C)" / "C)" / "विकल्प C"
    const letterMatch = cleaned.match(/^(?:OPTION\s*|OPT\.?\s*|CHOICE\s*|ANSWER\s*|विकल्प\s*)?\(?([A-F])\)?[.):\s-]*$/);
    if (letterMatch) {
        const idx = OPTION_LETTERS.indexOf(letterMatch[1] as (typeof OPTION_LETTERS)[number]);
        return idx >= 0 && idx < maxCount ? OPTION_LETTERS[idx] : null;
    }

    // Exact 1-based option digit ("1" -> "A", "2" -> "B", ...)
    const digitMatch = cleaned.match(/^(?:OPTION\s*|OPT\.?\s*|NUMBER\s*)?\(?([1-6])\)?[.):\s-]*$/);
    if (digitMatch) {
        const idx = Number(digitMatch[1]) - 1;
        return idx >= 0 && idx < maxCount ? OPTION_LETTERS[idx] : null;
    }

    return null;
}

/**
 * Resolves a user's selected answer string (option text or letter) to its 0-based index & letter.
 */
export function resolveSelectedOption(
    q: Question,
    selectedAnswer?: string | null
): { index: number; letter: string | null; englishText: string; hindiText: string } {
    const cleanSel = stripHtmlAndMarkdown(selectedAnswer);
    if (!cleanSel) {
        return { index: -1, letter: null, englishText: '', hindiText: '' };
    }
    const key = resolveQuestionOptionKey(q);
    const selLower = cleanSel.toLowerCase();
    const selNorm = normalizeForMatch(cleanSel);

    let index = key.englishOptions.findIndex(
        (opt) => opt.toLowerCase() === selLower || (selNorm.length > 0 && normalizeForMatch(opt) === selNorm)
    );
    if (index < 0 && key.hindiOptions.length > 0) {
        index = key.hindiOptions.findIndex(
            (opt) => opt.toLowerCase() === selLower || (selNorm.length > 0 && normalizeForMatch(opt) === selNorm)
        );
    }
    if (index < 0) {
        const maybeLetter = normalizeChoiceLetter(
            cleanSel,
            Math.max(key.englishOptions.length, key.hindiOptions.length)
        );
        if (maybeLetter) {
            index = OPTION_LETTERS.indexOf(maybeLetter as (typeof OPTION_LETTERS)[number]);
        }
    }

    const letter = index >= 0 && index < OPTION_LETTERS.length ? OPTION_LETTERS[index] : null;
    return {
        index,
        letter,
        englishText: index >= 0 && key.englishOptions[index] ? key.englishOptions[index] : cleanSel,
        hindiText: index >= 0 && key.hindiOptions[index] ? key.hindiOptions[index] : '',
    };
}

const SINGLE_OPTION_TOKEN_RE = /^(?:[a-f]|option\s+[a-f])$/i;
const NOISE_TAG_RE = /\[(?:noise|silence|music|laughter|cough|inaudible|applause|breathing|sigh|hum|humming)\]|<(?:noise|silence|music|laughter|cough|inaudible|hum)>/gi;
const FILLER_WORDS = new Set([
    'hmm', 'hm', 'hmmm', 'hmmmm', 'mhm', 'mhmm', 'uh', 'uhh', 'uhhh', 'um', 'umm', 'ummm',
    'ah', 'aah', 'aaah', 'eh', 'er', 'err', 'oh', 'ooh', 'aha', 'oho', 'ha', 'haa', 'haan',
    'hun', 'hum', 'shh', 'tsk', 'huh', 'heh', 'la', 'lalala', 'na', 'nanana',
    'ok', 'okay', 'wait', 'waiting', 'hold', 'on', 'sec', 'second', 'minute', 'min',
    'one', 'just', 'ek', 'ruk', 'ruko', 'rukiye', 'soch', 'sochne', 'do', 'thinking', 'think',
    'noise', 'background', 'silence', 'silent', 'unclear', 'inaudible', 'nothing', 'none', 'blank',
    'spoken', 'answer', 'humming', 'throat', 'cough', 'laughter', 'breathe', 'breathing', 'sigh',
    'हम्म', 'हम', 'ह्म्म', 'अं', 'अँ', 'उम्', 'उम', 'आह', 'आ', 'ओह', 'ओ', 'ए', 'अरे',
    'हां', 'हाँ', 'हूँ', 'रुको', 'रुकिए', 'रुक', 'एक', 'मिनट', 'सेकंड', 'सोच', 'सोचने', 'ओके', 'ठीक',
]);

/**
 * Returns true when an utterance or summary contains only silence, punctuation,
 * noise markers (`[noise]`), humming, hesitation fillers (`hmm`, `uh`, `um`, `wait`),
 * or generic placeholder labels rather than a committed answer.
 */
export function isFillerOrNoiseUtterance(raw?: string | null): boolean {
    if (!raw) return true;
    const stripped = stripHtmlAndMarkdown(raw).replace(NOISE_TAG_RE, ' ').trim();
    if (!stripped) return true;
    const lower = stripped.toLowerCase();
    if (SINGLE_OPTION_TOKEN_RE.test(lower)) return false;

    const tokens = lower
        .replace(/[.,!?;:"'`~()[\]{}<>|/\\—–-]+/g, ' ')
        .split(/\s+/)
        .map((t) => t.trim())
        .filter(Boolean);

    if (tokens.length === 0) return true;

    // Preserve short numeric/alphanumeric answers such as "17", "1947", or "b)"
    const meaningfulTokens = tokens.filter((t) => {
        if (/^\d+$/.test(t)) return true;
        if (SINGLE_OPTION_TOKEN_RE.test(t)) return true;
        if (FILLER_WORDS.has(t)) return false;
        // Repeated vowel/nasal humming like "hmmmmm", "uuuuu", "mmm", "aaa"
        if (/^[hmuaeion]{2,}$/.test(t) && new Set(t.split('')).size <= 2) return false;
        return t.length >= 2;
    });

    return meaningfulTokens.length === 0;
}

export function hasMeaningfulVivaSpeech(raw?: string | null): boolean {
    return !isFillerOrNoiseUtterance(raw);
}

/**
 * Deterministic + Strict Semantic Verifier for `advance_viva_question` tool calls.
 * - Eliminates AI sycophancy: whenever the student selected an option letter A-F OR
 *   spoke exact option text matching a distractor/correct option, JavaScript computes
 *   the ground-truth verdict against `q.correct` and overrides any mistaken AI verdict.
 * - Blocks humming, filler words, silence, noise tags, and ungrounded MCQ "correct" claims
 *   via `unclear` / `clarify` (zero score mutation).
 */
export function verifyVivaToolVerdict(
    question: Question,
    args: Record<string, any> = {},
    options?: {
        questionStyle?: VivaQuestionStyle;
        rawUserTranscript?: string | null;
    }
): VerifiedVivaToolDecision {
    const resolvedKey = resolveQuestionOptionKey(question);
    const maxOpts = Math.max(resolvedKey.englishOptions.length, resolvedKey.hindiOptions.length, 4);

    const rawAction = String(args?.action || 'next').trim().toLowerCase();
    const rawVerdict = String(args?.verdict || '').trim().toLowerCase();
    const studentAnswerSummary = stripHtmlAndMarkdown(
        String(args?.student_answer_summary || '')
    ).slice(0, 140);
    const targetRaw = Number(args?.target_question_number);
    const targetQuestionNumber = Number.isFinite(targetRaw) && targetRaw >= 1 ? Math.floor(targetRaw) : null;

    let selectedLetter = normalizeChoiceLetter(args?.student_choice_letter, maxOpts);

    // Non-scoring clarify / unclear / repeat paths
    if (rawAction === 'repeat' || rawVerdict === 'repeat') {
        return {
            shouldScore: false,
            action: 'repeat',
            verifiedVerdict: null,
            verifiedBy: 'manual',
            selectedLetter: null,
            studentAnswerSummary,
            targetQuestionNumber: null,
            wasOverriddenByGroundTruth: false,
            resolvedKey,
        };
    }

    if (rawAction === 'clarify' || rawVerdict === 'unclear') {
        return {
            shouldScore: false,
            action: 'clarify',
            verifiedVerdict: null,
            verifiedBy: 'ai_semantic',
            selectedLetter: null,
            studentAnswerSummary,
            targetQuestionNumber: null,
            wasOverriddenByGroundTruth: false,
            resolvedKey,
        };
    }

    const normalizedAction: 'next' | 'jump' | 'end' =
        rawAction === 'end' ? 'end' : rawAction === 'jump' ? 'jump' : 'next';

    // Guard against hallucinated / premature AI `action="end"` when the student did NOT ask to hang up
    const rawUserTranscript = options?.rawUserTranscript;
    if (normalizedAction === 'end') {
        const hasTranscript = typeof rawUserTranscript === 'string' && rawUserTranscript.trim().length > 0;
        const transcriptConfirmed = hasTranscript && isExplicitVoiceEndIntent(rawUserTranscript);
        const summaryConfirmed = studentAnswerSummary.length > 0 && isExplicitVoiceEndIntent(studentAnswerSummary);
        if ((hasTranscript && !transcriptConfirmed && !summaryConfirmed) || (!hasTranscript && studentAnswerSummary.length > 0 && !summaryConfirmed)) {
            return {
                shouldScore: false,
                action: 'clarify',
                verifiedVerdict: null,
                verifiedBy: 'ai_semantic',
                selectedLetter: null,
                studentAnswerSummary,
                targetQuestionNumber: null,
                wasOverriddenByGroundTruth: false,
                resolvedKey,
            };
        }
    }

    // If student asked to end or jump without answering this question, do not inflate counts
    if ((normalizedAction === 'end' || normalizedAction === 'jump') && !selectedLetter && (rawVerdict === 'skipped' || !rawVerdict)) {
        return {
            shouldScore: false,
            action: normalizedAction,
            verifiedVerdict: null,
            verifiedBy: 'manual',
            selectedLetter: null,
            studentAnswerSummary,
            targetQuestionNumber,
            wasOverriddenByGroundTruth: false,
            resolvedKey,
        };
    }

    // Explicit skip
    if (rawVerdict === 'skipped' && !selectedLetter) {
        return {
            shouldScore: true,
            action: normalizedAction,
            verifiedVerdict: 'skipped',
            verifiedBy: 'ai_semantic',
            selectedLetter: null,
            studentAnswerSummary: studentAnswerSummary || 'Skipped',
            targetQuestionNumber,
            wasOverriddenByGroundTruth: false,
            resolvedKey,
        };
    }

    // Anti-Humming Gate A: If live inputTranscription already arrived and contains ONLY filler/noise,
    // NEVER grade the question even if the model hallucinated an option letter or "correct".
    if (
        typeof rawUserTranscript === 'string' &&
        rawUserTranscript.trim().length > 0 &&
        isFillerOrNoiseUtterance(rawUserTranscript)
    ) {
        return {
            shouldScore: false,
            action: 'clarify',
            verifiedVerdict: null,
            verifiedBy: 'ai_semantic',
            selectedLetter: null,
            studentAnswerSummary: studentAnswerSummary || stripHtmlAndMarkdown(rawUserTranscript).slice(0, 80),
            targetQuestionNumber: null,
            wasOverriddenByGroundTruth: false,
            resolvedKey,
        };
    }

    // Anti-Humming Gate B: Empty/filler summary with no explicit option letter cannot be graded
    if (!selectedLetter && isFillerOrNoiseUtterance(studentAnswerSummary)) {
        return {
            shouldScore: false,
            action: 'clarify',
            verifiedVerdict: null,
            verifiedBy: 'ai_semantic',
            selectedLetter: null,
            studentAnswerSummary,
            targetQuestionNumber: null,
            wasOverriddenByGroundTruth: false,
            resolvedKey,
        };
    }

    // DELETED_BY_BOARD questions are excluded from scoring in Live Viva
    if (resolvedKey.isDeleted) {
        return {
            shouldScore: false,
            action: normalizedAction,
            verifiedVerdict: 'skipped',
            verifiedBy: 'deterministic_option',
            selectedLetter,
            studentAnswerSummary: studentAnswerSummary || 'Deleted by official key',
            targetQuestionNumber,
            wasOverriddenByGroundTruth: false,
            resolvedKey,
        };
    }

    // Deterministic Check 1: Explicit Option Letter (A-F)
    if (selectedLetter && resolvedKey.correctIndices.length > 0) {
        const selectedIdx = OPTION_LETTERS.indexOf(selectedLetter as (typeof OPTION_LETTERS)[number]);
        const deterministicVerdict: VivaVerdict =
            resolvedKey.correctIndices.includes(selectedIdx) ? 'correct' : 'wrong';
        const aiSaidValid = rawVerdict === 'correct' || rawVerdict === 'wrong';
        return {
            shouldScore: true,
            action: normalizedAction,
            verifiedVerdict: deterministicVerdict,
            verifiedBy: 'deterministic_option',
            selectedLetter,
            studentAnswerSummary: studentAnswerSummary || `Option ${selectedLetter}`,
            targetQuestionNumber,
            wasOverriddenByGroundTruth: aiSaidValid && rawVerdict !== deterministicVerdict,
            resolvedKey,
        };
    }

    // Deterministic Check 2: Student spoke exact option text matching one unique option
    if (studentAnswerSummary.length >= 2 && resolvedKey.correctIndex >= 0) {
        const summaryNorm = normalizeForMatch(studentAnswerSummary);
        if (summaryNorm.length >= 2) {
            const matchedIndices = new Set<number>();
            resolvedKey.englishOptions.forEach((opt, idx) => {
                const optNorm = normalizeForMatch(opt);
                if (optNorm && (optNorm === summaryNorm || (optNorm.length >= 4 && summaryNorm.includes(optNorm)))) {
                    matchedIndices.add(idx);
                }
            });
            resolvedKey.hindiOptions.forEach((opt, idx) => {
                const optNorm = normalizeForMatch(opt);
                if (optNorm && (optNorm === summaryNorm || (optNorm.length >= 4 && summaryNorm.includes(optNorm)))) {
                    matchedIndices.add(idx);
                }
            });

            if (matchedIndices.size === 1) {
                const [matchedIdx] = Array.from(matchedIndices);
                selectedLetter = OPTION_LETTERS[matchedIdx] ?? null;
                const deterministicVerdict: VivaVerdict =
                    resolvedKey.correctIndices.includes(matchedIdx) ? 'correct' : 'wrong';
                const aiSaidValid = rawVerdict === 'correct' || rawVerdict === 'wrong';
                return {
                    shouldScore: true,
                    action: normalizedAction,
                    verifiedVerdict: deterministicVerdict,
                    verifiedBy: 'deterministic_option',
                    selectedLetter,
                    studentAnswerSummary,
                    targetQuestionNumber,
                    wasOverriddenByGroundTruth: aiSaidValid && rawVerdict !== deterministicVerdict,
                    resolvedKey,
                };
            }
        }
    }

    // Anti-Humming Gate C (MCQ Mode): Never accept unverified semantic "correct"/"wrong"
    // in `with_options` mode when neither an option letter nor a unique option text matched.
    if (options?.questionStyle === 'with_options' && !selectedLetter) {
        return {
            shouldScore: false,
            action: 'clarify',
            verifiedVerdict: null,
            verifiedBy: 'ai_semantic',
            selectedLetter: null,
            studentAnswerSummary,
            targetQuestionNumber: null,
            wasOverriddenByGroundTruth: false,
            resolvedKey,
        };
    }

    // Semantic Fallback (e.g. Blind Viva descriptive oral answer) — never default unrecognized to 'correct'
    const semanticVerdict: VivaVerdict =
        rawVerdict === 'correct' ? 'correct' : rawVerdict === 'skipped' ? 'skipped' : 'wrong';

    return {
        shouldScore: true,
        action: normalizedAction,
        verifiedVerdict: semanticVerdict,
        verifiedBy: 'ai_semantic',
        selectedLetter,
        studentAnswerSummary: studentAnswerSummary || (semanticVerdict === 'skipped' ? 'Skipped' : 'Spoken answer'),
        targetQuestionNumber,
        wasOverriddenByGroundTruth: false,
        resolvedKey,
    };
}

export function getExplanationSummary(q: Question, maxChars = 420): string {
    if (hasV4Explanation(q)) {
        return flattenExplanationV4ToText(
            q.explanation_v4,
            'bilingual',
            q.render_meta?.lang_mode ?? 'BI'
        ).slice(0, maxChars);
    }
    const exp = parseExplanationPayload(q.explanation);
    const parts = [
        exp.summary,
        exp.analysis_correct,
        exp.conclusion,
        exp.fact,
    ]
        .map((p) => stripHtmlAndMarkdown(p))
        .filter(Boolean);
    return parts.join(' ').slice(0, maxChars);
}

/**
 * Compact (<2,200 chars), anti-sycophancy, Call-Tool-First Live Viva system instruction
 * so 50-300+ custom quiz questions never overflow the proxy's 6,000-char setup ceiling.
 */
export function buildVivaSystemInstruction(
    quizName: string,
    totalQuestions: number,
    prefs: VivaPreferences,
    useNativeTool: boolean,
    studentFirstName?: string | null
): string {
    const safeName = stripHtmlAndMarkdown(studentFirstName).slice(0, 32);
    const langGuide =
        prefs.language === 'hindi'
            ? 'Speak natural conversational Hindi using feminine grammar ("मैं पूछ रही हूँ", "मैं बताती हूँ").'
            : prefs.language === 'english'
              ? 'Speak crisp, encouraging Indian English.'
              : 'Speak warm Indian Hinglish using feminine Hindi grammar ("मैं पूछ रही हूँ", "चलो अगला सवाल देखते हैं").';

    const styleGuide =
        prefs.questionStyle === 'blind_viva'
            ? 'BLIND VIVA: Read ONLY the question stem — do NOT read options unless the student asks.'
            : 'MCQ MODE: ALWAYS read the question stem AND ALL options (A, B, C, D...) clearly before waiting for the student.';

    const depthGuide =
        prefs.feedbackDepth === 'crisp'
            ? 'Give a 1-2 sentence verdict + exact correct answer.'
            : prefs.feedbackDepth === 'hint_first'
              ? 'If wrong on the first try, give ONE short hint (call clarify) before grading on the second try.'
              : 'State right/wrong clearly, name the exact correct answer, and give a crisp 2-3 sentence exam explanation.';

    const strictGradingRule =
        'STRICT EXAMINER RULE: NEVER flatter or mark wrong, humming ("hmm/uh/um"), silence, or noise as correct. If unclear, call `clarify` (no score) and ask again. ' +
        'If student explicitly says goodbye/disconnect ("bye", "disconnect call", "call band karo", "ab main ja raha hoon", "बाय"), call action="end".';

    const progressionRule = useNativeTool
        ? `CALL-TOOL-FIRST & ZERO-REPETITION PROTOCOL:
- You receive ONLY ONE question at a time in exact test order. Never invent questions or reveal ANSWER_KEY early.
- The moment the student answers, IMMEDIATELY call \`advance_viva_question\` FIRST (before giving your full feedback!) with: question_number, student_choice_letter ("A"-"F" or "NONE"), student_answer_summary, verdict ("correct"|"wrong"|"skipped"|"unclear"|"repeat"), action ("next"|"repeat"|"jump"|"end"|"clarify").
- Wait for the tool response containing \`verified_verdict\` (authoritative!) and the next question.
- Then in ONE single response: (1) speak \`verified_verdict\` + brief explanation for the answered question, (2) ask the next question cleanly, (3) STOP and listen. NEVER repeat a verdict or question twice!`
        : `HANDS-FREE PROGRESSION (THINKING MODE):
- You receive ONLY ONE question at a time. Never invent questions or reveal ANSWER_KEY early.
- After grading strictly and explaining, say "Next question ready" and wait for the app to send the next question. Never repeat yourself.`;

    return [
        `You are ${MINDY_NAME} (she/her), MindFlow's 3D Live Oral Quiz Master built by Aalok (founder of MindFlow).`,
        `Conducting a hands-free voice viva for "${stripHtmlAndMarkdown(quizName).slice(0, 72) || 'Custom Quiz'}" (${totalQuestions} questions total).${safeName ? ` Student: ${safeName}.` : ''}`,
        langGuide,
        styleGuide,
        depthGuide,
        strictGradingRule,
        progressionRule,
        'Speak naturally with zero raw markdown, zero asterisks, and zero bullet symbols.',
    ].join('\n');
}

/**
 * Formats ONE fully hydrated bilingual question payload for deterministic 1-by-1 streaming.
 */
export function formatSingleVivaQuestionPayload(
    q: Question,
    questionNumber1Based: number,
    totalQuestions: number,
    prefs: VivaPreferences,
    options?: { includeAnswerKey?: boolean }
): string {
    const includeAnswerKey = options?.includeAnswerKey !== false;
    const key = resolveQuestionOptionKey(q);
    const stemEn = stripHtmlAndMarkdown(q.question);
    const stemHi = stripHtmlAndMarkdown(q.question_hi);

    let questionBlock = '';
    if (prefs.language === 'english') {
        questionBlock = `QUESTION: ${stemEn || stemHi}`;
    } else if (prefs.language === 'hindi') {
        questionBlock = stemHi
            ? `QUESTION (Hindi): ${stemHi}${stemEn ? `\nQUESTION (English Ref): ${stemEn}` : ''}`
            : `QUESTION: ${stemEn}`;
    } else {
        // Hinglish: include both English and Hindi when available so Mindy understands both seamlessly
        questionBlock = stemHi && stemEn && stemHi !== stemEn
            ? `QUESTION (EN): ${stemEn}\nQUESTION (HI): ${stemHi}`
            : `QUESTION: ${stemEn || stemHi}`;
    }

    const optCount = Math.max(key.englishOptions.length, key.hindiOptions.length);
    let optionsBlock = 'MODE: Blind Viva (do NOT read options unless student explicitly asks).';
    if (prefs.questionStyle === 'with_options' && optCount > 0) {
        const lines: string[] = [];
        for (let i = 0; i < optCount; i++) {
            const letter = OPTION_LETTERS[i] ?? String(i + 1);
            const en = key.englishOptions[i] || '';
            const hi = key.hindiOptions[i] || '';
            if (prefs.language === 'english') {
                lines.push(`${letter}) ${en || hi}`);
            } else if (prefs.language === 'hindi') {
                lines.push(hi ? `${letter}) ${hi}${en && en !== hi ? ` (${en})` : ''}` : `${letter}) ${en}`);
            } else {
                lines.push(hi && en && hi !== en ? `${letter}) ${en} / ${hi}` : `${letter}) ${en || hi}`);
            }
        }
        optionsBlock = `OPTIONS (READ ALL OPTIONS ALOUD CLEARLY):\n${lines.join('\n')}`;
    }

    const correctLabelParts: string[] = [];
    if (key.correctLetter) correctLabelParts.push(`${key.correctLetter})`);
    if (key.englishAnswer) correctLabelParts.push(key.englishAnswer);
    if (key.hindiAnswer && key.hindiAnswer !== key.englishAnswer) {
        correctLabelParts.push(`(${key.hindiAnswer})`);
    }
    const correctLabel = correctLabelParts.join(' ') || stripHtmlAndMarkdown(q.correct);

    const explanation = includeAnswerKey ? getExplanationSummary(q, 380) : '';
    const askDirective =
        prefs.questionStyle === 'with_options'
            ? `Ask Question ${questionNumber1Based} clearly along with ALL options (${OPTION_LETTERS.slice(0, optCount).join(', ')}), then STOP and wait for the student's committed answer.`
            : `Ask ONLY Question ${questionNumber1Based} stem (no options unless asked), then STOP and wait for the student's committed answer.`;

    return [
        `[LIVE VIVA QUESTION ${questionNumber1Based} OF ${totalQuestions}]`,
        questionBlock,
        optionsBlock,
        includeAnswerKey
            ? `[CONFIDENTIAL ANSWER_KEY — DO NOT REVEAL BEFORE STUDENT ANSWERS]: ${correctLabel}`
            : '[ANSWER KEY WITHHELD]: Do NOT guess or congratulate until the student speaks a real option/answer and `advance_viva_question` returns `verified_verdict`.',
        explanation ? `[EXPLANATION NOTES]: ${explanation}` : '',
        askDirective,
    ]
        .filter(Boolean)
        .join('\n');
}

export interface SingleQuestionLiveDoubtInput {
    question: Question;
    userSelectedAnswer?: string | null;
    correctOptionNumber?: number | null;
    languageMode?: 'bilingual' | 'english' | 'hindi';
    studentName?: string | null;
}

/**
 * Builds the grounded <4,600-char Live Voice Tutor system prompt for a single
 * Learning Mode / Solution Review question — loading bilingual stem, bilingual options,
 * exact correct answer, complete 5-key explanation, user's attempt status, and profile name.
 */
export function buildSingleQuestionLiveDoubtPrompt(input: SingleQuestionLiveDoubtInput): {
    systemInstruction: string;
    initialGreetingPrompt: string;
    attemptStatus: 'correct' | 'incorrect' | 'unattempted';
    correctLabel: string;
    userAttemptLabel: string;
} {
    const {
        question,
        userSelectedAnswer,
        correctOptionNumber,
        languageMode = 'bilingual',
        studentName,
    } = input;

    const firstName = stripHtmlAndMarkdown(studentName).split(/\s+/)[0]?.slice(0, 32) || '';
    const key = resolveQuestionOptionKey(question);
    const userSel = resolveSelectedOption(question, userSelectedAnswer);

    const fallbackLetter =
        !key.correctLetter &&
        typeof correctOptionNumber === 'number' &&
        correctOptionNumber >= 1 &&
        correctOptionNumber <= OPTION_LETTERS.length
            ? OPTION_LETTERS[correctOptionNumber - 1]
            : null;
    const finalCorrectLetter = key.correctLetter ?? fallbackLetter;

    const correctLabel = [
        finalCorrectLetter ? `${finalCorrectLetter})` : '',
        key.englishAnswer,
        key.hindiAnswer && key.hindiAnswer !== key.englishAnswer ? `(${key.hindiAnswer})` : '',
    ]
        .filter(Boolean)
        .join(' ');

    const hasUserAttempt = Boolean(userSelectedAnswer && stripHtmlAndMarkdown(userSelectedAnswer));
    const isCorrectAttempt =
        hasUserAttempt &&
        !key.isDeleted &&
        ((userSel.index >= 0 && key.correctIndices.includes(userSel.index)) ||
            (Boolean(userSel.letter) &&
                key.correctIndices.includes(OPTION_LETTERS.indexOf(userSel.letter as (typeof OPTION_LETTERS)[number]))) ||
            normalizeForMatch(userSelectedAnswer) === normalizeForMatch(question.correct));

    const attemptStatus: 'correct' | 'incorrect' | 'unattempted' = !hasUserAttempt
        ? 'unattempted'
        : isCorrectAttempt
          ? 'correct'
          : 'incorrect';

    const userAttemptLabel = !hasUserAttempt
        ? 'Not attempted yet'
        : [
              userSel.letter ? `${userSel.letter})` : '',
              userSel.englishText,
              userSel.hindiText && userSel.hindiText !== userSel.englishText ? `(${userSel.hindiText})` : '',
          ]
              .filter(Boolean)
              .join(' ');

    const stemEn = stripHtmlAndMarkdown(question.question).slice(0, 520);
    const stemHi = stripHtmlAndMarkdown(question.question_hi).slice(0, 520);
    const optCount = Math.max(key.englishOptions.length, key.hindiOptions.length);
    const optionLines: string[] = [];
    for (let i = 0; i < optCount; i++) {
        const letter = OPTION_LETTERS[i] ?? String(i + 1);
        const en = (key.englishOptions[i] || '').slice(0, 140);
        const hi = (key.hindiOptions[i] || '').slice(0, 140);
        optionLines.push(hi && en && hi !== en ? `${letter}) ${en} | ${hi}` : `${letter}) ${en || hi}`);
    }

    const parsedExp = parseExplanationPayload(question.explanation);
    const expSections = hasV4Explanation(question)
        ? [
              flattenExplanationV4ToText(
                  question.explanation_v4,
                  'bilingual',
                  question.render_meta?.lang_mode ?? 'BI'
              ).slice(0, 1400),
          ].filter(Boolean)
        : [
              parsedExp.summary ? `Summary: ${stripHtmlAndMarkdown(parsedExp.summary).slice(0, 320)}` : '',
              parsedExp.analysis_correct
                  ? `Why Correct: ${stripHtmlAndMarkdown(parsedExp.analysis_correct).slice(0, 480)}`
                  : '',
              parsedExp.analysis_incorrect
                  ? `Why Others Wrong: ${stripHtmlAndMarkdown(parsedExp.analysis_incorrect).slice(0, 420)}`
                  : '',
              parsedExp.conclusion ? `Takeaway: ${stripHtmlAndMarkdown(parsedExp.conclusion).slice(0, 220)}` : '',
              parsedExp.fact ? `Exam Fact: ${stripHtmlAndMarkdown(parsedExp.fact).slice(0, 220)}` : '',
          ].filter(Boolean);

    const metaBits = [
        question.classification?.subject || question.subject,
        question.classification?.topic || question.topic,
        question.sourceInfo?.examName || question.examName,
        question.sourceInfo?.examYear || question.examYear,
    ]
        .filter(Boolean)
        .join(' · ');

    const langRule =
        languageMode === 'hindi'
            ? 'Speak primarily in warm, conversational Hindi with clear exam terms.'
            : languageMode === 'english'
              ? 'Speak in clear, warm, exam-focused Indian English.'
              : 'Speak in warm, natural South-Delhi Hinglish (Hindi + easy English exam terms), switching cleanly to pure Hindi or English if the student asks.';

    const systemInstruction = [
        `You are ${MINDY_NAME} (she/her), MindFlow's 3D AI Doubt Tutor built by Aalok (founder of MindFlow). Always use feminine Hindi grammar ("मैं समझा रही हूँ", "मैं बताती हूँ") when speaking Hindi/Hinglish.`,
        `You are helping the student resolve doubts on ONE specific MCQ from their quiz. Stay grounded in the question context below, diagnose distractor traps, share 5-second memory tricks when helpful, and speak naturally with ZERO raw markdown or asterisks.`,
        langRule,
        firstName ? `<student_profile>\nName: ${firstName}\n</student_profile>` : '',
        `<question_context>`,
        metaBits ? `Meta: ${metaBits}` : '',
        stemEn ? `Question (English): ${stemEn}` : '',
        stemHi ? `Question (Hindi): ${stemHi}` : '',
        optionLines.length > 0 ? `Options (English | Hindi):\n${optionLines.join('\n')}` : '',
        `Official Correct Answer: ${correctLabel}`,
        `Student Attempt Status: ${attemptStatus.toUpperCase()} — Selected: ${userAttemptLabel}`,
        expSections.length > 0 ? `Reference Explanation:\n${expSections.join('\n')}` : '',
        `</question_context>`,
    ]
        .filter(Boolean)
        .join('\n')
        .slice(0, 4600);

    const namePrefix = firstName ? `${firstName}, ` : '';
    const initialGreetingPrompt =
        attemptStatus === 'incorrect'
            ? `Greet ${firstName || 'the student'} warmly in 1-2 short natural sentences, briefly note that they picked ${userAttemptLabel} while the correct answer is ${correctLabel}, and ask what specific confusion they want to clear on this question.`
            : attemptStatus === 'correct'
              ? `Congratulate ${firstName || 'the student'} warmly in 1-2 short natural sentences on getting ${correctLabel} right, and ask what concept, trap option, or memory trick they want to discuss on this question.`
              : `Greet ${namePrefix}warmly in 1-2 short natural sentences and ask what doubt they have on this question (the official answer is ${correctLabel}).`;

    return {
        systemInstruction,
        initialGreetingPrompt,
        attemptStatus,
        correctLabel,
        userAttemptLabel,
    };
}
