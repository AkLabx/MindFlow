import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Trash2, Play, Clock, BookOpen, Edit2, Check, X, Save, Home, PlusCircle, CheckCircle, ArrowLeft, Mic, LayoutGrid, List } from 'lucide-react';
import { db } from '../../../lib/db';
import { supabase } from '../../../lib/supabase';
import { SavedQuiz } from '../types';
import { SavedQuizCard } from './SavedQuizCard';
import { useExamContextStore } from '@/stores/useExamContextStore';
import { CANONICAL_EXAMS, CanonicalExam } from '@/features/dashboard';
import { Target } from 'lucide-react';
import { useQuizContext } from '../context/QuizContext';
import { useSyncStore } from '../stores/useSyncStore';
import { syncService, parseCreatedAtMs } from '../../../lib/syncService';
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

/**
 * Screen for managing saved quizzes.
 *
 * Features:
 * - Lists all quizzes stored in IndexedDB.
 * - Allows resuming a quiz from where the user left off.
 * - Supports renaming saved quizzes.
 * - Allows deleting quizzes.
 * - Sorts by creation date (newest first).
 *
 * @returns {JSX.Element} The rendered Saved Quizzes screen.
 */
interface SavedQuizzesListProps {
    viewMode: 'list' | 'grid';
    setViewMode: (mode: 'list' | 'grid') => void;
    sortMethod: 'date-desc' | 'date-asc' | 'name-asc' | 'name-desc';
    setSortMethod: (method: 'date-desc' | 'date-asc' | 'name-asc' | 'name-desc') => void;
    filterMode?: 'all' | 'paused';
    hasExternalItems?: boolean;
}

const isCustomQuizInProgress = (quiz: SavedQuiz): boolean => {
    const idx = Number(quiz.state?.currentQuestionIndex ?? 0);
    const answerCount = quiz.state?.answers ? Object.keys(quiz.state.answers).length : 0;
    const rawStatus = String((quiz.state as any)?.status ?? '').toLowerCase();
    return idx > 0 || answerCount > 0 || rawStatus === 'paused' || rawStatus === 'in_progress';
};

export const SavedQuizzesList: React.FC<SavedQuizzesListProps> = ({
    viewMode,
    setViewMode,
    sortMethod,
    setSortMethod,
    filterMode = 'all',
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
        queryKey: ['saved-quizzes', user?.id],
        enabled: !!user && !isAuthTransitioning,
        staleTime: 1000 * 60 * 2,
        gcTime: 1000 * 60 * 10,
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

            const getLocalSaved = async (): Promise<SavedQuiz[]> => {
                try {
                    const localQuizzes = await db.getAllSavedQuizzes();
                    return localQuizzes
                        .filter(q => q.state?.status !== 'result' && !(q as any).deleted_at && !pendingDeletes.has(q.id))
                        .map(q => (pendingRenames.has(q.id) ? { ...q, name: pendingRenames.get(q.id)! } : q))
                        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
                } catch {
                    return [];
                }
            };

            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                return getLocalSaved();
            }

            try {
                const [localSavedList, remoteResult] = await Promise.all([
                    getLocalSaved(),
                    supabase
                        .from(DB_TABLES.QUIZ.SESSIONS)
                        .select(`id, name, created_at, mode, status, filters, state, source_quiz_id, attempt_number, question_count, ${DB_TABLES.QUIZ.SESSION_QUESTIONS}(count)`)
                        .eq('user_id', user.id)
                        .neq('status', 'result')
                        .is('deleted_at', null)
                        .order('created_at', { ascending: false }),
                ]);

                const { data, error: fetchError } = remoteResult;
                if (fetchError) throw fetchError;
                if (!data || data.length === 0) return localSavedList;

                const localById = new Map<string, SavedQuiz>();
                for (const lq of localSavedList) {
                    if (lq?.id) localById.set(lq.id, lq);
                }

                return data
                    .filter(rq => !pendingDeletes.has(rq.id))
                    .map(rq => {
                        const countObj = ((rq as any).quiz_session_questions ?? (rq as any).bridge_saved_quiz_questions)?.[0];

                        let parsedState: any = {};
                        try {
                            parsedState = typeof rq.state === 'string' ? JSON.parse(rq.state) : (rq.state || {});
                        } catch (e) {
                            console.error("Failed to parse state jsonb for quiz", rq.id, e);
                        }

                        const localMatch = localById.get(rq.id);
                        const bridgeCount = typeof countObj?.count === 'number' ? countObj.count : 0;
                        const cachedCount = Number(
                            (rq as any).question_count ??
                            parsedState?.questionCount ??
                            localMatch?.questionCount ??
                            (bridgeCount > 0 ? bridgeCount : localMatch?.questions?.length ?? 0)
                        );
                        const questionsCount = Number.isFinite(cachedCount) && cachedCount > 0 ? cachedCount : bridgeCount;
                        const questions = new Array(questionsCount).fill({});
                        const localUpdatedAt = Number((localMatch?.state as any)?.last_updated ?? 0);
                        const remoteUpdatedAt = Number(parsedState?.last_updated ?? 0);
                        const resolvedState =
                            localMatch?.state &&
                            localMatch.state.status !== 'result' &&
                            localUpdatedAt > remoteUpdatedAt
                                ? localMatch.state
                                : parsedState;

                        let parsedFilters: any = {};
                        try {
                            parsedFilters = typeof rq.filters === 'string' ? JSON.parse(rq.filters) : (rq.filters || {});
                        } catch (e) {
                            console.error("Failed to parse filters jsonb for quiz", rq.id, e);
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
                                ...resolvedState,
                                activeQuestions: questions
                            }
                        } as SavedQuiz;
                    });
            } catch (remoteErr) {
                console.error('Error fetching saved quizzes:', remoteErr);
                const localFallback = await getLocalSaved();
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
            queryClient.invalidateQueries({ queryKey: ['saved-quizzes', user?.id] });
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




    /** Resumes a selected quiz session or views results if completed. */
    const handleResume = (quiz: SavedQuiz) => {
        const returnTab = filterMode === 'paused' ? 'paused' : 'created';
        const returnState = { returnTo: `${ROUTES.QUIZ.LIBRARY}?tab=${returnTab}` };

        // Navigate based on completion status
        if (quiz.state?.status === 'result') {
            navigate(`/result/${quiz.id}`, { state: returnState });
        } else {
            // Navigate to the appropriate active session view
            if (quiz.mode === 'mock') {
                navigate(`/quiz/session/mock/${quiz.id}`, { state: returnState });
            } else {
                navigate(`/quiz/session/learning/${quiz.id}`, { state: returnState });
            }
        }
    };

    /** Prompts confirmation dialog before deleting a quiz via IndexedDB + background sync. */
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
            queryClient.setQueryData(['saved-quizzes', user?.id], (old: SavedQuiz[] = []) =>
                old.filter(q => q.id !== targetId)
            );
            queryClient.invalidateQueries({ queryKey: ['latest-paused-quiz'] });
            showToast({
                variant: navigator.onLine ? 'success' : 'offline',
                title: navigator.onLine ? 'Quiz Deleted' : 'Deleted Offline',
                message: navigator.onLine
                    ? 'Quiz removed from your library.'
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
            queryClient.setQueryData(['saved-quizzes', user?.id], (old: SavedQuiz[] = []) =>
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
                message: 'Failed to update quiz name.',
            });
        }
    };

    /** Helper to determine if the quiz is finished. */
    const isQuizFinished = (quiz: SavedQuiz) => {
        return quiz.state?.status === 'result';
    };

    /** Helper to determine if "Start" or "Resume" label should be shown. */
    const scopedQuizzes = useMemo(() => {
        if (filterMode === 'paused') {
            return quizzes.filter(isCustomQuizInProgress);
        }
        return quizzes;
    }, [quizzes, filterMode]);

    const examCounts = useMemo(() => {
        const counts: Record<string, number> = { all: scopedQuizzes.length };
        availableExams.forEach(e => { counts[e.id] = 0; });

        scopedQuizzes.forEach(quiz => {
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
    }, [scopedQuizzes, availableExams]);

    const sortedQuizzes = useMemo(() => {
        return [...scopedQuizzes].sort((a, b) => {
            switch (sortMethod) {
                case 'date-desc':
                    return b.createdAt - a.createdAt;
                case 'date-asc':
                    return a.createdAt - b.createdAt;
                case 'name-asc':
                    return (a.name || 'Untitled Quiz').localeCompare(b.name || 'Untitled Quiz');
                case 'name-desc':
                    return (b.name || 'Untitled Quiz').localeCompare(a.name || 'Untitled Quiz');
                default:
                    return 0;
            }
        });
    }, [scopedQuizzes, sortMethod]);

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
                view: 'SavedQuizzesList',
                triggerCondition: sortedQuizzes.length === 0 ? 'no_saved_quizzes' : `exam_filter_${selectedExamId}`,
            });
        }
    }, [loading, isError, sortedQuizzes.length, filteredQuizzes.length, selectedExamId]);

    const containerVariants = {
        hidden: { opacity: 0 },
        visible: {
            opacity: 1,
            transition: { staggerChildren: 0.1 }
        }
    };

    const itemVariants = {
        hidden: { opacity: 0, y: 20 },
        visible: { opacity: 1, y: 0 }
    };

    if (filterMode === 'paused' && hasExternalItems && !loading && !isError && sortedQuizzes.length === 0) {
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
                                {filterMode === 'paused' ? 'No In-Progress Quizzes' : 'No Created Quizzes'}
                            </h3>

                            <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 font-medium mb-6 sm:mb-8 max-w-sm mx-auto">
                                {filterMode === 'paused'
                                    ? 'You have no paused mock tests or custom quizzes right now. Start a practice quiz or mock series!'
                                    : "You haven't started any quizzes yet. Create a new one to begin your learning journey!"}
                            </p>

                            <button
                                type="button"
                                onClick={() => {
                                    telemetry.emit('recovery_action_clicked', {
                                        view: 'SavedQuizzesList',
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
                            label={filterMode === 'paused' ? 'In Progress Custom' : 'Created'}
                            viewMode={viewMode}
                            setViewMode={setViewMode}
                            sortMethod={sortMethod}
                            setSortMethod={setSortMethod}
                            showScoreSort={false}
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
                                        No saved quizzes for {CANONICAL_EXAMS.find(e => e.id === selectedExamId)?.displayName || 'this exam'}
                                    </h3>
                                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
                                        You have not saved any quizzes matching this target exam filter yet.
                                    </p>
                                </div>
                                <div className="flex items-center gap-3 pt-2">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            telemetry.emit('recovery_action_clicked', {
                                                view: 'SavedQuizzesList',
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
                                                view: 'SavedQuizzesList',
                                                actionChosen: 'create_filtered_quiz',
                                            });
                                            navigate(`/quiz/config?exam=${selectedExamId}`);
                                        }}
                                        className="min-h-[44px] min-w-[44px] scroll-mb-28 active:scale-95 touch-manipulation cursor-pointer px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 text-white hover:bg-indigo-700 transition-colors shadow-xs"
                                    >
                                        Create Quiz
                                    </button>
                                </div>
                            </div>
                        )}
                        <div className={`grid gap-4 sm:gap-6 z-20 ${viewMode === 'list' ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'}`}>
                        {filteredQuizzes.map((quiz, index) => (
                            <div key={quiz.id} className="cv-card-quiz">
                                <SavedQuizCard
                                    quiz={quiz}
                                    index={index}
                                    onResume={handleResume}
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
            title="Delete Quiz?"
            message={`Are you sure you want to delete "${deleteTarget?.name || 'this quiz'}"? This action cannot be undone.`}
            confirmText="Delete"
            confirmStyle="danger"
            isLoading={isDeleting}
        />
        </QueryStateHandler>
    );
};
