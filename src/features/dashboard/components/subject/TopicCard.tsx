import React from "react";
import { ChevronRight, ListTree, PlayCircle } from "lucide-react";
import { QuizProgressStatus } from "@/features/quiz/services/quizProgressService";
import { triggerHaptic } from "@/lib/haptics";

interface TopicCardProps {
  topic: string;
  subTopics: string[];
  counts?: Record<string, number>;
  statuses?: Record<string, QuizProgressStatus>;
  onClick: () => void;
  onSubTopicClick?: (subTopic: string, e: React.MouseEvent) => void;
}

const StatusBadge: React.FC<{ status?: QuizProgressStatus }> = ({ status }) => {
  const baseClasses =
    "inline-flex items-center justify-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wide shrink-0";

  if (!status || status === "NOT_STARTED") {
    return (
      <span className={`${baseClasses} bg-slate-100 text-slate-600 dark:bg-slate-700/70 dark:text-slate-300`}>
        <PlayCircle className="w-3 h-3 shrink-0" />
        Start
      </span>
    );
  }

  if (status === "IN_PROGRESS") {
    return (
      <span className={`${baseClasses} bg-amber-50 text-amber-700 border border-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30`}>
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
        Resume
      </span>
    );
  }

  if (status === "COMPLETED") {
    return (
      <span className={`${baseClasses} bg-emerald-50 text-emerald-700 border border-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30`}>
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
        Completed
      </span>
    );
  }

  return null;
};

export const TopicCard: React.FC<TopicCardProps> = ({
  topic,
  subTopics,
  counts,
  statuses,
  onClick,
  onSubTopicClick,
}) => {
  return (
    <div className="flex flex-col gap-2.5 w-full mb-2 select-none">
      <button
        type="button"
        className="flex items-center justify-between w-full min-h-[48px] px-2 py-1.5 -mx-2 rounded-xl cursor-pointer hover:bg-slate-200/50 dark:hover:bg-slate-800/50 active:bg-slate-200/80 dark:active:bg-slate-800/80 active:scale-[0.99] transition-all text-left touch-manipulation group"
        onClick={() => {
          triggerHaptic("light");
          onClick();
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-200/60 dark:border-blue-800/40 group-active:scale-95 transition-transform">
            <ListTree className="w-4 h-4" />
          </div>
          <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight truncate">
            {topic}
          </h3>
        </div>
        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-blue-400 shrink-0 ml-2 transition-colors" />
      </button>

      {subTopics.length > 0 && (
        <div className="flex flex-col gap-2">
          {subTopics.map((sub) => {
            const hasCount = counts && counts[sub] !== undefined;
            const countVal = hasCount ? counts[sub] : null;
            const status = statuses?.[sub];

            return (
              <button
                key={sub}
                type="button"
                onClick={(e) => {
                  triggerHaptic("light");
                  onSubTopicClick?.(sub, e);
                }}
                className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white dark:bg-slate-800/90 shadow-2xs border border-slate-200/80 dark:border-slate-700/60 hover:bg-slate-50 dark:hover:bg-slate-700/60 active:scale-[0.98] transition-all text-left min-h-[60px] cursor-pointer select-none touch-manipulation group"
              >
                <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                  <span className="text-[15px] font-semibold leading-snug text-slate-900 dark:text-slate-100 break-words">
                    {sub}
                  </span>

                  <div className="flex items-center flex-wrap gap-2">
                    {!hasCount ? (
                      <span className="h-4 w-14 rounded-full bg-slate-200 dark:bg-slate-700 animate-pulse" />
                    ) : (
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                        {countVal && countVal > 0
                          ? `${countVal} ${countVal === 1 ? "Question" : "Qs"}`
                          : "Coming soon"}
                      </span>
                    )}

                    {hasCount && countVal !== null && countVal > 0 && (
                      <>
                        <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">
                          •
                        </span>
                        <StatusBadge status={status} />
                      </>
                    )}
                  </div>
                </div>

                <ChevronRight className="w-5 h-5 text-slate-400 group-active:translate-x-0.5 transition-transform shrink-0" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
