import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  Code,
  Eye,
  FileText,
  Plus,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { QuizExplanation } from '@/features/quiz/components/QuizExplanation';
import { QuizExplanationV4 } from '@/features/quiz/components/v4/QuizExplanationV4';
import { getBiTextParts, hasV4Explanation } from '@/features/quiz/utils/quizV4Adapter';
import { parseExplanationPayload } from '@/features/quiz/utils/explanationParser';
import {
  EXPLANATION_BLOCK_META,
  V4_FORMATTING_SNIPPETS,
  buildBiTextUpdate,
  collectV4BilingualWarnings,
  collectV4FormattingWarnings,
  createDefaultExplanationBlock,
  createStarterExplanationV4,
  sanitizeExplanationV4ForSave,
  type V4FormattingSnippet,
} from '../utils/explanationV4Validation';
import {
  BiTextInputs,
  ExplanationV4BlockEditor,
  type FieldFocusRegistrar,
} from './ExplanationV4BlockEditor';
import type { Question } from '@/types/models';
import type {
  ExplanationBlock,
  ExplanationBlockType,
  ExplanationV4,
  OfficialKeyStatus,
  OptionIdV4,
  OptionsWhyWrongV4,
  RenderMetaV4,
  StemBlock,
  UiLangMode,
} from '@/types/quizV4';

export type ExplanationV4EditorTab = 'visual' | 'preview' | 'json';

export interface ExplanationV4QuestionContext {
  id?: string;
  v1_id?: string;
  subject?: string;
  topic?: string;
  subTopic?: string;
  tags?: string[];
  question?: string;
  question_hi?: string;
  options: string[];
  options_hi?: string[];
  correct: string;
  correct_ids?: string[];
  official_key_status: OfficialKeyStatus;
  verified: boolean;
  as_of: string | null;
  render_meta: RenderMetaV4 | null;
  stem_blocks: StemBlock[] | null;
  explanation_image_url?: string;
}

export interface ExplanationV4EditorProps {
  idPrefix: string;
  questionContext: ExplanationV4QuestionContext;
  explanationV4: ExplanationV4 | null;
  onChangeExplanationV4: (next: ExplanationV4 | null) => void;
  optionsWhyWrong: OptionsWhyWrongV4 | null;
  onChangeOptionsWhyWrong: (next: OptionsWhyWrongV4 | null) => void;
  clearedWhyWrongSlots?: string[];
  legacyExplanation: Record<string, any>;
  onChangeLegacyExplanation: (next: Record<string, any>) => void;
  legacyExtra?: React.ReactNode;
  mode?: ExplanationV4EditorTab;
  onModeChange?: (next: ExplanationV4EditorTab) => void;
  rawV4Json?: string;
  onRawV4JsonChange?: (next: string) => void;
  legacyMode?: 'visual' | 'json';
  onLegacyModeChange?: (next: 'visual' | 'json') => void;
  rawLegacyJson?: string;
  onRawLegacyJsonChange?: (next: string) => void;
  v4Error?: string | null;
  legacyError?: string | null;
  onClearV4Error?: () => void;
  onClearLegacyError?: () => void;
  onDirty?: () => void;
}

const PREVIEW_LANG_OPTIONS: ReadonlyArray<{ id: UiLangMode; label: string }> = [
  { id: 'bilingual', label: 'Bilingual' },
  { id: 'en', label: 'EN' },
  { id: 'hi', label: 'HI' },
];

export const ExplanationV4Editor: React.FC<ExplanationV4EditorProps> = ({
  idPrefix,
  questionContext,
  explanationV4,
  onChangeExplanationV4,
  optionsWhyWrong,
  onChangeOptionsWhyWrong,
  clearedWhyWrongSlots = [],
  legacyExplanation,
  onChangeLegacyExplanation,
  legacyExtra,
  mode: controlledMode,
  onModeChange,
  rawV4Json: controlledRawV4Json,
  onRawV4JsonChange,
  legacyMode: controlledLegacyMode,
  onLegacyModeChange,
  rawLegacyJson: controlledRawLegacyJson,
  onRawLegacyJsonChange,
  v4Error,
  legacyError,
  onClearV4Error,
  onClearLegacyError,
  onDirty,
}) => {
  const [internalMode, setInternalMode] = useState<ExplanationV4EditorTab>('visual');
  const [internalRawV4Json, setInternalRawV4Json] = useState<string>(() =>
    explanationV4 ? JSON.stringify(explanationV4, null, 2) : ''
  );
  const [internalLegacyMode, setInternalLegacyMode] = useState<'visual' | 'json'>('visual');
  const [internalRawLegacyJson, setInternalRawLegacyJson] = useState<string>(() =>
    JSON.stringify(legacyExplanation ?? {}, null, 2)
  );
  const [localV4JsonError, setLocalV4JsonError] = useState<string | null>(null);
  const [localLegacyJsonError, setLocalLegacyJsonError] = useState<string | null>(null);
  const [previewUiLang, setPreviewUiLang] = useState<UiLangMode>('bilingual');
  const [newBlockType, setNewBlockType] = useState<ExplanationBlockType>('concept');

  const hasActiveV4 = hasV4Explanation({ explanation_v4: explanationV4 });
  const [isLegacyOpen, setIsLegacyOpen] = useState<boolean>(() => !hasActiveV4);
  const prevQuestionIdRef = useRef<string | undefined>(questionContext.id);

  useEffect(() => {
    if (prevQuestionIdRef.current !== questionContext.id) {
      prevQuestionIdRef.current = questionContext.id;
      setIsLegacyOpen(!hasV4Explanation({ explanation_v4: explanationV4 }));
      setInternalRawV4Json(explanationV4 ? JSON.stringify(explanationV4, null, 2) : '');
      setInternalRawLegacyJson(JSON.stringify(legacyExplanation ?? {}, null, 2));
      setLocalV4JsonError(null);
      setLocalLegacyJsonError(null);
    }
  }, [questionContext.id, explanationV4, legacyExplanation]);

  const mode = controlledMode ?? internalMode;
  const setMode = useCallback(
    (next: ExplanationV4EditorTab) => {
      if (onModeChange) onModeChange(next);
      else setInternalMode(next);
    },
    [onModeChange]
  );

  const rawV4Json = controlledRawV4Json ?? internalRawV4Json;
  const setRawV4Json = useCallback(
    (next: string) => {
      if (onRawV4JsonChange) onRawV4JsonChange(next);
      else setInternalRawV4Json(next);
    },
    [onRawV4JsonChange]
  );

  const legacyMode = controlledLegacyMode ?? internalLegacyMode;
  const setLegacyMode = useCallback(
    (next: 'visual' | 'json') => {
      if (onLegacyModeChange) onLegacyModeChange(next);
      else setInternalLegacyMode(next);
    },
    [onLegacyModeChange]
  );

  const rawLegacyJson = controlledRawLegacyJson ?? internalRawLegacyJson;
  const setRawLegacyJson = useCallback(
    (next: string) => {
      if (onRawLegacyJsonChange) onRawLegacyJsonChange(next);
      else setInternalRawLegacyJson(next);
    },
    [onRawLegacyJsonChange]
  );

  // Last-focused text input registry for formatting toolbar inserts
  const activeFieldRef = useRef<{
    el: HTMLInputElement | HTMLTextAreaElement;
    applyNext: (nextVal: string) => void;
  } | null>(null);

  const registerFieldFocus: FieldFocusRegistrar = useCallback((el, applyNext) => {
    activeFieldRef.current = { el, applyNext };
  }, []);

  const handleApplyFormatting = (snippet: V4FormattingSnippet) => {
    const active = activeFieldRef.current;
    if (!active || !active.el) return;
    const { el, applyNext } = active;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const selected = el.value.slice(start, end) || snippet.placeholder;
    const insertion = `${snippet.prefix}${selected}${snippet.suffix}`;
    const nextValue = el.value.slice(0, start) + insertion + el.value.slice(end);
    onDirty?.();
    applyNext(nextValue);
    window.requestAnimationFrame(() => {
      if (!document.contains(el)) return;
      el.focus();
      const selStart = start + snippet.prefix.length;
      const selEnd = selStart + selected.length;
      try {
        el.setSelectionRange(selStart, selEnd);
      } catch {
        // Ignore non-selectable input types
      }
    });
  };

  const workingV4: ExplanationV4 = useMemo(
    () =>
      explanationV4 && typeof explanationV4 === 'object'
        ? explanationV4
        : { blocks: [] },
    [explanationV4]
  );

  const formattingWarnings = useMemo(
    () =>
      collectV4FormattingWarnings(
        explanationV4,
        optionsWhyWrong,
        questionContext.stem_blocks
      ),
    [explanationV4, optionsWhyWrong, questionContext.stem_blocks]
  );

  const bilingualWarnings = useMemo(
    () =>
      collectV4BilingualWarnings(
        explanationV4,
        optionsWhyWrong,
        questionContext.stem_blocks,
        questionContext.render_meta?.lang_mode ?? 'BI'
      ),
    [
      explanationV4,
      optionsWhyWrong,
      questionContext.stem_blocks,
      questionContext.render_meta?.lang_mode,
    ]
  );

  const updateV4 = (next: ExplanationV4) => {
    onDirty?.();
    onClearV4Error?.();
    setLocalV4JsonError(null);
    onChangeExplanationV4(next);
    setRawV4Json(JSON.stringify(next, null, 2));
  };

  const handleSwitchMode = (nextMode: ExplanationV4EditorTab) => {
    if (nextMode === mode) return;
    if (mode === 'json' && nextMode !== 'json') {
      const trimmed = rawV4Json.trim();
      if (!trimmed) {
        onChangeExplanationV4(null);
        setLocalV4JsonError(null);
        onClearV4Error?.();
      } else {
        try {
          const parsed = JSON.parse(trimmed);
          const result = sanitizeExplanationV4ForSave(parsed);
          if (result.errors.length > 0) {
            setLocalV4JsonError(result.errors.join(' '));
            return;
          }
          onChangeExplanationV4(result.value);
          setLocalV4JsonError(null);
          onClearV4Error?.();
        } catch (err: any) {
          setLocalV4JsonError(`Invalid JSON syntax: ${err?.message || 'Parse error'}`);
          return;
        }
      }
    } else if (nextMode === 'json' && mode !== 'json') {
      setRawV4Json(explanationV4 ? JSON.stringify(explanationV4, null, 2) : '');
      setLocalV4JsonError(null);
    }
    setMode(nextMode);
  };

  const handleSwitchLegacyMode = (nextMode: 'visual' | 'json') => {
    if (nextMode === legacyMode) return;
    if (legacyMode === 'json' && nextMode !== 'json') {
      const trimmed = rawLegacyJson.trim();
      if (!trimmed) {
        onChangeLegacyExplanation({});
        setLocalLegacyJsonError(null);
        onClearLegacyError?.();
      } else {
        try {
          const parsed = JSON.parse(trimmed);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            throw new Error('Legacy explanation JSON must be a valid object.');
          }
          onChangeLegacyExplanation(parseExplanationPayload(parsed));
          setLocalLegacyJsonError(null);
          onClearLegacyError?.();
        } catch (err: any) {
          setLocalLegacyJsonError(`Invalid Legacy JSON: ${err?.message || 'Parse error'}`);
          return;
        }
      }
    } else if (nextMode === 'json' && legacyMode !== 'json') {
      setRawLegacyJson(JSON.stringify(legacyExplanation ?? {}, null, 2));
      setLocalLegacyJsonError(null);
    }
    setLegacyMode(nextMode);
  };

  const handleAddBlock = (type: ExplanationBlockType) => {
    const created = createDefaultExplanationBlock(type);
    const nextBlocks = [...(Array.isArray(workingV4.blocks) ? workingV4.blocks : []), created];
    updateV4({ ...workingV4, blocks: nextBlocks });
  };

  const handleUpdateBlock = (idx: number, nextBlock: ExplanationBlock) => {
    const nextBlocks = [...(workingV4.blocks || [])];
    nextBlocks[idx] = nextBlock;
    updateV4({ ...workingV4, blocks: nextBlocks });
  };

  const handleMoveBlock = (idx: number, delta: -1 | 1) => {
    const nextBlocks = [...(workingV4.blocks || [])];
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= nextBlocks.length) return;
    [nextBlocks[idx], nextBlocks[targetIdx]] = [nextBlocks[targetIdx], nextBlocks[idx]];
    updateV4({ ...workingV4, blocks: nextBlocks });
  };

  const handleRemoveBlock = (idx: number) => {
    const nextBlocks = (workingV4.blocks || []).filter((_, i) => i !== idx);
    updateV4({ ...workingV4, blocks: nextBlocks });
  };

  const handleWhyWrongChange = (slotId: OptionIdV4, nextEn: string, nextHi: string) => {
    onDirty?.();
    const prevVal = optionsWhyWrong?.[slotId];
    const updated = buildBiTextUpdate(prevVal, nextEn, nextHi);
    const hasContent =
      typeof updated === 'string'
        ? updated.length > 0
        : Boolean(updated?.en || updated?.hi);

    const nextMap: OptionsWhyWrongV4 = { ...(optionsWhyWrong ?? {}) };
    if (hasContent && updated !== undefined) {
      nextMap[slotId] = updated;
    } else {
      delete nextMap[slotId];
    }
    onChangeOptionsWhyWrong(Object.keys(nextMap).length > 0 ? nextMap : null);
  };

  const effectiveV4Error = localV4JsonError || v4Error || null;
  const effectiveLegacyError = localLegacyJsonError || legacyError || null;

  const previewQuestion: Question = useMemo(
    () => ({
      id: questionContext.id || 'draft-preview',
      v1_id: questionContext.v1_id,
      question: questionContext.question || '',
      question_hi: questionContext.question_hi || undefined,
      options: questionContext.options,
      options_hi: questionContext.options_hi,
      correct: questionContext.correct,
      correct_ids: questionContext.correct_ids,
      official_key_status: questionContext.official_key_status,
      verified: questionContext.verified,
      as_of: questionContext.as_of,
      render_meta: questionContext.render_meta,
      stem_blocks: questionContext.stem_blocks,
      options_why_wrong: optionsWhyWrong,
      explanation_v4: explanationV4,
      explanation: legacyExplanation,
      explanation_image_url: questionContext.explanation_image_url || undefined,
      subject: questionContext.subject,
      tags: questionContext.tags ?? [],
      sourceInfo: { examName: '', examYear: 0 },
      classification: {
        subject: questionContext.subject || '',
        topic: questionContext.topic || '',
        subTopic: questionContext.subTopic,
      },
      properties: { difficulty: 'Medium', questionType: 'MCQ' },
    }),
    [questionContext, optionsWhyWrong, explanationV4, legacyExplanation]
  );

  const isSlotCorrect = (idx: number, optText: string): boolean => {
    const slotId = String.fromCharCode(97 + idx) as OptionIdV4;
    if (questionContext.official_key_status === 'DELETED_BY_BOARD') return false;
    if (Array.isArray(questionContext.correct_ids) && questionContext.correct_ids.length > 0) {
      return questionContext.correct_ids.includes(slotId);
    }
    const target = questionContext.correct.trim().toLowerCase();
    return Boolean(target && optText.trim().toLowerCase() === target);
  };

  return (
    <div data-testid={`${idPrefix}-v4-editor`} className="space-y-4">
      {/* Mode Switcher Tabs: Visual v4 | Preview | JSON v4 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Explanation v4 editor mode"
          className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
        >
          {(
            [
              { id: 'visual', label: 'Visual v4', icon: FileText },
              { id: 'preview', label: 'Preview', icon: Eye },
              { id: 'json', label: 'JSON v4', icon: Code },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = mode === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`${idPrefix}-mode-${id}`}
                onClick={() => handleSwitchMode(id)}
                className={`flex-1 sm:flex-initial min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95 whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasActiveV4 ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              Hybrid v4 Active
            </span>
          ) : (
            <button
              type="button"
              onClick={() => updateV4(createStarterExplanationV4(legacyExplanation))}
              data-testid={`${idPrefix}-bootstrap-v4-btn`}
              className="min-h-[44px] px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-95"
            >
              <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Start v4 from Legacy v3</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Validation Error */}
      {effectiveV4Error && (
        <div
          role="alert"
          data-testid={`${idPrefix}-v4-error`}
          className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{effectiveV4Error}</span>
        </div>
      )}

      {/* Formatting Warnings (\ce{} / raw HTML) */}
      {formattingWarnings.length > 0 && (
        <div
          role="status"
          data-testid={`${idPrefix}-formatting-warnings`}
          className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-700/60 text-xs text-amber-900 dark:text-amber-200 space-y-1"
        >
          <div className="font-bold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            <span>Formatting Guardrails ({formattingWarnings.length})</span>
          </div>
          {formattingWarnings.slice(0, 4).map((w, idx) => (
            <p key={idx} className="pl-5 text-[11px] leading-snug">
              {w}
            </p>
          ))}
        </div>
      )}

      {/* Non-blocking Bilingual Completeness Warnings */}
      {bilingualWarnings.length > 0 && (
        <div
          role="status"
          data-testid={`${idPrefix}-bilingual-warnings`}
          className="p-3 rounded-xl bg-sky-50 dark:bg-sky-950/35 border border-sky-200 dark:border-sky-700/60 text-xs text-sky-900 dark:text-sky-200 space-y-1"
        >
          <div className="font-bold flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <span>Bilingual Completeness ({bilingualWarnings.length})</span>
          </div>
          {bilingualWarnings.slice(0, 4).map((w, idx) => (
            <p key={idx} className="pl-5 text-[11px] leading-snug">
              {w}
            </p>
          ))}
        </div>
      )}

      {/* Formatting Hints & Quick-Insert Toolbar (Visual Mode) */}
      {mode === 'visual' && (
        <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {V4_FORMATTING_SNIPPETS.map((snippet) => (
              <button
                key={snippet.id}
                type="button"
                title={snippet.title}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleApplyFormatting(snippet)}
                className="min-h-[44px] sm:min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-indigo-400 text-[11px] font-mono font-bold text-slate-700 dark:text-slate-200 transition-all active:scale-95"
              >
                {snippet.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
            Focus any v4 field and tap a button to wrap/insert: **bold**, *italic*, ++underline++, ==highlight==, {'{{box:word}}'}, {'{{ok/bad/accent:...}}'}, $KaTeX$ (no \ce&#123;...&#125;, no raw HTML).
          </p>
        </div>
      )}

      {/* TAB 1: VISUAL V4 EDITOR */}
      {mode === 'visual' && (
        <div className="space-y-4">
          {/* Hook */}
          <div className="p-3 rounded-xl border border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50/40 dark:bg-indigo-950/20">
            <BiTextInputs
              idPrefix={`${idPrefix}-hook`}
              label="Hook (One-Line Takeaway Headline)"
              value={workingV4.hook}
              multiline
              rows={2}
              onFieldFocus={registerFieldFocus}
              onChange={(nextHook) => {
                const copy: ExplanationV4 = { ...workingV4 };
                if (nextHook && (typeof nextHook === 'string' ? nextHook : nextHook.en || nextHook.hi)) {
                  copy.hook = nextHook;
                } else {
                  delete copy.hook;
                }
                updateV4(copy);
              }}
              enPlaceholder="Punchy 1-line headline explaining why the correct answer wins..."
              hiPlaceholder="सही उत्तर क्यों जीतता है, इसका 1-पंक्ति सारांश..."
            />
          </div>

          {/* Polymorphic Blocks (All 12 types) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Explanation Blocks ({(workingV4.blocks || []).length})
              </h4>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Block type to add"
                  value={newBlockType}
                  onChange={(e) => setNewBlockType(e.target.value as ExplanationBlockType)}
                  className="min-h-[44px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-100"
                >
                  {EXPLANATION_BLOCK_META.map((meta) => (
                    <option key={meta.type} value={meta.type}>
                      {meta.label} — {meta.shortHint}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  data-testid={`${idPrefix}-add-block-btn`}
                  onClick={() => handleAddBlock(newBlockType)}
                  className="min-h-[44px] px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1 active:scale-95 shrink-0"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Add Block</span>
                </button>
              </div>
            </div>

            {(workingV4.blocks || []).length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
                No v4 blocks yet. Choose any of the 12 block types above and tap <strong>Add Block</strong>.
              </div>
            ) : (
              <div className="space-y-3">
                {(workingV4.blocks || []).map((block, idx) => (
                  <ExplanationV4BlockEditor
                    key={`${block.type}-${idx}`}
                    block={block}
                    index={idx}
                    total={(workingV4.blocks || []).length}
                    idPrefix={idPrefix}
                    onFieldFocus={registerFieldFocus}
                    onChange={(nextBlock) => handleUpdateBlock(idx, nextBlock)}
                    onMoveUp={() => handleMoveBlock(idx, -1)}
                    onMoveDown={() => handleMoveBlock(idx, 1)}
                    onRemove={() => handleRemoveBlock(idx)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Trap & Takeaway */}
          <div className="grid grid-cols-1 gap-3">
            <div className="p-3 rounded-xl border border-amber-200/80 dark:border-amber-800/50 bg-amber-50/40 dark:bg-amber-950/15">
              <BiTextInputs
                idPrefix={`${idPrefix}-trap`}
                label="Common Trap (Optional)"
                value={workingV4.trap}
                multiline
                rows={2}
                onFieldFocus={registerFieldFocus}
                onChange={(nextTrap) => {
                  const copy: ExplanationV4 = { ...workingV4 };
                  if (nextTrap && (typeof nextTrap === 'string' ? nextTrap : nextTrap.en || nextTrap.hi)) {
                    copy.trap = nextTrap;
                  } else {
                    delete copy.trap;
                  }
                  updateV4(copy);
                }}
                enPlaceholder="Frequent student mistake or confusing lookalike..."
                hiPlaceholder="छात्रों की सामान्य भ्रांति या जाल..."
              />
            </div>

            <div className="p-3 rounded-xl border border-emerald-200/80 dark:border-emerald-800/50 bg-emerald-50/40 dark:bg-emerald-950/15">
              <BiTextInputs
                idPrefix={`${idPrefix}-takeaway`}
                label="Key Takeaway (Optional)"
                value={workingV4.takeaway}
                multiline
                rows={2}
                onFieldFocus={registerFieldFocus}
                onChange={(nextTakeaway) => {
                  const copy: ExplanationV4 = { ...workingV4 };
                  if (
                    nextTakeaway &&
                    (typeof nextTakeaway === 'string' ? nextTakeaway : nextTakeaway.en || nextTakeaway.hi)
                  ) {
                    copy.takeaway = nextTakeaway;
                  } else {
                    delete copy.takeaway;
                  }
                  updateV4(copy);
                }}
                enPlaceholder="High-retention memory rule or takeaway..."
                hiPlaceholder="मुख्य याद रखने योग्य निष्कर्ष..."
              />
            </div>
          </div>

          {/* Quick Check */}
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Quick Check (Optional Active-Recall Q&amp;A)
            </div>
            <BiTextInputs
              idPrefix={`${idPrefix}-qc-q`}
              label="Quick Check Question"
              value={workingV4.quick_check?.q}
              onFieldFocus={registerFieldFocus}
              onChange={(nextQ) => {
                const currentA = workingV4.quick_check?.a ?? '';
                const hasQ = Boolean(nextQ && (typeof nextQ === 'string' ? nextQ : nextQ.en || nextQ.hi));
                const hasA = Boolean(typeof currentA === 'string' ? currentA : currentA.en || currentA.hi);
                const copy: ExplanationV4 = { ...workingV4 };
                if (!hasQ && !hasA) {
                  delete copy.quick_check;
                } else {
                  copy.quick_check = { q: nextQ ?? '', a: currentA };
                }
                updateV4(copy);
              }}
            />
            <BiTextInputs
              idPrefix={`${idPrefix}-qc-a`}
              label="Quick Check Answer"
              value={workingV4.quick_check?.a}
              onFieldFocus={registerFieldFocus}
              onChange={(nextA) => {
                const currentQ = workingV4.quick_check?.q ?? '';
                const hasQ = Boolean(typeof currentQ === 'string' ? currentQ : currentQ.en || currentQ.hi);
                const hasA = Boolean(nextA && (typeof nextA === 'string' ? nextA : nextA.en || nextA.hi));
                const copy: ExplanationV4 = { ...workingV4 };
                if (!hasQ && !hasA) {
                  delete copy.quick_check;
                } else {
                  copy.quick_check = { q: currentQ, a: nextA ?? '' };
                }
                updateV4(copy);
              }}
            />
          </div>

          {/* NCERT / Standard Reference */}
          <div className="space-y-1">
            <label
              htmlFor={`${idPrefix}-ncert-ref`}
              className="text-[11px] font-bold text-slate-600 dark:text-slate-300"
            >
              NCERT / Official Source Reference (Optional)
            </label>
            <input
              id={`${idPrefix}-ncert-ref`}
              type="text"
              value={workingV4.ncert_ref ?? ''}
              onChange={(e) => {
                const copy: ExplanationV4 = { ...workingV4 };
                const val = e.target.value;
                if (val.trim()) copy.ncert_ref = val;
                else delete copy.ncert_ref;
                updateV4(copy);
              }}
              placeholder="e.g. NCERT Class 11 Polity, Ch. 5"
              className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Per-Option Bilingual Distractor Editor (`options_why_wrong`) */}
          <div
            data-testid={`${idPrefix}-why-wrong-section`}
            className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Per-Option Why Wrong (Distractor Rationales a–f)
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Auto-remaps on option edits/deletes
              </span>
            </div>

            {clearedWhyWrongSlots.length > 0 && (
              <div
                role="alert"
                className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-700/60 text-[11px] text-amber-900 dark:text-amber-200"
              >
                Cleared stale rationale for slot(s): <strong>{clearedWhyWrongSlots.join(', ')}</strong>. Please update below if needed.
              </div>
            )}

            <div className="space-y-2.5">
              {questionContext.options.slice(0, 6).map((optText, idx) => {
                const slotId = String.fromCharCode(97 + idx) as OptionIdV4;
                const upper = slotId.toUpperCase();
                const isCorrect = isSlotCorrect(idx, optText);
                const val = optionsWhyWrong?.[slotId];

                return (
                  <div
                    key={slotId}
                    className={`p-2.5 rounded-lg border space-y-1.5 ${
                      isCorrect
                        ? 'border-emerald-200/80 dark:border-emerald-800/50 bg-emerald-50/30 dark:bg-emerald-950/15'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-slate-700 dark:text-slate-200 truncate max-w-full">
                        Option {upper} ({slotId}):{' '}
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          {optText.trim() || '(empty)'}
                        </span>
                      </span>
                      {isCorrect && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                          Correct Key
                        </span>
                      )}
                    </div>
                    <BiTextInputs
                      idPrefix={`${idPrefix}-why-${slotId}`}
                      label={`Why Option ${upper} is wrong`}
                      value={val}
                      onFieldFocus={registerFieldFocus}
                      onChange={(nextVal) => {
                        const nextEn =
                          typeof nextVal === 'string' ? nextVal : nextVal?.en ?? '';
                        const nextHi =
                          typeof nextVal === 'object' && nextVal ? nextVal.hi ?? '' : '';
                        handleWhyWrongChange(slotId, nextEn, nextHi);
                      }}
                      enPlaceholder={
                        isCorrect
                          ? 'Usually empty for the correct option...'
                          : `Why Option ${upper} is incorrect (EN)...`
                      }
                      hiPlaceholder={`विकल्प ${upper} गलत क्यों है (HI)...`}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: LIVE DRAFT PREVIEW */}
      {mode === 'preview' && (
        <div
          data-testid={`${idPrefix}-v4-preview`}
          className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {hasActiveV4
                ? 'Live Student Preview (Draft v4 Polymorphic Renderer)'
                : 'Live Student Preview (Legacy v3 Fallback — No v4 Active)'}
            </h4>
            <div className="inline-flex rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5 gap-1">
              {PREVIEW_LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={previewUiLang === opt.id}
                  onClick={() => setPreviewUiLang(opt.id)}
                  className={`min-h-[44px] sm:min-h-[32px] px-2.5 py-1 rounded-md text-[11px] font-bold active:scale-95 ${
                    previewUiLang === opt.id
                      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                      : 'text-slate-500'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {hasActiveV4 ? (
            <QuizExplanationV4
              question={previewQuestion}
              explanation={explanationV4}
              uiLang={previewUiLang}
            />
          ) : (
            <QuizExplanation
              question={previewQuestion}
              explanation={legacyExplanation}
              questionId={questionContext.id}
              imageUrl={questionContext.explanation_image_url || undefined}
              languageMode={
                previewUiLang === 'en' ? 'english' : previewUiLang === 'hi' ? 'hindi' : 'bilingual'
              }
            />
          )}

          {optionsWhyWrong && Object.keys(optionsWhyWrong).length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Draft Distractor Rationales Preview
              </div>
              {Object.entries(optionsWhyWrong).map(([slot, val]) => {
                const { primary, secondary } = getBiTextParts(
                  val,
                  previewUiLang,
                  questionContext.render_meta?.lang_mode ?? 'BI',
                  false
                );
                if (!primary) return null;
                return (
                  <div
                    key={slot}
                    className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs space-y-1"
                  >
                    <span className="font-bold uppercase text-rose-600 dark:text-rose-400">
                      Option {slot.toUpperCase()}:
                    </span>
                    <MarkdownRenderer content={primary} className="text-slate-800 dark:text-slate-200" />
                    {secondary && (
                      <MarkdownRenderer
                        content={secondary}
                        className="text-slate-500 dark:text-slate-400 font-hindi"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: JSON V4 EDITOR */}
      {mode === 'json' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor={`${idPrefix}-json-v4`}
              className="text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              Raw explanation_v4 JSON (Strict Validation)
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  try {
                    const trimmed = rawV4Json.trim();
                    if (!trimmed) return;
                    const formatted = JSON.stringify(JSON.parse(trimmed), null, 2);
                    setRawV4Json(formatted);
                    setLocalV4JsonError(null);
                  } catch (err: any) {
                    setLocalV4JsonError(`Invalid JSON syntax: ${err?.message || 'Parse error'}`);
                  }
                }}
                className="min-h-[44px] sm:min-h-[34px] px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 active:scale-95"
              >
                Format JSON
              </button>
              {!rawV4Json.trim() && (
                <button
                  type="button"
                  onClick={() => updateV4(createStarterExplanationV4(legacyExplanation))}
                  className="min-h-[44px] sm:min-h-[34px] px-3 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-xs font-bold text-indigo-700 dark:text-indigo-300 active:scale-95"
                >
                  Insert Starter Template
                </button>
              )}
            </div>
          </div>

          <textarea
            id={`${idPrefix}-json-v4`}
            data-testid={`${idPrefix}-json-v4-textarea`}
            rows={12}
            value={rawV4Json}
            onChange={(e) => {
              const nextRaw = e.target.value;
              onDirty?.();
              onClearV4Error?.();
              setRawV4Json(nextRaw);
              const trimmed = nextRaw.trim();
              if (!trimmed) {
                setLocalV4JsonError(null);
                onChangeExplanationV4(null);
                return;
              }
              try {
                const parsed = JSON.parse(trimmed);
                const result = sanitizeExplanationV4ForSave(parsed);
                if (result.errors.length > 0) {
                  setLocalV4JsonError(result.errors.join(' '));
                } else {
                  setLocalV4JsonError(null);
                  onChangeExplanationV4(result.value);
                }
              } catch (err: any) {
                setLocalV4JsonError(`Invalid JSON syntax: ${err?.message || 'Parse error'}`);
              }
            }}
            placeholder='{"hook":{"en":"...","hi":"..."},"blocks":[{"type":"concept","text":{"en":"...","hi":"..."}}]}'
            className="w-full px-3 py-2.5 bg-slate-900 text-emerald-300 font-mono text-xs rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
      )}

      {/* COLLAPSIBLE LEGACY V3 (FALLBACK) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 overflow-hidden">
        <button
          type="button"
          aria-expanded={isLegacyOpen}
          data-testid={`${idPrefix}-legacy-toggle`}
          onClick={() => setIsLegacyOpen((prev) => !prev)}
          className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-100/70 dark:hover:bg-slate-800/70 transition-colors"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Legacy v3 (Fallback)
            </span>
            {hasActiveV4 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                Shadowed by v4
              </span>
            )}
          </div>
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform ${isLegacyOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {isLegacyOpen && (
          <div className="px-3.5 pb-4 pt-2 border-t border-slate-200/80 dark:border-slate-700/80 space-y-4">
            {hasActiveV4 && (
              <div
                role="alert"
                data-testid={`${idPrefix}-legacy-shadow-warning`}
                className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300/80 dark:border-amber-700/60 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span>
                  <strong>explanation_v4 is active.</strong> Students see the v4 explanation above, not Legacy v3. Keep all 5 Legacy v3 keys filled only as a fallback for older clients and the DB constraint.
                </span>
              </div>
            )}

            <div className="flex items-center justify-end gap-1">
              <div className="inline-flex rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-0.5 gap-1">
                {(['visual', 'json'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={legacyMode === m}
                    onClick={() => handleSwitchLegacyMode(m)}
                    className={`min-h-[44px] sm:min-h-[32px] px-3 py-1 rounded-md text-[11px] font-semibold capitalize active:scale-95 ${
                      legacyMode === m
                        ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                        : 'text-slate-500'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {effectiveLegacyError && (
              <div
                role="alert"
                className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300"
              >
                {effectiveLegacyError}
              </div>
            )}

            {legacyMode === 'visual' ? (
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-700 dark:text-gray-300">
                    Summary / Concept Overview (Markdown + Math)
                  </label>
                  <textarea
                    value={legacyExplanation.summary || ''}
                    onChange={(e) => {
                      onDirty?.();
                      onChangeLegacyExplanation({ ...legacyExplanation, summary: e.target.value });
                    }}
                    rows={3}
                    className="w-full px-3 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="High-level overview of the concept..."
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    Analysis of Correct Option (Markdown)
                  </label>
                  <textarea
                    value={legacyExplanation.analysis_correct || ''}
                    onChange={(e) => {
                      onDirty?.();
                      onChangeLegacyExplanation({
                        ...legacyExplanation,
                        analysis_correct: e.target.value,
                      });
                    }}
                    rows={3}
                    className="w-full px-3 py-2 bg-emerald-50/30 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/40 rounded-xl text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-emerald-500 outline-none"
                    placeholder="Detailed breakdown explaining why the correct choice is true..."
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-600 dark:text-gray-400">
                    Analysis of Incorrect Options (Optional)
                  </label>
                  <textarea
                    value={legacyExplanation.analysis_incorrect || ''}
                    onChange={(e) => {
                      onDirty?.();
                      onChangeLegacyExplanation({
                        ...legacyExplanation,
                        analysis_incorrect: e.target.value,
                      });
                    }}
                    rows={2}
                    className="w-full px-3 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="Why the alternative options are false..."
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-600 dark:text-gray-400">
                    Concluding Note (Markdown + Bilingual)
                  </label>
                  <textarea
                    value={legacyExplanation.conclusion || ''}
                    onChange={(e) => {
                      onDirty?.();
                      onChangeLegacyExplanation({
                        ...legacyExplanation,
                        conclusion: e.target.value,
                      });
                    }}
                    rows={2}
                    className="w-full px-3 py-2 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder="Concluding Note (English + Hindi takeaway)..."
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-gray-600 dark:text-gray-400">
                    Interesting Fact / 6-Dimensional Insights (Markdown)
                  </label>
                  <textarea
                    value={legacyExplanation.fact || ''}
                    onChange={(e) => {
                      onDirty?.();
                      onChangeLegacyExplanation({ ...legacyExplanation, fact: e.target.value });
                    }}
                    rows={3}
                    className="w-full px-3 py-2 bg-amber-50/30 dark:bg-amber-950/10 border border-amber-200/70 dark:border-amber-800/40 rounded-xl text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-amber-500 outline-none"
                    placeholder="Interesting Fact / रोचक तथ्य..."
                  />
                </div>

                {legacyExtra}
              </div>
            ) : (
              <textarea
                aria-label="Legacy v3 explanation JSON"
                rows={9}
                value={rawLegacyJson}
                onChange={(e) => {
                  onDirty?.();
                  onClearLegacyError?.();
                  setRawLegacyJson(e.target.value);
                  setLocalLegacyJsonError(null);
                }}
                className="w-full px-3 py-2 bg-gray-900 text-emerald-400 font-mono text-xs rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
};
