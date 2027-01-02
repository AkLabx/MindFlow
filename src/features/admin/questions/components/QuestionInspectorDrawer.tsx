import React, { useId, useState, useEffect, useMemo, useRef } from 'react';
import { copyTextToClipboard } from '@/utils/clipboard';
import {
  X,
  CheckCircle2,
  Trash2,
  Edit2,
  Save,
  HelpCircle,
  Copy,
  Check,
  Plus,
  RotateCcw,
} from 'lucide-react';
import {
  QuestionRecord,
  saveQuestion,
  softDeleteQuestion,
} from '../services/adminQuestionsService';
import {
  CANONICAL_SUBJECTS,
  getSubTopicsForTopic,
  getTopicsForSubject,
  isValidTaxonomyTuple,
  resolveCanonicalSubject,
  useQuestionTaxonomy,
} from '@/features/quiz/services/questionTaxonomyService';
import { useNotification } from '@/stores/useNotificationStore';
import { hasV4Explanation, resolveOfficialKeyStatusV4 } from '@/features/quiz/utils/quizV4Adapter';
import {
  ExplanationV4Editor,
  type ExplanationV4EditorTab,
} from './ExplanationV4Editor';
import { V4MetadataFields } from './V4MetadataFields';
import {
  compactOptionsWhyWrong,
  detectQuestionHasLatex,
  remapOptionsWhyWrongOnEdit,
  remapOptionsWhyWrongOnRemove,
  sanitizeAsOf,
  sanitizeExplanationV4ForSave,
  sanitizeOptionsWhyWrong,
  sanitizeRenderMeta,
  sanitizeStemBlocks,
  syncCorrectIdsFromOptions,
} from '../utils/explanationV4Validation';
import type {
  ExplanationV4,
  OfficialKeyStatus,
  OptionsWhyWrongV4,
  RenderMetaV4,
  StemBlock,
} from '@/types/quizV4';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { isEnglishOnlySubject } from '@/features/quiz/utils/questionLanguagePolicy';
import {
  BilingualMode,
  BilingualModeToggle,
  QuestionBilingualPreview,
  normalizeQuestionOptions,
  parseQuestionExplanation,
} from './QuestionBilingualPreview';

interface QuestionInspectorDrawerProps {
  question: QuestionRecord | null;
  isOpen: boolean;
  onClose: () => void;
  onQuestionUpdated: (updatedQuestion?: QuestionRecord) => void;
  availableSubjects?: string[];
  initialEditMode?: boolean;
}

interface EditableQuestionState {
  subject: string;
  topic: string;
  subTopic: string;
  difficulty: string;
  question_source: 'PYQ' | 'EXPERT';
  question: string;
  question_hi: string;
  options: string[];
  options_hi: string[];
  correct: string;
  official_key_status: OfficialKeyStatus;
  verified: boolean;
  schema_version: 1 | 4;
  as_of: string | null;
  render_meta: RenderMetaV4 | null;
  stem_blocks: StemBlock[] | null;
  stemBlocksRawJson: string;
  options_why_wrong: OptionsWhyWrongV4 | null;
  explanation_v4: ExplanationV4 | null;
  explanationV4Mode: ExplanationV4EditorTab;
  rawExplanationV4Json: string;
  explanationMode: 'visual' | 'json';
  explanationFields: {
    fact: string;
    summary: string;
    analysis_correct: string;
    analysis_incorrect: string;
    conclusion: string;
  };
  explanationJson: string;
}

const buildDirtySnapshot = (state: EditableQuestionState): string => {
  const { explanationV4Mode: _omitV4Mode, explanationMode: _omitLegacyMode, ...dataSlice } = state;
  return JSON.stringify(dataSlice);
};

const buildEditableState = (question: QuestionRecord): EditableQuestionState => {
  const normalizedOpts = normalizeQuestionOptions(question.options, question.options_hi);
  const enOptions =
    normalizedOpts.length > 0 ? normalizedOpts.map((o) => o.enText) : ['', '', '', ''];
  const hiOptions =
    normalizedOpts.length > 0 ? normalizedOpts.map((o) => o.hiText || '') : ['', '', '', ''];
  const parsedExpl = parseQuestionExplanation(question.explanation);
  const resolvedSubject = resolveCanonicalSubject(question.subject) || CANONICAL_SUBJECTS[0];
  const resolvedKeyStatus = resolveOfficialKeyStatusV4(question as any);
  const resolvedV4: ExplanationV4 | null =
    question.explanation_v4 &&
    typeof question.explanation_v4 === 'object' &&
    !Array.isArray(question.explanation_v4)
      ? JSON.parse(JSON.stringify(question.explanation_v4))
      : null;
  const resolvedWhyWrong: OptionsWhyWrongV4 | null =
    question.options_why_wrong && typeof question.options_why_wrong === 'object'
      ? JSON.parse(JSON.stringify(question.options_why_wrong))
      : null;
  const resolvedStemBlocks: StemBlock[] | null = Array.isArray(question.stem_blocks)
    ? JSON.parse(JSON.stringify(question.stem_blocks))
    : null;
  const resolvedRenderMeta: RenderMetaV4 | null =
    question.render_meta && typeof question.render_meta === 'object'
      ? { ...question.render_meta }
      : null;
  const resolvedAsOf =
    typeof question.as_of === 'string' && question.as_of.trim() ? question.as_of.trim() : null;
  const resolvedSchemaVersion: 1 | 4 =
    question.schema_version === 4 || hasV4Explanation({ explanation_v4: resolvedV4 }) ? 4 : 1;

  return {
    subject: resolvedSubject,
    topic: question.topic || '',
    subTopic: question.subTopic || '',
    difficulty: question.difficulty || 'Medium',
    question_source: question.question_source === 'EXPERT' ? 'EXPERT' : 'PYQ',
    question: question.question || '',
    question_hi: question.question_hi || '',
    options: enOptions,
    options_hi: hiOptions,
    correct: question.correct || '',
    official_key_status: resolvedKeyStatus,
    verified: Boolean(question.verified),
    schema_version: resolvedSchemaVersion,
    as_of: resolvedAsOf,
    render_meta: resolvedRenderMeta,
    stem_blocks: resolvedStemBlocks,
    stemBlocksRawJson: resolvedStemBlocks ? JSON.stringify(resolvedStemBlocks, null, 2) : '',
    options_why_wrong: resolvedWhyWrong,
    explanation_v4: resolvedV4,
    explanationV4Mode: 'visual',
    rawExplanationV4Json: resolvedV4 ? JSON.stringify(resolvedV4, null, 2) : '',
    explanationMode: 'visual',
    explanationFields: {
      fact: String(parsedExpl.fact ?? ''),
      summary: String(parsedExpl.summary ?? ''),
      analysis_correct: String(parsedExpl.analysis_correct ?? ''),
      analysis_incorrect: String(parsedExpl.analysis_incorrect ?? ''),
      conclusion: String(parsedExpl.conclusion ?? ''),
    },
    explanationJson: JSON.stringify(parsedExpl, null, 2),
  };
};

export const QuestionInspectorDrawer: React.FC<QuestionInspectorDrawerProps> = ({
  question,
  isOpen,
  onClose,
  onQuestionUpdated,
  availableSubjects = [],
  initialEditMode = false,
}) => {
  const titleId = useId();
  const { showToast } = useNotification();

  const [isEditing, setIsEditing] = useState(Boolean(initialEditMode));
  const [isSaving, setIsSaving] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [bilingualMode, setBilingualMode] = useState<BilingualMode>('both');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  const [formState, setFormState] = useState<EditableQuestionState | null>(null);
  const [clearedWhyWrongSlots, setClearedWhyWrongSlots] = useState<string[]>([]);
  const [v4Error, setV4Error] = useState<string | null>(null);
  const [legacyError, setLegacyError] = useState<string | null>(null);
  const [stemBlocksError, setStemBlocksError] = useState<string | null>(null);
  const initialSnapshotRef = useRef<string>('');
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (question && isOpen) {
      const next = buildEditableState(question);
      setFormState(next);
      initialSnapshotRef.current = buildDirtySnapshot(next);
      setClearedWhyWrongSlots([]);
      setV4Error(null);
      setLegacyError(null);
      setStemBlocksError(null);
      setIsEditing(Boolean(initialEditMode));
      setShowDeleteConfirm(false);
      setShowDiscardConfirm(false);
    }
  }, [question, isOpen, initialEditMode]);

  const isDirty = useMemo(() => {
    if (!isEditing || !formState) return false;
    return buildDirtySnapshot(formState) !== initialSnapshotRef.current;
  }, [isEditing, formState]);

  const { tree: taxonomyTree, subjects: canonicalSubjects } = useQuestionTaxonomy();

  const subjectChoices = useMemo(() => {
    const set = new Set<string>([...canonicalSubjects, ...availableSubjects.filter(Boolean)]);
    return Array.from(set).filter((s) => (CANONICAL_SUBJECTS as readonly string[]).includes(s));
  }, [availableSubjects, canonicalSubjects]);

  const topicChoices = useMemo(
    () => (formState ? getTopicsForSubject(formState.subject, taxonomyTree) : []),
    [formState?.subject, taxonomyTree]
  );

  const subTopicChoices = useMemo(
    () =>
      formState ? getSubTopicsForTopic(formState.subject, formState.topic, taxonomyTree) : [],
    [formState?.subject, formState?.topic, taxonomyTree]
  );

  if (!question || !formState) return null;

  const handleCopyId = async () => {
    const copied = await copyTextToClipboard(question.id);
    if (copied) {
      if (isMountedRef.current) {
        setCopiedId(true);
        setTimeout(() => {
          if (isMountedRef.current) setCopiedId(false);
        }, 2000);
      }
    } else {
      showToast({
        title: 'Copy Failed',
        message: 'Could not copy question UUID to clipboard.',
        variant: 'error',
      });
    }
  };

  const handleRequestClose = () => {
    if (isSaving) return;
    if (isDirty) {
      setShowDiscardConfirm(true);
      return;
    }
    onClose();
  };

  const handleCancelEdit = () => {
    const reset = buildEditableState(question);
    setFormState(reset);
    initialSnapshotRef.current = buildDirtySnapshot(reset);
    setClearedWhyWrongSlots([]);
    setV4Error(null);
    setLegacyError(null);
    setStemBlocksError(null);
    setIsEditing(false);
  };

  const handleSave = async () => {
    if (!formState.question.trim()) {
      showToast({
        title: 'Question Required',
        message: 'English question statement cannot be empty.',
        variant: 'error',
      });
      return;
    }

    // Validate Hybrid v4 Explanation (`explanation_v4`)
    let finalExplanationV4: ExplanationV4 | null = null;
    if (formState.explanationV4Mode === 'json') {
      const trimmedV4 = formState.rawExplanationV4Json.trim();
      if (trimmedV4) {
        try {
          const parsedV4 = JSON.parse(trimmedV4);
          const v4Res = sanitizeExplanationV4ForSave(parsedV4);
          if (v4Res.errors.length > 0) {
            const msg = v4Res.errors.join(' ');
            setV4Error(msg);
            showToast({ title: 'Invalid v4 Explanation', message: msg, variant: 'error' });
            return;
          }
          finalExplanationV4 = v4Res.value;
        } catch (err: any) {
          const msg = `Invalid v4 JSON: ${err?.message || 'Parse error'}`;
          setV4Error(msg);
          showToast({ title: 'Invalid v4 JSON', message: msg, variant: 'error' });
          return;
        }
      }
    } else if (formState.explanation_v4) {
      const v4Res = sanitizeExplanationV4ForSave(formState.explanation_v4);
      if (v4Res.errors.length > 0) {
        const msg = v4Res.errors.join(' ');
        setV4Error(msg);
        showToast({ title: 'Invalid v4 Explanation', message: msg, variant: 'error' });
        return;
      }
      finalExplanationV4 = v4Res.value;
    }
    setV4Error(null);

    // Validate Hybrid v4 Metadata (`stem_blocks`, `render_meta`, `as_of`)
    let finalStemBlocks: StemBlock[] | null = null;
    if (formState.stemBlocksRawJson.trim()) {
      try {
        const stemRes = sanitizeStemBlocks(JSON.parse(formState.stemBlocksRawJson));
        if (stemRes.errors.length > 0) {
          const msg = stemRes.errors.join(' ');
          setStemBlocksError(msg);
          showToast({ title: 'Invalid Stem Blocks', message: msg, variant: 'error' });
          return;
        }
        finalStemBlocks = stemRes.value;
      } catch (err: any) {
        const msg = `Invalid stem_blocks JSON: ${err?.message || 'Parse error'}`;
        setStemBlocksError(msg);
        showToast({ title: 'Invalid Stem Blocks JSON', message: msg, variant: 'error' });
        return;
      }
    } else if (formState.stem_blocks && formState.stem_blocks.length > 0) {
      const stemRes = sanitizeStemBlocks(formState.stem_blocks);
      if (stemRes.errors.length > 0) {
        const msg = stemRes.errors.join(' ');
        setStemBlocksError(msg);
        showToast({ title: 'Invalid Stem Blocks', message: msg, variant: 'error' });
        return;
      }
      finalStemBlocks = stemRes.value;
    }
    setStemBlocksError(null);

    const renderMetaRes = sanitizeRenderMeta(formState.render_meta);
    if (renderMetaRes.errors.length > 0) {
      showToast({ title: 'Invalid Render Meta', message: renderMetaRes.errors.join(' '), variant: 'error' });
      return;
    }
    const asOfRes = sanitizeAsOf(formState.as_of);
    if (asOfRes.errors.length > 0) {
      showToast({ title: 'Invalid As-Of Date', message: asOfRes.errors.join(' '), variant: 'error' });
      return;
    }

    // Validate Legacy v3 Explanation Fallback
    let nextExplanation: Record<string, any> = {};
    if (formState.explanationMode === 'json') {
      try {
        const parsed = formState.explanationJson.trim()
          ? JSON.parse(formState.explanationJson)
          : {};
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('Explanation JSON must be a valid object.');
        }
        nextExplanation = parsed;
      } catch (err: any) {
        const msg = err?.message || 'Please fix the explanation JSON syntax before saving.';
        setLegacyError(msg);
        showToast({
          title: 'Invalid Explanation JSON',
          message: msg,
          variant: 'error',
        });
        return;
      }
    } else {
      const base = parseQuestionExplanation(question.explanation);
      const next: Record<string, any> = { ...base };
      const keys = [
        'fact',
        'summary',
        'analysis_correct',
        'analysis_incorrect',
        'conclusion',
      ] as const;
      for (const k of keys) {
        const trimmedVal = formState.explanationFields[k].trim();
        if (trimmedVal) next[k] = trimmedVal;
        else delete next[k];
      }
      nextExplanation = next;
    }
    setLegacyError(null);

    const taxonomyChanged =
      formState.subject.trim() !== (question.subject || '').trim() ||
      formState.topic.trim() !== (question.topic || '').trim() ||
      formState.subTopic.trim() !== (question.subTopic || '').trim();

    if (
      taxonomyChanged &&
      !isValidTaxonomyTuple(formState.subject, formState.topic, formState.subTopic, taxonomyTree)
    ) {
      showToast({
        title: 'Taxonomy Required',
        message: 'Select a valid Subject, Topic, and Subtopic from the canonical taxonomy.',
        variant: 'error',
      });
      return;
    }

    const keptPairs = formState.options
      .map((opt, idx) => ({
        en: opt.trim(),
        hi: (formState.options_hi[idx] ?? '').trim(),
        origIdx: idx,
      }))
      .filter((pair) => pair.en.length > 0);
    const cleanEnOptions = keptPairs.map((pair) => pair.en);
    const cleanHiOptions = keptPairs.map((pair) => pair.hi);
    const hasHindiOpts = cleanHiOptions.some(Boolean);

    const nextOfficialKeyStatus = formState.official_key_status;
    const computedCorrectIds = syncCorrectIdsFromOptions(
      cleanEnOptions,
      formState.correct,
      nextOfficialKeyStatus
    );

    const compactedWhyWrong = compactOptionsWhyWrong(formState.options_why_wrong, keptPairs);
    const whyWrongRes = sanitizeOptionsWhyWrong(compactedWhyWrong);
    if (whyWrongRes.errors.length > 0) {
      const msg = whyWrongRes.errors.join(' ');
      setV4Error(msg);
      showToast({ title: 'Invalid Distractor Rationales', message: msg, variant: 'error' });
      return;
    }

    const hadOriginalV4 = Boolean(question.explanation_v4);
    const finalSchemaVersion: 1 | 4 = finalExplanationV4
      ? 4
      : hadOriginalV4
        ? 1
        : formState.schema_version;
    const shouldIncludeExplanationV4 = finalExplanationV4 !== null || hadOriginalV4;

    const isEnglishLocked = isEnglishOnlySubject(formState.subject.trim());
    setIsSaving(true);
    try {
      const updatedRecord = await saveQuestion({
        id: question.id,
        subject: formState.subject.trim(),
        topic: formState.topic.trim(),
        subTopic: formState.subTopic.trim(),
        difficulty: formState.difficulty,
        question_source: formState.question_source,
        question: formState.question.trim(),
        question_hi: isEnglishLocked ? null : formState.question_hi.trim() || undefined,
        options: cleanEnOptions,
        options_hi: isEnglishLocked ? null : hasHindiOpts ? cleanHiOptions : undefined,
        correct: formState.correct.trim(),
        correct_ids: computedCorrectIds,
        official_key_status: nextOfficialKeyStatus,
        verified: formState.verified,
        options_why_wrong: whyWrongRes.value,
        explanation: nextExplanation,
        schema_version: finalSchemaVersion,
        stem_blocks: finalStemBlocks,
        render_meta: renderMetaRes.value,
        as_of: asOfRes.value,
        ...(shouldIncludeExplanationV4 ? { explanation_v4: finalExplanationV4 } : {}),
      });

      if (!isMountedRef.current) return;
      showToast({
        title: 'Question Saved',
        message: 'Question updated and downstream caches synced.',
        variant: 'success',
      });
      setIsEditing(false);
      onQuestionUpdated(updatedRecord);
    } catch (err: any) {
      if (!isMountedRef.current) return;
      showToast({
        title: 'Save Failed',
        message: err?.message || 'Could not save question.',
        variant: 'error',
      });
    } finally {
      if (isMountedRef.current) {
        setIsSaving(false);
      }
    }
  };

  const confirmSoftDelete = async () => {
    setIsSaving(true);
    try {
      await softDeleteQuestion(question.id);
      if (!isMountedRef.current) return;
      setShowDeleteConfirm(false);
      showToast({
        title: 'Question Deleted',
        message: 'Question soft-deleted and removed from downstream caches.',
        variant: 'success',
      });
      onClose();
      onQuestionUpdated();
    } catch (err: any) {
      if (!isMountedRef.current) return;
      showToast({
        title: 'Delete Failed',
        message: err?.message || 'Could not delete question.',
        variant: 'error',
      });
    } finally {
      if (isMountedRef.current) {
        setIsSaving(false);
      }
    }
  };

  const updateOptionAt = (idx: number, lang: 'en' | 'hi', value: string) => {
    if (lang === 'en') {
      const prevOpt = formState.options[idx] ?? '';
      const nextOpts = [...formState.options];
      nextOpts[idx] = value;
      const shouldSyncCorrect =
        formState.correct.trim() !== '' && formState.correct.trim() === prevOpt.trim();
      const { next: nextWhy, clearedSlot } = remapOptionsWhyWrongOnEdit(
        formState.options_why_wrong,
        idx,
        prevOpt,
        value
      );
      if (clearedSlot) {
        setClearedWhyWrongSlots((prev) =>
          prev.includes(clearedSlot) ? prev : [...prev, clearedSlot]
        );
      }
      setFormState({
        ...formState,
        options: nextOpts,
        options_why_wrong: clearedSlot ? nextWhy : formState.options_why_wrong,
        correct: shouldSyncCorrect ? value : formState.correct,
      });
    } else {
      const nextHi = [...formState.options_hi];
      while (nextHi.length < formState.options.length) nextHi.push('');
      nextHi[idx] = value;
      setFormState({ ...formState, options_hi: nextHi });
    }
  };

  const addOptionRow = () => {
    if (formState.options.length >= 6) return;
    setFormState({
      ...formState,
      options: [...formState.options, ''],
      options_hi: [...formState.options_hi, ''],
    });
  };

  const removeOptionRow = (idx: number) => {
    if (formState.options.length <= 2) return;
    const removedVal = formState.options[idx]?.trim() ?? '';
    const nextEn = formState.options.filter((_, i) => i !== idx);
    const nextHi = formState.options_hi.filter((_, i) => i !== idx);
    const { next: remappedWhy, clearedSlot } = remapOptionsWhyWrongOnRemove(
      formState.options_why_wrong,
      formState.options.length,
      idx
    );
    if (clearedSlot) {
      setClearedWhyWrongSlots((prev) =>
        prev.includes(clearedSlot) ? prev : [...prev, clearedSlot]
      );
    }
    setFormState({
      ...formState,
      options: nextEn,
      options_hi: nextHi,
      options_why_wrong: remappedWhy,
      correct: formState.correct.trim() === removedVal ? '' : formState.correct,
    });
  };

  return (
    <>
      <NativeDialog
        isOpen={isOpen}
        onClose={handleRequestClose}
        variant="drawer-right"
        isDirty={isDirty}
        onDirtyCloseAttempt={() => setShowDiscardConfirm(true)}
        ariaLabelledBy={titleId}
        className="max-w-2xl"
        panelClassName="relative w-full h-full bg-white dark:bg-slate-900 shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-900/70 pt-[calc(1rem_+_env(safe-area-inset-top))]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <HelpCircle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-2">
                <span
                  id={titleId}
                  className="font-bold text-slate-900 dark:text-slate-100 text-sm truncate"
                >
                  {question.subject || 'Question Inspector'}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 text-[10px] font-bold uppercase shrink-0">
                  {question.difficulty || 'Medium'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 border ${
                    (isEditing ? formState.question_source : question.question_source) === 'EXPERT'
                      ? 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800'
                      : 'bg-teal-50 dark:bg-teal-900/30 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800'
                  }`}
                >
                  {(isEditing ? formState.question_source : question.question_source) === 'EXPERT' ? 'EXPERT' : 'PYQ'}
                </span>
                {(isEditing ? formState.official_key_status : resolveOfficialKeyStatusV4(question as any)) !== 'STANDARD' && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 border bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-700/60">
                    {(isEditing ? formState.official_key_status : resolveOfficialKeyStatusV4(question as any)) === 'DELETED_BY_BOARD'
                      ? 'Deleted Key'
                      : 'Multi Key'}
                  </span>
                )}
                {Boolean(isEditing ? formState.verified : (question as any).verified) && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 border bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/60">
                    Verified
                  </span>
                )}
                {hasV4Explanation({
                  explanation_v4: isEditing ? formState.explanation_v4 : question.explanation_v4,
                }) && (
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 border bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-700/60">
                    v4
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleCopyId}
                aria-label="Copy question UUID"
                className="min-h-[44px] -my-2 flex items-center gap-1.5 text-[11px] font-mono text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 w-fit transition-all active:scale-95"
              >
                <span className="truncate max-w-[180px] sm:max-w-[260px]">
                  ID: {question.v1_id || question.id}
                </span>
                {copiedId ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 ml-auto">
            {!isEditing ? (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="min-h-[44px] min-w-[44px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-xs font-bold transition-all active:scale-95"
              >
                <Edit2 className="w-4 h-4" aria-hidden="true" />
                <span>Edit</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  disabled={isSaving}
                  className="min-h-[44px] min-w-[44px] flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold transition-all active:scale-95 disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving}
                  className="min-h-[44px] min-w-[44px] flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-all active:scale-95 shadow-sm disabled:opacity-50"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>{isSaving ? 'Saving...' : 'Save'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              disabled={isSaving}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-all active:scale-95 disabled:opacity-50"
              aria-label="Soft delete question"
              title="Soft Delete"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={handleRequestClose}
              aria-label="Close question inspector"
              className="min-w-[44px] min-h-[44px] -mr-1 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all active:scale-95"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Language Mode Toggle (View Mode) */}
        {!isEditing && <BilingualModeToggle mode={bilingualMode} onChange={setBilingualMode} />}

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-[calc(2rem_+_env(safe-area-inset-bottom))] space-y-6">
          {!isEditing ? (
            <QuestionBilingualPreview question={question} bilingualMode={bilingualMode} />
          ) : (
            <div className="space-y-6">
              {/* Classification */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="inspector-subject"
                    className="text-xs font-bold text-slate-600 dark:text-slate-300 block mb-1.5"
                  >
                    Subject
                  </label>
                  <select
                    id="inspector-subject"
                    value={formState.subject}
                    onChange={(e) => {
                      const nextSubj = e.target.value;
                      const nextTopics = getTopicsForSubject(nextSubj, taxonomyTree);
                      const nextTop = nextTopics[0] || '';
                      const nextSubs = getSubTopicsForTopic(nextSubj, nextTop, taxonomyTree);
                      setFormState({
                        ...formState,
                        subject: nextSubj,
                        topic: nextTop,
                        subTopic: nextSubs[0] || '',
                      });
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {subjectChoices.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="inspector-difficulty"
                    className="text-xs font-bold text-slate-600 dark:text-slate-300 block mb-1.5"
                  >
                    Difficulty
                  </label>
                  <select
                    id="inspector-difficulty"
                    value={formState.difficulty}
                    onChange={(e) => setFormState({ ...formState, difficulty: e.target.value })}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="inspector-topic"
                    className="text-xs font-bold text-slate-600 dark:text-slate-300 block mb-1.5"
                  >
                    Topic
                  </label>
                  <select
                    id="inspector-topic"
                    value={formState.topic}
                    onChange={(e) => {
                      const nextTop = e.target.value;
                      const nextSubs = getSubTopicsForTopic(formState.subject, nextTop, taxonomyTree);
                      setFormState({
                        ...formState,
                        topic: nextTop,
                        subTopic: nextSubs[0] || '',
                      });
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {!formState.topic && <option value="">Select Topic...</option>}
                    {formState.topic && !topicChoices.includes(formState.topic) && (
                      <option value={formState.topic}>{formState.topic} (Legacy — please reselect)</option>
                    )}
                    {topicChoices.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="inspector-subtopic"
                    className="text-xs font-bold text-slate-600 dark:text-slate-300 block mb-1.5"
                  >
                    Subtopic
                  </label>
                  <select
                    id="inspector-subtopic"
                    value={formState.subTopic}
                    onChange={(e) => setFormState({ ...formState, subTopic: e.target.value })}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {!formState.subTopic && <option value="">Select Subtopic...</option>}
                    {formState.subTopic && !subTopicChoices.includes(formState.subTopic) && (
                      <option value={formState.subTopic}>
                        {formState.subTopic} (Legacy — please reselect)
                      </option>
                    )}
                    {subTopicChoices.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300 block mb-1.5">
                  Question Source
                </span>
                <div
                  role="group"
                  aria-label="Question Source"
                  className="grid grid-cols-2 gap-2"
                >
                  {(
                    [
                      { value: 'PYQ', label: 'PYQ' },
                      { value: 'EXPERT', label: 'EXPERT' },
                    ] as const
                  ).map((opt) => {
                    const active = formState.question_source === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setFormState({ ...formState, question_source: opt.value })}
                        className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-bold transition-all active:scale-95 touch-manipulation ${
                          active
                            ? opt.value === 'PYQ'
                              ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                              : 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Stems */}
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="inspector-question-en"
                    className="text-xs font-bold text-slate-600 dark:text-slate-300 block mb-1.5"
                  >
                    English Question Text (Supports Markdown &amp; KaTeX `$...$`)
                  </label>
                  <textarea
                    id="inspector-question-en"
                    rows={3}
                    value={formState.question}
                    onChange={(e) => setFormState({ ...formState, question: e.target.value })}
                    className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label
                    htmlFor="inspector-question-hi"
                    className="text-xs font-bold text-slate-600 dark:text-slate-300 block mb-1.5"
                  >
                    Hindi Translation Text
                  </label>
                  {isEnglishOnlySubject(formState.subject) && (
                    <p
                      data-testid="inspector-english-only-note"
                      className="mb-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-lg px-2.5 py-1.5"
                    >
                      English-only subject: stem &amp; options stay strictly English (saved as NULL in DB). Hindi remains editable in Explanation v4.
                    </p>
                  )}
                  <textarea
                    id="inspector-question-hi"
                    rows={3}
                    disabled={isEnglishOnlySubject(formState.subject)}
                    value={formState.question_hi}
                    onChange={(e) => setFormState({ ...formState, question_hi: e.target.value })}
                    className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-hindi disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              {/* Options + Correct Answer Selector */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                    Bilingual Options &amp; Correct Answer
                  </span>
                  {formState.options.length < 6 && (
                    <button
                      type="button"
                      onClick={addOptionRow}
                      className="min-h-[44px] px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-all active:scale-95"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Option</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 text-xs">
                  <label className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
                    <span>Key Status:</span>
                    <select
                      aria-label="Official key status"
                      value={formState.official_key_status}
                      onChange={(e) =>
                        setFormState({
                          ...formState,
                          official_key_status: e.target.value as OfficialKeyStatus,
                        })
                      }
                      className="min-h-[44px] rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-800 dark:text-slate-100"
                    >
                      <option value="STANDARD">STANDARD</option>
                      <option value="MULTIPLE_ACCEPTED">MULTIPLE_ACCEPTED</option>
                      <option value="DELETED_BY_BOARD">DELETED_BY_BOARD</option>
                    </select>
                  </label>
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer min-h-[44px]">
                    <input
                      type="checkbox"
                      aria-label="Verified question"
                      checked={formState.verified}
                      onChange={(e) =>
                        setFormState({ ...formState, verified: e.target.checked })
                      }
                      className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Verified</span>
                  </label>
                </div>

                {clearedWhyWrongSlots.length > 0 && (
                  <div
                    role="alert"
                    data-testid="inspector-why-wrong-cleared-warning"
                    className="p-2.5 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-700/60 rounded-xl text-xs text-amber-900 dark:text-amber-200"
                  >
                    Cleared stale distractor rationale for{' '}
                    <strong>{clearedWhyWrongSlots.join(', ')}</strong> because option text/order changed.
                  </div>
                )}

                <div className="space-y-3">
                  {formState.options.map((enOpt, idx) => {
                    const letter = String.fromCharCode(65 + idx);
                    const isSelectedCorrect =
                      enOpt.trim() !== '' &&
                      (formState.correct.trim() === enOpt.trim() ||
                        formState.correct.trim().toLowerCase() === letter.toLowerCase() ||
                        formState.correct.trim().toLowerCase() === `option ${letter.toLowerCase()}`);

                    return (
                      <div
                        key={`opt-edit-${idx}`}
                        className={`p-3 rounded-xl border space-y-2 ${
                          isSelectedCorrect
                            ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
                            : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setFormState({ ...formState, correct: enOpt.trim() || letter })
                            }
                            aria-pressed={isSelectedCorrect}
                            className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-95 ${
                              isSelectedCorrect
                                ? 'bg-emerald-600 text-white shadow-xs'
                                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-400'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>
                              Option {letter} {isSelectedCorrect ? '(Correct)' : '— Set Correct'}
                            </span>
                          </button>

                          {formState.options.length > 2 && (
                            <button
                              type="button"
                              onClick={() => removeOptionRow(idx)}
                              aria-label={`Remove option ${letter}`}
                              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-all active:scale-95"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            aria-label={`Option ${letter} English`}
                            placeholder={`Option ${letter} (English)`}
                            value={enOpt}
                            onChange={(e) => updateOptionAt(idx, 'en', e.target.value)}
                            className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                          <input
                            type="text"
                            aria-label={`Option ${letter} Hindi`}
                            placeholder={
                              isEnglishOnlySubject(formState.subject)
                                ? 'Disabled (English-only subject)'
                                : `Option ${letter} (Hindi, optional)`
                            }
                            disabled={isEnglishOnlySubject(formState.subject)}
                            value={formState.options_hi[idx] ?? ''}
                            onChange={(e) => updateOptionAt(idx, 'hi', e.target.value)}
                            className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-hindi disabled:opacity-50 disabled:cursor-not-allowed"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Hybrid v4 Metadata & Stem Blocks */}
              <V4MetadataFields
                idPrefix="inspector"
                schemaVersion={
                  hasV4Explanation({ explanation_v4: formState.explanation_v4 })
                    ? 4
                    : formState.schema_version
                }
                renderMeta={formState.render_meta}
                onChangeRenderMeta={(next) => setFormState({ ...formState, render_meta: next })}
                asOf={formState.as_of}
                onChangeAsOf={(next) => setFormState({ ...formState, as_of: next })}
                stemBlocks={formState.stem_blocks}
                onChangeStemBlocks={(next) => setFormState({ ...formState, stem_blocks: next })}
                stemBlocksRawJson={formState.stemBlocksRawJson}
                onChangeStemBlocksRawJson={(next) =>
                  setFormState({ ...formState, stemBlocksRawJson: next })
                }
                stemBlocksJsonError={stemBlocksError}
                onAutoDetectLatex={() =>
                  detectQuestionHasLatex({
                    question: formState.question,
                    question_hi: formState.question_hi,
                    options: formState.options,
                    options_hi: formState.options_hi,
                    explanationV4: formState.explanation_v4,
                    stemBlocks: formState.stem_blocks,
                    optionsWhyWrong: formState.options_why_wrong,
                  })
                }
              />

              {/* Shared Hybrid v4 + Legacy v3 Explanation Editor */}
              <ExplanationV4Editor
                idPrefix="inspector"
                questionContext={{
                  id: question.id,
                  v1_id: question.v1_id,
                  subject: formState.subject.trim() || question.subject,
                  topic: formState.topic.trim() || question.topic,
                  subTopic: formState.subTopic.trim() || undefined,
                  tags: question.tags,
                  question: formState.question.trim() || question.question,
                  question_hi: formState.question_hi.trim() || undefined,
                  options: formState.options,
                  options_hi: formState.options_hi.some((o) => o.trim())
                    ? formState.options_hi
                    : undefined,
                  correct: formState.correct.trim(),
                  correct_ids: syncCorrectIdsFromOptions(
                    formState.options.map((o) => o.trim()).filter(Boolean),
                    formState.correct,
                    formState.official_key_status
                  ),
                  official_key_status: formState.official_key_status,
                  verified: formState.verified,
                  as_of: formState.as_of,
                  render_meta: formState.render_meta,
                  stem_blocks: formState.stem_blocks,
                  explanation_image_url: question.explanation_image_url || undefined,
                }}
                explanationV4={formState.explanation_v4}
                onChangeExplanationV4={(next) =>
                  setFormState((prev) => (prev ? { ...prev, explanation_v4: next } : prev))
                }
                optionsWhyWrong={formState.options_why_wrong}
                onChangeOptionsWhyWrong={(next) =>
                  setFormState((prev) => (prev ? { ...prev, options_why_wrong: next } : prev))
                }
                clearedWhyWrongSlots={clearedWhyWrongSlots}
                legacyExplanation={formState.explanationFields}
                onChangeLegacyExplanation={(next) =>
                  setFormState((prev) =>
                    prev
                      ? {
                          ...prev,
                          explanationFields: {
                            fact: String(next.fact ?? ''),
                            summary: String(next.summary ?? ''),
                            analysis_correct: String(next.analysis_correct ?? ''),
                            analysis_incorrect: String(next.analysis_incorrect ?? ''),
                            conclusion: String(next.conclusion ?? ''),
                          },
                        }
                      : prev
                  )
                }
                mode={formState.explanationV4Mode}
                onModeChange={(nextMode) =>
                  setFormState((prev) => (prev ? { ...prev, explanationV4Mode: nextMode } : prev))
                }
                rawV4Json={formState.rawExplanationV4Json}
                onRawV4JsonChange={(nextRaw) =>
                  setFormState((prev) =>
                    prev ? { ...prev, rawExplanationV4Json: nextRaw } : prev
                  )
                }
                legacyMode={formState.explanationMode}
                onLegacyModeChange={(nextMode) =>
                  setFormState((prev) => (prev ? { ...prev, explanationMode: nextMode } : prev))
                }
                rawLegacyJson={formState.explanationJson}
                onRawLegacyJsonChange={(nextRaw) =>
                  setFormState((prev) => (prev ? { ...prev, explanationJson: nextRaw } : prev))
                }
                v4Error={v4Error}
                legacyError={legacyError}
                onClearV4Error={() => setV4Error(null)}
                onClearLegacyError={() => setLegacyError(null)}
              />
            </div>
          )}
        </div>
      </NativeDialog>

      <ConfirmDialog
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={confirmSoftDelete}
        title="Soft Delete Question?"
        message="This question will be safely archived (`deleted_at` set) and purged from Question Builder and prepared mock caches. Any existing mock tests referencing it will prompt admins to prune."
        confirmText="Soft Delete"
        confirmStyle="danger"
        isLoading={isSaving}
      />

      <ConfirmDialog
        isOpen={showDiscardConfirm}
        onClose={() => setShowDiscardConfirm(false)}
        onConfirm={() => {
          setShowDiscardConfirm(false);
          setIsEditing(false);
          onClose();
        }}
        title="Discard Question Edits?"
        message="You have unsaved edits to this question. Discard your changes and close the inspector?"
        confirmText="Discard & Close"
        confirmStyle="warning"
      />
    </>
  );
};
