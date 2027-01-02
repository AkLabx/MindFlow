import React from 'react';
import { AlertTriangle, BadgeCheck, BookmarkCheck, BookMarked, ChevronDown, HelpCircle } from 'lucide-react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { getSubjectAccent } from '../../constants/subjectAccents';
import { getBiTextParts, hasV4Explanation } from '../../utils/quizV4Adapter';
import { BlockRenderer } from './BlockRenderer';
import { BiRichText, getV4ChromeLabels } from './blocks/TextBlocks';
import type { Question } from '@/types/models';
import type { ExplanationV4, LangMode, UiLangMode } from '@/types/quizV4';

export interface QuizExplanationV4Props {
  question?: Partial<Question> | null;
  explanation?: ExplanationV4 | null;
  uiLang?: UiLangMode;
  langMode?: LangMode;
  accentColor?: string;
  /** Optional fallback node rendered when `explanation_v4` is null/empty (e.g., legacy v3). */
  fallback?: React.ReactNode;
  /** Suppresses the top hook card when the hook is already displayed inline inside the correct option. */
  hideHook?: boolean;
  className?: string;
}

/**
 * Editorial v4 explanation surface:
 * Hook -> Polymorphic Blocks (12 types) -> Trap -> Takeaway -> Quick Check (`<details>`) -> subtle footer.
 * Uses MindFlow's existing Light/Dark theme only (Calm warm-paper theme deferred to Phase 8).
 */
export const QuizExplanationV4: React.FC<QuizExplanationV4Props> = ({
  question,
  explanation,
  uiLang = 'bilingual',
  langMode,
  accentColor,
  fallback = null,
  hideHook = false,
  className = '',
}) => {
  const resolvedExp = explanation ?? question?.explanation_v4 ?? null;
  const effectiveCandidate: Partial<Question> = {
    ...question,
    explanation_v4: resolvedExp,
  };

  const subject = question?.subject ?? question?.classification?.subject;
  const subjectMeta = getSubjectAccent(subject);
  const resolvedAccent = accentColor || subjectMeta.hex;
  const resolvedLangMode: LangMode =
    langMode ?? question?.render_meta?.lang_mode ?? subjectMeta.defaultLangMode;
  const labels = getV4ChromeLabels(uiLang, resolvedLangMode);

  if (!hasV4Explanation(effectiveCandidate) || !resolvedExp) {
    if (fallback !== null) return <>{fallback}</>;
    return (
      <div
        data-testid="v4-explanation-empty"
        aria-live="polite"
        className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/40 px-4 py-3 text-[13px] text-slate-500 dark:text-slate-400"
      >
        {labels.explanationComingSoon}
      </div>
    );
  }

  const hasHook =
    !hideHook && Boolean(getBiTextParts(resolvedExp.hook, uiLang, resolvedLangMode, false).primary);
  const hasBlocks = Array.isArray(resolvedExp.blocks) && resolvedExp.blocks.length > 0;
  const hasTrap = Boolean(getBiTextParts(resolvedExp.trap, uiLang, resolvedLangMode, false).primary);
  const hasTakeaway = Boolean(
    getBiTextParts(resolvedExp.takeaway, uiLang, resolvedLangMode, false).primary
  );
  const quickCheckParts = resolvedExp.quick_check
    ? getBiTextParts(resolvedExp.quick_check.q, uiLang, resolvedLangMode, false)
    : { primary: '', secondary: null };
  const quickCheckA = resolvedExp.quick_check
    ? getBiTextParts(resolvedExp.quick_check.a, uiLang, resolvedLangMode, false).primary
    : '';
  const hasQuickCheck = Boolean(quickCheckParts.primary && quickCheckA);

  const tags = Array.isArray(question?.tags)
    ? question!.tags.map((t) => String(t ?? '').trim()).filter(Boolean)
    : [];
  const ncertRef = resolvedExp.ncert_ref?.trim() || '';
  const asOf = question?.as_of?.trim() || '';
  const isVerified = Boolean(question?.verified);
  const hasFooter = Boolean(ncertRef || asOf || isVerified || tags.length > 0);

  // If the hook was already displayed inline inside the correct option and nothing else remains, render nothing cleanly
  if (hideHook && !hasBlocks && !hasTrap && !hasTakeaway && !hasQuickCheck && !hasFooter) {
    return null;
  }

  return (
    <article
      data-testid="quiz-explanation-v4"
      aria-live="polite"
      className={`selectable-text max-w-[640px] w-full space-y-3.5 text-slate-900 dark:text-slate-100 ${className}`}
    >
      {/* 1. Hook */}
      {hasHook && (
        <div
          data-testid="v4-explanation-hook"
          className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900/80 px-4 py-3 border-l-4 shadow-sm"
          style={{ borderLeftColor: resolvedAccent }}
        >
          <BiRichText
            value={resolvedExp.hook}
            uiLang={uiLang}
            langMode={resolvedLangMode}
            className="text-[0.95em] font-semibold leading-relaxed text-slate-900 dark:text-slate-50"
            secondaryClassName="text-[0.88em] font-medium leading-[1.72] text-slate-600 dark:text-slate-300 mt-1"
          />
        </div>
      )}

      {/* 2. Polymorphic Blocks */}
      {hasBlocks && (
        <div className="space-y-3">
          {resolvedExp.blocks.map((block, idx) => (
            <BlockRenderer
              key={`${question?.id ?? 'q'}-${block?.type ?? 'unknown'}-${idx}`}
              block={block}
              uiLang={uiLang}
              langMode={resolvedLangMode}
              accentColor={resolvedAccent}
            />
          ))}
        </div>
      )}

      {/* 3. Exam Trap */}
      {hasTrap && (
        <section
          data-testid="v4-explanation-trap"
          className="rounded-xl border border-amber-200/90 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-500/10 px-3.5 py-3 sm:px-4"
        >
          <div className="flex items-center gap-1.5 text-[0.74em] font-semibold uppercase tracking-[0.06em] text-amber-800 dark:text-amber-300 mb-1.5 select-none">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{labels.commonTrap}</span>
          </div>
          <BiRichText
            value={resolvedExp.trap}
            uiLang={uiLang}
            langMode={resolvedLangMode}
            className="text-[0.88em] leading-relaxed text-amber-950 dark:text-amber-100"
            secondaryClassName="text-[0.84em] leading-[1.72] text-amber-900/90 dark:text-amber-200/90 mt-1"
          />
        </section>
      )}

      {/* 4. Takeaway */}
      {hasTakeaway && (
        <section
          data-testid="v4-explanation-takeaway"
          className="rounded-xl border border-emerald-200/90 dark:border-emerald-500/30 bg-emerald-50/80 dark:bg-emerald-500/10 px-3.5 py-3 sm:px-4"
        >
          <div className="flex items-center gap-1.5 text-[0.74em] font-semibold uppercase tracking-[0.06em] text-emerald-800 dark:text-emerald-300 mb-1.5 select-none">
            <BookmarkCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{labels.keyTakeaway}</span>
          </div>
          <BiRichText
            value={resolvedExp.takeaway}
            uiLang={uiLang}
            langMode={resolvedLangMode}
            className="text-[0.88em] font-medium leading-relaxed text-emerald-950 dark:text-emerald-100"
            secondaryClassName="text-[0.84em] leading-[1.72] text-emerald-900/90 dark:text-emerald-200/90 mt-1"
          />
        </section>
      )}

      {/* 5. Quick Check (native HTML <details> for accessible zero-state reveal) */}
      {hasQuickCheck && (
        <details
          data-testid="v4-explanation-quick-check"
          className="group rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70 overflow-hidden"
        >
          <summary className="list-none [&::-webkit-details-marker]:hidden min-h-[44px] px-3.5 py-2.5 sm:px-4 flex items-center justify-between gap-2 cursor-pointer select-none hover:bg-slate-50 dark:hover:bg-slate-800/60 active:bg-slate-100 dark:active:bg-slate-800 transition-colors">
            <div className="flex items-center gap-2 min-w-0">
              <HelpCircle
                className="w-4 h-4 shrink-0"
                style={{ color: resolvedAccent }}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <span className="block text-[0.72em] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400">
                  {labels.quickCheck}
                </span>
                <div
                  data-testid="v4-quick-check-question"
                  className="text-[0.94em] font-bold text-slate-900 dark:text-white leading-snug mt-0.5"
                >
                  <MarkdownRenderer
                    content={quickCheckParts.primary}
                    className="!text-current [&_p]:mb-0"
                  />
                </div>
                {quickCheckParts.secondary && (
                  <div
                    lang="hi"
                    data-testid="v4-quick-check-question-hi"
                    className="text-[0.86em] font-semibold leading-[1.65] text-slate-700 dark:text-slate-200 mt-1"
                  >
                    <MarkdownRenderer
                      content={quickCheckParts.secondary}
                      className="!text-current [&_p]:mb-0"
                    />
                  </div>
                )}
              </div>
            </div>
            <ChevronDown
              className="w-4 h-4 shrink-0 text-slate-400 transition-transform duration-200 group-open:rotate-180"
              aria-hidden="true"
            />
          </summary>
          <div className="px-3.5 pb-3 pt-2 sm:px-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
            <BiRichText
              value={resolvedExp.quick_check!.a}
              uiLang={uiLang}
              langMode={resolvedLangMode}
              className="text-[0.88em] font-medium leading-relaxed text-slate-800 dark:text-slate-100"
              secondaryClassName="text-[0.84em] leading-[1.72] text-slate-600 dark:text-slate-300 mt-1"
            />
          </div>
        </details>
      )}

      {/* 6. Subtle Metadata Footer */}
      {hasFooter && (
        <footer
          data-testid="v4-explanation-footer"
          className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[0.76em] text-slate-500 dark:text-slate-400"
        >
          {ncertRef && (
            <span className="inline-flex items-center gap-1">
              <BookMarked className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>{ncertRef}</span>
            </span>
          )}
          {asOf && <span className="font-mono tabular-nums">{labels.asOfPrefix} {asOf}</span>}
          {isVerified && (
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
              <BadgeCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{labels.verified}</span>
            </span>
          )}
          {tags.length > 0 && (
            <span className="flex flex-wrap items-center gap-1.5">
              {tags.slice(0, 6).map((tag) => (
                <span
                  key={tag}
                  className="text-[0.74em] font-medium text-slate-500 dark:text-slate-400"
                >
                  #{tag.replace(/^#+/, '')}
                </span>
              ))}
            </span>
          )}
        </footer>
      )}
    </article>
  );
};
