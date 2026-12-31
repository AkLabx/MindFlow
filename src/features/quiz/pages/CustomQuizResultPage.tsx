import React, { useCallback, useMemo } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ROUTES } from '@/config/routes';
import { triggerHaptic } from '@/lib/haptics';
import { resolveSafeReturnPath } from '@/hooks/useHardwareBackButton';
import { useQuizSessionStore } from '../stores/useQuizSessionStore';
import {
    UnifiedResultHubView,
    type QuestionFilterMode,
    type ResultTabId,
    type UnifiedPeerStatItem,
} from '@/features/mock-tests/components/UnifiedResultHubView';
import type { Question } from '@/types/models';
import { computePracticeAccuracyStats } from '../utils/quizV4Adapter';

export const convertCustomQuizTimeTakenToSeconds = (
    timeTaken: Record<string, number> | undefined | null
): { secondsByQId: Record<string, number>; totalSeconds: number } => {
    const secondsByQId: Record<string, number> = {};
    let totalMs = 0;
    if (timeTaken && typeof timeTaken === 'object') {
        for (const [qId, rawMs] of Object.entries(timeTaken)) {
            const val = Number(rawMs);
            if (Number.isFinite(val) && val > 0) {
                totalMs += val;
                secondsByQId[qId] = Math.max(1, Math.round(val / 1000));
            }
        }
    }
    return {
        secondsByQId,
        totalSeconds: Math.round(totalMs / 1000),
    };
};

export const buildSelfPaceStats = (
    questions: Question[],
    answers: Record<string, string>,
    totalSeconds: number
): Record<string, UnifiedPeerStatItem> => {
    if (totalSeconds <= 0 || questions.length === 0) return {};
    const attemptedCount = questions.filter((q) => {
        const ans = answers[q.id];
        return Boolean(ans && String(ans).trim() !== '');
    }).length;
    if (attemptedCount <= 0) return {};

    const avgSec = Math.max(1, Math.round(totalSeconds / attemptedCount));
    const map: Record<string, UnifiedPeerStatItem> = {};
    for (const q of questions) {
        map[q.id] = {
            avg_time_seconds: avgSec,
            correct_percentage: null,
        };
    }
    return map;
};

export interface CustomQuizResultPageProps {
    onRestart: () => void;
    onGoHome: () => void;
}

export const CustomQuizResultPage: React.FC<CustomQuizResultPageProps> = ({
    onRestart,
    onGoHome,
}) => {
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
    const isMockMode = mode === 'mock';
    const requestedInitialTab = (location.state as { initialTab?: ResultTabId } | null)?.initialTab;
    const safeReturnTo = resolveSafeReturnPath(location.state);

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

    const handleOpenSolution = useCallback(
        (
            questionId?: string,
            overrideFilter?: QuestionFilterMode,
            overrideLanguage?: 'bilingual' | 'english' | 'hindi'
        ) => {
            triggerHaptic('light');
            navigate(ROUTES.RESULT.solution(resolvedQuizId), {
                state: {
                    initialQuestionId: questionId ?? activeQuestions[0]?.id,
                    initialFilter: overrideFilter ?? 'all',
                    ...(overrideLanguage ? { initialLanguage: overrideLanguage } : {}),
                    returnTo: ROUTES.RESULT.view(resolvedQuizId),
                    ...(safeReturnTo ? { resultReturnTo: safeReturnTo } : {}),
                },
            });
        },
        [activeQuestions, navigate, resolvedQuizId, safeReturnTo]
    );

    const modeSubtitle = isMockMode ? 'Custom Mock Mode' : 'Learning Mode';
    const displayTitle =
        quizName && quizName.trim() !== ''
            ? quizName
            : isMockMode
              ? 'Custom Mock Test'
              : 'Practice Quiz';

    return (
        <UnifiedResultHubView
            title={displayTitle}
            subtitle={modeSubtitle}
            sectionLabel={modeSubtitle}
            questions={activeQuestions}
            userAnswers={answers}
            timeSpentSecondsByQId={secondsByQId}
            totalTimeSeconds={totalSeconds}
            totalMarks={isMockMode ? activeQuestions.length : practiceStats.evaluableQuestions}
            negativeMarks={0}
            passingMarks={0}
            showLeaderboard={false}
            cutoffBadgeMode="custom_summary"
            peerStatsByQId={selfPaceStats}
            initialTab={requestedInitialTab}
            backAriaLabel="Back to Quiz History"
            onBack={() => {
                triggerHaptic('light');
                if (safeReturnTo) {
                    useQuizSessionStore.getState().goHome();
                    navigate(safeReturnTo, { replace: true });
                    return;
                }
                onGoHome();
            }}
            onReattempt={() => {
                triggerHaptic('light');
                onRestart();
            }}
            onOpenSolution={handleOpenSolution}
        />
    );
};
