import React, { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, BookOpen, RefreshCw } from 'lucide-react';
import {
  SUBJECT_ICON_MAP,
  getSubjectVisualConfig,
} from '../constants/sscDashboardConfig';
import { CANONICAL_EXAMS } from '../constants/examRegistry';
import { useExamContextStore } from '@/stores/useExamContextStore';
import { useSubjectCounts } from '../hooks/useSubjectCounts';
import { ExamScopeBar } from '../components/subject/ExamScopeBar';
import { ROUTES } from '@/config/routes';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';

export const SubjectsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeExamId = useExamContextStore((s) => s.activeExamId);
  const setActiveExam = useExamContextStore((s) => s.setActiveExam);

  const isAllExams = searchParams.get('scope') === 'all';
  const scopedExam = useMemo(
    () => (isAllExams ? null : CANONICAL_EXAMS.find((e) => e.id === activeExamId) ?? null),
    [isAllExams, activeExamId]
  );

  const { subjects, counts, isLoading, isError, isOffline, retry } = useSubjectCounts(scopedExam);

  const handleSelectAllExams = () => {
    const next = new URLSearchParams(searchParams);
    next.set('scope', 'all');
    setSearchParams(next, { replace: true });
  };

  const handleSelectExam = (examId: string) => {
    setActiveExam(examId, 'banner');
    const next = new URLSearchParams(searchParams);
    next.delete('scope');
    setSearchParams(next, { replace: true });
  };

  const handleSubjectClick = (subjectDbKey: string) => {
    const base = ROUTES.SUBJECT.view(subjectDbKey);
    navigate(isAllExams ? `${base}?scope=all` : base);
  };

  return (
    <div className="min-h-full w-full overflow-x-clip bg-gradient-to-b from-[#EEF2FF] via-[#F5F7FF] to-[#F8FAFC] dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]">
      <DedicatedPageHeader
        title="All Subjects"
        subtitle="Browse question bank by canonical subject"
        onBack={() => navigate(ROUTES.DASHBOARD)}
        backLabel="Back to Dashboard"
        maxWidthClass="max-w-5xl"
      />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-4 sm:pt-5 space-y-4 sm:space-y-5 relative z-10">
        <ExamScopeBar
          scopedExam={scopedExam}
          isAllExams={isAllExams}
          onSelectAllExams={handleSelectAllExams}
          onSelectExam={handleSelectExam}
        />

        {isError && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">
                  {isOffline ? 'You are offline' : 'Slow connection'}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Could not refresh question counts right now. Please try again.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={retry}
              className="min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold active:scale-95 transition-all shrink-0 cursor-pointer touch-manipulation"
            >
              <RefreshCw className="w-4 h-4 shrink-0" />
              Retry
            </button>
          </div>
        )}

        {/* Grid — renders all 15+ canonical subjects */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
          {subjects.map((subjectKey) => {
            const subject = getSubjectVisualConfig(subjectKey);
            const Icon = SUBJECT_ICON_MAP[subject.icon] || BookOpen;
            const count = counts[subjectKey] ?? 0;

            return (
              <button
                key={subject.dbKey}
                type="button"
                onClick={() => handleSubjectClick(subject.dbKey)}
                className="min-h-[124px] flex flex-col items-center justify-center p-4 text-center rounded-2xl bg-white dark:bg-slate-800/90 shadow-2xs border border-slate-200/80 dark:border-slate-700/60 hover:bg-slate-50 dark:hover:bg-slate-700/60 transition-all active:scale-95 touch-manipulation cursor-pointer group w-full"
              >
                <div className="flex flex-col items-center gap-2.5 w-full justify-center">
                  <div
                    className={`w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center ${subject.bgClass} ${subject.textClass} border ${subject.borderClass} group-hover:scale-105 transition-transform shrink-0`}
                  >
                    <Icon className="w-6 h-6 sm:w-7 sm:h-7" strokeWidth={2.2} />
                  </div>
                  <span className="font-bold text-sm text-slate-800 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors leading-snug">
                    {subject.label}
                  </span>
                </div>
                {isLoading ? (
                  <span className="mt-2 h-4 w-16 rounded-full bg-slate-200 dark:bg-slate-700 animate-pulse" aria-label="Loading count" />
                ) : (
                  <span className="block text-xs text-slate-500 dark:text-slate-400 font-medium mt-1.5 tabular-nums">
                    {count > 0 ? `${count} ${count === 1 ? 'Question' : 'Qs'}` : 'Coming soon'}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
