import React, { useId, useState, useEffect } from 'react';
import { copyTextToClipboard } from '@/utils/clipboard';
import {
  X,
  Copy,
  Check,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Smartphone,
  AlertTriangle,
  Flame,
  Zap,
  Bookmark,
  Award,
  Calendar,
  Mail,
  User,
  Plus,
  Trash2,
  RefreshCw,
  LogOut,
  Flag,
  Activity,
  Gauge,
  RotateCcw,
} from 'lucide-react';
import {
  fetchAdminUserAiQuota,
  formatQuotaAmount,
  formatTierBadgeLabel,
  resetAdminUserAiQuota,
  type AdminUserAiQuotaOverview,
} from '@/features/ai/quota';
import { PresenceAvatar } from '@/components/ui/PresenceAvatar';
import { UserRoleBadge } from './UserRoleBadge';
import {
  UserDetailData,
  fetchUserDetails,
  assignUserRole,
  revokeUserRole,
  updateUserModerationStatus,
  terminateAllUserSessions
} from '../services/adminUsersService';
import { AppRole, PERMISSIONS } from '@/config/permissions';
import { useAuth } from '@/features/auth';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { maskEmail, maskSessionToken } from '../../utils/adminSecurityUtils';

interface UserDetailsDrawerProps {
  userId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onUserUpdated?: () => void;
}

export const UserDetailsDrawer: React.FC<UserDetailsDrawerProps> = ({
  userId,
  isOpen,
  onClose,
  onUserUpdated
}) => {
  const titleId = useId();
  const { user: currentAdmin, roles: currentAdminRoles } = useAuth();
  const showToast = useNotificationStore((state) => state.showToast);

  const [activeTab, setActiveTab] = useState<'stats' | 'roles' | 'sessions' | 'moderation' | 'ai-quota'>('stats');
  const [aiQuotaData, setAiQuotaData] = useState<AdminUserAiQuotaOverview | null>(null);
  const [aiQuotaLoading, setAiQuotaLoading] = useState(false);
  const [resetReasonInput, setResetReasonInput] = useState('');
  const [details, setDetails] = useState<UserDetailData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [selectedNewRole, setSelectedNewRole] = useState<AppRole>('moderator');
  const [showFullEmail, setShowFullEmail] = useState(false);
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'assign'; role: AppRole }
    | { kind: 'revoke'; role: AppRole }
    | { kind: 'sessions' }
    | { kind: 'reset-ai-quota'; featureName: string | null; label: string }
    | null
  >(null);

  const isSuperAdmin = Boolean(currentAdminRoles?.includes('super_admin'));

  const loadDetails = async () => {
    if (!userId) return;
    setIsLoading(true);
    try {
      const data = await fetchUserDetails(userId);
      setDetails(data);
    } catch (err: any) {
      console.error('Failed to load user details:', err);
      showToast({ title: 'Error', message: 'Could not load user profile details.', variant: 'error' });
    } finally {
      setIsLoading(false);
    }
  };

  const loadAiQuota = async () => {
    if (!userId) return;
    setAiQuotaLoading(true);
    try {
      const quota = await fetchAdminUserAiQuota(userId);
      setAiQuotaData(quota);
    } catch (err: any) {
      showToast({ title: 'AI Quota Load Failed', message: err?.message || 'Could not load AI quota data.', variant: 'error' });
    } finally {
      setAiQuotaLoading(false);
    }
  };

  const executeResetAiQuota = async (featureName: string | null, label: string) => {
    if (!userId) return;
    setIsMutating(true);
    try {
      await resetAdminUserAiQuota(userId, featureName, resetReasonInput || `Reset ${label} via Admin Users Drawer`);
      showToast({
        title: 'AI Quota Reset',
        message: `Reset ${label} quota for today (IST). Cost analytics preserved.`,
        variant: 'success',
      });
      setResetReasonInput('');
      await loadAiQuota();
    } catch (err: any) {
      showToast({ title: 'Reset Failed', message: err?.message || 'Could not reset user AI quota.', variant: 'error' });
    } finally {
      setIsMutating(false);
      setConfirmAction(null);
    }
  };

  useEffect(() => {
    if (isOpen && userId) {
      loadDetails();
      setAiQuotaData(null);
      setResetReasonInput('');
      setActiveTab('stats');
      setShowFullEmail(false);
      setConfirmAction(null);
    }
  }, [isOpen, userId]);

  useEffect(() => {
    if (isOpen && userId && activeTab === 'ai-quota' && !aiQuotaData && !aiQuotaLoading) {
      void loadAiQuota();
    }
  }, [isOpen, userId, activeTab]);

  const handleCopyId = async () => {
    if (!details?.id) return;
    const copied = await copyTextToClipboard(details.id);
    if (copied) {
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  const executeAssignRole = async (roleToGrant: AppRole) => {
    if (!details || !userId) return;
    setIsMutating(true);
    try {
      await assignUserRole(userId, roleToGrant, currentAdmin?.id);
      showToast({ title: 'Role Assigned', message: `Granted ${roleToGrant} to ${details.username || details.full_name || 'user'}.`, variant: 'success' });
      await loadDetails();
      if (onUserUpdated) onUserUpdated();
    } catch (err: any) {
      showToast({ title: 'Action Failed', message: err.message || 'Could not assign role.', variant: 'error' });
    } finally {
      setIsMutating(false);
      setConfirmAction(null);
    }
  };

  const handleAssignRole = async () => {
    if (!details || !userId) return;
    if (selectedNewRole === 'super_admin' || selectedNewRole === 'admin') {
      setConfirmAction({ kind: 'assign', role: selectedNewRole });
      return;
    }
    await executeAssignRole(selectedNewRole);
  };

  const handleRevokeRole = (role: AppRole) => {
    if (!details || !userId) return;
    if (currentAdmin?.id && currentAdmin.id === userId && role === 'super_admin') {
      showToast({
        title: 'Self-Demotion Blocked',
        message: 'You cannot revoke your own Super Admin privilege from this session.',
        variant: 'error',
      });
      return;
    }
    setConfirmAction({ kind: 'revoke', role });
  };

  const executeRevokeRole = async (role: AppRole) => {
    if (!details || !userId) return;
    setIsMutating(true);
    try {
      await revokeUserRole(userId, role, currentAdmin?.id);
      showToast({ title: 'Role Revoked', message: `Revoked ${role} role.`, variant: 'success' });
      await loadDetails();
      if (onUserUpdated) onUserUpdated();
    } catch (err: any) {
      showToast({ title: 'Action Failed', message: err.message || 'Could not revoke role.', variant: 'error' });
    } finally {
      setIsMutating(false);
      setConfirmAction(null);
    }
  };

  const handleTerminateSessions = () => {
    if (!userId) return;
    setConfirmAction({ kind: 'sessions' });
  };

  const executeTerminateSessions = async () => {
    if (!userId) return;
    setIsMutating(true);
    try {
      await terminateAllUserSessions(userId);
      showToast({ title: 'Sessions Terminated', message: 'All active device sessions have been revoked.', variant: 'success' });
      await loadDetails();
    } catch (err: any) {
      showToast({ title: 'Error', message: err.message || 'Failed to revoke sessions.', variant: 'error' });
    } finally {
      setIsMutating(false);
      setConfirmAction(null);
    }
  };

  const handleToggleShadowFlag = async () => {
    if (!details || !userId) return;
    const newStatus = !details.shadow_flagged;
    setIsMutating(true);
    try {
      await updateUserModerationStatus(userId, { shadow_flagged: newStatus });
      showToast({
        title: newStatus ? 'Account Shadow-Flagged' : 'Shadow Flag Removed',
        message: newStatus ? 'User is silently restricted.' : 'Restrictions removed.',
        variant: 'success'
      });
      await loadDetails();
      if (onUserUpdated) onUserUpdated();
    } catch (err: any) {
      showToast({ title: 'Error', message: err.message || 'Failed to update flag.', variant: 'error' });
    } finally {
      setIsMutating(false);
    }
  };

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={onClose}
      variant="drawer-right"
      ariaLabelledBy={titleId}
      className="max-w-xl"
      panelClassName="relative w-full h-full bg-white dark:bg-slate-900 shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col"
    >
            {/* Header */}
            <div className="p-6 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between bg-slate-50/50 dark:bg-slate-900/50">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-14 h-14 rounded-2xl overflow-hidden border-2 border-indigo-500/20 shadow-md shrink-0">
                  <PresenceAvatar
                    avatarUrl={details?.avatar_url}
                    altText={details?.full_name || 'User'}
                    className="w-14 h-14"
                    userId={details?.id || ''}
                  />
                </div>
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 id={titleId} className="text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                      {details?.full_name || details?.username || 'Learner Profile'}
                    </h2>
                    {details?.shadow_flagged && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400 text-[10px] font-bold uppercase">
                        Flagged
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {details?.email
                        ? showFullEmail
                          ? details.email
                          : maskEmail(details.email)
                        : details?.username || 'No email registered'}
                    </span>
                    {details?.email && (
                      <button
                        type="button"
                        onClick={() => setShowFullEmail((v) => !v)}
                        className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline shrink-0"
                      >
                        {showFullEmail ? 'Hide' : 'Reveal'}
                      </button>
                    )}
                  </div>

                  <button
                    onClick={handleCopyId}
                    className="flex items-center gap-1.5 mt-1 text-[11px] font-mono text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 w-fit"
                  >
                    <span className="truncate max-w-[200px]">{details?.id}</span>
                    {copiedId ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close user details"
                className="p-2 min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Navigation Tabs */}
            <div className="flex border-b border-slate-200 dark:border-slate-800 px-6 gap-5 bg-white dark:bg-slate-900 shrink-0 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setActiveTab('stats')}
                className={`py-3 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  activeTab === 'stats'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Award className="w-4 h-4" />
                Overview & Stats
              </button>
              <button
                type="button"
                data-testid="admin-user-ai-quota-tab"
                onClick={() => setActiveTab('ai-quota')}
                className={`py-3 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  activeTab === 'ai-quota'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Gauge className="w-4 h-4" />
                AI Quota
              </button>
              <button
                onClick={() => setActiveTab('roles')}
                className={`py-3 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 ${
                  activeTab === 'roles'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                RBAC Roles ({details?.roles.length || 0})
              </button>
              <button
                onClick={() => setActiveTab('sessions')}
                className={`py-3 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 ${
                  activeTab === 'sessions'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Smartphone className="w-4 h-4" />
                Sessions ({details?.activeSessions.length || 0})
              </button>
              <button
                onClick={() => setActiveTab('moderation')}
                className={`py-3 text-xs font-bold border-b-2 transition-colors flex items-center gap-1.5 ${
                  activeTab === 'moderation'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Flag className="w-4 h-4" />
                Trust & Risk
              </button>
            </div>

            {/* Tab Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {isLoading ? (
                <div className="py-20 flex flex-col items-center justify-center text-slate-400 gap-3">
                  <RefreshCw className="w-6 h-6 animate-spin text-indigo-500" />
                  <span className="text-sm font-medium">Fetching profile details...</span>
                </div>
              ) : details ? (
                <>
                  {/* TAB 1: ACADEMIC STATS */}
                  {activeTab === 'stats' && (
                    <div className="space-y-6">
                      <div className="grid grid-cols-2 gap-3">
                        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800">
                          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">XP Earned</span>
                          <span className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1 block">
                            ⚡ {details.xp.toLocaleString()}
                          </span>
                        </div>
                        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800">
                          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Study Streak</span>
                          <span className="text-2xl font-black text-orange-600 dark:text-orange-400 mt-1 block">
                            🔥 {details.study_streak} Days
                          </span>
                        </div>
                        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800">
                          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Quizzes Done</span>
                          <span className="text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1 block">
                            {details.stats.quizzesCompleted}
                          </span>
                        </div>
                        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800">
                          <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">Bookmarks</span>
                          <span className="text-2xl font-black text-teal-600 dark:text-teal-400 mt-1 block">
                            {details.stats.bookmarksCount}
                          </span>
                        </div>
                      </div>

                      {/* Bio & Academic Target */}
                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/60 dark:border-slate-800 space-y-3">
                        <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Academic Metadata</h4>
                        <div className="text-xs space-y-2 text-slate-700 dark:text-slate-300">
                          <div><strong>Target Exam:</strong> {details.target_exam || 'Not specified'}</div>
                          <div><strong>Registered:</strong> {details.created_at ? new Date(details.created_at).toLocaleString() : '—'}</div>
                          <div><strong>Bio:</strong> {details.bio || 'No bio written'}</div>
                          <div><strong>Plan Status:</strong> <span className="capitalize font-semibold text-emerald-600">{details.subscription_status}</span></div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: RBAC ROLES */}
                  {activeTab === 'roles' && (
                    <div className="space-y-6">
                      <div className="space-y-3">
                        <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Active Roles</h4>
                        {details.roles.length === 0 ? (
                          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-500">
                            This user has no elevated roles (Standard Learner).
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {details.roles.map((r) => (
                              <div
                                key={r}
                                className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700"
                              >
                                <UserRoleBadge role={r} size="md" />
                                {isSuperAdmin && (
                                  <button
                                    onClick={() => handleRevokeRole(r)}
                                    disabled={isMutating}
                                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                                    title="Revoke Role"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Add Role Section (Super Admin only) */}
                      {isSuperAdmin ? (
                        <div className="p-4 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 space-y-3">
                          <h4 className="text-xs font-bold text-indigo-900 dark:text-indigo-200 uppercase tracking-wider">
                            Assign New Privilege
                          </h4>
                          <div className="flex items-center gap-2">
                            <select
                              value={selectedNewRole}
                              onChange={(e) => setSelectedNewRole(e.target.value as AppRole)}
                              className="flex-1 py-2 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200"
                            >
                              <option value="admin">Admin</option>
                              <option value="moderator">Moderator</option>
                              <option value="content_creator">Content Creator</option>
                              <option value="teacher">Teacher</option>
                              <option value="super_admin">Super Admin</option>
                            </select>
                            <button
                              onClick={handleAssignRole}
                              disabled={isMutating}
                              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-indigo-600/20 flex items-center gap-1.5 disabled:opacity-50"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Grant
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="p-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-500">
                          Role assignment requires Super Admin permission.
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 3: ACTIVE SESSIONS */}
                  {activeTab === 'sessions' && (
                    <div className="space-y-6">
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Active Device Tokens</h4>
                          <span className="text-xs text-slate-500">{details.activeSessions.length} active login sessions</span>
                        </div>
                        {details.activeSessions.length > 0 && (
                          <button
                            onClick={handleTerminateSessions}
                            disabled={isMutating}
                            className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-all shadow-md shadow-rose-600/20 flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <LogOut className="w-3.5 h-3.5" />
                            Revoke All
                          </button>
                        )}
                      </div>

                      <div className="space-y-2">
                        {details.activeSessions.length === 0 ? (
                          <div className="p-8 text-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-xl">
                            No active sessions found for this user.
                          </div>
                        ) : (
                          details.activeSessions.map((session, idx) => (
                            <div
                              key={idx}
                              className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 flex items-center justify-between text-xs"
                            >
                              <div className="flex items-center gap-3">
                                <div className="p-2 rounded-lg bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                                  <Smartphone className="w-4 h-4" />
                                </div>
                                <div>
                                  <span className="font-mono text-slate-600 dark:text-slate-300 block truncate max-w-[200px]">
                                    {maskSessionToken(session.session_token)}
                                  </span>
                                  <span className="text-[10px] text-slate-400">
                                    Last Active: {new Date(session.updated_at).toLocaleString()}
                                  </span>
                                </div>
                              </div>
                              <span className="w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-emerald-500/20" title="Active" />
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}

                  {/* TAB 5: AI QUOTA & RESET */}
                  {activeTab === 'ai-quota' && (
                    <div className="space-y-4">
                      {aiQuotaLoading && !aiQuotaData ? (
                        <div className="py-12 flex flex-col items-center gap-2 text-slate-400">
                          <RefreshCw className="w-5 h-5 animate-spin text-indigo-500" />
                          <span className="text-xs font-medium">Loading IST AI quota...</span>
                        </div>
                      ) : aiQuotaData ? (
                        <>
                          <div className="p-4 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                                {formatTierBadgeLabel(aiQuotaData.tier, aiQuotaData.is_staff_tier)}
                              </span>
                              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 tabular-nums">
                                IST Date: <strong>{aiQuotaData.usage_date_ist}</strong>
                              </p>
                            </div>
                            <button
                              type="button"
                              data-testid="admin-reset-user-all-ai-btn"
                              onClick={() =>
                                setConfirmAction({
                                  kind: 'reset-ai-quota',
                                  featureName: null,
                                  label: 'All AI Features',
                                })
                              }
                              disabled={isMutating}
                              className="min-h-[44px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 active:scale-95 disabled:opacity-50 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                              Reset All AI Today
                            </button>
                          </div>

                          <div>
                            <label htmlFor="admin-user-quota-reset-reason" className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                              Optional Reset Reason (Audit Log)
                            </label>
                            <input
                              id="admin-user-quota-reset-reason"
                              type="text"
                              value={resetReasonInput}
                              onChange={(e) => setResetReasonInput(e.target.value)}
                              maxLength={200}
                              placeholder="e.g. Support ticket / audio drop refund"
                              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                            />
                          </div>

                          <div className="space-y-2.5">
                            {aiQuotaData.features.map((feat) => (
                              <div
                                key={feat.feature_name}
                                className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 space-y-2"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                                      {feat.display_name}
                                    </p>
                                    <p className="text-[11px] text-slate-500 tabular-nums">
                                      Billable: <strong>{formatQuotaAmount(feat.daily_used, feat.quota_unit, { includeUnitLabel: true })}</strong> / {formatQuotaAmount(feat.daily_limit, feat.quota_unit, { compact: true, includeUnitLabel: true })}
                                      {feat.daily_reset_credit > 0
                                        ? ` · Credit +${formatQuotaAmount(feat.daily_reset_credit, feat.quota_unit, { compact: true })}`
                                        : ''}
                                    </p>
                                    <p className="text-[10px] text-slate-400 tabular-nums">
                                      Raw today: {formatQuotaAmount(feat.daily_actual_used, feat.quota_unit, { includeUnitLabel: true })} · 7d: {formatQuotaAmount(feat.rolling_7d_actual_used, feat.quota_unit, { includeUnitLabel: true })}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setConfirmAction({
                                        kind: 'reset-ai-quota',
                                        featureName: feat.feature_name,
                                        label: feat.display_name,
                                      })
                                    }
                                    disabled={isMutating || feat.daily_used === 0}
                                    className="min-h-[44px] px-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-bold inline-flex items-center gap-1 active:scale-95 disabled:opacity-40 cursor-pointer shrink-0"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                    Reset
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>

                          {aiQuotaData.recent_resets.length > 0 && (
                            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                Recent Reset Audit Log
                              </h4>
                              <div className="space-y-1.5">
                                {aiQuotaData.recent_resets.slice(0, 6).map((evt) => (
                                  <div
                                    key={evt.id}
                                    className="text-[11px] p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
                                  >
                                    <div className="flex items-center justify-between gap-2 font-bold">
                                      <span>
                                        {evt.scope === 'all' ? 'Global Reset' : 'User Reset'} · {evt.feature_name || 'All AI'}
                                      </span>
                                      <span className="text-[10px] text-slate-400 tabular-nums">
                                        {evt.usage_date}
                                      </span>
                                    </div>
                                    {evt.reason && <p className="text-[10px] text-slate-500 mt-0.5">{evt.reason}</p>}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void loadAiQuota()}
                          className="min-h-[44px] px-4 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                        >
                          Retry Load AI Quota
                        </button>
                      )}
                    </div>
                  )}

                  {/* TAB 4: TRUST & RISK */}
                  {activeTab === 'moderation' && (
                    <div className="space-y-6">
                      {/* Trust Score */}
                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                        <div>
                          <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">Trust Score</span>
                          <span className="text-sm text-slate-500">Heuristic score based on reports and activity</span>
                        </div>
                        <div className="text-2xl font-black text-indigo-600 dark:text-indigo-400">
                          {details.trust_score} / 100
                        </div>
                      </div>

                      {/* Shadow Flag Toggle */}
                      <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
                        <div>
                          <span className="text-xs font-bold text-slate-800 dark:text-slate-200 block">Shadow Flagged</span>
                          <span className="text-xs text-slate-500">Silently restrict social posts, reels & chat visibility</span>
                        </div>
                        <button
                          onClick={handleToggleShadowFlag}
                          disabled={isMutating}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                            details.shadow_flagged
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {details.shadow_flagged ? 'Flagged (Restricted)' : 'Clean'}
                        </button>
                      </div>

                      {/* Deletion Request Status */}
                      {details.delete_requested_at && (
                        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-3">
                          <AlertTriangle className="w-5 h-5 shrink-0" />
                          <div>
                            <strong>Account Deletion Pending:</strong> Requested on {new Date(details.delete_requested_at).toLocaleDateString()}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : null}
            </div>

      <ConfirmDialog
        isOpen={confirmAction !== null}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          if (!confirmAction) return;
          if (confirmAction.kind === 'assign') return executeAssignRole(confirmAction.role);
          if (confirmAction.kind === 'revoke') return executeRevokeRole(confirmAction.role);
          if (confirmAction.kind === 'reset-ai-quota') {
            return executeResetAiQuota(confirmAction.featureName, confirmAction.label);
          }
          return executeTerminateSessions();
        }}
        title={
          confirmAction?.kind === 'assign'
            ? `Grant ${confirmAction.role} privilege?`
            : confirmAction?.kind === 'revoke'
              ? `Revoke ${confirmAction.role} role?`
              : confirmAction?.kind === 'reset-ai-quota'
                ? `Reset ${confirmAction.label} Quota Today?`
                : 'Revoke All Active Sessions?'
        }
        message={
          confirmAction?.kind === 'assign'
            ? `Assigning '${confirmAction.role}' grants elevated administrative access to ${details?.username || details?.full_name || 'this account'}. Proceed?`
            : confirmAction?.kind === 'revoke'
              ? `Are you sure you want to remove the '${confirmAction.role}' role from this account?`
              : confirmAction?.kind === 'reset-ai-quota'
                ? `Grants a non-destructive reset credit for ${confirmAction.label} today (IST). Real Gemini usage logs stay preserved.`
                : 'This will immediately sign out the user across all active mobile and web devices.'
        }
        confirmText={
          confirmAction?.kind === 'assign'
            ? 'Grant Privilege'
            : confirmAction?.kind === 'revoke'
              ? 'Revoke Role'
              : confirmAction?.kind === 'reset-ai-quota'
                ? 'Reset Quota Today'
                : 'Revoke All Sessions'
        }
        confirmStyle={confirmAction?.kind === 'assign' ? 'primary' : 'danger'}
        isLoading={isMutating}
      />
    </NativeDialog>
  );
};
