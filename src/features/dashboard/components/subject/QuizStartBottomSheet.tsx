import React, { useEffect, useId, useMemo, useState } from "react";
import { NativeDialog } from "@/components/ui/NativeDialog";
import {
  X,
  Play,
  Bookmark,
  CheckCircle2,
  RotateCcw,
  BarChart2,
  Target,
  RefreshCw,
  AlertCircle,
  Layers,
} from "lucide-react";
import { Button } from "@/components/Button/Button";
import { useSubTopicModeProgress } from "@/features/quiz/hooks/useQuizProgress";
import { CanonicalExam } from "../../constants/examRegistry";
import { useNavigate } from "react-router-dom";
import { Question } from "@/features/quiz/types";
import { ROUTES } from "@/config/routes";
import { triggerHaptic } from "@/lib/haptics";
import { computeDifficultyCounts } from "@/features/quiz/selectors/taxonomyCountEngine";
import { MAX_QUIZ_QUESTIONS } from "@/features/quiz/services/quizCreationService";

interface QuizStartBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  subject: string;
  topic: string;
  subTopic: string;
  activeExam: CanonicalExam | null;
  activeExamNames: readonly string[];
  questions: Question[];
  expectedCount?: number;
  isLoadingQuestions?: boolean;
  isCreating?: boolean;
  jitFailed?: boolean;
  onRetryLoad?: () => void;
  onStartQuiz: (mode: "learning" | "mock", difficulty: string) => void;
  onSaveForLater: (mode: "learning" | "mock", difficulty: string) => void;
}

const DIFFICULTY_META = [
  {
    key: "All",
    label: "All",
    selectedClass: "bg-indigo-600 text-white border-indigo-600 shadow-xs",
    badgeSelectedClass: "bg-white/20 text-white",
    badgeIdleClass: "bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300",
    dotClass: "bg-indigo-500",
  },
  {
    key: "Easy",
    label: "Easy",
    selectedClass: "bg-emerald-600 text-white border-emerald-600 shadow-xs",
    badgeSelectedClass: "bg-white/20 text-white",
    badgeIdleClass: "bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300",
    dotClass: "bg-emerald-500",
  },
  {
    key: "Medium",
    label: "Medium",
    selectedClass: "bg-amber-600 text-white border-amber-600 shadow-xs",
    badgeSelectedClass: "bg-white/20 text-white",
    badgeIdleClass: "bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300",
    dotClass: "bg-amber-500",
  },
  {
    key: "Hard",
    label: "Hard",
    selectedClass: "bg-rose-600 text-white border-rose-600 shadow-xs",
    badgeSelectedClass: "bg-white/20 text-white",
    badgeIdleClass: "bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300",
    dotClass: "bg-rose-500",
  },
] as const;

export const QuizStartBottomSheet: React.FC<QuizStartBottomSheetProps> = ({
  isOpen,
  onClose,
  subject,
  topic,
  subTopic,
  activeExam,
  activeExamNames,
  questions,
  expectedCount = 0,
  isLoadingQuestions = false,
  isCreating = false,
  jitFailed = false,
  onRetryLoad,
  onStartQuiz,
  onSaveForLater,
}) => {
  const [mode, setMode] = useState<"learning" | "mock">("learning");
  const [difficulty, setDifficulty] = useState<string>("All");
  const titleId = useId();
  const difficultyGroupId = useId();
  const modeGroupId = useId();
  const navigate = useNavigate();

  // Reset local selections whenever sheet opens or switches to a different subtopic (fixes 0-question trap)
  useEffect(() => {
    if (isOpen) {
      setDifficulty("All");
      setMode("learning");
    }
  }, [isOpen, subject, topic, subTopic]);

  const { learningStatus, mockStatus, isLoading: isProgressLoading } = useSubTopicModeProgress(
    subject,
    topic,
    subTopic,
    difficulty,
    activeExamNames,
  );

  const difficultyCounts = useMemo(() => {
    const computed = computeDifficultyCounts(questions);
    // Only fall back to expectedCount while actively loading (never show ghost counts after failure/empty result)
    if (questions.length === 0 && isLoadingQuestions && !jitFailed && expectedCount > 0) {
      return { ...computed, All: expectedCount };
    }
    return computed;
  }, [questions, isLoadingQuestions, jitFailed, expectedCount]);

  const activeQuestionCount =
    difficultyCounts[difficulty as keyof typeof difficultyCounts] ?? 0;

  const isBusy = isLoadingQuestions || isCreating;
  const currentStatus = mode === "learning" ? learningStatus : mockStatus;

  const handlePrimaryAction = () => {
    triggerHaptic("medium");
    if (currentStatus.status === "COMPLETED" && currentStatus.quizId) {
      navigate(ROUTES.RESULT.view(currentStatus.quizId));
      onClose();
    } else {
      onStartQuiz(mode, difficulty);
    }
  };

  const getPrimaryButtonConfig = () => {
    if (isCreating) {
      return {
        label: "Creating Quiz...",
        icon: (
          <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin shrink-0" />
        ),
        disabled: true,
        tone: "bg-indigo-600",
      };
    }

    if (isLoadingQuestions || isProgressLoading) {
      return {
        label: isLoadingQuestions ? "Preparing Questions..." : "Loading...",
        icon: (
          <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin shrink-0" />
        ),
        disabled: true,
        tone: "bg-indigo-600",
      };
    }

    if (currentStatus.status === "COMPLETED") {
      return {
        label: "View Results",
        icon: <BarChart2 className="w-5 h-5 shrink-0" />,
        disabled: false,
        tone: "bg-emerald-600 hover:bg-emerald-700",
      };
    }

    if (currentStatus.status === "IN_PROGRESS") {
      return {
        label: "Resume Quiz",
        icon: <RotateCcw className="w-5 h-5 shrink-0" />,
        disabled: false,
        tone: "bg-amber-600 hover:bg-amber-700",
      };
    }

    const qLabel = activeQuestionCount === 1 ? "Question" : "Qs";
    return {
      label:
        activeQuestionCount > 0
          ? `Start Quiz — ${activeQuestionCount} ${qLabel}`
          : "No Questions Available",
      icon: <Play className="w-5 h-5 shrink-0" />,
      disabled: activeQuestionCount === 0,
      tone: "bg-indigo-600 hover:bg-indigo-700",
    };
  };

  const primaryConfig = getPrimaryButtonConfig();

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={onClose}
      variant="bottom-sheet"
      ariaLabelledBy={titleId}
      panelClassName="bg-white dark:bg-slate-900 rounded-t-3xl shadow-2xl p-5 sm:p-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] flex flex-col gap-4 max-h-[90dvh] overflow-y-auto no-scrollbar overscroll-contain select-none"
    >
      {/* Handle Bar */}
      <div className="w-12 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto -mt-1" />

      {/* Header */}
      <div className="flex justify-between items-start gap-3">
        <div className="min-w-0">
          <h2
            id={titleId}
            className="text-xl font-bold text-slate-900 dark:text-white mb-1 tracking-tight leading-snug"
          >
            {subTopic}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap">
            <span>
              {subject} • {topic}
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/50">
              {activeExam ? (
                <>
                  <Target className="w-3 h-3 shrink-0" />
                  {activeExam.shortCode}
                </>
              ) : (
                <>
                  <Layers className="w-3 h-3 shrink-0" />
                  All Exams
                </>
              )}
            </span>
          </p>
        </div>
        <button
          type="button"
          aria-label="Close quiz setup"
          onClick={() => {
            triggerHaptic("light");
            onClose();
          }}
          className="min-w-[44px] min-h-[44px] -mr-2 -mt-1 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 active:scale-90 transition-all cursor-pointer touch-manipulation shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Available Questions Card */}
      <div className="flex items-center justify-between gap-3 bg-indigo-50 dark:bg-indigo-500/10 px-4 py-3 rounded-2xl border border-indigo-100 dark:border-indigo-500/20">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-500/20 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Available Questions
            </p>
            <p className="text-2xl font-bold text-indigo-600 dark:text-indigo-400 tabular-nums leading-tight">
              {isLoadingQuestions && activeQuestionCount === 0 ? "..." : activeQuestionCount}
            </p>
          </div>
        </div>

        {activeQuestionCount > MAX_QUIZ_QUESTIONS && (
          <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/60 px-2.5 py-1 rounded-lg text-right leading-tight">
            First {MAX_QUIZ_QUESTIONS} used
          </span>
        )}
      </div>

      {/* Slow connection / JIT error retry banner */}
      {jitFailed && !isLoadingQuestions && questions.length === 0 && (
        <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Slow connection. Tap retry to load questions.
            </p>
          </div>
          {onRetryLoad && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                onRetryLoad();
              }}
              className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 active:scale-95 transition-all cursor-pointer touch-manipulation"
            >
              <RefreshCw className="w-3.5 h-3.5 shrink-0" />
              Retry
            </button>
          )}
        </div>
      )}

      {/* Difficulty Selector — crisp 2x2 grid on mobile (zero clipping) */}
      <div className="space-y-2">
        <span
          id={difficultyGroupId}
          className="block text-sm font-semibold text-slate-900 dark:text-white"
        >
          Difficulty
        </span>
        <div
          role="group"
          aria-labelledby={difficultyGroupId}
          className="grid grid-cols-2 sm:grid-cols-4 gap-2"
        >
          {DIFFICULTY_META.map((item) => {
            const count = difficultyCounts[item.key] || 0;
            const isDisabled = count === 0 && item.key !== "All";
            const isSelected = difficulty === item.key;

            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={isSelected}
                aria-label={
                  isDisabled
                    ? `${item.label}, 0 questions available`
                    : `${item.label}, ${count} questions`
                }
                disabled={isDisabled}
                onClick={() => {
                  if (!isDisabled) {
                    triggerHaptic("light");
                    setDifficulty(item.key);
                  }
                }}
                className={`min-h-[48px] w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-sm font-semibold transition-all touch-manipulation ${
                  isSelected
                    ? `${item.selectedClass} active:scale-[0.98]`
                    : isDisabled
                      ? "bg-slate-100 dark:bg-slate-800/60 text-slate-400 dark:text-slate-500 border-slate-200/70 dark:border-slate-700/50 cursor-not-allowed opacity-65"
                      : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 active:scale-[0.98] cursor-pointer"
                }`}
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  {!isSelected && !isDisabled && (
                    <span className={`w-2 h-2 rounded-full shrink-0 ${item.dotClass}`} aria-hidden="true" />
                  )}
                  <span className="truncate">{item.label}</span>
                </span>
                <span
                  className={`text-xs px-2 py-0.5 rounded-full tabular-nums shrink-0 ${
                    isSelected
                      ? item.badgeSelectedClass
                      : isDisabled
                        ? "bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400"
                        : item.badgeIdleClass
                  }`}
                >
                  {isDisabled ? "0" : count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Mode Selector — inline 1-line explanations (no hidden info icon) */}
      <div className="space-y-2">
        <span
          id={modeGroupId}
          className="block text-sm font-semibold text-slate-900 dark:text-white"
        >
          Select Mode
        </span>
        <div role="group" aria-labelledby={modeGroupId} className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            aria-pressed={mode === "learning"}
            onClick={() => {
              triggerHaptic("light");
              setMode("learning");
            }}
            className={`relative flex flex-col items-start justify-center p-3.5 rounded-xl border-2 text-left min-h-[72px] transition-all active:scale-[0.98] cursor-pointer touch-manipulation ${
              mode === "learning"
                ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600"
            }`}
          >
            <div className="flex items-center justify-between w-full gap-1">
              <span className="font-bold text-sm">Learning</span>
              {!isProgressLoading && learningStatus.status === "IN_PROGRESS" && (
                <span className="w-2 h-2 bg-amber-500 rounded-full shrink-0" title="In progress" />
              )}
              {!isProgressLoading && learningStatus.status === "COMPLETED" && (
                <span className="w-2 h-2 bg-emerald-500 rounded-full shrink-0" title="Completed" />
              )}
            </div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
              See answers instantly
            </span>
          </button>

          <button
            type="button"
            aria-pressed={mode === "mock"}
            onClick={() => {
              triggerHaptic("light");
              setMode("mock");
            }}
            className={`relative flex flex-col items-start justify-center p-3.5 rounded-xl border-2 text-left min-h-[72px] transition-all active:scale-[0.98] cursor-pointer touch-manipulation ${
              mode === "mock"
                ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600"
            }`}
          >
            <div className="flex items-center justify-between w-full gap-1">
              <span className="font-bold text-sm">Mock Exam</span>
              {!isProgressLoading && mockStatus.status === "IN_PROGRESS" && (
                <span className="w-2 h-2 bg-amber-500 rounded-full shrink-0" title="In progress" />
              )}
              {!isProgressLoading && mockStatus.status === "COMPLETED" && (
                <span className="w-2 h-2 bg-emerald-500 rounded-full shrink-0" title="Completed" />
              )}
            </div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
              Timed real-exam test
            </span>
          </button>
        </div>
      </div>

      {/* Footer Actions — 1 dominant CTA + balanced equal-height secondary row */}
      <div className="flex flex-col gap-2.5 pt-1">
        <Button
          type="button"
          size="md"
          onClick={handlePrimaryAction}
          disabled={primaryConfig.disabled}
          className={`w-full min-h-[52px] text-white rounded-xl flex items-center justify-center gap-2 shadow-sm active:scale-[0.98] transition-all touch-manipulation ${primaryConfig.tone}`}
        >
          {primaryConfig.icon}
          <span className="font-bold text-base whitespace-nowrap">
            {primaryConfig.label}
          </span>
        </Button>

        <div className="grid grid-cols-2 gap-2.5">
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={() => {
              triggerHaptic("light");
              onSaveForLater(mode, difficulty);
            }}
            disabled={
              activeQuestionCount === 0 ||
              isBusy ||
              currentStatus.status === "COMPLETED"
            }
            className="w-full min-h-[48px] px-3 flex items-center justify-center gap-1.5 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-sm font-semibold whitespace-nowrap active:scale-[0.98] transition-all touch-manipulation"
          >
            <Bookmark className="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400" />
            <span>Save for Later</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={() => {
              triggerHaptic("light");
              onClose();
            }}
            disabled={isCreating}
            className="w-full min-h-[48px] px-3 flex items-center justify-center gap-1.5 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-sm font-semibold whitespace-nowrap active:scale-[0.98] transition-all touch-manipulation"
          >
            <X className="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400" />
            <span>Close</span>
          </Button>
        </div>
      </div>
    </NativeDialog>
  );
};
