import { useQuizSessionStore } from '../stores/useQuizSessionStore';

import React, { useState, useEffect, useRef, useContext } from 'react';
import { Clock, Menu, Flag, CheckCircle, ChevronLeft, ChevronRight, AlertTriangle, ZoomIn, ZoomOut, Maximize2, Minimize2, Eraser, Crown } from 'lucide-react';
import { Question } from '../types';
import { QuizQuestionDisplay } from '../components/QuizQuestionDisplay';
import { QuizNavigationPanel } from '../components/QuizNavigationPanel';
import { Button } from '../../../components/Button/Button';
import { ActiveQuizLayout } from '../layouts/ActiveQuizLayout';
import { useSettingsStore } from '../../../stores/useSettingsStore';
import { useQuizSounds } from '../hooks/useQuizSounds';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '../../../utils/cn';
import { APP_CONFIG } from '../../../constants/config';
import { useGodSessionTimer } from '../hooks/useGodSessionTimer';
import { useAntiCheat } from '../hooks/useAntiCheat';
import { useNotification } from '@/hooks/useNotification';
import { NativeDialog } from '../../../components/ui/NativeDialog';
import { AdminQuestionSortControl } from '../components/AdminQuestionSortControl';
import {
    DEFAULT_ADMIN_SORT_CONFIG,
    type AdminQuestionSortConfig,
} from '../utils/questionSortUtils';
import { fetchQuestionsByIds } from '../services/questionService';
import { resolveQuestionOptionKeyV4 } from '../utils/quizV4Adapter';

interface GodModeSessionProps {
    questions: Question[];
    initialTime?: number;
    onPause?: (timeLeft: number) => void;
    onComplete: (results: { answers: Record<string, string>, timeTaken: Record<string, number>, score: number, bookmarks: string[] }) => void;
}

export const GodModeSession: React.FC<GodModeSessionProps> = ({ questions, initialTime, onPause, onComplete }) => {
    // Local State
    const [currentIndex, setCurrentIndex] = useState(0);
    const [answers, setAnswers] = useState<Record<string, string>>({});
    const [markedForReview, setMarkedForReview] = useState<string[]>([]);
    const [isNavOpen, setIsNavOpen] = useState(false);
    const reorderActiveQuestions = useQuizSessionStore(s => s.reorderActiveQuestions);
    const hydrateQuestions = useQuizSessionStore(s => s.hydrateQuestions);
    const [adminSortConfig, setAdminSortConfig] = useState<AdminQuestionSortConfig>(
        DEFAULT_ADMIN_SORT_CONFIG
    );
    const [showConfirmModal, setShowConfirmModal] = useState(false);
    const [isEditModalOpen, setIsEditModalOpen] = useState(false);
    const [zoomLevel, setZoomLevel] = useState(1);
    const [isFullScreen, setIsFullScreen] = useState(false);
    const scrollContainerRef = useRef<HTMLElement | null>(null);
    const { playTap, playSubmit } = useQuizSounds();
    const { showToast } = useNotification();

    useEffect(() => {
        scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    }, [currentIndex]);

    // Track time per question for analytics (approximate)
    const [timeSpentPerQuestion, setTimeSpentPerQuestion] = useState<Record<string, number>>({});

    // Dedicated Mock Timer (Global)
    // If initialTime is provided (resumed session), use it. Otherwise calculate default.
    const totalExamTime = (initialTime !== undefined && initialTime > 0)
        ? initialTime
        : questions.length * APP_CONFIG.TIMERS.MOCK_MODE_DEFAULT_PER_QUESTION;

        const { timeLeft, formatTime, getAndResetCurrentQuestionTime, getCurrentQuestionTimeRef } = useGodSessionTimer({
        totalTime: totalExamTime,
        isPaused: isEditModalOpen || isNavOpen || showConfirmModal,
        onTimeUp: () => finishSession()
    });



    // ENTERPRISE: Web Worker Timer (Replaces standard hook)


    // ENTERPRISE: Offline Auto-Save (IndexedDB Resilience)

    // Non-blocking tab-switch telemetry (DEC-0060: zero window.alert popups)
    useAntiCheat({
        isEnabled: true,
        telemetryOnly: true,
        onViolation: (count) => {
            showToast({
                variant: 'warning',
                title: 'Window Switch Detected',
                message: `Recorded tab switch #${count} for this session.`,
                duration: 3000,
            });
        },
    });

        const finishSession = () => {
        saveCurrentQuestionTime(); // Save last question time
        triggerHaptic('success');
        playSubmit();

        // Calculate score
        let score = 0;
        questions.forEach(q => {
            const key = resolveQuestionOptionKeyV4(q);
            if (!key.isDeleted && answers[q.id] && key.isAnswerCorrect(answers[q.id])) score++;
        });

        if (document.fullscreenElement) {
            document.exitFullscreen().catch(() => { });
        }

        onComplete({
            answers,
            timeTaken: timeSpentPerQuestion,
            score,
            bookmarks: []
        });
    };



    // Record time when switching questions
    const saveCurrentQuestionTime = () => {
        const qId = questions[currentIndex].id;
        const timeSpent = getAndResetCurrentQuestionTime();
        setTimeSpentPerQuestion(prev => ({
            ...prev,
            [qId]: (prev[qId] || 0) + timeSpent
        }));
    };



    const handleAnswer = (option: string) => {
        triggerHaptic('light');
        playTap();
        setAnswers(prev => ({ ...prev, [questions[currentIndex].id]: option }));
    };

    const handleClearResponse = () => {
        triggerHaptic('light');
        playTap();
        setAnswers(prev => {
            const next = { ...prev };
            delete next[questions[currentIndex].id];
            return next;
        });
    };

    const handleNext = () => {
        triggerHaptic('light');
        playTap();
        saveCurrentQuestionTime();
        if (currentIndex < questions.length - 1) {
            setCurrentIndex(prev => prev + 1);
        }
    };

    const handlePrev = () => {
        triggerHaptic('light');
        playTap();
        saveCurrentQuestionTime();
        if (currentIndex > 0) {
            setCurrentIndex(prev => prev - 1);
        }
    };

    const handleJump = (index: number) => {
        triggerHaptic('light');
        playTap();
        saveCurrentQuestionTime();
        setCurrentIndex(index);
        setIsNavOpen(false);
    };

    const toggleReview = () => {
        triggerHaptic('light');
        playTap();
        const qId = questions[currentIndex].id;
        setMarkedForReview(prev => {
            if (prev.includes(qId)) return prev.filter(id => id !== qId);
            return [...prev, qId];
        });
    };

    const toggleFullScreen = () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(err => {
                console.error(`Error attempting to enable full-screen mode: ${err.message}`);
            });
            setIsFullScreen(true);
        } else {
            if (document.exitFullscreen) {
                document.exitFullscreen();
                setIsFullScreen(false);
            }
        }
    };

    const isHapticEnabled = useSettingsStore(state => state.isHapticEnabled);

    const attemptedCount = Object.keys(answers).length;
    const activeQuestion = questions[currentIndex];
    const isAnswered = !!answers[activeQuestion.id];

    // --- RENDER ---

    const header = (
        <div className="flex items-center justify-between p-3 sm:p-4 bg-slate-900 text-white shadow-md">
            <div className="font-bold text-lg tracking-tight hidden xs:block">Mock Test</div>

            <div className={cn(
                "flex items-center gap-2 px-3 py-1.5 rounded-lg font-mono font-bold text-lg border border-slate-700 bg-slate-800",
                timeLeft < 60 ? "text-red-400 border-red-900 animate-pulse" : "text-emerald-400"
            )}>
                <Clock className="w-5 h-5" />
                {formatTime(timeLeft)}
            </div>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar flex-nowrap shrink-0">
                {/* Pause Button */}
                <button
                    className="p-2 hover:bg-slate-800 text-slate-400 rounded-lg transition-colors shrink-0"
                    title="Pause Test"
                >
                </button>

                {/* Zoom Controls (Dark Theme) */}
                <AdminQuestionSortControl
                    questions={questions}
                    sortConfig={adminSortConfig}
                    onSortChange={(nextConfig, sorted) => {
                        setAdminSortConfig(nextConfig);
                        reorderActiveQuestions(sorted);
                        setCurrentIndex(0);
                    }}
                    onHydratePlaceholders={async (ids) => {
                        const hydratedAll: Question[] = [];
                        for (let i = 0; i < ids.length; i += 100) {
                            const fetched = await fetchQuestionsByIds(ids.slice(i, i + 100));
                            if (fetched.length > 0) hydratedAll.push(...fetched);
                        }
                        if (hydratedAll.length > 0) hydrateQuestions(hydratedAll);
                        return hydratedAll;
                    }}
                    variant="dark"
                />
                <div className="flex items-center border border-slate-700 rounded-lg overflow-hidden bg-slate-800 mr-2 shrink-0">
                    <button onClick={() => setZoomLevel(z => Math.max(0.8, z - 0.1))} className="p-1.5 hover:bg-slate-700 text-slate-400 active:bg-slate-600"><ZoomOut className="w-4 h-4" /></button>
                    <div className="w-px h-4 bg-slate-700"></div>
                    <button onClick={() => setZoomLevel(z => Math.min(1.6, z + 0.1))} className="p-1.5 hover:bg-slate-700 text-slate-400 active:bg-slate-600"><ZoomIn className="w-4 h-4" /></button>
                </div>

                <button onClick={toggleFullScreen} className="p-2 hover:bg-slate-800 text-slate-400 rounded-lg transition-colors shrink-0" aria-label="Toggle fullscreen">
                    {isFullScreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
                </button>

                <button
                    onClick={() => setIsNavOpen(true)}
                    className="p-2 hover:bg-slate-800 rounded-lg transition-colors text-white shrink-0"
                >
                    <Menu className="w-6 h-6" />
                </button>
            </div>
        </div>
    );

    const footer = (
        <div className="p-4 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 flex justify-between items-center gap-4 shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
            <div className="flex gap-2 items-center">
                <Button variant="outline" onClick={handlePrev} disabled={currentIndex === 0} className="px-3">
                    <ChevronLeft className="w-5 h-5" />
                </Button>
                <button
                    onClick={toggleReview}
                    className={cn(
                        "p-2.5 rounded-lg border flex items-center justify-center transition-colors",
                        markedForReview.includes(questions[currentIndex].id)
                            ? "bg-purple-100 border-purple-300 text-purple-700"
                            : "bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:bg-gray-900"
                    )}
                    title="Mark for Review"
                 aria-label="Toggle review panel">
                    <Flag className="w-5 h-5 fill-current" />
                </button>

                {isAnswered && (
                    <button
                        onClick={handleClearResponse}
                        className="px-3 py-2 rounded-lg border border-transparent text-red-600 hover:bg-red-50 text-sm font-bold transition-colors flex items-center gap-1"
                        title="Clear Response"
                    >
                        <Eraser className="w-4 h-4" /> Clear
                    </button>
                )}
            </div>

            <div className="flex gap-2">
                <Button
                    onClick={() => {
                        if (currentIndex === questions.length - 1) {
                            setShowConfirmModal(true);
                        } else {
                            handleNext();
                        }
                    }}
                    className="bg-red-600 hover:bg-red-700 text-white px-6 shadow-lg shadow-indigo-200"
                >
                    {currentIndex === questions.length - 1 ? "Submit Test" : "Save & Next"}
                    {currentIndex !== questions.length - 1 && <ChevronRight className="w-4 h-4 ml-2" />}
                </Button>
            </div>
        </div>
    );

    return (
        <>
            <ActiveQuizLayout
                header={header}
                footer={footer}
                scrollContainerRef={scrollContainerRef}
                overlays={
                    <>
                        <QuizNavigationPanel
                            isOpen={isNavOpen}
                            onClose={() => setIsNavOpen(false)}
                            questions={questions}
                            userAnswers={answers}
                            currentQuestionIndex={currentIndex}
                            onJumpToQuestion={handleJump}
                            markedForReview={markedForReview}
                            bookmarks={[]}
                            onSubmitAndReview={() => setShowConfirmModal(true)}
                            mode="mock"
                            onReorderQuestions={reorderActiveQuestions}
                        />
                        <NativeDialog
                            isOpen={showConfirmModal}
                            onClose={() => setShowConfirmModal(false)}
                            role="alertdialog"
                            ariaLabelledBy="god-mode-submit-title"
                            className="max-w-sm"
                            panelClassName="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full p-6 text-center"
                        >
                            <div className={cn(
                                "w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4",
                                questions.length - attemptedCount > 0 ? "bg-amber-100 text-amber-600" : "bg-green-100 text-green-600"
                            )}>
                                {questions.length - attemptedCount > 0 ? <AlertTriangle className="w-8 h-8" /> : <CheckCircle className="w-8 h-8" />}
                            </div>

                            <h2 id="god-mode-submit-title" className="text-xl font-bold text-gray-900 dark:text-white mb-2">Submit Test?</h2>

                            <div className="text-gray-600 dark:text-gray-300 mb-6 space-y-1">
                                <p>You have attempted <span className="font-bold text-red-600">{attemptedCount}</span> out of <span className="font-bold">{questions.length}</span> questions.</p>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <Button variant="outline" className="min-h-[44px]" onClick={() => setShowConfirmModal(false)}>Keep Playing</Button>
                                <Button className="min-h-[44px] bg-amber-500 hover:bg-amber-600 text-white" onClick={finishSession}>Submit</Button>
                            </div>
                        </NativeDialog>
                    </>
                }
            >
                <div className="pb-8 pt-2">
                    <div className="flex justify-between items-center mb-4">
                        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Question {currentIndex + 1} of {questions.length}</span>
                        {markedForReview.includes(activeQuestion.id) && (
                            <span className="flex items-center gap-1 text-xs font-bold text-purple-600 bg-purple-50 px-2 py-1 rounded-full">
                                <Flag className="w-3 h-3 fill-current" /> Review Later
                            </span>
                        )}
                    </div>

                    <QuizQuestionDisplay
                        question={activeQuestion}
                        selectedAnswer={answers[activeQuestion.id]}
                        onAnswerSelect={handleAnswer}
                        zoomLevel={zoomLevel}
                        isMockMode={true}
                        onQuestionUpdated={(updated) => hydrateQuestions([updated])}
                        onEditModalOpenChange={setIsEditModalOpen}
                    />
                </div>
            </ActiveQuizLayout>
        </>
    );
};
