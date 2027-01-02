import React, { useEffect, useState } from 'react';
import { Check, ChevronDown, X, EyeOff, Strikethrough } from 'lucide-react';
import { cn } from '../../../utils/cn';
import { MarkdownRenderer } from '../../../components/ui/MarkdownRenderer';
import { formatOptionText } from '../utils/questionFormatter';
import { getBiTextParts } from '../utils/quizV4Adapter';
import { resolveOptionRationaleVisibility } from '../utils/optionRationalePolicy';
import { triggerHaptic } from '@/lib/haptics';
import type { BiText, LangMode } from '@/types/quizV4';

/**
 * Props for the QuizOption component.
 */
interface QuizOptionProps {
    /** The option text (English). */
    option: string;
    /** The option text (Hindi), optional. */
    option_hi?: string;
    /** Zero-based index for accessible strike-through test ids. */
    optionIndex?: number;
    /** Whether this option is currently selected by the user. */
    isSelected: boolean;
    /** Whether this option is the correct answer. */
    isCorrect: boolean;
    /** Whether the question has been answered (reveals state in Learning Mode). */
    isAnswered: boolean;
    /** Whether the option is hidden (e.g., via 50:50 Lifeline). */
    isHidden: boolean;
    /** Whether the quiz is in Mock Mode (affects visual feedback). */
    isMockMode: boolean;
    /** Display language filter ('bilingual' | 'en' | 'hi'). Defaults to 'bilingual'. */
    languageMode?: 'bilingual' | 'en' | 'hi';
    /** Locks option display to English-only (e.g., for English Grammar / RC questions). */
    forceEnglishOnly?: boolean;
    /** Locks option display to native Hindi/regional track when Hindi option text exists. */
    forceHindiOnly?: boolean;
    /** Pen-and-paper (BPSC / UPPSC) elimination strike-through toggle support. */
    allowStrikeThrough?: boolean;
    /** Whether the student has struck through this option locally. */
    isStruckThrough?: boolean;
    /** Toggle strike-through state locally without selecting the option. */
    onToggleStrikeThrough?: () => void;
    /** Optional concise rationale for the correct option revealed strictly when `isAnswered && !isMockMode && isCorrect`. */
    whyCorrect?: BiText | null;
    /** Optional v4 distractor explanation revealed on the clicked wrong option or via 1-tap peek on collapsed distractors. */
    whyWrong?: BiText | null;
    /** True when the question's official board key is deleted (suppresses inline rationales). */
    isDeletedKey?: boolean;
    /** Per-question language lock used to localize `whyCorrect` / `whyWrong`. */
    langMode?: LangMode;
    /** Click handler. */
    onClick: () => void;
}

/**
 * A selectable answer button for the quiz, wrapped in React.memo to prevent
 * unnecessary re-renders when timer ticks or sibling options change.
 */
export const QuizOption: React.FC<QuizOptionProps> = React.memo(({
    option,
    option_hi,
    optionIndex = 0,
    isSelected,
    isCorrect,
    isAnswered,
    isHidden,
    isMockMode,
    languageMode = 'bilingual',
    forceEnglishOnly = false,
    forceHindiOnly = false,
    allowStrikeThrough = false,
    isStruckThrough = false,
    onToggleStrikeThrough,
    whyCorrect = null,
    whyWrong = null,
    isDeletedKey = false,
    langMode = 'BI',
    onClick
}) => {
    const [isPeekOpen, setIsPeekOpen] = useState(false);

    useEffect(() => {
        setIsPeekOpen(false);
    }, [option, isAnswered]);
    // Default base styles
    let containerClass = "bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 hover:border-indigo-300 hover:bg-gray-50 dark:bg-gray-900 dark:hover:bg-slate-800 dark:bg-slate-800/50 active:scale-[0.98] active:bg-slate-100/80 dark:active:bg-slate-800 cursor-pointer relative select-none touch-manipulation";
    let icon: React.ReactNode = <div className="w-5 h-5 rounded-full border-2 border-gray-300 dark:border-gray-600 transition-colors group-hover:border-indigo-400 flex-shrink-0" />;
    let textClass = "text-gray-700 dark:text-gray-200";
    let animationClass = "";

    const effectiveStruck = Boolean(allowStrikeThrough && isStruckThrough && !isSelected && !isAnswered && !isHidden);

    // --- MOCK MODE LOGIC ---
    if (isMockMode) {
        if (isSelected) {
            containerClass = "bg-indigo-50 dark:bg-indigo-900/20 border-indigo-600 ring-1 ring-indigo-600 active:scale-[0.98] relative select-none touch-manipulation";
            icon = <div className="w-5 h-5 rounded-full border-[5px] border-indigo-600 flex-shrink-0" />;
            textClass = "text-indigo-800 dark:text-indigo-300 font-medium";
        } else if (effectiveStruck) {
            containerClass = "bg-slate-50/70 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 opacity-55 relative select-none touch-manipulation";
            textClass = "text-slate-400 dark:text-slate-500 line-through decoration-slate-400 decoration-2";
        }
    }
    // --- LEARNING MODE LOGIC ---
    else {
        icon = null;

        if (isHidden) {
             containerClass = "bg-gray-50 dark:bg-gray-900 border-gray-100 dark:border-gray-800 opacity-60 cursor-not-allowed shadow-none relative select-none";
             textClass = "text-gray-400 dark:text-slate-500 line-through decoration-gray-300 decoration-2 select-none";
             icon = <div className="absolute right-4"><EyeOff className="w-5 h-5 text-gray-300" /></div>;
        }
        else if (isAnswered) {
            containerClass = "cursor-default relative select-none";

            if (isCorrect && isSelected) {
                containerClass = "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 ring-1 ring-emerald-500 relative select-none";
                textClass = "text-emerald-950 dark:text-emerald-200 font-medium";
                icon = (
                    <div className="flex-shrink-0 bg-emerald-500 rounded-full p-1 shadow-sm">
                        <Check className="w-4 h-4 text-white" />
                    </div>
                );
                animationClass = "shadow-sm";

            } else if (isSelected) {
                containerClass = "bg-red-50 dark:bg-red-950/40 border-red-500 ring-1 ring-red-500 relative select-none";
                textClass = "text-red-950 dark:text-red-200 font-medium";
                icon = (
                    <div className="flex-shrink-0 bg-red-500 rounded-full p-1 shadow-sm">
                        <X className="w-4 h-4 text-white" />
                    </div>
                );
                animationClass = "animate-shake";

            } else if (isCorrect) {
                 containerClass = "bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-400 dark:border-emerald-500/70 border-dashed relative select-none";
                 textClass = "text-emerald-900 dark:text-emerald-200";
                 icon = (
                    <div className="flex-shrink-0 border-2 border-emerald-500 rounded-full p-0.5">
                         <Check className="w-3 h-3 text-emerald-500" />
                    </div>
                 );
            } else {
                 containerClass = "bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-700 relative select-none";
            }
        } else if (isSelected) {
            containerClass = "bg-indigo-50 dark:bg-indigo-900/20 border-indigo-600 relative select-none";
            textClass = "text-indigo-900 dark:text-indigo-200 font-medium";
        } else if (effectiveStruck) {
            containerClass = "bg-slate-50/70 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 opacity-55 relative select-none touch-manipulation";
            textClass = "text-slate-400 dark:text-slate-500 line-through decoration-slate-400 decoration-2";
        }
    }

    const showStrikeControl = Boolean(
        allowStrikeThrough && onToggleStrikeThrough && !isHidden && (isMockMode || !isAnswered)
    );
    const optionLetter = String.fromCharCode(65 + Math.max(0, Math.trunc(optionIndex)));
    // DEC-0093: English-subject lock applies to stem/options only; explanations follow user's languageMode
    const effectiveUiLang = forceHindiOnly ? 'hi' : languageMode;

    const whyCorrectParts =
        !isMockMode && isAnswered && !isDeletedKey && isCorrect && whyCorrect
            ? getBiTextParts(whyCorrect, effectiveUiLang, langMode, false)
            : { primary: '', secondary: null };
    const whyWrongParts =
        !isMockMode && isAnswered && !isDeletedKey && !isCorrect && whyWrong
            ? getBiTextParts(whyWrong, effectiveUiLang, langMode, false)
            : { primary: '', secondary: null };

    const rationaleVisibility = resolveOptionRationaleVisibility({
        isAnswered,
        isMockMode,
        isDeleted: isDeletedKey,
        isCorrect,
        isSelected,
        hasWhyCorrect: Boolean(whyCorrectParts.primary),
        hasWhyWrong: Boolean(whyWrongParts.primary),
        isPeekOpen,
    });

    const isUnselectedWrongAnswered = Boolean(!isMockMode && isAnswered && !isSelected && !isCorrect);
    const isCardPeekable = rationaleVisibility.canPeekWrong;
    const isCardDisabled = isHidden || (!isMockMode && isAnswered && !isCardPeekable);

    const effectiveContainerClass = isUnselectedWrongAnswered
        ? isCardPeekable
            ? `${containerClass} cursor-pointer hover:border-slate-300 dark:hover:border-slate-600 active:scale-[0.99] touch-manipulation ${
                  isPeekOpen ? '' : 'opacity-80 hover:opacity-100'
              }`
            : `${containerClass} opacity-50`
        : containerClass;

    const handleCardClick = () => {
        if (isHidden) return;
        if (!isMockMode && isAnswered) {
            if (isCardPeekable) {
                triggerHaptic('selection');
                setIsPeekOpen((prev) => !prev);
            }
            return;
        }
        onClick();
    };

    const peekCueLabel =
        effectiveUiLang === 'hi'
            ? isPeekOpen
                ? 'छिपाएँ'
                : 'क्यों गलत?'
            : isPeekOpen
              ? 'Hide'
              : 'Why wrong?';

    return (
        <div className="flex items-stretch gap-1.5">
            <button
                type="button"
                data-testid={`quiz-option-card-${optionIndex}`}
                onClick={handleCardClick}
                disabled={isCardDisabled}
                aria-pressed={isCardPeekable ? undefined : isSelected}
                aria-expanded={isCardPeekable ? isPeekOpen : undefined}
                className={cn(
                    "flex-1 min-w-0 min-h-[56px] text-left p-3.5 sm:p-4 rounded-2xl border-2 transition-all duration-150 flex flex-col justify-center group",
                    effectiveContainerClass,
                    animationClass
                )}
            >
                <div
                    className={cn(
                        "w-full flex items-center gap-3 sm:gap-3.5",
                        isUnselectedWrongAnswered && isCardPeekable && !isPeekOpen && "opacity-85"
                    )}
                >
                    {/* Option Letter Badge (A–E) */}
                    <span
                        aria-hidden="true"
                        className={cn(
                            "w-7 h-7 rounded-lg text-xs font-black inline-flex items-center justify-center shrink-0 transition-colors border",
                            isAnswered && !isMockMode
                                ? isSelected && isCorrect
                                    ? "bg-emerald-600 text-white border-emerald-600"
                                    : isSelected
                                      ? "bg-rose-600 text-white border-rose-600"
                                      : isCorrect
                                        ? "bg-emerald-100 text-emerald-800 border-emerald-400 dark:bg-emerald-950/60 dark:text-emerald-200"
                                        : "bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700"
                                : isSelected
                                  ? "bg-indigo-600 text-white border-indigo-600"
                                  : "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 group-hover:border-indigo-400"
                        )}
                    >
                        {optionLetter}
                    </span>

                    {/* Left Icon (Only shown in Mock Mode for radio-button feel) */}
                    {isMockMode && (
                        <div className="flex-shrink-0">
                            {icon}
                        </div>
                    )}

                    {/* Option Content (English / Hindi / Bilingual) */}
                    <div className="flex-1 min-w-0">
                        {(() => {
                            const cleanEn = String(option ?? '').trim();
                            const cleanHi = typeof option_hi === 'string' ? option_hi.trim() : '';
                            const hasHi = Boolean(cleanHi);
                            const isDistinctHi = hasHi && cleanHi.toLowerCase() !== cleanEn.toLowerCase();

                            const showEn = forceEnglishOnly
                                ? Boolean(cleanEn) || !hasHi
                                : forceHindiOnly && hasHi
                                  ? false
                                  : languageMode !== 'hi' || !hasHi;

                            const showHi = forceEnglishOnly
                                ? !cleanEn && hasHi
                                : forceHindiOnly && hasHi
                                  ? true
                                  : languageMode === 'hi'
                                    ? hasHi
                                    : languageMode === 'bilingual'
                                      ? Boolean(cleanEn)
                                          ? isDistinctHi
                                          : hasHi
                                      : false;

                            return (
                                <>
                                    {showEn && (
                                        <div
                                            className={cn(
                                                'leading-snug transition-colors text-[1em] font-poppins selectable-text',
                                                textClass
                                            )}
                                        >
                                            <MarkdownRenderer
                                                content={formatOptionText(option)}
                                                className="!text-current"
                                            />
                                        </div>
                                    )}
                                    {showHi && option_hi && (
                                        <div
                                            lang="hi"
                                            className={cn(
                                                'font-hindi transition-opacity selectable-text',
                                                !showEn
                                                    ? cn('leading-snug text-[1em]', textClass)
                                                    : 'mt-1 opacity-80 group-hover:opacity-100 text-[0.95em]',
                                                (isHidden || effectiveStruck) && 'line-through'
                                            )}
                                        >
                                            <MarkdownRenderer
                                                content={formatOptionText(option_hi)}
                                                className="!text-current"
                                            />
                                        </div>
                                    )}
                                </>
                            );
                        })()}
                    </div>

                    {/* Right Icon (Feedback icon in Learning Mode, or 1-tap peek cue on collapsed wrong options) */}
                    {!isMockMode && icon}
                    {isCardPeekable && (
                        <span
                            data-testid={`option-peek-toggle-${optionIndex}`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-[0.72em] font-semibold text-slate-600 dark:text-slate-300 shrink-0 select-none"
                        >
                            <span>{peekCueLabel}</span>
                            <ChevronDown
                                className={cn(
                                    'w-3.5 h-3.5 transition-transform duration-150',
                                    isPeekOpen && 'rotate-180'
                                )}
                                aria-hidden="true"
                            />
                        </span>
                    )}
                </div>

                {/* Inline Why-Correct Note — strictly INSIDE the correct option card (`em`-scaled for zoom) */}
                {rationaleVisibility.showWhyCorrect && whyCorrectParts.primary && (
                    <div
                        data-testid={`option-why-correct-${optionIndex}`}
                        className="w-full mt-2.5 pt-2 border-t border-emerald-200/80 dark:border-emerald-800/60 text-emerald-950/90 dark:text-emerald-100/95 text-[0.84em] leading-relaxed font-normal selectable-text"
                    >
                        <MarkdownRenderer
                            content={whyCorrectParts.primary}
                            className="!text-current [&_p]:mb-0"
                        />
                        {whyCorrectParts.secondary && (
                            <div lang="hi" className="mt-1 text-[0.8em] leading-[1.68] opacity-90">
                                <MarkdownRenderer
                                    content={whyCorrectParts.secondary}
                                    className="!text-current [&_p]:mb-0"
                                />
                            </div>
                        )}
                    </div>
                )}

                {/* Inline Distractor Note — strictly INSIDE the clicked or peeked wrong option card (`em`-scaled for zoom) */}
                {rationaleVisibility.showWhyWrong && whyWrongParts.primary && (
                    <div
                        data-testid={`option-why-wrong-${optionIndex}`}
                        className={cn(
                            'w-full mt-2.5 pt-2 border-t text-[0.84em] leading-relaxed font-normal selectable-text',
                            isSelected && !isCorrect
                                ? 'border-red-200/80 dark:border-red-800/60 text-red-900/90 dark:text-red-200/90'
                                : 'border-slate-200/80 dark:border-slate-700/70 text-slate-600 dark:text-slate-300'
                        )}
                    >
                        <MarkdownRenderer content={whyWrongParts.primary} className="!text-current [&_p]:mb-0" />
                        {whyWrongParts.secondary && (
                            <div lang="hi" className="mt-1 text-[0.8em] leading-[1.68] opacity-85">
                                <MarkdownRenderer content={whyWrongParts.secondary} className="!text-current [&_p]:mb-0" />
                            </div>
                        )}
                    </div>
                )}
            </button>

            {showStrikeControl && (
                <button
                    type="button"
                    onClick={onToggleStrikeThrough}
                    aria-pressed={effectiveStruck}
                    aria-label={effectiveStruck ? `Restore option ${optionIndex + 1}` : `Eliminate option ${optionIndex + 1}`}
                    title={effectiveStruck ? 'Restore option' : 'Strike through option'}
                    data-testid={`option-strikethrough-btn-${optionIndex}`}
                    className={cn(
                        'min-w-[44px] min-h-[44px] px-2 rounded-2xl border-2 flex items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0',
                        effectiveStruck
                            ? 'bg-slate-200 dark:bg-slate-800 border-slate-400 dark:border-slate-600 text-slate-700 dark:text-slate-200'
                            : 'bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:border-slate-300'
                    )}
                >
                    <Strikethrough className="w-4 h-4" aria-hidden="true" />
                </button>
            )}
        </div>
    );
});

QuizOption.displayName = 'QuizOption';
