import React, { useMemo } from 'react';
import { BookOpen, ChevronRight } from 'lucide-react';
import {
  SUBJECT_ICON_MAP,
  getSubjectVisualConfig,
} from '../constants/sscDashboardConfig';
import { CANONICAL_EXAMS } from '../constants/examRegistry';
import { useExamContextStore } from '@/stores/useExamContextStore';
import { useSubjectCounts } from '../hooks/useSubjectCounts';

interface SubjectStripProps {
  onSubjectClick: (subjectDbKey: string) => void;
  onViewAllClick: () => void;
}

export const SubjectStrip: React.FC<SubjectStripProps> = ({ onSubjectClick, onViewAllClick }) => {
  const activeExamId = useExamContextStore((s) => s.activeExamId);
  const activeExam = useMemo(
    () => CANONICAL_EXAMS.find((e) => e.id === activeExamId) ?? null,
    [activeExamId]
  );

  const { subjects, counts, isLoading } = useSubjectCounts(activeExam);

  return (
    <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)] dark:shadow-none p-3.5 sm:p-4.5 flex flex-col gap-3 relative z-10">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-tight">
            All Subjects
          </h2>
          {activeExam && (
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
              {activeExam.displayName} questions
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onViewAllClick}
          className="min-h-[44px] px-2 text-xs sm:text-sm font-semibold text-indigo-600 dark:text-indigo-400 inline-flex items-center gap-0.5 hover:underline cursor-pointer active:scale-95 transition-transform shrink-0 touch-manipulation"
        >
          View All <ChevronRight className="w-4 h-4 shrink-0" />
        </button>
      </div>

      {/* 2-Row Horizontal Scroll Grid — all 15+ canonical subjects */}
      <div className="grid grid-rows-2 grid-flow-col auto-cols-[calc(46vw-16px)] sm:auto-cols-[172px] lg:auto-cols-[190px] gap-2.5 overflow-x-auto pb-1 snap-x snap-mandatory no-scrollbar">
        {subjects.map((subjectKey) => {
          const subject = getSubjectVisualConfig(subjectKey);
          const Icon = SUBJECT_ICON_MAP[subject.icon] || BookOpen;
          const count = counts[subjectKey] ?? 0;

          return (
            <button
              key={subject.dbKey}
              type="button"
              onClick={() => onSubjectClick(subject.dbKey)}
              className={`group relative flex items-center gap-2.5 sm:gap-3 p-2.5 sm:p-3 text-left rounded-xl bg-white dark:bg-slate-900 shadow-2xs hover:shadow-xs border ${subject.borderClass} ${subject.hoverBorder} transition-all snap-start shrink-0 cursor-pointer active:scale-[0.98] overflow-hidden touch-manipulation`}
            >
              <div
                className={`relative z-10 w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 border ${subject.borderClass} ${subject.bgClass} ${subject.textClass} group-hover:scale-105 transition-transform`}
              >
                <Icon className="w-4 h-4 sm:w-5 sm:h-5" strokeWidth={2.2} />
              </div>
              <div className="relative z-10 flex flex-col min-w-0 flex-1">
                <span className="font-bold text-xs sm:text-sm text-slate-800 dark:text-slate-200 truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                  {subject.label}
                </span>
                {isLoading ? (
                  <span className="mt-1 h-3 w-12 rounded-full bg-slate-200 dark:bg-slate-700 animate-pulse" />
                ) : (
                  <span className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 font-medium truncate mt-0.5 tabular-nums">
                    {count > 0 ? `${count} ${count === 1 ? 'Question' : 'Qs'}` : 'Coming soon'}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
