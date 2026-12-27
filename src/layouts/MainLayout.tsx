import React, { useContext, useEffect, useState, useRef, useLayoutEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { HydrationDebugger } from '../components/debug/HydrationDebugger';
import { useDebugStore } from '../stores/useDebugStore';
import { PresenceAvatar } from '../components/ui/PresenceAvatar';
import { getCanonicalAvatarUrl } from '../utils/avatar';
import { useLocation, useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';
import { motion, AnimatePresence } from 'framer-motion';
import { useAppConfigStore } from '@/stores/useAppConfigStore';
import { isSafeHttpOrInternalUrl } from '@/config/remoteConfigSchema';
import { LayoutDashboard, ClipboardCheck, ShoppingBag, User, Settings, Menu, Search, Play, MessageSquare, ArrowLeft } from 'lucide-react';
import { MindFlowAiIcon } from '@/features/ai/components/MindFlowAiIcon';
import { MindyAiOrbFlightOverlay, MINDY_ORB_MERGE_EVENT } from '@/features/ai/components/MindyAiOrbFlightOverlay';
import { cn } from '../utils/cn';
import { useAuth } from '../features/auth/context/AuthContext';
import { useQuizContext } from '../features/quiz/context/QuizContext';
import { useSettingsStore } from '../stores/useSettingsStore';
import { useLayoutStore } from '../stores/useLayoutStore';
import { useSocialStore } from '@/features/community/stores/useSocialStore';
import { ShareToChatSheet } from '@/features/community/components/chat/ShareToChatSheet';
import {
  attachNativeShareListener,
  consumePendingExternalShare,
  usePendingShareStore,
} from '@/features/community/services/shareBridgeService';
import {
  registerNativeChatPush,
} from '@/features/community/services/nativePushService';
import { syncExistingWebPushIfGranted } from '@/features/notifications/hooks/usePushNotifications';
import { ClaymorphismSwitch } from '../features/quiz/components/ui/ClaymorphismSwitch';
import { NotificationBell } from '../features/notifications/components/NotificationBell';
import { SidePanel } from './SidePanel';
import { triggerHaptic } from '@/lib/haptics';
import { useSyncStore } from '@/features/quiz/stores/useSyncStore';
import { prefetchRouteIntent } from '@/hooks/useIntentPrefetch';


/**
 * Unique identifiers for the main navigation tabs.
 */
export type TabID = 'home' | 'mock-tests' | 'purchased' | 'school' | 'create' | 'profile' | 'ai' | 'community' | 'messages' | 'search' | 'reels';

/**
 * Props for the MainLayout component.
 */
interface MainLayoutProps {
  maxWidthClass?: string;
  /** The main content to render within the layout frame. */
  children: React.ReactNode;
  /** The currently active navigation tab. */
  activeTab: any;
  /** Callback to switch tabs. */
  onTabChange: (tab: TabID) => void;
  /** Callback to open the settings modal. */
  onOpenSettings: () => void;
}

/**
 * The primary application layout shell.
 *
 * Provides:
 * - Sticky Top Header (Logo + Avatar/Settings).
 * - Scrollable Main Content Area.
 * - Sticky Bottom Navigation Bar (Tabs).
 * - Responsive constraints (centered content max-width).
 *
 * @param {MainLayoutProps} props - The layout configuration.
 * @returns {JSX.Element} The rendered layout.
 */
export const MainLayout: React.FC<MainLayoutProps> = ({ 
  children, 
  activeTab, 
  onTabChange,
  onOpenSettings 
, maxWidthClass = "max-w-3xl" }) => {
  const { user, profile } = useAuth();
  const { brandingConfig, previewBranding, isPreviewingConfig } = useAppConfigStore(
    useShallow((state) => ({
      brandingConfig: state.config.branding,
      previewBranding: state.previewConfig?.branding,
      isPreviewingConfig: state.isPreviewing,
    }))
  );
  const activeBranding =
    isPreviewingConfig && previewBranding ? previewBranding : brandingConfig;
  const brandAppName = activeBranding?.appName?.trim() || 'MindFlow';
  const rawLogoUrl =
    typeof activeBranding?.logoUrl === 'string' ? activeBranding.logoUrl.trim() : '';
  const brandLogoUrl =
    rawLogoUrl && isSafeHttpOrInternalUrl(rawLogoUrl) ? rawLogoUrl : null;
  const [logoLoadError, setLogoLoadError] = useState(false);

  useEffect(() => {
    setLogoLoadError(false);
  }, [brandLogoUrl]);
  useEffect(() => {
    useDebugStore.getState().logEvent('MainLayout rendered', { profileExists: !!profile, metadataUrl: user?.user_metadata?.avatar_url });
  }, [user, profile]);
  const { isReviewMode } = useQuizContext();
  const { isDarkMode, toggleDarkMode } = useSettingsStore();
  const { isSocialMode, toggleSocialMode } = useSocialStore();
  const {
    hideGlobalFooter,
    hideGlobalHeader,
    isBottomNavHidden: storeBottomNavHidden = false,
    setIsBottomNavHidden,
  } = useLayoutStore();
  const isBottomNavHidden = Boolean(storeBottomNavHidden);
  const location = useLocation();
  const navigate = useNavigate();
  const pendingShare = usePendingShareStore((s) => s.pendingShare);
  const pendingSyncCount = useSyncStore((s) => s.queue.length);

  // Wire External Share Target, Native Push Deep-Links & Service Worker Navigation Bridges
  useEffect(() => {
    if (!user?.id) return;

    void consumePendingExternalShare();
    const detachShare = attachNativeShareListener();
    void registerNativeChatPush(user.id);
    void syncExistingWebPushIfGranted(user.id);

    const handlePushNavigate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ route?: string }>).detail;
      if (detail?.route) {
        navigate(detail.route);
      }
    };

    const handleSwMessage = (ev: MessageEvent) => {
      const data = ev.data;
      if (!data || typeof data !== 'object') return;
      const navTarget =
        typeof data.url === 'string'
          ? data.url
          : typeof data.route === 'string'
          ? data.route
          : null;
      if (data.type === 'MINDFLOW_NAVIGATE' && navTarget) {
        const cleaned = navTarget.replace(/^#/, '');
        navigate(cleaned.startsWith('/') ? cleaned : `/${cleaned}`);
      } else if (data.type === 'MINDFLOW_CONSUME_SHARE') {
        void consumePendingExternalShare();
      }
    };

    window.addEventListener('mindflow:push-navigate', handlePushNavigate);
    navigator.serviceWorker?.addEventListener('message', handleSwMessage);

    return () => {
      detachShare();
      window.removeEventListener('mindflow:push-navigate', handlePushNavigate);
      navigator.serviceWorker?.removeEventListener('message', handleSwMessage);
    };
  }, [user?.id, navigate]);
  const isAIFullScreen = location.pathname.startsWith('/ai/chat') || location.pathname.startsWith('/ai/talk') || location.pathname.startsWith('/quiz/live') || location.pathname.startsWith('/tools/text-exporter') || location.pathname.startsWith('/tools/flashcard-maker');
  const isReelCommentsRoute = /^\/community\/reels\/[^/]+\/comments\/?$/.test(location.pathname);
  const isReelsFullScreen = location.pathname.startsWith('/community/reels') && !isReelCommentsRoute;
  const isMessagingFullScreen = location.pathname.startsWith('/messages');

  const isHeaderHiddenRoute = [
    '/ai',
    '/dashboard/subjects',
    '/todays-plan',
    '/daily-mission',
    '/progress',
    '/mcqs',
    '/mcqs/uploadcustomquiz',
    '/notification',
    '/notifications',
    '/profile',
    '/profile/ai-usage',
    '/profile/support',
    '/settings',
    '/settings/delete-account',
    '/quiz/config',
    '/quiz/analytics',
    '/quiz/bookmarks',
    '/bookmarks',
    '/vocab/synonyms/config',
    '/vocab/idioms/config',
    '/vocab/ows/config',
    '/mistake-notebook',
    '/quiz/mistakes'
  ].includes(location.pathname) ||
    location.pathname.startsWith('/settings') ||
    location.pathname.startsWith('/about') ||
    location.pathname.startsWith('/result') ||
    location.pathname.includes('/result/') ||
    location.pathname.startsWith('/tools/answer-key-calculator') ||
    location.pathname.startsWith('/mcqs/test-series') ||
    location.pathname.startsWith('/quiz/library') ||
    location.pathname.startsWith('/purchased') ||
    location.pathname.startsWith('/u/') ||
    location.pathname.startsWith('/community/post/') ||
    isReelCommentsRoute;

  // Auto toggle based on pathname if user lands directly on a social route
  useEffect(() => {
    if (location.pathname.startsWith('/community') || location.pathname.startsWith('/messages')) {
      if (!isSocialMode) toggleSocialMode(true);
    } else if (isSocialMode && !location.pathname.startsWith('/community') && !location.pathname.startsWith('/messages')) {
      toggleSocialMode(false);
    }
  }, [location.pathname]);

  const [isSidePanelOpen, setIsSidePanelOpen] = useState(false);
  const [isAiOrbMerging, setIsAiOrbMerging] = useState(false);
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let resetTimer: number | null = null;
    const handleMergePulse = () => {
      setIsAiOrbMerging(true);
      if (resetTimer !== null) window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        setIsAiOrbMerging(false);
        resetTimer = null;
      }, 600);
    };
    window.addEventListener(MINDY_ORB_MERGE_EVENT, handleMergePulse);
    return () => {
      window.removeEventListener(MINDY_ORB_MERGE_EVENT, handleMergePulse);
      if (resetTimer !== null) window.clearTimeout(resetTimer);
    };
  }, []);
  const bottomNavContainerRef = useRef<HTMLElement>(null);
  const isNavHiddenRef = useRef<boolean>(isBottomNavHidden);
  isNavHiddenRef.current = isBottomNavHidden;

  // Keep offscreen hidden nav non-interactive for keyboard / assistive tech
  useEffect(() => {
    const el = bottomNavContainerRef.current;
    if (!el) return;
    if (isBottomNavHidden) {
      el.setAttribute('inert', '');
    } else {
      el.removeAttribute('inert');
    }
  }, [isBottomNavHidden]);

  // Smooth scroll-direction auto-hide for global bottom navigation bar
  useEffect(() => {
    const setHidden = (next: boolean) => {
      if (isNavHiddenRef.current === next) return;
      isNavHiddenRef.current = next;
      if (typeof setIsBottomNavHidden === 'function') {
        setIsBottomNavHidden(next);
      }
    };

    const isNavDisabled =
      isReviewMode || isAIFullScreen || isReelsFullScreen || isMessagingFullScreen || hideGlobalFooter;

    setHidden(false);
    if (isNavDisabled || typeof window === 'undefined') {
      return () => {
        setHidden(false);
      };
    }

    const SCROLL_DELTA_THRESHOLD = 10;
    const TOP_REVEAL_OFFSET = 12;
    const MIN_SCROLLABLE_RANGE = 64;

    let lastWindowY = Math.max(0, window.scrollY || 0);
    let lastMainY = Math.max(0, mainRef.current?.scrollTop ?? 0);
    let rafId: number | null = null;
    let pendingSource: 'window' | 'main' | null = null;

    const processScroll = () => {
      rafId = null;
      const source = pendingSource ?? 'window';
      pendingSource = null;

      // Never toggle nav behind an active modal/bottom sheet
      if (typeof document !== 'undefined' && document.querySelector('dialog[open]')) {
        return;
      }

      const mainEl = mainRef.current;
      if (source === 'main' && mainEl) {
        const scrollTop = mainEl.scrollTop;
        const maxScroll = Math.max(0, mainEl.scrollHeight - mainEl.clientHeight);
        if (maxScroll < MIN_SCROLLABLE_RANGE || scrollTop <= TOP_REVEAL_OFFSET) {
          setHidden(false);
          lastMainY = Math.max(0, scrollTop);
          return;
        }
        if (scrollTop < 0 || scrollTop >= maxScroll - 2) {
          return;
        }
        const delta = scrollTop - lastMainY;
        if (Math.abs(delta) < SCROLL_DELTA_THRESHOLD) {
          return;
        }
        setHidden(delta > 0);
        lastMainY = scrollTop;
        return;
      }

      const docEl = document.scrollingElement || document.documentElement;
      const scrollTop = window.scrollY || docEl.scrollTop || 0;
      const viewportHeight = window.innerHeight || docEl.clientHeight || 0;
      const maxScroll = Math.max(0, docEl.scrollHeight - viewportHeight);

      if (maxScroll < MIN_SCROLLABLE_RANGE || scrollTop <= TOP_REVEAL_OFFSET) {
        setHidden(false);
        lastWindowY = Math.max(0, scrollTop);
        return;
      }
      if (scrollTop < 0 || scrollTop >= maxScroll - 2) {
        return;
      }
      const delta = scrollTop - lastWindowY;
      if (Math.abs(delta) < SCROLL_DELTA_THRESHOLD) {
        return;
      }
      setHidden(delta > 0);
      lastWindowY = scrollTop;
    };

    const schedule = (source: 'window' | 'main') => {
      pendingSource = source;
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(processScroll);
    };

    const onWindowScroll = () => schedule('window');
    const onMainScroll = () => schedule('main');

    window.addEventListener('scroll', onWindowScroll, { passive: true });
    const mainEl = mainRef.current;
    mainEl?.addEventListener('scroll', onMainScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', onWindowScroll);
      mainEl?.removeEventListener('scroll', onMainScroll);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      setHidden(false);
    };
  }, [
    location.pathname,
    isReviewMode,
    isAIFullScreen,
    isReelsFullScreen,
    isMessagingFullScreen,
    hideGlobalFooter,
    setIsBottomNavHidden,
  ]);

  const handleBottomTabPress = (tab: TabID) => {
    if (tab === activeTab) {
      const windowScrollY = typeof window !== 'undefined' ? window.scrollY : 0;
      const mainScrollTop = mainRef.current?.scrollTop ?? 0;
      if (windowScrollY > 16 || mainScrollTop > 16) {
        if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        if (mainRef.current && typeof mainRef.current.scrollTo === 'function') {
          mainRef.current.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }
    }
    onTabChange(tab);
  };

  // Golden Ring Animation Setup
  const [indicatorStyle, setIndicatorStyle] = useState({ left: 0, width: 0, height: 48, top: 8, borderRadius: 16, opacity: 0 });
  const navRef = useRef<HTMLDivElement>(null);
  const homeRef = useRef<HTMLButtonElement>(null);
  const mockTestsRef = useRef<HTMLButtonElement>(null);
  const purchasedRef = useRef<HTMLButtonElement>(null);
  const profileRef = useRef<HTMLButtonElement>(null);
  const aiRef = useRef<HTMLButtonElement>(null);
  const communityRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLButtonElement>(null);
  const reelsRef = useRef<HTMLButtonElement>(null);
  const messagesRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const updateIndicator = () => {
      let activeRef = null;
      let isAi = false;
      if (activeTab === 'home') activeRef = homeRef;
      else if (activeTab === 'mock-tests') activeRef = mockTestsRef;
      else if (activeTab === 'purchased') activeRef = purchasedRef;
      else if (activeTab === 'profile') activeRef = profileRef;
      else if (activeTab === 'community') activeRef = communityRef;
      else if (activeTab === 'search') activeRef = searchRef;
      else if (activeTab === 'reels') activeRef = reelsRef;
      else if (activeTab === 'messages') activeRef = messagesRef;
      else if (activeTab === 'ai') {
        activeRef = aiRef;
        isAi = true;
      }

      if (activeRef && activeRef.current && navRef.current) {
        const navRect = navRef.current.getBoundingClientRect();
        const tabRect = activeRef.current.getBoundingClientRect();

        // Calculate offset relative to the nav container
        // offsetLeft avoids issues when scroll is present or viewport resize happens unexpectedly
        const baseLeft = tabRect.left - navRect.left;
        const baseWidth = tabRect.width;

        if (isAi) {
          // AI Button logic: Wrap the elevated circular button
          const height = tabRect.height + 12; // Extra padding
          const widthForAi = tabRect.width + 12;
          const leftForAi = baseLeft - 6; // Center the larger outline over the button
          const top = tabRect.top - navRect.top - 6;

          setIndicatorStyle({
            left: leftForAi,
            width: widthForAi,
            height: height,
            top: top,
            borderRadius: height / 2,
            opacity: 1
          });
        } else {
          // Standard tab logic
          const height = 56; // Increased from 48 to wrap text completely
          // Vertically center in the 56px (h-14) nav container
          const top = (56 - height) / 2;
          const left = baseLeft - 4;
          const width = baseWidth + 8;

          setIndicatorStyle({
            left,
            width,
            height,
            top,
            borderRadius: 16, // rounded-2xl
            opacity: 1
          });
        }
      } else {
        setIndicatorStyle(prev => ({ ...prev, opacity: 0 }));
      }
    };

    // Observe nav container via ResizeObserver to avoid unnecessary forced reflows (Perf #23)
    const timeoutId = setTimeout(updateIndicator, 50);
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && navRef.current) {
      resizeObserver = new ResizeObserver(() => {
        updateIndicator();
      });
      resizeObserver.observe(navRef.current);
    }

    window.addEventListener('resize', updateIndicator);
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', updateIndicator);
      clearTimeout(timeoutId);
    };
  }, [activeTab, isSocialMode]);


  const handleProfileClick = () => {
    if (user) {
      handleBottomTabPress('profile');
    }
  };

  useEffect(() => {
    if (!document.getElementById('mesh-keyframes')) {
        const style = document.createElement('style');
        style.id = 'mesh-keyframes';
        style.innerHTML = `
            @keyframes flow {
                0% { background-position: 0% 50%; }
                50% { background-position: 100% 50%; }
                100% { background-position: 0% 50%; }
            }
            .animate-flow {
                background-size: 200% 200%;
                animation: flow 15s ease infinite;
            }
        `;
        document.head.appendChild(style);
    }
  }, []);

  const isNativePlatform = Capacitor.isNativePlatform();
  const isGlobalHeaderVisible =
    !isReviewMode &&
    !isAIFullScreen &&
    !isReelsFullScreen &&
    !isSocialMode &&
    !hideGlobalHeader &&
    !isHeaderHiddenRoute;

  return (
    <div className={cn(
        "flex flex-col overscroll-none transition-colors duration-700 relative bg-gradient-to-br from-indigo-50 via-purple-50 to-white dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 animate-flow",
        isAIFullScreen ? "h-[100dvh] w-screen overflow-hidden fixed inset-0" : isReelsFullScreen ? "h-[calc(100dvh-3.5rem-env(safe-area-inset-bottom))] w-screen overflow-hidden fixed top-0 left-0" : isMessagingFullScreen ? "h-[100dvh] md:min-h-screen" : "min-h-screen"
    )}>
      
      {/* --- Top Header: Strictly Fixed on Android Capacitor APK, Flexible in Web Browser --- */}
      {isGlobalHeaderVisible && (
      <header
        data-testid="main-layout-header"
        data-header-mode={isNativePlatform ? 'native-fixed' : 'web-flexible'}
        className={cn(
          "z-40 w-full pt-[env(safe-area-inset-top)] transition-all duration-300 group overflow-visible",
          isNativePlatform ? "fixed top-0 left-0 right-0" : "relative"
        )}
      >
        {/* Glow Background Layer */}
        <div className="absolute inset-0 bg-white/40 dark:bg-slate-900/40 backdrop-blur-2xl transition-colors duration-300 z-0"></div>
        <div className="absolute inset-0 bg-gradient-to-br from-white/60 to-white/10 dark:from-white/10 dark:to-transparent z-0"></div>

        {/* Interactive Inner Shadow / Border */}
        <div className="absolute inset-0 border-b border-slate-200/80 dark:border-slate-800/80 shadow-xs z-10 transition-all duration-300"></div>

        {/* Centered Subtle Glow */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-full rounded-full blur-[60px] opacity-20 transition-opacity duration-500 z-0 bg-indigo-500"></div>

        <div className={cn(`${maxWidthClass} mx-auto px-4 h-14 flex items-center justify-between relative z-20`)}>

          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onTabChange('home')}
              aria-label={`${brandAppName} Home`}
              className="min-h-[44px] flex items-center gap-2 text-left cursor-pointer active:scale-95 transition-transform touch-manipulation min-w-0"
            >
              {brandLogoUrl && !logoLoadError ? (
                <div className="w-8 h-8 rounded-lg bg-white/80 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 overflow-hidden flex items-center justify-center shrink-0">
                  <img
                    src={brandLogoUrl}
                    alt={`${brandAppName} logo`}
                    className="w-6 h-6 object-contain"
                    onError={() => setLogoLoadError(true)}
                  />
                </div>
              ) : (
                <div className="bg-indigo-600 p-1.5 rounded-lg shrink-0">
                  <MindFlowAiIcon variant="brand" size="sm" className="text-white" />
                </div>
              )}
              <div className="flex flex-col min-w-0">
                <span className="text-lg font-black tracking-tight text-gray-900 dark:text-white transition-colors duration-300 leading-none truncate max-w-[140px] sm:max-w-[200px]">
                  {brandAppName}
                </span>
                <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 leading-none mt-0.5">
                  v{import.meta.env.VITE_APP_VERSION}
                </span>
              </div>
            </button>
          </div>
          
          <div className="flex items-center gap-2">
            <div className="mr-2 flex-shrink-0 flex items-center justify-center">
              <ClaymorphismSwitch checked={isDarkMode} onChange={toggleDarkMode} />
            </div>
            {user ? (
              <div className="flex items-center gap-2">
                <NotificationBell />
                <button
                  type="button"
                  onClick={() => onTabChange('profile')}
                  aria-label="Open Profile"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-opacity duration-200 hover:opacity-80"
                >
                  <PresenceAvatar
                    userId={user.id}
                    avatarUrl={getCanonicalAvatarUrl(profile, user)}
                    altText="User Avatar"
                    className="w-8 h-8"
                  />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:bg-gray-800 dark:text-slate-400 dark:hover:bg-slate-800 rounded-full transition-colors"
               aria-label="Open Settings">
                <Settings className="w-5 h-5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsSidePanelOpen(true)}
              aria-label="Open Menu"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2 -mr-2 rounded-xl hover:bg-gray-100 dark:hover:bg-slate-800 text-gray-700 dark:text-gray-300 transition-colors"
            >
              <Menu className="w-6 h-6" />
            </button>
          </div>
        </div>
      </header>
      )}

      <SidePanel isOpen={isSidePanelOpen} onClose={() => setIsSidePanelOpen(false)} onTabChange={(tab: string) => onTabChange(tab as any)} />

      {/* --- Main Scrollable Content --- */}
      <main
        ref={mainRef}
        data-testid="main-layout-content"
        className={cn(
        "flex-1 w-full relative z-0 overscroll-none",
        (isAIFullScreen || isReelsFullScreen)
            ? "max-w-none p-0 overflow-hidden h-full"
            : isMessagingFullScreen
              ? "max-w-none w-full p-0 mx-auto flex flex-col"
              : isHeaderHiddenRoute
                ? "max-w-none p-0 mx-auto"
                : cn(
                    `${maxWidthClass} mx-auto px-4`,
                    isGlobalHeaderVisible && isNativePlatform
                      ? "pt-[calc(3.5rem+env(safe-area-inset-top,0px)+1rem)]"
                      : "pt-4",
                    isReviewMode ? "pb-4" : "pb-24"
                  )
      )}>
        {children}
      </main>
      <HydrationDebugger />

      {/* --- Sticky Bottom Tab Bar --- */}

      <nav
        ref={bottomNavContainerRef}
        data-nav-hidden={isBottomNavHidden ? 'true' : 'false'}
        aria-hidden={isBottomNavHidden || undefined}
        className={cn(
          "main-layout-nav",
          "fixed bottom-0 left-0 w-full z-[10000] transition-[transform,colors] duration-300 ease-out will-change-transform motion-reduce:transition-none pb-[max(0.25rem,env(safe-area-inset-bottom,0px))] pt-2 group overflow-visible",
          isBottomNavHidden ? 'translate-y-[calc(100%+2.5rem)] pointer-events-none' : 'translate-y-0',
          isReviewMode || isAIFullScreen || isMessagingFullScreen || hideGlobalFooter ? 'hidden' : 'block'
        )}
      >
        {/* Glow Background Layer */}
        <div className="absolute inset-0 bg-white/40 dark:bg-slate-900/40 backdrop-blur-2xl transition-colors duration-300 z-0"></div>
        <div className="absolute inset-0 bg-gradient-to-tr from-white/60 to-white/10 dark:from-white/10 dark:to-transparent z-0"></div>

        {/* Interactive Inner Shadow / Border */}
        <div className="absolute inset-0 border-t border-slate-200/80 dark:border-slate-800/80 shadow-lg z-10 transition-all duration-300"></div>

        {/* Centered Subtle Glow */}
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-full rounded-full blur-[60px] opacity-20 transition-opacity duration-500 z-0 bg-indigo-500"></div>
        <div ref={navRef} role="tablist" className={cn(`${maxWidthClass} mx-auto px-2 h-14 flex items-center justify-around relative z-20`)}>
          
                    {/* Golden Ring Active Indicator */}
          <motion.div
            className="absolute left-0 top-0 pointer-events-none z-0"
            animate={{
              x: indicatorStyle.left,
              y: indicatorStyle.top,
              width: indicatorStyle.width,
              height: indicatorStyle.height,
              borderRadius: indicatorStyle.borderRadius,
              opacity: indicatorStyle.opacity,
            }}
            transition={{ type: "spring", stiffness: 300, damping: 25 }}
            style={{
              willChange: 'transform, width, height, border-radius, opacity',
              transform: 'translateZ(0)'
            }}
          >
            {/* Glow Layer */}
            <div className="absolute inset-0 bg-[var(--gold-glow)] blur-xl" style={{ borderRadius: 'inherit' }}></div>

            {/* Inner Plate & Clip Mask Container */}
            <div className="absolute inset-0 overflow-hidden p-[2px]" style={{ borderRadius: 'inherit' }}>
              {/* Rotating Conic Gradient */}
              <div className="absolute inset-[-100%] indicator-gradient" style={{
                background: 'conic-gradient(from 0deg, transparent 0%, var(--gold-2) 20%, var(--gold-3) 50%, var(--gold-2) 80%, transparent 100%)'
              }}></div>

              {/* Inner Plate Layer */}
              <div className="absolute inset-[2px] bg-white dark:bg-slate-900 shadow-[inset_0_2px_10px_rgba(0,0,0,0.05)] dark:shadow-[inset_0_2px_10px_rgba(0,0,0,0.3)]" style={{ borderRadius: 'inherit' }}></div>
            </div>
          </motion.div>

          {/* If we are in the community section, render Social Tabs instead */}
          {isSocialMode ? (
            <>
              <NavTab 
                id="community" 
                label="Feed" hideTextOnMobile
                icon={<LayoutDashboard className="w-6 h-6" />}
                isActive={(activeTab as any) === 'community'} 
                onClick={() => handleBottomTabPress('community')}
                buttonRef={communityRef}
              />
              
              <NavTab 
                id="search"
                label="Search" hideTextOnMobile
                icon={<Search className="w-6 h-6" />}
                isActive={(activeTab as any) === 'search'}
                onClick={() => handleBottomTabPress('search')}
                buttonRef={searchRef}
              />
              
              <NavTab
                id="reels"
                label="Reels" hideTextOnMobile
                icon={<Play className="w-6 h-6" />}
                isActive={(activeTab as any) === 'reels'}
                onClick={() => handleBottomTabPress('reels')}
                buttonRef={reelsRef}
              />

              <NavTab
                id="messages"
                label="Messages" hideTextOnMobile
                icon={<MessageSquare className="w-6 h-6" />}
                isActive={(activeTab as any) === 'messages'}
                onClick={() => handleBottomTabPress('messages')}
                buttonRef={messagesRef}
              />

              <NavTab
                id="home"
                label="Learn" hideTextOnMobile
                icon={<ArrowLeft className="w-6 h-6" />}
                isActive={false}
                onClick={() => handleBottomTabPress('home')}
                buttonRef={homeRef}
              />
            </>
          ) : (
            <>
              <NavTab 
                id="home" 
                label="Dashboard"
                icon={<LayoutDashboard className="w-6 h-6" />}
                isActive={activeTab === 'home'} 
                onClick={() => handleBottomTabPress('home')}
                onPrefetch={() => prefetchRouteIntent('dashboard')}
                buttonRef={homeRef}
              />
              
              <NavTab 
                id="mock-tests"
                label="Mock Tests"
                icon={<ClipboardCheck className="w-6 h-6" />}
                isActive={activeTab === 'mock-tests'}
                onClick={() => handleBottomTabPress('mock-tests')}
                onPrefetch={() => prefetchRouteIntent('mock-tests')}
                buttonRef={mockTestsRef}
              />
              
              <button 
                type="button"
                ref={aiRef}
                data-testid="main-nav-ai-orb"
                onPointerDown={() => prefetchRouteIntent('ai')}
                onFocus={() => prefetchRouteIntent('ai')}
                onClick={() => {
                  triggerHaptic('light');
                  handleBottomTabPress('ai');
                }}
                role="tab" aria-selected={activeTab === 'ai'} aria-label="AI Assistant" className="relative -top-5 min-w-[44px] min-h-[44px] group z-30 select-none active:scale-95 touch-manipulation transition-transform"
              >
                <div className={cn(
                  "relative w-14 h-14 rounded-full flex items-center justify-center shadow-lg transition-all duration-300 border-4 border-white dark:border-slate-900",
                  activeTab === 'ai'
                    ? "bg-gradient-to-br from-indigo-500 to-purple-600 text-white shadow-indigo-500/50 translate-y-1"
                    : "bg-gradient-to-br from-indigo-600 to-indigo-700 text-white hover:from-indigo-500 hover:to-indigo-600 shadow-indigo-600/30",
                  isAiOrbMerging && "scale-125 ring-4 ring-fuchsia-400/70 shadow-2xl shadow-fuchsia-500/60"
                )}>
                  <div className="absolute inset-0 rounded-full border border-white/20"></div>
                  {(activeTab === 'ai' || isAiOrbMerging) && (
                    <div className={cn(
                      "absolute inset-0 rounded-full blur-md -z-10",
                      isAiOrbMerging ? "bg-fuchsia-500/70 scale-125 animate-ping" : "bg-indigo-500/30"
                    )}></div>
                  )}
                  <MindFlowAiIcon variant="orb" size="md" />
                </div>
                <span className={cn(
                  "absolute -bottom-5 left-1/2 -translate-x-1/2 text-[10px] font-bold transition-colors hidden md:block",
                  activeTab === 'ai' ? "text-indigo-600 dark:text-indigo-400" : "text-gray-400 dark:text-slate-500"
                )}>
                  AI
                </span>
              </button>

              <NavTab
                id="purchased"
                label="My Purchase"
                icon={<ShoppingBag className="w-6 h-6" />}
                isActive={activeTab === 'purchased'}
                onClick={() => handleBottomTabPress('purchased')}
                onPrefetch={() => prefetchRouteIntent('purchased')}
                buttonRef={purchasedRef}
              />

              {user && (
                <NavTab
                  id="profile"
                  label="Profile"
                  icon={<User className="w-6 h-6" />}
                  isActive={activeTab === 'profile'}
                  onClick={handleProfileClick}
                  onPrefetch={() => prefetchRouteIntent('profile')}
                  buttonRef={profileRef}
                />
              )}
            </>
          )}
        </div>
</nav>
      {user?.id && pendingSyncCount > 0 && !isAIFullScreen && !isReelsFullScreen && (
        <div
          role="status"
          aria-live="polite"
          data-testid="offline-sync-queue-pill"
          className={cn(
            "fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] right-3 z-40 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/90 dark:bg-slate-800/95 text-white text-[11px] font-bold shadow-md border border-slate-700/80 backdrop-blur-md pointer-events-none transition-transform duration-300 ease-out will-change-transform motion-reduce:transition-none",
            isBottomNavHidden ? 'translate-y-[4.4rem]' : 'translate-y-0'
          )}
        >
          <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />
          <span>{pendingSyncCount} saved offline · auto-syncing</span>
        </div>
      )}
      {user?.id && pendingShare && <ShareToChatSheet />}
      <MindyAiOrbFlightOverlay />
    </div>
  );
};

// Helper Subcomponent for Tab Items
const NavTab = ({ id, label, icon, isActive, onClick, onPrefetch, buttonRef, hideTextOnMobile }: { id: string, label: string, icon: React.ReactNode, isActive: boolean, onClick: () => void, onPrefetch?: () => void, buttonRef?: React.RefObject<HTMLButtonElement | null>, hideTextOnMobile?: boolean }) => {
  const handleClick = () => {
    triggerHaptic('light');
    onClick();
  };

  return (
    <motion.button
      type="button"
      ref={buttonRef}
      onPointerDown={onPrefetch}
      onFocus={onPrefetch}
      onClick={handleClick}
      whileTap={{ scale: 0.95 }}
      transition={{ type: "spring", stiffness: 400, damping: 25 }}
      role="tab"
      aria-selected={isActive}
      className={cn(
        "relative flex flex-col items-center justify-center min-w-[4.5rem] min-h-[44px] px-2 py-1 w-auto transition-all group outline-none select-none touch-manipulation",
        isActive ? "" : "text-gray-400 hover:text-gray-600 dark:text-gray-300 dark:hover:text-slate-300"
      )}
    >
      <div className={cn(
        "relative z-10 p-1.5 rounded-xl transition-all duration-300",
        isActive
           ? ""
           : "bg-transparent group-hover:bg-gray-100/50 dark:group-hover:bg-gray-800/50"
      )}>
        {React.isValidElement(icon) ? React.cloneElement(icon as React.ReactElement<{ className?: string }>, {
           className: cn(
             (icon as React.ReactElement<{ className?: string }>).props.className,
             "transition-all duration-300",
             isActive ? "text-[var(--gold-2)] dark:text-[var(--gold-3)] scale-105" : ""
           )
        }) : icon}
      </div>
      <span className={cn(
        "text-[10px] font-bold mt-0.5 transition-all z-10",
        hideTextOnMobile ? "hidden md:block" : "",
        isActive
           ? "text-[var(--gold-2)] dark:text-[var(--gold-3)] font-black tracking-wide"
           : "font-semibold"
      )}>{label}</span>
    </motion.button>
  );
};
