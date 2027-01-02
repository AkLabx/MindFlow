import React from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import {
  EXPLANATION_BLOCK_META,
  buildBiTextUpdate,
  getBiTextEn,
  getBiTextHi,
} from '../utils/explanationV4Validation';
import type { BiText, ExplanationBlock } from '@/types/quizV4';

export type FieldFocusRegistrar = (
  element: HTMLInputElement | HTMLTextAreaElement,
  applyNext: (nextValue: string) => void
) => void;

interface BiTextInputsProps {
  idPrefix: string;
  label: string;
  value: BiText | undefined;
  onChange: (next: BiText | undefined) => void;
  onFieldFocus?: FieldFocusRegistrar;
  multiline?: boolean;
  rows?: number;
  enPlaceholder?: string;
  hiPlaceholder?: string;
}

export const BiTextInputs: React.FC<BiTextInputsProps> = ({
  idPrefix,
  label,
  value,
  onChange,
  onFieldFocus,
  multiline = false,
  rows = 2,
  enPlaceholder = 'English text...',
  hiPlaceholder = 'हिंदी पाठ (वैकल्पिक)...',
}) => {
  const en = getBiTextEn(value);
  const hi = getBiTextHi(value);
  const baseInputClass =
    'w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500';

  const handleEnChange = (nextEn: string) => {
    onChange(buildBiTextUpdate(value, nextEn, hi));
  };
  const handleHiChange = (nextHi: string) => {
    onChange(buildBiTextUpdate(value, en, nextHi));
  };

  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">{label}</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {multiline ? (
          <>
            <textarea
              id={`${idPrefix}-en`}
              aria-label={`${label} (English)`}
              rows={rows}
              value={en}
              onFocus={(e) => onFieldFocus?.(e.currentTarget, handleEnChange)}
              onChange={(e) => handleEnChange(e.target.value)}
              placeholder={enPlaceholder}
              className={baseInputClass}
            />
            <textarea
              id={`${idPrefix}-hi`}
              aria-label={`${label} (Hindi)`}
              rows={rows}
              dir="auto"
              lang="hi"
              value={hi}
              onFocus={(e) => onFieldFocus?.(e.currentTarget, handleHiChange)}
              onChange={(e) => handleHiChange(e.target.value)}
              placeholder={hiPlaceholder}
              className={`${baseInputClass} font-hindi`}
            />
          </>
        ) : (
          <>
            <input
              id={`${idPrefix}-en`}
              type="text"
              aria-label={`${label} (English)`}
              value={en}
              onFocus={(e) => onFieldFocus?.(e.currentTarget, handleEnChange)}
              onChange={(e) => handleEnChange(e.target.value)}
              placeholder={enPlaceholder}
              className={`${baseInputClass} min-h-[44px]`}
            />
            <input
              id={`${idPrefix}-hi`}
              type="text"
              aria-label={`${label} (Hindi)`}
              dir="auto"
              lang="hi"
              value={hi}
              onFocus={(e) => onFieldFocus?.(e.currentTarget, handleHiChange)}
              onChange={(e) => handleHiChange(e.target.value)}
              placeholder={hiPlaceholder}
              className={`${baseInputClass} min-h-[44px] font-hindi`}
            />
          </>
        )}
      </div>
    </div>
  );
};

interface ExplanationV4BlockEditorProps {
  block: ExplanationBlock;
  index: number;
  total: number;
  idPrefix: string;
  onChange: (nextBlock: ExplanationBlock) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  onFieldFocus?: FieldFocusRegistrar;
}

const getBlockMetaLabel = (type: ExplanationBlock['type']) =>
  EXPLANATION_BLOCK_META.find((m) => m.type === type)?.label ?? type;

export const ExplanationV4BlockEditor: React.FC<ExplanationV4BlockEditorProps> = ({
  block,
  index,
  total,
  idPrefix,
  onChange,
  onMoveUp,
  onMoveDown,
  onRemove,
  onFieldFocus,
}) => {
  const inputCls =
    'w-full min-h-[44px] px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500';
  const blockPrefix = `${idPrefix}-block-${index}`;

  const renderBody = () => {
    switch (block.type) {
      case 'concept':
      case 'shortcut':
      case 'mnemonic':
        return (
          <BiTextInputs
            idPrefix={`${blockPrefix}-text`}
            label="Body Text"
            value={block.text}
            multiline
            rows={3}
            onFieldFocus={onFieldFocus}
            onChange={(nextText) => onChange({ ...block, text: nextText ?? '' })}
          />
        );

      case 'timeline':
        return (
          <div className="space-y-2.5">
            {block.items.map((item, idx) => (
              <div
                key={idx}
                className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-2"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label={`Timeline item ${idx + 1} when`}
                    placeholder="Year / Date (e.g. 1942)"
                    value={item.when}
                    onFocus={(e) =>
                      onFieldFocus?.(e.currentTarget, (val) => {
                        const items = [...block.items];
                        items[idx] = { ...item, when: val };
                        onChange({ ...block, items });
                      })
                    }
                    onChange={(e) => {
                      const items = [...block.items];
                      items[idx] = { ...item, when: e.target.value };
                      onChange({ ...block, items });
                    }}
                    className={`${inputCls} font-mono`}
                  />
                  {block.items.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove timeline item ${idx + 1}`}
                      onClick={() =>
                        onChange({ ...block, items: block.items.filter((_, i) => i !== idx) })
                      }
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 active:scale-95"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <BiTextInputs
                  idPrefix={`${blockPrefix}-tl-${idx}`}
                  label={`Event ${idx + 1}`}
                  value={item.what}
                  onFieldFocus={onFieldFocus}
                  onChange={(nextWhat) => {
                    const items = [...block.items];
                    items[idx] = { ...item, what: nextWhat ?? '' };
                    onChange({ ...block, items });
                  }}
                />
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...block,
                  items: [...block.items, { when: '', what: { en: '', hi: '' } }],
                })
              }
              className="min-h-[44px] px-3 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-95"
            >
              <Plus className="w-3.5 h-3.5" /> Add Timeline Event
            </button>
          </div>
        );

      case 'flow':
        return (
          <div className="space-y-2.5">
            {block.nodes.map((node, idx) => (
              <div key={idx} className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <BiTextInputs
                    idPrefix={`${blockPrefix}-node-${idx}`}
                    label={`Node ${idx + 1}`}
                    value={node}
                    onFieldFocus={onFieldFocus}
                    onChange={(nextNode) => {
                      const nodes = [...block.nodes];
                      nodes[idx] = nextNode ?? '';
                      onChange({ ...block, nodes });
                    }}
                  />
                </div>
                {block.nodes.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove flow node ${idx + 1}`}
                    onClick={() =>
                      onChange({ ...block, nodes: block.nodes.filter((_, i) => i !== idx) })
                    }
                    className="mt-5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 active:scale-95"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={() => onChange({ ...block, nodes: [...block.nodes, { en: '', hi: '' }] })}
              className="min-h-[44px] px-3 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-95"
            >
              <Plus className="w-3.5 h-3.5" /> Add Flow Node
            </button>
          </div>
        );

      case 'table': {
        const colCount = Math.max(
          block.columns.length,
          ...block.rows.map((r) => (Array.isArray(r) ? r.length : 0)),
          1
        );
        const safeCols = Array.from({ length: colCount }, (_, i) => block.columns[i] ?? '');
        return (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...block,
                    columns: [...safeCols, { en: '', hi: '' }],
                    rows: block.rows.map((r) => [
                      ...Array.from({ length: colCount }, (_, i) => r[i] ?? ''),
                      { en: '', hi: '' },
                    ]),
                  })
                }
                className="min-h-[44px] px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 active:scale-95"
              >
                <Plus className="w-3.5 h-3.5" /> Add Column
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...block,
                    columns: safeCols,
                    rows: [...block.rows, Array.from({ length: colCount }, () => ({ en: '', hi: '' }))],
                  })
                }
                className="min-h-[44px] px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 active:scale-95"
              >
                <Plus className="w-3.5 h-3.5" /> Add Row
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Header Columns
              </div>
              {safeCols.map((col, cIdx) => (
                <div key={cIdx} className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <BiTextInputs
                      idPrefix={`${blockPrefix}-col-${cIdx}`}
                      label={`Column ${cIdx + 1}`}
                      value={col}
                      onFieldFocus={onFieldFocus}
                      onChange={(nextCol) => {
                        const columns = [...safeCols];
                        columns[cIdx] = nextCol ?? '';
                        onChange({ ...block, columns });
                      }}
                    />
                  </div>
                  {colCount > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove column ${cIdx + 1}`}
                      onClick={() =>
                        onChange({
                          ...block,
                          columns: safeCols.filter((_, i) => i !== cIdx),
                          rows: block.rows.map((r) => r.filter((_, i) => i !== cIdx)),
                        })
                      }
                      className="mt-5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 active:scale-95"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Data Rows
              </div>
              {block.rows.map((row, rIdx) => (
                <div
                  key={rIdx}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      Row {rIdx + 1}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove row ${rIdx + 1}`}
                      onClick={() =>
                        onChange({ ...block, rows: block.rows.filter((_, i) => i !== rIdx) })
                      }
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 active:scale-95"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  {Array.from({ length: colCount }, (_, cIdx) => (
                    <BiTextInputs
                      key={cIdx}
                      idPrefix={`${blockPrefix}-r${rIdx}-c${cIdx}`}
                      label={`Row ${rIdx + 1} / Col ${cIdx + 1}`}
                      value={row[cIdx] ?? ''}
                      onFieldFocus={onFieldFocus}
                      onChange={(nextCell) => {
                        const rows = block.rows.map((existingRow, idx2) => {
                          if (idx2 !== rIdx) return existingRow;
                          const copy = Array.from({ length: colCount }, (_, k) => existingRow[k] ?? '');
                          copy[cIdx] = nextCell ?? '';
                          return copy;
                        });
                        onChange({ ...block, rows });
                      }}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        );
      }

      case 'formula':
        return (
          <div className="space-y-2.5">
            <div className="space-y-1">
              <label
                htmlFor={`${blockPrefix}-latex`}
                className="text-[11px] font-bold text-slate-600 dark:text-slate-300"
              >
                LaTeX Expression (no \ce&#123;&#125;)
              </label>
              <textarea
                id={`${blockPrefix}-latex`}
                rows={2}
                value={block.latex}
                onFocus={(e) =>
                  onFieldFocus?.(e.currentTarget, (val) => onChange({ ...block, latex: val }))
                }
                onChange={(e) => onChange({ ...block, latex: e.target.value })}
                placeholder="E = mc^2"
                className={`${inputCls} font-mono`}
              />
            </div>
            <BiTextInputs
              idPrefix={`${blockPrefix}-note`}
              label="Optional Note"
              value={block.note}
              onFieldFocus={onFieldFocus}
              onChange={(nextNote) => onChange({ ...block, note: nextNote })}
            />
          </div>
        );

      case 'steps':
        return (
          <div className="space-y-2.5">
            {block.items.map((step, idx) => (
              <div key={idx} className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <BiTextInputs
                    idPrefix={`${blockPrefix}-step-${idx}`}
                    label={`Step ${idx + 1}`}
                    value={step}
                    multiline
                    rows={2}
                    onFieldFocus={onFieldFocus}
                    onChange={(nextStep) => {
                      const items = [...block.items];
                      items[idx] = nextStep ?? '';
                      onChange({ ...block, items });
                    }}
                  />
                </div>
                {block.items.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove step ${idx + 1}`}
                    onClick={() =>
                      onChange({ ...block, items: block.items.filter((_, i) => i !== idx) })
                    }
                    className="mt-5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 active:scale-95"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
            <button
              type="button"
              onClick={() => onChange({ ...block, items: [...block.items, { en: '', hi: '' }] })}
              className="min-h-[44px] px-3 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-95"
            >
              <Plus className="w-3.5 h-3.5" /> Add Step
            </button>
          </div>
        );

      case 'rule':
        return (
          <div className="space-y-2.5">
            <BiTextInputs
              idPrefix={`${blockPrefix}-rule-text`}
              label="Rule Statement"
              value={block.text}
              multiline
              rows={2}
              onFieldFocus={onFieldFocus}
              onChange={(nextText) => onChange({ ...block, text: nextText ?? '' })}
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1">
                <label
                  htmlFor={`${blockPrefix}-wrong`}
                  className="text-[11px] font-bold text-rose-600 dark:text-rose-400"
                >
                  Wrong Example
                </label>
                <input
                  id={`${blockPrefix}-wrong`}
                  type="text"
                  value={block.wrong ?? ''}
                  onFocus={(e) =>
                    onFieldFocus?.(e.currentTarget, (val) => onChange({ ...block, wrong: val }))
                  }
                  onChange={(e) => onChange({ ...block, wrong: e.target.value })}
                  placeholder="Incorrect usage..."
                  className={inputCls}
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor={`${blockPrefix}-right`}
                  className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400"
                >
                  Right Example
                </label>
                <input
                  id={`${blockPrefix}-right`}
                  type="text"
                  value={block.right ?? ''}
                  onFocus={(e) =>
                    onFieldFocus?.(e.currentTarget, (val) => onChange({ ...block, right: val }))
                  }
                  onChange={(e) => onChange({ ...block, right: e.target.value })}
                  placeholder="Correct usage..."
                  className={inputCls}
                />
              </div>
            </div>
            <div className="space-y-1">
              <label
                htmlFor={`${blockPrefix}-examples`}
                className="text-[11px] font-bold text-slate-600 dark:text-slate-300"
              >
                Extra Examples (one per line)
              </label>
              <textarea
                id={`${blockPrefix}-examples`}
                rows={2}
                value={(block.examples ?? []).join('\n')}
                onChange={(e) =>
                  onChange({
                    ...block,
                    examples: e.target.value.split('\n'),
                  })
                }
                placeholder="Example sentence 1&#10;Example sentence 2"
                className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>
        );

      case 'words':
        return (
          <div className="space-y-2.5">
            {block.items.map((item, idx) => (
              <div
                key={idx}
                className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-2"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label={`Word ${idx + 1}`}
                    placeholder="Word / Phrase"
                    value={item.word}
                    onChange={(e) => {
                      const items = [...block.items];
                      items[idx] = { ...item, word: e.target.value };
                      onChange({ ...block, items });
                    }}
                    className={inputCls}
                  />
                  {block.items.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove word ${idx + 1}`}
                      onClick={() =>
                        onChange({ ...block, items: block.items.filter((_, i) => i !== idx) })
                      }
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 active:scale-95"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <BiTextInputs
                  idPrefix={`${blockPrefix}-word-${idx}-meaning`}
                  label={`Meaning ${idx + 1}`}
                  value={item.meaning}
                  onFieldFocus={onFieldFocus}
                  onChange={(nextMeaning) => {
                    const items = [...block.items];
                    items[idx] = { ...item, meaning: nextMeaning ?? '' };
                    onChange({ ...block, items });
                  }}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    aria-label={`Word ${idx + 1} synonyms`}
                    placeholder="Synonyms (comma-separated)"
                    value={(item.synonyms ?? []).join(', ')}
                    onChange={(e) => {
                      const items = [...block.items];
                      items[idx] = {
                        ...item,
                        synonyms: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                      };
                      onChange({ ...block, items });
                    }}
                    className={inputCls}
                  />
                  <input
                    type="text"
                    aria-label={`Word ${idx + 1} antonyms`}
                    placeholder="Antonyms (comma-separated)"
                    value={(item.antonyms ?? []).join(', ')}
                    onChange={(e) => {
                      const items = [...block.items];
                      items[idx] = {
                        ...item,
                        antonyms: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                      };
                      onChange({ ...block, items });
                    }}
                    className={inputCls}
                  />
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...block,
                  items: [
                    ...block.items,
                    { word: '', meaning: { en: '', hi: '' }, synonyms: [], antonyms: [] },
                  ],
                })
              }
              className="min-h-[44px] px-3 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-95"
            >
              <Plus className="w-3.5 h-3.5" /> Add Word
            </button>
          </div>
        );

      case 'code':
        return (
          <div className="space-y-2.5">
            <div className="space-y-1">
              <label
                htmlFor={`${blockPrefix}-lang`}
                className="text-[11px] font-bold text-slate-600 dark:text-slate-300"
              >
                Language
              </label>
              <input
                id={`${blockPrefix}-lang`}
                type="text"
                value={block.language}
                onChange={(e) => onChange({ ...block, language: e.target.value })}
                placeholder="python, sql, javascript, text..."
                className={`${inputCls} font-mono`}
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor={`${blockPrefix}-code`}
                className="text-[11px] font-bold text-slate-600 dark:text-slate-300"
              >
                Code Snippet
              </label>
              <textarea
                id={`${blockPrefix}-code`}
                rows={4}
                value={block.code}
                onChange={(e) => onChange({ ...block, code: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 text-emerald-300 font-mono text-xs border border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="print('Hello')"
              />
            </div>
          </div>
        );

      case 'image':
        return (
          <div className="space-y-2.5">
            <div className="space-y-1">
              <label
                htmlFor={`${blockPrefix}-url`}
                className="text-[11px] font-bold text-slate-600 dark:text-slate-300"
              >
                Image URL (https:// or /)
              </label>
              <input
                id={`${blockPrefix}-url`}
                type="url"
                value={block.url}
                onChange={(e) => onChange({ ...block, url: e.target.value })}
                placeholder="https://res.cloudinary.com/..."
                className={inputCls}
              />
            </div>
            <BiTextInputs
              idPrefix={`${blockPrefix}-alt`}
              label="Alt Text / Caption"
              value={block.alt}
              onFieldFocus={onFieldFocus}
              onChange={(nextAlt) => onChange({ ...block, alt: nextAlt ?? '' })}
            />
          </div>
        );
    }
  };

  return (
    <div
      data-testid={`v4-editor-block-${index}`}
      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/80 p-3 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
            #{index + 1} · {getBlockMetaLabel(block.type)}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={index === 0}
            aria-label={`Move block ${index + 1} up`}
            onClick={onMoveUp}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 active:scale-95"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={index >= total - 1}
            aria-label={`Move block ${index + 1} down`}
            onClick={onMoveDown}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 active:scale-95"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label={`Delete block ${index + 1}`}
            onClick={onRemove}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 active:scale-95"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      <BiTextInputs
        idPrefix={`${blockPrefix}-title`}
        label="Optional Block Title"
        value={block.title}
        onFieldFocus={onFieldFocus}
        onChange={(nextTitle) => {
          const copy = { ...block } as ExplanationBlock;
          if (nextTitle && (typeof nextTitle === 'string' ? nextTitle : nextTitle.en || nextTitle.hi)) {
            copy.title = nextTitle;
          } else {
            delete copy.title;
          }
          onChange(copy);
        }}
      />

      {renderBody()}
    </div>
  );
};
