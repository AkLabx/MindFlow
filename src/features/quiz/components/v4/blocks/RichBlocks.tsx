import React, { useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, Image as ImageIcon, Scale, Sigma, XCircle, ZoomIn } from 'lucide-react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { PinchZoomDiagramDialog } from '@/components/ui/PinchZoomDiagramDialog';
import { getBiText, getBiTextParts } from '../../../utils/quizV4Adapter';
import { BiRichText, BlockShell, getV4ChromeLabels, type V4BlockCommonProps } from './TextBlocks';
import type { ExplanationBlock } from '@/types/quizV4';

type FormulaBlockData = Extract<ExplanationBlock, { type: 'formula' }>;
type RuleBlockData = Extract<ExplanationBlock, { type: 'rule' }>;
type WordsBlockData = Extract<ExplanationBlock, { type: 'words' }>;
type ImageBlockData = Extract<ExplanationBlock, { type: 'image' }>;

const isSafeImageUrl = (url?: string | null): boolean => {
  if (!url) return false;
  return /^(https?:\/\/|\/(?!\/)|data:image\/(?!svg\+xml))/i.test(url.trim());
};

const wrapDisplayLatex = (rawLatex: string): string => {
  const trimmed = rawLatex.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('$$') && trimmed.endsWith('$$')) return trimmed;
  if (trimmed.startsWith('$') && trimmed.endsWith('$')) return trimmed;
  return `$$\n${trimmed}\n$$`;
};

export const FormulaBlock: React.FC<{ block: FormulaBlockData } & V4BlockCommonProps> = ({
  block,
  uiLang,
  langMode,
}) => {
  const wrapped = wrapDisplayLatex(String(block.latex ?? ''));
  if (!wrapped) return null;
  const labels = getV4ChromeLabels(uiLang, langMode);

  return (
    <BlockShell
      testId="v4-block-formula"
      icon={<Sigma className="w-3.5 h-3.5" />}
      defaultLabel={labels.formula}
      title={block.title}
      uiLang={uiLang}
      langMode={langMode}
    >
      <div className="mf-touch-pan-both overflow-x-auto overscroll-x-contain">
        <MarkdownRenderer
          content={wrapped}
          className="text-center text-slate-900 dark:text-slate-100 [&_.katex-display]:my-1 [&_.katex-display]:p-3"
        />
      </div>
      {block.note && (
        <BiRichText
          value={block.note}
          uiLang={uiLang}
          langMode={langMode}
          className="mt-2 text-[0.86em] leading-relaxed text-slate-600 dark:text-slate-300"
          secondaryClassName="mt-1 text-[0.82em] leading-[1.68] text-slate-500 dark:text-slate-400"
        />
      )}
    </BlockShell>
  );
};

export const RuleBlock: React.FC<{ block: RuleBlockData } & V4BlockCommonProps> = ({
  block,
  uiLang,
  langMode,
  accentColor,
}) => {
  const { primary } = getBiTextParts(block.text, uiLang, langMode, false);
  const examples = Array.isArray(block.examples)
    ? block.examples.map((ex) => String(ex ?? '').trim()).filter(Boolean)
    : [];
  if (!primary && !block.wrong && !block.right && examples.length === 0) return null;
  const labels = getV4ChromeLabels(uiLang, langMode);

  return (
    <BlockShell
      testId="v4-block-rule"
      icon={<Scale className="w-3.5 h-3.5" style={{ color: accentColor }} />}
      defaultLabel={labels.rule}
      title={block.title}
      uiLang={uiLang}
      langMode={langMode}
    >
      {primary && <BiRichText value={block.text} uiLang={uiLang} langMode={langMode} />}

      {(block.wrong || block.right) && (
        <div className="mt-2.5 grid grid-cols-1 gap-2">
          {block.wrong && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50/90 dark:bg-rose-500/10 px-3 py-2 text-[0.86em] text-rose-900 dark:text-rose-200">
              <XCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
              <div className="min-w-0 break-words line-through decoration-rose-400/80">
                <MarkdownRenderer content={block.wrong} className="!text-current [&_p]:mb-0" />
              </div>
            </div>
          )}
          {block.right && (
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/90 dark:bg-emerald-500/10 px-3 py-2 text-[0.86em] text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <div className="min-w-0 break-words font-medium">
                <MarkdownRenderer content={block.right} className="!text-current [&_p]:mb-0" />
              </div>
            </div>
          )}
        </div>
      )}

      {examples.length > 0 && (
        <ul className="mt-2.5 space-y-1 pl-4 list-disc text-[0.86em] text-slate-700 dark:text-slate-300">
          {examples.map((ex, idx) => (
            <li key={idx} className="leading-relaxed">
              <MarkdownRenderer content={ex} className="!text-current [&_p]:mb-0" />
            </li>
          ))}
        </ul>
      )}
    </BlockShell>
  );
};

export const WordsBlock: React.FC<{ block: WordsBlockData } & V4BlockCommonProps> = ({
  block,
  uiLang,
  langMode,
  accentColor,
}) => {
  const validItems = Array.isArray(block.items)
    ? block.items.filter(
        (item) =>
          Boolean(item?.word?.trim()) ||
          Boolean(getBiTextParts(item?.meaning, uiLang, langMode, false).primary)
      )
    : [];
  if (validItems.length === 0) return null;
  const labels = getV4ChromeLabels(uiLang, langMode);

  return (
    <BlockShell
      testId="v4-block-words"
      icon={<BookOpen className="w-3.5 h-3.5" />}
      defaultLabel={labels.words}
      title={block.title}
      uiLang={uiLang}
      langMode={langMode}
    >
      <div className="space-y-2.5">
        {validItems.map((item, idx) => {
          const synonyms = Array.isArray(item.synonyms) ? item.synonyms.filter(Boolean) : [];
          const antonyms = Array.isArray(item.antonyms) ? item.antonyms.filter(Boolean) : [];
          return (
            <div
              key={idx}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 min-w-0"
            >
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                {item.word && (
                  <span className="text-[0.94em] font-bold" style={{ color: accentColor }}>
                    {item.word}
                  </span>
                )}
              </div>
              <BiRichText
                value={item.meaning}
                uiLang={uiLang}
                langMode={langMode}
                className="text-[0.88em] leading-relaxed text-slate-700 dark:text-slate-300 mt-0.5"
                secondaryClassName="text-[0.84em] leading-[1.68] text-slate-500 dark:text-slate-400 mt-0.5"
              />
              {(synonyms.length > 0 || antonyms.length > 0) && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {synonyms.map((syn, sIdx) => (
                    <span
                      key={`syn-${sIdx}`}
                      className="inline-flex items-center rounded-md border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 px-1.5 py-0.5 text-[0.78em] font-medium text-emerald-800 dark:text-emerald-300"
                    >
                      Syn: {syn}
                    </span>
                  ))}
                  {antonyms.map((ant, aIdx) => (
                    <span
                      key={`ant-${aIdx}`}
                      className="inline-flex items-center rounded-md border border-rose-200 dark:border-rose-500/30 bg-rose-50 dark:bg-rose-500/10 px-1.5 py-0.5 text-[0.78em] font-medium text-rose-800 dark:text-rose-300"
                    >
                      Ant: {ant}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </BlockShell>
  );
};

export const ImageBlock: React.FC<{ block: ImageBlockData } & V4BlockCommonProps> = ({
  block,
  uiLang,
  langMode,
}) => {
  const [zoomOpen, setZoomOpen] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const safeUrl = isSafeImageUrl(block.url) ? block.url.trim() : null;

  useEffect(() => {
    setLoadFailed(false);
    setZoomOpen(false);
  }, [safeUrl]);

  if (!safeUrl) return null;
  const labels = getV4ChromeLabels(uiLang, langMode);

  const altText = getBiText(block.alt, uiLang, langMode, false).trim() || 'Explanation diagram';
  const dialogTitle = getBiText(block.title, uiLang, langMode, false).trim() || labels.image;

  return (
    <BlockShell
      testId="v4-block-image"
      icon={<ImageIcon className="w-3.5 h-3.5" />}
      defaultLabel={labels.image}
      title={block.title}
      uiLang={uiLang}
      langMode={langMode}
    >
      {loadFailed ? (
        <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-4 text-center text-[12.5px] text-slate-500 dark:text-slate-400">
          {altText}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setZoomOpen(true)}
          aria-label={`Zoom diagram: ${altText}`}
          className="group relative block w-full min-h-[44px] rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 active:scale-[0.99] transition-transform cursor-zoom-in"
        >
          <img
            src={safeUrl}
            alt={altText}
            loading="lazy"
            onError={() => setLoadFailed(true)}
            className="w-full max-h-[320px] object-contain mx-auto"
          />
          <span
            className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-lg bg-slate-900/75 text-white px-2.5 py-1 text-[11px] font-medium backdrop-blur-sm select-none"
            aria-hidden="true"
          >
            <ZoomIn className="w-3.5 h-3.5" />
            {labels.zoom}
          </span>
        </button>
      )}
      {altText && (
        <p className="mt-2 mb-0 text-[0.82em] leading-relaxed text-slate-600 dark:text-slate-400">
          {altText}
        </p>
      )}
      <PinchZoomDiagramDialog
        imageUrl={zoomOpen ? safeUrl : null}
        onClose={() => setZoomOpen(false)}
        title={dialogTitle}
        alt={altText}
      />
    </BlockShell>
  );
};
