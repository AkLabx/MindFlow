import React, { useState } from 'react';
import { AlertCircle, ChevronDown, Code, Plus, Sparkles, Trash2 } from 'lucide-react';
import { BiTextInputs } from './ExplanationV4BlockEditor';
import { sanitizeStemBlocks } from '../utils/explanationV4Validation';
import type { LangMode, RenderMetaV4, StemBlock } from '@/types/quizV4';

interface V4MetadataFieldsProps {
  idPrefix: string;
  schemaVersion: 1 | 4;
  renderMeta: RenderMetaV4 | null;
  onChangeRenderMeta: (next: RenderMetaV4 | null) => void;
  asOf: string | null;
  onChangeAsOf: (next: string | null) => void;
  stemBlocks: StemBlock[] | null;
  onChangeStemBlocks: (next: StemBlock[] | null) => void;
  stemBlocksRawJson: string;
  onChangeStemBlocksRawJson: (next: string) => void;
  stemBlocksJsonError?: string | null;
  onAutoDetectLatex: () => boolean;
  onDirty?: () => void;
}

export const V4MetadataFields: React.FC<V4MetadataFieldsProps> = ({
  idPrefix,
  schemaVersion,
  renderMeta,
  onChangeRenderMeta,
  asOf,
  onChangeAsOf,
  stemBlocks,
  onChangeStemBlocks,
  stemBlocksRawJson,
  onChangeStemBlocksRawJson,
  stemBlocksJsonError,
  onAutoDetectLatex,
  onDirty,
}) => {
  const [stemMode, setStemMode] = useState<'visual' | 'json'>('visual');
  const [localJsonError, setLocalJsonError] = useState<string | null>(null);
  const currentLangMode: LangMode = renderMeta?.lang_mode ?? 'BI';
  const currentHasLatex = Boolean(renderMeta?.has_latex);
  const effectiveError = stemBlocksJsonError || localJsonError;
  const blocks = stemBlocks ?? [];

  const updateMeta = (patch: Partial<RenderMetaV4>) => {
    onDirty?.();
    onChangeRenderMeta({
      lang_mode: patch.lang_mode ?? currentLangMode,
      has_latex: patch.has_latex ?? currentHasLatex,
    });
  };

  const handleSwitchStemMode = (nextMode: 'visual' | 'json') => {
    if (nextMode === stemMode) return;
    if (nextMode === 'json') {
      onChangeStemBlocksRawJson(blocks.length > 0 ? JSON.stringify(blocks, null, 2) : '');
      setLocalJsonError(null);
      setStemMode('json');
      return;
    }
    const trimmed = stemBlocksRawJson.trim();
    if (!trimmed) {
      onChangeStemBlocks(null);
      setLocalJsonError(null);
      setStemMode('visual');
      return;
    }
    try {
      const parsed = JSON.parse(trimmed);
      const res = sanitizeStemBlocks(parsed);
      if (res.errors.length > 0) {
        setLocalJsonError(res.errors[0]);
        return;
      }
      onChangeStemBlocks(res.value);
      setLocalJsonError(null);
      setStemMode('visual');
    } catch (err: any) {
      setLocalJsonError(err?.message || 'Invalid stem_blocks JSON.');
    }
  };

  const applyStemBlocks = (next: StemBlock[] | null) => {
    onDirty?.();
    onChangeStemBlocks(next);
    onChangeStemBlocksRawJson(next && next.length > 0 ? JSON.stringify(next, null, 2) : '');
    setLocalJsonError(null);
  };

  const addStemBlock = (type: StemBlock['type']) => {
    let created: StemBlock;
    if (type === 'statements') {
      created = { type: 'statements', items: [{ en: '', hi: '' }] };
    } else if (type === 'table') {
      created = {
        type: 'table',
        columns: [{ en: '', hi: '' }, { en: '', hi: '' }],
        rows: [[{ en: '', hi: '' }, { en: '', hi: '' }]],
      };
    } else {
      created = { type: 'image', url: '', alt: { en: '', hi: '' } };
    }
    applyStemBlocks([...blocks, created]);
  };

  return (
    <details
      open={Boolean(effectiveError || blocks.length > 0 || asOf)}
      className="group rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 overflow-hidden"
    >
      <summary className="list-none [&::-webkit-details-marker]:hidden min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer select-none">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            Hybrid v4 Metadata &amp; Stem Blocks
          </span>
          <span
            data-testid={`${idPrefix}-schema-badge`}
            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
              schemaVersion === 4
                ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
            }`}
          >
            schema v{schemaVersion}
          </span>
        </div>
        <ChevronDown className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180 shrink-0" />
      </summary>

      <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-200/80 dark:border-slate-700/80 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label
              htmlFor={`${idPrefix}-lang-mode`}
              className="text-[11px] font-bold text-slate-600 dark:text-slate-300"
            >
              Language Lock (lang_mode)
            </label>
            <select
              id={`${idPrefix}-lang-mode`}
              value={currentLangMode}
              onChange={(e) => updateMeta({ lang_mode: e.target.value as LangMode })}
              className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="BI">BI (Follow Student Mode)</option>
              <option value="EN">EN (Lock Stem/Options to English)</option>
              <option value="HI">HI (Lock Question to Hindi)</option>
            </select>
          </div>

          <div className="space-y-1">
            <label
              htmlFor={`${idPrefix}-as-of`}
              className="text-[11px] font-bold text-slate-600 dark:text-slate-300"
            >
              As-Of Date (optional)
            </label>
            <input
              id={`${idPrefix}-as-of`}
              type="text"
              value={asOf ?? ''}
              onChange={(e) => {
                onDirty?.();
                onChangeAsOf(e.target.value.trim() ? e.target.value : null);
              }}
              placeholder="e.g. 2026-06 or 2026-06-15"
              className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 block">
              LaTeX Flag (has_latex)
            </span>
            <div className="flex items-center gap-2 min-h-[44px]">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer min-h-[44px]">
                <input
                  type="checkbox"
                  checked={currentHasLatex}
                  onChange={(e) => updateMeta({ has_latex: e.target.checked })}
                  className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Has LaTeX</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  const detected = onAutoDetectLatex();
                  updateMeta({ has_latex: detected });
                }}
                className="min-h-[44px] px-2.5 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold inline-flex items-center gap-1 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 active:scale-95"
              >
                <Sparkles className="w-3.5 h-3.5" /> Auto
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Structured Stem Blocks — {blocks.length}
            </span>
            <div className="inline-flex rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5 gap-1">
              <button
                type="button"
                aria-pressed={stemMode === 'visual'}
                onClick={() => handleSwitchStemMode('visual')}
                className={`min-h-[44px] px-3 py-1 rounded-md text-[11px] font-bold active:scale-95 ${
                  stemMode === 'visual'
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'text-slate-500'
                }`}
              >
                Visual
              </button>
              <button
                type="button"
                aria-pressed={stemMode === 'json'}
                onClick={() => handleSwitchStemMode('json')}
                className={`min-h-[44px] px-3 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 ${
                  stemMode === 'json'
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'text-slate-500'
                }`}
              >
                <Code className="w-3 h-3" /> JSON
              </button>
            </div>
          </div>

          {effectiveError && (
            <div
              role="alert"
              className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{effectiveError}</span>
            </div>
          )}

          {stemMode === 'json' ? (
            <textarea
              aria-label="stem_blocks JSON"
              rows={6}
              value={stemBlocksRawJson}
              onChange={(e) => {
                onDirty?.();
                onChangeStemBlocksRawJson(e.target.value);
                const val = e.target.value.trim();
                if (!val) {
                  setLocalJsonError(null);
                  return;
                }
                try {
                  const res = sanitizeStemBlocks(JSON.parse(val));
                  setLocalJsonError(res.errors[0] ?? null);
                } catch (err: any) {
                  setLocalJsonError(err?.message || 'Invalid JSON.');
                }
              }}
              placeholder='[{"type":"statements","items":[{"en":"Statement 1","hi":"कथन 1"}]}]'
              className="w-full px-3 py-2 rounded-lg bg-slate-900 text-emerald-300 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          ) : (
            <div className="space-y-2.5">
              {blocks.map((sb, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase text-indigo-600 dark:text-indigo-400">
                      Stem #{idx + 1} · {sb.type}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove stem block ${idx + 1}`}
                      onClick={() => {
                        const next = blocks.filter((_, i) => i !== idx);
                        applyStemBlocks(next.length > 0 ? next : null);
                      }}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 active:scale-95"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  {sb.type === 'statements' && (
                    <div className="space-y-2">
                      {sb.items.map((st, sIdx) => (
                        <BiTextInputs
                          key={sIdx}
                          idPrefix={`${idPrefix}-sb-${idx}-st-${sIdx}`}
                          label={`Statement ${sIdx + 1}`}
                          value={st}
                          onChange={(nextSt) => {
                            const next = blocks.map((b, bi) => {
                              if (bi !== idx || b.type !== 'statements') return b;
                              const items = [...b.items];
                              items[sIdx] = nextSt ?? '';
                              return { ...b, items };
                            });
                            applyStemBlocks(next);
                          }}
                        />
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          const next = blocks.map((b, bi) =>
                            bi === idx && b.type === 'statements'
                              ? { ...b, items: [...b.items, { en: '', hi: '' }] }
                              : b
                          );
                          applyStemBlocks(next);
                        }}
                        className="min-h-[44px] px-3 py-1 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 active:scale-95"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Statement
                      </button>
                    </div>
                  )}
                  {sb.type === 'image' && (
                    <div className="space-y-2">
                      <input
                        type="url"
                        aria-label={`Stem block ${idx + 1} image URL`}
                        value={sb.url}
                        onChange={(e) => {
                          const next = blocks.map((b, bi) =>
                            bi === idx && b.type === 'image' ? { ...b, url: e.target.value } : b
                          );
                          applyStemBlocks(next);
                        }}
                        placeholder="https://..."
                        className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                      />
                      <BiTextInputs
                        idPrefix={`${idPrefix}-sb-${idx}-alt`}
                        label="Alt Text"
                        value={sb.alt}
                        onChange={(nextAlt) => {
                          const next = blocks.map((b, bi) =>
                            bi === idx && b.type === 'image' ? { ...b, alt: nextAlt ?? '' } : b
                          );
                          applyStemBlocks(next);
                        }}
                      />
                    </div>
                  )}
                  {sb.type === 'table' && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Switch to the <strong>JSON</strong> toggle above to edit multi-column stem table cells cleanly.
                    </p>
                  )}
                </div>
              ))}

              <div className="flex flex-wrap gap-2">
                {(['statements', 'table', 'image'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => addStemBlock(t)}
                    className="min-h-[44px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 hover:border-indigo-400 active:scale-95"
                  >
                    <Plus className="w-3.5 h-3.5" /> {t}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </details>
  );
};
