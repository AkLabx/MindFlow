import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Question } from '../types';
import { APP_CONFIG } from '../../../constants/config';
import { useMockSessionTimer } from '../hooks/useMockSessionTimer';
import { useAuth } from '@/features/auth';
import { getUserDisplayName } from '@/utils/user';
import { useSettingsStore } from '../../../stores/useSettingsStore';
import { useQuizSounds } from '../hooks/useQuizSounds';
import { triggerHaptic } from '@/lib/haptics';
import { SynapticLoader } from '../../../components/ui/SynapticLoader';
import { BpscDefaultExamShell } from '@/features/mock-tests/components/cbt/BpscDefaultExamShell';
import {
    buildCbtSections,
    type LanguageViewMode,
    type PaletteFilterMode,
} from '@/features/mock-tests/components/cbt/types';
import {
    resolveQuestionPaletteStatus,
    type PreparedMockActiveAttemptState,
} from '@/features/mock-tests/api/mockTestsApi';
import { AdminQuestionSortControl } from '../components/AdminQuestionSortControl';
import {
    DEFAULT_ADMIN_SORT_CONFIG,
    sortQuestionsLocally,
    type AdminQuestionSortConfig,
} from '../utils/questionSortUtils';
import { useQuizSessionStore } from '../stores/useQuizSessionStore';
import { fetchQuestionsByIds } from '../services/questionService';
import { hasAnySwitchableHindiContent } from '../utils/questionLanguagePolicy';
import { resolveQuestionOptionKeyV4 } from '../utils/quizV4Adapter';

interface MockSessionProps {
    questions: Question[];
    quizName?: string;
    initialTime?: number;
    onPause?: (timeLeft: number) => void | Promise<void>;
    onComplete: (results: {
        answers: Record<string, string>;
        timeTaken: Record<string, number>;
        score: number;
        bookmarks: string[];
    }) => void;
}

const formatMockCountdown = (totalSeconds: number): string => {
    const safe = Math.max(0, Math.floor(totalSeconds));
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = safe % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
    return `${pad(mins)}:${pad(secs)}`;
};

export const MockSession: React.FC<MockSessionProps> = ({
    questions,
    quizName,
    initialTime,
    onPause,
    onComplete,
}) => {
    const { user, profile, isAdmin } = useAuth();
    const isHapticEnabled = useSettingsStore((state) => state.isHapticEnabled);
    const storedCbtZoom = useSettingsStore((state) => state.cbtZoomScale);
    const setStoredCbtZoom = useSettingsStore((state) => state.setCbtZoomScale);
    const storedLangMode = useSettingsStore((state) => state.preferredLanguageMode);
    const setStoredLangMode = useSettingsStore((state) => state.setPreferredLanguageMode);
    const { playTap, playSubmit } = useQuizSounds();
    const hydrateQuestions = useQuizSessionStore((state) => state.hydrateQuestions);

    const [adminSortConfig, setAdminSortConfig] = useState<AdminQuestionSortConfig>(
        DEFAULT_ADMIN_SORT_CONFIG
    );
    const [sortedQuestions, setSortedQuestions] = useState<Question[]>(questions);

    useEffect(() => {
        setSortedQuestions(
            adminSortConfig.field === 'original'
                ? questions
                : sortQuestionsLocally(questions, adminSortConfig)
        );
    }, [questions, adminSortConfig]);

    const handleHydratePlaceholders = useCallback(
        async (ids: string[]): Promise<Question[]> => {
            const hydratedAll: Question[] = [];
            const CHUNK_SIZE = 100;
            for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
                const chunk = ids.slice(i, i + CHUNK_SIZE);
                const fetched = await fetchQuestionsByIds(chunk);
                if (fetched.length > 0) {
                    hydratedAll.push(...fetched);
                }
            }
            if (hydratedAll.length > 0) {
                hydrateQuestions(hydratedAll);
            }
            return hydratedAll;
        },
        [hydrateQuestions]
    );

    const handleAdminSortChange = useCallback(
        (nextConfig: AdminQuestionSortConfig, nextQuestions: Question[]) => {
            setAdminSortConfig(nextConfig);
            setSortedQuestions(nextQuestions);
            setCurrentIndex(0);
        },
        []
    );

    const displayQuestions = sortedQuestions;

    const [currentIndex, setCurrentIndex] = useState(0);
    const [answers, setAnswers] = useState<Record<string, string>>({});
    const [markedForReview, setMarkedForReview] = useState<string[]>([]);
    const [visitedQuestionIds, setVisitedQuestionIds] = useState<string[]>(() =>
        questions[0]?.id ? [questions[0].id] : []
    );
    const [timeSpentPerQuestion, setTimeSpentPerQuestion] = useState<Record<string, number>>({});

    const [languageMode, setLanguageModeState] = useState<LanguageViewMode>(storedLangMode || 'bilingual');
    const languageModeRef = useRef<LanguageViewMode>(languageMode);
    languageModeRef.current = languageMode;
    const [paletteFilter, setPaletteFilter] = useState<PaletteFilterMode>('all');
    const [zoomScale, setZoomScaleState] = useState<number>(storedCbtZoom || 1);
    const zoomScaleRef = useRef<number>(zoomScale);
    zoomScaleRef.current = zoomScale;

    const setLanguageMode = useCallback(
        (mode: LanguageViewMode) => {
            languageModeRef.current = mode;
            setLanguageModeState(mode);
            setStoredLangMode(mode);
        },
        [setStoredLangMode]
    );

    const setZoomScale = useCallback(
        (updater: number | ((prev: number) => number)) => {
            const next = typeof updater === 'function' ? updater(zoomScaleRef.current) : updater;
            const clamped = Math.max(0.85, Math.min(1.4, Number(next.toFixed(2))));
            zoomScaleRef.current = clamped;
            setZoomScaleState(clamped);
            setStoredCbtZoom(clamped);
        },
        [setStoredCbtZoom]
    );
    const [isPaletteDrawerOpen, setIsPaletteDrawerOpen] = useState(false);
    const [isExitDialogOpen, setIsExitDialogOpen] = useState(false);
    const [isSubmitDialogOpen, setIsSubmitDialogOpen] = useState(false);
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [isOfflineMode, setIsOfflineMode] = useState(
        typeof navigator !== 'undefined' && navigator.onLine === false
    );

    const answersRef = useRef(answers);
    answersRef.current = answers;
    const timeSpentRef = useRef(timeSpentPerQuestion);
    timeSpentRef.current = timeSpentPerQuestion;
    const currentIndexRef = useRef(currentIndex);
    currentIndexRef.current = currentIndex;
    const isSubmittingRef = useRef(false);

    useEffect(() => {
        const handleOnline = () => setIsOfflineMode(false);
        const handleOffline = () => setIsOfflineMode(true);
        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, []);

    useEffect(() => {
        const activeQ = displayQuestions[currentIndex];
        if (!activeQ?.id) return;
        setVisitedQuestionIds((prev) =>
            prev.includes(activeQ.id) ? prev : [...prev, activeQ.id]
        );
    }, [currentIndex, displayQuestions]);

    useEffect(() => {
        const handleExamBackRequest = (e: Event) => {
            e.preventDefault();
            setIsExitDialogOpen(true);
        };
        window.addEventListener('mindflow:exam-back-request', handleExamBackRequest);
        return () => {
            window.removeEventListener('mindflow:exam-back-request', handleExamBackRequest);
        };
    }, []);

    const totalExamTime =
        initialTime !== undefined && initialTime > 0
            ? initialTime
            : Math.max(1, questions.length) * APP_CONFIG.TIMERS.MOCK_MODE_DEFAULT_PER_QUESTION;

    const finishSessionRef = useRef<() => void>(() => {});

    const { timeLeft, getAndResetCurrentQuestionTime } = useMockSessionTimer({
        totalTime: totalExamTime,
        isPaused: isEditModalOpen || isExitDialogOpen || isSubmitDialogOpen,
        onTimeUp: () => finishSessionRef.current(),
    });

    const handleQuestionUpdated = useCallback(
        (updated: Question) => {
            hydrateQuestions([updated]);
            setSortedQuestions((prev) =>
                prev.map((q) => (q.id === updated.id ? { ...q, ...updated } : q))
            );
        },
        [hydrateQuestions]
    );

    const flushCurrentQuestionTime = useCallback((): Record<string, number> => {
        const q = displayQuestions[currentIndexRef.current];
        if (!q?.id) return timeSpentRef.current;
        const deltaMs = Math.max(0, getAndResetCurrentQuestionTime());
        const nextMap: Record<string, number> = {
            ...timeSpentRef.current,
            [q.id]: (timeSpentRef.current[q.id] || 0) + deltaMs,
        };
        timeSpentRef.current = nextMap;
        setTimeSpentPerQuestion(nextMap);
        return nextMap;
    }, [getAndResetCurrentQuestionTime, displayQuestions]);

    const finishSession = useCallback(() => {
        if (isSubmittingRef.current || questions.length === 0) return;
        isSubmittingRef.current = true;
        setIsSubmitting(true);
        if (isHapticEnabled) triggerHaptic('success');
        playSubmit();
        setIsSubmitDialogOpen(false);
        setIsExitDialogOpen(false);
        setIsPaletteDrawerOpen(false);

        const finalTimeMap = flushCurrentQuestionTime();
        const latestAnswers = answersRef.current;
        let score = 0;
        for (const q of questions) {
            const key = resolveQuestionOptionKeyV4(q);
            if (!key.isDeleted && latestAnswers[q.id] && key.isAnswerCorrect(latestAnswers[q.id])) {
                score += 1;
            }
        }

        if (typeof document !== 'undefined' && document.fullscreenElement) {
            document.exitFullscreen().catch(() => {});
        }

        onComplete({
            answers: latestAnswers,
            timeTaken: finalTimeMap,
            score,
            bookmarks: [],
        });
    }, [flushCurrentQuestionTime, onComplete, questions]);

    finishSessionRef.current = finishSession;

    const handleConfirmPauseAndExit = useCallback(async () => {
        if (isHapticEnabled) triggerHaptic('light');
        flushCurrentQuestionTime();
        setIsExitDialogOpen(false);
        if (onPause) {
            await Promise.resolve(onPause(timeLeft));
        }
    }, [flushCurrentQuestionTime, isHapticEnabled, onPause, timeLeft]);

    const handleSelectOption = useCallback(
        (option: string) => {
            const q = displayQuestions[currentIndexRef.current];
            if (!q?.id) return;
            if (isHapticEnabled) triggerHaptic('light');
            playTap();
            setAnswers((prev) => ({ ...prev, [q.id]: option }));
        },
        [isHapticEnabled, displayQuestions, playTap]
    );

    const handleClearResponse = useCallback(() => {
        const q = displayQuestions[currentIndexRef.current];
        if (!q?.id) return;
        if (isHapticEnabled) triggerHaptic('light');
        playTap();
        setAnswers((prev) => {
            const next = { ...prev };
            delete next[q.id];
            return next;
        });
    }, [isHapticEnabled, displayQuestions, playTap]);

    const handleToggleMarkForReview = useCallback(() => {
        const q = displayQuestions[currentIndexRef.current];
        if (!q?.id) return;
        if (isHapticEnabled) triggerHaptic('light');
        playTap();
        setMarkedForReview((prev) =>
            prev.includes(q.id) ? prev.filter((id) => id !== q.id) : [...prev, q.id]
        );
    }, [isHapticEnabled, displayQuestions, playTap]);

    const handleJumpToIndex = useCallback(
        (targetIndex: number) => {
            if (targetIndex < 0 || targetIndex >= displayQuestions.length) return;
            if (isHapticEnabled) triggerHaptic('light');
            playTap();
            flushCurrentQuestionTime();
            setIsPaletteDrawerOpen(false);
            setCurrentIndex(targetIndex);
        },
        [flushCurrentQuestionTime, isHapticEnabled, displayQuestions.length, playTap]
    );

    const handlePrevious = useCallback(() => {
        const idx = currentIndexRef.current;
        if (idx > 0) {
            handleJumpToIndex(idx - 1);
        }
    }, [handleJumpToIndex]);

    const handleSaveAndNext = useCallback(() => {
        const idx = currentIndexRef.current;
        if (idx < displayQuestions.length - 1) {
            handleJumpToIndex(idx + 1);
        } else {
            setIsSubmitDialogOpen(true);
        }
    }, [handleJumpToIndex, displayQuestions.length]);

    const handleCycleLanguage = useCallback(() => {
        if (isHapticEnabled) triggerHaptic('light');
        playTap();
        const prev = languageModeRef.current;
        const next: LanguageViewMode =
            prev === 'bilingual' ? 'en' : prev === 'en' ? 'hi' : 'bilingual';
        languageModeRef.current = next;
        setLanguageModeState(next);
        setStoredLangMode(next);
    }, [isHapticEnabled, playTap, setStoredLangMode]);

    const syntheticTest = useMemo(
        () => ({
            id: 'custom-mock',
            name: quizName || 'Custom Mock Test',
            total_marks: questions.length,
            negative_marks: 0,
            passing_marks: 0,
        }),
        [questions.length, quizName]
    );

    const timeSpentSecondsMap = useMemo(() => {
        const out: Record<string, number> = {};
        for (const [qId, ms] of Object.entries(timeSpentPerQuestion)) {
            if (Number.isFinite(ms) && ms > 0) {
                out[qId] = Math.round(ms / 1000);
            }
        }
        return out;
    }, [timeSpentPerQuestion]);

    const attemptState: PreparedMockActiveAttemptState = useMemo(
        () => ({
            attemptId: 'custom-mock-active',
            testId: 'custom-mock',
            userId: user?.id ?? 'custom-user',
            status: 'in_progress',
            attemptMode: 'mock',
            answers,
            markedForReview,
            visitedQuestionIds,
            currentIndex,
            totalDurationSeconds: totalExamTime,
            remainingSeconds: timeLeft,
            elapsedSeconds: Math.max(0, totalExamTime - timeLeft),
            timeSpentByQuestion: timeSpentSecondsMap,
            startedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            remotePersisted: false,
        }),
        [
            answers,
            currentIndex,
            markedForReview,
            timeLeft,
            timeSpentSecondsMap,
            totalExamTime,
            user?.id,
            visitedQuestionIds,
        ]
    );

    const paletteCounts = useMemo(() => {
        const counts = {
            answered: 0,
            notAnswered: 0,
            markedForReview: 0,
            answeredAndMarked: 0,
            notVisited: 0,
        };
        for (const q of displayQuestions) {
            const st = resolveQuestionPaletteStatus(q.id, attemptState);
            if (st === 'answered') counts.answered += 1;
            else if (st === 'not_answered') counts.notAnswered += 1;
            else if (st === 'marked_for_review') counts.markedForReview += 1;
            else if (st === 'answered_and_marked') counts.answeredAndMarked += 1;
            else counts.notVisited += 1;
        }
        return counts;
    }, [attemptState, displayQuestions]);

    const filteredPaletteItems = useMemo(
        () =>
            displayQuestions
                .map((q, index) => ({
                    question: q,
                    index,
                    status: resolveQuestionPaletteStatus(q.id, attemptState),
                }))
                .filter((item) => {
                    if (paletteFilter === 'unanswered') {
                        return item.status === 'not_answered' || item.status === 'not_visited';
                    }
                    if (paletteFilter === 'marked') {
                        return (
                            item.status === 'marked_for_review' ||
                            item.status === 'answered_and_marked'
                        );
                    }
                    return true;
                }),
        [attemptState, paletteFilter, displayQuestions]
    );

    const sections = useMemo(
        () => buildCbtSections(displayQuestions, attemptState, resolveQuestionPaletteStatus),
        [attemptState, displayQuestions]
    );

    const activeQuestion = displayQuestions[currentIndex];
    if (!activeQuestion) {
        return (
            <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
                <SynapticLoader size="lg" />
            </div>
        );
    }

    const selectedAnswer = answers[activeQuestion.id];
    const isCurrentMarked = markedForReview.includes(activeQuestion.id);
    const activePaletteStatus = resolveQuestionPaletteStatus(activeQuestion.id, attemptState);
    const hasHindiContent = hasAnySwitchableHindiContent(displayQuestions, {
        includeExplanations: false,
    });
    const studentName = getUserDisplayName(profile, user, 'Student');
    const studentId = profile?.student_id ?? null;

    return (
        <BpscDefaultExamShell
            test={syntheticTest}
            questions={displayQuestions}
            attemptState={attemptState}
            currentIndex={currentIndex}
            activeQuestion={activeQuestion}
            selectedAnswer={selectedAnswer}
            isCurrentMarked={isCurrentMarked}
            isInstantAnswerMode={false}
            activePaletteStatus={activePaletteStatus}
            paletteCounts={paletteCounts}
            filteredPaletteItems={filteredPaletteItems}
            paletteFilter={paletteFilter}
            setPaletteFilter={setPaletteFilter}
            sections={sections}
            languageMode={languageMode}
            onCycleLanguage={handleCycleLanguage}
            setLanguageMode={setLanguageMode}
            hasHindiContent={hasHindiContent}
            zoomScale={zoomScale}
            setZoomScale={setZoomScale}
            studentName={studentName}
            studentId={studentId}
            isOfflineMode={isOfflineMode}
            isSubmitting={isSubmitting}
            isPaletteDrawerOpen={isPaletteDrawerOpen}
            setIsPaletteDrawerOpen={setIsPaletteDrawerOpen}
            isExitDialogOpen={isExitDialogOpen}
            setIsExitDialogOpen={setIsExitDialogOpen}
            isSubmitDialogOpen={isSubmitDialogOpen}
            setIsSubmitDialogOpen={setIsSubmitDialogOpen}
            formatCountdown={formatMockCountdown}
            onSelectOption={handleSelectOption}
            onToggleMarkForReview={handleToggleMarkForReview}
            onClearResponse={handleClearResponse}
            onSaveAndNext={handleSaveAndNext}
            onPrevious={handlePrevious}
            onJumpToIndex={handleJumpToIndex}
            onConfirmPauseAndExit={handleConfirmPauseAndExit}
            onConfirmSubmit={() => finishSession()}
            isAdminControlsEnabled={Boolean(isAdmin)}
            onQuestionUpdated={handleQuestionUpdated}
            onEditModalOpenChange={setIsEditModalOpen}
            adminSortSlot={
                <AdminQuestionSortControl
                    questions={displayQuestions}
                    originalQuestions={questions}
                    sortConfig={adminSortConfig}
                    onSortChange={handleAdminSortChange}
                    onHydratePlaceholders={handleHydratePlaceholders}
                    variant="default"
                />
            }
        />
    );
};
