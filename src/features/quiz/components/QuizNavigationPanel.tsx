import React, { useState, useEffect, useId, useMemo, useRef } from "react";
import { X, ChevronDown, CheckCircle, Flag, Bookmark } from "lucide-react";
import { Question, QuizMode } from "../types";
import { cn } from "../../../utils/cn";
import { NativeDialog } from "../../../components/ui/NativeDialog";
import { resolveQuestionOptionKeyV4 } from "../utils/quizV4Adapter";
import type { CbtSectionSummary } from "@/features/mock-tests/components/cbt/types";

const EMPTY_SECTIONS: CbtSectionSummary[] = [];

/**
 * A side drawer navigation panel for the active quiz session.
 *
 * Provides:
 * - A grid map of all questions.
 * - Visual status indicators (Answered, Correct/Wrong, Review, Bookmark).
 * - Progress statistics summary.
 * - Quick jump navigation.
 * - Submit/Finish action.
 *
 * Renders in the browser Top Layer via NativeDialog.
 *
 * @param {object} props - The component props.
 * @returns {JSX.Element} The rendered panel.
 */
export function QuizNavigationPanel({
  isOpen,
  onClose,
  questions,
  userAnswers,
  currentQuestionIndex,
  onJumpToQuestion,
  markedForReview,
  bookmarks,
  onSubmitAndReview,
  mode,
  onReorderQuestions,
  sections = EMPTY_SECTIONS,
}: {
  isOpen: boolean;
  onClose: () => void;
  questions: Question[];
  userAnswers: { [key: string]: string };
  currentQuestionIndex: number;
  onJumpToQuestion: (index: number) => void;
  markedForReview: string[];
  bookmarks: string[];
  onSubmitAndReview: () => void;
  mode: QuizMode;
  onReorderQuestions?: (newQuestions: Question[]) => void;
  sections?: CbtSectionSummary[];
}) {
  const titleId = useId();
  const hasStructuredParts = sections.length > 1;
  const [openGroups, setOpenGroups] = useState<Set<number>>(new Set([0]));
  const [groupByMode, setGroupByMode] = useState<"default" | "subject" | "part">(
    () => (sections.length > 1 ? "part" : "default"),
  );
  const hasAutoSelectedPartRef = useRef(sections.length > 1);

  useEffect(() => {
    if (sections.length > 1 && !hasAutoSelectedPartRef.current) {
      hasAutoSelectedPartRef.current = true;
      setGroupByMode("part");
    } else if (sections.length <= 1 && groupByMode === "part") {
      hasAutoSelectedPartRef.current = false;
      setGroupByMode("default");
    }
  }, [sections.length, groupByMode]);

  const sectionsKey = useMemo(
    () => sections.map((s) => `${s.name}:${s.indices.join(",")}`).join("|"),
    [sections],
  );

  const questionIndexById = useMemo(() => {
    const map = new Map<string, number>();
    questions.forEach((q, idx) => {
      map.set(q.id, idx);
    });
    return map;
  }, [questions]);

  const subjects = useMemo(() => {
    const subs = new Set<string>();
    questions.forEach((q) => {
      const subject = q.subject || q.classification?.subject; if (subject) subs.add(subject);
    });
    return Array.from(subs);
  }, [questions]);

  const markedForReviewSet = useMemo(() => new Set(markedForReview), [markedForReview]);
  const bookmarkSet = useMemo(() => new Set(bookmarks), [bookmarks]);
  const hasMultipleSubjects = subjects.length >= 2;
  const showGroupingControls = hasStructuredParts || hasMultipleSubjects || questions.length > 25;
  const chunkSize = 25; // Group questions in chunks for easier navigation of large sets

  const prevIsOpenRef = useRef(false);
  const prevQuestionIdxRef = useRef(currentQuestionIndex);
  const prevGroupModeRef = useRef(groupByMode);
  const prevSectionsKeyRef = useRef(sectionsKey);

  // Auto-expand the active group only on drawer open, question change, mode change, or structural section change
  useEffect(() => {
    const wasOpen = prevIsOpenRef.current;
    prevIsOpenRef.current = isOpen;
    if (!isOpen) return;

    const justOpened = !wasOpen;
    const questionChanged = prevQuestionIdxRef.current !== currentQuestionIndex;
    const modeChanged = prevGroupModeRef.current !== groupByMode;
    const sectionsChanged = prevSectionsKeyRef.current !== sectionsKey;

    prevQuestionIdxRef.current = currentQuestionIndex;
    prevGroupModeRef.current = groupByMode;
    prevSectionsKeyRef.current = sectionsKey;

    if (!justOpened && !questionChanged && !modeChanged && !sectionsChanged) {
      return;
    }

    if (groupByMode === "part" && hasStructuredParts) {
      const partIdx = sections.findIndex((s) =>
        s.indices.includes(currentQuestionIndex),
      );
      setOpenGroups(new Set([partIdx >= 0 ? partIdx : 0]));
    } else if (groupByMode === "subject") {
      if (justOpened || modeChanged || sectionsChanged) {
        const subjectCount = new Set(
          questions.map(
            (q) => q.subject || q.classification?.subject || "Unknown Subject",
          ),
        ).size;
        setOpenGroups(new Set(Array.from({ length: subjectCount }, (_, i) => i)));
      }
    } else {
      const groupIdx = Math.floor(currentQuestionIndex / chunkSize);
      setOpenGroups(new Set([groupIdx]));
    }
  }, [
    isOpen,
    currentQuestionIndex,
    groupByMode,
    hasStructuredParts,
    sections,
    sectionsKey,
    questions,
  ]);

  // Create question chunks
  const handleGroupModeChange = (mode: "default" | "subject" | "part") => {
    setGroupByMode(mode);
    if (mode === "part" && hasStructuredParts) {
      const partIdx = sections.findIndex((s) =>
        s.indices.includes(currentQuestionIndex),
      );
      setOpenGroups(new Set([partIdx >= 0 ? partIdx : 0]));
    } else if (mode === "subject") {
      // Reorder global questions array by subject
      const newSortedQuestions = [...questions].sort((a, b) => {
        const subA = a.subject || a.classification?.subject || "Unknown";
        const subB = b.subject || b.classification?.subject || "Unknown";
        return subA.localeCompare(subB);
      });
      onReorderQuestions?.(newSortedQuestions);
      // Set open groups to all open by default when switching to subject mode for easier viewing
      const subjects = Array.from(
        new Set(
          newSortedQuestions.map((q) => q.subject || q.classification?.subject || "Unknown"),
        ),
      );
      setOpenGroups(new Set(subjects.map((_, i) => i)));
    } else {
      // Reset open groups
      const groupIdx = Math.floor(currentQuestionIndex / chunkSize);
      setOpenGroups(new Set([groupIdx]));
    }
  };

  const groups: { title: string; count: number; items: Question[] }[] = [];

  if (groupByMode === "part" && hasStructuredParts) {
    sections.forEach((sec) => {
      const groupItems = sec.indices
        .map((idx) => questions[idx])
        .filter((q): q is Question => Boolean(q));
      if (groupItems.length > 0) {
        groups.push({
          title: sec.name,
          count: groupItems.length,
          items: groupItems,
        });
      }
    });
  } else if (groupByMode === "default") {
    for (let i = 0; i < questions.length; i += chunkSize) {
      const groupItems = questions.slice(i, i + chunkSize);
      groups.push({
        title: `Questions ${i + 1}-${i + groupItems.length}`,
        count: groupItems.length,
        items: groupItems,
      });
    }
  } else {
    const subjectMap = new Map<string, Question[]>();
    questions.forEach((q) => {
      const sub = q.subject || q.classification?.subject || "Unknown Subject";
      if (!subjectMap.has(sub)) subjectMap.set(sub, []);
      subjectMap.get(sub)!.push(q);
    });

    Array.from(subjectMap.entries()).forEach(([sub, items]) => {
      groups.push({
        title: sub,
        count: items.length,
        items: items,
      });
    });
  }

  const toggleGroup = (idx: number) => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  // Compute real-time stats for the summary header
  const stats = useMemo(() => {
    let correct = 0;
    let incorrect = 0;
    let answered = 0;

    questions.forEach((q) => {
      const ans = userAnswers[q.id];
      if (ans) {
        answered++;
        const key = resolveQuestionOptionKeyV4(q);
        if (!key.isDeleted) {
          if (key.isAnswerCorrect(ans)) correct++;
          else incorrect++;
        }
      }
    });

    return {
      total: questions.length,
      answered,
      correct,
      incorrect,
      remaining: questions.length - answered,
    };
  }, [questions, userAnswers]);

  /**
   * Generates dynamic CSS classes for a question grid item based on its status.
   */
  const getStatusStyles = (q: Question, isCurrent: boolean) => {
    const ans = userAnswers[q.id];
    const isAnswered = !!ans;
    const key = resolveQuestionOptionKeyV4(q);
    const isCorrect = isAnswered && !key.isDeleted && key.isAnswerCorrect(ans);

    const baseStyles =
      "h-10 w-full rounded-lg border text-sm font-bold flex items-center justify-center relative transition-all shadow-sm";

    // 1. Base Status Color
    let statusColor =
      "bg-slate-50 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-100"; // Unanswered

    if (isAnswered) {
      if (mode === "mock") {
        // Mock Mode: Hides Correct/Incorrect status, just shows answered state
        statusColor =
          "bg-indigo-100 dark:bg-indigo-900/40 border-indigo-200 dark:border-indigo-800/50 text-indigo-700 dark:text-indigo-400";
      } else {
        // Learning Mode: Reveals Correct/Incorrect
        if (isCorrect) {
          statusColor =
            "bg-emerald-100 border-emerald-200 text-emerald-700 dark:text-emerald-400";
        } else {
          statusColor = "bg-rose-100 border-rose-200 text-rose-700";
        }
      }
    }

    // 2. Highlight Current Question
    const currentIndicator = isCurrent
      ? "ring-2 ring-indigo-600 ring-offset-1 z-10 scale-105"
      : "";

    return cn(baseStyles, statusColor, currentIndicator);
  };

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={onClose}
      variant="drawer-right"
      ariaLabelledBy={titleId}
      className="max-w-xs sm:w-80"
      panelClassName="h-full w-full bg-white dark:bg-gray-800 shadow-2xl flex flex-col border-l border-gray-200 dark:border-gray-700"
    >
      {/* Header */}
      <div className="shrink-0 px-5 py-4 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50 flex justify-between items-center">
        <div>
          <h3 id={titleId} className="font-bold text-gray-900 dark:text-white text-lg">
            Question Map
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 font-medium mt-0.5">
            Overview of your progress
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close question map"
          className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full hover:bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-400 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

        {/* Grouping Controls (only when multi-part, multi-subject, or >25 questions) */}
        {showGroupingControls && (
          <div className="shrink-0 px-5 py-3 border-b border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-800">
            <div className="flex bg-gray-100 dark:bg-gray-900 rounded-lg p-1 gap-1">
              {hasStructuredParts && (
                <button
                  type="button"
                  onClick={() => handleGroupModeChange("part")}
                  className={cn(
                    "flex-1 min-h-[44px] text-xs font-bold py-1.5 rounded-md transition-all active:scale-95 touch-manipulation cursor-pointer",
                    groupByMode === "part"
                      ? "bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-400 shadow-sm"
                      : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300",
                  )}
                >
                  By Part
                </button>
              )}
              <button
                type="button"
                onClick={() => handleGroupModeChange("default")}
                className={cn(
                  "flex-1 min-h-[44px] text-xs font-bold py-1.5 rounded-md transition-all active:scale-95 touch-manipulation cursor-pointer",
                  groupByMode === "default"
                    ? "bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-400 shadow-sm"
                    : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300",
                )}
              >
                Group by 25
              </button>
              <button
                type="button"
                onClick={() => handleGroupModeChange("subject")}
                className={cn(
                  "flex-1 min-h-[44px] text-xs font-bold py-1.5 rounded-md transition-all active:scale-95 touch-manipulation cursor-pointer",
                  groupByMode === "subject"
                    ? "bg-white dark:bg-gray-700 text-indigo-600 dark:text-indigo-400 shadow-sm"
                    : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300",
                )}
              >
                By Subject
              </button>
            </div>
          </div>
        )}

        {/* Stats Summary Panel */}
        <div className="shrink-0 px-5 py-4 border-b border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-800">
          <div className="flex justify-between items-center mb-3">
            <span className="text-xs font-bold uppercase text-gray-400 dark:text-slate-500 tracking-wider">
              Progress
            </span>
            <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
              {stats.answered}/{stats.total} Attempted
            </span>
          </div>

          {mode === "mock" ? (
            // Mock Mode Stats (Masked)
            <div className="grid grid-cols-2 gap-2 mb-2">
              <div className="bg-indigo-50 dark:bg-indigo-900/20 border border-indigo-100 dark:border-indigo-900/30 rounded-lg p-2 text-center">
                <div className="text-lg font-black text-indigo-600 dark:text-indigo-400 leading-none">
                  {stats.answered}
                </div>
                <div className="text-[10px] font-bold text-indigo-800 dark:text-indigo-300/70 uppercase">
                  Done
                </div>
              </div>
              <div className="bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-2 text-center">
                <div className="text-lg font-black text-gray-600 dark:text-gray-300 leading-none">
                  {stats.remaining}
                </div>
                <div className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase">
                  Left
                </div>
              </div>
            </div>
          ) : (
            // Learning Mode Stats (Detailed)
            <div className="grid grid-cols-3 gap-2 mb-2">
              <div className="bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-100 rounded-lg p-2 text-center">
                <div className="text-lg font-black text-emerald-600 dark:text-emerald-400 leading-none">
                  {stats.correct}
                </div>
                <div className="text-[10px] font-bold text-emerald-800/70 uppercase">
                  Correct
                </div>
              </div>
              <div className="bg-rose-50 border border-rose-100 rounded-lg p-2 text-center">
                <div className="text-lg font-black text-rose-600 leading-none">
                  {stats.incorrect}
                </div>
                <div className="text-[10px] font-bold text-rose-800/70 uppercase">
                  Wrong
                </div>
              </div>
              <div className="bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-2 text-center">
                <div className="text-lg font-black text-gray-600 dark:text-gray-300 leading-none">
                  {stats.remaining}
                </div>
                <div className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase">
                  Left
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Scrollable Question Grid */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 bg-gray-50 dark:bg-gray-900/30">
          {/* Visual Legend */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase tracking-wide bg-white dark:bg-gray-800 p-3 rounded-xl border border-gray-100 dark:border-gray-800 shadow-sm mb-2">
            {mode === "mock" ? (
              <>
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 bg-indigo-100 dark:bg-indigo-900/40 border border-indigo-300 rounded-full"></div>{" "}
                  Attempted
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 bg-slate-50 border border-gray-300 dark:border-gray-600 rounded-full"></div>{" "}
                  Unanswered
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 bg-emerald-100 border border-emerald-300 rounded-full"></div>{" "}
                  Correct
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 bg-rose-100 border border-rose-300 rounded-full"></div>{" "}
                  Wrong
                </div>
              </>
            )}
            <div className="flex items-center gap-2">
              <div className="w-2.5 h-2.5 bg-white dark:bg-gray-800 border-2 border-indigo-600 rounded-full"></div>{" "}
              Current
            </div>
            <div className="flex items-center gap-2">
              <Flag className="w-3 h-3 text-purple-500 fill-current" /> Review
            </div>
          </div>

          {/* Question Groups */}
          {groups.map((group, i) => {
            const isOpenGroup = openGroups.has(i);

            return (
              <div
                key={i}
                className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl overflow-hidden shadow-sm"
              >
                <button
                  type="button"
                  aria-expanded={isOpenGroup}
                  onClick={() => toggleGroup(i)}
                  className="w-full min-h-[44px] flex justify-between items-center p-3 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700/60 transition-colors text-sm font-bold text-gray-700 dark:text-gray-200 active:scale-[0.99] touch-manipulation cursor-pointer"
                >
                  <span>
                    {group.title}{" "}
                    <span className="text-gray-400 font-normal text-xs ml-1">
                      ({group.count}{" "}
                      {group.count === 1 ? "question" : "questions"})
                    </span>
                  </span>
                  <ChevronDown
                    className={cn(
                      "w-4 h-4 text-gray-400 dark:text-slate-500 transition-transform",
                      isOpenGroup ? "rotate-180" : "",
                    )}
                  />
                </button>

                {isOpenGroup && (
                  <div className="p-3 pt-0 grid grid-cols-5 gap-2 bg-white dark:bg-gray-800">
                    {group.items.map((q) => {
                      const overallIdx = questionIndexById.get(q.id) ?? -1;
                      const isReview = markedForReviewSet.has(q.id);
                      const isBookmarked = bookmarkSet.has(q.id);
                      const isCurrent = overallIdx === currentQuestionIndex;
                      const ans = userAnswers[q.id];
                      const key = resolveQuestionOptionKeyV4(q);
                      const statusLabel = !ans
                        ? "unanswered"
                        : mode === "mock"
                          ? "answered"
                          : key.isDeleted
                            ? "deleted"
                            : key.isAnswerCorrect(ans)
                              ? "correct"
                              : "wrong";

                      return (
                        <button
                          key={q.id}
                          type="button"
                          aria-current={isCurrent ? "step" : undefined}
                          aria-label={`Question ${overallIdx + 1}, ${statusLabel}${isReview ? ", marked for review" : ""}${isBookmarked ? ", saved" : ""}${isCurrent ? ", current" : ""}`}
                          onClick={() => {
                            if (overallIdx >= 0) onJumpToQuestion(overallIdx);
                          }}
                          className={cn(
                            getStatusStyles(q, isCurrent),
                            "min-h-[44px] active:scale-95 touch-manipulation cursor-pointer",
                          )}
                        >
                          {overallIdx + 1}

                          {/* Badges for Review/Bookmark */}
                          {isReview && (
                            <Flag className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 text-purple-600 fill-purple-100 bg-white dark:bg-gray-800 rounded-full shadow-sm ring-1 ring-white dark:ring-gray-800" />
                          )}
                          {isBookmarked && (
                            <Bookmark className="absolute -top-1.5 -left-1.5 w-3.5 h-3.5 text-amber-500 fill-amber-500 bg-white dark:bg-gray-800 rounded-full shadow-sm ring-1 ring-white dark:ring-gray-800" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer: Finish Session / Close Map */}
        <div className="shrink-0 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 space-y-2">
          {stats.answered > 0 && (
            <button
              type="button"
              data-testid="quiz-nav-finish-btn"
              onClick={() => {
                onClose();
                onSubmitAndReview();
              }}
              className="w-full min-h-[44px] py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold flex items-center justify-center gap-2 transition-all shadow-sm active:scale-95 touch-manipulation cursor-pointer"
            >
              <CheckCircle className="w-5 h-5" aria-hidden="true" />
              <span>
                Finish Session ({stats.answered}/{stats.total})
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`w-full min-h-[44px] py-3 rounded-xl font-bold flex items-center justify-center gap-2 transition-all active:scale-95 touch-manipulation cursor-pointer ${
              stats.answered > 0
                ? "bg-slate-100 dark:bg-slate-700 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100"
                : "bg-indigo-600 hover:bg-indigo-700 text-white shadow-lg shadow-indigo-200 hover:shadow-indigo-300"
            }`}
          >
            {stats.answered === 0 && <CheckCircle className="w-5 h-5" aria-hidden="true" />}
            <span>Close Map</span>
          </button>
        </div>
    </NativeDialog>
  );
}
