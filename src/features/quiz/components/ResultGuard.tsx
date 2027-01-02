import React, { useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useQuizSessionStore } from '../stores/useQuizSessionStore';
import { supabase } from '../../../lib/supabase';
import { db } from '../../../lib/db';
import { SynapticLoader } from '../../../components/ui/SynapticLoader';
import { ErrorState } from '../../../components/ui/ErrorState';
import { ArrowLeft } from 'lucide-react';
import { DB_TABLES } from '../../../config/dbTables';
import { fetchQuestionsByIds } from '../services/questionService';
import type { SavedQuiz } from '../types';

const refreshedV4ResultQuizIds = new Set<string>();

/**
 * Verifies every question in a list contains hydrated content and options
 * (rejecting `{ id }` stubs from `syncOnLogin` and `{ id, question: '', options: [] }`
 * placeholders from `QuizSessionGuard` sliding-window pagination).
 */
export function isFullyHydratedQuestionList(questions: unknown): boolean {
    if (!Array.isArray(questions) || questions.length === 0) return false;
    return questions.every((q: any) => {
        if (!q || typeof q !== 'object') return false;
        const hasId = String(q.id ?? '').trim().length > 0;
        const hasPrompt =
            String(q.question ?? '').trim().length > 0 ||
            String(q.question_hi ?? '').trim().length > 0;
        const hasOptions =
            (Array.isArray(q.options) && q.options.length > 0) ||
            (Array.isArray(q.options_hi) && q.options_hi.length > 0);
        return hasId && hasPrompt && hasOptions;
    });
}

export const ResultGuard = ({ children }: { children: React.ReactNode }) => {
    const { quizId } = useParams<{ quizId: string }>();
    const navigate = useNavigate();
    const state = useQuizSessionStore();
    const isMountedRef = useRef(true);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    // Check if we already have the state fully hydrated in memory (reject partial sliding-window stubs)
    const isAlreadyHydrated = Boolean(
        quizId &&
        state.quizId === quizId &&
        state.status === 'result' &&
        isFullyHydratedQuestionList(state.activeQuestions)
    );

    const { isLoading, isError, error, refetch } = useQuery({
        queryKey: ['quiz-result', quizId],
        queryFn: async () => {
            if (!quizId) throw new Error("Quiz ID is missing.");

            // 0ms offline-first warm cache read when complete result exists in MindFlowDB
            const localQuiz = await db.getQuiz(quizId).catch(() => undefined);
            if (
                localQuiz &&
                localQuiz.state?.status === 'result' &&
                isFullyHydratedQuestionList(localQuiz.questions)
            ) {
                if (isMountedRef.current) {
                    state.loadSavedQuiz({
                        ...localQuiz.state,
                        status: 'result',
                        activeQuestions: localQuiz.questions,
                        quizId,
                        quizName: localQuiz.name,
                        sourceQuizId: localQuiz.sourceQuizId ?? localQuiz.state?.sourceQuizId ?? null,
                        attemptNumber: localQuiz.attemptNumber ?? localQuiz.state?.attemptNumber,
                        questionCount: localQuiz.questionCount ?? localQuiz.questions.length,
                        isPaused: false,
                    });
                }

                // Non-blocking background v4 hydration for pre-v4 locally saved quiz snapshots
                const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
                if (isOnline && !refreshedV4ResultQuizIds.has(quizId)) {
                    const staleIds = localQuiz.questions
                        .filter((q) => q?.id && q.schema_version === undefined)
                        .map((q) => q.id);
                    if (staleIds.length > 0) {
                        refreshedV4ResultQuizIds.add(quizId);
                        void (async () => {
                            try {
                                const fresh = await fetchQuestionsByIds(staleIds);
                                if (!Array.isArray(fresh) || fresh.length === 0) return;
                                const freshById = new Map(fresh.map((q) => [q.id, q]));
                                const mergedQuestions = localQuiz.questions.map(
                                    (q) => freshById.get(q.id) ?? q
                                );
                                if (isMountedRef.current) {
                                    state.hydrateQuestions(fresh);
                                }
                                if (typeof db.saveQuiz === 'function') {
                                    await db.saveQuiz({
                                        ...localQuiz,
                                        questions: mergedQuestions,
                                    });
                                }
                            } catch {
                                // Non-fatal background refresh; 0ms offline snapshot remains intact
                            }
                        })();
                    }
                }
                return true;
            }

            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.user) {
                throw new Error("Please login to continue.");
            }

            const { data: quizData, error: err } = await supabase
                .from(DB_TABLES.QUIZ.SESSIONS)
                .select(`*, ${DB_TABLES.QUIZ.SESSION_QUESTIONS}(question_id, sort_order)`)
                .eq('id', quizId)
                .single();

            if (err || !quizData) {
                if (localQuiz && localQuiz.state?.status === 'result') {
                    throw new Error("This quiz result is only partially cached offline. Please reconnect to load all questions.");
                }
                console.error("Failed to fetch quiz for hydration:", err);
                throw new Error("Quiz not found or could not be loaded.");
            }

            if (quizData.user_id !== session.user.id) {
                throw new Error("You do not have permission to view this quiz.");
            }

            const parsedState = typeof quizData.state === 'string' ? JSON.parse(quizData.state) : (quizData.state || {});
            if (quizData.status === 'result') {
                parsedState.status = 'result';
            }

            if (quizData.status !== 'result') {
                 throw new Error("This quiz has not been completed yet.");
            }

            let bridgeData = (quizData as any).quiz_session_questions ?? (quizData as any).bridge_saved_quiz_questions ?? [];
            // Storage-efficient retake lookup: zero bridge rows on retake row -> read root quiz's bridge rows
            if (bridgeData.length === 0 && (quizData as any).source_quiz_id) {
                const { data: sourceBridge, error: sourceBridgeErr } = await supabase
                    .from(DB_TABLES.QUIZ.SESSION_QUESTIONS)
                    .select('question_id, sort_order')
                    .eq('quiz_id', (quizData as any).source_quiz_id)
                    .order('sort_order', { ascending: true });
                if (!sourceBridgeErr && Array.isArray(sourceBridge)) {
                    bridgeData = sourceBridge;
                }
            }
            bridgeData.sort((a: any, b: any) => a.sort_order - b.sort_order);
            const questionIds = bridgeData.map((bq: any) => bq.question_id);

            if (questionIds.length === 0) {
                 console.error("Hydration failed: bridge table returned 0 question IDs.");
                 throw new Error("Quiz is empty.");
            }

            // 100-UUID chunking avoids PostgREST URL length caps on up to 300-Q custom quizzes
            const qData: any[] = [];
            const CHUNK_SIZE = 100;
            for (let i = 0; i < questionIds.length; i += CHUNK_SIZE) {
                const chunk = questionIds.slice(i, i + CHUNK_SIZE);
                const { data: chunkData, error: qError } = await supabase
                    .from(DB_TABLES.BANK.QUESTIONS)
                    .select('*')
                    .in('id', chunk);

                if (qError) {
                    console.error("Failed to fetch study materials:", qError);
                    throw new Error("Failed to fetch quiz questions.");
                }
                if (chunkData) qData.push(...chunkData);
            }

            const questionsMap = new Map(qData.map(q => [String(q.id), q]));

            const fullQuestions: any[] = [];
            bridgeData.forEach((bq: any) => {
                const q = questionsMap.get(String(bq.question_id));
                if (q) fullQuestions.push(q);
            });

            if (fullQuestions.length === 0 || !isFullyHydratedQuestionList(fullQuestions)) {
                console.error("Hydration failed: mapped question array is empty or incomplete.");
                throw new Error("Quiz questions are missing.");
            }

            const resolvedState = {
                ...parsedState,
                status: 'result' as const,
                activeQuestions: fullQuestions,
                quizId: quizId,
                quizName: quizData.name ?? parsedState.quizName,
                sourceQuizId: (quizData as any).source_quiz_id ?? parsedState.sourceQuizId ?? null,
                attemptNumber: (quizData as any).attempt_number ?? parsedState.attemptNumber,
                questionCount: (quizData as any).question_count ?? fullQuestions.length,
                isPaused: false
            };

            // Write-through cache into MindFlowDB for instant 0ms warm & offline result views
            // (avoid duplicating `fullQuestions` inside `state.activeQuestions`)
            const { activeQuestions: _omitQuestions, ...stateWithoutQuestions } = resolvedState;
            const createdAtMs =
                typeof quizData.created_at === 'number'
                    ? quizData.created_at
                    : Date.parse(String(quizData.created_at || '')) || Date.now();
            const cachedQuiz: SavedQuiz = {
                id: quizId,
                sourceQuizId: resolvedState.sourceQuizId,
                attemptNumber: resolvedState.attemptNumber ?? 1,
                questionCount: resolvedState.questionCount,
                name: resolvedState.quizName || 'Custom Quiz',
                createdAt: createdAtMs,
                filters: quizData.filters ?? localQuiz?.filters ?? {},
                mode: (quizData.mode as SavedQuiz['mode']) ?? localQuiz?.mode ?? 'learning',
                questions: fullQuestions,
                state: { ...stateWithoutQuestions, activeQuestions: [] },
            };
            await db.saveQuiz(cachedQuiz, { skipRemotePush: true }).catch(() => {});

            // Load into Zustand Store explicitly merging ID & lineage metadata (only if still mounted)
            if (isMountedRef.current) {
                state.loadSavedQuiz(resolvedState);
            }

            return true;
        },
        enabled: !isAlreadyHydrated && !!quizId,
        retry: false
    });

    if (isError) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
                 <ErrorState
                    message={error instanceof Error ? error.message : "An unexpected error occurred."}
                    actionText="Retry or Go Back"
                    actionIcon={ArrowLeft}
                    onRetry={() => refetch().catch(() => navigate('/dashboard'))}
                />
            </div>
        );
    }

    if (!isAlreadyHydrated && isLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
                <SynapticLoader size="lg" />
                <p className="mt-4 text-gray-500">Loading quiz results...</p>
            </div>
        );
    }

    return <>{children}</>;
};
