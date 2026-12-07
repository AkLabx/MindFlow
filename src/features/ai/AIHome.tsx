import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Mic, MessageSquare, Sparkles, TrendingUp, Flame, Play } from 'lucide-react';
import { useAuth } from '@/features/auth';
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
import { CrewAvatarStage } from './components/CrewAvatarStage';
import { CREW_PERSONA_LIST, CrewAvatarId, resolveCrewPersona } from './config/crewPersonas';
import {
  CognitiveTwinSnapshot,
  computeCognitiveTwinSnapshot,
  readCachedCognitiveTwin,
} from './services/fsrsMasteryEngine';

export const AIHome: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useNotification();
  const prefetchRoute = useIntentPrefetch();
  const { loadingId, handleNavigation } = useNavSpinner();

  const [selectedCrewId, setSelectedCrewId] = useState<CrewAvatarId>('milo');
  const [isAdaptiveModalOpen, setIsAdaptiveModalOpen] = useState(false);
  const [isPlannerModalOpen, setIsPlannerModalOpen] = useState(false);
  const [twinSnapshot, setTwinSnapshot] = useState<CognitiveTwinSnapshot | null>(null);

  const awakenedCrewIds = useMemo<string[]>(() => {
    const raw = user?.user_metadata?.onboarding_crew;
    return Array.isArray(raw) ? raw.map(String) : ['pyqo', 'velo', 'doci'];
  }, [user?.user_metadata?.onboarding_crew]);

  const activePersona = useMemo(() => resolveCrewPersona(selectedCrewId), [selectedCrewId]);

  useEffect(() => {
    let isMounted = true;
    readCachedCognitiveTwin(user?.id).then((cached) => {
      if (isMounted && cached) setTwinSnapshot(cached);
    });
    computeCognitiveTwinSnapshot(user?.id).then((fresh) => {
      if (isMounted) setTwinSnapshot(fresh);
    });
    return () => {
      isMounted = false;
    };
  }, [user?.id]);

  const handleFeatureClick = (featureId: string, featureName: string) => {
    triggerHaptic('selection');
    if (featureId === 'chat') {
      handleNavigation(featureId, () =>
        navigateWithViewTransition(navigate, `/ai/chat?crew=${activePersona.id}`)
      );
    } else if (featureId === 'talk') {
      handleNavigation(featureId, () =>
        navigateWithViewTransition(navigate, `/ai/talk?crew=${activePersona.id}`)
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

  const handleLaunchSmartDaily15 = () => {
    triggerHaptic('medium');
    const focusSubjects = twinSnapshot?.smartDaily15.focusSubjects ?? [];
    const params = new URLSearchParams();
    params.set('count', '15');
    if (focusSubjects.length > 0) {
      params.set('subject', focusSubjects[0]);
    }
    navigateWithViewTransition(navigate, `${ROUTES.QUIZ.CONFIG}?${params.toString()}`, {
      state: { from: ROUTES.AI, smartDaily15: true, focusSubjects },
    });
  };

  return (
    <div className="min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-28 scroll-mb-28 overflow-x-clip">
      <DedicatedPageHeader
        title="MindFlow AI"
        subtitle="3D Study Crew & Adaptive Engine"
        onBack={() => {
          triggerHaptic('light');
          navigateWithViewTransition(navigate, ROUTES.DASHBOARD);
        }}
      />

      <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-4 space-y-5">
        {/* SOTA #1: Interactive 3D Claymorphic Crew Hero Card */}
        <section
          aria-label="3D AI Study Crew"
          className="relative overflow-hidden rounded-3xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/90 shadow-sm p-4 sm:p-6"
        >
          <div
            className="pointer-events-none absolute -top-16 -right-12 w-56 h-56 rounded-full blur-3xl opacity-25 dark:opacity-20"
            style={{ backgroundColor: activePersona.accentHex }}
            aria-hidden="true"
          />

          <div className="relative z-10 flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
            {/* 3D Claymorphic Avatar Stage */}
            <div
              className="relative shrink-0 flex items-center justify-center rounded-3xl bg-slate-50/90 dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800 p-2"
              style={getViewTransitionStyle('mf-ai-crew-hero')}
            >
              <CrewAvatarStage
                crewId={activePersona.id}
                agentState="idle"
                size={156}
                interactive
              />
              <span
                className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider text-white shadow-sm"
                style={{ backgroundColor: activePersona.accentHex }}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" />
                3D Live
              </span>
            </div>

            {/* Active Persona Identity & 1-Tap Launch */}
            <div className="flex-1 min-w-0 text-center sm:text-left space-y-2.5 w-full">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200/70 dark:border-indigo-800/60 text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{activePersona.roleLabel}</span>
              </div>

              <div>
                <h2 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
                  Meet {activePersona.name}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {activePersona.tagline}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-1">
                <button
                  type="button"
                  onPointerDown={() => prefetchRoute('ai-talk')}
                  onFocus={() => prefetchRoute('ai-talk')}
                  onClick={() => handleFeatureClick('talk', 'Talk to AI')}
                  className="min-h-[44px] px-4 py-2.5 rounded-2xl text-white font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-sm active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  style={{ backgroundColor: activePersona.accentHex }}
                >
                  <Mic className="w-4 h-4 shrink-0" />
                  <span>Talk to {activePersona.name}</span>
                </button>
                <button
                  type="button"
                  onPointerDown={() => prefetchRoute('ai-chat')}
                  onFocus={() => prefetchRoute('ai-chat')}
                  onClick={() => handleFeatureClick('chat', 'Chat with AI')}
                  className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 border border-slate-200/80 dark:border-slate-700 active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  <span>Ask in Chat</span>
                </button>
              </div>
            </div>
          </div>

          {/* Horizontal 7-Crew Selector Rail */}
          <div
            role="tablist"
            aria-label="Choose your AI Crew Companion"
            data-h-rail="true"
            className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2 overflow-x-auto hide-scrollbar pb-0.5"
          >
            {CREW_PERSONA_LIST.map((member) => {
              const isSelected = member.id === activePersona.id;
              const isAwakened = member.id === 'milo' || awakenedCrewIds.includes(member.id);
              return (
                <button
                  key={member.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => {
                    triggerHaptic('selection');
                    setSelectedCrewId(member.id);
                  }}
                  className={`min-h-[44px] px-3 py-1.5 rounded-2xl shrink-0 inline-flex items-center gap-2 text-xs font-bold border transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    isSelected
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 border-slate-900 dark:border-white shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <span
                    className="w-5 h-5 rounded-lg text-[11px] font-black text-white inline-flex items-center justify-center shadow-2xs"
                    style={{ backgroundColor: member.accentHex }}
                    aria-hidden="true"
                  >
                    {member.letter}
                  </span>
                  <span>{member.name}</span>
                  {isAwakened && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-emerald-400"
                      title="Active in your crew"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* SOTA #2: Offline-First FSRS v5 Cognitive Digital Twin & Pip's Smart Daily 15 */}
        <section
          aria-label="Cognitive Digital Twin and Smart Daily 15"
          className="rounded-3xl border border-rose-200/70 dark:border-rose-900/50 bg-gradient-to-br from-rose-50/80 via-white to-indigo-50/60 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/40 p-4 sm:p-5 shadow-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                <Flame className="w-3.5 h-3.5" />
                <span>Pip&apos;s Forgetting-Curve Engine (FSRS v5)</span>
              </div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-snug">
                {twinSnapshot?.smartDaily15.headline ?? 'Analyzing your local MindFlowDB memory curve…'}
              </h3>
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/90 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
                  Readiness: {twinSnapshot ? `${twinSnapshot.readinessScore}%` : '—'}
                </span>
                {twinSnapshot && twinSnapshot.smartDaily15.estimatedGainMarks > 0 && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60">
                    +{twinSnapshot.smartDaily15.estimatedGainMarks} est. net marks recovery
                  </span>
                )}
                {twinSnapshot && twinSnapshot.decayingNodes.length > 0 && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60">
                    {twinSnapshot.decayingNodes.length} decaying topic{twinSnapshot.decayingNodes.length === 1 ? '' : 's'}
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onPointerDown={() => prefetchRoute('quiz-config')}
              onClick={handleLaunchSmartDaily15}
              className="min-h-[46px] px-4 py-2.5 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shrink-0 active:scale-95 transition-transform shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Smart Daily 15</span>
            </button>
          </div>
        </section>

        {/* 4 Semantic Accessible AI Bento Action Cards (UI/UX #1 & #3) */}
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
