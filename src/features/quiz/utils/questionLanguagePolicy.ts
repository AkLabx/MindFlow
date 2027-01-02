import type { Question } from '@/types/models';
import {
    isLanguageTrackSubject,
    stripLanguageTrackStemPrefix,
} from '@/features/mock-tests/utils/testBlueprint';
import {
    hasDevanagariInExplanation,
    parsePassageQuestion,
    type ParsedPassageQuestion,
} from './passageParser';
import type { ExplanationLanguageMode } from './explanationParser';

export type NormalizedLanguageMode = 'en' | 'hi' | 'bilingual';
export type AnyLanguageMode = NormalizedLanguageMode | 'english' | 'hindi';

const ENGLISH_ONLY_SUBJECT_SET = new Set([
    'english',
    'english language',
    'english comprehension',
    'general english',
    'english grammar',
    'english literature',
    'english language & comprehension',
    'english language and comprehension',
]);

/**
 * Normalizes any UI language mode token (`'en' | 'hi' | 'bilingual' | 'english' | 'hindi'`)
 * into the canonical `'en' | 'hi' | 'bilingual'` form.
 */
export function normalizeLanguageViewMode(
    mode?: AnyLanguageMode | null
): NormalizedLanguageMode {
    if (mode === 'en' || mode === 'english') return 'en';
    if (mode === 'hi' || mode === 'hindi') return 'hi';
    return 'bilingual';
}

/**
 * Converts any UI language mode token into the `<QuizExplanation />` mode
 * (`'english' | 'hindi' | 'bilingual'`).
 */
export function toExplanationLanguageMode(
    mode?: AnyLanguageMode | null
): ExplanationLanguageMode {
    const normalized = normalizeLanguageViewMode(mode);
    if (normalized === 'en') return 'english';
    if (normalized === 'hi') return 'hindi';
    return 'bilingual';
}

/**
 * Returns `true` when the question belongs to an English-language subject
 * (Grammar, Spot the Error, Vocabulary, Reading Comprehension, English Literature).
 * Stems, passages, options, TTS, and Copy remain strictly in English even if legacy
 * `question_hi` / `options_hi` columns are populated in Supabase.
 */
export function isEnglishOnlySubject(subject?: string | null): boolean {
    const normalized = String(subject ?? '').trim().toLowerCase();
    if (!normalized) return false;
    return ENGLISH_ONLY_SUBJECT_SET.has(normalized);
}

export function isEnglishOnlyQuestion(question?: Partial<Question> | null): boolean {
    if (!question) return false;
    return isEnglishOnlySubject(question.subject ?? question.classification?.subject);
}

export interface ResolvedOptionLanguageDisplay {
    showEnglishOption: boolean;
    showHindiOption: boolean;
}

export interface ResolvedQuestionLanguagePresentation {
    normalizedMode: NormalizedLanguageMode;
    explanationLanguageMode: ExplanationLanguageMode;
    isEnglishLocked: boolean;
    isHindiTrackLocked: boolean;
    showEnglishStem: boolean;
    showHindiStem: boolean;
    englishStemText: string;
    hindiStemText: string;
    activePassage: ParsedPassageQuestion | null;
    hasHindiExplanation: boolean;
    ttsLang: 'en-IN' | 'hi-IN';
    ttsText: string;
    /** Subtle pill text for Mock CBT when user has HI/Bilingual active on an English question. */
    englishMockBadgeLabel: string | null;
    /** Subtle pill text for Learning & Solution views showing that Explanations still honor HI/Bilingual. */
    englishExplanationCueLabel: string | null;
    getOptionDisplay: (option: string, optionHi?: string | null) => ResolvedOptionLanguageDisplay;
}

/**
 * Single Source of Truth (SSOT) for rendering bilingual questions, passages, options,
 * explanations, TTS, and Copy text across all CBT shells, Learning mode, Result Hub,
 * and Full Solution Viewer.
 *
 * Guarantees:
 * 1. `subject = 'English'` questions ALWAYS render stems, passages, and options in English-only
 *    regardless of `languageMode` or legacy `question_hi`/`options_hi` values.
 * 2. Part-I Hindi/Urdu/Bengali language-track questions preserve their native script.
 * 3. Any subject missing `question_hi` or `options_hi[i]` seamlessly falls back to English.
 * 4. Explanations ALWAYS honor the user's selected `languageMode` (`en` / `hi` / `bilingual`).
 */
export function resolveQuestionLanguagePresentation(
    question: Partial<Question> | null | undefined,
    mode?: AnyLanguageMode | null
): ResolvedQuestionLanguagePresentation {
    const normalizedMode = normalizeLanguageViewMode(mode);
    const explanationLanguageMode = toExplanationLanguageMode(normalizedMode);
    const subject = question?.subject ?? question?.classification?.subject;

    const cleanedEnStem = stripLanguageTrackStemPrefix(question?.question || '');
    const rawHiStem = stripLanguageTrackStemPrefix(question?.question_hi || '');
    const hasEnStem = cleanedEnStem.trim().length > 0;
    const hasHiStem = rawHiStem.trim().length > 0;

    const isEnglishLocked = isEnglishOnlySubject(subject);
    const isHindiTrackLocked = !isEnglishLocked && isLanguageTrackSubject(subject) && hasHiStem;

    let showEnglishStem: boolean;
    let showHindiStem: boolean;

    if (isEnglishLocked) {
        // Strictly English-only for stem/passage; only fall back to rawHiStem if EN is completely empty.
        showEnglishStem = hasEnStem;
        showHindiStem = !hasEnStem && hasHiStem;
    } else if (isHindiTrackLocked) {
        showEnglishStem = false;
        showHindiStem = hasHiStem;
    } else {
        showEnglishStem = (normalizedMode !== 'hi' || !hasHiStem) && hasEnStem;
        showHindiStem =
            (normalizedMode === 'hi' || normalizedMode === 'bilingual') && hasHiStem;
        // Never render an empty stem when at least one language exists
        if (!showEnglishStem && !showHindiStem) {
            if (hasEnStem) showEnglishStem = true;
            else if (hasHiStem) showHindiStem = true;
        }
    }

    const parsedEnglishPassage = hasEnStem ? parsePassageQuestion(cleanedEnStem) : null;
    const parsedHindiPassage =
        !isEnglishLocked && hasHiStem ? parsePassageQuestion(question?.question_hi) : null;

    const activePassage: ParsedPassageQuestion | null = isEnglishLocked
        ? parsedEnglishPassage
        : isHindiTrackLocked
          ? parsedHindiPassage ?? parsedEnglishPassage
          : showEnglishStem && parsedEnglishPassage
            ? parsedEnglishPassage
            : showHindiStem && parsedHindiPassage
              ? parsedHindiPassage
              : null;

    const englishStemText =
        parsedEnglishPassage && activePassage
            ? parsedEnglishPassage.questionStem
            : cleanedEnStem;
    const hindiStemText =
        parsedHindiPassage && activePassage
            ? parsedHindiPassage.questionStem
            : rawHiStem;

    const hasHindiExplanation =
        hasDevanagariInExplanation(question?.explanation) ||
        hasDevanagariInExplanation(question?.explanation_v4) ||
        hasDevanagariInExplanation(question?.options_why_wrong) ||
        Boolean(String((question as any)?.explanation_hi ?? '').trim());

    const ttsUsesHindi = !isEnglishLocked && showHindiStem && hasHiStem;
    const ttsLang: 'en-IN' | 'hi-IN' = ttsUsesHindi ? 'hi-IN' : 'en-IN';
    const ttsText = ttsUsesHindi ? rawHiStem : cleanedEnStem || rawHiStem;

    const englishMockBadgeLabel =
        isEnglishLocked && normalizedMode !== 'en' ? 'English Only' : null;

    const englishExplanationCueLabel =
        isEnglishLocked && normalizedMode !== 'en'
            ? normalizedMode === 'hi'
                ? 'English Q · Explanation: हिं'
                : 'English Q · Explanation: EN+हिं'
            : null;

    const getOptionDisplay = (
        option: string,
        optionHi?: string | null
    ): ResolvedOptionLanguageDisplay => {
        const cleanEn = String(option ?? '').trim();
        const cleanHi = typeof optionHi === 'string' ? optionHi.trim() : '';

        if (isEnglishLocked) {
            return {
                showEnglishOption: Boolean(cleanEn) || !cleanHi,
                showHindiOption: !cleanEn && Boolean(cleanHi),
            };
        }

        if (isHindiTrackLocked && cleanHi) {
            return {
                showEnglishOption: false,
                showHindiOption: true,
            };
        }

        const hasHiOpt = Boolean(cleanHi);
        const isDistinctHi = hasHiOpt && cleanHi.toLowerCase() !== cleanEn.toLowerCase();

        if (normalizedMode === 'en') {
            return {
                showEnglishOption: Boolean(cleanEn) || !hasHiOpt,
                showHindiOption: !cleanEn && hasHiOpt,
            };
        }

        if (normalizedMode === 'hi') {
            if (hasHiOpt) {
                return { showEnglishOption: false, showHindiOption: true };
            }
            // Graceful fallback to English when Hindi option is missing
            return { showEnglishOption: true, showHindiOption: false };
        }

        // 'bilingual' mode
        return {
            showEnglishOption: Boolean(cleanEn) || !hasHiOpt,
            showHindiOption: Boolean(cleanEn) ? isDistinctHi : hasHiOpt,
        };
    };

    return {
        normalizedMode,
        explanationLanguageMode,
        isEnglishLocked,
        isHindiTrackLocked,
        showEnglishStem,
        showHindiStem,
        englishStemText,
        hindiStemText,
        activePassage,
        hasHindiExplanation,
        ttsLang,
        ttsText,
        englishMockBadgeLabel,
        englishExplanationCueLabel,
        getOptionDisplay,
    };
}

/**
 * Checks whether a question set has any switchable Hindi content (either non-English
 * question/option translations, or bilingual/Hindi explanations when `includeExplanations` is true).
 * Keeping this scoped across the whole paper ensures mixed-subject exams (e.g., SSC CGL Prelims)
 * never abruptly hide the language toggle when entering the English section.
 */
export function hasAnySwitchableHindiContent(
    questions: Array<Partial<Question> | null | undefined>,
    options?: { includeExplanations?: boolean }
): boolean {
    const includeExplanations = Boolean(options?.includeExplanations);
    for (const q of questions) {
        if (!q) continue;
        const englishLocked = isEnglishOnlyQuestion(q);
        if (!englishLocked) {
            if (q.question_hi && q.question_hi.trim().length > 0) return true;
            if (
                Array.isArray(q.options_hi) &&
                q.options_hi.some((opt) => typeof opt === 'string' && opt.trim().length > 0)
            ) {
                return true;
            }
        }
        if (includeExplanations) {
            if (
                hasDevanagariInExplanation(q.explanation) ||
                hasDevanagariInExplanation(q.explanation_v4) ||
                hasDevanagariInExplanation(q.options_why_wrong) ||
                Boolean(String((q as any)?.explanation_hi ?? '').trim())
            ) {
                return true;
            }
        }
    }
    return false;
}
