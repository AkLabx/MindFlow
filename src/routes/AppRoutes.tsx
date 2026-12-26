import { ROUTES } from '@/config';
import { NavigationManager, RouteAccessType } from '../lib/navigation';
import { IntentPolicy } from '../lib/navigation/policies/IntentPolicy';
import React, { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation, Outlet } from 'react-router-dom';
import { QuizProvider, useQuizContext } from '@/features/quiz/context/QuizContext';
import { useFlashcardStore } from '@/features/quiz/stores/useFlashcardStore';
import { AppLayout } from '@/layouts/AppLayout';
import { useAuth } from '@/features/auth';
import { SynapticLoader } from '../components/ui/SynapticLoader';


import { ErrorBoundary } from '../providers/ErrorBoundary';
import { OnboardingFlow } from '../features/onboarding/pages/OnboardingFlow';
import { useHardwareBackButton, resolveSafeReturnPath } from '../hooks/useHardwareBackButton';
import { useNotificationStore } from '../stores/useNotificationStore';

// Lazy Loaded Components for Code Splitting
// Groups: Main UI, Quiz Flow, Flashcard Flow, Auth Flow
const CommunityFeed = lazy(() => import('../features/community/pages/CommunityFeed').then(m => ({ default: m.CommunityFeed })));
const ChatRooms = lazy(() => import('../features/community/pages/ChatRooms').then(m => ({ default: m.ChatRooms })));
const ActiveChatRoom = lazy(() => import('../features/community/pages/ActiveChatRoom').then(m => ({ default: m.ActiveChatRoom })));
const ReelsFeed = lazy(() => import('../features/community/pages/ReelsFeed').then(m => ({ default: m.ReelsFeed })));
const ReelCommentsPage = lazy(() => import('../features/community/pages/ReelCommentsPage').then(m => ({ default: m.ReelCommentsPage })));
const CommunitySearch = lazy(() => import('../features/community/pages/CommunitySearch').then(m => ({ default: m.CommunitySearch })));
const UserProfile = lazy(() => import('../features/community/pages/UserProfile').then(m => ({ default: m.UserProfile })));
const PostPage = lazy(() => import('../features/community/pages/PostPage').then(m => ({ default: m.PostPage })));



const SchoolHomePage = lazy(() => import('../pages/SchoolHomePage').then(m => ({ default: m.SchoolHomePage })));
const UploadCustomQuizPage = lazy(() => import('../features/quiz/pages/UploadCustomQuizPage').then(m => ({ default: m.UploadCustomQuizPage })));

const SchoolDownloads = lazy(() => import('../features/school/SchoolDownloads').then(m => ({ default: m.SchoolDownloads })));
const Dashboard = lazy(() => import('../pages/DashboardPage').then(m => ({ default: m.DashboardPage })));
const SubjectsPage = lazy(() => import('../features/dashboard').then(m => ({ default: m.SubjectsPage })));
const SubjectHubPage = lazy(() => import('../features/dashboard/pages/subject/SubjectHubPage').then(m => ({ default: m.SubjectHubPage })));
const SubjectTopicsPage = lazy(() => import('../features/dashboard/pages/subject/SubjectTopicsPage').then(m => ({ default: m.SubjectTopicsPage })));
const McqsQuizHome = lazy(() => import('../pages/McqsQuizHomePage').then(m => ({ default: m.McqsQuizHomePage })));
const TodaysPlanPage = lazy(() => import('../pages/TodaysPlanPage').then(m => ({ default: m.TodaysPlanPage })));
const DailyMissionPage = lazy(() => import('../pages/DailyMissionPage').then(m => ({ default: m.DailyMissionPage })));
const EnglishHub = lazy(() => import('../features/english').then(m => ({ default: m.EnglishHub })));
const QuizConfig = lazy(() => import('../features/quiz/components/QuizConfig').then(m => ({ default: m.QuizConfig })));
const QuizLibrary = lazy(() => import('../features/quiz/components/QuizLibrary').then(m => ({ default: m.QuizLibrary })));
const MistakeNotebookPage = lazy(() => import('../features/mistakes').then(m => ({ default: m.MistakeNotebookPage })));

const PerformanceAnalytics = lazy(() => import('../features/quiz/components/PerformanceAnalytics').then(m => ({ default: m.PerformanceAnalytics })));
const BookmarksPage = lazy(() => import('../pages/BookmarksPage').then(m => ({ default: m.BookmarksPage })));
const IdiomsConfig = lazy(() => import('../features/vocab/idioms/IdiomsConfig').then(m => ({ default: m.IdiomsConfig })));
const OWSConfig = lazy(() => import('../features/vocab/ows/OWSConfig').then(m => ({ default: m.OWSConfig })));
const LiveQuizRoom = lazy(() => import('../features/quiz/live/LiveQuizRoom').then(m => ({ default: m.LiveQuizRoom })));
const AsciiArtHub = lazy(() => import('../features/tools/ascii-art/AsciiArtHub'));
const NumberArt = lazy(() => import('../features/tools/ascii-art/number-art/NumberArt'));
const InvisibleInk = lazy(() => import('../features/tools/ascii-art/invisible-ink/InvisibleInk'));
const MyStego = lazy(() => import('../features/tools/ascii-art/stego/MyStego'));
const SynonymsConfig = lazy(() => import('../features/vocab/synonyms/SynonymsConfig').then(m => ({ default: m.SynonymsConfig })));
const SynonymsHub = lazy(() => import('../features/vocab/synonyms/SynonymsHub').then(m => ({ default: m.SynonymsHub })));
const OWSHub = lazy(() => import('../features/vocab/ows/OWSHub').then(m => ({ default: m.OWSHub })));
const IdiomsHub = lazy(() => import('../features/vocab/idioms/IdiomsHub').then(m => ({ default: m.IdiomsHub })));
const SynonymClusterList = lazy(() => import('../features/vocab/synonyms/components/SynonymClusterList').then(m => ({ default: m.SynonymClusterList })));

const BlueprintPreviewWrapper = lazy(() => import('../features/blueprints/components/BlueprintPreviewWrapper').then(m => ({ default: m.BlueprintPreviewWrapper })));
const ExamBlueprintsHub = lazy(() => import('../pages/ExamBlueprintsHubPage').then(m => ({ default: m.ExamBlueprintsHubPage })));

const AdminLayout = lazy(() => import('../features/admin/layouts/AdminLayout').then(m => ({ default: m.AdminLayout || m.default })));
const AdminOverviewPage = lazy(() => import('../features/admin/overview/pages/AdminOverviewPage').then(m => ({ default: m.AdminOverviewPage || m.default })));
const AdminUsersPage = lazy(() => import('../features/admin/users/pages/AdminUsersPage').then(m => ({ default: m.AdminUsersPage || m.default })));
const AdminQuestionsPage = lazy(() => import('../features/admin/questions/pages/AdminQuestionsPage').then(m => ({ default: m.AdminQuestionsPage || m.default })));
const AdminVocabPage = lazy(() => import('../features/admin/vocab/pages/AdminVocabPage').then(m => ({ default: m.AdminVocabPage || m.default })));
const AdminReportsQueue = lazy(() => import('../features/admin/components/AdminReportsQueue').then(m => ({ default: m.AdminReportsQueue })));
const AdminHomePage = lazy(() => import('../pages/AdminHomePage').then(m => ({ default: m.AdminHomePage })));
const AppConfigHub = lazy(() => import('../features/admin/app-config/pages/AppConfigHub').then(m => ({ default: m.AppConfigHub })));
const AdminManageMaterials = lazy(() => import('../features/admin/components/AdminManageMaterials').then(m => ({ default: m.AdminManageMaterials })));
const AdminUploadGK = lazy(() => import("../features/admin/components/AdminUploadGK").then(m => ({ default: m.AdminUploadGK })));
const AdminUploadOWS = lazy(() => import("../features/admin/components/AdminUploadOWS").then(m => ({ default: m.AdminUploadOWS })));
const AdminUploadIdioms = lazy(() => import("../features/admin/components/AdminUploadIdioms").then(m => ({ default: m.AdminUploadIdioms })));
const AdminUploadSynonyms = lazy(() => import("../features/admin/components/AdminUploadSynonyms").then(m => ({ default: m.AdminUploadSynonyms })));
const AdminEnrichmentControlCenter = lazy(() => import("../features/admin/enrichment/pages/AdminEnrichmentControlCenter").then(m => ({ default: m.AdminEnrichmentControlCenter })));
const AdminUploadMaterials = lazy(() => import('../features/admin/components/AdminUploadMaterials').then(m => ({ default: m.AdminUploadMaterials })));
const AdminContentStudio = lazy(() => import("../features/admin/content/pages/AdminContentStudio").then(m => ({ default: m.AdminContentStudio })));

const AdminTestSeriesDashboard = lazy(() => import('../features/admin/test-series/pages/AdminTestSeriesDashboard').then(m => ({ default: m.AdminTestSeriesDashboard })));
const AdminTestBuilderPage = lazy(() => import('../features/admin/test-series/pages/AdminTestBuilderPage').then(m => ({ default: m.AdminTestBuilderPage })));
const ExamCategoriesPage = lazy(() => import('../features/mock-tests/pages/ExamCategoriesPage').then(m => ({ default: m.ExamCategoriesPage })));
const ExamPreparedMockTestsPage = lazy(() => import('../features/mock-tests/pages/ExamPreparedMockTestsPage').then(m => ({ default: m.ExamPreparedMockTestsPage })));
const TestSeriesPage = lazy(() => import('../features/mock-tests/pages/TestSeriesPage').then(m => ({ default: m.TestSeriesPage })));
const TestsListPage = lazy(() => import('../features/mock-tests/pages/TestsListPage').then(m => ({ default: m.TestsListPage })));
const TestDetailPage = lazy(() => import('../features/mock-tests/pages/TestDetailPage').then(m => ({ default: m.TestDetailPage })));
const PreparedMockExamPage = lazy(() => import('../features/mock-tests/pages/PreparedMockExamPage').then(m => ({ default: m.PreparedMockExamPage })));
const PreparedMockResultPage = lazy(() => import('../features/mock-tests/pages/PreparedMockResultPage').then(m => ({ default: m.PreparedMockResultPage })));
const PreparedMockSolutionPage = lazy(() => import('../features/mock-tests/pages/PreparedMockSolutionPage').then(m => ({ default: m.PreparedMockSolutionPage })));
const PurchasedCoursesPage = lazy(() => import('../features/mock-tests/pages/PurchasedCoursesPage').then(m => ({ default: m.PurchasedCoursesPage })));
const AdminNotifications = lazy(() => import('../features/notifications/admin/AdminNotifications').then(m => ({ default: m.AdminNotifications })));
const AdminFinancialsPage = lazy(() => import('../features/admin/financials/pages/AdminFinancialsPage').then(m => ({ default: m.AdminFinancialsPage })));
const AdminAnalyticsPage = lazy(() => import('../features/admin/analytics/pages/AdminAnalyticsPage').then(m => ({ default: m.AdminAnalyticsPage || m.default })));
const NotificationsPage = lazy(() => import('../pages/NotificationsPage').then(m => ({ default: m.NotificationsPage })));

const SynonymQuizSession = lazy(() => import('../features/vocab/synonyms/components/SynonymQuizSession').then(m => ({ default: m.SynonymQuizSession })));
const SynonymPhase1Session = lazy(() => import('../features/vocab/synonyms/components/SynonymPhase1Session').then(m => ({ default: m.SynonymPhase1Session })));

const SynonymFlashcardSession = lazy(() => import("../features/vocab/synonyms/components/SynonymFlashcardSession").then(m => ({ default: m.SynonymFlashcardSession })));
const GodQuizResult = lazy(() => import('../features/quiz/components/GodQuizResult').then(m => ({ default: m.GodQuizResult })));
const CustomQuizResultPage = lazy(() => import('../features/quiz/pages/CustomQuizResultPage').then(m => ({ default: m.CustomQuizResultPage })));
const CustomQuizSolutionPage = lazy(() => import('../features/quiz/pages/CustomQuizSolutionPage').then(m => ({ default: m.CustomQuizSolutionPage })));
const FlashcardSummary = lazy(() => import('../features/flashcards/components/FlashcardSummary').then(m => ({ default: m.FlashcardSummary })));
const AboutUs = lazy(() => import('../features/about/components/AboutUs').then(m => ({ default: m.AboutUs })));
const DeveloperProfile = lazy(() => import('../features/about/components/DeveloperProfile').then(m => ({ default: m.DeveloperProfile })));
const AalokProfile = lazy(() => import('../features/about/components/AalokProfile').then(m => ({ default: m.AalokProfile })));
const TeamMemberProfile = lazy(() => import('../features/about/components/TeamMemberProfile').then(m => ({ default: m.TeamMemberProfile })));

const TermsOfUse = lazy(() => import('../pages/TermsOfUse').then(m => ({ default: m.TermsOfUse })));
const PrivacyPolicy = lazy(() => import('../pages/PrivacyPolicy').then(m => ({ default: m.PrivacyPolicy })));
const PublicDeletionRequest = lazy(() => import('../pages/PublicDeletionRequest').then(m => ({ default: m.PublicDeletionRequest })));
const ToolsHome = lazy(() => import('../features/tools/ToolsHome'));

const AIHome = lazy(() => import('../features/ai/AIHome').then(m => ({ default: m.AIHome })));

const AIChatPage = lazy(() => import('../features/ai/chat/AIChatPage').then(m => ({ default: m.AIChatPage })));
const AITalkPage = lazy(() => import('../features/ai/talk/AITalkPage').then(m => ({ default: m.AITalkPage })));

const QuizPdfPptGenerator = lazy(() => import('../features/tools/quiz-pdf-ppt-generator/QuizPdfPptGenerator').then(module => ({ default: module.QuizPdfPptGenerator })));
const FlashcardMaker = lazy(() => import('../features/tools/flashcard-maker/FlashcardMaker'));
const BilingualPdfMaker = lazy(() => import('../features/tools/bilingual-pdf-maker/BilingualPdfMaker'));
const TextExporter = lazy(() => import('../features/tools/text-exporter/TextExporter'));
const AnswerKeyCalculator = lazy(() => import('../features/tools/answer-key-engine').then(m => ({ default: m.AnswerKeyCalculator })));

// Immersive Session Views (No standard layout)
const LearningSession = lazy(() => import('../features/quiz/learning/LearningSession').then(m => ({ default: m.LearningSession })));
const MockSession = lazy(() => import('../features/quiz/mock/MockSession').then(m => ({ default: m.MockSession })));
const GodModeSession = lazy(() => import('../features/quiz/mock/GodModeSession').then(m => ({ default: m.GodModeSession })));
const IdiomSession = lazy(() => import('../features/vocab/idioms/components/IdiomSession').then(m => ({ default: m.IdiomSession })));
const OWSSession = lazy(() => import('../features/vocab/ows/components/OWSSession').then(m => ({ default: m.OWSSession })));

// Vocab Libraries
const VocabLibraryPage = lazy(() => import('../features/vocab/components/VocabLibrary').then(m => ({ default: m.VocabLibrary })));

const DeckSessionGuard = lazy(() => import('../features/vocab/components/DeckSessionGuard').then(m => ({ default: m.DeckSessionGuard })));
const DeckSession = lazy(() => import('../features/vocab/components/DeckSession').then(m => ({ default: m.DeckSession })));
const VocabResult = lazy(() => import('../features/vocab/components/VocabResult').then(m => ({ default: m.VocabResult })));



// Auth & User Management
import AuthPage from '../features/auth/components/AuthPage';
import SignupPage from '../features/auth/components/SignupPage';
const ResetPasswordPage = lazy(() => import('../features/auth/components/ResetPasswordPage'));
const ProfilePage = lazy(() => import('../features/auth/components/ProfilePage'));
const AiUsagePage = lazy(() => import('../features/ai/quota/pages/AiUsagePage'));
const SettingsPage = lazy(() => import('../features/auth/components/SettingsPage'));
const MyReportsPage = lazy(() => import('../features/settings/components/MyReportsPage').then(m => ({ default: m.MyReportsPage })));
const DeleteAccountPage = lazy(() => import('../features/settings/components/DeleteAccountPage').then(m => ({ default: m.DeleteAccountPage })));
const SubscriptionPage = lazy(() => import('../features/auth/components/SubscriptionPage'));
const SupportPage = lazy(() => import('../features/auth/components/SupportPage'));

/**
 * The inner routing logic wrapped in the QuizContext context.
 *
 * Maps URL paths to components and connects navigation actions from the `useQuizContext` hook.
 */
const AppPreferencesPage = lazy(() => import('@/features/settings').then(m => ({ default: m.AppPreferencesPage })));
import { QuizSessionGuard } from '@/features/quiz/components/QuizSessionGuard';
import { ResultGuard } from '@/features/quiz/components/ResultGuard';
import { supabase } from '../lib/supabase';
import { ShareGatekeeper } from '@/features/quiz/components/ShareGatekeeper';
import { resolveCustomLearningTimerPolicy } from '@/features/quiz/utils/customQuizTimer';

const AppRoutesContent: React.FC = () => {
    // Destructure all necessary state and actions from the global store
    const {
        state,
        enterHome, enterConfig, enterEnglishHome, enterIdiomsConfig, enterOWSConfig,
        enterSynonymsConfig,

        enterProfile, enterLogin, goToIntro, startQuiz,
         nextQuestion, prevQuestion, jumpToQuestion, submitSessionResults,
        restartQuiz, goHome, pauseQuiz, pauseQuizLocalDurable, resumeQuiz, saveTimer, answerQuestion, toggleBookmark, useFiftyFifty,
        syncGlobalTimer
    } = useQuizContext();

    const { user, signOut, isAdmin } = useAuth();

    const handleQuizComplete = async (results: any, quizId: string) => {
        try {
            await submitSessionResults(results);
            const safeReturnTo =
                resolveSafeReturnPath(location.state) ?? `${ROUTES.QUIZ.LIBRARY}?tab=attempted`;
            navigate(ROUTES.RESULT.view(quizId), {
                replace: true,
                state: { returnTo: safeReturnTo },
            });
        } catch (error) {
            useNotificationStore.getState().showToast({
                variant: 'error',
                message: 'Submission failed. Your progress is saved locally. Please try again.',
                duration: 5000
            });
        }
    };

    const navigate = useNavigate();
    const flashcardStore = useFlashcardStore();
    const location = useLocation();

    // Handle hardware back button for Android Native Build
    useHardwareBackButton();

    // Helper: Standardized navigation wrapper
    const navTo = (path: string) => navigate(path);
    // Helper: Reset state and go to Dashboard
    const navHome = () => { goHome(); navigate(ROUTES.DASHBOARD); };
    const isRetakingRef = React.useRef(false);

    const handleReattempt = async (quizId: string, _mode: string) => {
        if (!quizId || isRetakingRef.current) return;
        isRetakingRef.current = true;
        const { showToast } = useNotificationStore.getState();
        try {
            showToast({
                variant: 'info',
                title: 'Preparing Retake',
                message: 'Starting a fresh attempt...'
            });

            const { quizCreationService } = await import('@/features/quiz/services/quizCreationService');
            const result = await quizCreationService.retakeQuiz({
                originalQuizId: quizId,
                fallbackQuiz:
                    state.quizId === quizId
                        ? {
                              id: quizId,
                              sourceQuizId: state.sourceQuizId ?? null,
                              attemptNumber: state.attemptNumber,
                              questionCount: state.activeQuestions.length,
                              name: state.quizName || 'Custom Quiz',
                              mode: state.mode,
                              filters: state.filters || ({} as any),
                              questions: state.activeQuestions,
                              state,
                          }
                        : undefined,
            });

            if (result.error || !result.quizId) {
                throw new Error(result.error || 'Could not create a retake session.');
            }

            const targetMode = result.mode === 'god' && !isAdmin ? 'learning' : result.mode;
            const safeReturnTo =
                resolveSafeReturnPath(location.state) ?? `${ROUTES.QUIZ.LIBRARY}?tab=attempted`;
            navigate(`/quiz/session/${targetMode}/${result.quizId}`, {
                replace: true,
                state: { returnTo: safeReturnTo },
            });
        } catch (err: any) {
            console.error('Error reattempting quiz:', err);
            showToast({
                variant: 'error',
                title: 'Retake Failed',
                message: err?.message || 'Could not create a retake session.'
            });
        } finally {
            isRetakingRef.current = false;
        }
    };

    return (
        <Suspense fallback={
            location.pathname === '/'
                ? (
                    <div className="min-h-[100dvh] w-full flex flex-col items-center justify-center p-6 bg-slate-50 dark:bg-slate-900 overflow-hidden relative">
                        <div className="absolute top-0 left-1/4 w-[50vw] h-[50vw] bg-indigo-500/10 rounded-full blur-3xl opacity-50 pointer-events-none"></div>
                        <div className="absolute top-0 right-1/4 w-[50vw] h-[50vw] bg-purple-500/10 rounded-full blur-3xl opacity-50 pointer-events-none"></div>
                        <div className="w-full max-w-md animate-pulse">
                            <div className="h-64 bg-slate-200/50 dark:bg-slate-800/50 rounded-3xl mb-8"></div>
                            <div className="h-12 bg-slate-200/50 dark:bg-slate-800/50 rounded-xl mb-4"></div>
                            <div className="h-12 bg-slate-200/50 dark:bg-slate-800/50 rounded-xl mb-4"></div>
                            <div className="h-12 bg-slate-200/50 dark:bg-slate-800/50 rounded-xl"></div>
                        </div>
                    </div>
                )
                : <div className="min-h-screen w-full flex items-center justify-center bg-transparent"><SynapticLoader size="xl" /></div>
        }>
            <Routes>
                {/* --- Public / Landing Route --- */}
                <Route path={ROUTES.ONBOARDING} element={<NavigationManager key="auth-onboarding" type={RouteAccessType.AUTHENTICATED}><OnboardingFlow /></NavigationManager>} />

                <Route path={ROUTES.HOME} element={
                    <NavigationManager key="guest-home" type={RouteAccessType.GUEST_ONLY}>
                            <AuthPage onBack={() => {}} />
                    </NavigationManager>
                } />
                <Route path={ROUTES.LOGIN} element={<Navigate to={ROUTES.HOME} replace />} />
                <Route path={ROUTES.SIGNUP} element={<NavigationManager key="guest-signup" type={RouteAccessType.GUEST_ONLY}><SignupPage /></NavigationManager>} />
                <Route path={ROUTES.RESET_PASSWORD} element={<NavigationManager key="auth-reset-password" type={RouteAccessType.AUTHENTICATED}><Suspense fallback={<SynapticLoader />}><ResetPasswordPage /></Suspense></NavigationManager>} />

                                {/* --- Legal Routes (Unprotected, No AppLayout) --- */}
                    <Route path={ROUTES.ABOUT.TERMS_OF_USE} element={<Suspense fallback={<SynapticLoader />}><TermsOfUse /></Suspense>} />
                    <Route path={ROUTES.ABOUT.PRIVACY_POLICY} element={<Suspense fallback={<SynapticLoader />}><PrivacyPolicy /></Suspense>} />
                    <Route path={ROUTES.PUBLIC_DELETION_REQUEST} element={<Suspense fallback={<SynapticLoader />}><PublicDeletionRequest /></Suspense>} />

                {/* --- Standard Application Routes (Wrapped in AppLayout) --- */}
                <Route element={<NavigationManager key="auth-applayout" type={RouteAccessType.AUTHENTICATED}><AppLayout /></NavigationManager>}>
                                        <Route path={ROUTES.DASHBOARD} element={<Dashboard />} />
                    <Route path={ROUTES.DASHBOARD_SUBJECTS} element={<Suspense fallback={<SynapticLoader />}><SubjectsPage /></Suspense>} />
                    <Route path={ROUTES.SUBJECT.ROOT} element={<Suspense fallback={<SynapticLoader />}><SubjectHubPage /></Suspense>} />
                    <Route path={ROUTES.SUBJECT_TOPICS.ROOT} element={<Suspense fallback={<SynapticLoader />}><SubjectTopicsPage /></Suspense>} />
                    <Route path={ROUTES.TODAYS_PLAN} element={<Suspense fallback={<SynapticLoader />}><TodaysPlanPage /></Suspense>} />
                    <Route path={ROUTES.DAILY_MISSION} element={<Suspense fallback={<SynapticLoader />}><DailyMissionPage /></Suspense>} />
                    <Route path={ROUTES.MCQS} element={<Suspense fallback={<SynapticLoader />}><McqsQuizHome onBack={() => { navigate(ROUTES.DASHBOARD); }} /></Suspense>} />
                    <Route path={ROUTES.MCQS_UPLOAD_CUSTOM} element={<Suspense fallback={<SynapticLoader />}><UploadCustomQuizPage /></Suspense>} />

                    <Route path={ROUTES.ENGLISH} element={<Suspense fallback={<SynapticLoader />}><EnglishHub /></Suspense>} />
                    <Route path={ROUTES.PROFILE.ROOT} element={<Suspense fallback={<SynapticLoader />}><ProfilePage onNavigateToSettings={() => navigate(ROUTES.SETTINGS.ROOT)} onSignOut={() => { IntentPolicy.clearIntent(); navigate('/'); }} /></Suspense>} />
                    <Route path={ROUTES.SETTINGS.ROOT} element={<Suspense fallback={<SynapticLoader />}><SettingsPage onBack={() => navigate(ROUTES.PROFILE.ROOT)} /></Suspense>} />
                    <Route path={ROUTES.SETTINGS.MY_REPORTS} element={<Suspense fallback={<SynapticLoader />}><MyReportsPage /></Suspense>} />
                    <Route path={ROUTES.SETTINGS.DELETE_ACCOUNT} element={<Suspense fallback={<SynapticLoader />}><DeleteAccountPage /></Suspense>} />
                    <Route path={ROUTES.PROFILE.SUBSCRIPTION} element={<Suspense fallback={<SynapticLoader />}><SubscriptionPage onBack={() => navigate(ROUTES.PROFILE.ROOT)} /></Suspense>} />
                    <Route path={ROUTES.PROFILE.AI_USAGE} element={<Suspense fallback={<SynapticLoader />}><AiUsagePage /></Suspense>} />
                    <Route path={ROUTES.PROFILE.PREFERENCES} element={<Suspense fallback={<SynapticLoader />}><AppPreferencesPage /></Suspense>} />
                    <Route path={ROUTES.VOCAB.SYNONYMS.CONFIG} element={<Suspense fallback={<SynapticLoader />}><SynonymsConfig onBack={() => { navigate(ROUTES.ENGLISH); }} onStart={(data: any, filters: any, mode: any) => { flashcardStore.startSynonyms(data, filters, mode); navigate(ROUTES.VOCAB.SYNONYMS.SESSION.root); }} /></Suspense>} />
                    <Route path={ROUTES.VOCAB.IDIOMS.CONFIG} element={<Suspense fallback={<SynapticLoader />}><IdiomsConfig onBack={() => { navigate(ROUTES.ENGLISH); }} onStart={(data: any, filters: any, mode: any) => { flashcardStore.startIdioms(data as any, filters, mode as "basic" | "review"); navigate(ROUTES.VOCAB.IDIOMS.SESSION.root); }} /></Suspense>} />
                    <Route path={ROUTES.VOCAB.OWS.CONFIG} element={<Suspense fallback={<SynapticLoader />}><OWSConfig onBack={() => { navigate(ROUTES.ENGLISH); }} onStart={(data: any, filters: any, mode: any) => { flashcardStore.startOWS(data, filters, mode as "basic" | "review"); navigate(ROUTES.VOCAB.OWS.SESSION.root); }} /></Suspense>} />
                    <Route path={ROUTES.TEST_SERIES.ROOT} element={<Suspense fallback={<SynapticLoader />}><ExamCategoriesPage /></Suspense>} />
                    <Route path={ROUTES.TEST_SERIES.BPSC} element={<Suspense fallback={<SynapticLoader />}><ExamPreparedMockTestsPage /></Suspense>} />
                    <Route path={ROUTES.TEST_SERIES.EXAM(':examSlug')} element={<Suspense fallback={<SynapticLoader />}><ExamPreparedMockTestsPage /></Suspense>} />
                    <Route path={ROUTES.TEST_SERIES.CATEGORY(':categoryId')} element={<Suspense fallback={<SynapticLoader />}><TestSeriesPage /></Suspense>} />
                    <Route path={ROUTES.TEST_SERIES.SERIES(':seriesId')} element={<Suspense fallback={<SynapticLoader />}><TestsListPage /></Suspense>} />
                    <Route path={ROUTES.TEST_SERIES.TEST(':testId')} element={<Suspense fallback={<SynapticLoader />}><TestDetailPage /></Suspense>} />
                    <Route path={ROUTES.TEST_SERIES.RESULT(':testId', ':attemptId')} element={<Suspense fallback={<SynapticLoader />}><PreparedMockResultPage /></Suspense>} />
                    <Route path={ROUTES.TEST_SERIES.SOLUTION(':testId', ':attemptId')} element={<Suspense fallback={<SynapticLoader />}><PreparedMockSolutionPage /></Suspense>} />
                    <Route path={ROUTES.PURCHASED} element={<Suspense fallback={<SynapticLoader />}><PurchasedCoursesPage /></Suspense>} />
                    <Route path={ROUTES.PROFILE.SUPPORT} element={<Suspense fallback={<SynapticLoader />}><SupportPage onBack={() => navigate(ROUTES.PROFILE.ROOT)} /></Suspense>} />
                    <Route path={ROUTES.QUIZ.LIBRARY} element={<Suspense fallback={<SynapticLoader />}><QuizLibrary /></Suspense>} />
                    <Route path={ROUTES.PROGRESS} element={<Suspense fallback={<SynapticLoader />}><PerformanceAnalytics /></Suspense>} />
                    <Route path={ROUTES.QUIZ.ANALYTICS} element={<Suspense fallback={<SynapticLoader />}><PerformanceAnalytics /></Suspense>} />
                    <Route path={ROUTES.QUIZ.BOOKMARKS} element={<Suspense fallback={<SynapticLoader />}><BookmarksPage /></Suspense>} />
                    <Route path={ROUTES.MISTAKE_NOTEBOOK} element={<Suspense fallback={<SynapticLoader />}><MistakeNotebookPage /></Suspense>} />
                    <Route path={ROUTES.QUIZ.MISTAKES} element={<Suspense fallback={<SynapticLoader />}><MistakeNotebookPage /></Suspense>} />
                    <Route path={ROUTES.VOCAB.SYNONYMS.ROOT} element={<Suspense fallback={<SynapticLoader />}><SynonymsHub onBack={() => navigate(ROUTES.ENGLISH)} /></Suspense>} />
                    <Route path={ROUTES.VOCAB.OWS.ROOT} element={<Suspense fallback={<SynapticLoader />}><OWSHub onBack={() => navigate(ROUTES.ENGLISH)} /></Suspense>} />
                    <Route path={ROUTES.VOCAB.IDIOMS.ROOT} element={<Suspense fallback={<SynapticLoader />}><IdiomsHub onBack={() => navigate(ROUTES.ENGLISH)} /></Suspense>} />
                    <Route path={ROUTES.ABOUT.DEVELOPER_PROFILE} element={<Suspense fallback={<SynapticLoader />}><DeveloperProfile /></Suspense>} />
                    <Route path={ROUTES.ABOUT.DEVELOPER_PROFILE_AALOK} element={<Suspense fallback={<SynapticLoader />}><AalokProfile /></Suspense>} />
                    <Route path={ROUTES.ABOUT.DEVELOPER_PROFILE_DYNAMIC(':id')} element={<Suspense fallback={<SynapticLoader />}><TeamMemberProfile /></Suspense>} />
                    <Route path={ROUTES.ABOUT.ROOT} element={<Suspense fallback={<SynapticLoader />}><AboutUs /></Suspense>} />
                    <Route path={ROUTES.RESULT.ROOT} element={
                        <ErrorBoundary><ResultGuard>
                            {state.mode === 'god' && isAdmin ? (
                            <Suspense fallback={<SynapticLoader />}><GodQuizResult
                                score={state.score}
                                total={state.activeQuestions.length}
                                questions={state.activeQuestions}
                                answers={state.answers}
                                timeTaken={state.timeTaken}
                                bookmarks={state.bookmarks}
                                onRestart={() => handleReattempt(state.quizId!, state.mode)}
                                onGoHome={navHome}
                            /></Suspense>
                        ) : (
                            <Suspense fallback={<SynapticLoader />}><CustomQuizResultPage
                                onRestart={() => handleReattempt(state.quizId!, state.mode === 'god' ? 'learning' : state.mode)}
                                onGoHome={() => {
                                    const safeReturnTo =
                                        resolveSafeReturnPath(location.state) ??
                                        `${ROUTES.QUIZ.LIBRARY}?tab=attempted`;
                                    goHome();
                                    navigate(safeReturnTo, { replace: true });
                                }}
                            /></Suspense>
                        )
                    }
                        </ResultGuard></ErrorBoundary>
                    } />
                    <Route path={ROUTES.RESULT.SOLUTION_ROOT} element={
                        <ErrorBoundary><ResultGuard>
                            <Suspense fallback={<SynapticLoader />}><CustomQuizSolutionPage /></Suspense>
                        </ResultGuard></ErrorBoundary>
                    } />

                    <Route path={ROUTES.FLASHCARDS.SUMMARY} element={
                        <Suspense fallback={<SynapticLoader />}><FlashcardSummary
                            totalCards={flashcardStore.idioms.length || flashcardStore.ows.length || flashcardStore.synonyms.length || 0}
                            filters={flashcardStore.filters || {} as any}
                            swipeStats={flashcardStore.swipeStats}
                            mode={flashcardStore.mode}
                            flashcardType={flashcardStore.type}
                            onRestart={() => {
                                flashcardStore.resetSession();
                                const dest = flashcardStore.type === 'ows' ? '/vocab/ows/config' : flashcardStore.type === 'synonyms' ? '/vocab/synonyms/config' : '/vocab/idioms/config';
                                navTo(dest);
                            }}
                            onHome={() => {
                                const dest = flashcardStore.type === 'ows' ? '/vocab/ows/config' : flashcardStore.type === 'synonyms' ? '/vocab/synonyms/config' : '/vocab/idioms/config';
                                navTo(dest);
                            }}
                            backText={flashcardStore.type === 'ows' ? 'Back To OWS Config' : flashcardStore.type === 'synonyms' ? 'Back To Synonyms Config' : 'Back To Idioms Config'}
                        /></Suspense>
                    } />


                    {/* School Routes */}
                    <Route path={ROUTES.COMMUNITY} element={<ErrorBoundary fallbackMessage="The Community feed is temporarily unavailable."><Suspense fallback={<SynapticLoader />}><CommunityFeed /></Suspense></ErrorBoundary>} />
                    <Route path={ROUTES.MESSAGES} element={<ErrorBoundary fallbackMessage="Messages are temporarily unavailable."><Suspense fallback={<SynapticLoader />}><ChatRooms /></Suspense></ErrorBoundary>} />
                    <Route path={ROUTES.MESSAGES_ROOM(':roomId')} element={<ErrorBoundary fallbackMessage="Messages are temporarily unavailable."><Suspense fallback={<SynapticLoader />}><ActiveChatRoom /></Suspense></ErrorBoundary>} />
                    <Route path={ROUTES.SOCIAL.REELS} element={<ErrorBoundary fallbackMessage="Reels are temporarily unavailable."><Suspense fallback={<SynapticLoader />}><ReelsFeed /></Suspense></ErrorBoundary>} />
                    <Route path={ROUTES.SOCIAL.REELS_COMMENTS(':id')} element={<ErrorBoundary fallbackMessage="Comments are temporarily unavailable."><Suspense fallback={<SynapticLoader />}><ReelCommentsPage /></Suspense></ErrorBoundary>} />
                    <Route path={ROUTES.SOCIAL.SEARCH} element={<ErrorBoundary fallbackMessage="Search is temporarily unavailable."><Suspense fallback={<SynapticLoader />}><CommunitySearch /></Suspense></ErrorBoundary>} />
                    <Route path={ROUTES.SOCIAL.USER_PROFILE(':username')} element={<ErrorBoundary><Suspense fallback={<SynapticLoader />}><UserProfile /></Suspense></ErrorBoundary>} />
                    <Route path={ROUTES.SOCIAL.POST(':id')} element={<ErrorBoundary><Suspense fallback={<SynapticLoader />}><PostPage /></Suspense></ErrorBoundary>} />

                    <Route path={ROUTES.SCHOOL} element={<Suspense fallback={<SynapticLoader />}><SchoolHomePage /></Suspense>} />
                    <Route path={ROUTES.SCHOOL_ROUTES.DOWNLOAD} element={<Suspense fallback={<SynapticLoader />}><SchoolDownloads /></Suspense>} />
<Route path={ROUTES.TOOLS} element={<Suspense fallback={<SynapticLoader />}><ToolsHome /></Suspense>} />
                    <Route path={ROUTES.NOTIFICATION} element={<Suspense fallback={<SynapticLoader />}><NotificationsPage /></Suspense>} />
                    <Route path="/notifications" element={<Suspense fallback={<SynapticLoader />}><NotificationsPage /></Suspense>} />
                    <Route path={ROUTES.AI} element={<Suspense fallback={<SynapticLoader />}><AIHome /></Suspense>} />

                    <Route path={ROUTES.AI_ROUTES.CHAT} element={<Suspense fallback={<SynapticLoader />}><AIChatPage /></Suspense>} />
                    <Route path={ROUTES.AI_ROUTES.TALK} element={<Suspense fallback={<SynapticLoader />}><AITalkPage /></Suspense>} />
                    <Route path={ROUTES.TOOLS_ROUTES.BILINGUAL_PDF_MAKER} element={<Suspense fallback={<SynapticLoader />}><BilingualPdfMaker /></Suspense>} />
                    <Route path={ROUTES.TOOLS_ROUTES.TEXT_EXPORTER} element={<Suspense fallback={<SynapticLoader />}><TextExporter /></Suspense>} />
                    <Route path={ROUTES.TOOLS_ROUTES.QUIZ_PDF_PPT_GENERATOR} element={<Suspense fallback={<SynapticLoader />}><QuizPdfPptGenerator /></Suspense>} />
                    <Route path={ROUTES.TOOLS_ROUTES.ANSWER_KEY_CALCULATOR} element={<Suspense fallback={<SynapticLoader />}><AnswerKeyCalculator /></Suspense>} />
                </Route>

                {/* --- Immersive Session Routes (No Layout, Fullscreen) --- */}


                    {/* Vocab Libraries & Immersive Fullscreen Routes */}
                    <Route element={<NavigationManager key="auth-immersive" type={RouteAccessType.AUTHENTICATED}><div className="min-h-[100dvh] w-full flex flex-col bg-slate-50 dark:bg-slate-950"><Outlet /></div></NavigationManager>}>
                    <Route path={ROUTES.TEST_SERIES.EXAM_RUNNER(':testId')} element={<Suspense fallback={<SynapticLoader />}><PreparedMockExamPage /></Suspense>} />
                    <Route path={ROUTES.VOCAB.OWS.LIBRARY} element={<Suspense fallback={<SynapticLoader />}><VocabLibraryPage vocabType="ows" onBack={() => navTo(`${ROUTES.ENGLISH}?tab=vocabows`)} onStartDeck={(id) => { navTo(ROUTES.VOCAB.OWS.SESSION.dynamic(id)); }} /></Suspense>} />
                    <Route path={ROUTES.VOCAB.IDIOMS.LIBRARY} element={<Suspense fallback={<SynapticLoader />}><VocabLibraryPage vocabType="idiom" onBack={() => navTo(`${ROUTES.ENGLISH}?tab=vocabidiom`)} onStartDeck={(id) => { navTo(ROUTES.VOCAB.IDIOMS.SESSION.dynamic(id)); }} /></Suspense>} />
                    <Route path={ROUTES.VOCAB.SYNONYMS.LIBRARY} element={<Suspense fallback={<SynapticLoader />}><VocabLibraryPage vocabType="synonym" onBack={() => navTo(`${ROUTES.ENGLISH}?tab=vocabsynonyms`)} onStartDeck={(id) => { navTo(ROUTES.VOCAB.SYNONYMS.SESSION.dynamic(id)); }} /></Suspense>} />


                    <Route path={ROUTES.VOCAB.OWS.SESSION.dynamic(':deckId')} element={<Suspense fallback={<SynapticLoader />}><DeckSessionGuard vocabType="ows"><DeckSession /></DeckSessionGuard></Suspense>} />
                    <Route path={ROUTES.VOCAB.IDIOMS.SESSION.dynamic(':deckId')} element={<Suspense fallback={<SynapticLoader />}><DeckSessionGuard vocabType="idiom"><DeckSession /></DeckSessionGuard></Suspense>} />
                    <Route path={ROUTES.VOCAB.SYNONYMS.SESSION.dynamic(':deckId')} element={<Suspense fallback={<SynapticLoader />}><DeckSessionGuard vocabType="synonym"><DeckSession /></DeckSessionGuard></Suspense>} />

                    <Route path={ROUTES.VOCAB.OWS.RESULT(':deckId')} element={<Suspense fallback={<SynapticLoader />}><VocabResult vocabType="ows" /></Suspense>} />
                    <Route path={ROUTES.VOCAB.IDIOMS.RESULT(':deckId')} element={<Suspense fallback={<SynapticLoader />}><VocabResult vocabType="idiom" /></Suspense>} />
                    <Route path={ROUTES.VOCAB.SYNONYMS.RESULT(':deckId')} element={<Suspense fallback={<SynapticLoader />}><VocabResult vocabType="synonym" /></Suspense>} />



                    



                    <Route path={ROUTES.SHARE.ROOT} element={<ShareGatekeeper />} />

                    <Route path={ROUTES.QUIZ.CONFIG} element={
                        <Suspense fallback={<SynapticLoader />}><QuizConfig
                            onStart={(questions, filters, mode, quizName) => {
                                const safeMode = mode === 'god' && !isAdmin ? 'learning' : mode;
                                // Note: QuizConfig uses saveQuiz directly and navigates, so this might not be hit, but we pass random UUID just in case
                                startQuiz(questions, filters || ({} as any), safeMode, crypto.randomUUID(), quizName);
                                navTo(`/quiz/session/${safeMode}/${state.quizId}`);
                            }}
                        /></Suspense>
                    } />


                {/* Learning Mode: Interactive per-question session */}
                <Route path={ROUTES.QUIZ.live(':id')} element={<Suspense fallback={<SynapticLoader />}><LiveQuizRoom /></Suspense>} />

                <Route path={ROUTES.QUIZ.SESSION.learning(':quizId')} element={
                    <QuizSessionGuard>
                        <LearningSession
                            key={state.quizId || 'learning-session'}
                            questions={state.activeQuestions}
                            filters={state.filters || {} as any}
                            remainingTimes={state.remainingTimes}
                            isPaused={Boolean(state.isPaused)}
                            currentIndex={state.currentQuestionIndex}
                            answers={state.answers}
                            bookmarks={state.bookmarks}
                            timeTaken={state.timeTaken}
                            onAnswer={answerQuestion}
                            onNext={nextQuestion}
                            onPrev={prevQuestion}
                            onJump={jumpToQuestion}
                            onToggleBookmark={toggleBookmark}
                            onComplete={async (results: any) => await handleQuizComplete(results, state.quizId!)}
                            onGoHome={navHome}
                            onPause={pauseQuizLocalDurable}
                            onResume={resumeQuiz}
                            onSaveTimer={saveTimer}
                            onFiftyFifty={useFiftyFifty}
                            quizName={state.quizName}
                            hiddenOptions={state.hiddenOptions || {}}
                            learningTimerPolicy={resolveCustomLearningTimerPolicy(state.timerConfig)}
                        />
                    </QuizSessionGuard>
                } />

                {/* Mock Mode: Timed exam simulation */}
                <Route path={ROUTES.QUIZ.SESSION.mock(':quizId')} element={
                    <QuizSessionGuard>
                        <MockSession
                            key={state.quizId || 'mock-session'}
                            questions={state.activeQuestions}
                            quizName={state.quizName}
                            initialTime={state.quizTimeRemaining}
                            onPause={async (timeLeft) => {
                                syncGlobalTimer(timeLeft);
                                await pauseQuizLocalDurable();
                                navTo('/dashboard');
                            }}
                            onComplete={async (results: any) => await handleQuizComplete(results, state.quizId!)}
                        />
                    </QuizSessionGuard>
                } />

                {/* God Mode: Stricter timed blueprint simulation (Admin-only) */}
                <Route path={ROUTES.QUIZ.SESSION.god(':quizId')} element={
                    <NavigationManager key="admin-god-session" type={RouteAccessType.ADMIN}>
                        <QuizSessionGuard>
                            <GodModeSession
                                questions={state.activeQuestions}
                                initialTime={state.quizTimeRemaining}
                                onComplete={async (results: any) => await handleQuizComplete(results, state.quizId!)}
                            />
                        </QuizSessionGuard>
                    </NavigationManager>
                } />

                {/* Flashcard Sessions */}
                <Route path={ROUTES.VOCAB.IDIOMS.SESSION.root} element={
                    <IdiomSession
                        data={flashcardStore.idioms}
                        currentIndex={flashcardStore.currentIndex}
                        onNext={flashcardStore.nextCard}
                        onPrev={flashcardStore.prevCard}
                        onExit={navHome}
                        onFinish={() => { flashcardStore.finishSession(); navTo(ROUTES.FLASHCARDS.SUMMARY); }}
                        filters={flashcardStore.filters || {} as any}
                        onJump={flashcardStore.jumpToCard}
                    />
                } />



                <Route path={ROUTES.VOCAB.SYNONYMS.SESSION.root} element={
                    <SynonymFlashcardSession
                        data={flashcardStore.synonyms}
                        currentIndex={flashcardStore.currentIndex}
                        onNext={flashcardStore.nextCard}
                        onPrev={flashcardStore.prevCard}
                        onExit={() => navTo(ROUTES.VOCAB.SYNONYMS.ROOT)}
                        onFinish={() => { flashcardStore.finishSession(); navTo(ROUTES.FLASHCARDS.SUMMARY); }}
                        filters={flashcardStore.filters || {} as any}
                        onJump={flashcardStore.jumpToCard}
                    />
                } />

                <Route path={ROUTES.VOCAB.SYNONYMS.PHASE1} element={<Suspense fallback={<SynapticLoader />}><SynonymPhase1Session /></Suspense>} />
                <Route path={ROUTES.VOCAB.SYNONYMS.LIST} element={<Suspense fallback={<SynapticLoader />}><SynonymClusterList data={flashcardStore.synonyms} onSelectWord={(word) => { flashcardStore.jumpToCard(flashcardStore.synonyms.findIndex(w => w.id === word.id) || 0); navTo(ROUTES.VOCAB.SYNONYMS.SESSION.root); }} onExit={() => navTo(ROUTES.VOCAB.SYNONYMS.ROOT)} /></Suspense>} />
                <Route path={ROUTES.VOCAB.SYNONYMS.QUIZ} element={<Suspense fallback={<SynapticLoader />}><SynonymQuizSession onExit={() => navTo(ROUTES.VOCAB.SYNONYMS.ROOT)} /></Suspense>} />


                <Route path={ROUTES.VOCAB.OWS.SESSION.root} element={
                    <OWSSession
                        data={flashcardStore.ows}
                        currentIndex={flashcardStore.currentIndex}
                        onNext={flashcardStore.nextCard}
                        onPrev={flashcardStore.prevCard}
                        onExit={() => navTo(ROUTES.VOCAB.OWS.CONFIG)}
                        onFinish={() => { flashcardStore.finishSession(); navTo(ROUTES.FLASHCARDS.SUMMARY); }}
                        filters={flashcardStore.filters || {} as any}
                        onJump={flashcardStore.jumpToCard}
                    />
                } />

                                                                <Route path={ROUTES.TOOLS_ROUTES.FLASHCARD_MAKER} element={<Suspense fallback={<SynapticLoader />}><FlashcardMaker /></Suspense>} />
                <Route path={ROUTES.TOOLS_ROUTES.ASCII_ART_HUB} element={<Suspense fallback={<SynapticLoader />}><AsciiArtHub /></Suspense>} />
                <Route path={ROUTES.TOOLS_ROUTES.ASCII_ART_NUMBER} element={<Suspense fallback={<SynapticLoader />}><NumberArt /></Suspense>} />
                <Route path={ROUTES.TOOLS_ROUTES.ASCII_ART_INVISIBLE_INK} element={<Suspense fallback={<SynapticLoader />}><InvisibleInk /></Suspense>} />
                <Route path={ROUTES.TOOLS_ROUTES.ASCII_ART_STEGO} element={<Suspense fallback={<SynapticLoader />}><MyStego /></Suspense>} />
                </Route>

                    {/* Unified Desktop Admin Command Center */}
                    <Route element={
                        <NavigationManager key="admin-portal" type={RouteAccessType.ADMIN}>
                            <Suspense fallback={<div className="h-screen w-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950"><SynapticLoader size="xl" /></div>}>
                                <AdminLayout />
                            </Suspense>
                        </NavigationManager>
                    }>
                        <Route path={ROUTES.ADMIN.ROOT} element={<AdminOverviewPage />} />
                        <Route path={ROUTES.ADMIN.OVERVIEW} element={<AdminOverviewPage />} />
                        <Route path={ROUTES.ADMIN.USERS} element={<AdminUsersPage />} />
                        <Route path={ROUTES.ADMIN.QUESTIONS} element={<AdminQuestionsPage />} />
                        <Route path={ROUTES.ADMIN.VOCAB} element={<AdminVocabPage />} />
                        <Route path={ROUTES.ADMIN.APP_CONFIG} element={<AppConfigHub />} />
                        <Route path={ROUTES.ADMIN.REPORTS} element={<AdminReportsQueue />} />
                        <Route path={ROUTES.ADMIN.MATERIALS} element={<AdminManageMaterials />} />
                        <Route path={ROUTES.ADMIN.UPLOAD} element={<AdminUploadMaterials />} />
                        <Route path={ROUTES.ADMIN.UPLOAD_GK} element={<AdminUploadGK />} />
                        <Route path={ROUTES.ADMIN.UPLOAD_OWS} element={<AdminUploadOWS />} />
                        <Route path={ROUTES.ADMIN.UPLOAD_IDIOMS} element={<AdminUploadIdioms />} />
                        <Route path={ROUTES.ADMIN.UPLOAD_SYNONYMS} element={<AdminUploadSynonyms />} />
                        <Route path={ROUTES.ADMIN.ENRICHMENT} element={<AdminEnrichmentControlCenter />} />
                        <Route path={ROUTES.ADMIN.TEST_SERIES} element={<AdminTestSeriesDashboard />} />
                        <Route path={ROUTES.ADMIN.TEST_NEW} element={<AdminTestBuilderPage />} />
                        <Route path={ROUTES.ADMIN.TEST_EDIT} element={<AdminTestBuilderPage />} />
                        <Route path={ROUTES.ADMIN.CONTENT} element={<AdminContentStudio />} />
                        <Route path={ROUTES.ADMIN.NOTIFICATIONS} element={<AdminNotifications />} />
                        <Route path={ROUTES.ADMIN.FINANCIALS} element={<AdminFinancialsPage />} />
                        <Route path={ROUTES.ADMIN.ANALYTICS} element={<AdminAnalyticsPage />} />
                    </Route>

                    {/* Fallback Catch-All Route (Must be last) */}
                    <Route path={ROUTES.FALLBACK} element={<Navigate to={ROUTES.HOME} replace />} />
                </Routes>
            </Suspense>
        );
};

/**
 * The root Routes component.
 * Wraps the application routes with the QuizProvider context.
 */
export const AppRoutes: React.FC = () => {
    return (
        <QuizProvider>
            <AppRoutesContent />
        </QuizProvider>
    );
};
