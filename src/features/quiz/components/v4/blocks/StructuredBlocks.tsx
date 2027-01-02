import React from 'react';
import { ArrowRight, Code2, Clock, GitBranch, Table2 } from 'lucide-react';
import { getBiText, getBiTextParts } from '../../../utils/quizV4Adapter';
import { BiRichText, BlockShell, getV4ChromeLabels, type V4BlockCommonProps } from './TextBlocks';
import type { ExplanationBlock } from '@/types/quizV4';

type TimelineBlockData = Extract<ExplanationBlock, { type: 'timeline' }>;
type FlowBlockData = Extract<ExplanationBlock, { type: 'flow' }>;
type TableBlockData = Extract<ExplanationBlock, { type: 'table' }>;
type CodeBlockData = Extract<ExplanationBlock, { type: 'code' }>;

export const TimelineBlock: React.FC<{ block: TimelineBlockData } & V4BlockCommonProps> = ({
  block,
  uiLang,
  langMode,
  accentColor,
}) => {
  const validItems = Array.isArray(block.items)
    ? block.items.filter(
        (item) =>
          Boolean(getBiTextParts(item?.when, uiLang, langMode, false).primary) ||
          Boolean(getBiTextParts(item?.what, uiLang, langMode, false).primary)
      )
    : [];
  if (validItems.length === 0) return null;
  const labels = getV4ChromeLabels(uiLang, langMode);

  return (
    <BlockShell
      testId="v4-block-timeline"
      icon={<Clock className="w-3.5 h-3.5" />}
      defaultLabel={labels.timeline}
      title={block.title}
      uiLang={uiLang}
      langMode={langMode}
    >
      <ol className="relative m-0 p-0 list-none space-y-3 pl-4 border-l border-slate-300 dark:border-slate-600 ml-1.5">
        {validItems.map((item, idx) => {
          const hasWhen = Boolean(getBiTextParts(item.when, uiLang, langMode, false).primary);
          return (
            <li key={idx} className="relative min-w-0">
              <span
                className="absolute -left-[21px] top-1.5 w-2.5 h-2.5 rounded-full ring-2 ring-slate-50 dark:ring-slate-800"
                style={{ backgroundColor: accentColor }}
                aria-hidden="true"
              />
              {hasWhen && (
                <div
                  data-testid={`v4-timeline-when-${idx}`}
                  className="mb-0.5"
                  style={{ color: accentColor }}
                >
                  <BiRichText
                    value={item.when}
                    uiLang={uiLang}
                    langMode={langMode}
                    className="!text-current font-mono text-[0.78em] font-bold tracking-wide tabular-nums leading-snug [&_p]:mb-0"
                    secondaryClassName="!text-current text-[0.76em] font-semibold leading-snug opacity-90 [&_p]:mb-0"
                  />
                </div>
              )}
              <BiRichText
                value={item.what}
                uiLang={uiLang}
                langMode={langMode}
                className="text-[0.9em] leading-relaxed text-slate-800 dark:text-slate-200"
              />
            </li>
          );
        })}
      </ol>
    </BlockShell>
  );
};

export const FlowBlock: React.FC<{ block: FlowBlockData } & V4BlockCommonProps> = ({
  block,
  uiLang,
  langMode,
  accentColor,
}) => {
  const validNodes = Array.isArray(block.nodes)
    ? block.nodes.filter((n) => Boolean(getBiTextParts(n, uiLang, langMode, false).primary))
    : [];
  if (validNodes.length === 0) return null;
  const labels = getV4ChromeLabels(uiLang, langMode);

  return (
    <BlockShell
      testId="v4-block-flow"
      icon={<GitBranch className="w-3.5 h-3.5" />}
      defaultLabel={labels.flow}
      title={block.title}
      uiLang={uiLang}
      langMode={langMode}
    >
      <div
        data-h-rail="true"
        role="region"
        aria-label="Process flow sequence"
        className="mf-touch-pan-both flex flex-nowrap items-center gap-2 overflow-x-auto overscroll-x-contain py-0.5"
      >
        {validNodes.map((node, idx) => (
          <React.Fragment key={idx}>
            <div
              className="shrink-0 max-w-[260px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-[0.84em] font-medium text-slate-800 dark:text-slate-100 shadow-sm min-w-0"
              style={{ borderTopWidth: '2px', borderTopColor: accentColor }}
            >
              <BiRichText
                value={node}
                uiLang={uiLang}
                langMode={langMode}
                className="text-[1em] font-medium leading-snug text-slate-800 dark:text-slate-100 [&_p]:mb-0"
                secondaryClassName="text-[0.92em] leading-[1.6] font-normal text-slate-600 dark:text-slate-300 mt-0.5 [&_p]:mb-0"
              />
            </div>
            {idx < validNodes.length - 1 && (
              <ArrowRight
                className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0"
                aria-hidden="true"
              />
            )}
          </React.Fragment>
        ))}
      </div>
    </BlockShell>
  );
};

export const TableBlock: React.FC<{ block: TableBlockData } & V4BlockCommonProps> = ({
  block,
  uiLang,
  langMode,
}) => {
  const columns = Array.isArray(block.columns) ? block.columns : [];
  const rows = Array.isArray(block.rows) ? block.rows : [];
  if (columns.length === 0 && rows.length === 0) return null;
  const labels = getV4ChromeLabels(uiLang, langMode);

  return (
    <BlockShell
      testId="v4-block-table"
      icon={<Table2 className="w-3.5 h-3.5" />}
      defaultLabel={labels.table}
      title={block.title}
      uiLang={uiLang}
      langMode={langMode}
    >
      <div
        data-h-rail="true"
        role="region"
        aria-label={getBiText(block.title, uiLang, langMode, false) || 'Comparison table'}
        className="mf-table-scroll mf-touch-pan-both overflow-x-auto overscroll-x-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
      >
        <table className="mf-touch-pan-both w-full border-collapse text-left text-[0.86em] min-w-0 sm:min-w-[320px]">
          {columns.length > 0 && (
            <thead className="bg-slate-100/90 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700">
              <tr>
                {columns.map((col, colIdx) => (
                  <th
                    key={colIdx}
                    scope="col"
                    className="px-3 py-2 font-semibold text-slate-700 dark:text-slate-200 align-top whitespace-nowrap"
                  >
                    <BiRichText
                      value={col}
                      uiLang={uiLang}
                      langMode={langMode}
                      className="text-[1em] font-semibold text-slate-700 dark:text-slate-200 [&_p]:mb-0"
                      secondaryClassName="text-[0.88em] font-medium text-slate-500 dark:text-slate-400 leading-[1.6] [&_p]:mb-0"
                    />
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {rows.map((row, rowIdx) => (
              <tr
                key={rowIdx}
                className="border-b last:border-b-0 border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
              >
                {(Array.isArray(row) ? row : []).map((cell, cellIdx) => (
                  <td
                    key={cellIdx}
                    className="px-3 py-2 text-slate-700 dark:text-slate-300 align-top"
                  >
                    <BiRichText
                      value={cell}
                      uiLang={uiLang}
                      langMode={langMode}
                      className="text-[0.94em] leading-relaxed text-slate-700 dark:text-slate-300"
                      secondaryClassName="text-[0.88em] leading-[1.68] text-slate-500 dark:text-slate-400 mt-0.5"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </BlockShell>
  );
};

export const CodeBlock: React.FC<{ block: CodeBlockData } & V4BlockCommonProps> = ({
  block,
  uiLang,
  langMode,
}) => {
  const codeText = String(block.code ?? '').trim();
  if (!codeText) return null;
  const langLabel = String(block.language ?? 'text').trim() || 'text';

  return (
    <BlockShell
      testId="v4-block-code"
      icon={<Code2 className="w-3.5 h-3.5" />}
      defaultLabel={langLabel.toUpperCase()}
      title={block.title}
      uiLang={uiLang}
      langMode={langMode}
    >
      <div className="flex items-center justify-between text-[0.72em] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 select-none">
        <span>{langLabel}</span>
      </div>
      <div
        data-h-rail="true"
        role="region"
        aria-label={`${langLabel} code snippet`}
        className="mf-touch-pan-both overflow-x-auto overscroll-x-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-900 text-slate-100 p-3"
      >
        <pre className="m-0 font-mono text-[0.84em] leading-relaxed whitespace-pre">
          <code>{codeText}</code>
        </pre>
      </div>
    </BlockShell>
  );
};
