import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Mic } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';
import { useNotification } from '@/hooks/useNotification';
import { triggerHaptic } from '@/lib/haptics';
import { navigateWithViewTransition, getViewTransitionStyle } from '@/lib/navigation/viewTransition';
import { useIntentPrefetch } from '@/hooks/useIntentPrefetch';
import { useNavSpinner } from '../../hooks/useNavSpinner';
import { ChatWithAISVG, TalkToAISVG, GenerateQuizAISVG, AIStudyPlannerSVG } from './AIHomeSVGs';
import { AIAdaptiveQuizModal } from './components/AIAdaptiveQuizModal';
import { AIStudyPlannerModal } from './components/AIStudyPlannerModal';
import { MindyAvatar } from './components/MindyAvatar';
import { CREW_PERSONAS, MINDY_NAME } from './config/crewPersonas';

export const AIHome: React.FC = () => {
  const navigate = useNavigate();
  const { showToast } = useNotification();
  const prefetchRoute = useIntentPrefetch();
  const { loadingId, handleNavigation } = useNavSpinner();

  const [isAdaptiveModalOpen, setIsAdaptiveModalOpen] = useState(false);
  const [isPlannerModalOpen, setIsPlannerModalOpen] = useState(false);

  const mindyPersona = CREW_PERSONAS.milo;

  const handleFeatureClick = (featureId: string, featureName: string) => {
    triggerHaptic('selection');
    if (featureId === 'chat') {
      handleNavigation(featureId, () =>
        navigateWithViewTransition(navigate, ROUTES.AI_ROUTES.CHAT)
      );
    } else if (featureId === 'talk') {
      handleNavigation(featureId, () =>
        navigateWithViewTransition(navigate, ROUTES.AI_ROUTES.TALK)
      );
    } else if (featureId === 'quiz') {
      setIsAdaptiveModalOpen(true);
    } else if (featureId === 'planner') {
      setIsPlannerModalOpen(true);
    } else {
      showToast({
        variant: 'info',
        title: featureName,
        message: `"${featureName}" is coming soon!`,
      });
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-28 scroll-mb-28 overflow-x-clip">
      <DedicatedPageHeader
        title="MindFlow AI"
        subtitle={`3D ${MINDY_NAME} & Adaptive Study Engine`}
        onBack={() => {
          triggerHaptic('light');
          navigateWithViewTransition(navigate, ROUTES.DASHBOARD);
        }}
      />

      <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-4 space-y-5">
        {/* Clean Decluttered 3D Mindy Hero Card — Preview + Single Primary CTA */}
        <section
          aria-label={`3D ${MINDY_NAME} AI Companion`}
          className="relative overflow-hidden rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/90 shadow-sm p-4 sm:p-6"
        >
          <div
            className="pointer-events-none absolute -top-16 -right-12 w-56 h-56 rounded-full blur-3xl opacity-25 dark:opacity-20"
            style={{ backgroundColor: mindyPersona.accentHex }}
            aria-hidden="true"
          />

          <div className="relative z-10 flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
            {/* 3D Mindy Avatar Stage */}
            <div
              className="relative shrink-0 flex items-center justify-center rounded-3xl bg-slate-50/90 dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800 p-2"
              style={getViewTransitionStyle('mf-ai-crew-hero')}
            >
              <MindyAvatar
                variant="3d"
                crewId={mindyPersona.id}
                agentState="idle"
                size={168}
                sceneMode="compact"
                interactive
              />
              <span
                className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider text-white shadow-sm"
                style={{ backgroundColor: mindyPersona.accentHex }}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" />
                3D Live
              </span>
            </div>

            {/* Mindy Identity & Single Talk CTA */}
            <div className="flex-1 min-w-0 text-center sm:text-left space-y-3 w-full">
              <div>
                <h2 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
                  Meet {MINDY_NAME}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  {mindyPersona.tagline}
                </p>
              </div>

              <div className="flex items-center justify-center sm:justify-start pt-1">
                <button
                  type="button"
                  onPointerDown={() => prefetchRoute('ai-talk')}
                  onFocus={() => prefetchRoute('ai-talk')}
                  onClick={() => handleFeatureClick('talk', 'Talk to AI')}
                  className="min-h-[46px] px-6 py-2.5 rounded-2xl text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  style={{ backgroundColor: mindyPersona.accentHex }}
                >
                  <Mic className="w-4 h-4 shrink-0" />
                  <span>Talk to {MINDY_NAME}</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 4 Semantic Accessible AI Bento Action Cards */}
        <section aria-label="MindFlow AI Tools" className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
          {/* Chat with AI */}
          <button
            type="button"
            onPointerDown={() => prefetchRoute('ai-chat')}
            onFocus={() => prefetchRoute('ai-chat')}
            onClick={() => handleFeatureClick('chat', 'Chat with AI')}
            className="relative group text-left rounded-[28px] p-4 sm:p-5 bg-white dark:bg-slate-900 border border-slate-200/85 dark:border-slate-800 border-b-4 border-b-blue-200 dark:border-b-blue-900/80 shadow-sm hover:border-blue-300 dark:hover:border-blue-700 active:scale-95 transition-all flex flex-col items-center justify-between min-h-[176px] sm:min-h-[210px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            {loadingId === 'chat' && (
              <span className="absolute inset-0 flex items-center justify-center z-20 bg-white/70 dark:bg-slate-900/70 backdrop-blur-xs rounded-[28px]">
                <Loader2 className="w-7 h-7 text-blue-500 animate-spin" />
              </span>
            )}
            <div className="w-16 h-16 sm:w-20 sm:h-20 mt-1 drop-shadow-md">
              <ChatWithAISVG />
            </div>
            <div className="text-center mt-3">
              <h3 className="text-sm sm:text-base font-black text-blue-700 dark:text-blue-400 leading-tight">
                Chat with AI
              </h3>
              <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                Ask doubts &amp; upload notes.
              </p>
            </div>
          </button>

          {/* Talk to AI */}
          <button
            type="button"
            onPointerDown={() => prefetchRoute('ai-talk')}
            onFocus={() => prefetchRoute('ai-talk')}
            onClick={() => handleFeatureClick('talk', 'Talk to AI')}
            className="relative group text-left rounded-[28px] p-4 sm:p-5 bg-white dark:bg-slate-900 border border-slate-200/85 dark:border-slate-800 border-b-4 border-b-emerald-200 dark:border-b-emerald-900/80 shadow-sm hover:border-emerald-300 dark:hover:border-emerald-700 active:scale-95 transition-all flex flex-col items-center justify-between min-h-[176px] sm:min-h-[210px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            {loadingId === 'talk' && (
              <span className="absolute inset-0 flex items-center justify-center z-20 bg-white/70 dark:bg-slate-900/70 backdrop-blur-xs rounded-[28px]">
                <Loader2 className="w-7 h-7 text-emerald-500 animate-spin" />
              </span>
            )}
            <div className="w-16 h-16 sm:w-20 sm:h-20 mt-1 drop-shadow-md">
              <TalkToAISVG />
            </div>
            <div className="text-center mt-3">
              <h3 className="text-sm sm:text-base font-black text-emerald-700 dark:text-emerald-400 leading-tight">
                Talk to 3D AI
              </h3>
              <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                Real-time live voice mentor.
              </p>
            </div>
          </button>

          {/* Generate Quiz with AI */}
          <button
            type="button"
            onClick={() => handleFeatureClick('quiz', 'Generate Quiz with AI')}
            className="relative group text-left rounded-[28px] p-4 sm:p-5 bg-white dark:bg-slate-900 border border-slate-200/85 dark:border-slate-800 border-b-4 border-b-purple-200 dark:border-b-purple-900/80 shadow-sm hover:border-purple-300 dark:hover:border-purple-700 active:scale-95 transition-all flex flex-col items-center justify-between min-h-[176px] sm:min-h-[210px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
          >
            <span className="absolute top-3 right-3 inline-flex items-center rounded-full bg-purple-100 dark:bg-purple-950/80 px-2 py-0.5 text-[10px] font-bold text-purple-800 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
              BETA
            </span>
            <div className="w-16 h-16 sm:w-20 sm:h-20 mt-1 drop-shadow-md">
              <GenerateQuizAISVG />
            </div>
            <div className="text-center mt-3">
              <h3 className="text-sm sm:text-base font-black text-purple-700 dark:text-purple-400 leading-tight">
                AI Quizzes
              </h3>
              <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                Adaptive drills in seconds.
              </p>
            </div>
          </button>

          {/* AI Study Planner */}
          <button
            type="button"
            onClick={() => handleFeatureClick('planner', 'AI Study Planner')}
            className="relative group text-left rounded-[28px] p-4 sm:p-5 bg-white dark:bg-slate-900 border border-slate-200/85 dark:border-slate-800 border-b-4 border-b-amber-200 dark:border-b-amber-900/80 shadow-sm hover:border-amber-300 dark:hover:border-amber-700 active:scale-95 transition-all flex flex-col items-center justify-between min-h-[176px] sm:min-h-[210px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500"
          >
            <div className="w-16 h-16 sm:w-20 sm:h-20 mt-1 drop-shadow-md">
              <AIStudyPlannerSVG />
            </div>
            <div className="text-center mt-3">
              <h3 className="text-sm sm:text-base font-black text-amber-700 dark:text-amber-400 leading-tight">
                Study Planner
              </h3>
              <p className="text-[11px] sm:text-xs font-semibold text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                Smart schedules &amp; paths.
              </p>
            </div>
          </button>
        </section>
      </div>

      <AIAdaptiveQuizModal
        isOpen={isAdaptiveModalOpen}
        onClose={() => setIsAdaptiveModalOpen(false)}
      />

      <AIStudyPlannerModal
        isOpen={isPlannerModalOpen}
        onClose={() => setIsPlannerModalOpen(false)}
      />
    </div>
  );
};
