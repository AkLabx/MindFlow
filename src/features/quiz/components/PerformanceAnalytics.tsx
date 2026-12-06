import React, { useState } from 'react';
import { usePerformanceAnalytics } from '../hooks/usePerformanceAnalytics';
import { ErrorState } from '../../../components/ui/ErrorState/ErrorState';
import { BarChart2, TrendingUp, CheckCircle2, Target, AlertCircle, Trash2 } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../../components/Button/Button';
import { Card } from '../../../components/ui/Card';
import { ProgressBar } from '../../../components/ui/ProgressBar';
import { cn } from '../../../utils/cn';
import { SynapticLoader } from '../../../components/ui/SynapticLoader';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { resolveSafeReturnPath } from '@/hooks/useHardwareBackButton';
import { ROUTES } from '@/config/routes';
import { triggerHaptic } from '@/lib/haptics';

export const PerformanceAnalytics: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useNotificationStore();
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const { data: metrics, isLoading, isError, error, refetch, resetMutation } = usePerformanceAnalytics();

  const handleBack = () => {
    const target = resolveSafeReturnPath(location.state) ?? ROUTES.DASHBOARD;
    navigate(target, { replace: true });
  };

  const handleConfirmResetAnalytics = async () => {
    try {
      await resetMutation.mutateAsync();
      setIsResetConfirmOpen(false);
      triggerHaptic('medium');
      showToast({
        variant: 'success',
        title: 'Analytics Reset',
        message: 'Analytics reset successfully.',
      });
    } catch (err: any) {
      console.error('Failed to reset analytics:', err);
      showToast({
        variant: 'error',
        title: 'Reset Failed',
        message: err?.message || 'Failed to reset analytics. Please try again.',
      });
    }
  };

  const totalQuizzes = metrics?.total_quizzes ?? 0;
  const totalQuestionsAttempted = (metrics?.total_correct ?? 0) + (metrics?.total_incorrect ?? 0);
  const totalQuestionsSeen = metrics?.total_questions ?? 0;
  const totalCorrect = metrics?.total_correct ?? 0;
  const averageAccuracy = metrics?.average_accuracy ? Math.round(metrics.average_accuracy) : 0;
  const subjectTotals = metrics?.subject_stats ?? {};

  const resetAction =
    !isLoading && !isError && totalQuizzes > 0 ? (
      <button
        type="button"
        onClick={() => {
          triggerHaptic('light');
          setIsResetConfirmOpen(true);
        }}
        disabled={resetMutation.isPending}
        aria-label="Reset Analytics"
        title="Reset Analytics"
        className={cn(
          'min-h-[44px] min-w-[44px] flex items-center justify-center gap-2 px-3 py-2 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800/60 rounded-xl transition-all text-xs sm:text-sm font-bold active:scale-95 touch-manipulation cursor-pointer',
          resetMutation.isPending ? 'opacity-50 cursor-not-allowed' : 'hover:bg-rose-100 dark:hover:bg-rose-900/50'
        )}
      >
        {resetMutation.isPending ? (
          <div className="w-4 h-4 rounded-full border-2 border-rose-600 dark:border-rose-400 border-t-transparent animate-spin" />
        ) : (
          <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
        )}
        <span className="hidden sm:inline">
          {resetMutation.isPending ? 'Resetting...' : 'Reset Analytics'}
        </span>
      </button>
    ) : undefined;

  return (
    <div className="min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 pb-28 scroll-mb-28 overflow-x-clip transition-colors">
      <DedicatedPageHeader
        title="Performance Analytics"
        subtitle="Your detailed learning report card."
        onBack={handleBack}
        backLabel="Back to Dashboard"
        maxWidthClass="max-w-4xl"
        rightActions={resetAction}
      />

      <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-5 space-y-8 animate-fade-in">
        {isError ? (
          <ErrorState
            message={
              error instanceof Error
                ? error.message
                : 'An unexpected error occurred while loading your performance data.'
            }
            onRetry={() => refetch()}
          />
        ) : isLoading ? (
          <div className="flex justify-center items-center min-h-[50vh]">
            <SynapticLoader size="lg" />
          </div>
        ) : totalQuizzes === 0 ? (
          <div className="py-10 flex flex-col justify-center items-center text-center bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 px-6">
            <div className="w-20 h-20 bg-indigo-50 dark:bg-indigo-950/60 rounded-full flex items-center justify-center mb-5 border border-indigo-100 dark:border-indigo-900/60">
              <BarChart2 className="w-10 h-10 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            </div>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">No Data Yet</h2>
            <p className="text-slate-600 dark:text-slate-400 max-w-md mb-7 text-sm sm:text-base">
              Complete your first quiz to start seeing your performance analytics and detailed report cards.
            </p>
            <Button
              type="button"
              onClick={() => navigate(ROUTES.QUIZ.CONFIG)}
              className="min-h-[44px] px-6 bg-indigo-600 hover:bg-indigo-700 text-white active:scale-95 touch-manipulation"
            >
              Start a Quiz
            </Button>
          </div>
        ) : (
          <>
            {/* High-level KPIs */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Card className="p-4 flex flex-col items-center text-center justify-center bg-gradient-to-br from-indigo-50 to-white dark:from-slate-900 dark:to-slate-900 border-indigo-100 dark:border-indigo-900/40">
                <TrendingUp className="w-6 h-6 text-indigo-600 dark:text-indigo-400 mb-2" aria-hidden="true" />
                <span className="text-3xl font-black text-indigo-950 dark:text-indigo-200 tabular-nums">
                  {totalQuizzes}
                </span>
                <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300/90 uppercase tracking-wider mt-0.5">
                  Total Quizzes
                </span>
              </Card>
              <Card className="p-4 flex flex-col items-center text-center justify-center bg-gradient-to-br from-emerald-50 to-white dark:from-slate-900 dark:to-slate-900 border-emerald-100 dark:border-emerald-900/40">
                <Target className="w-6 h-6 text-emerald-600 dark:text-emerald-400 mb-2" aria-hidden="true" />
                <span className="text-3xl font-black text-emerald-950 dark:text-emerald-200 tabular-nums">
                  {averageAccuracy}%
                </span>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300/90 uppercase tracking-wider mt-0.5">
                  Avg Accuracy
                </span>
              </Card>
              <Card className="p-4 flex flex-col items-center text-center justify-center bg-gradient-to-br from-amber-50 to-white dark:from-slate-900 dark:to-slate-900 border-amber-100 dark:border-amber-900/40">
                <CheckCircle2 className="w-6 h-6 text-amber-600 dark:text-amber-400 mb-2" aria-hidden="true" />
                <span className="text-3xl font-black text-amber-950 dark:text-amber-200 tabular-nums">
                  {totalCorrect}
                </span>
                <span className="text-xs font-semibold text-amber-700 dark:text-amber-300/90 uppercase tracking-wider mt-0.5">
                  Total Correct
                </span>
              </Card>
              <Card className="p-4 flex flex-col items-center text-center justify-center bg-gradient-to-br from-rose-50 to-white dark:from-slate-900 dark:to-slate-900 border-rose-100 dark:border-rose-900/40">
                <AlertCircle className="w-6 h-6 text-rose-600 dark:text-rose-400 mb-2" aria-hidden="true" />
                <span className="text-3xl font-black text-rose-950 dark:text-rose-200 tabular-nums">
                  {Math.max(0, totalQuestionsSeen - totalQuestionsAttempted)}
                </span>
                <span className="text-xs font-semibold text-rose-700 dark:text-rose-300/90 uppercase tracking-wider mt-0.5">
                  Total Skipped
                </span>
              </Card>
            </div>

            {/* Subject-wise Performance */}
            <section aria-labelledby="analytics-subject-mastery">
              <h2
                id="analytics-subject-mastery"
                className="text-xl font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2"
              >
                <BarChart2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                <span>Subject Mastery</span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {Object.entries(subjectTotals).map(([subject, stats]) => {
                  const subjAccuracy =
                    stats.attempted > 0 ? Math.round((stats.correct / stats.attempted) * 100) : 0;
                  return (
                    <Card key={subject} className="p-5 dark:bg-slate-900 dark:border-slate-800">
                      <div className="flex justify-between items-center gap-2 mb-3">
                        <h3 className="font-bold text-slate-900 dark:text-white text-base sm:text-lg">
                          {subject}
                        </h3>
                        <span
                          className={cn(
                            'px-2.5 py-1 rounded-full text-xs font-bold shrink-0',
                            subjAccuracy >= 80
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                              : subjAccuracy >= 60
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                              : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                          )}
                        >
                          {subjAccuracy}% Accuracy
                        </span>
                      </div>
                      <ProgressBar
                        value={subjAccuracy}
                        variant={
                          subjAccuracy >= 80 ? 'success' : subjAccuracy >= 60 ? 'warning' : 'danger'
                        }
                        className="mb-4"
                      />

                      <div className="grid grid-cols-4 gap-2 text-center text-sm">
                        <div className="bg-slate-50 dark:bg-slate-800/80 rounded-lg p-2">
                          <div className="font-bold text-slate-900 dark:text-white tabular-nums">
                            {stats.attempted}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-semibold">
                            Attempt
                          </div>
                        </div>
                        <div className="bg-emerald-50 dark:bg-emerald-950/40 rounded-lg p-2">
                          <div className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {stats.correct}
                          </div>
                          <div className="text-[10px] text-emerald-700 dark:text-emerald-300/90 uppercase font-semibold">
                            Right
                          </div>
                        </div>
                        <div className="bg-rose-50 dark:bg-rose-950/40 rounded-lg p-2">
                          <div className="font-bold text-rose-700 dark:text-rose-400 tabular-nums">
                            {stats.incorrect}
                          </div>
                          <div className="text-[10px] text-rose-700 dark:text-rose-300/90 uppercase font-semibold">
                            Wrong
                          </div>
                        </div>
                        <div className="bg-slate-50 dark:bg-slate-800/80 rounded-lg p-2">
                          <div className="font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                            {stats.skipped}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 uppercase font-semibold">
                            Skip
                          </div>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </div>

      <ConfirmDialog
        isOpen={isResetConfirmOpen}
        onClose={() => setIsResetConfirmOpen(false)}
        onConfirm={handleConfirmResetAnalytics}
        title="Reset Analytics?"
        message="Are you sure you want to reset all analytics data? This action cannot be undone."
        confirmText="Reset Data"
        confirmStyle="danger"
        isLoading={resetMutation.isPending}
      />
    </div>
  );
};
