import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useDebugStore } from '../stores/useDebugStore';
import { PresenceAvatar } from '../components/ui/PresenceAvatar';
import { getCanonicalAvatarUrl } from '../utils/avatar';
import { getUserDisplayName } from '../utils/user';
import { getVisibleAccountEmail, hasVerifiedRealEmail } from '../features/auth/utils/usernameUtils';
import {
  X,
  User,
  LogIn,
  Home,
  LayoutDashboard,
  Languages,
  Wrench,
  Download,
  Info,
  GraduationCap,
  Users,
  LogOut,
  ShoppingBag,
  ChevronRight,
  MessageSquare,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/context/AuthContext';
import { NativeDialog } from '../components/ui/NativeDialog';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '../utils/cn';
import { ROUTES } from '../config/routes';
import { chatCacheService } from '../features/community/services/chatCacheService';
import { getTotalUnreadCount } from '../features/community/api/chatApi';

interface SidePanelProps {
  isOpen: boolean;
  onClose: () => void;
  onTabChange: (tab: string) => void;
}

export const SidePanel: React.FC<SidePanelProps> = ({ isOpen, onClose, onTabChange }) => {
  const { user, profile, signOut } = useAuth();
  const isNative = Capacitor.isNativePlatform();
  const navigate = useNavigate();
  const location = useLocation();
  const isUnverifiedEmail = Boolean(user) && !hasVerifiedRealEmail(user, profile);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);

  const isMenuItemActive = (path: string): boolean => {
    if (!path.startsWith('/')) return false;
    const currentPath = location.pathname;
    if (path === '/dashboard') {
      return currentPath === '/dashboard' || currentPath === '/';
    }
    if (path === ROUTES.COMMUNITY) {
      return currentPath.startsWith(ROUTES.COMMUNITY);
    }
    if (path === ROUTES.MESSAGES) {
      return currentPath.startsWith(ROUTES.MESSAGES);
    }
    return currentPath === path || currentPath.startsWith(`${path}/`);
  };
  const isProfileActive =
    location.pathname === '/profile' || location.pathname.startsWith('/settings');

  useEffect(() => {
    if (!isOpen || !user) return;
    useDebugStore.getState().logEvent('SidePanel rendered', { profileExists: !!profile });
    let active = true;
    chatCacheService
      .getCachedRooms()
      .then((cached) => {
        if (active) {
          setUnreadMessagesCount(getTotalUnreadCount(cached));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, user, profile]);

  const handleNavigation = (path: string, tab?: string) => {
    triggerHaptic('light');
    onClose();
    if (path === 'DOWNLOAD_LINK') {
      window.open(
        'https://drive.google.com/drive/folders/1Owy8_qnvMOTw5WLRGLQajCiScN-dOHtF',
        '_blank'
      );
    } else if (path === 'HOME_LINK') {
      window.open('https://aklabx.github.io/MindFlow', '_self');
    } else {
      if (tab) onTabChange(tab);
      if (
        path === ROUTES.MESSAGES &&
        location.pathname &&
        !location.pathname.startsWith(ROUTES.MESSAGES)
      ) {
        navigate(path, { state: { returnTo: location.pathname } });
      } else {
        navigate(path);
      }
    }
  };

  const menuItems = [
    {
      icon: Home,
      label: 'Home',
      path: 'HOME_LINK',
      colorClasses: 'text-indigo-600 dark:text-indigo-400',
      bgClasses: 'bg-indigo-50 dark:bg-indigo-900/25 group-hover:bg-indigo-100 dark:group-hover:bg-indigo-900/40',
    },
    {
      icon: LayoutDashboard,
      label: 'Dashboard',
      path: '/dashboard',
      tab: 'home',
      colorClasses: 'text-fuchsia-600 dark:text-fuchsia-400',
      bgClasses: 'bg-fuchsia-50 dark:bg-fuchsia-900/25 group-hover:bg-fuchsia-100 dark:group-hover:bg-fuchsia-900/40',
    },
    {
      icon: Languages,
      label: 'English Zone',
      path: '/english',
      tab: 'home',
      colorClasses: 'text-rose-600 dark:text-rose-400',
      bgClasses: 'bg-rose-50 dark:bg-rose-900/25 group-hover:bg-rose-100 dark:group-hover:bg-rose-900/40',
    },
    {
      icon: Wrench,
      label: 'Tools',
      path: '/tools',
      tab: 'home',
      colorClasses: 'text-amber-600 dark:text-amber-400',
      bgClasses: 'bg-amber-50 dark:bg-amber-900/25 group-hover:bg-amber-100 dark:group-hover:bg-amber-900/40',
    },
    {
      icon: Download,
      label: 'Download',
      path: 'DOWNLOAD_LINK',
      colorClasses: 'text-cyan-600 dark:text-cyan-400',
      bgClasses: 'bg-cyan-50 dark:bg-cyan-900/25 group-hover:bg-cyan-100 dark:group-hover:bg-cyan-900/40',
    },
    {
      icon: Info,
      label: 'About Us',
      path: '/about',
      tab: 'home',
      colorClasses: 'text-slate-600 dark:text-slate-400',
      bgClasses: 'bg-slate-100 dark:bg-slate-800/70 group-hover:bg-slate-200/70 dark:group-hover:bg-slate-800',
    },
    {
      icon: GraduationCap,
      label: 'School Mode',
      path: '/school',
      tab: 'school',
      colorClasses: 'text-teal-600 dark:text-teal-400',
      bgClasses: 'bg-teal-50 dark:bg-teal-900/25 group-hover:bg-teal-100 dark:group-hover:bg-teal-900/40',
    },
    {
      icon: ShoppingBag,
      label: 'My Purchase',
      path: '/purchased',
      tab: 'purchased',
      colorClasses: 'text-emerald-600 dark:text-emerald-400',
      bgClasses: 'bg-emerald-50 dark:bg-emerald-900/25 group-hover:bg-emerald-100 dark:group-hover:bg-emerald-900/40',
    },
    {
      icon: MessageSquare,
      label: 'Messages',
      path: ROUTES.MESSAGES,
      tab: 'messages',
      badgeCount: unreadMessagesCount,
      colorClasses: 'text-indigo-600 dark:text-indigo-400',
      bgClasses: 'bg-indigo-50 dark:bg-indigo-900/25 group-hover:bg-indigo-100 dark:group-hover:bg-indigo-900/40',
    },
    {
      icon: Users,
      label: 'Community & Social',
      path: '/community',
      tab: 'community',
      colorClasses: 'text-violet-600 dark:text-violet-400',
      bgClasses: 'bg-violet-50 dark:bg-violet-900/25 group-hover:bg-violet-100 dark:group-hover:bg-violet-900/40',
    },
  ];

  const handleSubtitle = (() => {
    const uname =
      typeof profile?.username === 'string' && profile.username.trim()
        ? `@${profile.username.trim().toLowerCase()}`
        : typeof user?.user_metadata?.username === 'string' && user.user_metadata.username.trim()
        ? `@${user.user_metadata.username.trim().toLowerCase()}`
        : null;
    if (uname) return uname;
    const realEmail = getVisibleAccountEmail(user, profile);
    return realEmail || 'View Profile';
  })();

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={onClose}
      variant="drawer-right"
      ariaLabel="Navigation menu"
      dataTestId="side-panel-dialog"
      className="w-4/5 max-w-sm"
      panelClassName="h-[100dvh] w-full bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden border-l border-white/20 dark:border-white/10 relative"
    >
      {/* Inner Glassmorphism Layer */}
      <div className="absolute inset-0 bg-gradient-to-br from-indigo-50/40 to-white/85 dark:from-slate-800/40 dark:to-slate-900/90 backdrop-blur-3xl -z-10" />

      <div className="flex flex-col h-full w-full relative pt-[env(safe-area-inset-top,0px)] pb-[max(0.5rem,env(safe-area-inset-bottom,0px))]">
        {/* --- Compact Top Header (~72px): Profile Row + Inline Close --- */}
        <div
          data-testid="sidepanel-header"
          className="px-3 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 shrink-0"
        >
          {user ? (
            <button
              type="button"
              data-testid="sidepanel-profile-btn"
              aria-current={isProfileActive ? 'page' : undefined}
              onClick={() => handleNavigation('/profile', 'profile')}
              className={cn(
                'flex-1 min-w-0 min-h-[48px] px-2 py-1.5 rounded-xl flex items-center gap-2.5 text-left active:scale-[0.98] transition-all cursor-pointer',
                isProfileActive
                  ? 'bg-indigo-50/90 dark:bg-indigo-950/50 ring-1 ring-indigo-300/80 dark:ring-indigo-700/80'
                  : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
              )}
            >
              <div className="relative w-10 h-10 rounded-full bg-gradient-to-br from-indigo-100 to-indigo-50 dark:from-indigo-900/50 dark:to-indigo-800/30 p-0.5 shadow-xs border border-white dark:border-slate-700 shrink-0">
                <PresenceAvatar
                  userId={user.id}
                  avatarUrl={getCanonicalAvatarUrl(profile, user)}
                  altText="User Avatar"
                  className="w-full h-full"
                />
                {isUnverifiedEmail && (
                  <span
                    data-testid="sidepanel-unverified-dot"
                    title="Email verification pending"
                    className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-900"
                    aria-hidden="true"
                  />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate leading-tight">
                    {getUserDisplayName(profile, user, 'MindFlow User')}
                  </p>
                  {isUnverifiedEmail && (
                    <span
                      data-testid="sidepanel-unverified-badge"
                      className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300 shrink-0"
                    >
                      Verify
                    </span>
                  )}
                </div>
                <p
                  data-testid="sidepanel-user-handle"
                  className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 truncate mt-0.5"
                >
                  {handleSubtitle}
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleNavigation('/', 'home')}
              className="flex-1 min-w-0 min-h-[48px] px-2.5 py-1.5 rounded-xl flex items-center gap-2.5 text-left hover:bg-slate-100/80 dark:hover:bg-slate-800/70 active:scale-[0.98] transition-all cursor-pointer"
            >
              <div className="w-10 h-10 rounded-full bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center shrink-0">
                <User className="w-5 h-5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  Sign In / Up
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  Sync your exam progress
                </p>
              </div>
              <LogIn className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all text-slate-500 dark:text-slate-400 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* --- Middle: Spacious Scrollable Navigation List --- */}
        <nav
          aria-label="Side panel navigation"
          data-testid="sidepanel-nav-list"
          className="flex-1 overflow-y-auto py-3 px-3 space-y-2 custom-scrollbar"
        >
          {menuItems.map((item) => {
            const active = isMenuItemActive(item.path);
            return (
              <button
                type="button"
                key={item.label}
                aria-current={active ? 'page' : undefined}
                data-active={active ? 'true' : 'false'}
                onClick={() => handleNavigation(item.path, item.tab)}
                className={cn(
                  'w-full min-h-[48px] flex items-center gap-3.5 px-3.5 py-2.5 rounded-2xl active:scale-[0.98] transition-all text-left group border shadow-2xs cursor-pointer',
                  active
                    ? 'bg-indigo-50/90 dark:bg-indigo-950/50 border-indigo-300/90 dark:border-indigo-700/80 ring-1 ring-indigo-500/20'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 border-slate-200/80 dark:border-slate-800'
                )}
              >
                <div className={`p-2 rounded-xl transition-all shrink-0 ${item.bgClasses}`}>
                  <item.icon className={`w-4 h-4 transition-colors ${item.colorClasses}`} aria-hidden="true" />
                </div>
                <span className={`flex-1 text-sm font-bold transition-colors truncate ${item.colorClasses}`}>
                  {item.label}
                </span>
                {typeof (item as { badgeCount?: number }).badgeCount === 'number' &&
                  (item as { badgeCount?: number }).badgeCount! > 0 && (
                    <span
                      data-testid="sidepanel-messages-badge"
                      className="min-w-[20px] h-5 px-1.5 rounded-full bg-indigo-600 text-white text-[10px] font-extrabold inline-flex items-center justify-center tabular-nums shrink-0"
                    >
                      {(item as { badgeCount: number }).badgeCount > 99
                        ? '99+'
                        : (item as { badgeCount: number }).badgeCount}
                    </span>
                  )}
                {active && (
                  <span
                    className="w-2 h-2 rounded-full bg-indigo-600 dark:bg-indigo-400 shrink-0"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}

          {/* Show Google Play badge ONLY in browser mode, inside scrollable area so fixed chrome stays compact */}
          {!isNative && (
            <div className="pt-2 pb-1 flex justify-center">
              <a
                href="https://play.google.com/store/apps/details?id=com.aklabxmindflow.app"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] inline-flex items-center justify-center transition-transform hover:scale-105 active:scale-95"
              >
                <img
                  alt="Get it on Google Play"
                  src="https://play.google.com/intl/en_us/badges/static/images/badges/en_badge_web_generic.png"
                  width="110"
                  height="42"
                  className="h-10 w-auto drop-shadow-xs"
                />
              </a>
            </div>
          )}
        </nav>

        {/* --- Compact Bottom Footer Strip: Privacy • Terms | Sign Out + 1-Line Caption --- */}
        <div
          data-testid="sidepanel-footer"
          className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 shrink-0"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => handleNavigation('/privacy-policy')}
                className="min-h-[44px] px-2 inline-flex items-center text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 active:scale-95 transition-all cursor-pointer"
              >
                Privacy
              </button>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                •
              </span>
              <button
                type="button"
                onClick={() => handleNavigation('/about/terms-of-use')}
                className="min-h-[44px] px-2 inline-flex items-center text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 active:scale-95 transition-all cursor-pointer"
              >
                Terms
              </button>
            </div>

            {user && (
              <button
                type="button"
                data-testid="sidepanel-signout-btn"
                onClick={async () => {
                  triggerHaptic('light');
                  await signOut();
                  onClose();
                }}
                className="min-h-[44px] px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 active:scale-95 transition-all cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
          <p className="text-[10px] text-slate-400 dark:text-slate-500 font-medium px-2 pb-0.5 leading-none">
            MindFlow © {new Date().getFullYear()} All rights reserved
          </p>
        </div>
      </div>
    </NativeDialog>
  );
};
