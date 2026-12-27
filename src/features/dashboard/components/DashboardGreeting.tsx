import { supabase } from '@/lib/supabase';
import { fetchQuestionsByIds } from '@/features/quiz/services/questionService';
import React from "react";
import { Play, Calendar, Bookmark, FolderClock, Megaphone, ChevronRight } from "lucide-react";
import { AnnouncementItem, isSafeHttpOrInternalUrl } from "@/config/remoteConfigSchema";
import { User } from "@supabase/supabase-js";
import { SavedQuiz } from "@/features/quiz/types";
import { ContinueLearningItem } from "@/features/mock-tests/api/mockTestsApi";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "@/config/routes";
import { useQuery } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { useAuth } from "@/features/auth";
import { getUserDisplayName } from "@/utils/user";
import { CANONICAL_EXAMS, matchesCanonicalExam } from '@/features/dashboard';
import { triggerHaptic } from '@/lib/haptics';
import { MindFlowAiIcon } from '@/features/ai/components/MindFlowAiIcon';
import { triggerMindyOrbFlight } from '@/features/ai/components/MindyAiOrbFlightOverlay';
import { useIntentPrefetch } from '@/hooks/useIntentPrefetch';
import { navigateWithViewTransition } from '@/lib/navigation/viewTransition';

interface DashboardGreetingProps {
  user: User | null;
  profile?: any | null;
  latestQuiz?: SavedQuiz | null;
  onResumeQuiz: (quiz: SavedQuiz) => void;
  latestMockAttempt?: ContinueLearningItem | null;
  onResumeMockAttempt?: (item: ContinueLearningItem) => void;
  subtitle?: string;
  campaignAnnouncement?: AnnouncementItem | null;
}

export const DashboardGreeting: React.FC<DashboardGreetingProps> = ({
  user: propUser,
  profile: propProfile,
  latestQuiz,
  onResumeQuiz,
  latestMockAttempt,
  onResumeMockAttempt,
  subtitle,
  campaignAnnouncement,
}) => {
  const navigate = useNavigate();
  const prefetchRoute = useIntentPrefetch();
  const { user: authUser, profile: authProfile } = useAuth();
  const user = propUser ?? authUser;
  const profile = propProfile ?? authProfile;
  const mindyBtnRef = React.useRef<HTMLButtonElement>(null);
  const [isMindyFlying, setIsMindyFlying] = React.useState(false);
  const isFlyingRef = React.useRef(false);

  React.useEffect(() => {
    return () => {
      isFlyingRef.current = false;
    };
  }, []);

  const displayName = getUserDisplayName(profile, user, "Aspirant");

  const latestQuizExam = React.useMemo(() => {
    if (!latestQuiz) return null;
    const examFilters = (latestQuiz.filters as any)?.examName || (latestQuiz.state as any)?.filters?.examName;
    if (examFilters) {
      const filterNames = Array.isArray(examFilters) ? examFilters : [examFilters];
      for (const exam of CANONICAL_EXAMS) {
        if (exam.dbExamNames.some(name => filterNames.includes(name))) {
          return exam;
        }
      }
    }
    const questions = latestQuiz.questions || (latestQuiz.state as any)?.activeQuestions || [];
    if (questions.length > 0) {
      for (const q of questions) {
        const rawExam = q.examName || q.sourceInfo?.examName || (q as any)?.properties?.examName;
        if (rawExam) {
          for (const exam of CANONICAL_EXAMS) {
            if (matchesCanonicalExam(exam, rawExam)) {
              return exam;
            }
          }
        }
      }
    }
    return null;
  }, [latestQuiz]);

  const resumeTarget = React.useMemo(() => {
    const activeMock = latestMockAttempt?.status === 'in_progress' ? latestMockAttempt : null;
    if (activeMock && latestQuiz) {
      const parsedMockMs = Date.parse(activeMock.activityAt);
      const mockMs = Number.isFinite(parsedMockMs) ? parsedMockMs : 0;
      const quizMs = latestQuiz.createdAt || 0;
      return mockMs >= quizMs
        ? { kind: 'mock' as const, item: activeMock }
        : { kind: 'quiz' as const, quiz: latestQuiz };
    }
    if (activeMock) {
      return { kind: 'mock' as const, item: activeMock };
    }
    if (latestQuiz) {
      return { kind: 'quiz' as const, quiz: latestQuiz };
    }
    return null;
  }, [latestMockAttempt, latestQuiz]);

  const { data: bookmarkCount = 0 } = useQuery({
    queryKey: ['dashboard-bookmark-count', user?.id],
    queryFn: async () => {
      const all = await db.getAllBookmarks().catch(() => []);
      if (all && all.length > 0) return all.length;
      if (user) {
        const { data: remoteBookmarks } = await supabase
          .from('user_bookmarks')
          .select('question_id')
          .eq('user_id', user.id);
        if (remoteBookmarks && remoteBookmarks.length > 0) {
          const ids = remoteBookmarks.map((b: any) => b.question_id);
          const fullQuestions = await fetchQuestionsByIds(ids);
          if (typeof (db as { saveBookmarksBatch?: (qs: any[]) => Promise<void> }).saveBookmarksBatch === 'function') {
            await (db as { saveBookmarksBatch: (qs: any[]) => Promise<void> }).saveBookmarksBatch(fullQuestions);
          } else {
            for (const q of fullQuestions) {
              await db.saveBookmark(q, { skipRemotePush: true });
            }
          }
          return fullQuestions.length;
        }
      }
      return 0;
    },
    staleTime: 1000 * 60 * 2,
  });

  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good Morning";
    if (hour < 18) return "Good Afternoon";
    return "Good Evening";
  };

  const handleResumeClick = () => {
    if (!resumeTarget) return;
    triggerHaptic('medium');
    if (resumeTarget.kind === 'mock') {
      if (onResumeMockAttempt) {
        onResumeMockAttempt(resumeTarget.item);
      } else {
        navigate(ROUTES.TEST_SERIES.EXAM_RUNNER(resumeTarget.item.testId), {
          state: { returnTo: ROUTES.DASHBOARD, resumeAttemptId: resumeTarget.item.attemptId },
        });
      }
      return;
    }
    onResumeQuiz(resumeTarget.quiz);
  };

  const mockModeLabel =
    resumeTarget?.kind === 'mock'
      ? resumeTarget.item.attemptMode === 'instant'
        ? 'Learning'
        : 'Mock'
      : null;

  const resumeBadgeLabel =
    resumeTarget?.kind === 'mock'
      ? resumeTarget.item.categoryName
        ? `${resumeTarget.item.categoryName} • ${mockModeLabel}`
        : mockModeLabel || 'Mock'
      : resumeTarget?.kind === 'quiz'
      ? latestQuizExam?.shortCode || null
      : null;

  const resumeSubtitle =
    resumeTarget?.kind === 'mock'
      ? resumeTarget.item.categoryName
        ? `${resumeTarget.item.categoryName} • ${resumeTarget.item.testName} (${mockModeLabel})`
        : `${resumeTarget.item.testName} (${mockModeLabel})`
      : resumeTarget?.kind === 'quiz'
      ? latestQuizExam
        ? `${latestQuizExam.shortCode} • ${resumeTarget.quiz.name || "Paused Quiz"}`
        : resumeTarget.quiz.name || "Paused Quiz"
      : "no quiz in progress";

  return (
    <div className="relative z-10 w-full">
      {/* Hero Strip — Greeting + Action Buttons in one unified card */}
      <div className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-md rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)] dark:shadow-none p-3.5 sm:p-4.5">
        {/* Compact Greeting + Subtle Mindy Companion Presence (DEC-0029 4-Section Home Preserved) */}
        <div className="flex items-center justify-between gap-2 mb-2.5 sm:mb-3 pl-0.5">
          <div className="min-w-0 flex-1">
            <h2 className="text-[13px] sm:text-base font-bold text-slate-700 dark:text-slate-300 tracking-tight truncate">
              {getGreeting()},{" "}
              <span className="font-bold text-slate-800 dark:text-white">
                {displayName}
              </span>{" "}
              👋
            </h2>
            {subtitle?.trim() && (
              <p
                data-testid="dashboard-greeting-subtitle"
                className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 truncate mt-0.5"
              >
                {subtitle.trim()}
              </p>
            )}
          </div>
          <button
            ref={mindyBtnRef}
            type="button"
            data-testid="dashboard-mindy-launch-btn"
            onPointerDown={() => prefetchRoute('ai')}
            onFocus={() => prefetchRoute('ai')}
            onClick={() => {
              if (isFlyingRef.current) return;
              triggerHaptic('selection');
              prefetchRoute('ai');
              const btnEl = mindyBtnRef.current;
              const avatarEl = btnEl?.querySelector<HTMLElement>('[data-testid="mindy-avatar-portrait"]') ?? btnEl;
              if (!avatarEl) {
                navigateWithViewTransition(navigate, ROUTES.AI);
                return;
              }
              const rect = avatarEl.getBoundingClientRect();
              isFlyingRef.current = true;
              setIsMindyFlying(true);
              const started = triggerMindyOrbFlight({
                sourceRect: {
                  left: rect.left,
                  top: rect.top,
                  width: rect.width,
                  height: rect.height,
                },
                state: 'cheering',
                onComplete: () => {
                  isFlyingRef.current = false;
                  setIsMindyFlying(false);
                  navigateWithViewTransition(navigate, ROUTES.AI);
                },
                onCancel: () => {
                  isFlyingRef.current = false;
                  setIsMindyFlying(false);
                },
              });
              if (!started) {
                isFlyingRef.current = false;
                setIsMindyFlying(false);
              }
            }}
            aria-label="Open Mindy 3D AI Companion"
            className="min-h-[44px] min-w-[44px] -my-2 -mr-1 px-2.5 rounded-full inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 active:scale-95 transition-all shrink-0"
          >
            <span
              className="inline-flex transition-opacity duration-150"
              style={{ opacity: isMindyFlying ? 0 : 1 }}
            >
              <MindFlowAiIcon
                variant="companion"
                crewId="milo"
                size="md"
                state={resumeTarget || bookmarkCount > 0 ? 'cheering' : 'waving'}
              />
            </span>
            <span className="hidden xs:inline sm:inline">Ask Mindy</span>
          </button>
        </div>

        {/* Linked Campaign Announcement Highlight (stays inside Section 1, DEC-0029) */}
        {campaignAnnouncement && (() => {
          const rawRoute = campaignAnnouncement.targetRoute?.trim() || '';
          const safeRoute = rawRoute && isSafeHttpOrInternalUrl(rawRoute) ? rawRoute : '';
          const isInternal = safeRoute.startsWith('/') && !safeRoute.startsWith('//');
          const content = (
            <>
              <span className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <Megaphone className="w-4 h-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1 text-left">
                <span className="block text-[11px] sm:text-xs font-bold text-amber-950 dark:text-amber-100 truncate">
                  {campaignAnnouncement.title || 'Campaign Highlight'}
                </span>
                {campaignAnnouncement.message && (
                  <span className="block text-[10px] sm:text-[11px] text-amber-800/90 dark:text-amber-200/80 truncate">
                    {campaignAnnouncement.message}
                  </span>
                )}
              </span>
              {safeRoute && (
                <ChevronRight className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0" aria-hidden="true" />
              )}
            </>
          );

          return safeRoute ? (
            <button
              type="button"
              data-testid="dashboard-campaign-highlight"
              onClick={() => {
                triggerHaptic('light');
                if (isInternal) {
                  navigate(safeRoute);
                } else {
                  window.open(safeRoute, '_blank', 'noopener,noreferrer');
                }
              }}
              className="w-full min-h-[44px] mb-2.5 sm:mb-3 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200/90 dark:border-amber-800/60 flex items-center gap-2.5 hover:bg-amber-100/80 dark:hover:bg-amber-900/40 active:scale-95 transition-all touch-manipulation cursor-pointer"
            >
              {content}
            </button>
          ) : (
            <div
              data-testid="dashboard-campaign-highlight"
              className="w-full min-h-[44px] mb-2.5 sm:mb-3 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200/90 dark:border-amber-800/60 flex items-center gap-2.5"
            >
              {content}
            </div>
          );
        })()}

        {/* Action Buttons Grid — inside the hero strip */}
        <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5">
          {/* Today's Plan */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              navigate(ROUTES.TODAYS_PLAN || "/todays-plan");
            }}
            className="group relative flex flex-col items-center justify-center min-h-[44px] p-2 sm:p-3 text-center rounded-xl bg-white dark:bg-slate-900 border border-indigo-200/80 dark:border-indigo-800/60 hover:border-indigo-400 dark:hover:border-indigo-600 shadow-xs hover:shadow-sm transition-all w-full cursor-pointer active:scale-95 active:brightness-95 select-none touch-manipulation overflow-hidden"
          >
            <div className="absolute inset-0 bg-gradient-to-br from-indigo-500/10 via-violet-500/5 to-transparent pointer-events-none" />
            <div className="relative z-10 w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border border-indigo-200/70 dark:border-indigo-800/50 bg-white dark:bg-slate-800 shadow-xs group-hover:scale-105 transition-transform mb-1.5">
              <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            </div>
            <span className="relative z-10 font-bold text-[10px] leading-tight sm:text-xs text-slate-800 dark:text-slate-200 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
              Today's Plan
            </span>
            <span className="relative z-10 block text-[8px] leading-tight sm:text-[9px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">
              your 5 min plan
            </span>
          </button>

          {/* Saved Questions */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              navigate(ROUTES.QUIZ.BOOKMARKS);
            }}
            className="group relative flex flex-col items-center justify-center min-h-[44px] p-2 sm:p-3 text-center rounded-xl bg-white dark:bg-slate-900 border border-amber-200/80 dark:border-amber-800/60 hover:border-amber-400 dark:hover:border-amber-600 shadow-xs hover:shadow-sm transition-all w-full cursor-pointer active:scale-95 active:brightness-95 select-none touch-manipulation overflow-hidden"
          >
            <div className="absolute inset-0 bg-gradient-to-br from-amber-500/10 via-yellow-500/5 to-transparent pointer-events-none" />
            <div className="relative z-10 w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border border-amber-200/70 dark:border-amber-800/50 bg-white dark:bg-slate-800 shadow-xs group-hover:scale-105 transition-transform mb-1.5">
              <Bookmark className="w-4 h-4 text-amber-600 dark:text-amber-400" />
            </div>
            <span className="relative z-10 font-bold text-[10px] leading-tight sm:text-xs text-slate-800 dark:text-slate-200 group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors">
              Saved Questions
            </span>
            <span className="relative z-10 block text-[8px] leading-tight sm:text-[9px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">
              {bookmarkCount > 0 ? `${bookmarkCount} saved Qs` : "saved questions"}
            </span>
          </button>

          {/* Resume Quiz */}
          <button
            type="button"
            onClick={handleResumeClick}
            disabled={!resumeTarget}
            className={`group relative flex flex-col items-center justify-center min-h-[44px] p-2 sm:p-3 rounded-xl transition-all text-center w-full active:scale-95 active:brightness-95 select-none touch-manipulation overflow-hidden ${
              resumeTarget
                ? "bg-white dark:bg-slate-900 border border-violet-200/80 dark:border-violet-800/60 hover:border-violet-400 dark:hover:border-violet-600 cursor-pointer shadow-xs hover:shadow-sm"
                : "bg-slate-50/80 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/50 opacity-50 cursor-not-allowed"
            }`}
          >
            {resumeTarget && (
              <div className="absolute inset-0 bg-gradient-to-br from-violet-500/12 via-indigo-500/5 to-transparent pointer-events-none" />
            )}
            {resumeTarget && resumeBadgeLabel && (
              <div className="absolute top-1 right-1 z-20 max-w-[75%]">
                <span className="block truncate text-[7px] font-bold px-1.5 py-0.5 rounded-full bg-violet-100 dark:bg-violet-900/60 text-violet-700 dark:text-violet-300 border border-violet-200/50">
                  {resumeBadgeLabel}
                </span>
              </div>
            )}
            <div className={`relative z-10 w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
              resumeTarget
                ? "border-violet-200/70 dark:border-violet-800/50 bg-white dark:bg-slate-800 shadow-xs group-hover:scale-105 text-violet-600 dark:text-violet-400"
                : "border-slate-200/60 dark:border-slate-700/40 bg-slate-100 dark:bg-slate-800/60 text-slate-400"
            } transition-transform mb-1.5`}>
              <Play className="w-4 h-4 fill-current ml-0.5" />
            </div>
            <span
              className={`relative z-10 font-bold text-[10px] leading-tight sm:text-xs transition-colors ${resumeTarget ? "text-slate-800 dark:text-slate-200 group-hover:text-violet-600 dark:group-hover:text-violet-400" : "text-slate-500 dark:text-slate-400"}`}
            >
              Resume Quiz
            </span>
            <span
              className={`relative z-10 block text-[8px] leading-tight sm:text-[9px] font-medium truncate w-full mt-0.5 ${resumeTarget ? "text-violet-600/80 dark:text-violet-400/80" : "text-slate-400 dark:text-slate-500"}`}
            >
              {resumeSubtitle}
            </span>
          </button>

          {/* Quiz History */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              navigate(`${ROUTES.QUIZ.LIBRARY}?tab=attempted`);
            }}
            className="group relative flex flex-col items-center justify-center min-h-[44px] p-2 sm:p-3 text-center rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-800/60 hover:border-emerald-400 dark:hover:border-emerald-600 shadow-xs hover:shadow-sm transition-all w-full cursor-pointer active:scale-95 active:brightness-95 select-none touch-manipulation overflow-hidden"
          >
            <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/10 via-teal-500/5 to-transparent pointer-events-none" />
            <div className="relative z-10 w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border border-emerald-200/70 dark:border-emerald-800/50 bg-white dark:bg-slate-800 shadow-xs group-hover:scale-105 transition-transform mb-1.5">
              <FolderClock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <span className="relative z-10 font-bold text-[10px] leading-tight sm:text-xs text-slate-800 dark:text-slate-200 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
              Quiz History
            </span>
            <span className="relative z-10 block text-[8px] leading-tight sm:text-[9px] text-slate-400 dark:text-slate-500 font-medium mt-0.5">
              history & saved
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
