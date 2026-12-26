import React, { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { copyTextToClipboard } from '@/utils/clipboard';
import { useQuery } from '@tanstack/react-query';
import {
  LogOut,
  Settings2,
  ChevronRight,
  Clock,
  Target,
  FileText,
  Bookmark,
  Grid,
  CreditCard,
  Shield,
  HelpCircle,
  Copy,
  Check,
  Mail,
  Phone,
  Eye,
  EyeOff,
  Pencil,
  ShoppingBag,
  Crown,
  Sparkles,
  UserCheck,
  MessageSquare,
  Gauge,
} from 'lucide-react';
import {
  formatQuotaAmount,
  getQuotaHealthTone,
  useAiQuotaOverview,
} from '@/features/ai/quota';
import { useDebugStore } from '../../../stores/useDebugStore';
import { PresenceAvatar } from '../../../components/ui/PresenceAvatar';
import { PresenceDot } from '../../../components/ui/PresenceDot';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';
import { useAuth } from '../context/AuthContext';
import { AuthPolicy } from '@/lib/navigation/policies/AuthPolicy';
import { supabase } from '../../../lib/supabase';
import { useProfileStats } from '../hooks/useProfileStats';
import { useNotificationStore } from '../../../stores/useNotificationStore';
import { getCanonicalAvatarUrl } from '../../../utils/avatar';
import { getUserDisplayName } from '../../../utils/user';
import {
  getMembershipTierVisuals,
  getVisibleAccountEmail,
  hasVerifiedRealEmail,
  maskEmailAddress,
  maskPhoneNumber,
} from '../utils/usernameUtils';
import { VerifyIdentityModal } from './VerifyIdentityModal';
import { UnverifiedAccountBanner } from './UnverifiedAccountBanner';
import { useExamContextStore } from '@/stores/useExamContextStore';
import {
  ManageTargetExamsModal,
  CANONICAL_EXAMS,
  computeExamCounts,
  getCanonicalExamById,
} from '@/features/dashboard';
import { useQuestionMetadata } from '@/features/quiz/hooks/useQuestionMetadata';
import { triggerHaptic } from '@/lib/haptics';
import { ROUTES } from '@/config/routes';
import { fetchUserRooms, getTotalUnreadCount } from '@/features/community/api/chatApi';
import { chatCacheService } from '@/features/community/services/chatCacheService';

interface ProfilePageProps {
  onSignOut?: () => void;
  onNavigateToSettings: () => void;
}

interface StyleAListRowProps {
  icon: React.ReactNode;
  iconBgClass: string;
  label: string;
  subtitle?: string;
  trailing?: React.ReactNode;
  onClick: () => void;
  destructive?: boolean;
  testId?: string;
}

const StyleAListRow: React.FC<StyleAListRowProps> = ({
  icon,
  iconBgClass,
  label,
  subtitle,
  trailing,
  onClick,
  destructive = false,
  testId,
}) => (
  <button
    type="button"
    data-testid={testId}
    onClick={() => {
      triggerHaptic('light');
      onClick();
    }}
    className={`w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] touch-manipulation cursor-pointer scroll-mb-28 ${
      destructive
        ? 'hover:bg-rose-50/70 dark:hover:bg-rose-950/30 active:bg-rose-50 dark:active:bg-rose-950/50'
        : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 active:bg-slate-100/80 dark:active:bg-slate-800'
    }`}
  >
    <div className="flex items-center gap-3 min-w-0 flex-1">
      <div
        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconBgClass}`}
        aria-hidden="true"
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <span
          className={`block text-sm font-semibold truncate ${
            destructive
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-slate-800 dark:text-slate-100'
          }`}
        >
          {label}
        </span>
        {subtitle && (
          <span className="block text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {subtitle}
          </span>
        )}
      </div>
    </div>
    <div className="flex items-center gap-2 shrink-0">
      {trailing}
      {!destructive && (
        <ChevronRight
          className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0"
          aria-hidden="true"
        />
      )}
    </div>
  </button>
);

const ProfilePage: React.FC<ProfilePageProps> = ({ onSignOut, onNavigateToSettings }) => {
  const { user, profile, roles, isAdmin, refreshProfile, signOut, refreshUser } = useAuth();
  const hasAdminPrivileges = isAdmin || AuthPolicy.isAdmin(user, profile, roles);

  const navigate = useNavigate();
  const { showToast } = useNotificationStore();
  const tapCountRef = useRef(0);
  const tapTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { toggleOpen: toggleDebug } = useDebugStore();

  const [copiedStudentId, setCopiedStudentId] = useState(false);
  const [copiedUsername, setCopiedUsername] = useState(false);
  const [isEmailRevealed, setIsEmailRevealed] = useState(false);
  const [isPhoneRevealed, setIsPhoneRevealed] = useState(false);
  const [isVerifyEmailOpen, setIsVerifyEmailOpen] = useState(false);
  const copyResetTimerRef = useRef<number | null>(null);
  const copyUsernameResetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyResetTimerRef.current !== null) {
        window.clearTimeout(copyResetTimerRef.current);
      }
      if (copyUsernameResetTimerRef.current !== null) {
        window.clearTimeout(copyUsernameResetTimerRef.current);
      }
      if (tapTimeoutRef.current) {
        clearTimeout(tapTimeoutRef.current);
      }
    };
  }, []);

  const handleCopyStudentId = useCallback(async () => {
    const sid = profile?.student_id;
    if (!sid) return;
    const copied = await copyTextToClipboard(sid);
    if (copied) {
      triggerHaptic('light');
      setCopiedStudentId(true);
      if (copyResetTimerRef.current !== null) {
        window.clearTimeout(copyResetTimerRef.current);
      }
      copyResetTimerRef.current = window.setTimeout(() => setCopiedStudentId(false), 1800);
      showToast({
        variant: 'success',
        title: 'Student ID Copied',
        message: `${sid} copied to clipboard.`,
      });
    } else {
      showToast({
        variant: 'error',
        title: 'Copy Failed',
        message: 'Could not copy Student ID automatically.',
      });
    }
  }, [profile?.student_id, showToast]);

  const handleHiddenDebugTap = () => {
    tapCountRef.current += 1;
    if (tapTimeoutRef.current) clearTimeout(tapTimeoutRef.current);
    tapTimeoutRef.current = setTimeout(() => {
      tapCountRef.current = 0;
    }, 2000);

    if (tapCountRef.current >= 7) {
      toggleDebug();
      tapCountRef.current = 0;
    }
  };

  const displayAvatarUrl = getCanonicalAvatarUrl(profile, user);
  const tierVisuals = useMemo(
    () => getMembershipTierVisuals(profile?.subscription_status),
    [profile?.subscription_status]
  );

  const { activeExamId, pinnedExamIds, togglePinExam, setActiveExam } = useExamContextStore();
  const [isTargetExamModalOpen, setIsTargetExamModalOpen] = useState(false);
  const { metadata } = useQuestionMetadata();

  const examCounts = useMemo(() => {
    if (metadata && metadata.length > 0) {
      return computeExamCounts(metadata);
    }
    try {
      const raw = localStorage.getItem('mindflow_exam_counts_cache_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // Graceful fallback
    }
    return {};
  }, [metadata]);

  const activeExamObj = useMemo(() => getCanonicalExamById(activeExamId), [activeExamId]);
  const targetExam =
    activeExamObj?.displayName ||
    profile?.target_exam ||
    (user?.user_metadata?.target_exam as string) ||
    'Not Set';
  const fullName = getUserDisplayName(profile, user, 'Student');
  const rawUsername =
    typeof profile?.username === 'string' && profile.username.trim().length > 0
      ? profile.username.trim().toLowerCase()
      : typeof user?.user_metadata?.username === 'string' &&
        user.user_metadata.username.trim().length > 0
      ? user.user_metadata.username.trim().toLowerCase()
      : null;
  const visibleEmail = getVisibleAccountEmail(user, profile);
  const isEmailVerifiedReal = hasVerifiedRealEmail(user, profile);
  const displayEmail = visibleEmail || 'Not linked — Verify Email';
  const identities = Array.isArray(user?.identities) ? user.identities : [];
  const hasEmailIdentity = identities.some((identity) => identity.provider === 'email');
  const hasGoogleIdentity = identities.some((identity) => identity.provider === 'google');

  const handleCopyUsername = useCallback(async () => {
    if (!rawUsername) return;
    const handleText = `@${rawUsername}`;
    const copied = await copyTextToClipboard(handleText);
    if (copied) {
      triggerHaptic('light');
      setCopiedUsername(true);
      if (copyUsernameResetTimerRef.current !== null) {
        window.clearTimeout(copyUsernameResetTimerRef.current);
      }
      copyUsernameResetTimerRef.current = window.setTimeout(() => setCopiedUsername(false), 1800);
      showToast({
        variant: 'success',
        title: 'Username Copied',
        message: `${handleText} copied to clipboard.`,
      });
    } else {
      showToast({
        variant: 'error',
        title: 'Copy Failed',
        message: 'Could not copy username automatically.',
      });
    }
  }, [rawUsername, showToast]);
  const rawPhone =
    typeof profile?.phone === 'string' && profile.phone.trim().length > 0
      ? profile.phone.trim()
      : typeof user?.user_metadata?.phone === 'string' &&
        user.user_metadata.phone.trim().length > 0
      ? user.user_metadata.phone.trim()
      : null;
  const displayPhone = rawPhone || 'Not added';

  const { stats: userStats, loading: statsLoading } = useProfileStats();
  const { getFeature: getAiQuotaFeature } = useAiQuotaOverview();
  const liveTalkQuota = getAiQuotaFeature('live_talk');
  const liveTalkQuotaTone = liveTalkQuota ? getQuotaHealthTone(liveTalkQuota) : 'ok';

  const [cachedUnreadMessages, setCachedUnreadMessages] = useState(0);
  useEffect(() => {
    if (!user?.id) {
      setCachedUnreadMessages(0);
      return;
    }
    let active = true;
    chatCacheService
      .getCachedRooms()
      .then((cached) => {
        if (active && cached.length > 0) {
          setCachedUnreadMessages(getTotalUnreadCount(cached));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.id]);

  const { data: chatRooms } = useQuery({
    queryKey: ['chat-rooms', user?.id],
    queryFn: () => fetchUserRooms(user!.id),
    enabled: Boolean(user?.id),
    staleTime: 1000 * 30,
  });

  const unreadMessagesCount = useMemo(
    () => (chatRooms ? getTotalUnreadCount(chatRooms) : cachedUnreadMessages),
    [chatRooms, cachedUnreadMessages]
  );

  const attemptedStudentIdSyncRef = useRef<string | null>(null);
  const refreshProfileRef = useRef(refreshProfile);
  refreshProfileRef.current = refreshProfile;

  useEffect(() => {
    if (!user?.id || (profile?.student_id && profile?.username)) return;
    let cancelled = false;
    const syncMissingProfileFields = () => {
      if (cancelled || typeof refreshProfileRef.current !== 'function') return;
      Promise.resolve(refreshProfileRef.current()).catch(() => {
        // Preserve 0ms cached fallback gracefully when offline
      });
    };
    if (attemptedStudentIdSyncRef.current !== user.id && navigator.onLine !== false) {
      attemptedStudentIdSyncRef.current = user.id;
      syncMissingProfileFields();
    }
    window.addEventListener('online', syncMissingProfileFields);
    return () => {
      cancelled = true;
      window.removeEventListener('online', syncMissingProfileFields);
    };
  }, [user?.id, profile?.student_id, profile?.username]);

  const handleSetActiveTargetExam = async (examId: string) => {
    triggerHaptic('light');
    setActiveExam(examId, 'modal');
    const exam = CANONICAL_EXAMS.find((e) => e.id === examId);
    if (!exam) return;

    try {
      const [{ error: profileErr }, { error: updateErr }] = await Promise.all([
        supabase
          .from('profiles')
          .update({ target_exam: exam.displayName })
          .eq('id', user.id),
        supabase.auth.updateUser({
          data: { target_exam: exam.displayName },
        }),
      ]);
      if (profileErr) throw profileErr;
      if (updateErr) throw updateErr;

      await refreshUser();
      await refreshProfile().catch(() => {});
      showToast({
        variant: 'success',
        title: 'Target Exam Updated',
        message: `Preparing for ${exam.displayName}`,
      });
    } catch (err: any) {
      showToast({
        variant: 'error',
        title: 'Update Failed',
        message: err?.message || 'Could not update target exam.',
      });
    }
  };

  const handleSignOut = async () => {
    triggerHaptic('light');
    await signOut();
    if (onSignOut) {
      onSignOut();
    }
  };

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-[100dvh] bg-slate-50 dark:bg-slate-950">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-indigo-500" />
      </div>
    );
  }

  return (
    <>
      <div className="min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 pb-32 md:pb-20 scroll-mb-28 overflow-x-clip transition-colors duration-200">
        {/* Sticky Thin Native Android Header */}
        <DedicatedPageHeader
          title="Profile"
          onBack={() => navigate(ROUTES.DASHBOARD)}
          backLabel="Back to Dashboard"
          maxWidthClass="max-w-2xl"
          rightActions={
            <div className="flex items-center gap-1">
              <button
                type="button"
                data-testid="profile-header-messages-btn"
                onClick={() => {
                  triggerHaptic('light');
                  navigate(ROUTES.MESSAGES, { state: { returnTo: ROUTES.PROFILE.ROOT } });
                }}
                aria-label={
                  unreadMessagesCount > 0
                    ? `Open Messages (${unreadMessagesCount} unread)`
                    : 'Open Messages'
                }
                className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all touch-manipulation cursor-pointer"
              >
                <MessageSquare className="w-5 h-5" aria-hidden="true" />
                {unreadMessagesCount > 0 && (
                  <span
                    data-testid="profile-header-messages-badge"
                    className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-indigo-600 text-white text-[10px] font-extrabold flex items-center justify-center ring-2 ring-white dark:ring-slate-900 tabular-nums"
                  >
                    {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                data-testid="profile-header-edit-btn"
                onClick={() => {
                  triggerHaptic('light');
                  onNavigateToSettings();
                }}
                aria-label="Edit Profile"
                className="min-h-[44px] px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 active:scale-95 transition-all touch-manipulation cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Edit</span>
              </button>
            </div>
          }
        />

        <div className="max-w-2xl mx-auto">
          {!isEmailVerifiedReal && (
            <div className="px-4 pt-3 sm:px-6">
              <UnverifiedAccountBanner
                user={user}
                profile={profile}
                placement="profile"
                onVerifyClick={() => setIsVerifyEmailOpen(true)}
              />
            </div>
          )}

          {/* --- Section 0: Strictly Read-Only Compact Profile Card (All 6 Fields + Tier Ring) --- */}
          <section
            aria-label="Profile Summary"
            data-testid="profile-summary-card"
            className="bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800 px-4 py-4 sm:px-6 sm:py-5"
          >
            <div className="flex items-start gap-3.5 sm:gap-4">
              {/* Circular Tier-Framed Read-Only Avatar */}
              <div
                data-testid="profile-avatar-ring"
                data-membership-tier={tierVisuals.tier}
                onClick={handleHiddenDebugTap}
                className={`relative shrink-0 p-[3px] rounded-full shadow-md ${tierVisuals.ringClass}`}
              >
                <div className="rounded-full p-[2px] bg-white dark:bg-slate-900">
                  <PresenceAvatar
                    userId={user.id}
                    avatarUrl={displayAvatarUrl}
                    altText={`${fullName} avatar`}
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-full"
                  />
                </div>
              </div>

              {/* Primary Identity Block: Name, @username, Membership Badge */}
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2
                    data-testid="profile-full-name"
                    className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight truncate max-w-full"
                  >
                    {fullName}
                  </h2>
                  <PresenceDot userId={user.id} />
                  <span
                    data-testid="profile-membership-badge"
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider border ${tierVisuals.badgeClass}`}
                  >
                    {tierVisuals.tier === 'PRO' ? (
                      <Crown className="w-3 h-3" aria-hidden="true" />
                    ) : tierVisuals.tier === 'PLUS' ? (
                      <Sparkles className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <UserCheck className="w-3 h-3" aria-hidden="true" />
                    )}
                    <span>{tierVisuals.label}</span>
                  </span>
                </div>

                {/* @username + 1-Tap >=44px Copy Button */}
                <div className="mt-0.5 inline-flex items-center gap-1 max-w-full">
                  <p
                    data-testid="profile-username"
                    className="text-xs sm:text-sm font-semibold text-indigo-600 dark:text-indigo-400 truncate"
                  >
                    {rawUsername ? `@${rawUsername}` : '@pending'}
                  </p>
                  {rawUsername && (
                    <button
                      type="button"
                      onClick={handleCopyUsername}
                      aria-label={`Copy username @${rawUsername}`}
                      data-testid="copy-username-btn"
                      className="min-h-[44px] min-w-[44px] -my-2.5 px-2 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 inline-flex items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                    >
                      {copiedUsername ? (
                        <Check
                          className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>

                {/* Immutable Student ID + >=44px Copy Button */}
                <div className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/50 border border-indigo-200/80 dark:border-indigo-800/70 pl-2.5 pr-1 py-0.5 max-w-full">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600/80 dark:text-indigo-300/80 shrink-0">
                    ID
                  </span>
                  <span
                    data-testid="profile-student-id"
                    className="font-mono text-xs font-extrabold text-indigo-700 dark:text-indigo-200 tracking-wide truncate"
                  >
                    {profile?.student_id || 'Pending Sync'}
                  </span>
                  {profile?.student_id && (
                    <button
                      type="button"
                      onClick={handleCopyStudentId}
                      aria-label="Copy Unique Student ID"
                      data-testid="copy-student-id-btn"
                      className="min-h-[44px] min-w-[44px] -my-2 px-2 rounded-lg text-indigo-700 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 inline-flex items-center justify-center transition-all active:scale-95 touch-manipulation cursor-pointer shrink-0"
                    >
                      {copiedStudentId ? (
                        <Check
                          className="w-4 h-4 text-emerald-600 dark:text-emerald-400"
                          aria-hidden="true"
                        />
                      ) : (
                        <Copy className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Compact Read-Only Contact Strip: Email & Phone (Privacy-Masked by Default) */}
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div className="flex items-center justify-between gap-1 min-w-0 text-slate-600 dark:text-slate-300">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Mail className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                  <span className="text-slate-400 dark:text-slate-500 font-medium shrink-0">Email:</span>
                  {isEmailVerifiedReal ? (
                    <span data-testid="profile-email" className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {isEmailRevealed ? displayEmail : (maskEmailAddress(visibleEmail) || displayEmail)}
                    </span>
                  ) : (
                    <button
                      type="button"
                      data-testid="profile-verify-email-btn"
                      onClick={() => {
                        triggerHaptic('light');
                        setIsVerifyEmailOpen(true);
                      }}
                      className="min-h-[44px] -my-2.5 px-2 rounded-lg text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 active:scale-95 transition-all truncate cursor-pointer"
                    >
                      Not linked — Verify Email
                    </button>
                  )}
                </div>
                {isEmailVerifiedReal && visibleEmail && (
                  <button
                    type="button"
                    data-testid="profile-email-reveal-toggle"
                    onClick={() => {
                      triggerHaptic('selection');
                      setIsEmailRevealed((v) => !v);
                    }}
                    aria-pressed={isEmailRevealed}
                    aria-label={isEmailRevealed ? 'Hide email address' : 'Reveal email address'}
                    className="min-w-[44px] min-h-[44px] -my-2.5 inline-flex items-center justify-center rounded-full text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-colors shrink-0 cursor-pointer"
                  >
                    {isEmailRevealed ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between gap-1 min-w-0 text-slate-600 dark:text-slate-300">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Phone className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                  <span className="text-slate-400 dark:text-slate-500 font-medium shrink-0">Phone:</span>
                  <span
                    data-testid="profile-phone"
                    className={`font-medium truncate ${
                      rawPhone
                        ? 'text-slate-800 dark:text-slate-200'
                        : 'text-slate-400 dark:text-slate-500 italic'
                    }`}
                  >
                    {rawPhone ? (isPhoneRevealed ? displayPhone : maskPhoneNumber(rawPhone)) : displayPhone}
                  </span>
                </div>
                {rawPhone && (
                  <button
                    type="button"
                    data-testid="profile-phone-reveal-toggle"
                    onClick={() => {
                      triggerHaptic('selection');
                      setIsPhoneRevealed((v) => !v);
                    }}
                    aria-pressed={isPhoneRevealed}
                    aria-label={isPhoneRevealed ? 'Hide phone number' : 'Reveal phone number'}
                    className="min-w-[44px] min-h-[44px] -my-2.5 inline-flex items-center justify-center rounded-full text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-colors shrink-0 cursor-pointer"
                  >
                    {isPhoneRevealed ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* --- Compact 1-Row 4-Stat Strip (Accuracy | Tests | Correct | Time) --- */}
          <section aria-label="Performance Overview" className="bg-white dark:bg-slate-900 border-b border-slate-200/80 dark:border-slate-800">
            <button
              type="button"
              data-testid="profile-stats-strip"
              onClick={() => {
                triggerHaptic('light');
                navigate(`${ROUTES.QUIZ.LIBRARY}?tab=attempted`);
              }}
              className="w-full min-h-[68px] py-3 px-2 grid grid-cols-4 divide-x divide-slate-200/80 dark:divide-slate-800 text-center hover:bg-slate-50/80 dark:hover:bg-slate-800/40 active:scale-[0.99] transition-all touch-manipulation cursor-pointer scroll-mb-28"
              aria-label="View attempted tests and performance history"
            >
              <div className="px-1">
                {statsLoading ? (
                  <div className="h-5 w-10 mx-auto bg-indigo-100 dark:bg-indigo-900/40 rounded animate-pulse" />
                ) : (
                  <p className="text-base sm:text-lg font-black text-indigo-600 dark:text-indigo-400 tabular-nums leading-tight">
                    {userStats.averageScore}%
                  </p>
                )}
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mt-0.5">
                  Accuracy
                </p>
              </div>

              <div className="px-1">
                {statsLoading ? (
                  <div className="h-5 w-8 mx-auto bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
                ) : (
                  <p className="text-base sm:text-lg font-black text-slate-900 dark:text-white tabular-nums leading-tight">
                    {userStats.quizzesCompleted.toLocaleString()}
                  </p>
                )}
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mt-0.5">
                  Tests
                </p>
              </div>

              <div className="px-1">
                {statsLoading ? (
                  <div className="h-5 w-8 mx-auto bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
                ) : (
                  <p className="text-base sm:text-lg font-black text-emerald-600 dark:text-emerald-400 tabular-nums leading-tight">
                    {userStats.correctAnswers.toLocaleString()}
                  </p>
                )}
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mt-0.5">
                  Correct
                </p>
              </div>

              <div className="px-1">
                {statsLoading ? (
                  <div className="h-5 w-12 mx-auto bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
                ) : (
                  <p className="text-base sm:text-lg font-black text-slate-900 dark:text-white tabular-nums leading-tight inline-flex items-center justify-center gap-0.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0 hidden sm:inline" aria-hidden="true" />
                    <span className="truncate">{userStats.totalTimeSpentFormatted || '0s'}</span>
                  </p>
                )}
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mt-0.5">
                  Time
                </p>
              </div>
            </button>

            {!statsLoading && userStats.weakTopics.length > 0 && (
              <div className="px-4 py-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-1.5 flex-wrap text-xs">
                <span className="font-bold text-slate-600 dark:text-slate-300">Focus Areas:</span>
                {userStats.weakTopics.map((topic) => (
                  <span
                    key={topic}
                    className="px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-900/60 font-semibold truncate max-w-[160px]"
                    title={topic}
                  >
                    {topic}
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* --- GROUP 1: STUDY & ACTIVITY --- */}
          <section aria-labelledby="profile-group-study">
            <h3
              id="profile-group-study"
              className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-4 pt-5 pb-2"
            >
              STUDY &amp; ACTIVITY
            </h3>
            <div className="bg-white dark:bg-slate-900 border-y border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80">
              <StyleAListRow
                testId="profile-messages-row"
                icon={<MessageSquare className="w-4 h-4" />}
                iconBgClass="bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400"
                label="Messages"
                subtitle="Direct chats & study discussions"
                trailing={
                  unreadMessagesCount > 0 ? (
                    <span
                      data-testid="profile-messages-unread-badge"
                      className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-indigo-600 text-white text-[11px] font-extrabold inline-flex items-center justify-center tabular-nums"
                    >
                      {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                    </span>
                  ) : undefined
                }
                onClick={() =>
                  navigate(ROUTES.MESSAGES, { state: { returnTo: ROUTES.PROFILE.ROOT } })
                }
              />
              <StyleAListRow
                testId="profile-target-exam-row"
                icon={<Target className="w-4 h-4" />}
                iconBgClass="bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400"
                label="Target Exam"
                subtitle={targetExam}
                trailing={
                  <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                    Change
                  </span>
                }
                onClick={() => setIsTargetExamModalOpen(true)}
              />
              <StyleAListRow
                icon={<FileText className="w-4 h-4" />}
                iconBgClass="bg-purple-50 dark:bg-purple-950/40 text-purple-600 dark:text-purple-400"
                label="Attempted Tests"
                subtitle="Review completed mock & quiz attempts"
                onClick={() => navigate(`${ROUTES.QUIZ.LIBRARY}?tab=attempted`)}
              />
              <StyleAListRow
                icon={<Bookmark className="w-4 h-4" />}
                iconBgClass="bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400"
                label="Saved Questions"
                subtitle="Bookmarked MCQs for quick revision"
                onClick={() => navigate(ROUTES.QUIZ.BOOKMARKS)}
              />
              <StyleAListRow
                testId="profile-saved-quizzes-row"
                icon={<Grid className="w-4 h-4" />}
                iconBgClass="bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400"
                label="Saved Quizzes"
                subtitle="Custom quizzes built in your studio"
                onClick={() => navigate(`${ROUTES.QUIZ.LIBRARY}?tab=created`)}
              />
            </div>
          </section>

          {/* --- GROUP 2: ACCOUNT & MEMBERSHIP --- */}
          <section aria-labelledby="profile-group-account">
            <h3
              id="profile-group-account"
              className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-4 pt-5 pb-2"
            >
              ACCOUNT &amp; MEMBERSHIP
            </h3>
            <div className="bg-white dark:bg-slate-900 border-y border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80">
              <StyleAListRow
                testId="profile-edit-account-row"
                icon={<Pencil className="w-4 h-4" />}
                iconBgClass="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                label="Edit Profile & Security"
                subtitle={
                  hasGoogleIdentity && !hasEmailIdentity
                    ? 'Set a password for Email/Username login, photo & @username'
                    : 'Photo, @username, phone, bio & password'
                }
                trailing={
                  hasGoogleIdentity && !hasEmailIdentity ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                      Set Password
                    </span>
                  ) : undefined
                }
                onClick={onNavigateToSettings}
              />
              <StyleAListRow
                icon={<CreditCard className="w-4 h-4" />}
                iconBgClass="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400"
                label="Subscription & Rewards"
                subtitle="Manage your membership plan"
                trailing={
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${tierVisuals.badgeClass}`}
                  >
                    {tierVisuals.label}
                  </span>
                }
                onClick={() => navigate(ROUTES.PROFILE.SUBSCRIPTION)}
              />
              <StyleAListRow
                testId="profile-ai-usage-row"
                icon={<Gauge className="w-4 h-4" />}
                iconBgClass="bg-violet-50 dark:bg-violet-950/40 text-violet-600 dark:text-violet-400"
                label="AI Usage & Quota"
                subtitle="Daily & weekly limits · Resets 12:00 AM IST"
                trailing={
                  liveTalkQuota ? (
                    <span
                      data-testid="profile-ai-usage-badge"
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border tabular-nums ${
                        liveTalkQuotaTone === 'exhausted'
                          ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                          : liveTalkQuotaTone === 'warn' || liveTalkQuotaTone === 'critical'
                            ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                            : 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300'
                      }`}
                    >
                      {liveTalkQuotaTone === 'exhausted'
                        ? 'Limit hit'
                        : `${formatQuotaAmount(liveTalkQuota.daily_remaining, liveTalkQuota.quota_unit, { compact: true })} left`}
                    </span>
                  ) : undefined
                }
                onClick={() => navigate(ROUTES.PROFILE.AI_USAGE)}
              />
              <StyleAListRow
                icon={<ShoppingBag className="w-4 h-4" />}
                iconBgClass="bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400"
                label="My Purchase"
                subtitle="Active course receipts & validity"
                onClick={() => navigate(ROUTES.PURCHASED)}
              />
              <StyleAListRow
                icon={<Settings2 className="w-4 h-4" />}
                iconBgClass="bg-violet-50 dark:bg-violet-950/40 text-violet-600 dark:text-violet-400"
                label="App Preferences"
                subtitle="Appearance, sound, haptics & language"
                onClick={() => navigate(ROUTES.PROFILE.PREFERENCES)}
              />
              {hasAdminPrivileges && (
                <StyleAListRow
                  testId="profile-admin-command-row"
                  icon={<Shield className="w-4 h-4" />}
                  iconBgClass="bg-gradient-to-tr from-indigo-600 to-indigo-500 text-white shadow-sm shadow-indigo-500/20"
                  label="Admin Command Center"
                  subtitle="Control Room, IAM, Content & Mock CMS"
                  trailing={
                    <span className="text-[10px] font-extrabold px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900/70 text-indigo-700 dark:text-indigo-300 uppercase tracking-wider">
                      Staff
                    </span>
                  }
                  onClick={() => navigate(ROUTES.ADMIN.OVERVIEW)}
                />
              )}
            </div>
          </section>

          {/* --- GROUP 3: APP & LEGAL --- */}
          <section aria-labelledby="profile-group-legal">
            <h3
              id="profile-group-legal"
              className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-4 pt-5 pb-2"
            >
              APP &amp; LEGAL
            </h3>
            <div className="bg-white dark:bg-slate-900 border-y border-slate-200/80 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80">
              <StyleAListRow
                icon={<HelpCircle className="w-4 h-4" />}
                iconBgClass="bg-sky-50 dark:bg-sky-950/40 text-sky-600 dark:text-sky-400"
                label="Help & Support"
                onClick={() => navigate(ROUTES.PROFILE.SUPPORT)}
              />
              <StyleAListRow
                icon={<FileText className="w-4 h-4" />}
                iconBgClass="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400"
                label="Privacy Policy"
                onClick={() => navigate(ROUTES.ABOUT.PRIVACY_POLICY)}
              />
              <StyleAListRow
                icon={<FileText className="w-4 h-4" />}
                iconBgClass="bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400"
                label="Terms of Use"
                onClick={() => navigate(ROUTES.ABOUT.TERMS_OF_USE)}
              />
              <StyleAListRow
                testId="profile-signout-row"
                icon={<LogOut className="w-4 h-4" />}
                iconBgClass="bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400"
                label="Sign Out"
                destructive
                onClick={handleSignOut}
              />
            </div>
          </section>
        </div>
      </div>

      <ManageTargetExamsModal
        isOpen={isTargetExamModalOpen}
        onClose={() => setIsTargetExamModalOpen(false)}
        pinnedExamIds={pinnedExamIds}
        activeExamId={activeExamId}
        examCounts={examCounts}
        onTogglePin={togglePinExam}
        onSetActive={handleSetActiveTargetExam}
      />

      <VerifyIdentityModal
        isOpen={isVerifyEmailOpen}
        onClose={() => setIsVerifyEmailOpen(false)}
      />
    </>
  );
};

export default ProfilePage;
