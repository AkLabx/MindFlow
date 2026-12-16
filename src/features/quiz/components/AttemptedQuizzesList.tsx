import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, PlusCircle, CheckCircle, ArrowLeft, BarChart2, LayoutGrid, List } from 'lucide-react';
import { db } from '../../../lib/db';
import { supabase } from '../../../lib/supabase';
import { SavedQuiz } from '../types';
import { AttemptedQuizCard } from './AttemptedQuizCard';
import { useExamContextStore } from '@/stores/useExamContextStore';
import { CANONICAL_EXAMS, CanonicalExam } from '@/features/dashboard';
import { Target } from 'lucide-react';
import { useQuizContext } from '../context/QuizContext';
import { syncService, parseCreatedAtMs } from '../../../lib/syncService';
import { useSyncStore } from '../stores/useSyncStore';
import { SynapticLoader } from '../../../components/ui/SynapticLoader';
import { motion } from 'framer-motion';
import { QuizLibraryToolbar } from './QuizLibraryToolbar';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../auth/context/AuthContext';
import { ErrorState, QueryStateHandler } from '../../../components/ui/ErrorState';
import { QuizLibrarySkeleton } from './QuizLibrarySkeleton';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useNotification } from '@/stores/useNotificationStore';
import { telemetry } from '@/lib/telemetry';
import { DB_TABLES } from '@/config/dbTables';
import { ROUTES } from '@/config/routes';
import { quizCreationService } from '../services/quizCreationService';

/**
 * Screen for managing attempted (completed) quizzes.
 *
 * Features:
 * - Lists all quizzes stored in IndexedDB that have been completed.
 * - Allows viewing results of a completed quiz.
 * - Supports renaming completed quizzes.
 * - Allows deleting quizzes.
 * - Sorts by creation date, name, or score.
 *
 * @returns {JSX.Element} The rendered Attempted Quizzes screen.
 */
interface AttemptedQuizzesListProps {
    viewMode: 'list' | 'grid';
    setViewMode: (mode: 'list' | 'grid') => void;
    sortMethod: 'date-desc' | 'date-asc' | 'name-asc' | 'name-desc' | 'score-desc' | 'score-asc';
    setSortMethod: (method: 'date-desc' | 'date-asc' | 'name-asc' | 'name-desc' | 'score-desc' | 'score-asc') => void;
    hasExternalItems?: boolean;
}

export const AttemptedQuizzesList: React.FC<AttemptedQuizzesListProps> = ({
    viewMode,
    setViewMode,
    sortMethod,
    setSortMethod,
    hasExternalItems = false,
}) => {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const { user, isAuthTransitioning } = useAuth();
    const activeExamId = useExamContextStore((s) => s.activeExamId);
    const pinnedExamIds = useExamContextStore((s) => s.pinnedExamIds);
    const [selectedExamId, setSelectedExamId] = useState<string>('all');

    const availableExams = useMemo(() => {
        return pinnedExamIds
            .map(id => CANONICAL_EXAMS.find(e => e.id === id))
            .filter((e): e is CanonicalExam => Boolean(e));
    }, [pinnedExamIds]);

    
    const { showToast } = useNotification();
    const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);

    const { data: quizzes = [], isLoading: loading, isError, error, refetch } = useQuery({
        queryKey: ['attempted-quizzes', user?.id],
        enabled: !!user && !isAuthTransitioning,
        staleTime: 1000 * 60 * 5,
        gcTime: 1000 * 60 * 15,
        queryFn: async () => {
            if (!user?.id) return [];

            const queue = useSyncStore.getState().queue;
            const pendingDeletes = new Set<string>(
                queue.filter(e => e.type === 'quiz_deleted').map(e => e.payload?.quizId)
            );
            const pendingRenames = new Map<string, string>();
            queue
                .filter(e => e.type === 'quiz_renamed')
                .forEach(e => {
                    if (e.payload?.quizId && e.payload?.name) {
                        pendingRenames.set(e.payload.quizId, e.payload.name);
                    }
                });

            const getLocalAttempted = async (): Promise<SavedQuiz[]> => {
                try {
                    const localQuizzes = await db.getAllSavedQuizzes();
                    return localQuizzes
                        .filter(q => q.state?.status === 'result' && !(q as any).deleted_at && !pendingDeletes.has(q.id))
                        .map(q => (pendingRenames.has(q.id) ? { ...q, name: pendingRenames.get(q.id)! } : q))
                        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
                } catch {
                    return [];
                }
            };

            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                return getLocalAttempted();
            }

            try {
                const { data, error: fetchError } = await supabase
                    .from(DB_TABLES.QUIZ.SESSIONS)
                    .select(`id, name, created_at, mode, status, filters, state, source_quiz_id, attempt_number, question_count, ${DB_TABLES.QUIZ.SESSION_QUESTIONS}(count)`)
                    .eq('user_id', user.id)
                    .eq('status', 'result')
                    .is('deleted_at', null)
                    .order('created_at', { ascending: false });

                if (fetchError) throw fetchError;
                if (!data || data.length === 0) return [];

                return data
                    .filter(rq => !pendingDeletes.has(rq.id))
                    .map(rq => {
                        const countObj = ((rq as any).quiz_session_questions ?? (rq as any).bridge_saved_quiz_questions)?.[0];

                        let parsedState: any = {};
                        try {
                            parsedState = typeof rq.state === 'string' ? JSON.parse(rq.state) : (rq.state || {});
                        } catch (e) {
                            console.error("Failed to parse state jsonb for attempted quiz", rq.id, e);
                        }

                        const bridgeCount = typeof countObj?.count === 'number' ? countObj.count : 0;
                        const cachedCount = Number(
                            (rq as any).question_count ??
                            parsedState?.questionCount ??
                            bridgeCount
                        );
                        const questionsCount = Number.isFinite(cachedCount) && cachedCount > 0 ? cachedCount : bridgeCount;
                        const questions = new Array(questionsCount).fill({});

                        let parsedFilters: any = {};
                        try {
                            parsedFilters = typeof rq.filters === 'string' ? JSON.parse(rq.filters) : (rq.filters || {});
                        } catch (e) {
                            console.error("Failed to parse filters jsonb for attempted quiz", rq.id, e);
                        }

                        return {
                            id: rq.id,
                            sourceQuizId: (rq as any).source_quiz_id ?? null,
                            attemptNumber: (rq as any).attempt_number ?? 1,
                            questionCount: questionsCount,
                            name: pendingRenames.get(rq.id) ?? rq.name,
                            createdAt: parseCreatedAtMs(rq.created_at),
                            filters: parsedFilters,
                            mode: rq.mode,
                            questions: questions,
                            state: {
                                ...parsedState,
                                activeQuestions: questions
                            }
                        } as SavedQuiz;
                    });
            } catch (remoteErr) {
                console.error('Error fetching attempted quizzes:', remoteErr);
                const localFallback = await getLocalAttempted();
                if (localFallback.length > 0 || (typeof navigator !== 'undefined' && !navigator.onLine)) {
                    return localFallback;
                }
                throw remoteErr;
            }
        }
    });
    const [isSyncing, setIsSyncing] = useState(syncService.getIsSyncing());

    useEffect(() => {
        const handleSyncStart = () => {
            setIsSyncing(true);
        };

        const handleSyncComplete = () => {
            queryClient.invalidateQueries({ queryKey: ['attempted-quizzes', user?.id] });
            setIsSyncing(false);
        };

        window.addEventListener('mindflow-sync-start', handleSyncStart);
        window.addEventListener('mindflow-sync-complete', handleSyncComplete);

        if (syncService.getIsSyncing()) {
            setIsSyncing(true);
        }

        return () => {
            window.removeEventListener('mindflow-sync-start', handleSyncStart);
            window.removeEventListener('mindflow-sync-complete', handleSyncComplete);
        };
    }, [user?.id, queryClient]);




    /** Views results for completed quiz. */
    const handleViewResults = (quiz: SavedQuiz) => {
        navigate(`/result/${quiz.id}`, {
            state: { returnTo: `${ROUTES.QUIZ.LIBRARY}?tab=attempted` },
        });
    };

    /** Launches a storage-efficient lightweight retake of a completed custom quiz. */
    const handleRetake = async (quiz: SavedQuiz) => {
        const result = await quizCreationService.retakeQuiz({
            originalQuizId: quiz.id,
            fallbackQuiz: quiz,
        });
        if (result.error || !result.quizId) {
            showToast({
                variant: 'error',
                title: 'Retake Failed',
                message: result.error || 'Could not start retake session.',
            });
            return;
        }
        const targetMode = result.mode === 'mock' ? 'mock' : 'learning';
        navigate(`/quiz/session/${targetMode}/${result.quizId}`, {
            state: { returnTo: `${ROUTES.QUIZ.LIBRARY}?tab=attempted` },
        });
    };

    /** Prompts confirmation dialog before deleting an attempted quiz via IndexedDB + background sync. */
    const handleDelete = (id: string, e: React.MouseEvent) => {
        e?.stopPropagation?.();
        const quiz = quizzes.find(q => q.id === id);
        setDeleteTarget({
            id,
            name: quiz?.name || 'Untitled Quiz',
        });
    };

    const confirmDelete = async () => {
        if (!deleteTarget) return;
        const targetId = deleteTarget.id;
        setIsDeleting(true);
        try {
            await db.deleteQuiz(targetId);
            queryClient.setQueryData(['attempted-quizzes', user?.id], (old: SavedQuiz[] = []) =>
                old.filter(q => q.id !== targetId)
            );
            showToast({
                variant: navigator.onLine ? 'success' : 'offline',
                title: navigator.onLine ? 'Quiz Deleted' : 'Deleted Offline',
                message: navigator.onLine
                    ? 'Attempted quiz removed from your history.'
                    : 'Quiz removed locally and queued to sync when online.',
            });
            setDeleteTarget(null);
        } catch (error) {
            console.error("Failed to delete quiz:", error);
            showToast({
                variant: 'error',
                title: 'Delete Failed',
                message: 'Could not delete quiz. Please try again.',
            });
        } finally {
            setIsDeleting(false);
        }
    };

    const saveEditCard = async (id: string, newName: string) => {
        const trimmed = newName.trim();
        if (!trimmed) return;
        try {
            await db.updateQuizName(id, trimmed);
            queryClient.setQueryData(['attempted-quizzes', user?.id], (old: SavedQuiz[] = []) =>
                old.map(q => q.id === id ? { ...q, name: trimmed } : q)
            );
            showToast({
                variant: navigator.onLine ? 'success' : 'offline',
                message: navigator.onLine
                    ? 'Quiz renamed successfully.'
                    : 'Renamed locally and queued to sync when online.',
            });
        } catch (error) {
            console.error("Failed to update quiz name:", error);
            showToast({
                variant: 'error',
                message: 'Failed to rename quiz.',
            });
        }
    };

    const examCounts = useMemo(() => {
        const counts: Record<string, number> = { all: quizzes.length };
        availableExams.forEach(e => { counts[e.id] = 0; });

        quizzes.forEach(quiz => {
            const examFilters = (quiz.filters as any)?.examName || (quiz.state as any)?.filters?.examName;
            if (!examFilters || examFilters.length === 0) return;
            for (const exam of availableExams) {
                if (exam.dbExamNames.some(name => examFilters.includes(name))) {
                    counts[exam.id] = (counts[exam.id] || 0) + 1;
                    break;
                }
            }
        });
        return counts;
    }, [quizzes, availableExams]);

    const sortedQuizzes = useMemo(() => {
        return [...quizzes].sort((a, b) => {
            switch (sortMethod) {
                case 'date-desc':
                    return b.createdAt - a.createdAt;
                case 'date-asc':
                    return a.createdAt - b.createdAt;
                case 'name-asc':
                    return (a.name || 'Untitled Quiz').localeCompare(b.name || 'Untitled Quiz');
                case 'name-desc':
                    return (b.name || 'Untitled Quiz').localeCompare(a.name || 'Untitled Quiz');
                case 'score-desc':
                    return ((b.state?.score || 0) / (b.questions?.length || 1)) - ((a.state?.score || 0) / (a.questions?.length || 1));
                case 'score-asc':
                    return ((a.state?.score || 0) / (a.questions?.length || 1)) - ((b.state?.score || 0) / (b.questions?.length || 1));
                default:
                    return 0;
            }
        });
    }, [quizzes, sortMethod]);

    const filteredQuizzes = useMemo(() => {
        if (selectedExamId === 'all') return sortedQuizzes;
        const targetExam = CANONICAL_EXAMS.find(e => e.id === selectedExamId);
        if (!targetExam) return sortedQuizzes;

        return sortedQuizzes.filter(quiz => {
            const examFilters = (quiz.filters as any)?.examName || (quiz.state as any)?.filters?.examName;
            if (!examFilters || examFilters.length === 0) return false;
            return targetExam.dbExamNames.some(name => examFilters.includes(name));
        });
    }, [sortedQuizzes, selectedExamId]);

    useEffect(() => {
        if (!loading && !isError && (sortedQuizzes.length === 0 || filteredQuizzes.length === 0)) {
            telemetry.emit('empty_state_seen', {
                view: 'AttemptedQuizzesList',
                triggerCondition: sortedQuizzes.length === 0 ? 'no_attempted_quizzes' : `exam_filter_${selectedExamId}`,
            });
        }
    }, [loading, isError, sortedQuizzes.length, filteredQuizzes.length, selectedExamId]);

    const containerVariants = {
        hidden: { opacity: 0 },
        visible: {
            opacity: 1,
            transition: { staggerChildren: 0.05 }
        }
    };

    if (hasExternalItems && !loading && !isError && sortedQuizzes.length === 0) {
        return null;
    }

    return (
        <QueryStateHandler
            isLoading={loading || (isSyncing && quizzes.length === 0)}
            isError={isError}
            error={error}
            onRetry={refetch}
            loadingComponent={<QuizLibrarySkeleton viewMode={viewMode} />}
        >
        <div className="w-full h-full animate-fade-in pb-8">
            {sortedQuizzes.length === 0 ? (
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="relative group p-[1px] rounded-3xl overflow-hidden max-w-lg mx-auto mt-6 sm:mt-12"
                    >
                        {/* Glow Background Layer */}
                        <div className="absolute inset-0 bg-white/40 dark:bg-slate-900/40 backdrop-blur-xl transition-colors duration-300 z-0" />
                        <div className="absolute inset-0 bg-gradient-to-br from-white/60 to-white/10 dark:from-white/10 dark:to-transparent z-0" />

                        {/* Interactive Inner Shadow / Border */}
                        <div className="absolute inset-0 rounded-3xl border border-white/60 dark:border-white/10 shadow-[0_8px_32px_0_rgba(31,38,135,0.07)] dark:shadow-[0_8px_32px_0_rgba(0,0,0,0.3)] z-10 transition-all duration-300 group-hover:border-indigo-300 dark:group-hover:border-indigo-500" />

                        {/* Centered Subtle Glow */}
                        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[150%] h-[150%] rounded-full blur-[80px] opacity-40 group-hover:opacity-60 transition-opacity duration-500 z-0 bg-indigo-500/20" />

                        <div className="relative z-20 text-center py-8 px-4 sm:py-16 sm:px-6">
                            <div className="w-14 h-14 sm:w-20 sm:h-20 mx-auto mb-4 sm:mb-6 rounded-2xl bg-indigo-50 dark:bg-indigo-900/30 flex items-center justify-center border border-indigo-100 dark:border-indigo-800/50 shadow-inner">
                                <BookOpen className="w-7 h-7 sm:w-10 sm:h-10 text-indigo-400 dark:text-indigo-500 drop-shadow-sm" />
                            </div>

                            <h3 className="text-xl sm:text-2xl font-black bg-clip-text text-transparent bg-gradient-to-r from-slate-900 to-slate-700 dark:from-white dark:to-slate-300 mb-2 sm:mb-3 drop-shadow-sm">
                                No Attempted Quizzes
                            </h3>

                            <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 font-medium mb-6 sm:mb-8 max-w-sm mx-auto">
                                You haven't finished any quizzes yet. Complete a quiz to see your results here!
                            </p>

                            <button
                                type="button"
                                onClick={() => {
                                    telemetry.emit('recovery_action_clicked', {
                                        view: 'AttemptedQuizzesList',
                                        actionChosen: 'create_new_quiz',
                                    });
                                    navigate('/quiz/config');
                                }}
                                className="min-h-[44px] min-w-[44px] scroll-mb-28 active:scale-95 touch-manipulation cursor-pointer relative group/btn overflow-hidden px-8 py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 border border-indigo-500 dark:border-indigo-400 shadow-lg hover:shadow-xl hover:shadow-indigo-500/30 transition-all duration-300 inline-flex items-center justify-center gap-3 mx-auto"
                            >
                                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent translate-x-[-100%] group-hover/btn:translate-x-[100%] transition-transform duration-700" />

                                <motion.div whileHover={{ scale: 1.2, rotate: 90 }} transition={{ type: "spring", stiffness: 200 }}><PlusCircle className="w-5 h-5 text-indigo-50" /></motion.div>
                                <span className="font-bold text-white tracking-wide">
                                    Create New Quiz
                                </span>
                            </button>
                        </div>
                    </motion.div>
                ) : (
                    <motion.div
                        variants={containerVariants}
                        initial="hidden"
                        animate="visible"
                        className="flex flex-col gap-6"
                    >
                        <QuizLibraryToolbar
                            count={filteredQuizzes.length}
                            label="Completed Custom"
                            viewMode={viewMode}
                            setViewMode={setViewMode}
                            sortMethod={sortMethod}
                            setSortMethod={setSortMethod}
                            showScoreSort={true}
                            selectedExamId={selectedExamId}
                            onSelectExamId={setSelectedExamId}
                            availableExams={availableExams}
                            examCounts={examCounts}
                        />
                        {filteredQuizzes.length === 0 && (
                            <div className="flex flex-col items-center justify-center p-8 bg-white/60 dark:bg-slate-800/60 rounded-3xl border border-indigo-100 dark:border-slate-700 text-center space-y-4 my-4">
                                <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                                    <BookOpen className="w-6 h-6" />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                                        No attempted quizzes for {CANONICAL_EXAMS.find(e => e.id === selectedExamId)?.displayName || 'this exam'}
                                    </h3>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
                                        You have not finished any quizzes matching this target exam filter yet.
                                    </p>
                                </div>
                                <div className="flex items-center gap-3 pt-2">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            telemetry.emit('recovery_action_clicked', {
                                                view: 'AttemptedQuizzesList',
                                                actionChosen: 'reset_exam_filter',
                                            });
                                            setSelectedExamId('all');
                                        }}
                                        className="min-h-[44px] min-w-[44px] scroll-mb-28 active:scale-95 touch-manipulation cursor-pointer px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-200 transition-colors"
                                    >
                                        View All Quizzes
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            telemetry.emit('recovery_action_clicked', {
                                                view: 'AttemptedQuizzesList',
                                                actionChosen: 'start_filtered_quiz',
                                            });
                                            navigate(`/quiz/config?exam=${selectedExamId}`);
                                        }}
                                        className="min-h-[44px] min-w-[44px] scroll-mb-28 active:scale-95 touch-manipulation cursor-pointer px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors shadow-xs"
                                    >
                                        Start Quiz
                                    </button>
                                </div>
                            </div>
                        )}

                        <div className={`grid gap-4 sm:gap-6 z-20 ${viewMode === 'list' ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'}`}>
                        {filteredQuizzes.map((quiz, index) => (
                            <div key={quiz.id} className="cv-card-quiz">
                                <AttemptedQuizCard
                                    quiz={quiz}
                                    index={index}
                                    onViewResults={handleViewResults}
                                    onRetake={handleRetake}
                                    onDelete={handleDelete}
                                    onEditName={(id, newName) => {
                                        saveEditCard(id, newName);
                                    }}
                                />
                            </div>
                        ))}
                        </div>
                    </motion.div>
                )}
        </div>
        <ConfirmDialog
            isOpen={Boolean(deleteTarget)}
            onClose={() => !isDeleting && setDeleteTarget(null)}
            onConfirm={confirmDelete}
            title="Delete Attempted Quiz?"
            message={`Are you sure you want to delete "${deleteTarget?.name || 'this quiz'}"? Your saved results will be removed.`}
            confirmText="Delete"
            confirmStyle="danger"
            isLoading={isDeleting}
        />
        </QueryStateHandler>
    );
};
