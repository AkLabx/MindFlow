import React from 'react';
import { BarChart3 } from 'lucide-react';
import { useExamReadiness } from '../../ai/hooks/useExamReadiness';

interface UserProgressCardProps {
  averageScore: number;
  quizzesCompleted: number;
  correctAnswers: number;
  totalTimeSpentFormatted: string;
  onDetailsClick: () => void;
}

export const UserProgressCard: React.FC<UserProgressCardProps> = ({
  averageScore,
  quizzesCompleted,
  correctAnswers,
  totalTimeSpentFormatted,
  onDetailsClick,
}) => {
  const { readinessScore, activeExam } = useExamReadiness();
  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (averageScore / 100) * circumference;
  const isHighAccuracy = averageScore >= 75;

  const goalQuizzes = 3;
  const progressPct = quizzesCompleted === 0 ? 0 : Math.min(100, Math.round((quizzesCompleted / goalQuizzes) * 100));

  return (
    <button
      type="button"
      onClick={onDetailsClick}
      aria-label="Open Your Progress lifetime analytics"
      data-testid="dashboard-user-progress-card"
      className="group relative w-full text-left bg-white dark:bg-slate-900 rounded-2xl p-3.5 sm:p-4.5 border border-indigo-200/90 dark:border-indigo-800/60 shadow-xs hover:shadow-md hover:border-indigo-400 dark:hover:border-indigo-600 flex flex-col justify-between cursor-pointer transition-all h-full min-h-[168px] active:scale-[0.98] touch-manipulation overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
      <div
        className="absolute inset-0 rounded-2xl bg-gradient-to-br from-indigo-500/10 via-blue-500/5 to-transparent pointer-events-none opacity-80"
      />
      <div className="relative z-10 w-full flex items-center justify-between mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">Your Progress</h3>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/80 shrink-0">
            {activeExam.shortCode} {readinessScore > 0 ? `${readinessScore}% Ready` : 'Foundational'}
          </span>
        </div>
        <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 flex items-center gap-1 group-hover:underline shrink-0">
          Analytics <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      </div>

      <div className="relative z-10 w-full flex items-center gap-4 mt-auto">
        <div className="relative w-16 h-16 sm:w-20 sm:h-20 shrink-0">
          <svg className="w-full h-full -rotate-90 transform" viewBox="0 0 80 80" aria-hidden="true">
            <circle
              cx="40"
              cy="40"
              r={radius}
              stroke="currentColor"
              strokeWidth="6"
              fill="transparent"
              className="text-slate-100 dark:text-slate-800"
            />
            <circle
              cx="40"
              cy="40"
              r={radius}
              stroke="currentColor"
              strokeWidth="6"
              fill="transparent"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              className={`transition-all duration-1000 ease-out ${
                isHighAccuracy ? 'text-emerald-500' : 'text-indigo-600 dark:text-indigo-500'
              }`}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-none tabular-nums">
              {averageScore}%
            </span>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-0.5">
              Accuracy
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 flex-1 min-w-0">
          <div>
            <div className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-none tabular-nums">
              {correctAnswers > 0 ? `${correctAnswers} Qs` : `${quizzesCompleted} Quizzes`}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-1">
              {correctAnswers > 0 ? 'Correct Answers' : 'Quizzes Completed'}
            </div>
          </div>
          <div>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-medium">
              <span>Goal ({quizzesCompleted}/{goalQuizzes})</span>
              <span className="font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">{totalTimeSpentFormatted}</span>
            </div>
            <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden mt-1.5">
              <div
                className="h-full bg-gradient-to-r from-indigo-500 to-violet-600 rounded-full transition-all duration-700"
                style={{ width: `${Math.max(progressPct, 4)}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </button>
  );
};
