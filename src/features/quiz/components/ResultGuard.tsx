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

    // Check if we already have the state fully hydrated in memory
    const isAlreadyHydrated = Boolean(
        quizId &&
        state.quizId === quizId &&
        state.status === 'result' &&
        state.activeQuestions &&
        state.activeQuestions.length > 0
    );

    const { isLoading, isError, error, refetch } = useQuery({
        queryKey: ['quiz-result', quizId],
        queryFn: async () => {
            if (!quizId) throw new Error("Quiz ID is missing.");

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
                const localFallback = await db.getQuiz(quizId).catch(() => undefined);
                if (
                    localFallback &&
                    localFallback.state?.status === 'result' &&
                    Array.isArray(localFallback.questions) &&
                    localFallback.questions.length > 0
                ) {
                    if (isMountedRef.current) {
                        state.loadSavedQuiz({
                            ...localFallback.state,
                            status: 'result',
                            activeQuestions: localFallback.questions,
                            quizId,
                            quizName: localFallback.name,
                            sourceQuizId: localFallback.sourceQuizId ?? localFallback.state?.sourceQuizId ?? null,
                            attemptNumber: localFallback.attemptNumber ?? localFallback.state?.attemptNumber,
                            questionCount: localFallback.questionCount ?? localFallback.questions.length,
                            isPaused: false,
                        });
                    }
                    return true;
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

            if (fullQuestions.length === 0) {
                console.error("Hydration failed: mapped question array is empty. DB IDs might be missing from questions.");
                throw new Error("Quiz questions are missing.");
            }

            // Load into Zustand Store explicitly merging ID & lineage metadata (only if still mounted)
            if (isMountedRef.current) {
                state.loadSavedQuiz({
                    ...parsedState,
                    activeQuestions: fullQuestions,
                    quizId: quizId,
                    quizName: quizData.name ?? parsedState.quizName,
                    sourceQuizId: (quizData as any).source_quiz_id ?? parsedState.sourceQuizId ?? null,
                    attemptNumber: (quizData as any).attempt_number ?? parsedState.attemptNumber,
                    questionCount: (quizData as any).question_count ?? fullQuestions.length,
                    isPaused: false
                });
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
