import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  Award,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Languages,
  Loader2,
  PlayCircle,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { useNotification } from '@/hooks/useNotification';
import { triggerHaptic } from '@/lib/haptics';
import {
  normalizeMockTestAttemptMode,
  type StudentAttemptMode,
} from '../api/mockTestsApi';
import {
  getAvailableCbtSkinOptions,
  resolveDefaultExamCbtSkin,
  setPreferredSscCglSkin,
  type CbtInterfaceSkin,
  type LanguageViewMode,
} from './cbt/types';
import { resolveExamOnboardingConfig } from '../config/examOnboardingRegistry';
import {
  normalizeMockTestSections,
  resolveActiveTestPaperSlice,
  resolveEffectiveMeritTotalMarks,
} from '../utils/testBlueprint';
import {
  formatLearningTimerBadge,
  formatLearningTimerLongLabel,
  normalizeLearningTimerPolicy,
} from '../utils/learningTimerPolicy';

export interface MockOnboardingStartPayload {
  attemptMode: StudentAttemptMode;
  cbtSkin: CbtInterfaceSkin;
  languageMode: LanguageViewMode;
  languageTrack?: string | null;
}

interface MockOnboardingOverlayProps {
  isOpen: boolean;
  test: any;
  isQuestionsReady: boolean;
  isStarting?: boolean;
  initialLanguage?: LanguageViewMode;
  initialCbtSkin?: CbtInterfaceSkin;
  initialAttemptMode?: StudentAttemptMode | null;
  hasOtherModePausedAttempt?: StudentAttemptMode | null;
  pausedAttemptBanner?: {
    mode: StudentAttemptMode;
    answeredCount: number;
    totalQuestions: number;
    remainingLabel?: string | null;
  } | null;
  onResumePaused?: () => void;
  studentId?: string | null;
  onStart: (payload: MockOnboardingStartPayload) => void;
  onCancel: () => void;
}

const LANGUAGE_OPTIONS: Array<{
  id: LanguageViewMode;
  label: string;
  hint: string;
}> = [
  { id: 'en', label: 'English', hint: 'EN' },
  { id: 'hi', label: 'हिन्दी', hint: 'HI' },
  { id: 'bilingual', label: 'Bilingual', hint: 'EN + हिं' },
];

export const MockOnboardingOverlay: React.FC<MockOnboardingOverlayProps> = ({
  isOpen,
  test,
  isQuestionsReady,
  isStarting = false,
  initialLanguage = 'bilingual',
  initialCbtSkin,
  initialAttemptMode = null,
  hasOtherModePausedAttempt = null,
  pausedAttemptBanner = null,
  onResumePaused,
  studentId,
  onStart,
  onCancel,
}) => {
  const { showToast } = useNotification();
  const testAttemptPolicy = useMemo(
    () => normalizeMockTestAttemptMode(test?.attempt_mode),
    [test?.attempt_mode]
  );

  const [selectedAttemptMode, setSelectedAttemptMode] = useState<StudentAttemptMode>(() => {
    if (testAttemptPolicy === 'instant_only') return 'instant';
    if (testAttemptPolicy === 'mock_only') return 'mock';
    return initialAttemptMode ?? 'mock';
  });

  const availableSkinOptions = useMemo(
    () => getAvailableCbtSkinOptions(test),
    [test]
  );

  const [selectedCbtSkin, setSelectedCbtSkin] = useState<CbtInterfaceSkin>(
    () => initialCbtSkin ?? resolveDefaultExamCbtSkin(test)
  );
  const [selectedLanguage, setSelectedLanguage] = useState<LanguageViewMode>(initialLanguage);
  const paperPreview = useMemo(() => resolveActiveTestPaperSlice(test, [], null), [test]);
  const [selectedLanguageTrack, setSelectedLanguageTrack] = useState<string | null>(
    () => paperPreview.selectedTrackId ?? paperPreview.availableTracks[0]?.id ?? null
  );
  const [declarationAccepted, setDeclarationAccepted] = useState<boolean>(false);
  const [declarationAlert, setDeclarationAlert] = useState<boolean>(false);
  const [isShakingDeclaration, setIsShakingDeclaration] = useState<boolean>(false);
  const [hasScrollBelow, setHasScrollBelow] = useState<boolean>(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const declarationContainerRef = useRef<HTMLDivElement | null>(null);
  const declarationCheckboxRef = useRef<HTMLInputElement | null>(null);
  const shakeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current !== null) {
        window.clearTimeout(shakeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    if (testAttemptPolicy === 'instant_only') {
      setSelectedAttemptMode('instant');
    } else if (testAttemptPolicy === 'mock_only') {
      setSelectedAttemptMode('mock');
    } else {
      setSelectedAttemptMode(initialAttemptMode ?? 'mock');
    }
    setSelectedLanguage(initialLanguage);
    setSelectedCbtSkin(initialCbtSkin ?? resolveDefaultExamCbtSkin(test));
    setSelectedLanguageTrack(
      paperPreview.selectedTrackId ?? paperPreview.availableTracks[0]?.id ?? null
    );
    setDeclarationAccepted(false);
    setDeclarationAlert(false);
    setIsShakingDeclaration(false);
  }, [
    isOpen,
    initialAttemptMode,
    initialLanguage,
    initialCbtSkin,
    test,
    testAttemptPolicy,
    paperPreview.selectedTrackId,
    paperPreview.availableTracks,
  ]);

  const effectiveAttemptMode: StudentAttemptMode =
    testAttemptPolicy === 'instant_only'
      ? 'instant'
      : testAttemptPolicy === 'mock_only'
        ? 'mock'
        : selectedAttemptMode;

  const isLearningMode = effectiveAttemptMode === 'instant';
  const learningTimerPolicy = useMemo(() => normalizeLearningTimerPolicy(test), [test]);

  const onboardingConfig = useMemo(
    () => resolveExamOnboardingConfig(test, selectedCbtSkin),
    [test, selectedCbtSkin]
  );

  const series = test?.mock_series ?? test?.test_series;
  const durationMinutes = Math.max(1, Number(test?.duration_minutes ?? 60));
  const normalizedSections = useMemo(
    () => normalizeMockTestSections(test?.sections),
    [test?.sections]
  );
  const sectionDerivedQuestionCount = useMemo(() => {
    if (normalizedSections.length === 0) return 0;
    return normalizedSections.reduce((sum, sec) => {
      const selectedTrack = sec.languageTracks?.tracks?.find(
        (t) => t.id === selectedLanguageTrack
      );
      const trackCount =
        selectedTrack?.questionIds.length ??
        sec.languageTracks?.tracks?.[0]?.questionIds.length ??
        0;
      return sum + sec.questionIds.length + trackCount;
    }, 0);
  }, [normalizedSections, selectedLanguageTrack]);
  const questionCount = Math.max(
    0,
    sectionDerivedQuestionCount > 0
      ? sectionDerivedQuestionCount
      : Number(
          test?.question_count ??
            (Array.isArray(test?.question_ids) ? test.question_ids.length : 0)
        )
  );
  const totalMarks = Math.max(0, Number(test?.total_marks ?? questionCount));
  const isQualifyingPlusMerit = test?.scoring_mode === 'qualifying_plus_merit';
  const meritTotalMarks = resolveEffectiveMeritTotalMarks(test) || totalMarks;
  const negativeMarks = Math.max(0, Number(test?.negative_marks ?? 0));

  const isBusyLoading = !isQuestionsReady || isStarting;
  const canStart = !isBusyLoading && (isLearningMode || declarationAccepted);

  const checkScrollOverflow = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) {
      setHasScrollBelow(false);
      return;
    }
    const remaining = el.scrollHeight - el.scrollTop - el.clientHeight;
    setHasScrollBelow(remaining > 20);
  }, []);

  useEffect(() => {
    if (!isOpen || isLearningMode || declarationAccepted) {
      setHasScrollBelow(false);
      return;
    }
    const el = scrollContainerRef.current;
    if (!el) return;
    checkScrollOverflow();
    const rafId =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame(checkScrollOverflow)
        : null;
    el.addEventListener('scroll', checkScrollOverflow, { passive: true });
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(checkScrollOverflow);
      resizeObserver.observe(el);
    }
    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      el.removeEventListener('scroll', checkScrollOverflow);
      resizeObserver?.disconnect();
    };
  }, [isOpen, isLearningMode, declarationAccepted, selectedCbtSkin, checkScrollOverflow]);

  const scrollToDeclarationBox = useCallback(() => {
    if (typeof declarationContainerRef.current?.scrollIntoView === 'function') {
      declarationContainerRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    } else if (typeof scrollContainerRef.current?.scrollTo === 'function') {
      scrollContainerRef.current.scrollTo({
        top: scrollContainerRef.current.scrollHeight,
        behavior: 'smooth',
      });
    }
  }, []);

  const handleSelectSkin = (skin: CbtInterfaceSkin) => {
    triggerHaptic('light');
    setSelectedCbtSkin(skin);
    if (skin === 'ssc_cgl_tcs_ion' || skin === 'ssc_cgl_eduquity') {
      setPreferredSscCglSkin(skin);
    }
  };

  const handleConfirmStart = () => {
    if (isBusyLoading) return;
    if (!isLearningMode && !declarationAccepted) {
      triggerHaptic('warning');
      setDeclarationAlert(true);
      setIsShakingDeclaration(false);
      if (shakeTimerRef.current !== null) {
        window.clearTimeout(shakeTimerRef.current);
      }
      // Re-trigger CSS shake cleanly on repeated taps
      requestAnimationFrame(() => {
        setIsShakingDeclaration(true);
        shakeTimerRef.current = window.setTimeout(() => {
          setIsShakingDeclaration(false);
          shakeTimerRef.current = null;
        }, 450);
      });
      scrollToDeclarationBox();
      declarationCheckboxRef.current?.focus({ preventScroll: true });
      showToast({
        variant: 'warning',
        title: 'Confirm Exam Rules First',
        message: 'Please tick the declaration checkbox below to start the test.',
        duration: 2800,
      });
      return;
    }
    triggerHaptic('medium');
    onStart({
      attemptMode: effectiveAttemptMode,
      cbtSkin: isLearningMode ? 'bpsc_default' : selectedCbtSkin,
      languageMode: selectedLanguage,
      ...(selectedLanguageTrack ? { languageTrack: selectedLanguageTrack } : {}),
    });
  };

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={onCancel}
      variant="fullscreen"
      dismissible
      ariaLabelledBy="mock-onboarding-title"
      dataTestId="mock-onboarding-overlay"
      className="bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
      panelClassName="h-[100dvh] w-full flex flex-col overflow-hidden bg-slate-50 dark:bg-slate-950"
    >
      {/* Top Exam Pre-Flight Header */}
      <header className="shrink-0 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 sm:px-6 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))]">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onCancel();
              }}
              aria-label="Exit test onboarding"
              data-testid="mock-onboarding-back-btn"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center shrink-0 transition-all active:scale-95 touch-manipulation cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[10px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 whitespace-nowrap shrink-0">
                  {isLearningMode ? 'Learning Setup' : 'Exam Setup'}
                </span>
                {series?.name && (
                  <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 truncate min-w-0">
                    • {series.name}
                  </span>
                )}
              </div>
              <h1
                id="mock-onboarding-title"
                className="text-sm sm:text-base font-black text-slate-900 dark:text-white leading-snug line-clamp-2"
              >
                {test?.name || 'Mock Test'}
              </h1>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-2 shrink-0">
            {studentId && (
              <span className="hidden sm:inline-flex items-center px-2 py-1 rounded-lg text-[11px] font-mono font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                {studentId}
              </span>
            )}
            <span
              data-testid="mock-onboarding-readiness-pill"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                isQuestionsReady
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60'
                  : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/60'
              }`}
            >
              {isQuestionsReady ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Ready</span>
                </>
              ) : (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>Loading</span>
                </>
              )}
            </span>
          </div>
        </div>
      </header>

      {/* Scrollable Compact Content */}
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto px-3 sm:px-6 py-4">
        <div className="max-w-3xl mx-auto space-y-3.5">
          {/* Compact Metrics Strip */}
          <dl className="flex flex-wrap items-center gap-2 text-xs font-bold">
            {!isLearningMode && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-100">
                <Clock className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
                <dt className="sr-only">Duration</dt>
                <dd>{durationMinutes} mins</dd>
              </div>
            )}
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-100">
              <CheckSquare className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
              <dt className="sr-only">Questions</dt>
              <dd>{questionCount} Qs</dd>
            </div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-slate-800 dark:text-slate-100">
              <Award className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
              <dt className="sr-only">Total Marks</dt>
              <dd>
                {isQualifyingPlusMerit
                  ? `${meritTotalMarks} Merit (${totalMarks} Paper)`
                  : `${totalMarks} Marks`}
              </dd>
            </div>
            {!isLearningMode && negativeMarks > 0 && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200/80 dark:border-rose-800/60 text-rose-700 dark:text-rose-300">
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                <dt className="sr-only">Negative Marking</dt>
                <dd>-{negativeMarks} Neg</dd>
              </div>
            )}
          </dl>

          {/* Attempt Mode Switcher (only when test allows both) */}
          {testAttemptPolicy === 'both' && (
            <section aria-label="Choose Attempt Mode" className="space-y-1.5">
              <p className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Attempt Mode
              </p>
              <div role="radiogroup" aria-label="Attempt Mode" className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  role="radio"
                  aria-checked={selectedAttemptMode === 'mock'}
                  data-testid="student-attempt-mode-mock"
                  onClick={() => {
                    triggerHaptic('light');
                    setSelectedAttemptMode('mock');
                  }}
                  className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border-2 text-left transition-all active:scale-95 touch-manipulation cursor-pointer ${
                    selectedAttemptMode === 'mock'
                      ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-600 text-indigo-950 dark:text-indigo-100'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                  }`}
                >
                  <span className="block text-xs sm:text-sm font-black">Mock Exam</span>
                  <span className="block text-[11px] opacity-75">Timed CBT · Rank</span>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={selectedAttemptMode === 'instant'}
                  data-testid="student-attempt-mode-instant"
                  onClick={() => {
                    triggerHaptic('light');
                    setSelectedAttemptMode('instant');
                  }}
                  className={`min-h-[48px] px-3.5 py-2.5 rounded-xl border-2 text-left transition-all active:scale-95 touch-manipulation cursor-pointer ${
                    selectedAttemptMode === 'instant'
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-600 text-emerald-950 dark:text-emerald-100'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-emerald-400'
                  }`}
                >
                  <span className="block text-xs sm:text-sm font-black">Learning Mode</span>
                  <span className="block text-[11px] opacity-75">
                    Instant Answer · {formatLearningTimerBadge(learningTimerPolicy)}
                  </span>
                </button>
              </div>
            </section>
          )}

          {pausedAttemptBanner && onResumePaused && (
            <div
              data-testid="mock-onboarding-resume-banner"
              className="rounded-2xl bg-indigo-50/95 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-black text-indigo-950 dark:text-indigo-100">
                  {pausedAttemptBanner.mode === 'instant'
                    ? 'Resume Paused Learning Session'
                    : 'Resume Paused Mock'}
                </p>
                <p className="text-[11px] sm:text-xs font-semibold text-indigo-800/85 dark:text-indigo-300/90 mt-0.5 tabular-nums">
                  {pausedAttemptBanner.answeredCount}/{pausedAttemptBanner.totalQuestions} answered
                  {pausedAttemptBanner.remainingLabel
                    ? ` • ${pausedAttemptBanner.remainingLabel} left`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                data-testid="mock-onboarding-resume-btn"
                onClick={() => {
                  triggerHaptic('medium');
                  onResumePaused();
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
              >
                <PlayCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {pausedAttemptBanner.mode === 'instant'
                    ? 'Resume Paused Learning'
                    : 'Resume Paused Mock'}
                </span>
              </button>
            </div>
          )}

          {hasOtherModePausedAttempt && hasOtherModePausedAttempt !== effectiveAttemptMode && (
            <p
              data-testid="mock-onboarding-other-mode-saved-note"
              className="text-xs font-semibold px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              Your paused{' '}
              <strong>
                {hasOtherModePausedAttempt === 'mock' ? 'Mock Exam' : 'Learning Mode'}
              </strong>{' '}
              attempt stays safely saved separately while you{' '}
              {isLearningMode ? 'practice in Learning Mode' : 'take Mock Exam'}.
            </p>
          )}

          {/* Inline CBT Pattern Selector (when multiple skins exist in Mock Mode) */}
          {!isLearningMode && availableSkinOptions.length > 1 && (
            <section aria-label="Exam Interface" className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
                <span>Exam Interface</span>
              </div>
              <div
                data-testid="ssc-cgl-cbt-skin-selector"
                role="radiogroup"
                aria-label="Exam CBT Interface Selector"
                className="flex flex-wrap gap-2"
              >
                {availableSkinOptions.map((opt) => {
                  const active = selectedCbtSkin === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`cbt-skin-option-${opt.id}`}
                      onClick={() => handleSelectSkin(opt.id)}
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl border-2 text-xs font-black inline-flex items-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer ${
                        active
                          ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-600 text-indigo-900 dark:text-indigo-100'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                      }`}
                    >
                      <span>{opt.shortTitle}</span>
                      {opt.badge && (
                        <span className="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-200">
                          {opt.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {isLearningMode ? (
            <div
              data-testid="student-instant-only-banner"
              className="rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/90 dark:bg-emerald-950/35 p-4 space-y-3"
            >
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                <p className="text-xs sm:text-sm font-semibold text-emerald-950 dark:text-emerald-100">
                  {learningTimerPolicy.mode === 'per_question'
                    ? `Instant right/wrong feedback, explanations, 50:50 lifeline & AI tutor — ${formatLearningTimerLongLabel(learningTimerPolicy)}.`
                    : 'Instant right/wrong feedback, explanations, 50:50 lifeline & AI tutor — untimed practice (no per-question or overall timer).'}
                </p>
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-emerald-200/70 dark:border-emerald-800/50 text-[11px] font-bold text-emerald-900 dark:text-emerald-200">
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Instant explanations</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>50:50 option lifeline</span>
                </li>
                <li className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Ask MindFlow AI tutor</span>
                </li>
              </ul>
            </div>
          ) : (
            <section
              aria-label="Quick Exam Rules"
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-4 space-y-3"
            >
              {/* Short 1-line rules */}
              <ul className="space-y-1.5 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200">
                {onboardingConfig.compactRules.map((rule, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="w-4 h-4 rounded-full bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-black inline-flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>

              {/* Compact 5-Symbol Legend Strip */}
              <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800">
                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                  {onboardingConfig.symbolLegend.map((item) => (
                    <span
                      key={item.id}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60 text-[11px] font-bold text-slate-700 dark:text-slate-200 ${
                        item.id === 'answered_and_marked' ? 'col-span-2 sm:col-span-1 justify-center sm:justify-start' : ''
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`relative w-5 h-5 border text-[10px] font-black inline-flex items-center justify-center shrink-0 ${item.colorClass} ${item.shapeClass}`}
                      >
                        1
                        {item.badgeIcon === 'dot' && (
                          <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 border border-white dark:border-slate-900" />
                        )}
                        {item.badgeIcon === 'check' && (
                          <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 text-white inline-flex items-center justify-center">
                            <Check className="w-2 h-2" aria-hidden="true" />
                          </span>
                        )}
                      </span>
                      <span>
                        {item.id === 'answered_and_marked'
                          ? 'Ans & Review'
                          : item.id === 'not_answered'
                            ? 'Not Answered'
                            : item.label}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Optional Part-I Language Track Selector (Hindi / Urdu / Bengali) when paper has multiple tracks */}
          {paperPreview.hasLanguageTrackChoice && (
            <section
              aria-labelledby="onboarding-track-heading"
              data-testid="onboarding-language-track-picker"
              className="space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="onboarding-track-heading"
                  className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400"
                >
                  Part-I Optional Language Track (Q.9–30)
                </h2>
                <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                  Qualifying 30%
                </span>
              </div>
              <div
                role="radiogroup"
                aria-labelledby="onboarding-track-heading"
                className="grid grid-cols-1 sm:grid-cols-3 gap-2"
              >
                {paperPreview.availableTracks.map((track) => {
                  const active = selectedLanguageTrack === track.id;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`onboarding-track-${track.id}`}
                      onClick={() => {
                        triggerHaptic('light');
                        setSelectedLanguageTrack(track.id);
                      }}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border-2 text-left transition-all active:scale-95 touch-manipulation cursor-pointer ${
                        active
                          ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-600 text-indigo-900 dark:text-indigo-100'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                      }`}
                    >
                      <span className="block text-xs sm:text-sm font-black truncate">
                        {track.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Language Selector */}
          <section aria-labelledby="onboarding-lang-heading" className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <Languages className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
              <h2
                id="onboarding-lang-heading"
                className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400"
              >
                Question Language
              </h2>
            </div>
            <div
              role="radiogroup"
              aria-labelledby="onboarding-lang-heading"
              className="grid grid-cols-3 gap-2"
            >
              {LANGUAGE_OPTIONS.map((lang) => {
                const active = selectedLanguage === lang.id;
                return (
                  <button
                    key={lang.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`onboarding-lang-${lang.id}`}
                    onClick={() => {
                      triggerHaptic('light');
                      setSelectedLanguage(lang.id);
                    }}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border-2 text-center transition-all active:scale-95 touch-manipulation cursor-pointer ${
                      active
                        ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-600 text-indigo-900 dark:text-indigo-100'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                    }`}
                  >
                    <span className="block text-xs sm:text-sm font-black">{lang.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Crisp 1-Line Declaration (Mock Mode Only) */}
          {!isLearningMode && (
            <div ref={declarationContainerRef} className="space-y-1.5">
              <label
                htmlFor="mock-onboarding-declaration"
                data-testid="onboarding-declaration-card"
                className={`min-h-[48px] flex items-center gap-3 p-3.5 rounded-2xl bg-white dark:bg-slate-900 border-2 cursor-pointer select-none transition-all ${
                  declarationAlert && !declarationAccepted
                    ? 'border-amber-500 dark:border-amber-400 ring-2 ring-amber-400/40 bg-amber-50/70 dark:bg-amber-950/35'
                    : declarationAccepted
                      ? 'border-emerald-500/80 dark:border-emerald-600/80 bg-emerald-50/40 dark:bg-emerald-950/20'
                      : 'border-slate-200 dark:border-slate-800'
                } ${isShakingDeclaration ? 'animate-shake' : ''}`}
              >
                <input
                  ref={declarationCheckboxRef}
                  id="mock-onboarding-declaration"
                  type="checkbox"
                  checked={declarationAccepted}
                  aria-invalid={declarationAlert && !declarationAccepted ? true : undefined}
                  aria-describedby={
                    declarationAlert && !declarationAccepted
                      ? 'mock-onboarding-declaration-alert'
                      : undefined
                  }
                  onChange={(e) => {
                    triggerHaptic('light');
                    const checked = e.target.checked;
                    setDeclarationAccepted(checked);
                    if (checked) {
                      setDeclarationAlert(false);
                      setIsShakingDeclaration(false);
                    }
                  }}
                  data-testid="onboarding-declaration-checkbox"
                  className="w-5 h-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 shrink-0 cursor-pointer"
                />
                <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>{onboardingConfig.shortDeclarationText}</span>
                </span>
              </label>

              {declarationAlert && !declarationAccepted && (
                <p
                  id="mock-onboarding-declaration-alert"
                  role="alert"
                  data-testid="onboarding-declaration-alert"
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 text-xs font-bold text-amber-800 dark:text-amber-300"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Please tick this box to confirm exam rules before starting.</span>
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Sticky Launch Bar */}
      <footer className="shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-3 sm:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="max-w-3xl mx-auto space-y-2">
          {!isLearningMode && !declarationAccepted && isQuestionsReady && !isStarting && (
            <div className="flex items-center justify-center">
              {hasScrollBelow ? (
                <button
                  type="button"
                  data-testid="onboarding-scroll-to-declaration-btn"
                  onClick={() => {
                    triggerHaptic('light');
                    scrollToDeclarationBox();
                  }}
                  className="min-h-[44px] px-3.5 py-1.5 rounded-full bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 text-xs font-bold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1.5 active:scale-95 transition-all touch-manipulation cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Scroll down &amp; tick exam rules to start</span>
                </button>
              ) : (
                <p className="text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Tick the declaration box above to confirm rules &amp; start
                </p>
              )}
            </div>
          )}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                onCancel();
              }}
              className="hidden sm:inline-flex items-center justify-center min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
            >
              Cancel
            </button>
          <button
            type="button"
            disabled={isBusyLoading}
            aria-disabled={!canStart}
            onClick={handleConfirmStart}
            data-testid="mock-onboarding-start-btn"
            className={`flex-1 min-h-[48px] px-6 py-2.5 rounded-xl font-black text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer shadow-md disabled:opacity-45 disabled:cursor-not-allowed ${
              isLearningMode
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : declarationAccepted
                  ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                  : 'bg-indigo-600/80 hover:bg-indigo-600 text-white'
            }`}
          >
            {!isQuestionsReady || isStarting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin shrink-0" aria-hidden="true" />
                <span>{isStarting ? 'Starting...' : 'Preparing Questions...'}</span>
              </>
            ) : (
              <>
                <PlayCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span>{isLearningMode ? 'Start Learning Mode' : 'Start Test'}</span>
              </>
            )}
          </button>
          </div>
        </div>
      </footer>
    </NativeDialog>
  );
};
