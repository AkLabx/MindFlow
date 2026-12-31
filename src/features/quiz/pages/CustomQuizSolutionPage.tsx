import React, { useCallback, useMemo } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ROUTES } from '@/config/routes';
import type { Question } from '@/types/models';
import { useQuizSessionStore } from '../stores/useQuizSessionStore';
import {
    UnifiedSolutionViewerView,
    type SolutionFilterMode,
    type SolutionLanguageMode,
} from '@/features/mock-tests/components/UnifiedSolutionViewerView';
import {
    buildSelfPaceStats,
    convertCustomQuizTimeTakenToSeconds,
} from './CustomQuizResultPage';
import { computePracticeAccuracyStats } from '../utils/quizV4Adapter';

export const CustomQuizSolutionPage: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { quizId: paramQuizId } = useParams<{ quizId: string }>();

    const activeQuestions = useQuizSessionStore((s) => s.activeQuestions);
    const answers = useQuizSessionStore((s) => s.answers);
    const timeTaken = useQuizSessionStore((s) => s.timeTaken);
    const quizName = useQuizSessionStore((s) => s.quizName);
    const storeQuizId = useQuizSessionStore((s) => s.quizId);
    const mode = useQuizSessionStore((s) => s.mode);

    const resolvedQuizId = paramQuizId || storeQuizId || 'custom-quiz';
    const routeState = (location.state ?? null) as {
        initialQuestionId?: string;
        initialFilter?: SolutionFilterMode;
        initialLanguage?: SolutionLanguageMode;
        returnTo?: string;
        resultReturnTo?: string;
    } | null;

    const { secondsByQId, totalSeconds } = useMemo(
        () => convertCustomQuizTimeTakenToSeconds(timeTaken),
        [timeTaken]
    );

    const selfPaceStats = useMemo(
        () => buildSelfPaceStats(activeQuestions, answers, totalSeconds),
        [activeQuestions, answers, totalSeconds]
    );
    const practiceStats = useMemo(
        () => computePracticeAccuracyStats(activeQuestions, answers),
        [activeQuestions, answers]
    );
    const isMockMode = mode === 'mock';

    const handleBack = useCallback(() => {
        const preservedResultReturnTo =
            typeof routeState?.resultReturnTo === 'string' &&
            routeState.resultReturnTo.startsWith('/') &&
            !routeState.resultReturnTo.startsWith('//')
                ? routeState.resultReturnTo
                : undefined;
        const backState = {
            initialTab: 'solutions' as const,
            ...(preservedResultReturnTo ? { returnTo: preservedResultReturnTo } : {}),
        };
        if (
            routeState?.returnTo &&
            typeof routeState.returnTo === 'string' &&
            routeState.returnTo.startsWith('/') &&
            !routeState.returnTo.startsWith('//')
        ) {
            navigate(routeState.returnTo, { state: backState });
            return;
        }
        navigate(ROUTES.RESULT.view(resolvedQuizId), {
            state: backState,
        });
    }, [navigate, resolvedQuizId, routeState?.resultReturnTo, routeState?.returnTo]);

    const handleQuestionUpdated = useCallback((updatedQuestion: Question) => {
        useQuizSessionStore.getState().hydrateQuestions([updatedQuestion]);
    }, []);

    const fallbackTitle = mode === 'mock' ? 'Custom Mock Solutions' : 'Practice Solutions';

    return (
        <UnifiedSolutionViewerView
            sessionKey={resolvedQuizId}
            title={quizName && quizName.trim() !== '' ? quizName : fallbackTitle}
            questions={activeQuestions}
            userAnswers={answers}
            timeSpentSecondsByQId={secondsByQId}
            totalMarks={isMockMode ? activeQuestions.length : practiceStats.evaluableQuestions}
            negativeMarks={0}
            passingMarks={0}
            peerStatsByQId={selfPaceStats}
            showPeerStats={false}
            testId={null}
            attemptId={resolvedQuizId}
            initialQuestionId={routeState?.initialQuestionId}
            initialFilter={routeState?.initialFilter}
            initialLanguage={routeState?.initialLanguage}
            onBack={handleBack}
            onQuestionUpdated={handleQuestionUpdated}
        />
    );
};
