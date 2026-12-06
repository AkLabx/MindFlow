import React from 'react';
import { motion } from 'framer-motion';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ShieldAlert, Clock, CheckCircle2, MessageSquare, ShieldBan, ShieldQuestion } from 'lucide-react';
import { useAuth } from '../../auth/context/AuthContext';
import { fetchMyReports } from '../../community/api/reportsApi';
import { cn } from '../../../utils/cn';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';
import { ErrorState } from '@/components/ui/ErrorState';
import { resolveSafeReturnPath } from '@/hooks/useHardwareBackButton';
import { ROUTES } from '@/config/routes';

export const MyReportsPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  const { data: reports, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['my-reports', user?.id],
    queryFn: () => fetchMyReports(user!.id),
    enabled: !!user?.id,
  });

  const handleBack = () => {
    const target = resolveSafeReturnPath(location.state) ?? ROUTES.SETTINGS.ROOT;
    navigate(target, { replace: true });
  };

  const getStatusConfig = (status: string) => {
    switch (status) {
      case 'pending':
        return {
          icon: Clock,
          label: 'Pending',
          color: 'text-amber-700 dark:text-amber-300',
          bg: 'bg-amber-100 dark:bg-amber-900/30',
          border: 'border-amber-200 dark:border-amber-800',
        };
      case 'being_reviewed':
        return {
          icon: ShieldQuestion,
          label: 'Under Review',
          color: 'text-blue-700 dark:text-blue-300',
          bg: 'bg-blue-100 dark:bg-blue-900/30',
          border: 'border-blue-200 dark:border-blue-800',
        };
      case 'resolved':
        return {
          icon: CheckCircle2,
          label: 'Resolved',
          color: 'text-emerald-700 dark:text-emerald-300',
          bg: 'bg-emerald-100 dark:bg-emerald-900/30',
          border: 'border-emerald-200 dark:border-emerald-800',
        };
      case 'ignored':
        return {
          icon: ShieldBan,
          label: 'Ignored',
          color: 'text-slate-600 dark:text-slate-300',
          bg: 'bg-slate-100 dark:bg-slate-800',
          border: 'border-slate-200 dark:border-slate-700',
        };
      default:
        return {
          icon: Clock,
          label: 'Pending',
          color: 'text-amber-700 dark:text-amber-300',
          bg: 'bg-amber-100 dark:bg-amber-900/30',
          border: 'border-amber-200 dark:border-amber-800',
        };
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 pb-28 scroll-mb-28 overflow-x-clip transition-colors">
      <DedicatedPageHeader
        title="My Reports"
        subtitle="Track the status of reports you've submitted"
        onBack={handleBack}
        backLabel="Back"
        maxWidthClass="max-w-2xl"
      />

      {/* Content */}
      <div className="px-4 sm:px-6 pt-5 max-w-2xl mx-auto space-y-4">
        {isLoading ? (
          <div className="space-y-4" aria-label="Loading reports">
            {[...Array(3)].map((_, i) => (
              <div
                key={i}
                className="animate-pulse bg-white dark:bg-slate-900 rounded-3xl p-6 h-40 border border-slate-200 dark:border-slate-800"
              />
            ))}
          </div>
        ) : isError ? (
          <ErrorState
            message={
              error instanceof Error
                ? error.message
                : 'Unable to load your reports right now. Please try again.'
            }
            onRetry={() => refetch()}
          />
        ) : !reports || reports.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center py-12 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 px-6"
          >
            <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center mx-auto mb-4">
              <ShieldAlert className="w-8 h-8 text-slate-400 dark:text-slate-500" aria-hidden="true" />
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">No Reports Yet</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 max-w-xs mx-auto">
              When you report users or content, you can track the status of those reports here.
            </p>
          </motion.div>
        ) : (
          <div className="space-y-4">
            {reports.map((report, index) => {
              const statusConfig = getStatusConfig(report.status);
              const StatusIcon = statusConfig.icon;
              // Target might not be found if deleted, but evidence_data has snapshot
              const targetName =
                report.target?.full_name ||
                report.evidence_data?.full_name ||
                report.evidence_data?.username ||
                'Unknown User';

              return (
                <motion.article
                  key={report.id}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.05 }}
                  className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm"
                >
                  <div className="flex justify-between items-start gap-3 mb-4">
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mb-1">
                        {new Date(report.created_at).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </p>
                      <h2 className="font-bold text-slate-900 dark:text-slate-100 break-words">
                        Reported: {targetName}
                      </h2>
                      <p className="text-sm font-medium text-rose-600 dark:text-rose-400 mt-1">
                        Reason: {report.reason}
                      </p>
                    </div>
                    <div
                      className={cn(
                        'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border shrink-0',
                        statusConfig.bg,
                        statusConfig.color,
                        statusConfig.border
                      )}
                    >
                      <StatusIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{statusConfig.label}</span>
                    </div>
                  </div>

                  {report.custom_note && (
                    <div className="mb-4 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-200/60 dark:border-slate-700/50">
                      <p className="text-sm text-slate-600 dark:text-slate-300 italic">
                        &ldquo;{report.custom_note}&rdquo;
                      </p>
                    </div>
                  )}

                  {report.admin_conclusion && (
                    <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                      <div className="flex items-start gap-3">
                        <div className="p-2 bg-indigo-100 dark:bg-indigo-500/20 rounded-xl mt-0.5 shrink-0">
                          <MessageSquare
                            className="w-4 h-4 text-indigo-600 dark:text-indigo-400"
                            aria-hidden="true"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-indigo-600 dark:text-indigo-400 mb-1 uppercase tracking-wider">
                            Admin Response
                          </p>
                          <p className="text-sm text-slate-700 dark:text-slate-300">
                            {report.admin_conclusion}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </motion.article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
