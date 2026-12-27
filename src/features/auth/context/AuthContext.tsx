import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { useDebugStore } from '../../../stores/useDebugStore';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../../../lib/supabase';
import { PlatformPolicy } from '../../../lib/navigation/policies/PlatformPolicy';
import { useQueryClient } from '@tanstack/react-query';
import { syncService } from '../../../lib/syncService';
import { db } from '../../../lib/db';
import { AlertTriangle, LogOut, CheckCircle2 } from 'lucide-react';
import { NativeDialog } from '../../../components/ui/NativeDialog';
import { useNotificationStore } from '../../../stores/useNotificationStore';
import { useQuizSessionStore } from '../../quiz/stores/useQuizSessionStore';
import { useRecoveryStore } from '../../../stores/useRecoveryStore';
import type { AppRole } from '../../../config/permissions';
import { AuthPolicy } from '../../../lib/navigation/policies/AuthPolicy';
import { GoogleUsernameClaimDialog } from '../components/GoogleUsernameClaimDialog';
import { RestoreAccountModal } from '../components/RestoreAccountModal';
import { shouldPromptGoogleUsernameClaim } from '../utils/usernameUtils';
import { revokeNativeChatPushToken } from '../../community/services/nativePushService';
import { signOutNativeGoogle } from '../services/nativeGoogleAuthService';
import { clearPreparedMockTestsCache } from '../../mock-tests/api/mockCacheAndSync';
import { useExamContextStore } from '../../../stores/useExamContextStore';
import { useAppConfigStore } from '../../../stores/useAppConfigStore';


/**
 * Interface for the Auth Context value.
 */
export interface AuthProfile {
  id: string;
  student_id?: string | null;
  full_name?: string | null;
  avatar_url?: string | null;
  email?: string | null;
  bio?: string | null;
  target_exam?: string | null;
  target_audience?: string | null;
  phone?: string | null;
  dob?: string | null;
  username?: string | null;
  subscription_status?: string | null;
  plan_expiry_date?: string | null;
  status?: string | null;
  delete_requested_at?: string | null;
  terms_accepted_version?: string | null;
  terms_accepted_at?: string | null;
  age_confirmed?: string | null;
  created_at?: string | null;
  [key: string]: unknown;
}

interface AuthContextType {
  profileStatus: string | null;
  deleteRequestedAt: string | null;
  /** The current canonical public.profiles row. */
  profile: AuthProfile | null;
  /** The current Supabase session, or null if not authenticated. */
  session: Session | null;
  /** The current authenticated user object, or null. */
  user: User | null;
  /** True if the initial session check is still in progress. */
  loading: boolean;
  isAuthTransitioning: boolean;
  /** Function to sign out the current user. */
  /** Active user roles from PostgreSQL RBAC store */
  roles: AppRole[];
  /** Computed admin privilege flag */
  isAdmin: boolean;
  /** Computed moderator privilege flag */
  isModerator: boolean;
  /** Computed content creator privilege flag */
  isContentCreator: boolean;
  /** Helper to verify if user has one or more required roles */
  hasRole: (required: AppRole | AppRole[]) => boolean;
  /** Function to manually refresh user roles from the server */
  refreshRoles: (userId?: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Function to manually refresh user data from the server. */
  refreshUser: () => Promise<void>;
  /** Function to manually refresh canonical profile from the server. */
  refreshProfile: () => Promise<void>;
}

const SESSION_ID_KEY = 'mindflow_device_session_id';
const ROLES_CACHE_KEY = 'mindflow_cached_user_roles';
const PROFILE_CACHE_KEY = 'mindflow_cached_user_profile_v1';

interface CachedProfileEnvelope {
  userId: string;
  profile: AuthProfile;
  updatedAt: number;
}

const readCachedProfile = (expectedUserId: string): AuthProfile | null => {
  if (!expectedUserId) return null;
  try {
    const raw = localStorage.getItem(PROFILE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedProfileEnvelope | null;
    if (
      parsed &&
      parsed.userId === expectedUserId &&
      parsed.profile &&
      parsed.profile.id === expectedUserId
    ) {
      return parsed.profile;
    }
  } catch {
    // Ignore storage read / JSON parse failures
  }
  return null;
};

const writeCachedProfile = (profileData: AuthProfile): void => {
  if (!profileData?.id) return;
  try {
    const payload: CachedProfileEnvelope = {
      userId: profileData.id,
      profile: profileData,
      updatedAt: Date.now(),
    };
    localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore QuotaExceededError or private-browsing storage restrictions
  }
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/**
 * Provider component for Supabase Authentication.
 *
 * Manages the authentication lifecycle, including:
 * - Initial session recovery.
 * - Listening for auth state changes (sign in, sign out).
 * - Handling PWA-specific authentication flow where auth might happen in a popup or separate window.
 * - Ensuring the user has a default avatar if one is missing (e.g., for Google auth).
 *
 * @param {object} props - The component props.
 * @param {React.ReactNode} props.children - Child components.
 * @returns {JSX.Element} The AuthContext Provider.
 */
export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [profileStatus, setProfileStatus] = useState<string | null>(null);
  const [deleteRequestedAt, setDeleteRequestedAt] = useState<string | null>(null);
  const [roles, setRoles] = useState<AppRole[]>(() => {
    try {
      const cached = localStorage.getItem(ROLES_CACHE_KEY);
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });

  const refreshRoles = async (userId?: string) => {
    const targetUserId = userId || user?.id;
    if (!targetUserId) {
      setRoles([]);
      localStorage.removeItem(ROLES_CACHE_KEY);
      return;
    }
    try {
      const { data, error } = await supabase.rpc('get_my_roles');
      if (!error && Array.isArray(data) && data.length > 0) {
        setRoles(data as AppRole[]);
        localStorage.setItem(ROLES_CACHE_KEY, JSON.stringify(data));
      } else {
        const { data: roleRows } = await supabase
          .from('user_roles')
          .select('role')
          .eq('user_id', targetUserId);
        if (roleRows && roleRows.length > 0) {
          const mappedRoles = roleRows.map((r: any) => r.role as AppRole);
          setRoles(mappedRoles);
          localStorage.setItem(ROLES_CACHE_KEY, JSON.stringify(mappedRoles));
        }
      }
    } catch (e) {
      console.warn('[AuthContext] Error fetching roles:', e);
    }
  };
  const [loading, setLoading] = useState(true);
  const [isAuthTransitioning, setIsAuthTransitioning] = useState(false);
  const [sessionConflict, setSessionConflict] = useState(false);
  const [sessionWatcherRevision, setSessionWatcherRevision] = useState(0);
  const [oauthUsernameDismissedForId, setOauthUsernameDismissedForId] = useState<string | null>(null);
  const [currentPath, setCurrentPath] = useState<string>(() =>
    typeof window !== 'undefined' ? `${window.location.pathname}${window.location.hash}` : ''
  );
  const lastSyncedUserId = useRef<string | null>(null);
  const staleStudentIdHealAttemptedRef = useRef<Set<string>>(new Set());
  const inFlightProfileSyncRef = useRef<Map<string, Promise<void>>>(new Map());
  const queryClient = useQueryClient();

  const isBrandNewAuthUser = (candidate?: User | null): boolean => {
    const createdAtMs = Date.parse(String(candidate?.created_at || ''));
    return Number.isFinite(createdAtMs) && Date.now() - createdAtMs >= 0 && Date.now() - createdAtMs < 60_000;
  };

  const applyCanonicalProfile = (data: AuthProfile) => {
    setProfile(data);
    setProfileStatus(data.status ?? null);
    setDeleteRequestedAt(data.delete_requested_at ?? null);
    writeCachedProfile(data);
  };

  const hydrateCachedProfile = (targetUserId: string): boolean => {
    const cached = readCachedProfile(targetUserId);
    if (cached) {
      setProfile((prev) => (prev?.id === targetUserId ? prev : cached));
      setProfileStatus((prev) => prev ?? (cached.status ?? null));
      setDeleteRequestedAt((prev) => prev ?? (cached.delete_requested_at ?? null));
      return true;
    }
    setProfile((prev) => (prev && prev.id !== targetUserId ? null : prev));
    return false;
  };

  const syncProfileAndRolesSingleFlight = (targetUserId: string): Promise<void> => {
    const existing = inFlightProfileSyncRef.current.get(targetUserId);
    if (existing) return existing;

    const promise = (async () => {
      try {
        await Promise.all([
          (async () => {
            try {
              const { data } = await supabase
                .from('profiles')
                .select('*')
                .eq('id', targetUserId)
                .maybeSingle();
              if (data) {
                useDebugStore.getState().logEvent('Canonical profile fetched (initial)', {
                  avatar_url: data.avatar_url,
                  updated_at: data.updated_at,
                });
                applyCanonicalProfile(data);
              }
            } catch (e) {
              console.error('Error fetching profile:', e);
            }
          })(),
          refreshRoles(targetUserId).catch((e) => {
            console.warn('[AuthContext] Error refreshing roles:', e);
          }),
        ]);
      } finally {
        inFlightProfileSyncRef.current.delete(targetUserId);
      }
    })();

    inFlightProfileSyncRef.current.set(targetUserId, promise);
    return promise;
  };

  // Restore saved target_exam from remote profile/user metadata on fresh devices / after clearing site data
  useEffect(() => {
    if (!user?.id) return;
    const remoteTarget =
      typeof profile?.target_exam === 'string' && profile.target_exam.trim().length > 0
        ? profile.target_exam
        : typeof user?.user_metadata?.target_exam === 'string'
          ? user.user_metadata.target_exam
          : '';
    if (remoteTarget) {
      useExamContextStore.getState().hydrateFromRemoteTargetExam(remoteTarget);
    }
  }, [user?.id, profile?.target_exam, user?.user_metadata?.target_exam]);

  // Auto-heal stale local profile caches carrying legacy `MF-` student IDs once online.
  useEffect(() => {
    const userId = user?.id;
    const studentId = typeof profile?.student_id === 'string' ? profile.student_id.trim() : '';
    if (!userId || !/^MF-/i.test(studentId)) return;

    const tryHealStaleProfile = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (staleStudentIdHealAttemptedRef.current.has(userId)) return;
      staleStudentIdHealAttemptedRef.current.add(userId);
      refreshProfile().catch(() => {
        staleStudentIdHealAttemptedRef.current.delete(userId);
      });
    };

    tryHealStaleProfile();
    window.addEventListener('online', tryHealStaleProfile);
    return () => {
      window.removeEventListener('online', tryHealStaleProfile);
    };
  }, [user?.id, profile?.student_id]);

  useEffect(() => {
    let sessionSub: any = null;

    if (user) {
      const initSessionTracker = async () => {
        try {
          let localSessionId = localStorage.getItem(SESSION_ID_KEY);

          if (localSessionId) {
            // Reopening the app on an existing device
            const { data, error } = await supabase
              .from('user_active_sessions')
              .select('session_token')
              .eq('user_id', user.id)
              .maybeSingle();

            if (error) {
              console.error('Error fetching active session:', error);
              return;
            }

            if (data && data.session_token !== localSessionId) {
              // Kicked out while offline
              console.warn("Session hijacked while offline! Another device logged in.");
              await forceEvict();

              return;
            } else if (!data) {
               // Ghost token scenario, reclaim it
               await upsertSession(localSessionId);
            }
            setupWatcher(); // Safe to watch
          } else {
            // Fresh login (No local session ID). Check if DB already has a session
            const { data } = await supabase
              .from('user_active_sessions')
              .select('session_token')
              .eq('user_id', user.id)
              .maybeSingle();

            if (data && data.session_token) {
               // Conflict! Another device is currently active
               setSessionConflict(true);
               // Do NOT setup watcher or upsert yet. Wait for user decision.
               return;
            }

            // No conflict, safe to claim
            localSessionId = crypto.randomUUID();
            localStorage.setItem(SESSION_ID_KEY, localSessionId);
            await upsertSession(localSessionId);
            setupWatcher();
          }
        } catch (err) {
          console.warn('[AuthContext] Session tracker skipped while offline:', err);
        }
      };

      const upsertSession = async (token: string) => {
        const { error } = await supabase
          .from('user_active_sessions')
          .upsert({ user_id: user.id, session_token: token, updated_at: new Date().toISOString() }, { onConflict: 'user_id', ignoreDuplicates: false });

        if (error) {
          console.error("Failed to update active session token:", error);
        }
      };

      const setupWatcher = () => {
        sessionSub = supabase
          .channel('active_session_watcher')
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'user_active_sessions',
              filter: `user_id=eq.${user.id}`
            },
            async (payload) => {
              // Ignore DELETE events to prevent empty payload crashes
              if (payload.eventType === 'DELETE') return;

              const remoteSessionToken = (payload.new as any).session_token;
              const currentLocalToken = localStorage.getItem(SESSION_ID_KEY);

              // If the tokens do NOT match, it means another device logged in!
              if (currentLocalToken && remoteSessionToken !== currentLocalToken) {
                console.warn("Session hijacked! Another device logged in.");

                // Evict the user
                await forceEvict();


              }
            }
          )
          .subscribe();
      };

      initSessionTracker();
    }

    return () => {
      if (sessionSub) {
        supabase.removeChannel(sessionSub);
      }
    };
  }, [user, sessionWatcherRevision]);


  const resetUserScopedStores = async () => {
    useQuizSessionStore.getState().resetStore();
    const [
      { useAnalyticsStore },
      { useFlashcardStore },
      { useSyncStore },
      { useBookmarkStore },
      { useSocialStore },
      { useDeckSessionStore },
    ] = await Promise.all([
      import('../../quiz/stores/useAnalyticsStore'),
      import('../../quiz/stores/useFlashcardStore'),
      import('../../quiz/stores/useSyncStore'),
      import('../../quiz/stores/useBookmarkStore'),
      import('../../community/stores/useSocialStore'),
      import('../../vocab/stores/useDeckSessionStore'),
    ]);

    useAnalyticsStore.getState().resetAnalytics();
    useFlashcardStore.getState().resetSession();
    useSyncStore.getState().resetStore();
    useBookmarkStore.getState().resetStore();
    useSocialStore.getState().resetStore();
    useDeckSessionStore.getState().resetStore();

    try {
      const { useExamContextStore } = await import('../../../stores/useExamContextStore');
      useExamContextStore.getState().resetExamContext?.();
    } catch {
      // Non-fatal in isolated test harnesses
    }
  };

  // Tier-2 remote config & Realtime lifecycle (CB#5 approved; waits until auth hydration resolves)
  useEffect(() => {
    if (loading) return;

    const isAuthenticated = Boolean(session?.user?.id);
    let unsubscribe: (() => void) | undefined;

    try {
      unsubscribe = useAppConfigStore.getState().subscribeRealtime(isAuthenticated);
      if (isAuthenticated) {
        void useAppConfigStore.getState().initializeRuntimeConfig();
      }
    } catch (err) {
      console.warn('[AuthContext] Runtime config lifecycle warning:', err);
    }

    return () => {
      try {
        unsubscribe?.();
      } catch {
        // Ignore cleanup errors during teardown
      }
    };
  }, [loading, session?.user?.id]);

  const clearUserLocalStorage = () => {
    const keysToRemove = [
      'mindflow-social-mode',
      'mindflow_analytics',
      'mindflow_idiom_session',
      'mindflow_ows_session',
      'mindflow_synonym_session',
      'mindflow_sync_queue',
      'mindflow-sync-queue',
      'mindflow_bookmarks',
      'mindflow_flashcard_filters',
      'mindflow_is_signup',
      'mindflow_last_auth_user_id',
      'mindflow_quiz_session_v1',
      'mindflow_exam_context_v1',
      'mindflow_mic_disclosure_agreed',
      'mindflow_ai_voice_personality',
      'idiom_swipe_queue',
      'ows_swipe_queue',
      'synonyms_swipe_queue',
      'idiom_last_sync',
      'ows_last_sync',
      'synonym_last_sync',
      'ows_filters',
      ROLES_CACHE_KEY,
      PROFILE_CACHE_KEY,
      SESSION_ID_KEY,
    ];
    keysToRemove.forEach((key) => {
      try { localStorage.removeItem(key); } catch {}
    });
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (
          k &&
          (k.startsWith('mindflow_last_sync_') ||
            k.startsWith('mindflow_last_full_sync_') ||
            k.startsWith('onboarding_status_') ||
            k.startsWith('mindflow_mock_attempt_timing_') ||
            k.startsWith('mindflow_mock_attempt_detail_') ||
            k.startsWith('mindflow_mock_question_stats_v1_') ||
            k.startsWith('mindflow_mock_solution_feedback_v1_') ||
            k.startsWith('mock_active_attempt_') ||
            k.startsWith('mock_attempts_') ||
            k.startsWith('mindflow_saved_mock_tests_') ||
            k.startsWith('mindflow_exam_context'))
        ) {
          localStorage.removeItem(k);
        }
      }
    } catch {}
    try {
      clearPreparedMockTestsCache();
    } catch {}
    try {
      useAppConfigStore.getState().clearRuntimeConfigOnSignOut();
    } catch {}
    try {
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.controller?.postMessage({ type: 'MINDFLOW_CLEAR_USER_CACHES' });
      }
    } catch {}
    try {
      sessionStorage.removeItem('mindflow_onboarding_draft_v3');
      sessionStorage.removeItem('mindflow_unverified_banner_dismissed_v1');
    } catch {}
  };

  useEffect(() => {
    const consumeGoogleLinkNotice = () => {
      try {
        const rawLinkResult = sessionStorage.getItem('mindflow_google_link_result');
        if (!rawLinkResult) return;
        sessionStorage.removeItem('mindflow_google_link_result');
        const parsed = JSON.parse(rawLinkResult) as { ok?: boolean; error?: string };
        if (parsed?.ok) {
          useNotificationStore.getState().showToast({
            title: 'Google Account Connected',
            message: 'You can now sign in with Google or your MindFlow credentials.',
            variant: 'success',
            duration: 4500,
          });
          void refreshUser().catch(() => {});
          void refreshProfile().catch(() => {});
        } else {
          useNotificationStore.getState().showToast({
            title: 'Google Link Interrupted',
            message: parsed?.error || 'Could not complete Google account linking. Please try again.',
            variant: 'error',
            duration: 5000,
          });
        }
      } catch {}
    };

    const syncLocationKey = () => {
      if (typeof window !== 'undefined') {
        setCurrentPath(`${window.location.pathname}${window.location.hash}`);
      }
      consumeGoogleLinkNotice();
    };

    consumeGoogleLinkNotice();
    window.addEventListener('hashchange', syncLocationKey);
    window.addEventListener('popstate', syncLocationKey);

    // Show one-time confirmation toast when landing from an email verification link
    try {
      if (sessionStorage.getItem('mindflow_email_verified_notice') === 'true') {
        sessionStorage.removeItem('mindflow_email_verified_notice');
        useNotificationStore.getState().showToast({
          title: 'Email Verified!',
          message: 'Your email is confirmed. Welcome to MindFlow!',
          variant: 'success',
          duration: 4000,
        });
      }
    } catch {}

    // --- ROBUST CROSS-TAB AUTH SYNC (NO JARRING PAGE RELOAD) ---
    // Syncs session smoothly when another tab completes OAuth or Email Verification.
    const hydrateCrossTabSession = async () => {
      try {
        const { data: { session: freshSession } } = await supabase.auth.getSession();
        if (freshSession?.user) {
          setSession(freshSession);
          setUser(freshSession.user);
          hydrateCachedProfile(freshSession.user.id);
          void syncProfileAndRolesSingleFlight(freshSession.user.id);
          if (lastSyncedUserId.current !== freshSession.user.id) {
            lastSyncedUserId.current = freshSession.user.id;
            let isSignup = isBrandNewAuthUser(freshSession.user);
            try {
              isSignup = isSignup || localStorage.getItem('mindflow_is_signup') === 'true';
            } catch {}
            syncService.syncOnLogin(freshSession.user.id, isSignup).then(() => {
              try {
                localStorage.removeItem('mindflow_is_signup');
              } catch {}
            });
          }
        }
      } catch {
        // Ignore transient storage sync race; onAuthStateChange will follow up
      }
    };

    const handleStorageChange = (event: StorageEvent) => {
      if (event.key?.includes('auth-token') && event.newValue) {
        console.log('Auth token changed in storage, hydrating session...');
        hydrateCrossTabSession();
      }
    };
    window.addEventListener('storage', handleStorageChange);

    let authBroadcastChannel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        authBroadcastChannel = new BroadcastChannel('mindflow-auth-sync');
        authBroadcastChannel.onmessage = (msg) => {
          if (msg?.data?.type === 'AUTH_CONFIRMED') {
            hydrateCrossTabSession();
          }
        };
      }
    } catch {}
    // --- END CROSS-TAB AUTH SYNC ---

    const getInitialSession = async () => {
      useDebugStore.getState().logEvent('AuthContext mounted & getInitialSession started');
      const { data: { session }, error } = await supabase.auth.getSession();
      console.log("[AuthContext Debug] getInitialSession result:", session ? "Session exists" : "null");
      if (error) console.error("[AuthContext Debug] getInitialSession error:", error);
      
      setSession(session);
      setUser(session?.user ?? null);
      useDebugStore.getState().logEvent('Initial session loaded', { hasSession: !!session, metadataAvatar: session?.user?.user_metadata?.avatar_url });
      if (session?.user) {
        // Multi-account security: if switching accounts on the same device, wipe previous user's local caches first
        try {
          const lastAuthUserId = localStorage.getItem('mindflow_last_auth_user_id');
          if (lastAuthUserId && lastAuthUserId !== session.user.id) {
            console.warn('[AuthContext] Detected different user ID than previous local session. Clearing previous user caches.');
            await resetUserScopedStores();
            clearUserLocalStorage();
            queryClient.clear();
            await db.clearAllUserData();
          }
          localStorage.setItem('mindflow_last_auth_user_id', session.user.id);
        } catch {}

        if (lastSyncedUserId.current !== session.user.id) {
          lastSyncedUserId.current = session.user.id;
          let isSignup = isBrandNewAuthUser(session.user);
          try {
            isSignup = isSignup || localStorage.getItem('mindflow_is_signup') === 'true';
          } catch {}
          // Run sync on load if user is logged in
          syncService.syncOnLogin(session.user.id, isSignup).then(() => {
            try {
              localStorage.removeItem('mindflow_is_signup');
            } catch {}
          });
        }

        const hadCachedProfile = hydrateCachedProfile(session.user.id);
        const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (hadCachedProfile || isOffline) {
          // DEC-0004: Immediate 0ms local render when SWR profile cache exists or device is offline
          setLoading(false);
          void syncProfileAndRolesSingleFlight(session.user.id);
          return;
        }

        await syncProfileAndRolesSingleFlight(session.user.id);
      }
      setLoading(false);
    };

    getInitialSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      console.log("[AuthContext Debug] onAuthStateChange event:", event, session ? "Session exists" : "null");

      if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
          useRecoveryStore.getState().resetStatus();
      }
      // This logic runs in both the main app and the auth popup.

      // If we are in the auth popup (opened by Google OAuth), close it after successful sign-in.
      if (event === 'SIGNED_IN' && window.opener) {
        window.close();
        return;
      }

      // Normal state update for the main application window
      setSession(session);
      if (session?.user) {
        let finalUser = session.user;

        try {
          const lastAuthUserId = localStorage.getItem('mindflow_last_auth_user_id');
          if (lastAuthUserId && lastAuthUserId !== finalUser.id) {
            await resetUserScopedStores();
            clearUserLocalStorage();
            queryClient.clear();
            await db.clearAllUserData();
          }
          localStorage.setItem('mindflow_last_auth_user_id', finalUser.id);
        } catch {}

        setUser(finalUser);
        hydrateCachedProfile(finalUser.id);
        useDebugStore.getState().logEvent('Auth state change triggered', { event, metadataAvatar: finalUser?.user_metadata?.avatar_url });
        void syncProfileAndRolesSingleFlight(finalUser.id);

        // Check if this is a sign up event (explicit event, local flag, or brand-new Google/@username account)
        let isSignup = (event as string) === 'SIGNED_UP' || isBrandNewAuthUser(finalUser);
        try {
          isSignup = isSignup || localStorage.getItem('mindflow_is_signup') === 'true';
        } catch {}

        // Run sync only on explicit sign-in or sign-up, not on token refreshes or user updates
        // We also check lastSyncedUserId to avoid redundant syncs on INITIAL_SESSION if already handled
        if (((event as string) === 'SIGNED_IN' || (event as string) === 'SIGNED_UP' || (event as string) === 'INITIAL_SESSION') && lastSyncedUserId.current !== finalUser.id) {
            lastSyncedUserId.current = finalUser.id;
            syncService.syncOnLogin(finalUser.id, isSignup).then(() => {
                try {
                    localStorage.removeItem('mindflow_is_signup');
                } catch {}
            });
        }
      } else {
        setUser(null);
        setProfile(null);
        setProfileStatus(null);
        setDeleteRequestedAt(null);
        setRoles([]);
        localStorage.removeItem(ROLES_CACHE_KEY);
        localStorage.removeItem(PROFILE_CACHE_KEY);
        lastSyncedUserId.current = null;

        // If explicitly signed out by Supabase event (e.g. session expired, logged out elsewhere)
        if (event === 'SIGNED_OUT') {
          clearUserLocalStorage();
          queryClient.clear();
          await resetUserScopedStores();
          try {
            await db.clearAllUserData();
          } catch (err) {
            console.error("Purge failed:", err);
          }
        }
      }
    });

    return () => {
      subscription?.unsubscribe();
      window.removeEventListener('hashchange', syncLocationKey);
      window.removeEventListener('popstate', syncLocationKey);
      window.removeEventListener('storage', handleStorageChange);
      try {
        authBroadcastChannel?.close();
      } catch {}
    };
  }, []);

  /** Signs out the current user (Intentional Logout). */
  const signOut = async () => {
    console.log("[Diagnostic] signOut START");
    setIsAuthTransitioning(true);

    try {
      // Revoke active device FCM / push token and clear native Google Play Services account selection
      await Promise.all([
        revokeNativeChatPushToken().catch(() => {}),
        signOutNativeGoogle().catch(() => {}),
      ]);

      // 1. Immediately purge React Query Cache
      queryClient.clear();

      // 2. Immediately purge all user-scoped Zustand stores
      await resetUserScopedStores();

      const localSessionId = localStorage.getItem(SESSION_ID_KEY);
      localStorage.removeItem(SESSION_ID_KEY);

      // Only delete from DB if we actually have a user, to clean up on explicit logout
      if (user && localSessionId) {
        // Best effort deletion.
        supabase.from('user_active_sessions').delete().eq('user_id', user.id).eq('session_token', localSessionId).then(({ error }) => { if (error) console.error('Error deleting active session:', error); });
      }

      // Also remove Zustand persist cache & user keys from localStorage
      clearUserLocalStorage();

      setSession(null);
      setUser(null);
      setProfile(null);
      setProfileStatus(null);
      setDeleteRequestedAt(null);
      setRoles([]);
      lastSyncedUserId.current = null;
      useRecoveryStore.getState().resetStatus();

      window.dispatchEvent(new Event('mindflow-sync-complete'));

      console.log("[Diagnostic] calling supabase.auth.signOut({ scope: 'global' })");
      try {
        await supabase.auth.signOut({ scope: 'global' });
      } catch (err) {
        console.error("[AuthStabilization] supabase.auth.signOut threw, but continuing cleanup:", err);
      }
      console.log("[Diagnostic] supabase.auth.signOut RESOLVED");

    } finally {
      try {
        await db.clearAllUserData();
      } catch (err) {
        console.error("Purge failed:", err);
      } finally {
        setIsAuthTransitioning(false);
      }
    }
    console.log("[Diagnostic] signOut END completely");
  };


  /**
   * Helper to deeply scrub all client-side data (Zustand persists, IndexedDB, etc.)
   * without destroying essential UI preferences (like theme).
   */
  const clearClientCaches = async () => {
    // 1. Wipe IndexedDB (Offline storage, Saved Quizzes, History, Interactions, Custom Banks)
    try {
      await db.clearAllUserData();
    } catch (err) {
      console.error("Purge failed:", err);
    }

    // 2. Reset Zustand stores and React Query cache
    await resetUserScopedStores();
    queryClient.clear();

    // 3. Wipe user-scoped localStorage items while preserving theme/UI settings
    clearUserLocalStorage();

    // 4. Force a hard reload to completely flush React memory, Query cache, and Zustand in-memory states.
    // To ensure the "kicked out" toast survives the reload, we use sessionStorage
    sessionStorage.setItem('mindflow_eviction_notice', 'true');
    window.location.href = import.meta.env.BASE_URL + '#' + PlatformPolicy.getLogoutRoute();
  };

  /** Forces an eviction without touching global DB state or other devices (Hijack scenario). */
  const forceEvict = async () => {
    localStorage.removeItem(SESSION_ID_KEY);
    await signOutNativeGoogle().catch(() => {});
    await supabase.auth.signOut({ scope: 'local' });
    await clearClientCaches();
  };


  const handleTakeoverSession = async () => {
    if (!user) return;

    // Generate new ID and claim the session in-place (avoid window.location.reload() which aborts syncOnLogin)
    const localSessionId = crypto.randomUUID();
    const { error } = await supabase
      .from('user_active_sessions')
      .upsert(
        {
          user_id: user.id,
          session_token: localSessionId,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id', ignoreDuplicates: false }
      );

    if (error) {
      console.error('Failed to claim active session:', error);
      useNotificationStore.getState().showToast({
        title: 'Session Switch Failed',
        message: 'Could not activate this device session. Please check your connection and try again.',
        variant: 'error',
      });
      return;
    }

    try {
      localStorage.setItem(SESSION_ID_KEY, localSessionId);
    } catch {}
    setSessionConflict(false);
    setSessionWatcherRevision((prev) => prev + 1);
  };

  const handleCancelTakeover = async () => {
    setSessionConflict(false);
    await forceEvict();
  };


  /** Refreshes the user object from Supabase. */
  const refreshUser = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    setUser(user);
  };

  /** Refreshes the canonical profile from Supabase and invalidates caches. */
  const refreshProfile = async () => {
    const currentUserId = user?.id ?? (await supabase.auth.getSession()).data.session?.user?.id;
    if (!currentUserId) return;

    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', currentUserId)
      .maybeSingle();

    if (error) {
      console.error('Error refreshing profile:', error);
      throw error;
    }

    if (data) {
      applyCanonicalProfile(data);

      // Globally invalidate React Query caches related to avatars/profiles/usernames
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      queryClient.invalidateQueries({ queryKey: ['settings-profile', currentUserId] });
      queryClient.invalidateQueries({ queryKey: ['user-profile'] });
      queryClient.invalidateQueries({ queryKey: ['user-posts'] });
      queryClient.invalidateQueries({ queryKey: ['current-user-profile'] });
      queryClient.invalidateQueries({ queryKey: ['community-posts'] });
      queryClient.invalidateQueries({ queryKey: ['community-comments'] });
      queryClient.invalidateQueries({ queryKey: ['community-search'] });
      queryClient.invalidateQueries({ queryKey: ['community-reels'] });
      queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
      queryClient.invalidateQueries({ queryKey: ['my-username'] });
    }
  };


  const isAdmin = AuthPolicy.isAdmin(user, profile, roles);
  const isModerator = AuthPolicy.hasRequiredRole(user, roles, 'moderator');
  const isContentCreator = AuthPolicy.hasRequiredRole(user, roles, 'content_creator');
  const hasRole = (required: AppRole | AppRole[]) => AuthPolicy.hasRequiredRole(user, roles, required);

  const showGoogleUsernameClaim =
    !loading &&
    !isAuthTransitioning &&
    !sessionConflict &&
    profileStatus !== 'pending_deletion' &&
    !!user &&
    oauthUsernameDismissedForId !== user.id &&
    shouldPromptGoogleUsernameClaim(user, profile, currentPath);

  const value = {
    profileStatus,
    deleteRequestedAt,
    profile,
    refreshProfile,
    session,
    user,
    loading,
    isAuthTransitioning,
    roles,
    isAdmin,
    isModerator,
    isContentCreator,
    hasRole,
    refreshRoles,
    signOut,
    refreshUser,
  };


  return (
    <AuthContext.Provider value={value}>
      {children}

      {!sessionConflict && (
        <>
          <RestoreAccountModal />
          <GoogleUsernameClaimDialog
            isOpen={showGoogleUsernameClaim}
            user={user}
            profile={profile}
            onConfirmed={() => setOauthUsernameDismissedForId(user?.id ?? null)}
            refreshUser={refreshUser}
            refreshProfile={refreshProfile}
          />
        </>
      )}

      <NativeDialog
        isOpen={!!sessionConflict}
        onClose={handleCancelTakeover}
        role="alertdialog"
        dismissible={false}
        ariaLabelledBy="session-conflict-title"
        className="max-w-md"
        panelClassName="bg-white dark:bg-gray-800 rounded-2xl shadow-2xl w-full overflow-hidden border border-gray-100 dark:border-gray-700"
      >
        <div className="p-6">
          <div className="w-12 h-12 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center mb-4 mx-auto">
            <AlertTriangle className="w-6 h-6 text-amber-600 dark:text-amber-500" />
          </div>

          <h3 id="session-conflict-title" className="text-xl font-bold text-center text-gray-900 dark:text-white mb-2">
            Session Already Active
          </h3>

          <p className="text-gray-600 dark:text-gray-300 text-center mb-6 text-sm">
            You are already logged in on another device. Would you like to sign out from the other device and continue here?
          </p>

          <div className="space-y-3">
            <button
              type="button"
              onClick={handleTakeoverSession}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 py-3 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-medium transition-colors"
            >
              <CheckCircle2 className="w-5 h-5" />
              <span>Yes, Continue Here</span>
            </button>

            <button
              type="button"
              onClick={handleCancelTakeover}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 py-3 px-4 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-xl font-medium transition-colors"
            >
              <LogOut className="w-5 h-5" />
              <span>Cancel & Sign Out</span>
            </button>
          </div>
        </div>
      </NativeDialog>
    </AuthContext.Provider>
  );
};

/**
 * Custom hook to access the authentication context.
 *
 * @returns {AuthContextType} The authentication context value.
 * @throws {Error} If used outside of an AuthProvider.
 */
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
