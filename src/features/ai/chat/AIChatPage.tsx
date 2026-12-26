import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
    ArrowLeft,
    ArrowDown,
    ChevronDown,
    Brain,
    Plus,
    Trash2,
    MessageSquare,
    Loader2,
    Search,
    Download,
    Zap,
    Settings,
    X,
    Globe,
    Target,
    Mic,
    MicOff,
    PhoneOff,
    Captions,
    AlertCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { ROUTES } from '@/config/routes';
import { resolveSafeReturnPath } from '@/hooks/useHardwareBackButton';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { KeyboardAwareBottomBar } from '@/components/ui/KeyboardAwareBottomBar';
import { CrewMascot } from '@/features/onboarding/components/MindFlowCrewMascots';
import { MindFlowAiIcon } from '../components/MindFlowAiIcon';
import { resolveCrewPersona } from '../config/crewPersonas';
import { ChatMessage } from './ChatMessage';
import { ProcessedDocument } from './utils/fileProcessing';
import { ChatInput } from './ChatInput';
import { useAIChat } from './useAIChat';
import { MODEL_CONFIGS } from './useQuota';
import { cn } from '../../../utils/cn';
import { AIChatAudioAttachment, AIChatConversation } from '../../../lib/db';
import { useNotification } from '../../../stores/useNotificationStore';
import { useLiveAPI } from '../talk/useLiveAPI';
import { CrewAvatarStage } from '../components/CrewAvatarStage';
import { HarmonicStringVisualizer } from '../talk/HarmonicStringVisualizer';
import {
    AiQuotaBadge,
    AiQuotaExhaustedBanner,
    useAiQuotaOverview,
} from '../quota';

export const AIChatPage: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams] = useSearchParams();
    const { showToast } = useNotification();
    const activeCrew = useMemo(() => resolveCrewPersona(searchParams.get('crew')), [searchParams]);
    const [pendingDeleteConvId, setPendingDeleteConvId] = useState<string | null>(null);
    const {
        messages,
        conversations,
        currentConversationId,
        isLoading,
        sendMessage,
        editMessage,
        regenerateLastResponse,
        startNewConversation,
        loadConversation,
        deleteConversation,
        stopGenerating,
        includeAppData,
        setIncludeAppData,
        groundingState,
        setGroundingState,
        activeModel,
        setActiveModel,
        appendTranscript,
        activeExam,
    } = useAIChat();

    const [inputValue, setInputValue] = useState('');
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const [isSettingsOpen, setIsSettingsOpen] = useState(false);
    const [isModelDropdownOpen, setIsModelDropdownOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [isLiveTalkActive, setIsLiveTalkActive] = useState(false);
    const [showSubtitles, setShowSubtitles] = useState(true);
    const [isVoiceMenuOpen, setIsVoiceMenuOpen] = useState(false);
    const [autoScrollEnabled, setAutoScrollEnabled] = useState(true);
    const [showScrollButton, setShowScrollButton] = useState(false);
    const [viewportHeight, setViewportHeight] = useState<number | null>(null);
    const chatScrollContainerRef = useRef<HTMLDivElement>(null);

    // Track visualViewport height so soft keyboard on Android WebView resizes the chat shell smoothly
    useEffect(() => {
        if (typeof window === 'undefined' || !window.visualViewport) return;
        const vv = window.visualViewport;
        const handleResize = () => {
            setViewportHeight(vv.height);
        };
        handleResize();
        vv.addEventListener('resize', handleResize);
        return () => {
            vv.removeEventListener('resize', handleResize);
        };
    }, []);

    const {
        connectionState,
        agentState,
        errorMsg,
        errorCode,
        errorResetAt,
        isMuted,
        toggleMute,
        connect,
        disconnect,
        voiceName,
        changeVoice,
        userAnalyser,
        aiAnalyser,
        currentSubtitle,
        transcript,
    } = useLiveAPI();

    const { overview: quotaOverview, getFeature: getAiQuotaFeature } = useAiQuotaOverview();
    const liveTalkQuota = getAiQuotaFeature('live_talk');
    const isLiveQuotaExhausted =
        errorCode === 'quota_exceeded' ||
        errorCode === 'weekly_quota_exceeded' ||
        (liveTalkQuota !== null && liveTalkQuota.is_enabled && liveTalkQuota.daily_remaining <= 0);

    const [secondsElapsed, setSecondsElapsed] = useState(0);
    useEffect(() => {
        if (connectionState === 'connected') {
            const timer = setInterval(() => setSecondsElapsed((prev) => prev + 1), 1000);
            return () => clearInterval(timer);
        }
        setSecondsElapsed(0);
    }, [connectionState]);

    const handleToggleConnection = () => {
        if (connectionState === 'connected') {
            disconnect();
        } else {
            const initialContext = messages.slice(-10).map((m) => ({
                role: m.role as 'user' | 'model',
                text: m.content,
            }));
            connect(JSON.stringify(initialContext));
        }
    };

    const formatTime = (seconds: number) => {
        const m = Math.floor(seconds / 60).toString().padStart(2, '0');
        const s = (seconds % 60).toString().padStart(2, '0');
        return `${m}:${s}`;
    };

    const isActiveSpeaking = agentState === 'speaking' || agentState === 'listening';

    const getStatusText = () => {
        if (connectionState === 'connecting') return 'Connecting to MindFlow...';
        if (connectionState === 'connected') {
            if (isMuted) return 'Microphone muted';
            if (agentState === 'speaking') return 'MindFlow is speaking...';
            if (agentState === 'listening') return 'Listening...';
            return 'Connected';
        }
        if (connectionState === 'error') return 'Connection failed';
        return 'Ready to talk';
    };

    const handleStartLiveTalk = () => {
        setIsLiveTalkActive(true);
        const initialContext = messages.slice(-10).map((m) => ({
            role: m.role as 'user' | 'model',
            text: m.content,
        }));
        connect(JSON.stringify(initialContext));
    };

    const handleEndLiveTalk = async () => {
        if (connectionState === 'connected') {
            disconnect();
        }
        setIsLiveTalkActive(false);

        if (transcript && transcript.length > 0) {
            await appendTranscript(transcript);
        }
    };

    const quickStarters = useMemo(
        () => [
            `What are the highest-scoring topics in ${activeExam.shortCode}?`,
            `Give me 3 tough practice questions for ${activeExam.shortCode} with explanations.`,
            `Explain key short tricks for ${activeExam.shortCode} quantitative/reasoning.`,
            `Create an effective 7-day revision strategy for ${activeExam.displayName}.`,
        ],
        [activeExam]
    );

    const messagesEndRef = useRef<HTMLDivElement>(null);

    const activeConversationTitle = useMemo(() => {
        if (!currentConversationId || messages.length === 0) return 'MindFlow AI';
        const conv = conversations.find((c) => c.id === currentConversationId);
        return conv?.title || 'MindFlow AI';
    }, [currentConversationId, conversations, messages.length]);

    const groupedHistory = useMemo(() => {
        const today: AIChatConversation[] = [];
        const last7Days: AIChatConversation[] = [];
        const last30Days: AIChatConversation[] = [];
        const older: AIChatConversation[] = [];

        const now = new Date();
        now.setHours(0, 0, 0, 0);

        const filtered = conversations.filter((c) =>
            c.title.toLowerCase().includes(searchQuery.toLowerCase())
        );

        filtered.forEach((c) => {
            const date = new Date(c.updated_at);
            date.setHours(0, 0, 0, 0);
            const diffTime = Math.abs(now.getTime() - date.getTime());
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

            if (diffDays === 0) {
                today.push(c);
            } else if (diffDays <= 7) {
                last7Days.push(c);
            } else if (diffDays <= 30) {
                last30Days.push(c);
            } else {
                older.push(c);
            }
        });

        return { today, last7Days, last30Days, older };
    }, [conversations, searchQuery]);

    const SidebarGroup = ({ title, items }: { title: string; items: AIChatConversation[] }) => {
        if (items.length === 0) return null;
        return (
            <div className="mb-5">
                <h3 className="text-xs font-semibold text-gray-500 dark:text-slate-400 uppercase tracking-wider mb-2 px-2">
                    {title}
                </h3>
                <div className="space-y-1">
                    {items.map((conv) => (
                        <div
                            key={conv.id}
                            className={cn(
                                'group relative flex items-center justify-between gap-2 rounded-xl px-2.5 py-1 min-h-[44px] text-sm transition-colors cursor-pointer',
                                currentConversationId === conv.id
                                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-200 font-semibold'
                                    : 'text-gray-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800'
                            )}
                            onClick={() => {
                                loadConversation(conv.id);
                                setIsSidebarOpen(false);
                            }}
                        >
                            <span className="truncate flex-1">{conv.title}</span>
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setPendingDeleteConvId(conv.id);
                                }}
                                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-lg text-gray-400 dark:text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 active:scale-95 transition-all shrink-0"
                                aria-label={`Delete chat ${conv.title}`}
                                title="Delete chat"
                            >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                            </button>
                        </div>
                    ))}
                </div>
            </div>
        );
    };

    const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
        const target = e.target as HTMLDivElement;
        const { scrollTop, scrollHeight, clientHeight } = target;
        const isNearBottom = scrollHeight - scrollTop - clientHeight < 100;
        setAutoScrollEnabled(isNearBottom);
        setShowScrollButton(!isNearBottom);
    };

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        setAutoScrollEnabled(true);
        setShowScrollButton(false);
    };

    useEffect(() => {
        if (!autoScrollEnabled) return;
        const timer = setTimeout(() => {
            messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
        }, 50);
        return () => clearTimeout(timer);
    }, [messages, isLoading, autoScrollEnabled]);

    const [isExporting, setIsExporting] = useState(false);
    const chatContainerRef = useRef<HTMLDivElement>(null);

    const exportToPDF = async () => {
        if (!chatContainerRef.current || messages.length === 0) return;
        setIsExporting(true);

        try {
            const [{ default: html2canvasLib }, { default: jsPDFLib }] = await Promise.all([
                import('html2canvas'),
                import('jspdf'),
            ]);
            const isDark = document.documentElement.classList.contains('dark');
            const canvas = await html2canvasLib(chatContainerRef.current, {
                scale: 2,
                useCORS: true,
                logging: false,
                backgroundColor: isDark ? '#020617' : '#ffffff',
            });

            const imgData = canvas.toDataURL('image/jpeg', 0.95);
            const JsPDFClass = jsPDFLib as any;
            const pdf = new JsPDFClass({
                orientation: 'portrait',
                unit: 'mm',
                format: 'a4',
            });

            const imgProps = pdf.getImageProperties(imgData);
            const pdfWidth = pdf.internal.pageSize.getWidth();
            const pdfHeight = (imgProps.height * pdfWidth) / imgProps.width;

            let position = 0;
            const pageHeight = pdf.internal.pageSize.getHeight();
            while (position < pdfHeight) {
                pdf.addImage(imgData, 'JPEG', 0, -position, pdfWidth, pdfHeight);
                position += pageHeight;
                if (position < pdfHeight) {
                    pdf.addPage();
                }
            }

            const title =
                conversations.find((c) => c.id === currentConversationId)?.title || 'MindFlow_Chat';
            pdf.save(`${title.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`);
            showToast({ variant: 'success', message: 'Chat exported as PDF.' });
        } catch (error) {
            console.error('Failed to export PDF', error);
            showToast({ variant: 'error', message: 'Could not export chat to PDF.' });
        } finally {
            setIsExporting(false);
        }
    };

    const handleSubmit = (
        image?: string,
        audio?: AIChatAudioAttachment,
        documents?: ProcessedDocument[]
    ) => {
        if ((!inputValue.trim() && !image && !audio && (!documents || documents.length === 0)) || isLoading) {
            return;
        }
        void sendMessage(inputValue, image, audio, documents);
        setInputValue('');
    };

    return (
        <div
            style={viewportHeight ? { height: `${viewportHeight}px` } : undefined}
            className="fixed inset-0 z-50 flex h-[100dvh] w-full max-w-full flex-col bg-white dark:bg-slate-950 text-gray-900 dark:text-slate-100 md:flex-row overflow-hidden"
        >
            {/* Sidebar (Desktop & Mobile Slide-in) */}
            <motion.div
                initial={false}
                animate={{ x: isSidebarOpen ? 0 : '-100%' }}
                transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                className={cn(
                    'fixed inset-y-0 left-0 z-50 w-72 bg-white dark:bg-slate-900 border-r border-gray-200 dark:border-slate-800 flex flex-col shadow-xl md:shadow-none',
                    'md:relative md:translate-x-0 md:!transform-none'
                )}
            >
                <div className="p-3 sm:p-4 flex gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            startNewConversation();
                            setIsSidebarOpen(false);
                        }}
                        className="flex-1 min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm font-medium text-gray-900 dark:text-slate-100 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors active:scale-95"
                    >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        <span>New Chat</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => setIsSidebarOpen(false)}
                        aria-label="Close chat history"
                        className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white active:scale-95 transition-colors"
                    >
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-2 flex flex-col">
                    <div className="px-2 mb-3 sticky top-0 bg-white dark:bg-slate-900 pt-1 pb-2 z-10">
                        <div className="relative">
                            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" aria-hidden="true" />
                            <input
                                id="ai-chat-history-search"
                                name="chatHistorySearch"
                                type="search"
                                autoComplete="off"
                                placeholder="Search history..."
                                aria-label="Search chat history"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full min-h-[44px] rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/80 py-2 pl-9 pr-3 text-sm text-gray-900 dark:text-slate-100 placeholder:text-gray-400 dark:placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 transition-shadow"
                            />
                        </div>
                    </div>

                    <div className="flex-1 overflow-y-auto">
                        <SidebarGroup title="Today" items={groupedHistory.today} />
                        <SidebarGroup title="Previous 7 Days" items={groupedHistory.last7Days} />
                        <SidebarGroup title="Previous 30 Days" items={groupedHistory.last30Days} />
                        <SidebarGroup title="Older" items={groupedHistory.older} />

                        {conversations.length === 0 && (
                            <div className="flex flex-col items-center justify-center h-40 text-gray-500 dark:text-slate-400">
                                <MessageSquare className="h-8 w-8 mb-2 opacity-25" aria-hidden="true" />
                                <p className="text-sm">No recent chats</p>
                            </div>
                        )}
                    </div>
                </div>
            </motion.div>

            {/* Mobile Sidebar Overlay */}
            <AnimatePresence>
                {isSidebarOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-40 bg-black/50 md:hidden backdrop-blur-sm"
                        onClick={() => setIsSidebarOpen(false)}
                    />
                )}
            </AnimatePresence>

            {/* Main Chat Area */}
            <div className="flex flex-1 flex-col h-full min-w-0 min-h-0">
                {/* Header */}
                <header className="flex h-14 items-center gap-1.5 border-b border-gray-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/95 px-2 sm:px-4 backdrop-blur-sm shrink-0 overflow-x-auto overflow-y-hidden no-scrollbar">
                    <button
                        type="button"
                        onClick={() => {
                            const returnTo = resolveSafeReturnPath(location.state) ?? ROUTES.AI;
                            navigate(returnTo);
                        }}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 hover:text-gray-900 dark:hover:text-white active:scale-95 transition-colors shrink-0"
                        aria-label="Back to MindFlow AI"
                    >
                        <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button
                        type="button"
                        onClick={() => setIsSidebarOpen(true)}
                        aria-label="Open chat history"
                        className="md:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 active:scale-95 transition-colors shrink-0"
                    >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                        </svg>
                    </button>

                    <div className="flex items-center gap-2 min-w-0 overflow-hidden">
                        <CrewMascot
                            id={activeCrew.id}
                            size="xs"
                            state={isLoading ? 'curious' : 'waving'}
                            disableFlightAnchor
                        />
                        <span className="font-semibold text-sm sm:text-base text-gray-900 dark:text-white truncate">
                            {activeConversationTitle === 'MindFlow AI'
                                ? `${activeCrew.name} · ${activeCrew.focusTitle}`
                                : activeConversationTitle}
                        </span>
                    </div>

                    <div className="flex-1" />

                    <AiQuotaBadge featureName="chat" compact />

                    <button
                        type="button"
                        onClick={() => setIsSettingsOpen(true)}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-gray-600 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-slate-800 hover:text-gray-900 dark:hover:text-white active:scale-95 transition-colors shrink-0"
                        aria-label="Open chat settings"
                    >
                        <Settings className="h-5 w-5" aria-hidden="true" />
                    </button>
                </header>

                {/* Target Exam Ambient Context Bar */}
                <div className="bg-indigo-50/90 dark:bg-slate-900/90 border-b border-indigo-100 dark:border-slate-800 px-3 sm:px-4 py-1.5 flex items-center justify-between gap-2 text-xs z-10 shrink-0">
                    <div className="flex items-center gap-1.5 text-indigo-700 dark:text-indigo-300 font-semibold min-w-0">
                        <Target className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">Active Goal: {activeExam.displayName}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200 font-bold uppercase shrink-0">
                            {activeExam.shortCode}
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={() => navigate(ROUTES.DASHBOARD)}
                        className="min-h-[44px] px-2 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 font-medium transition-colors shrink-0 text-[11px] rounded-lg active:scale-95"
                    >
                        Change Focus →
                    </button>
                </div>

                {/* Messages Scroll Area */}
                <div
                    ref={chatScrollContainerRef}
                    onScroll={handleScroll}
                    className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden relative scroll-smooth bg-white dark:bg-slate-950"
                >
                    <div ref={chatContainerRef} className="flex flex-col min-h-full">
                        {messages.length === 0 ? (
                            <motion.div
                                initial={{ opacity: 0, y: 16 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.4, ease: 'easeOut' }}
                                className="flex flex-1 flex-col items-center justify-center p-6 sm:p-8 text-center"
                            >
                                <div className="relative mb-5">
                                    <motion.div
                                        animate={{ scale: [1, 1.18, 1], opacity: [0.45, 0.75, 0.45] }}
                                        transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
                                        className="absolute inset-0 bg-indigo-400/30 blur-2xl rounded-full"
                                    />
                                    <div className="relative rounded-full bg-indigo-50 dark:bg-indigo-950/60 p-3 ring-1 ring-indigo-100 dark:ring-indigo-900/60 shadow-xl shadow-indigo-500/10">
                                        <MindFlowAiIcon variant="chat" size="xl" />
                                    </div>
                                </div>
                                <h2 className="mb-2 text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">
                                    How can I help you learn today?
                                </h2>
                                <p className="max-w-md text-sm text-gray-600 dark:text-slate-400 mb-6">
                                    Ask a question, attach a PDF/image, or send a voice note in English or Hindi.
                                </p>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-2xl">
                                    {quickStarters.map((starter, index) => (
                                        <motion.button
                                            type="button"
                                            whileHover={{ scale: 1.01 }}
                                            whileTap={{ scale: 0.98 }}
                                            key={index}
                                            onClick={() => {
                                                if (!isLoading) {
                                                    void sendMessage(starter);
                                                }
                                            }}
                                            className="min-h-[56px] flex items-start text-left gap-3 rounded-xl border border-gray-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 hover:border-indigo-300 dark:hover:border-indigo-700 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/40 transition-colors group shadow-sm active:scale-[0.99]"
                                        >
                                            <div className="mt-0.5 rounded-lg bg-indigo-100 dark:bg-indigo-900/60 p-2 text-indigo-600 dark:text-indigo-300 group-hover:bg-indigo-600 group-hover:text-white transition-colors shrink-0">
                                                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                                            </div>
                                            <span className="text-sm font-medium text-gray-700 dark:text-slate-200 group-hover:text-indigo-900 dark:group-hover:text-indigo-200">
                                                {starter}
                                            </span>
                                        </motion.button>
                                    ))}
                                </div>
                            </motion.div>
                        ) : (
                            <div className="flex flex-col pb-4">
                                {messages.map((message) => (
                                    <div
                                        key={message.id}
                                        style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 140px' }}
                                    >
                                        <ChatMessage
                                            message={message}
                                            onRegenerate={() => void regenerateLastResponse()}
                                            onEdit={editMessage}
                                            isGenerating={
                                                isLoading &&
                                                message.id === messages[messages.length - 1].id &&
                                                message.role === 'assistant'
                                            }
                                        />
                                    </div>
                                ))}
                                {isLoading && messages.length > 0 && messages[messages.length - 1].role === 'user' && (
                                    <motion.div
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        className="flex w-full px-4 py-4"
                                    >
                                        <div className="flex gap-3 items-center">
                                            <div className="flex h-7 w-7 items-center justify-center rounded-xl bg-indigo-100 dark:bg-indigo-950/60 border border-indigo-200/50 dark:border-indigo-800/60">
                                                <Brain className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
                                            </div>
                                            <div className="flex items-center gap-1.5 bg-gray-50 dark:bg-slate-900 px-3.5 py-2 rounded-2xl border border-gray-200 dark:border-slate-800">
                                                {[0, 0.2, 0.4].map((delay, i) => (
                                                    <motion.div
                                                        key={i}
                                                        animate={{ y: [0, -4, 0] }}
                                                        transition={{ duration: 0.6, repeat: Infinity, ease: 'easeInOut', delay }}
                                                        className="w-2 h-2 rounded-full bg-indigo-400"
                                                    />
                                                ))}
                                            </div>
                                        </div>
                                    </motion.div>
                                )}
                                <div ref={messagesEndRef} className="h-4" />
                            </div>
                        )}
                    </div>
                </div>

                {/* Scroll to Bottom Button */}
                <AnimatePresence>
                    {showScrollButton && messages.length > 0 && (
                        <motion.div
                            initial={{ opacity: 0, y: 16 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 16 }}
                            className="pointer-events-none flex justify-center -mt-12 mb-2 z-40"
                        >
                            <button
                                type="button"
                                onClick={scrollToBottom}
                                className="pointer-events-auto min-h-[44px] flex items-center gap-2 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-gray-200 dark:border-slate-700 text-gray-700 dark:text-slate-200 px-4 py-2 rounded-full shadow-lg hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors text-xs sm:text-sm font-medium active:scale-95"
                            >
                                <ArrowDown className="w-4 h-4" aria-hidden="true" />
                                <span>Jump to Bottom</span>
                            </button>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Input Area */}
                <KeyboardAwareBottomBar
                    position="relative"
                    fullWidth
                    className="bg-white/95 dark:bg-slate-950/95 border-t border-gray-200/80 dark:border-slate-800/80 px-1 pt-1.5 pb-[calc(0.35rem+env(safe-area-inset-bottom))]"
                >
                    <ChatInput
                        value={inputValue}
                        onChange={setInputValue}
                        onSubmit={handleSubmit}
                        isLoading={isLoading}
                        onStopGenerating={stopGenerating}
                        onStartLiveTalk={handleStartLiveTalk}
                        activeModel={activeModel}
                        setActiveModel={setActiveModel}
                    />
                </KeyboardAwareBottomBar>
            </div>

            {/* Live Talk Overlay */}
            <AnimatePresence>
                {isLiveTalkActive && (
                    <motion.div
                        initial={{ y: '100%' }}
                        animate={{ y: 0 }}
                        exit={{ y: '100%' }}
                        transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                        className="absolute inset-0 z-[55] flex flex-col bg-stone-900 overflow-hidden"
                    >
                        <header className="flex h-14 items-center justify-between border-b border-stone-800 bg-stone-900/80 px-2 sm:px-4 backdrop-blur-sm shrink-0 relative z-50">
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => void handleEndLiveTalk()}
                                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-stone-300 hover:bg-stone-800 hover:text-white transition-colors active:scale-95 shrink-0"
                                    aria-label="Go back to chat"
                                >
                                    <ArrowLeft className="h-5 w-5" aria-hidden="true" />
                                </button>
                                <span className="font-semibold text-white">Live Talk</span>
                            </div>

                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => setIsVoiceMenuOpen(!isVoiceMenuOpen)}
                                    className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-stone-300 hover:bg-stone-800 hover:text-white transition-colors active:scale-95 shrink-0"
                                    aria-label="Voice settings"
                                >
                                    <Settings className="h-5 w-5" aria-hidden="true" />
                                </button>

                                <AnimatePresence>
                                    {isVoiceMenuOpen && (
                                        <motion.div
                                            initial={{ opacity: 0, scale: 0.95, y: -10 }}
                                            animate={{ opacity: 1, scale: 1, y: 0 }}
                                            exit={{ opacity: 0, scale: 0.95, y: -10 }}
                                            className="absolute right-0 top-full mt-2 w-48 rounded-xl border border-stone-700 bg-stone-800 p-2 shadow-2xl z-50"
                                        >
                                            <div className="px-2 pb-2 text-xs font-semibold text-stone-400 uppercase tracking-wider">
                                                Voice Identity
                                            </div>
                                            <div className="flex flex-col gap-1">
                                                {(['Aoede', 'Kore'] as const).map((v) => (
                                                    <button
                                                        type="button"
                                                        key={v}
                                                        onClick={() => {
                                                            changeVoice(v);
                                                            setIsVoiceMenuOpen(false);
                                                        }}
                                                        className={cn(
                                                            'min-h-[44px] flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors',
                                                            voiceName === v
                                                                ? 'bg-stone-700 text-white font-medium'
                                                                : 'text-stone-300 hover:bg-stone-700/50'
                                                        )}
                                                    >
                                                        <span>{v}</span>
                                                        {voiceName === v && (
                                                            <div className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                                                        )}
                                                    </button>
                                                ))}
                                            </div>
                                        </motion.div>
                                    )}
                                </AnimatePresence>
                            </div>
                        </header>

                        <div className="flex-1 flex flex-col items-center justify-center relative w-full h-full">
                            <div className="absolute top-6 left-1/2 -translate-x-1/2 flex flex-col items-center gap-3 z-10 w-full max-w-md px-4">
                                {connectionState === 'connected' ? (
                                    <div className="flex items-center gap-2 bg-stone-800/80 backdrop-blur-md border border-stone-700 px-4 py-2 rounded-full shadow-lg">
                                        <span
                                            className={cn(
                                                'w-2 h-2 rounded-full animate-pulse',
                                                isMuted ? 'bg-red-500' : 'bg-emerald-500'
                                            )}
                                        />
                                        <span className="text-sm font-medium text-white tracking-widest font-mono">
                                            LIVE | {formatTime(secondsElapsed)}
                                        </span>
                                    </div>
                                ) : connectionState === 'error' && (isLiveQuotaExhausted || errorCode === 'feature_disabled') ? (
                                    <AiQuotaExhaustedBanner
                                        featureLabel="Daily voice chat"
                                        message={errorMsg || 'Daily voice chat limit reached.'}
                                        resetAt={errorResetAt ?? quotaOverview?.reset_at ?? null}
                                        isDisabled={errorCode === 'feature_disabled'}
                                        onBack={() => void handleEndLiveTalk()}
                                    />
                                ) : connectionState === 'error' ? (
                                    <div className="flex items-center gap-2 text-red-400 bg-red-950/50 border border-red-900/50 px-4 py-2 rounded-full backdrop-blur-md text-sm font-medium text-center shadow-lg">
                                        <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
                                        <span>{errorMsg || 'Connection failed'}</span>
                                    </div>
                                ) : null}

                                <div
                                    className={cn(
                                        'text-lg font-medium transition-colors duration-300 h-8 mt-1',
                                        connectionState === 'connected'
                                            ? isActiveSpeaking
                                                ? 'text-indigo-400 animate-pulse'
                                                : isMuted
                                                    ? 'text-red-400'
                                                    : 'text-emerald-400'
                                            : 'text-stone-400'
                                    )}
                                >
                                    {getStatusText()}
                                </div>
                            </div>

                            <div className="flex-1 flex flex-col items-center justify-center w-full max-w-md relative z-10 gap-3 px-4">
                                <div className="relative flex items-center justify-center w-full h-64">
                                    <CrewAvatarStage
                                        crewId={activeCrew.id}
                                        agentState={
                                            connectionState === 'connecting'
                                                ? 'thinking'
                                                : connectionState === 'connected'
                                                    ? isActiveSpeaking
                                                        ? 'speaking'
                                                        : isMuted
                                                            ? 'idle'
                                                            : 'listening'
                                                    : 'idle'
                                        }
                                        size={220}
                                        responsive
                                        sceneMode="stage"
                                        userAnalyser={userAnalyser}
                                        aiAnalyser={aiAnalyser}
                                        interactive
                                    />
                                </div>
                                <HarmonicStringVisualizer
                                    userAnalyser={userAnalyser}
                                    aiAnalyser={aiAnalyser}
                                    agentState={agentState}
                                    connectionState={connectionState}
                                    isMuted={isMuted}
                                    height={48}
                                />
                            </div>

                            <div className="w-full max-w-lg px-6 min-h-[80px] mb-6 flex flex-col items-center justify-end z-20 pointer-events-none">
                                {showSubtitles && currentSubtitle && connectionState === 'connected' && (
                                    <div
                                        className="bg-black/60 backdrop-blur-md px-5 py-3 rounded-2xl border border-white/10 text-center shadow-2xl w-full max-w-full overflow-hidden flex flex-col justify-end"
                                        style={{ maxHeight: '100px' }}
                                    >
                                        <div
                                            className="overflow-y-auto pointer-events-auto no-scrollbar flex flex-col justify-end"
                                            ref={(el) => {
                                                if (el) el.scrollTop = el.scrollHeight;
                                            }}
                                        >
                                            <p className="text-white text-base sm:text-lg font-medium leading-relaxed drop-shadow-md pb-1 whitespace-pre-wrap">
                                                {currentSubtitle}
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </div>

                            <div className="w-full max-w-md pb-[calc(2rem+env(safe-area-inset-bottom))] z-20 flex flex-col items-center gap-6">
                                {connectionState === 'connected' ? (
                                    <div className="flex items-center justify-center gap-6 w-full px-4">
                                        <button
                                            type="button"
                                            onClick={() => setShowSubtitles(!showSubtitles)}
                                            className={cn(
                                                'min-w-[56px] min-h-[56px] flex items-center justify-center rounded-full transition-all duration-200 shadow-lg active:scale-95',
                                                showSubtitles
                                                    ? 'bg-stone-800 text-indigo-400 border border-indigo-900/50 hover:bg-stone-700'
                                                    : 'bg-stone-800 text-stone-400 border border-stone-700 hover:bg-stone-700 hover:text-stone-200'
                                            )}
                                            title={showSubtitles ? 'Hide Subtitles' : 'Show Subtitles'}
                                            aria-label={showSubtitles ? 'Hide subtitles' : 'Show subtitles'}
                                        >
                                            <Captions className="w-6 h-6" aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={handleToggleConnection}
                                            className="p-5 bg-red-600 hover:bg-red-500 text-white rounded-full shadow-lg hover:shadow-red-900/50 transition-all active:scale-95 flex items-center justify-center border-4 border-stone-900"
                                            title="End Conversation"
                                            aria-label="End Live Talk conversation"
                                        >
                                            <PhoneOff className="w-7 h-7" aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={toggleMute}
                                            className={cn(
                                                'min-w-[56px] min-h-[56px] flex items-center justify-center rounded-full transition-all duration-200 shadow-lg border active:scale-95',
                                                isMuted
                                                    ? 'bg-red-950/50 text-red-400 border-red-900/50 hover:bg-red-900/50'
                                                    : 'bg-stone-800 text-emerald-400 border-emerald-900/30 hover:bg-stone-700 hover:text-emerald-300'
                                            )}
                                            title={isMuted ? 'Unmute Microphone' : 'Mute Microphone'}
                                            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                                        >
                                            {isMuted ? (
                                                <MicOff className="w-6 h-6" aria-hidden="true" />
                                            ) : (
                                                <Mic className="w-6 h-6" aria-hidden="true" />
                                            )}
                                        </button>
                                    </div>
                                ) : (
                                    <>
                                        <button
                                            type="button"
                                            onClick={handleToggleConnection}
                                            className="min-h-[52px] bg-emerald-600 text-white font-bold text-base sm:text-lg px-8 py-3.5 rounded-full shadow-[0_0_20px_rgba(16,185,129,0.4)] hover:bg-emerald-500 transition-all active:scale-95 w-full max-w-[280px]"
                                        >
                                            Start Connection
                                        </button>
                                        {connectionState !== 'error' && (
                                            <p className="text-center text-sm text-stone-400 max-w-[250px] font-medium">
                                                Tap to connect with MindFlow Live Talk.
                                            </p>
                                        )}
                                    </>
                                )}
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Settings Right Sidebar */}
            <AnimatePresence>
                {isSettingsOpen && (
                    <motion.div
                        initial={{ x: '100%' }}
                        animate={{ x: 0 }}
                        exit={{ x: '100%' }}
                        transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                        className="fixed inset-y-0 right-0 z-[60] w-72 bg-white dark:bg-slate-900 border-l border-gray-200 dark:border-slate-800 flex flex-col shadow-2xl"
                    >
                        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-slate-800">
                            <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Settings</h2>
                            <button
                                type="button"
                                onClick={() => setIsSettingsOpen(false)}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-gray-500 dark:text-slate-400 hover:bg-gray-100 dark:hover:bg-slate-800 hover:text-gray-900 dark:hover:text-white transition-colors active:scale-95"
                                aria-label="Close settings"
                            >
                                <X className="h-5 w-5" aria-hidden="true" />
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto p-4 space-y-6">
                            {/* Model Selector */}
                            <div className="space-y-3 relative">
                                <span id="ai-chat-model-label" className="text-sm font-medium text-gray-700 dark:text-slate-200 flex items-center gap-2">
                                    <Zap className="h-4 w-4 text-amber-500" aria-hidden="true" />
                                    AI Model
                                </span>
                                <div className="relative">
                                    <button
                                        type="button"
                                        onClick={() => setIsModelDropdownOpen(!isModelDropdownOpen)}
                                        className="w-full min-h-[52px] flex items-center justify-between p-3 rounded-xl border bg-white dark:bg-slate-800 border-gray-200 dark:border-slate-700 hover:border-indigo-300 dark:hover:border-indigo-600 transition-colors"
                                    >
                                        <div className="flex flex-col items-start text-left">
                                            <span className="text-sm font-medium text-gray-900 dark:text-white">
                                                {activeModel
                                                    ? MODEL_CONFIGS[activeModel as keyof typeof MODEL_CONFIGS]?.displayName
                                                    : 'Select Model'}
                                            </span>
                                            <span className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                                                {activeModel
                                                    ? `${MODEL_CONFIGS[activeModel as keyof typeof MODEL_CONFIGS]?.rpd} req/day limit`
                                                    : ''}
                                            </span>
                                        </div>
                                        <ChevronDown
                                            className={cn(
                                                'h-5 w-5 text-gray-400 transition-transform duration-200',
                                                isModelDropdownOpen && 'rotate-180'
                                            )}
                                            aria-hidden="true"
                                        />
                                    </button>

                                    <AnimatePresence>
                                        {isModelDropdownOpen && (
                                            <motion.div
                                                initial={{ opacity: 0, y: -10 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                exit={{ opacity: 0, y: -10 }}
                                                transition={{ duration: 0.15 }}
                                                className="absolute top-full left-0 right-0 mt-2 bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden z-50"
                                            >
                                                <div className="max-h-60 overflow-y-auto p-1">
                                                    {Object.values(MODEL_CONFIGS).map((m) => (
                                                        <button
                                                            type="button"
                                                            key={m.id}
                                                            onClick={() => {
                                                                setActiveModel(m.id as any);
                                                                setIsModelDropdownOpen(false);
                                                            }}
                                                            className={cn(
                                                                'w-full min-h-[48px] flex items-center justify-between p-3 rounded-lg transition-colors text-left',
                                                                activeModel === m.id
                                                                    ? 'bg-indigo-50 dark:bg-indigo-950/60'
                                                                    : 'hover:bg-gray-50 dark:hover:bg-slate-700/60'
                                                            )}
                                                        >
                                                            <div className="flex flex-col">
                                                                <span
                                                                    className={cn(
                                                                        'text-sm font-medium',
                                                                        activeModel === m.id
                                                                            ? 'text-indigo-700 dark:text-indigo-300'
                                                                            : 'text-gray-700 dark:text-slate-200'
                                                                    )}
                                                                >
                                                                    {m.displayName}
                                                                </span>
                                                                <span className="text-xs text-gray-500 dark:text-slate-400 mt-0.5">
                                                                    {m.rpd} req/day limit
                                                                </span>
                                                            </div>
                                                            {activeModel === m.id && (
                                                                <div className="h-4 w-4 rounded-full border-2 border-indigo-500 flex items-center justify-center shrink-0">
                                                                    <div className="h-2 w-2 rounded-full bg-indigo-500" />
                                                                </div>
                                                            )}
                                                        </button>
                                                    ))}
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>
                                </div>
                            </div>

                            {/* Grounding Toggle */}
                            <div className="space-y-3">
                                <span id="ai-chat-grounding-label" className="text-sm font-medium text-gray-700 dark:text-slate-200 flex items-center gap-2">
                                    <Globe className="h-4 w-4 text-blue-500" aria-hidden="true" />
                                    Grounding Preference
                                </span>
                                <div className="flex rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800 p-1 gap-1">
                                    {(['auto', 'always', 'off'] as const).map((opt) => (
                                        <button
                                            type="button"
                                            key={opt}
                                            onClick={() => setGroundingState(opt)}
                                            className={cn(
                                                'flex-1 min-h-[44px] rounded-lg px-2 py-1.5 text-xs font-medium capitalize transition-all duration-200 active:scale-95',
                                                groundingState === opt
                                                    ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm ring-1 ring-gray-200 dark:ring-slate-600'
                                                    : 'text-gray-600 dark:text-slate-300 hover:text-gray-900 dark:hover:text-white'
                                            )}
                                        >
                                            {opt === 'auto' ? 'Auto' : opt === 'always' ? 'Always' : 'Off'}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* App Context Toggle */}
                            <div className="flex items-center justify-between gap-3">
                                <div>
                                    <span className="text-sm font-medium text-gray-700 dark:text-slate-200 block">
                                        App Context
                                    </span>
                                    <span className="text-xs text-gray-500 dark:text-slate-400 block mt-0.5">
                                        Include quiz performance stats in chat
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    role="switch"
                                    aria-checked={includeAppData}
                                    aria-label="Toggle app context"
                                    onClick={() => setIncludeAppData(!includeAppData)}
                                    className={cn(
                                        'relative inline-flex h-7 w-12 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900 shrink-0',
                                        includeAppData ? 'bg-indigo-600' : 'bg-gray-300 dark:bg-slate-700'
                                    )}
                                >
                                    <span
                                        className={cn(
                                            'inline-block h-5 w-5 transform rounded-full bg-white transition-transform duration-200 ease-in-out shadow-sm',
                                            includeAppData ? 'translate-x-6' : 'translate-x-1'
                                        )}
                                    />
                                </button>
                            </div>

                            <div className="w-full h-px bg-gray-200 dark:bg-slate-800" />

                            {/* Export PDF Button */}
                            <button
                                type="button"
                                onClick={() => {
                                    setIsSettingsOpen(false);
                                    void exportToPDF();
                                }}
                                disabled={isExporting || messages.length === 0}
                                className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-2.5 text-sm font-medium text-gray-700 dark:text-slate-200 hover:bg-gray-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
                            >
                                {isExporting ? (
                                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                ) : (
                                    <Download className="h-4 w-4" aria-hidden="true" />
                                )}
                                <span>Download as PDF</span>
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Settings Overlay */}
            <AnimatePresence>
                {isSettingsOpen && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-[55] bg-black/50 backdrop-blur-sm"
                        onClick={() => setIsSettingsOpen(false)}
                    />
                )}
            </AnimatePresence>

            <ConfirmDialog
                isOpen={pendingDeleteConvId !== null}
                onClose={() => setPendingDeleteConvId(null)}
                onConfirm={() => {
                    if (pendingDeleteConvId) {
                        void deleteConversation(pendingDeleteConvId);
                    }
                    setPendingDeleteConvId(null);
                }}
                title="Delete Conversation?"
                message="This removes the AI chat conversation from your local history."
                confirmText="Delete"
                confirmStyle="danger"
            />
        </div>
    );
};
