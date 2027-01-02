import React from 'react';
import { Lightbulb, ListOrdered, Sparkles, Zap } from 'lucide-react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { getBiText, getBiTextParts } from '../../../utils/quizV4Adapter';
import type { BiText, ExplanationBlock, LangMode, UiLangMode } from '@/types/quizV4';

export interface V4BlockCommonProps {
  uiLang: UiLangMode;
  langMode: LangMode;
  accentColor: string;
}

interface BiRichTextProps {
  value: BiText | null | undefined;
  uiLang: UiLangMode;
  langMode: LangMode;
  className?: string;
  secondaryClassName?: string;
  isStemOrOption?: boolean;
}

const DEVANAGARI_RE = /[\u0900-\u097F]/;

export interface V4ChromeLabels {
  commonTrap: string;
  keyTakeaway: string;
  quickCheck: string;
  verified: string;
  asOfPrefix: string;
  explanationComingSoon: string;
  zoom: string;
  concept: string;
  shortcut: string;
  mnemonic: string;
  steps: string;
  timeline: string;
  flow: string;
  table: string;
  formula: string;
  rule: string;
  words: string;
  image: string;
}

/**
 * Localized UI chrome labels for v4 explanation shells.
 * Uses Hindi labels when `uiLang === 'hi'` or `langMode === 'HI'`; English otherwise.
 */
export function getV4ChromeLabels(uiLang: UiLangMode, langMode: LangMode): V4ChromeLabels {
  if (uiLang === 'hi' || langMode === 'HI') {
    return {
      commonTrap: 'सामान्य भूल / ट्रैप',
      keyTakeaway: 'मुख्य निष्कर्ष',
      quickCheck: 'त्वरित जांच',
      verified: 'सत्यापित',
      asOfPrefix: 'अद्यतन',
      explanationComingSoon: 'व्याख्या जल्द उपलब्ध होगी।',
      zoom: 'ज़ूम',
      concept: 'मुख्य अवधारणा',
      shortcut: 'परीक्षा शॉर्टकट',
      mnemonic: 'स्मृति सूत्र',
      steps: 'चरण-दर-चरण हल',
      timeline: 'कालक्रम',
      flow: 'प्रक्रिया प्रवाह',
      table: 'तुलना तालिका',
      formula: 'सूत्र',
      rule: 'नियम / प्रयोग',
      words: 'प्रमुख शब्दावली',
      image: 'आरेख',
    };
  }
  return {
    commonTrap: 'Common Trap',
    keyTakeaway: 'Key Takeaway',
    quickCheck: 'Quick Check',
    verified: 'Verified',
    asOfPrefix: 'As of',
    explanationComingSoon: 'Explanation coming soon.',
    zoom: 'Zoom',
    concept: 'Core Concept',
    shortcut: 'Exam Shortcut',
    mnemonic: 'Memory Aid',
    steps: 'Step-by-Step',
    timeline: 'Timeline',
    flow: 'Process Flow',
    table: 'Comparison Table',
    formula: 'Formula',
    rule: 'Grammar / Usage Rule',
    words: 'Key Vocabulary',
    image: 'Diagram',
  };
}

/**
 * Renders localized `BiText` through XSS-safe `MarkdownRenderer` (`DEC-0083`),
 * stacking English + Hindi cleanly in `'bilingual'` mode when both sides differ.
 */
export const BiRichText: React.FC<BiRichTextProps> = ({
  value,
  uiLang,
  langMode,
  className = 'text-[0.92em] leading-relaxed text-slate-800 dark:text-slate-200',
  secondaryClassName = 'text-[0.88em] leading-[1.72] text-slate-600 dark:text-slate-300 mt-1.5',
  isStemOrOption = false,
}) => {
  const { primary, secondary } = getBiTextParts(value, uiLang, langMode, isStemOrOption);
  if (!primary) return null;

  return (
    <div className="min-w-0">
      <MarkdownRenderer content={primary} className={className} />
      {secondary && (
        <MarkdownRenderer
          content={secondary}
          className={secondaryClassName}
        />
      )}
    </div>
  );
};

interface BlockShellProps {
  icon: React.ReactNode;
  defaultLabel: string;
  title?: BiText;
  uiLang: UiLangMode;
  langMode: LangMode;
  children: React.ReactNode;
  testId?: string;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Calm neutral editorial container shared by all 12 v4 explanation blocks.
 * Uses MindFlow's existing Light/Dark theme tokens (Calm theme deferred to Phase 8).
 */
export const BlockShell: React.FC<BlockShellProps> = ({
  icon,
  defaultLabel,
  title,
  uiLang,
  langMode,
  children,
  testId,
  className = '',
  style,
}) => {
  const resolvedTitle = getBiText(title, uiLang, langMode, false).trim() || defaultLabel;
  const hasDevanagari = DEVANAGARI_RE.test(resolvedTitle);

  return (
    <section
      data-testid={testId}
      style={style}
      className={`rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-800/55 px-3.5 py-3 sm:px-4 sm:py-3.5 min-w-0 ${className}`}
    >
      <div
        lang={hasDevanagari ? 'hi' : undefined}
        className="flex items-center gap-1.5 text-[0.74em] font-semibold uppercase tracking-[0.06em] text-slate-500 dark:text-slate-400 mb-2 select-none"
      >
        <span className="shrink-0 flex items-center" aria-hidden="true">
          {icon}
        </span>
        <span className="break-words leading-snug">{resolvedTitle}</span>
      </div>
      {children}
    </section>
  );
};

type ConceptBlockData = Extract<ExplanationBlock, { type: 'concept' }>;
type ShortcutBlockData = Extract<ExplanationBlock, { type: 'shortcut' }>;
type MnemonicBlockData = Extract<ExplanationBlock, { type: 'mnemonic' }>;
type StepsBlockData = Extract<ExplanationBlock, { type: 'steps' }>;

export const ConceptBlock: React.FC<{ block: ConceptBlockData } & V4BlockCommonProps> = ({
  block,
  uiLang,
  langMode,
}) => {
  const { primary } = getBiTextParts(block.text, uiLang, langMode, false);
  if (!primary) return null;
  const labels = getV4ChromeLabels(uiLang, langMode);

  return (
    <BlockShell
      testId="v4-block-concept"
      icon={<Lightbulb className="w-3.5 h-3.5" />}
      defaultLabel={labels.concept}
      title={block.title}
      uiLang={uiLang}
      langMode={langMode}
    >
      <BiRichText value={block.text} uiLang={uiLang} langMode={langMode} />
    </BlockShell>
  );
};

export const ShortcutBlock: React.FC<{ block: ShortcutBlockData } & V4BlockCommonProps> = ({
  block,
  uiLang,
  langMode,
  accentColor,
}) => {
  const { primary } = getBiTextParts(block.text, uiLang, langMode, false);
  if (!primary) return null;
  const labels = getV4ChromeLabels(uiLang, langMode);

  return (
    <BlockShell
      testId="v4-block-shortcut"
      icon={<Zap className="w-3.5 h-3.5" style={{ color: accentColor }} />}
      defaultLabel={labels.shortcut}
      title={block.title}
      uiLang={uiLang}
      langMode={langMode}
      className="border-l-[3px]"
      style={{ borderLeftColor: accentColor }}
    >
      <BiRichText
        value={block.text}
        uiLang={uiLang}
        langMode={langMode}
        className="text-[0.94em] font-medium leading-relaxed text-slate-900 dark:text-slate-100"
      />
    </BlockShell>
  );
};

export const MnemonicBlock: React.FC<{ block: MnemonicBlockData } & V4BlockCommonProps> = ({
  block,
  uiLang,
  langMode,
}) => {
  const { primary } = getBiTextParts(block.text, uiLang, langMode, false);
  if (!primary) return null;
  const labels = getV4ChromeLabels(uiLang, langMode);

  return (
    <BlockShell
      testId="v4-block-mnemonic"
      icon={<Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />}
      defaultLabel={labels.mnemonic}
      title={block.title}
      uiLang={uiLang}
      langMode={langMode}
      className="border-dashed border-slate-300 dark:border-slate-600"
    >
      <BiRichText
        value={block.text}
        uiLang={uiLang}
        langMode={langMode}
        className="text-[0.94em] font-medium leading-relaxed text-slate-900 dark:text-slate-100"
      />
    </BlockShell>
  );
};

export const StepsBlock: React.FC<{ block: StepsBlockData } & V4BlockCommonProps> = ({
  block,
  uiLang,
  langMode,
  accentColor,
}) => {
  const validItems = Array.isArray(block.items)
    ? block.items.filter((item) => Boolean(getBiTextParts(item, uiLang, langMode, false).primary))
    : [];
  if (validItems.length === 0) return null;
  const labels = getV4ChromeLabels(uiLang, langMode);

  return (
    <BlockShell
      testId="v4-block-steps"
      icon={<ListOrdered className="w-3.5 h-3.5" />}
      defaultLabel={labels.steps}
      title={block.title}
      uiLang={uiLang}
      langMode={langMode}
    >
      <ol className="space-y-2.5 m-0 p-0 list-none">
        {validItems.map((item, idx) => (
          <li key={idx} className="flex items-start gap-2.5 min-w-0">
            <span
              className="mt-0.5 inline-flex items-center justify-center w-5 h-5 rounded-md text-[0.74em] font-bold text-white shrink-0 tabular-nums select-none"
              style={{ backgroundColor: accentColor }}
              aria-hidden="true"
            >
              {idx + 1}
            </span>
            <div className="flex-1 min-w-0">
              <BiRichText value={item} uiLang={uiLang} langMode={langMode} />
            </div>
          </li>
        ))}
      </ol>
    </BlockShell>
  );
};
