/**
 * @file optionRationalePolicy.ts
 * @description Single Source of Truth (SSOT) for selective inline option rationales
 * across MindFlow Learning Quiz (`QuizQuestionDisplay` / `QuizOption`) and Mock Test
 * Solution Viewer (`UnifiedSolutionViewerView`).
 *
 * Behavioral Contract:
 * - User selects CORRECT option -> expand ONLY the correct option's inline `whyCorrect`.
 *   All wrong options remain cleanly collapsed behind an optional 1-tap peek toggle.
 * - User selects WRONG option -> expand ONLY the selected wrong option's `whyWrong`
 *   AND the correct option's `whyCorrect` (1-wrong + 1-right focused pair). Remaining
 *   unselected wrong options stay collapsed behind an optional 1-tap peek toggle.
 * - Skipped / unattempted in Solution Viewer -> expand ONLY the correct option's
 *   `whyCorrect`; all wrong options stay collapsed behind an optional 1-tap peek toggle.
 * - Mock Mode (pre-submission) or Deleted Official Key -> never reveal rationales.
 */

import type { Question } from '@/types/models';
import type { BiText, LangMode, OptionIdV4, UiLangMode } from '@/types/quizV4';
import { getBiTextParts, hasV4Explanation } from './quizV4Adapter';
import {
    parseExplanationPayload,
    splitBilingualMarkdown,
    type ExplanationLanguageMode,
} from './explanationParser';

export interface ResolvedInlineWhyCorrect {
    /** Localized BiText / markdown string to display inside the correct option card. */
    value: BiText | null;
    /** True when `value` came directly from `question.explanation_v4.hook` (so v4 card hides duplicate hook). */
    sourcedFromV4Hook: boolean;
    /** True when `value` came directly from legacy v3 `explanation.summary` (so v3 card hides duplicate summary). */
    sourcedFromV3Summary: boolean;
}

export interface OptionRationaleVisibility {
    /** Show inline why-correct explanation inside this option card. */
    showWhyCorrect: boolean;
    /** Show inline why-wrong distractor explanation inside this option card. */
    showWhyWrong: boolean;
    /** True when this is an unselected wrong option with available `whyWrong` that can be 1-tap toggled. */
    canPeekWrong: boolean;
    /** True when the inline note is expanded automatically (vs manual peek). */
    isAutoExpanded: boolean;
}

const BARE_OPTION_LABEL_RE =
    /^(?:correct\s*(?:answer|option)\s*(?:is)?\s*[:\-–—]?\s*)?(?:\(?[A-Fa-f1-6]\)?\.?|option\s*\(?[A-Fa-f1-6]\)?\.?)\s*$/i;

const toExplanationLangMode = (uiLang: UiLangMode): ExplanationLanguageMode =>
    uiLang === 'en' ? 'english' : uiLang === 'hi' ? 'hindi' : 'bilingual';

/**
 * Resolves the concise inline rationale for the correct option card, with deduplication flags
 * so the main explanation panel directly below never repeats the exact same text.
 */
export function resolveInlineWhyCorrect(
    question: Partial<Question> | null | undefined,
    correctOptionId: OptionIdV4 | null,
    uiLang: UiLangMode,
    langMode: LangMode
): ResolvedInlineWhyCorrect {
    if (!question) {
        return { value: null, sourcedFromV4Hook: false, sourcedFromV3Summary: false };
    }

    // 1. Primary v4 SSOT: concise 1-sentence editorial hook
    if (hasV4Explanation(question) && question.explanation_v4?.hook) {
        const hookParts = getBiTextParts(question.explanation_v4.hook, uiLang, langMode, false);
        if (hookParts.primary) {
            return {
                value: question.explanation_v4.hook,
                sourcedFromV4Hook: true,
                sourcedFromV3Summary: false,
            };
        }
    }

    // 2. Explicit per-slot rationale if authored directly on the correct option ID
    if (correctOptionId && question.options_why_wrong?.[correctOptionId]) {
        const slotEntry = question.options_why_wrong[correctOptionId] ?? null;
        if (slotEntry) {
            const slotParts = getBiTextParts(slotEntry, uiLang, langMode, false);
            if (slotParts.primary) {
                return {
                    value: slotEntry,
                    sourcedFromV4Hook: false,
                    sourcedFromV3Summary: false,
                };
            }
        }
    }

    // 3. Legacy v3 fallback: concise substantive `explanation.summary`
    if (!hasV4Explanation(question) && question.explanation) {
        const parsed = parseExplanationPayload(question.explanation);
        const rawSummary = parsed.summary?.trim();
        if (rawSummary) {
            const localized = splitBilingualMarkdown(
                rawSummary,
                toExplanationLangMode(uiLang)
            ).trim();
            // Skip bare labels like "Option A" or "B" that add no explanation value
            if (
                localized.length >= 16 &&
                localized.length <= 320 &&
                !BARE_OPTION_LABEL_RE.test(localized)
            ) {
                const hasOtherV3Sections = Boolean(
                    parsed.analysis_correct?.trim() ||
                        parsed.analysis_incorrect?.trim() ||
                        parsed.conclusion?.trim() ||
                        parsed.fact?.trim()
                );
                return {
                    value: localized,
                    sourcedFromV4Hook: false,
                    sourcedFromV3Summary: hasOtherV3Sections,
                };
            }
        }
    }

    return { value: null, sourcedFromV4Hook: false, sourcedFromV3Summary: false };
}

/**
 * Pure deterministic visibility policy for a single option card's inline rationale.
 */
export function resolveOptionRationaleVisibility(params: {
    isAnswered: boolean;
    isMockMode: boolean;
    isDeleted?: boolean;
    isCorrect: boolean;
    isSelected: boolean;
    hasWhyCorrect: boolean;
    hasWhyWrong: boolean;
    isPeekOpen: boolean;
}): OptionRationaleVisibility {
    const {
        isAnswered,
        isMockMode,
        isDeleted = false,
        isCorrect,
        isSelected,
        hasWhyCorrect,
        hasWhyWrong,
        isPeekOpen,
    } = params;

    if (isMockMode || !isAnswered || isDeleted) {
        return {
            showWhyCorrect: false,
            showWhyWrong: false,
            canPeekWrong: false,
            isAutoExpanded: false,
        };
    }

    if (isCorrect) {
        return {
            showWhyCorrect: hasWhyCorrect,
            showWhyWrong: false,
            canPeekWrong: false,
            isAutoExpanded: hasWhyCorrect,
        };
    }

    if (isSelected) {
        return {
            showWhyCorrect: false,
            showWhyWrong: hasWhyWrong,
            canPeekWrong: false,
            isAutoExpanded: hasWhyWrong,
        };
    }

    // Unselected wrong option: collapsed by default, 1-tap peekable when `whyWrong` exists
    return {
        showWhyCorrect: false,
        showWhyWrong: hasWhyWrong && isPeekOpen,
        canPeekWrong: hasWhyWrong,
        isAutoExpanded: false,
    };
}
