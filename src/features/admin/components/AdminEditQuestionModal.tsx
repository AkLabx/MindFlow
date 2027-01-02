import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { NativeDialog } from '../../../components/ui/NativeDialog';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { KeyboardAwareBottomBar } from '../../../components/ui/KeyboardAwareBottomBar';
import {
  X,
  Save,
  Loader2,
  Sparkles,
  Bot,
  Trash2,
  Plus,
  Eye,
  Code,
  FileText,
  Tag as TagIcon,
  Lightbulb,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  RotateCcw,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { MarkdownRenderer as SharedMarkdownRenderer } from '../../../components/ui/MarkdownRenderer';
import { useUpdateQuestion } from '../hooks/useAdminUploadGK';
import { Question } from '../../quiz/types';
import { AdminQuestionImage } from '../../quiz/components/AdminQuestionImage';
import { parseExplanationPayload } from '../../quiz/utils/explanationParser';
import { hasV4Explanation, resolveOfficialKeyStatusV4 } from '../../quiz/utils/quizV4Adapter';
import {
  ExplanationV4Editor,
  type ExplanationV4EditorTab,
} from '../questions/components/ExplanationV4Editor';
import { V4MetadataFields } from '../questions/components/V4MetadataFields';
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
} from '../questions/utils/explanationV4Validation';
import type {
  ExplanationV4,
  OfficialKeyStatus,
  OptionsWhyWrongV4,
  RenderMetaV4,
  StemBlock,
} from '@/types/quizV4';
import { auditMcqQuality } from '../../quiz/utils/mcqQualityValidator';
import { isEnglishOnlySubject } from '../../quiz/utils/questionLanguagePolicy';
import { useQuizSessionStore } from '../../quiz/stores/useQuizSessionStore';
import { useNotification } from '../../../hooks/useNotification';
import { supabase } from '../../../lib/supabase';
import { DB_TABLES } from '../../../config/dbTables';
import {
  ExamCatalogEntry,
  fetchExamCatalog,
  getCachedExamCatalog,
  resolveCanonicalExamName,
} from '../../quiz/services/examCatalogService';
import {
  CANONICAL_SUBJECTS,
  getSubTopicsForTopic,
  getTopicsForSubject,
  isValidTaxonomyTuple,
  resolveCanonicalSubject,
  useQuestionTaxonomy,
} from '../../quiz/services/questionTaxonomyService';

interface AdminEditQuestionModalProps {
  isOpen: boolean;
  onClose: () => void;
  question: Question;
  onQuestionUpdated?: (updatedQuestion: Question) => void;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isQuestionUnhydrated = (q?: Question | null): boolean => {
  if (!q || !String(q.id ?? '').trim()) return true;
  const stem = String(q.question ?? '').trim();
  const opts = Array.isArray(q.options) ? q.options : [];
  return !stem || opts.length === 0;
};

export interface AskAiExplanationData {
  correct_answer?: string;
  reasoning?: string;
  exam_facts?: string[];
  recent_news?: string;
  interesting_facts?: string[];
  fun_fact?: string;
}

export interface ExplanationData {
  summary?: string;
  analysis_correct?: string;
  analysis_incorrect?: string;
  key_takeaway?: string;
  fact?: string;
  conclusion?: string;
  [key: string]: any;
}

const MarkdownRenderer: React.FC<{ content: string; className?: string }> = ({ content, className = '' }) => {
  if (!content || !content.trim()) {
    return <p className="text-gray-400 dark:text-gray-500 italic text-sm">No content provided.</p>;
  }
  return <SharedMarkdownRenderer content={content} className={`leading-relaxed ${className}`} />;
};

const TAB_ORDER: ReadonlyArray<'content' | 'classification' | 'explanations'> = [
  'content',
  'classification',
  'explanations',
];

export const AdminEditQuestionModal: React.FC<AdminEditQuestionModalProps> = ({
  isOpen,
  onClose,
  question,
  onQuestionUpdated,
}) => {
  // --- Navigation & State ---
  const [activeTab, setActiveTab] = useState<'content' | 'classification' | 'explanations'>('content');
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(max-width: 639px)').matches;
  });
  const [explanationSubTab, setExplanationSubTab] = useState<'static' | 'ai'>('static');
  const [explanationV4Mode, setExplanationV4Mode] = useState<ExplanationV4EditorTab>('visual');
  const [explanationMode, setExplanationMode] = useState<'visual' | 'json' | 'preview'>('visual');
  const [aiMode, setAiMode] = useState<'visual' | 'json' | 'preview'>('visual');
  const [hydrationStatus, setHydrationStatus] = useState<'idle' | 'hydrating' | 'ready' | 'error'>('idle');
  const [hydrationError, setHydrationError] = useState<string | null>(null);
  const [hydrationRetrySeq, setHydrationRetrySeq] = useState(0);
  const [isClearAiConfirmOpen, setIsClearAiConfirmOpen] = useState(false);

  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const tabButtonRefs = useRef<Record<'content' | 'classification' | 'explanations', HTMLButtonElement | null>>({
    content: null,
    classification: null,
    explanations: null,
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const handleChange = () => setIsMobileViewport(mq.matches);
    handleChange();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    mq.addListener(handleChange);
    return () => mq.removeListener(handleChange);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    tabButtonRefs.current[activeTab]?.scrollIntoView?.({
      block: 'nearest',
      inline: 'nearest',
    });
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
  }, [activeTab, isOpen]);

  const { tree: taxonomyTree, subjects: taxonomySubjects } = useQuestionTaxonomy();

  // --- Form Data Slices ---
  // Content Tab
  const [questionText, setQuestionText] = useState('');
  const [questionTextHi, setQuestionTextHi] = useState('');
  const [options, setOptions] = useState<string[]>([]);
  const [optionsHi, setOptionsHi] = useState<string[]>([]);
  const [correctAnswer, setCorrectAnswer] = useState('');
  const [officialKeyStatus, setOfficialKeyStatus] = useState<OfficialKeyStatus>('STANDARD');
  const [isVerified, setIsVerified] = useState(false);
  const [optionsWhyWrong, setOptionsWhyWrong] = useState<OptionsWhyWrongV4 | null>(null);
  const [clearedWhyWrongSlots, setClearedWhyWrongSlots] = useState<string[]>([]);
  const [questionImageUrl, setQuestionImageUrl] = useState<string>('');
  const [explanationImageUrl, setExplanationImageUrl] = useState<string>('');

  // Classification Tab
  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [subTopic, setSubTopic] = useState('');
  const [examName, setExamName] = useState('');
  const [examYear, setExamYear] = useState('');
  const [examDateShift, setExamDateShift] = useState('');
  const [examCatalog, setExamCatalog] = useState<readonly ExamCatalogEntry[]>(() => getCachedExamCatalog());
  const [difficulty, setDifficulty] = useState('Medium');
  const [questionType, setQuestionType] = useState('MCQ');
  const [tags, setTags] = useState<string[]>([]);
  const [newTagInput, setNewTagInput] = useState('');
  const [v1Id, setV1Id] = useState('');

  const optionQualityAudit = useMemo(
    () =>
      auditMcqQuality({
        question: questionText,
        question_hi: questionTextHi,
        options,
        correct: correctAnswer,
        subject,
      }),
    [questionText, questionTextHi, options, correctAnswer, subject]
  );

  // Hybrid v4 Explanation & Metadata
  const [explanationV4, setExplanationV4] = useState<ExplanationV4 | null>(null);
  const [rawExplanationV4Json, setRawExplanationV4Json] = useState('');
  const [stemBlocks, setStemBlocks] = useState<StemBlock[] | null>(null);
  const [stemBlocksRawJson, setStemBlocksRawJson] = useState('');
  const [renderMeta, setRenderMeta] = useState<RenderMetaV4 | null>(null);
  const [asOf, setAsOf] = useState<string | null>(null);
  const [schemaVersion, setSchemaVersion] = useState<1 | 4>(1);

  // Static Explanation (Legacy v3 Fallback)
  const [staticExplanation, setStaticExplanation] = useState<ExplanationData>({});
  const [rawStaticJson, setRawStaticJson] = useState('');

  // AI Explanation
  const [aiExplanation, setAiExplanation] = useState<AskAiExplanationData | null>(null);
  const [rawAiJson, setRawAiJson] = useState('');
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);

  // Validation & Hooks
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [initialSnapshot, setInitialSnapshot] = useState<string>('');
  const hasUserEditedRef = useRef(false);
  const latestQuestionPropRef = useRef<Question>(question);
  const hydratedBaseQuestionRef = useRef<Question>(question);
  latestQuestionPropRef.current = question;

  const { mutate: editQuestion, isPending } = useUpdateQuestion();
  const hydrateQuestions = useQuizSessionStore((state) => state.hydrateQuestions);
  const { showToast } = useNotification();

  const populateFormFromQuestion = useCallback((sourceQ: Question) => {
    hydratedBaseQuestionRef.current = sourceQ;
    const qText = sourceQ.question || '';
    const qTextHi = sourceQ.question_hi || '';
    const rawOptions = Array.isArray(sourceQ.options) ? sourceQ.options.map((o) => String(o ?? '')) : [];
    const alignedOptions = rawOptions.length > 0 ? rawOptions : ['', '', '', ''];
    const rawOptionsHi = Array.isArray(sourceQ.options_hi) ? sourceQ.options_hi.map((o) => String(o ?? '')) : [];
    const alignedOptionsHi = alignedOptions.map((_, idx) => rawOptionsHi[idx] ?? '');
    const legacyCorrect =
      typeof (sourceQ as { correctAnswer?: unknown }).correctAnswer === 'string'
        ? String((sourceQ as { correctAnswer?: string }).correctAnswer)
        : '';
    const qCorrect = String(sourceQ.correct || legacyCorrect || alignedOptions[0] || '');

    setQuestionText(qText);
    setQuestionTextHi(qTextHi);
    setOptions(alignedOptions);
    setOptionsHi(alignedOptionsHi);
    setCorrectAnswer(qCorrect);
    setQuestionImageUrl(sourceQ.question_image_url || '');
    setExplanationImageUrl(sourceQ.explanation_image_url || '');

    setSubject(
      resolveCanonicalSubject(sourceQ.subject || sourceQ.classification?.subject || '') ||
        CANONICAL_SUBJECTS[0]
    );
    setTopic(sourceQ.topic || sourceQ.classification?.topic || '');
    setSubTopic(sourceQ.subTopic || sourceQ.classification?.subTopic || '');
    setExamName(resolveCanonicalExamName(sourceQ.examName || sourceQ.sourceInfo?.examName || ''));
    setExamYear(
      sourceQ.examYear
        ? String(sourceQ.examYear)
        : sourceQ.sourceInfo?.examYear
          ? String(sourceQ.sourceInfo.examYear)
          : ''
    );
    setExamDateShift(sourceQ.examDateShift || sourceQ.sourceInfo?.examDateShift || '');
    setDifficulty(sourceQ.properties?.difficulty || 'Medium');
    setQuestionType(sourceQ.properties?.questionType || 'MCQ');
    setTags(Array.isArray(sourceQ.tags) ? [...sourceQ.tags] : []);
    setV1Id(sourceQ.v1_id || '');
    const resolvedKeyStatus = resolveOfficialKeyStatusV4(sourceQ);
    const resolvedVerified = Boolean(sourceQ.verified);
    const resolvedWhyWrong =
      sourceQ.options_why_wrong && typeof sourceQ.options_why_wrong === 'object'
        ? { ...sourceQ.options_why_wrong }
        : null;
    setOfficialKeyStatus(resolvedKeyStatus);
    setIsVerified(resolvedVerified);
    setOptionsWhyWrong(resolvedWhyWrong);
    setClearedWhyWrongSlots([]);

    const resolvedV4: ExplanationV4 | null =
      sourceQ.explanation_v4 && typeof sourceQ.explanation_v4 === 'object' && !Array.isArray(sourceQ.explanation_v4)
        ? JSON.parse(JSON.stringify(sourceQ.explanation_v4))
        : null;
    const resolvedStemBlocks: StemBlock[] | null = Array.isArray(sourceQ.stem_blocks)
      ? JSON.parse(JSON.stringify(sourceQ.stem_blocks))
      : null;
    const resolvedRenderMeta: RenderMetaV4 | null =
      sourceQ.render_meta && typeof sourceQ.render_meta === 'object'
        ? { ...sourceQ.render_meta }
        : null;
    const resolvedAsOf = typeof sourceQ.as_of === 'string' && sourceQ.as_of.trim() ? sourceQ.as_of.trim() : null;
    const resolvedSchemaVersion: 1 | 4 =
      sourceQ.schema_version === 4 || hasV4Explanation({ explanation_v4: resolvedV4 }) ? 4 : 1;

    setExplanationV4(resolvedV4);
    setRawExplanationV4Json(resolvedV4 ? JSON.stringify(resolvedV4, null, 2) : '');
    setStemBlocks(resolvedStemBlocks);
    setStemBlocksRawJson(resolvedStemBlocks ? JSON.stringify(resolvedStemBlocks, null, 2) : '');
    setRenderMeta(resolvedRenderMeta);
    setAsOf(resolvedAsOf);
    setSchemaVersion(resolvedSchemaVersion);

    const parsedStatic: ExplanationData = parseExplanationPayload(sourceQ.explanation);
    setStaticExplanation(parsedStatic);
    setRawStaticJson(JSON.stringify(parsedStatic, null, 2));

    const rawAi = sourceQ.ask_ai_explanation;
    const isAiValid = rawAi && typeof rawAi === 'object' && !Array.isArray(rawAi) && Object.keys(rawAi).length > 0;
    if (isAiValid) {
      setAiExplanation(rawAi);
      setRawAiJson(JSON.stringify(rawAi, null, 2));
    } else {
      setAiExplanation(null);
      setRawAiJson('');
    }

    const snap = JSON.stringify({
      qText,
      qCorrect,
      qOptions: alignedOptions,
      qOptionsHi: alignedOptionsHi,
      subject: sourceQ.subject || sourceQ.classification?.subject || '',
      officialKeyStatus: resolvedKeyStatus,
      isVerified: resolvedVerified,
      optionsWhyWrong: resolvedWhyWrong,
      parsedStatic,
      isAiValid: isAiValid ? rawAi : null,
    });
    setInitialSnapshot(snap);
  }, []);

  // --- Initialize Form Data & Guard Unhydrated/Partial Rows ---
  useEffect(() => {
    if (!isOpen) {
      setHydrationStatus('idle');
      setHydrationError(null);
      setIsClearAiConfirmOpen(false);
      hasUserEditedRef.current = false;
      return;
    }

    const targetQ = latestQuestionPropRef.current;
    if (!targetQ) return;

    let cancelled = false;
    hasUserEditedRef.current = false;
    setValidationErrors({});
    setActiveTab('content');
    setExplanationSubTab('static');
    setExplanationV4Mode('visual');
    setExplanationMode('visual');
    setAiMode('visual');

    populateFormFromQuestion(targetQ);
    void fetchExamCatalog().then((entries) => {
      if (!cancelled && entries.length > 0) setExamCatalog(entries);
    });

    const unhydrated = isQuestionUnhydrated(targetQ);
    const hasValidUuid = UUID_REGEX.test(String(targetQ.id ?? '').trim());
    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    const canQuerySupabase = typeof (supabase as { from?: unknown })?.from === 'function';

    if (unhydrated) {
      if (!hasValidUuid) {
        setHydrationStatus('error');
        setHydrationError('This question placeholder is incomplete and cannot be edited until full question details load.');
        return;
      }
      if (!isOnline || !canQuerySupabase) {
        setHydrationStatus('error');
        setHydrationError('Full question content is not loaded yet. Connect to the internet and retry.');
        return;
      }

      setHydrationStatus('hydrating');
      setHydrationError(null);
      void (async () => {
        try {
          const { data, error } = await supabase
            .from(DB_TABLES.BANK.QUESTIONS)
            .select('*')
            .eq('id', targetQ.id)
            .is('deleted_at', null)
            .maybeSingle();

          if (cancelled) return;
          if (error) throw error;
          if (!data || isQuestionUnhydrated(data as Question)) {
            setHydrationStatus('error');
            setHydrationError('Full question content could not be found in Supabase.');
            return;
          }

          const merged: Question = {
            ...targetQ,
            ...(data as Question),
            sourceInfo: {
              ...targetQ.sourceInfo,
              examName: (data as any).examName ?? targetQ.sourceInfo?.examName ?? '',
              examYear: (data as any).examYear ?? targetQ.sourceInfo?.examYear ?? 0,
              examDateShift: (data as any).examDateShift ?? targetQ.sourceInfo?.examDateShift,
            },
            classification: {
              ...targetQ.classification,
              subject: (data as any).subject ?? targetQ.classification?.subject ?? '',
              topic: (data as any).topic ?? targetQ.classification?.topic ?? '',
              subTopic: (data as any).subTopic ?? targetQ.classification?.subTopic,
            },
            properties: {
              ...targetQ.properties,
              difficulty: (data as any).difficulty ?? targetQ.properties?.difficulty ?? 'Medium',
              questionType: (data as any).questionType ?? targetQ.properties?.questionType ?? 'MCQ',
            },
          };
          populateFormFromQuestion(merged);
          setHydrationStatus('ready');
        } catch (err: any) {
          if (cancelled) return;
          setHydrationStatus('error');
          setHydrationError(err?.message || 'Failed to load full question details.');
        }
      })();
      return () => {
        cancelled = true;
      };
    }

    setHydrationStatus('ready');
    setHydrationError(null);

    // Non-blocking authoritative hydration for partial rows (unless user already started editing)
    if (hasValidUuid && isOnline && canQuerySupabase) {
      void (async () => {
        try {
          const { data, error } = await supabase
            .from(DB_TABLES.BANK.QUESTIONS)
            .select('*')
            .eq('id', targetQ.id)
            .is('deleted_at', null)
            .maybeSingle();
          if (cancelled || error || !data || hasUserEditedRef.current) return;
          const merged: Question = {
            ...targetQ,
            ...(data as Question),
            sourceInfo: {
              ...targetQ.sourceInfo,
              examName: (data as any).examName ?? targetQ.sourceInfo?.examName ?? '',
              examYear: (data as any).examYear ?? targetQ.sourceInfo?.examYear ?? 0,
              examDateShift: (data as any).examDateShift ?? targetQ.sourceInfo?.examDateShift,
            },
            classification: {
              ...targetQ.classification,
              subject: (data as any).subject ?? targetQ.classification?.subject ?? '',
              topic: (data as any).topic ?? targetQ.classification?.topic ?? '',
              subTopic: (data as any).subTopic ?? targetQ.classification?.subTopic,
            },
            properties: {
              ...targetQ.properties,
              difficulty: (data as any).difficulty ?? targetQ.properties?.difficulty ?? 'Medium',
              questionType: (data as any).questionType ?? targetQ.properties?.questionType ?? 'MCQ',
            },
          };
          populateFormFromQuestion(merged);
        } catch {
          // Non-fatal: already hydrated in memory
        }
      })();
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, question?.id, hydrationRetrySeq, populateFormFromQuestion]);

  if (!isOpen) return null;

  const handleClose = () => {
    onClose();
  };

  // --- Content Tab Handlers ---
  const handleOptionChange = (index: number, value: string) => {
    hasUserEditedRef.current = true;
    const prevVal = options[index] ?? '';
    const newOptions = [...options];
    newOptions[index] = value;
    setOptions(newOptions);

    // Keep correct key synced even if leading/trailing whitespace differed
    if (
      correctAnswer.trim() === prevVal.trim() &&
      (prevVal.trim() !== '' || correctAnswer === prevVal)
    ) {
      setCorrectAnswer(value);
    }
    // Remap/clear stale options_why_wrong entry when an option's text materially changes
    const { next: nextWhy, clearedSlot } = remapOptionsWhyWrongOnEdit(
      optionsWhyWrong,
      index,
      prevVal,
      value
    );
    if (clearedSlot) {
      setOptionsWhyWrong(nextWhy);
      setClearedWhyWrongSlots((prev) =>
        prev.includes(clearedSlot) ? prev : [...prev, clearedSlot]
      );
    }
    if (validationErrors.options || validationErrors.correct) {
      setValidationErrors((prev) => ({ ...prev, options: '', correct: '' }));
    }
  };

  const handleOptionHiChange = (index: number, value: string) => {
    hasUserEditedRef.current = true;
    const aligned = options.map((_, idx) => (idx === index ? value : (optionsHi[idx] ?? '')));
    setOptionsHi(aligned);
  };

  const handleAddOption = () => {
    if (options.length < 6) {
      hasUserEditedRef.current = true;
      setOptions([...options, '']);
      setOptionsHi(options.map((_, idx) => optionsHi[idx] ?? '').concat(''));
    }
  };

  const handleRemoveOption = (index: number) => {
    if (options.length <= 2) {
      showToast({ variant: 'error', message: 'A multiple-choice question must have at least 2 options.', duration: 2500 });
      return;
    }
    hasUserEditedRef.current = true;
    const removedVal = options[index] ?? '';
    const newOptions = options.filter((_, i) => i !== index);
    const newOptionsHi = options.map((_, i) => optionsHi[i] ?? '').filter((_, i) => i !== index);
    setOptions(newOptions);
    setOptionsHi(newOptionsHi);

    // Shift options_why_wrong keys down to stay aligned after option removal
    if (optionsWhyWrong) {
      const { next: remapped, clearedSlot } = remapOptionsWhyWrongOnRemove(
        optionsWhyWrong,
        options.length,
        index
      );
      if (clearedSlot) {
        setClearedWhyWrongSlots((prev) =>
          prev.includes(clearedSlot) ? prev : [...prev, clearedSlot]
        );
      }
      setOptionsWhyWrong(remapped);
    }

    if (correctAnswer.trim() === removedVal.trim()) {
      setCorrectAnswer(newOptions[0] || '');
    }
  };

  // --- Classification Handlers ---
  const handleAddTag = () => {
    const trimmed = newTagInput.trim();
    if (trimmed && !tags.includes(trimmed)) {
      hasUserEditedRef.current = true;
      setTags([...tags, trimmed]);
      setNewTagInput('');
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    hasUserEditedRef.current = true;
    setTags(tags.filter((t) => t !== tagToRemove));
  };

  // --- AI Explanation Mode Sync Handler ---
  const handleSwitchAiMode = (nextMode: 'visual' | 'json' | 'preview') => {
    if (nextMode === aiMode) return;
    if (aiMode === 'json' && nextMode !== 'json') {
      const trimmed = rawAiJson.trim();
      if (!trimmed || trimmed === '{}') {
        setAiExplanation(null);
        setValidationErrors((prev) => ({ ...prev, ask_ai_explanation: '' }));
      } else {
        try {
          const parsed = JSON.parse(trimmed);
          if (typeof parsed !== 'object' || Array.isArray(parsed) || parsed === null) {
            throw new Error('AI explanation JSON must be a valid object.');
          }
          setAiExplanation(Object.keys(parsed).length > 0 ? parsed : null);
          setValidationErrors((prev) => ({ ...prev, ask_ai_explanation: '' }));
        } catch (err: any) {
          const msg = `Invalid AI JSON: ${err?.message || 'Parse error'}`;
          setValidationErrors((prev) => ({ ...prev, ask_ai_explanation: msg }));
          showToast({ variant: 'error', message: msg, duration: 3000 });
          return;
        }
      }
    } else if (nextMode === 'json' && aiMode !== 'json') {
      setRawAiJson(aiExplanation ? JSON.stringify(aiExplanation, null, 2) : '');
    }
    setAiMode(nextMode);
  };

  // --- AI Explanation Actions ---
  const handleGenerateAi = async () => {
    setIsGeneratingAi(true);
    try {
      showToast({ variant: 'info', message: 'Connecting to AI Tutor service...', duration: 2000 });
      const { data, error } = await supabase.functions.invoke('ask-ai-tutor', {
        body: {
          questionId: question.id,
          locale: 'en'
        }
      });

      if (error) throw error;
      if (!data) throw new Error('AI service returned an empty response.');

      const newAiData: AskAiExplanationData = {
        correct_answer: data.correct_answer || correctAnswer || '',
        reasoning: data.reasoning || '',
        exam_facts: Array.isArray(data.exam_facts) ? data.exam_facts : [],
        recent_news: data.recent_news || '',
        interesting_facts: Array.isArray(data.interesting_facts) ? data.interesting_facts : [],
        fun_fact: data.fun_fact || '',
      };

      setAiExplanation(newAiData);
      setRawAiJson(JSON.stringify(newAiData, null, 2));
      setAiMode('visual');
      showToast({ variant: 'success', message: 'AI explanation successfully generated!', duration: 2500 });
    } catch (err: any) {
      showToast({ variant: 'error', message: `Generation failed: ${err.message || 'Unknown error'}`, duration: 4000 });
    } finally {
      setIsGeneratingAi(false);
    }
  };

  const handleClearAiCache = () => {
    setIsClearAiConfirmOpen(true);
  };

  const handleConfirmClearAiCache = () => {
    hasUserEditedRef.current = true;
    setAiExplanation(null);
    setRawAiJson('');
    setIsClearAiConfirmOpen(false);
    showToast({ variant: 'info', message: 'AI explanation cleared. Save changes to commit null to database.', duration: 3000 });
  };

  const handleAddExamFact = () => {
    hasUserEditedRef.current = true;
    const currentFacts = aiExplanation?.exam_facts || [];
    setAiExplanation({
      ...aiExplanation,
      exam_facts: [...currentFacts, '']
    });
  };

  const handleUpdateExamFact = (index: number, val: string) => {
    hasUserEditedRef.current = true;
    const currentFacts = [...(aiExplanation?.exam_facts || [])];
    currentFacts[index] = val;
    setAiExplanation({
      ...aiExplanation,
      exam_facts: currentFacts
    });
  };

  const handleRemoveExamFact = (index: number) => {
    hasUserEditedRef.current = true;
    const currentFacts = (aiExplanation?.exam_facts || []).filter((_, i) => i !== index);
    setAiExplanation({
      ...aiExplanation,
      exam_facts: currentFacts
    });
  };

  const handleAddInterestingFact = () => {
    hasUserEditedRef.current = true;
    const currentFacts = aiExplanation?.interesting_facts || [];
    setAiExplanation({
      ...aiExplanation,
      interesting_facts: [...currentFacts, '']
    });
  };

  const handleUpdateInterestingFact = (index: number, val: string) => {
    hasUserEditedRef.current = true;
    const currentFacts = [...(aiExplanation?.interesting_facts || [])];
    currentFacts[index] = val;
    setAiExplanation({
      ...aiExplanation,
      interesting_facts: currentFacts
    });
  };

  const handleRemoveInterestingFact = (index: number) => {
    hasUserEditedRef.current = true;
    const currentFacts = (aiExplanation?.interesting_facts || []).filter((_, i) => i !== index);
    setAiExplanation({
      ...aiExplanation,
      interesting_facts: currentFacts
    });
  };

  // --- Save / Mutation Pipeline ---
  const handleSave = () => {
    if (hydrationStatus !== 'ready') {
      showToast({
        variant: 'error',
        message: hydrationError || 'Wait for full question details to finish loading before saving.',
        duration: 3000,
      });
      return;
    }

    const errors: Record<string, string> = {};

    // 1. Validate Question Text
    if (!questionText.trim()) {
      errors.question = 'Question text cannot be empty.';
    }

    // 2. Validate Options (aligned EN/HI pairs, preserving original indices for why_wrong remap)
    const keptOptionPairs = options
      .map((opt, idx) => ({
        en: (opt ?? '').trim(),
        hi: (optionsHi[idx] ?? '').trim(),
        origIdx: idx,
      }))
      .filter((pair) => pair.en.length > 0);
    const cleanOptions = keptOptionPairs.map((pair) => pair.en);
    if (cleanOptions.length < 2) {
      errors.options = 'Multiple-choice questions must have at least 2 non-empty options.';
    } else if (new Set(cleanOptions).size !== cleanOptions.length) {
      errors.options = 'Options must all be unique (duplicate option values found).';
    }

    // 3. Validate Correct Answer
    const isOfficiallyDeletedKey =
      officialKeyStatus === 'DELETED_BY_BOARD' ||
      /deleted|cancelled|dropped|विलोपित/i.test(correctAnswer);
    const isMultipleAcceptedKey =
      officialKeyStatus === 'MULTIPLE_ACCEPTED' ||
      /multiple\s+accepted/i.test(correctAnswer);
    if (!isOfficiallyDeletedKey && !isMultipleAcceptedKey && !cleanOptions.includes(correctAnswer.trim())) {
      errors.correct = 'The correct answer must be identical to one of the provided options.';
    }

    // 4. Validate Exam Year
    let parsedYear: number | null = null;
    if (examYear.trim()) {
      parsedYear = parseInt(examYear.trim(), 10);
      if (isNaN(parsedYear) || parsedYear < 1900 || parsedYear > 2100) {
        errors.examYear = 'Exam year must be a valid 4-digit year (e.g. 2024).';
      }
    }

    // 4b. Validate Canonical Taxonomy Tuple (enforce strictly if taxonomy changed or subject invalid)
    const baseQForDiff = hydratedBaseQuestionRef.current ?? question;
    const origSubject = (baseQForDiff.subject || baseQForDiff.classification?.subject || '').trim();
    const origTopic = (baseQForDiff.topic || baseQForDiff.classification?.topic || '').trim();
    const origSubTopic = (baseQForDiff.subTopic || baseQForDiff.classification?.subTopic || '').trim();
    const taxonomyChanged =
      subject.trim() !== origSubject ||
      topic.trim() !== origTopic ||
      subTopic.trim() !== origSubTopic;

    if (!resolveCanonicalSubject(subject)) {
      errors.taxonomy = 'Subject must be one of the 15 canonical subjects.';
    } else if (
      taxonomyChanged &&
      (topic.trim() || subTopic.trim()) &&
      !isValidTaxonomyTuple(subject, topic, subTopic, taxonomyTree)
    ) {
      errors.taxonomy = 'Select a matching Topic and Subtopic from the canonical taxonomy.';
    }

    // 5. Validate Hybrid v4 Explanation (`explanation_v4`)
    let finalExplanationV4: ExplanationV4 | null = null;
    if (explanationV4Mode === 'json') {
      const trimmedV4 = rawExplanationV4Json.trim();
      if (trimmedV4) {
        try {
          const parsedV4 = JSON.parse(trimmedV4);
          const v4Res = sanitizeExplanationV4ForSave(parsedV4);
          if (v4Res.errors.length > 0) {
            errors.explanation_v4 = v4Res.errors.join(' ');
          } else {
            finalExplanationV4 = v4Res.value;
          }
        } catch (e: any) {
          errors.explanation_v4 = `Invalid v4 JSON: ${e?.message || 'Parse error'}`;
        }
      }
    } else if (explanationV4) {
      const v4Res = sanitizeExplanationV4ForSave(explanationV4);
      if (v4Res.errors.length > 0) {
        errors.explanation_v4 = v4Res.errors.join(' ');
      } else {
        finalExplanationV4 = v4Res.value;
      }
    }

    // 5b. Validate Hybrid v4 Metadata (`stem_blocks`, `render_meta`, `as_of`)
    let finalStemBlocks: StemBlock[] | null = null;
    if (stemBlocksRawJson.trim()) {
      try {
        const stemRes = sanitizeStemBlocks(JSON.parse(stemBlocksRawJson));
        if (stemRes.errors.length > 0) errors.stem_blocks = stemRes.errors.join(' ');
        else finalStemBlocks = stemRes.value;
      } catch (e: any) {
        errors.stem_blocks = `Invalid stem_blocks JSON: ${e?.message || 'Parse error'}`;
      }
    } else if (stemBlocks && stemBlocks.length > 0) {
      const stemRes = sanitizeStemBlocks(stemBlocks);
      if (stemRes.errors.length > 0) errors.stem_blocks = stemRes.errors.join(' ');
      else finalStemBlocks = stemRes.value;
    }

    const renderMetaRes = sanitizeRenderMeta(renderMeta);
    if (renderMetaRes.errors.length > 0) errors.render_meta = renderMetaRes.errors.join(' ');
    const asOfRes = sanitizeAsOf(asOf);
    if (asOfRes.errors.length > 0) errors.as_of = asOfRes.errors.join(' ');

    // 5c. Validate Static Legacy v3 Explanation
    let finalStaticExplanation: ExplanationData = {};
    if (explanationMode === 'json') {
      if (rawStaticJson.trim()) {
        try {
          const parsed = JSON.parse(rawStaticJson);
          if (typeof parsed !== 'object' || Array.isArray(parsed) || parsed === null) {
            errors.explanation = 'Static explanation JSON must be a valid object.';
          } else {
            finalStaticExplanation = parseExplanationPayload(parsed);
          }
        } catch (e: any) {
          errors.explanation = `Invalid Static JSON: ${e.message}`;
        }
      }
    } else {
      finalStaticExplanation = parseExplanationPayload(staticExplanation);
    }

    // 6. Validate & Normalize AI Explanation (CRITICAL FIX FOR CACHE POISONING)
    let finalAiExplanation: AskAiExplanationData | null = null;
    if (aiMode === 'json') {
      if (rawAiJson.trim() && rawAiJson.trim() !== '{}') {
        try {
          const parsed = JSON.parse(rawAiJson);
          if (typeof parsed !== 'object' || Array.isArray(parsed) || parsed === null) {
            errors.ask_ai_explanation = 'AI explanation JSON must be a valid object.';
          } else if (Object.keys(parsed).length > 0) {
            finalAiExplanation = parsed;
          }
        } catch (e: any) {
          errors.ask_ai_explanation = `Invalid AI JSON: ${e.message}`;
        }
      }
    } else if (aiExplanation) {
      const cleanExamFacts = (aiExplanation.exam_facts || []).map((f) => f.trim()).filter(Boolean);
      const cleanInterestingFacts = (aiExplanation.interesting_facts || []).map((f) => f.trim()).filter(Boolean);

      const hasContent = Boolean(
        aiExplanation.reasoning?.trim() ||
        cleanExamFacts.length > 0 ||
        aiExplanation.recent_news?.trim() ||
        cleanInterestingFacts.length > 0 ||
        aiExplanation.fun_fact?.trim()
      );

      if (hasContent) {
        finalAiExplanation = {
          correct_answer: aiExplanation.correct_answer?.trim() || correctAnswer.trim(),
          reasoning: aiExplanation.reasoning || '',
          exam_facts: cleanExamFacts,
          recent_news: aiExplanation.recent_news?.trim() || '',
          interesting_facts: cleanInterestingFacts,
          fun_fact: aiExplanation.fun_fact?.trim() || '',
        };
      }
    }

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      // Switch to the tab containing the error
      if (errors.question || errors.options || errors.correct) {
        setActiveTab('content');
      } else if (errors.examYear || errors.taxonomy || errors.stem_blocks || errors.render_meta || errors.as_of) {
        setActiveTab('classification');
      } else if (errors.explanation_v4 || errors.explanation || errors.ask_ai_explanation) {
        setActiveTab('explanations');
        if (errors.explanation_v4 || errors.explanation) setExplanationSubTab('static');
        else setExplanationSubTab('ai');
      }
      return;
    }

    // Construct Payload
    const keptOptionsHi = keptOptionPairs.map((pair) => pair.hi);
    const hasAnyHindiOption = keptOptionsHi.some(Boolean);
    const computedCorrectIds = syncCorrectIdsFromOptions(
      cleanOptions,
      correctAnswer,
      officialKeyStatus
    );

    // Remap kept options_why_wrong keys from original option slots to compacted cleanOptions slots
    const compactedWhyWrong = compactOptionsWhyWrong(optionsWhyWrong, keptOptionPairs);
    const whyWrongRes = sanitizeOptionsWhyWrong(compactedWhyWrong);
    if (whyWrongRes.errors.length > 0) {
      setValidationErrors((prev) => ({ ...prev, explanation_v4: whyWrongRes.errors.join(' ') }));
      setActiveTab('explanations');
      setExplanationSubTab('static');
      return;
    }
    const cleanedWhyWrong = whyWrongRes.value;

    const baseQForSave = hydratedBaseQuestionRef.current ?? question;
    const hadOriginalV4 = Boolean(baseQForSave.explanation_v4);
    const finalSchemaVersion: 1 | 4 = finalExplanationV4
      ? 4
      : hadOriginalV4
        ? 1
        : schemaVersion;
    const shouldIncludeExplanationV4 = finalExplanationV4 !== null || hadOriginalV4;

    const isEnglishLocked = isEnglishOnlySubject(subject.trim());
    const payload: Record<string, any> = {
      id: question.id,
      v1_id: v1Id.trim() || null,
      question: questionText.trim(),
      question_hi: isEnglishLocked ? null : questionTextHi.trim() || null,
      options: cleanOptions,
      options_hi: isEnglishLocked ? null : hasAnyHindiOption ? keptOptionsHi : null,
      correct: correctAnswer.trim(),
      correct_ids: computedCorrectIds,
      official_key_status: officialKeyStatus,
      verified: isVerified,
      options_why_wrong: cleanedWhyWrong,
      subject: subject.trim(),
      topic: topic.trim() || null,
      subTopic: subTopic.trim() || null,
      examName: examName.trim() || null,
      examYear: parsedYear,
      examDateShift: examDateShift.trim() || null,
      difficulty,
      questionType,
      tags,
      explanation: finalStaticExplanation,
      ask_ai_explanation: finalAiExplanation, // Explicitly NULL when empty, never {}
      schema_version: finalSchemaVersion,
      stem_blocks: finalStemBlocks,
      render_meta: renderMetaRes.value,
      as_of: asOfRes.value,
      ...(shouldIncludeExplanationV4 ? { explanation_v4: finalExplanationV4 } : {}),
    };

    editQuestion(payload, {
      onSuccess: () => {
        const baseQ = hydratedBaseQuestionRef.current ?? question;
        const updatedQuestion: Question = {
          ...baseQ,
          ...payload,
          v1_id: payload.v1_id ?? undefined,
          question_hi: payload.question_hi ?? undefined,
          options_hi: payload.options_hi ?? undefined,
          topic: payload.topic ?? undefined,
          subTopic: payload.subTopic ?? undefined,
          examName: payload.examName ?? undefined,
          examYear: payload.examYear ?? undefined,
          examDateShift: payload.examDateShift ?? undefined,
          question_image_url: questionImageUrl || baseQ.question_image_url || undefined,
          explanation_image_url: explanationImageUrl || baseQ.explanation_image_url || undefined,
          ...(Object.prototype.hasOwnProperty.call(baseQ, 'correctAnswer')
            ? { correctAnswer: payload.correct }
            : {}),
          properties: {
            ...baseQ.properties,
            difficulty,
            questionType,
          },
          sourceInfo: {
            ...baseQ.sourceInfo,
            examName: payload.examName || '',
            examYear: payload.examYear || 0,
            examDateShift: payload.examDateShift || undefined,
          },
          classification: {
            ...baseQ.classification,
            subject: payload.subject,
            topic: payload.topic || '',
            subTopic: payload.subTopic || undefined,
          },
        };

        hydrateQuestions([updatedQuestion]);
        onQuestionUpdated?.(updatedQuestion);
        showToast({ variant: 'success', message: 'Question updated successfully.', duration: 2500 });
        onClose();
      },
      onError: (err: any) => {
        showToast({ variant: 'error', message: `Database update failed: ${err.message}`, duration: 3500 });
      }
    });
  };

  const activeStepIndex = TAB_ORDER.indexOf(activeTab);
  const canGoBack = activeStepIndex > 0;
  const canGoNext = activeStepIndex < TAB_ORDER.length - 1;

  const handleGoPrevStep = () => {
    if (canGoBack) {
      setActiveTab(TAB_ORDER[activeStepIndex - 1]);
    }
  };

  const handleGoNextStep = () => {
    if (canGoNext) {
      setActiveTab(TAB_ORDER[activeStepIndex + 1]);
    }
  };

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={handleClose}
      variant={isMobileViewport ? 'bottom-sheet' : 'center'}
      ariaLabelledBy="admin-edit-title"
      dataTestId="admin-edit-question-dialog"
      className={isMobileViewport ? 'w-full max-w-full overflow-hidden' : 'max-w-4xl overflow-hidden'}
      panelClassName={
        isMobileViewport
          ? 'bg-white dark:bg-gray-900 rounded-t-3xl w-full max-h-[inherit] flex flex-col shadow-2xl overflow-hidden border-t border-gray-200 dark:border-gray-800'
          : 'bg-white dark:bg-gray-900 rounded-2xl w-full max-h-[inherit] flex flex-col shadow-2xl overflow-hidden border border-gray-200 dark:border-gray-800'
      }
    >
        {/* Mobile bottom-sheet drag-handle indicator */}
        <div
          aria-hidden="true"
          className="sm:hidden shrink-0 flex justify-center pt-2.5 pb-1 bg-gray-50/70 dark:bg-gray-800/40"
        >
          <span className="w-10 h-1 rounded-full bg-gray-300 dark:bg-gray-600" />
        </div>

        {/* Header */}
        <div className="shrink-0 px-4 sm:px-5 py-3 sm:py-4 border-b border-gray-100 dark:border-gray-800 flex items-center justify-between gap-2 bg-gray-50/70 dark:bg-gray-800/40">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-xl bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold text-base sm:text-lg shadow-sm">
              ✏️
            </div>
            <div className="min-w-0">
              <h2 id="admin-edit-title" className="text-base sm:text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2 truncate">
                Edit Question Command Center
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>ID: <code className="font-mono bg-gray-100 dark:bg-gray-800 px-1 py-0.5 rounded">{question.id.slice(0, 8)}...</code></span>
                {v1Id && (
                  <span>• v1: <code className="font-mono bg-gray-100 dark:bg-gray-800 px-1 py-0.5 rounded">{v1Id}</code></span>
                )}
                <span>• {subject || 'Unassigned'}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="shrink-0 min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:bg-gray-200/50 dark:hover:bg-gray-800 rounded-full transition-colors active:scale-95 touch-manipulation cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation Strip — shrink-0 prevents flexbox min-height:0 collapse caused by overflow-x-auto */}
        <div
          role="tablist"
          aria-label="Question editor sections"
          data-testid="admin-edit-tablist"
          className="shrink-0 flex flex-nowrap border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-2 sm:px-5 pt-1.5 gap-1 sm:gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <button
            ref={(el) => { tabButtonRefs.current.content = el; }}
            id="admin-edit-tab-content"
            type="button"
            role="tab"
            aria-selected={activeTab === 'content'}
            data-testid="admin-edit-tab-btn-content"
            onClick={() => setActiveTab('content')}
            className={`shrink-0 flex-1 sm:flex-initial min-h-[44px] flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-2 sm:px-4 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-all whitespace-nowrap active:scale-95 touch-manipulation cursor-pointer ${
              activeTab === 'content'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-gray-500 hover:text-gray-900 dark:hover:text-gray-300'
            }`}
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span className="sm:hidden">1. Content</span>
            <span className="hidden sm:inline">1. Content &amp; Options</span>
            {validationErrors.question || validationErrors.options || validationErrors.correct ? (
              <span className="w-2 h-2 rounded-full bg-red-500" aria-label="Has validation errors"></span>
            ) : null}
          </button>

          <button
            ref={(el) => { tabButtonRefs.current.classification = el; }}
            id="admin-edit-tab-classification"
            type="button"
            role="tab"
            aria-selected={activeTab === 'classification'}
            data-testid="admin-edit-tab-btn-classification"
            onClick={() => setActiveTab('classification')}
            className={`shrink-0 flex-1 sm:flex-initial min-h-[44px] flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-2 sm:px-4 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-all whitespace-nowrap active:scale-95 touch-manipulation cursor-pointer ${
              activeTab === 'classification'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-gray-500 hover:text-gray-900 dark:hover:text-gray-300'
            }`}
          >
            <TagIcon className="w-4 h-4 shrink-0" />
            <span className="sm:hidden">2. Exam</span>
            <span className="hidden sm:inline">2. Exam &amp; Classification</span>
            {validationErrors.examYear || validationErrors.taxonomy ? (
              <span className="w-2 h-2 rounded-full bg-red-500" aria-label="Has validation errors"></span>
            ) : null}
          </button>

          <button
            ref={(el) => { tabButtonRefs.current.explanations = el; }}
            id="admin-edit-tab-explanations"
            type="button"
            role="tab"
            aria-selected={activeTab === 'explanations'}
            data-testid="admin-edit-tab-btn-explanations"
            onClick={() => setActiveTab('explanations')}
            className={`shrink-0 flex-1 sm:flex-initial min-h-[44px] flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-2 sm:px-4 py-2 text-xs sm:text-sm font-semibold border-b-2 transition-all whitespace-nowrap active:scale-95 touch-manipulation cursor-pointer ${
              activeTab === 'explanations'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-gray-500 hover:text-gray-900 dark:hover:text-gray-300'
            }`}
          >
            <Lightbulb className="w-4 h-4 shrink-0" />
            <span className="sm:hidden">3. Explain</span>
            <span className="hidden sm:inline">3. Explanations &amp; AI</span>
            {aiExplanation ? (
              <span className="hidden sm:inline-flex px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                AI Active
              </span>
            ) : (
              <span className="hidden sm:inline-flex px-1.5 py-0.5 text-[10px] font-medium rounded-full bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400">
                Static Only
              </span>
            )}
          </button>
        </div>

        {/* Scrollable Tab Body */}
        <div
          ref={bodyScrollRef}
          className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-6 scrollbar-thin"
          onInputCapture={() => {
            hasUserEditedRef.current = true;
          }}
          onChangeCapture={() => {
            hasUserEditedRef.current = true;
          }}
        >
          {hydrationStatus === 'hydrating' && (
            <div
              role="status"
              data-testid="admin-edit-hydrating-banner"
              className="p-4 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 flex items-center gap-3 text-sm font-semibold text-indigo-800 dark:text-indigo-200"
            >
              <Loader2 className="w-5 h-5 animate-spin shrink-0" />
              <span>Loading full question record from database...</span>
            </div>
          )}

          {hydrationStatus === 'error' && (
            <div
              role="alert"
              data-testid="admin-edit-hydration-error"
              className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-rose-800 dark:text-rose-200"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Full Question Details Required</p>
                  <p className="text-xs opacity-90 mt-0.5">
                    {hydrationError || 'This question placeholder is unhydrated. Connect online and retry.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHydrationRetrySeq((s) => s + 1)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 touch-manipulation cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retry Load</span>
              </button>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 1: CONTENT & OPTIONS                                        */}
          {/* ============================================================== */}
          {activeTab === 'content' && (
            <div role="tabpanel" aria-labelledby="admin-edit-tab-content" className="space-y-6 animate-in fade-in-50 duration-150">
              {/* Question Text (English) */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                    Question Statement (English) <span className="text-red-500">*</span>
                  </label>
                  <span className="text-xs text-gray-400 font-mono">{questionText.length} chars</span>
                </div>
                <textarea
                  value={questionText}
                  onChange={(e) => {
                    hasUserEditedRef.current = true;
                    setQuestionText(e.target.value);
                    if (validationErrors.question) setValidationErrors((prev) => ({ ...prev, question: '' }));
                  }}
                  rows={3}
                  className={`w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-800 border ${
                    validationErrors.question ? 'border-red-500 ring-1 ring-red-500' : 'border-gray-200 dark:border-gray-700 focus:ring-2 focus:ring-indigo-500'
                  } rounded-xl text-sm text-gray-900 dark:text-white outline-none transition-all`}
                  placeholder="Enter the question text in English..."
                />
                {validationErrors.question && (
                  <p className="text-red-500 text-xs font-medium flex items-center gap-1 mt-1">
                    <AlertCircle className="w-3.5 h-3.5" /> {validationErrors.question}
                  </p>
                )}
              </div>

              {/* Question Text (Hindi) */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                    Question Statement (Hindi) <span className="text-xs font-normal text-gray-400">(Optional)</span>
                  </label>
                </div>
                {isEnglishOnlySubject(subject) && (
                  <p
                    data-testid="admin-edit-english-only-note"
                    className="text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-lg px-3 py-1.5"
                  >
                    English-only subject: stem &amp; options stay strictly English (saved as NULL in DB). Hindi remains editable in Explanation v4.
                  </p>
                )}
                <textarea
                  value={questionTextHi}
                  disabled={isEnglishOnlySubject(subject)}
                  onChange={(e) => {
                    hasUserEditedRef.current = true;
                    setQuestionTextHi(e.target.value);
                  }}
                  rows={2}
                  dir="auto"
                  className="w-full px-3.5 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 focus:ring-2 focus:ring-indigo-500 rounded-xl text-sm text-gray-900 dark:text-white outline-none transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  placeholder="हिंदी में प्रश्न दर्ज करें..."
                />
              </div>

              {/* Question Diagram / Visual Aid */}
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-gray-800 dark:text-gray-200">
                  Question Diagram / Visual Aid <span className="text-xs font-normal text-gray-400">(Optional)</span>
                </label>
                <div className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-xl border border-gray-200 dark:border-gray-700">
                  <AdminQuestionImage
                    questionId={question.id}
                    kind="question"
                    initialImageUrl={questionImageUrl || question.question_image_url}
                    onImageChange={(url) => {
                      const nextUrl = url ?? '';
                      setQuestionImageUrl(nextUrl);
                      const baseQ = hydratedBaseQuestionRef.current ?? question;
                      const updatedWithImage: Question = {
                        ...baseQ,
                        question_image_url: nextUrl || undefined,
                      };
                      hydratedBaseQuestionRef.current = updatedWithImage;
                      onQuestionUpdated?.(updatedWithImage);
                    }}
                  />
                </div>
              </div>

              {/* Options Section */}
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                      Answer Options & Correct Key <span className="text-red-500">*</span>
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      Click the radio button or &quot;Mark Correct&quot; to assign the answer key.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddOption}
                    disabled={options.length >= 6}
                    className="min-h-[44px] flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 rounded-xl transition-all active:scale-95 touch-manipulation cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Option
                  </button>
                </div>

                {validationErrors.options && (
                  <div className="p-2.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/40 rounded-xl text-xs text-red-600 dark:text-red-400 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{validationErrors.options}</span>
                  </div>
                )}

                {validationErrors.correct && (
                  <div className="p-2.5 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/40 rounded-xl text-xs text-red-600 dark:text-red-400 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{validationErrors.correct}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 text-xs">
                  <label className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
                    <span>Key Status:</span>
                    <select
                      aria-label="Official key status"
                      value={officialKeyStatus}
                      onChange={(e) => {
                        hasUserEditedRef.current = true;
                        setOfficialKeyStatus(e.target.value as OfficialKeyStatus);
                      }}
                      className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-medium text-slate-800 dark:text-slate-100"
                    >
                      <option value="STANDARD">STANDARD</option>
                      <option value="MULTIPLE_ACCEPTED">MULTIPLE_ACCEPTED</option>
                      <option value="DELETED_BY_BOARD">DELETED_BY_BOARD</option>
                    </select>
                  </label>
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200 cursor-pointer min-h-[36px]">
                    <input
                      type="checkbox"
                      checked={isVerified}
                      onChange={(e) => {
                        hasUserEditedRef.current = true;
                        setIsVerified(e.target.checked);
                      }}
                      className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Verified</span>
                  </label>
                </div>

                {clearedWhyWrongSlots.length > 0 && (
                  <div
                    role="alert"
                    data-testid="admin-why-wrong-cleared-warning"
                    className="p-2.5 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-700/60 rounded-xl text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>
                      Cleared stale distractor explanation (`options_why_wrong`) for{' '}
                      <strong>{clearedWhyWrongSlots.join(', ')}</strong> because option text/order changed.
                    </span>
                  </div>
                )}

                {optionQualityAudit.warnings.length > 0 && (
                  <div className="p-2.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40 rounded-xl text-xs text-amber-800 dark:text-amber-200 space-y-1">
                    <div className="font-semibold flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>Option Balance &amp; Haladyna Advisory Notices</span>
                    </div>
                    {optionQualityAudit.warnings.map((w, idx) => (
                      <div key={idx} className="pl-5 text-[11px]">
                        • {w}
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-3">
                  {options.map((opt, idx) => {
                    const isSelected = correctAnswer.trim() === opt.trim() && opt.trim() !== '';
                    const optLabel = String.fromCharCode(65 + idx);

                    return (
                      <div
                        key={idx}
                        className={`p-3 sm:p-3.5 rounded-xl border transition-all ${
                          isSelected
                            ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-300 dark:border-emerald-800/60 shadow-sm'
                            : 'bg-gray-50/50 dark:bg-gray-800/30 border-gray-200 dark:border-gray-700'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
                          <div className="flex items-start sm:items-center gap-2.5 flex-1 min-w-0">
                            {/* Option Alphabet Badge */}
                            <div
                              className={`w-7 h-7 rounded-lg font-bold text-xs flex items-center justify-center shrink-0 mt-1 sm:mt-0 ${
                                isSelected
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300'
                              }`}
                            >
                              {optLabel}
                            </div>

                            {/* Option English & Hindi Inputs */}
                            <div className="flex-1 min-w-0 space-y-1.5">
                              <input
                                type="text"
                                value={opt}
                                onChange={(e) => handleOptionChange(idx, e.target.value)}
                                placeholder={`Option ${optLabel} (English)`}
                                aria-label={`Option ${optLabel} English`}
                                className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-1.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                              />
                              <input
                                type="text"
                                value={optionsHi[idx] ?? ''}
                                disabled={isEnglishOnlySubject(subject)}
                                onChange={(e) => handleOptionHiChange(idx, e.target.value)}
                                placeholder={
                                  isEnglishOnlySubject(subject)
                                    ? 'Disabled (English-only subject)'
                                    : `Option ${optLabel} (Hindi / हिन्दी - optional)`
                                }
                                aria-label={`Option ${optLabel} Hindi`}
                                dir="auto"
                                lang="hi"
                                className="w-full min-h-[40px] sm:min-h-[34px] px-3 py-1.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-xs text-gray-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none disabled:opacity-50 disabled:cursor-not-allowed"
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-end sm:justify-start gap-2 shrink-0 pl-9 sm:pl-0">
                            {/* Correct Radio Selector Button */}
                            <button
                              type="button"
                              onClick={() => {
                                hasUserEditedRef.current = true;
                                setCorrectAnswer(opt);
                                if (validationErrors.correct) setValidationErrors((prev) => ({ ...prev, correct: '' }));
                              }}
                              className={`min-h-[44px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0 ${
                                isSelected
                                  ? 'bg-emerald-600 text-white shadow-sm'
                                  : 'bg-gray-100 hover:bg-emerald-50 dark:bg-gray-800 dark:hover:bg-emerald-950/40 text-gray-600 dark:text-gray-300 hover:text-emerald-700'
                              }`}
                            >
                              <CheckCircle2 className={`w-3.5 h-3.5 ${isSelected ? 'text-white' : 'text-gray-400'}`} />
                              <span>{isSelected ? 'Correct Key' : 'Mark Correct'}</span>
                            </button>

                            {/* Remove Option Button */}
                            {options.length > 2 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveOption(idx)}
                                aria-label={`Delete option ${optLabel}`}
                                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-gray-400 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-xl transition-all active:scale-95 touch-manipulation cursor-pointer"
                                title="Delete option"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2: EXAM & CLASSIFICATION                                   */}
          {/* ============================================================== */}
          {activeTab === 'classification' && (
            <div role="tabpanel" aria-labelledby="admin-edit-tab-classification" className="space-y-6 animate-in fade-in-50 duration-150">
              {/* Subject, Topic, SubTopic Cascading SSOT Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                    Subject <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={subject}
                    onChange={(e) => {
                      const nextSubject = e.target.value;
                      const nextTopics = getTopicsForSubject(nextSubject, taxonomyTree);
                      const nextTopic = nextTopics[0] || '';
                      const nextSubTopics = getSubTopicsForTopic(nextSubject, nextTopic, taxonomyTree);
                      setSubject(nextSubject);
                      setTopic(nextTopic);
                      setSubTopic(nextSubTopics[0] || '');
                      setValidationErrors((prev) => ({ ...prev, taxonomy: '' }));
                    }}
                    className="w-full min-h-[44px] px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                  >
                    {taxonomySubjects.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                    Topic
                  </label>
                  <select
                    value={topic}
                    onChange={(e) => {
                      const nextTopic = e.target.value;
                      const nextSubTopics = getSubTopicsForTopic(subject, nextTopic, taxonomyTree);
                      setTopic(nextTopic);
                      setSubTopic(nextSubTopics[0] || '');
                      setValidationErrors((prev) => ({ ...prev, taxonomy: '' }));
                    }}
                    className="w-full min-h-[44px] px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                  >
                    <option value="">Select Topic...</option>
                    {topic && !getTopicsForSubject(subject, taxonomyTree).includes(topic) && (
                      <option value={topic}>{topic} (Legacy — please reselect)</option>
                    )}
                    {getTopicsForSubject(subject, taxonomyTree).map((top) => (
                      <option key={top} value={top}>
                        {top}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                    Subtopic
                  </label>
                  <select
                    value={subTopic}
                    onChange={(e) => {
                      setSubTopic(e.target.value);
                      setValidationErrors((prev) => ({ ...prev, taxonomy: '' }));
                    }}
                    className="w-full min-h-[44px] px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                  >
                    <option value="">Select Subtopic...</option>
                    {subTopic &&
                      !getSubTopicsForTopic(subject, topic, taxonomyTree).includes(subTopic) && (
                        <option value={subTopic}>{subTopic} (Legacy — please reselect)</option>
                      )}
                    {getSubTopicsForTopic(subject, topic, taxonomyTree).map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {validationErrors.taxonomy && (
                <p className="text-xs font-semibold text-red-500 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{validationErrors.taxonomy}</span>
                </p>
              )}

              {/* Exam Info Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                    Exam Name (SSOT)
                  </label>
                  <select
                    value={examName}
                    onChange={(e) => setExamName(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                  >
                    <option value="">Select canonical exam...</option>
                    {examCatalog.map((entry) => (
                      <option key={entry.exam_name} value={entry.exam_name}>
                        {entry.exam_name} — {entry.display_label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                    Notification Year
                  </label>
                  <input
                    type="number"
                    value={examYear}
                    onChange={(e) => {
                      setExamYear(e.target.value);
                      if (validationErrors.examYear) setValidationErrors((prev) => ({ ...prev, examYear: '' }));
                    }}
                    className={`w-full px-3 py-2 bg-gray-50 dark:bg-gray-800 border ${
                      validationErrors.examYear ? 'border-red-500' : 'border-gray-200 dark:border-gray-700'
                    } rounded-xl text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none`}
                    placeholder="e.g. 2025 (Official Cycle)"
                  />
                  {validationErrors.examYear && (
                    <p className="text-red-500 text-xs">{validationErrors.examYear}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                    Date & Shift
                  </label>
                  <input
                    type="text"
                    value={examDateShift}
                    onChange={(e) => setExamDateShift(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                    placeholder={
                      examCatalog.find((entry) => entry.exam_name === examName)?.shift_format_example ||
                      'e.g. 01 Oct 2026 • Shift 2 (01:30 PM)'
                    }
                  />
                </div>
              </div>

              {/* Difficulty & Question Type */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                    Difficulty Level
                  </label>
                  <div className="flex gap-2">
                    {['Easy', 'Medium', 'Hard'].map((lvl) => {
                      const isSelected = difficulty === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => {
                            hasUserEditedRef.current = true;
                            setDifficulty(lvl);
                          }}
                          className={`flex-1 min-h-[44px] py-2 px-3 text-xs font-bold rounded-xl border transition-all active:scale-95 touch-manipulation cursor-pointer ${
                            isSelected
                              ? lvl === 'Easy'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-400 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : lvl === 'Medium'
                                ? 'bg-amber-50 text-amber-700 border-amber-400 dark:bg-amber-950/40 dark:text-amber-300'
                                : 'bg-rose-50 text-rose-700 border-rose-400 dark:bg-rose-950/40 dark:text-rose-300'
                              : 'bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700'
                          }`}
                        >
                          {lvl}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                    Question Type
                  </label>
                  <select
                    value={questionType}
                    onChange={(e) => setQuestionType(e.target.value)}
                    className="w-full px-3 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white focus:ring-2 focus:ring-indigo-500 outline-none"
                  >
                    <option value="MCQ">Multiple Choice (MCQ)</option>
                    <option value="TRUE_FALSE">True / False</option>
                  </select>
                </div>
              </div>

              {/* Tags Section */}
              <div className="space-y-2 pt-2">
                <label className="text-xs font-bold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                  Search & Metadata Tags
                </label>
                <div className="flex flex-wrap gap-2 p-3 bg-gray-50 dark:bg-gray-800/40 border border-gray-200 dark:border-gray-700 rounded-xl min-h-[50px] items-center">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-xs font-medium text-gray-700 dark:text-gray-200 shadow-2xs"
                    >
                      #{tag}
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        className="text-gray-400 hover:text-red-500"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                  <div className="flex items-center gap-2 flex-1 min-w-[150px]">
                    <input
                      type="text"
                      value={newTagInput}
                      onChange={(e) => setNewTagInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                          e.preventDefault();
                          handleAddTag();
                        }
                      }}
                      placeholder="Add tag and press Enter..."
                      className="bg-transparent text-xs text-gray-900 dark:text-white outline-none w-full"
                    />
                    {newTagInput.trim() && (
                      <button
                        type="button"
                        onClick={handleAddTag}
                        className="px-2 py-0.5 text-xs bg-indigo-600 text-white rounded font-medium"
                      >
                        Add
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <V4MetadataFields
                idPrefix="admin-edit"
                schemaVersion={hasV4Explanation({ explanation_v4: explanationV4 }) ? 4 : schemaVersion}
                renderMeta={renderMeta}
                onChangeRenderMeta={setRenderMeta}
                asOf={asOf}
                onChangeAsOf={setAsOf}
                stemBlocks={stemBlocks}
                onChangeStemBlocks={setStemBlocks}
                stemBlocksRawJson={stemBlocksRawJson}
                onChangeStemBlocksRawJson={setStemBlocksRawJson}
                stemBlocksJsonError={validationErrors.stem_blocks || null}
                onDirty={() => {
                  hasUserEditedRef.current = true;
                }}
                onAutoDetectLatex={() =>
                  detectQuestionHasLatex({
                    question: questionText,
                    question_hi: questionTextHi,
                    options,
                    options_hi: optionsHi,
                    explanationV4,
                    stemBlocks,
                    optionsWhyWrong,
                  })
                }
              />
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3: EXPLANATIONS & AI TUTOR                                 */}
          {/* ============================================================== */}
          {activeTab === 'explanations' && (
            <div role="tabpanel" aria-labelledby="admin-edit-tab-explanations" className="space-y-6 animate-in fade-in-50 duration-150">
              {/* Sub-tab selection: Static vs AI */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-1.5 bg-gray-100 dark:bg-gray-800 rounded-xl">
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setExplanationSubTab('static')}
                    className={`min-h-[44px] sm:min-h-[38px] flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all active:scale-95 touch-manipulation cursor-pointer ${
                      explanationSubTab === 'static'
                        ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-xs'
                        : 'text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>Standard Explanation</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setExplanationSubTab('ai')}
                    className={`min-h-[44px] sm:min-h-[38px] flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all active:scale-95 touch-manipulation cursor-pointer ${
                      explanationSubTab === 'ai'
                        ? 'bg-gradient-to-r from-indigo-500 to-purple-600 text-white shadow-sm'
                        : 'text-gray-600 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>Ask AI Tutor Cache</span>
                  </button>
                </div>

                {/* Mode Selector for Ask AI Tutor Subtab (Static uses ExplanationV4Editor tabs) */}
                {explanationSubTab === 'ai' && (
                  <div className="flex items-center gap-1 bg-white dark:bg-gray-900 p-0.5 rounded-lg border border-gray-200 dark:border-gray-700 self-stretch sm:self-auto">
                    {(['visual', 'preview', 'json'] as const).map((mode) => {
                      const isSelected = aiMode === mode;

                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => handleSwitchAiMode(mode)}
                          className={`flex-1 sm:flex-initial min-h-[44px] sm:min-h-[34px] flex items-center justify-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all capitalize active:scale-95 touch-manipulation cursor-pointer ${
                            isSelected
                              ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                              : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
                          }`}
                        >
                          {mode === 'visual' && <FileText className="w-3 h-3" />}
                          {mode === 'preview' && <Eye className="w-3 h-3" />}
                          {mode === 'json' && <Code className="w-3 h-3" />}
                          <span>{mode}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* ---------------------------------------------------------- */}
              {/* SUB-SECTION A: HYBRID V4 + LEGACY V3 FALLBACK              */}
              {/* ---------------------------------------------------------- */}
              {explanationSubTab === 'static' && (
                <ExplanationV4Editor
                  idPrefix="admin-edit"
                  questionContext={{
                    id: question.id,
                    v1_id: v1Id.trim() || hydratedBaseQuestionRef.current?.v1_id,
                    subject: subject.trim() || hydratedBaseQuestionRef.current?.subject,
                    topic: topic.trim() || hydratedBaseQuestionRef.current?.topic,
                    subTopic: subTopic.trim() || undefined,
                    tags,
                    question: questionText.trim() || hydratedBaseQuestionRef.current?.question,
                    question_hi: questionTextHi.trim() || undefined,
                    options,
                    options_hi: optionsHi.some((o) => o.trim()) ? optionsHi : undefined,
                    correct: correctAnswer.trim(),
                    correct_ids: syncCorrectIdsFromOptions(
                      options.map((o) => o.trim()).filter(Boolean),
                      correctAnswer,
                      officialKeyStatus
                    ),
                    official_key_status: officialKeyStatus,
                    verified: isVerified,
                    as_of: asOf,
                    render_meta: renderMeta,
                    stem_blocks: stemBlocks,
                    explanation_image_url:
                      explanationImageUrl || hydratedBaseQuestionRef.current?.explanation_image_url || undefined,
                  }}
                  explanationV4={explanationV4}
                  onChangeExplanationV4={setExplanationV4}
                  optionsWhyWrong={optionsWhyWrong}
                  onChangeOptionsWhyWrong={setOptionsWhyWrong}
                  clearedWhyWrongSlots={clearedWhyWrongSlots}
                  legacyExplanation={staticExplanation}
                  onChangeLegacyExplanation={setStaticExplanation}
                  mode={explanationV4Mode}
                  onModeChange={setExplanationV4Mode}
                  rawV4Json={rawExplanationV4Json}
                  onRawV4JsonChange={setRawExplanationV4Json}
                  legacyMode={explanationMode === 'json' ? 'json' : 'visual'}
                  onLegacyModeChange={(nextMode) => setExplanationMode(nextMode)}
                  rawLegacyJson={rawStaticJson}
                  onRawLegacyJsonChange={setRawStaticJson}
                  v4Error={validationErrors.explanation_v4 || null}
                  legacyError={validationErrors.explanation || null}
                  onClearV4Error={() =>
                    setValidationErrors((prev) => (prev.explanation_v4 ? { ...prev, explanation_v4: '' } : prev))
                  }
                  onClearLegacyError={() =>
                    setValidationErrors((prev) => (prev.explanation ? { ...prev, explanation: '' } : prev))
                  }
                  onDirty={() => {
                    hasUserEditedRef.current = true;
                  }}
                  legacyExtra={
                    <div className="space-y-1.5 pt-2">
                      <label className="text-xs font-bold text-gray-700 dark:text-gray-300">
                        Explanation Diagram / Visual Aid <span className="text-xs font-normal text-gray-400">(Optional)</span>
                      </label>
                      <div className="p-3 bg-white dark:bg-gray-900/60 rounded-xl border border-gray-200 dark:border-gray-700">
                        <AdminQuestionImage
                          questionId={question.id}
                          kind="explanation"
                          initialImageUrl={explanationImageUrl || question.explanation_image_url}
                          onImageChange={(url) => {
                            const nextUrl = url ?? '';
                            setExplanationImageUrl(nextUrl);
                            const baseQ = hydratedBaseQuestionRef.current ?? question;
                            const updatedWithImage: Question = {
                              ...baseQ,
                              explanation_image_url: nextUrl || undefined,
                            };
                            hydratedBaseQuestionRef.current = updatedWithImage;
                            onQuestionUpdated?.(updatedWithImage);
                          }}
                        />
                      </div>
                    </div>
                  }
                />
              )}

              {/* ---------------------------------------------------------- */}
              {/* SUB-SECTION B: ASK AI TUTOR (CACHE + GENERATION)           */}
              {/* ---------------------------------------------------------- */}
              {explanationSubTab === 'ai' && (
                <div className="space-y-5">
                  {/* AI Status Banner & Action Toolbar */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 bg-gradient-to-r from-indigo-50/80 to-purple-50/80 dark:from-indigo-950/30 dark:to-purple-950/30 border border-indigo-100 dark:border-indigo-900/40 rounded-2xl">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-sm">
                        <Bot className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-gray-900 dark:text-white">Ask AI Tutor Status:</span>
                          {aiExplanation ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Cached in Database
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500"></span> Not Cached (Clean Null)
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                          When cached, students receive 0ms instant responses without querying Gemini.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                      <button
                        type="button"
                        onClick={handleGenerateAi}
                        disabled={isGeneratingAi}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition-all shadow-xs disabled:opacity-70 disabled:cursor-not-allowed"
                      >
                        {isGeneratingAi ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Querying Gemini...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>{aiExplanation ? 'Re-Generate AI' : 'Generate with AI'}</span>
                          </>
                        )}
                      </button>

                      {aiExplanation && (
                        <button
                          type="button"
                          onClick={handleClearAiCache}
                          className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-400 rounded-xl transition-colors"
                          title="Purge cache and revert to clean NULL"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Clear Cache</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Visual Mode for AI */}
                  {aiMode === 'visual' && (
                    <div className="space-y-4">
                      {!aiExplanation ? (
                        <div className="p-8 text-center border-2 border-dashed border-gray-200 dark:border-gray-800 rounded-2xl space-y-3">
                          <Bot className="w-10 h-10 text-gray-400 mx-auto" />
                          <h4 className="text-sm font-bold text-gray-800 dark:text-gray-200">
                            No AI Explanation Cached Yet
                          </h4>
                          <p className="text-xs text-gray-500 max-w-md mx-auto">
                            Click &quot;Generate with AI&quot; above to let the multi-stage Gemini grounding pipeline draft a complete, verified explanation with PYQ facts, or create one manually below.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              hasUserEditedRef.current = true;
                              setAiExplanation({
                                correct_answer: correctAnswer || '',
                                reasoning: '',
                                exam_facts: [''],
                                recent_news: '',
                                interesting_facts: [''],
                                fun_fact: '',
                              });
                            }}
                            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 bg-gray-100 dark:bg-gray-800 text-xs font-semibold rounded-xl hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors active:scale-95 touch-manipulation cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" /> Create Explanation Manually
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {/* 1. Correct Answer Field */}
                          <div className="space-y-1">
                            <label className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                              Correct Answer Title
                            </label>
                            <input
                              type="text"
                              value={aiExplanation.correct_answer || ''}
                              onChange={(e) => setAiExplanation({ ...aiExplanation, correct_answer: e.target.value })}
                              className="w-full px-3 py-2 bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/40 rounded-xl text-sm font-semibold text-emerald-900 dark:text-emerald-200 outline-none focus:ring-2 focus:ring-emerald-500"
                              placeholder="Matches the correct option statement..."
                            />
                          </div>

                          {/* 2. Reasoning */}
                          <div className="space-y-1">
                            <div className="flex justify-between items-center">
                              <label className="text-xs font-bold text-indigo-700 dark:text-indigo-400">
                                Comprehensive Analysis & Reasoning (Markdown + KaTeX)
                              </label>
                              <span className="text-[11px] text-gray-400 font-mono">Supports LaTeX math ($x^2$)</span>
                            </div>
                            <textarea
                              value={aiExplanation.reasoning || ''}
                              onChange={(e) => setAiExplanation({ ...aiExplanation, reasoning: e.target.value })}
                              rows={5}
                              className="w-full px-3 py-2.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 font-sans leading-relaxed"
                              placeholder="Detailed multi-paragraph breakdown of principles, facts, and option eliminations..."
                            />
                          </div>

                          {/* 3. Exam Special Facts (PYQs) */}
                          <div className="space-y-2 p-3.5 bg-blue-50/50 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/40 rounded-2xl">
                            <div className="flex items-center justify-between">
                              <label className="text-xs font-bold text-blue-800 dark:text-blue-300 flex items-center gap-1.5">
                                <span>📚</span> Exam Special Facts (PYQ Points)
                              </label>
                              <button
                                type="button"
                                onClick={handleAddExamFact}
                                className="px-2 py-0.5 text-xs font-bold bg-blue-100 hover:bg-blue-200 text-blue-800 dark:bg-blue-900 dark:text-blue-200 rounded-md transition-colors"
                              >
                                + Add Point
                              </button>
                            </div>
                            <div className="space-y-2">
                              {(aiExplanation.exam_facts || []).map((fact, fIdx) => (
                                <div key={fIdx} className="flex items-center gap-2">
                                  <span className="text-xs font-bold text-blue-500">✓</span>
                                  <input
                                    type="text"
                                    value={fact}
                                    onChange={(e) => handleUpdateExamFact(fIdx, e.target.value)}
                                    className="flex-1 px-2.5 py-1.5 bg-white dark:bg-gray-800 border border-blue-200 dark:border-blue-800 rounded-lg text-xs text-gray-900 dark:text-white outline-none focus:ring-1 focus:ring-blue-500"
                                    placeholder="e.g. Asked in SSC CGL 2022 Tier-1 (Shift 2)..."
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveExamFact(fIdx)}
                                    className="text-gray-400 hover:text-red-500 p-1"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                              {(!aiExplanation.exam_facts || aiExplanation.exam_facts.length === 0) && (
                                <p className="text-xs text-gray-400 italic">No PYQ points added yet.</p>
                              )}
                            </div>
                          </div>

                          {/* 4. Recent News */}
                          <div className="space-y-1 p-3.5 bg-rose-50/50 dark:bg-rose-950/20 border border-rose-100 dark:border-rose-900/40 rounded-2xl">
                            <label className="text-xs font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                              <span>📰</span> Recent News & Current Affairs Context
                            </label>
                            <textarea
                              value={aiExplanation.recent_news || ''}
                              onChange={(e) => setAiExplanation({ ...aiExplanation, recent_news: e.target.value })}
                              rows={2}
                              className="w-full px-2.5 py-1.5 bg-white dark:bg-gray-800 border border-rose-200 dark:border-rose-800 rounded-lg text-xs text-gray-900 dark:text-white outline-none focus:ring-1 focus:ring-rose-500"
                              placeholder="Any current developments related to this topic..."
                            />
                          </div>

                          {/* 5. Interesting Facts */}
                          <div className="space-y-2 p-3.5 bg-amber-50/50 dark:bg-amber-950/20 border border-amber-100 dark:border-amber-900/40 rounded-2xl">
                            <div className="flex items-center justify-between">
                              <label className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                                <span>💡</span> Did You Know? (Interesting Trivia)
                              </label>
                              <button
                                type="button"
                                onClick={handleAddInterestingFact}
                                className="px-2 py-0.5 text-xs font-bold bg-amber-100 hover:bg-amber-200 text-amber-800 dark:bg-amber-900 dark:text-amber-200 rounded-md transition-colors"
                              >
                                + Add Trivia
                              </button>
                            </div>
                            <div className="space-y-2">
                              {(aiExplanation.interesting_facts || []).map((fact, idx) => (
                                <div key={idx} className="flex items-center gap-2">
                                  <span className="text-amber-500 font-bold">•</span>
                                  <input
                                    type="text"
                                    value={fact}
                                    onChange={(e) => handleUpdateInterestingFact(idx, e.target.value)}
                                    className="flex-1 px-2.5 py-1.5 bg-white dark:bg-gray-800 border border-amber-200 dark:border-amber-800 rounded-lg text-xs text-gray-900 dark:text-white outline-none focus:ring-1 focus:ring-amber-500"
                                    placeholder="Fascinating memory aid or historical trivia..."
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveInterestingFact(idx)}
                                    className="text-gray-400 hover:text-red-500 p-1"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* 6. Fun Fact */}
                          <div className="space-y-1 p-3.5 bg-purple-50/50 dark:bg-purple-950/20 border border-purple-100 dark:border-purple-900/40 rounded-2xl">
                            <label className="text-xs font-bold text-purple-800 dark:text-purple-300 flex items-center gap-1.5">
                              <span>✨</span> Quick Fun Fact / Memory Hook
                            </label>
                            <textarea
                              value={aiExplanation.fun_fact || ''}
                              onChange={(e) => setAiExplanation({ ...aiExplanation, fun_fact: e.target.value })}
                              rows={2}
                              aria-label="Quick Fun Fact"
                              className="w-full px-2.5 py-1.5 bg-white dark:bg-gray-800 border border-purple-200 dark:border-purple-800 rounded-lg text-xs text-gray-900 dark:text-white outline-none focus:ring-1 focus:ring-purple-500"
                              placeholder="One memorable takeaway or mnemonic..."
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Student Live Preview for AI */}
                  {aiMode === 'preview' && (
                    <div className="p-4 sm:p-6 bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-inner space-y-5">
                      <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-700 pb-3">
                        <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-bold text-sm">
                          <Sparkles className="w-4 h-4" /> Live Student View (AiExplanationModal)
                        </div>
                        <span className="text-[10px] font-mono text-gray-400">1:1 Exact Render</span>
                      </div>

                      {aiExplanation?.correct_answer && (
                        <div className="bg-emerald-50 dark:bg-emerald-900/20 rounded-xl p-4 border border-emerald-200 dark:border-emerald-800/50">
                          <h4 className="text-xs font-bold text-emerald-800 dark:text-emerald-400 uppercase tracking-wider mb-1 flex items-center gap-1.5">
                            <span>✅</span> Correct Answer
                          </h4>
                          <div className="text-emerald-950 dark:text-emerald-100 font-bold text-base">
                            {aiExplanation.correct_answer}
                          </div>
                        </div>
                      )}

                      {aiExplanation?.reasoning && (
                        <div>
                          <h4 className="text-xs uppercase tracking-wider text-indigo-500 dark:text-indigo-400 font-bold mb-2 flex items-center gap-1.5">
                            <span>🧠</span> Analysis & Reasoning
                          </h4>
                          <div className="text-gray-800 dark:text-gray-100 leading-relaxed text-sm">
                            <MarkdownRenderer content={aiExplanation.reasoning} />
                          </div>
                        </div>
                      )}

                      {aiExplanation?.exam_facts && aiExplanation.exam_facts.length > 0 && (
                        <div className="bg-blue-50 dark:bg-blue-900/20 rounded-xl p-4 border border-blue-100 dark:border-blue-800/30">
                          <h4 className="text-xs font-bold text-blue-800 dark:text-blue-400 mb-2 flex items-center gap-1.5">
                            <span>📚</span> Exam Special Facts (PYQs)
                          </h4>
                          <ul className="space-y-1.5 list-none pl-0">
                            {aiExplanation.exam_facts.map((fact, i) => (
                              <li key={i} className="text-blue-900 dark:text-blue-100 text-xs flex gap-2 items-start">
                                <span className="text-blue-500 font-bold">✓</span>
                                <span className="flex-1">{fact}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {aiExplanation?.recent_news && (
                        <div className="bg-rose-50 dark:bg-rose-900/20 rounded-xl p-4 border border-rose-100 dark:border-rose-800/30">
                          <h4 className="text-xs font-bold text-rose-800 dark:text-rose-400 mb-1 flex items-center gap-1.5">
                            <span>📰</span> Recent News & Updates
                          </h4>
                          <p className="text-rose-900 dark:text-rose-100 text-xs leading-relaxed">
                            {aiExplanation.recent_news}
                          </p>
                        </div>
                      )}

                      {aiExplanation?.interesting_facts && aiExplanation.interesting_facts.length > 0 && (
                        <div className="bg-amber-50 dark:bg-amber-900/20 rounded-xl p-4 border border-amber-100 dark:border-amber-800/30">
                          <h4 className="text-xs font-bold text-amber-800 dark:text-amber-400 mb-2 flex items-center gap-1.5">
                            <span>💡</span> Did You Know?
                          </h4>
                          <ul className="space-y-1.5 list-none pl-0">
                            {aiExplanation.interesting_facts.map((fact, i) => (
                              <li key={i} className="text-amber-900 dark:text-amber-100 text-xs flex gap-2 items-start">
                                <span className="text-amber-500 font-bold">•</span>
                                <span className="flex-1">{fact}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {aiExplanation?.fun_fact && (
                        <div className="bg-purple-50 dark:bg-purple-900/20 rounded-xl p-4 border border-purple-100 dark:border-purple-800/30">
                          <h4 className="text-xs font-bold text-purple-800 dark:text-purple-400 mb-1 flex items-center gap-1.5">
                            <span>✨</span> Quick Fun Fact
                          </h4>
                          <p className="text-purple-900 dark:text-purple-100 text-xs leading-relaxed">
                            {aiExplanation.fun_fact}
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* JSON Mode for AI */}
                  {aiMode === 'json' && (
                    <div className="space-y-2">
                      <div className="flex justify-between items-center text-xs text-gray-500">
                        <span>Raw JSON Editor (Leave empty to save as NULL)</span>
                        <span className="font-mono text-[10px]">Contract: correct_answer, reasoning, exam_facts, recent_news</span>
                      </div>
                      <textarea
                        value={rawAiJson}
                        onChange={(e) => setRawAiJson(e.target.value)}
                        rows={10}
                        placeholder='{\n  "correct_answer": "...",\n  "reasoning": "...",\n  "exam_facts": ["..."]\n}'
                        className="w-full px-3 py-2 bg-gray-900 text-indigo-400 font-mono text-xs rounded-xl outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Controls — KeyboardAwareBottomBar keeps stepper & Save visible on mobile keyboards */}
        <KeyboardAwareBottomBar
          position="relative"
          fullWidth
          className="p-3.5 sm:p-5 pb-[calc(0.875rem+env(safe-area-inset-bottom))] border-t border-gray-100 dark:border-gray-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 bg-gray-50/70 dark:bg-gray-800/40"
        >
          <div className="flex items-center justify-between sm:justify-start gap-2">
            <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
              {activeTab === 'content' && 'Step 1 of 3: Core Statement & Key'}
              {activeTab === 'classification' && 'Step 2 of 3: Exam Metadata'}
              {activeTab === 'explanations' && 'Step 3 of 3: Explanations & AI'}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 w-full sm:w-auto">
            {canGoBack ? (
              <button
                type="button"
                onClick={handleGoPrevStep}
                data-testid="admin-edit-prev-step-btn"
                className="min-h-[44px] inline-flex items-center justify-center gap-1 px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-xl transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-4 h-4 shrink-0" />
                <span>Back</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[44px] inline-flex items-center justify-center px-3 sm:px-4 py-2 text-xs sm:text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-200/50 dark:hover:bg-gray-800 rounded-xl transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
              >
                Cancel
              </button>
            )}

            {canGoNext && (
              <button
                type="button"
                onClick={handleGoNextStep}
                data-testid="admin-edit-next-step-btn"
                className="min-h-[44px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-1 px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 rounded-xl transition-all active:scale-95 touch-manipulation cursor-pointer whitespace-nowrap"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4 shrink-0" />
              </button>
            )}

            <button
              type="button"
              onClick={handleSave}
              disabled={isPending || hydrationStatus !== 'ready'}
              data-testid="admin-edit-save-btn"
              className="min-h-[44px] flex-1 sm:flex-initial flex items-center justify-center gap-1.5 sm:gap-2 px-4 sm:px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold rounded-xl transition-all shadow-md hover:shadow-lg active:scale-95 touch-manipulation cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {isPending ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <Save className="w-4 h-4 shrink-0" />}
              <span>Save Changes</span>
            </button>
          </div>
        </KeyboardAwareBottomBar>

        <ConfirmDialog
          isOpen={isClearAiConfirmOpen}
          onClose={() => setIsClearAiConfirmOpen(false)}
          onConfirm={handleConfirmClearAiCache}
          title="Clear Cached AI Explanation?"
          message="This clears the cached AI Tutor explanation in the form. Click 'Save Changes' afterward to commit null to the database."
          confirmText="Clear Cache"
          confirmStyle="danger"
        />
    </NativeDialog>
  );
};
