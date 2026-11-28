import React, { useMemo } from "react";
import {
  CreateQuizSVG,
  SavedQuizzesSVG,
  GodModeSVG,
} from "@/features/quiz";
import { useNavigate } from "react-router-dom";
import { useNavSpinner } from "@/hooks/useNavSpinner";
import { ChevronRight, Loader2, Upload } from "lucide-react";
import { ROUTES } from "@/config/routes";
import { SubjectStrip } from "@/features/dashboard";
import { InfoHintPopover } from "@/components/ui/InfoHintPopover";
import { DedicatedPageHeader } from "@/components/ui/DedicatedPageHeader";
import { triggerHaptic } from "@/lib/haptics";
import { useAuth } from "@/features/auth/context/AuthContext";

interface McqsQuizHomeProps {
  onBack?: () => void;
}

interface StudioCardConfig {
  id: string;
  title: string;
  description: string;
  accentGradient: string;
  borderClass: string;
  titleGradient: string;
  spinnerColor: string;
  hintTitle: string;
  hintPurpose: string;
  hintExample: string;
  adminOnly?: boolean;
  renderIcon: () => React.ReactNode;
  onPress: () => void;
}

export const McqsQuizHomePage: React.FC<McqsQuizHomeProps> = ({ onBack }) => {
  const navigate = useNavigate();
  const { loadingId, handleNavigation } = useNavSpinner();
  const { isAdmin } = useAuth();

  const handleBack = () => {
    triggerHaptic('light');
    if (onBack) {
      onBack();
    } else {
      navigate(ROUTES.DASHBOARD);
    }
  };

  const studioCards = useMemo<StudioCardConfig[]>(() => {
    const allCards: StudioCardConfig[] = [
      {
        id: "full-custom-builder",
        title: "Full Custom Quiz Builder",
        description: "Filter by exam, subject, topic, difficulty & question count.",
        accentGradient: "from-indigo-500/12 via-violet-500/5 to-transparent",
        borderClass: "border-indigo-200/80 dark:border-indigo-800/60 hover:border-indigo-400 dark:hover:border-indigo-500",
        titleGradient: "from-indigo-600 to-indigo-900 dark:from-indigo-300 dark:to-indigo-100",
        spinnerColor: "text-indigo-500",
        hintTitle: "Full Custom Quiz Builder",
        hintPurpose: "Build a personalized MCQ practice set across any combination of exams, subjects, topics, and difficulty levels.",
        hintExample: "Pick SSC CGL + Polity + 25 Questions in Learning Mode for instant step-by-step explanations.",
        renderIcon: () => (
          <div className="w-14 h-14 sm:w-16 sm:h-16 shrink-0 drop-shadow-md">
            <CreateQuizSVG />
          </div>
        ),
        onPress: () => handleNavigation("full-custom-builder", () => navigate(ROUTES.QUIZ.CONFIG)),
      },
      {
        id: "god-mode-blueprints",
        title: "Exam Blueprints (God-Mode)",
        description: "Create balanced multi-subject exam blueprints with custom section weights.",
        accentGradient: "from-rose-500/12 via-pink-500/5 to-transparent",
        borderClass: "border-rose-200/80 dark:border-rose-800/60 hover:border-rose-400 dark:hover:border-rose-500",
        titleGradient: "from-rose-600 to-rose-900 dark:from-rose-300 dark:to-rose-100",
        spinnerColor: "text-rose-500",
        hintTitle: "Exam Blueprints (God-Mode)",
        hintPurpose: "Design section-wise mock blueprints with exact subject quotas and real exam timing rules.",
        hintExample: "Allocate 25% History, 25% Polity, 25% Geography, and 25% Science in one timed test.",
        adminOnly: true,
        renderIcon: () => (
          <div className="w-14 h-14 sm:w-16 sm:h-16 shrink-0 drop-shadow-md">
            <GodModeSVG />
          </div>
        ),
        onPress: () =>
          handleNavigation("god-mode-blueprints", () =>
            navigate(ROUTES.QUIZ.CONFIG, { state: { initialMode: "god" } })
          ),
      },
      {
        id: "created-custom-quizzes",
        title: "Saved Quizzes",
        description: "Resume paused custom sets, re-attempt, or review your saved builds.",
        accentGradient: "from-emerald-500/12 via-teal-500/5 to-transparent",
        borderClass: "border-emerald-200/80 dark:border-emerald-800/60 hover:border-emerald-400 dark:hover:border-emerald-500",
        titleGradient: "from-emerald-600 to-emerald-900 dark:from-emerald-300 dark:to-emerald-100",
        spinnerColor: "text-emerald-500",
        hintTitle: "Saved Quizzes",
        hintPurpose: "Access all custom quizzes you have generated or imported so you can resume or retake them anytime.",
        hintExample: "Open the Created Custom tab in Quiz History to replay an earlier custom revision set.",
        renderIcon: () => (
          <div className="w-14 h-14 sm:w-16 sm:h-16 shrink-0 drop-shadow-md">
            <SavedQuizzesSVG />
          </div>
        ),
        onPress: () =>
          handleNavigation("created-custom-quizzes", () =>
            navigate(`${ROUTES.QUIZ.LIBRARY}?tab=created`)
          ),
      },
      {
        id: "upload-own-questions",
        title: "Upload Your Own Questions",
        description: "Import your JSON/CSV question sets and practice them offline.",
        accentGradient: "from-amber-500/12 via-orange-500/5 to-transparent",
        borderClass: "border-amber-200/80 dark:border-amber-800/60 hover:border-amber-400 dark:hover:border-amber-500",
        titleGradient: "from-amber-600 to-amber-900 dark:from-amber-300 dark:to-amber-100",
        spinnerColor: "text-amber-500",
        hintTitle: "Upload Your Own Questions",
        hintPurpose: "Import personal MCQ collections into MindFlow so you can drill your own notes in Learning or Mock mode.",
        hintExample: "Upload a structured JSON file of current affairs MCQs to quiz yourself immediately.",
        renderIcon: () => (
          <div className="w-14 h-14 sm:w-16 sm:h-16 shrink-0 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/60 flex items-center justify-center text-amber-600 dark:text-amber-400 shadow-xs">
            <Upload className="w-7 h-7" aria-hidden="true" />
          </div>
        ),
        onPress: () =>
          handleNavigation("upload-own-questions", () => navigate(ROUTES.MCQS_UPLOAD_CUSTOM)),
      },
    ];
    return allCards.filter((card) => !card.adminOnly || isAdmin);
  }, [handleNavigation, isAdmin, navigate]);

  return (
    <div className="min-h-[100dvh] w-full pb-28 scroll-mb-28 bg-gradient-to-b from-[#EEF2FF] via-[#F8FAFC] to-[#F8FAFC] dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 transition-colors">
      <DedicatedPageHeader
        title="Custom Quiz Studio"
        subtitle={
          isAdmin
            ? "Build topic sets, exam blueprints, replay saved quizzes, or import your own MCQs."
            : "Build topic sets, replay saved quizzes, or import your own MCQs."
        }
        onBack={handleBack}
        backLabel="Back to Home"
        maxWidthClass="max-w-6xl"
        infoPopover={
          <InfoHintPopover
            title="Custom Quiz Studio"
            purpose={
              isAdmin
                ? "Build self-paced or timed quizzes from the entire PYQ bank, design God-Mode blueprints, or practice by GK/GS subject."
                : "Build self-paced or timed quizzes from the entire PYQ bank, revisit your saved quizzes, or practice by GK/GS subject."
            }
            example="Use Subject-Wise Custom Quiz below to jump straight into History, Polity, or Science drills."
            align="end"
          />
        }
      />

      <div className="max-w-6xl mx-auto px-3 sm:px-6 pt-4 sm:pt-5 space-y-5">
        {/* Studio Action Cards */}
        <section aria-label="Custom Quiz Builders" className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
          {studioCards.map((card) => {
            const isLoading = loadingId === card.id;
            return (
              <div
                key={card.id}
                data-studio-card={card.id}
                className={`group relative rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border ${card.borderClass} shadow-xs hover:shadow-md transition-all overflow-hidden flex items-stretch scroll-mb-28`}
              >
                <div
                  aria-hidden="true"
                  className={`absolute inset-0 bg-gradient-to-br ${card.accentGradient} pointer-events-none`}
                />

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    card.onPress();
                  }}
                  disabled={isLoading}
                  className="relative z-10 flex-1 min-w-0 min-h-[116px] p-4 sm:p-5 pr-2 text-left flex items-center gap-3.5 sm:gap-4 active:scale-[0.98] touch-manipulation cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 rounded-l-2xl"
                >
                  <div className="transition-transform duration-200 group-hover:scale-105 shrink-0">
                    {isLoading ? (
                      <div className="w-14 h-14 sm:w-16 sm:h-16 flex items-center justify-center">
                        <Loader2 className={`w-7 h-7 animate-spin ${card.spinnerColor}`} />
                      </div>
                    ) : (
                      card.renderIcon()
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <h2 className={`text-sm sm:text-base font-black leading-snug bg-clip-text text-transparent bg-gradient-to-r ${card.titleGradient}`}>
                        {card.title}
                      </h2>
                      <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 font-medium mt-1 leading-relaxed">
                      {card.description}
                    </p>
                  </div>
                </button>

                <div className="relative z-20 flex items-start pt-2 pr-2 shrink-0">
                  <InfoHintPopover
                    title={card.hintTitle}
                    purpose={card.hintPurpose}
                    example={card.hintExample}
                    align="end"
                  />
                </div>
              </div>
            );
          })}
        </section>

        {/* Centralized GK/GS Subject-Wise Custom Quiz */}
        <SubjectStrip
          onSubjectClick={(sub) => {
            triggerHaptic('light');
            navigate(ROUTES.SUBJECT.view(sub));
          }}
          onViewAllClick={() => {
            triggerHaptic('light');
            navigate(ROUTES.DASHBOARD_SUBJECTS);
          }}
        />
      </div>
    </div>
  );
};
