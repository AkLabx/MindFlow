import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { db } from '@/lib/db';
import { useSettingsStore } from '@/stores/useSettingsStore';
import { App as CapacitorApp } from '@capacitor/app';
import { telemetry } from '@/lib/telemetry/telemetryService';
import { extractAuthHashParams } from '@/features/auth/utils/authRedirect';

export type BootstrapStage =
  | 'BOOTSTRAPPING'
  | 'READY'
  | 'FAILED'
  | 'MAINTENANCE'
  | 'UPDATE_REQUIRED'
  | 'OFFLINE_INITIALIZATION';

export interface BootstrapState {
  stage: BootstrapStage;
  error: Error | null;
  isReady: boolean;
}

let lastHandledNativeUrl: string | null = null;

export const resetHandledNativeUrlForTests = () => {
  lastHandledNativeUrl = null;
};

const extractNativeSchemePathAndParams = (rawUrl: string) => {
  const supportedSchemes = ['mindflow://', 'com.aklabxmindflow.app://'];
  const matchedScheme = supportedSchemes.find((scheme) => rawUrl.startsWith(scheme));
  if (!matchedScheme) return null;

  const remainder = rawUrl.slice(matchedScheme.length);
  const hashIdx = remainder.indexOf('#');
  const withoutHash = hashIdx >= 0 ? remainder.slice(0, hashIdx) : remainder;
  const fragment = hashIdx >= 0 ? remainder.slice(hashIdx) : '';

  const queryIdx = withoutHash.indexOf('?');
  const rawPath = queryIdx >= 0 ? withoutHash.slice(0, queryIdx) : withoutHash;
  const queryString = queryIdx >= 0 ? withoutHash.slice(queryIdx) : '';

  return {
    path: rawPath.replace(/^\/+/, ''),
    searchParams: new URLSearchParams(queryString),
    hashParams: extractAuthHashParams(fragment),
    fragment,
  };
};

export const handleNativeDeepLinkUrl = async (rawUrl?: string | null): Promise<boolean> => {
  if (!rawUrl || rawUrl === lastHandledNativeUrl) return false;
  const parsed = extractNativeSchemePathAndParams(rawUrl);
  if (!parsed) return false;

  lastHandledNativeUrl = rawUrl;

  const sanitizedUrl = rawUrl
    .replace(/access_token=[^&]+/g, 'access_token=[REDACTED]')
    .replace(/refresh_token=[^&]+/g, 'refresh_token=[REDACTED]')
    .replace(/code=[^&#]+/g, 'code=[REDACTED]')
    .replace(/token_hash=[^&#]+/g, 'token_hash=[REDACTED]');
  console.log('App opened with URL:', sanitizedUrl);

  const { path, searchParams, hashParams } = parsed;
  const redirectErrorDesc =
    searchParams.get('error_description') ||
    hashParams.get('error_description') ||
    searchParams.get('error') ||
    hashParams.get('error');

  let isGoogleLinkPending = false;
  try {
    isGoogleLinkPending = sessionStorage.getItem('mindflow_google_link_pending') === 'true';
  } catch {}

  if (redirectErrorDesc) {
    try {
      if (isGoogleLinkPending) {
        sessionStorage.removeItem('mindflow_google_link_pending');
        sessionStorage.setItem(
          'mindflow_google_link_result',
          JSON.stringify({ ok: false, error: redirectErrorDesc })
        );
      } else {
        sessionStorage.setItem('mindflow_auth_redirect_error', redirectErrorDesc);
      }
    } catch {}
    window.location.hash = isGoogleLinkPending ? '#/settings' : '#/';
    return true;
  }

  const accessToken = hashParams.get('access_token');
  const refreshToken = hashParams.get('refresh_token');
  const pkceCode = searchParams.get('code') || hashParams.get('code');
  const tokenHash = searchParams.get('token_hash') || hashParams.get('token_hash');
  const linkType = hashParams.get('type') || searchParams.get('type') || '';
  const isRecovery =
    linkType === 'recovery' ||
    rawUrl.includes('type=recovery') ||
    path.includes('reset-password');
  const isEmailVerification =
    linkType === 'signup' || linkType === 'email' || linkType === 'magiclink';

  if ((accessToken && refreshToken) || pkceCode || (tokenHash && linkType)) {
    let sessionEstablished = false;
    try {
      sessionStorage.setItem('mindflow_auth_hydrating', 'true');
    } catch {}

    try {
      if (accessToken && refreshToken) {
        const { data: setData, error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (error) console.error('[Bootstrap] Deep-link setSession error:', error);
        else sessionEstablished = Boolean(setData?.session);
      } else if (pkceCode && typeof (supabase.auth as any).exchangeCodeForSession === 'function') {
        const { data: exData, error } = await (supabase.auth as any).exchangeCodeForSession(pkceCode);
        if (error) console.error('[Bootstrap] Deep-link PKCE exchange error:', error);
        else sessionEstablished = Boolean(exData?.session);
      } else if (tokenHash && linkType && typeof (supabase.auth as any).verifyOtp === 'function') {
        const { data: otpData, error } = await (supabase.auth as any).verifyOtp({
          token_hash: tokenHash,
          type: linkType,
        });
        if (error) console.error('[Bootstrap] Deep-link verifyOtp error:', error);
        else sessionEstablished = Boolean(otpData?.session);
      }
    } catch (err) {
      console.error('[Bootstrap] Deep-link auth hydration exception:', err);
    } finally {
      try {
        sessionStorage.removeItem('mindflow_auth_hydrating');
      } catch {}
    }

    if (sessionEstablished && isEmailVerification) {
      try {
        sessionStorage.setItem('mindflow_email_verified_notice', 'true');
      } catch {}
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const channel = new BroadcastChannel('mindflow-auth-sync');
          channel.postMessage({ type: 'AUTH_CONFIRMED' });
          channel.close();
        }
      } catch {}
    }

    if (isGoogleLinkPending) {
      try {
        sessionStorage.removeItem('mindflow_google_link_pending');
        sessionStorage.setItem(
          'mindflow_google_link_result',
          JSON.stringify({ ok: sessionEstablished })
        );
      } catch {}
    }

    window.location.hash = isRecovery
      ? '#/reset-password'
      : isGoogleLinkPending
      ? '#/settings'
      : '#/';
    return true;
  }

  if (path) {
    window.location.hash = '#/' + path;
    return true;
  }

  return false;
};

export const useAppBootstrap = (): BootstrapState => {
  const [state, setState] = useState<BootstrapState>({
    stage: 'BOOTSTRAPPING',
    error: null,
    isReady: false
  });

  useEffect(() => {
    // Listen for warm native Android deep links (OAuth, Email Verification, Password Reset, Share)
    const appUrlListener = CapacitorApp.addListener('appUrlOpen', data => {
        void handleNativeDeepLinkUrl(data?.url);
    });
    let isMounted = true;

    const bootstrap = async () => {
      try {
        if (!isMounted) return;

        // Inspect cold-start native launch URL (e.g., tapping Gmail verification/recovery link while app was closed)
        if (typeof (CapacitorApp as any).getLaunchUrl === 'function') {
          try {
            const launchUrlData = await CapacitorApp.getLaunchUrl();
            if (launchUrlData?.url) {
              await handleNativeDeepLinkUrl(launchUrlData.url);
            }
          } catch {
            // Safe ignore on web or when no launch URL is present
          }
        }

        // --- INSTRUMENTATION FOR OAUTH DEBUGGING (SENSITIVE TOKENS REDACTED) ---
        const isSensitiveHash = window.location.hash && window.location.hash.includes('access_token=');
        console.log('[Bootstrap] Window Location:', isSensitiveHash ? window.location.origin + window.location.pathname + '#[OAUTH_TOKENS_REDACTED]' : window.location.href);
        console.log('[Bootstrap] Hash:', isSensitiveHash ? '#[OAUTH_TOKENS_REDACTED]' : window.location.hash);
        console.log('[Bootstrap] Search:', window.location.search);

        // OAuth / Email Confirmation / Recovery Hash & Query Interception for HashRouter
        const currentHash = window.location.hash;
        const currentSearch = window.location.search;
        const searchParams = new URLSearchParams(currentSearch);
        const pkceCode = searchParams.get('code');
        const tokenHash = searchParams.get('token_hash');
        const queryType = searchParams.get('type');
        const hashParams = extractAuthHashParams(currentHash);
        const redirectErrorDesc =
          searchParams.get('error_description') ||
          hashParams.get('error_description') ||
          searchParams.get('error') ||
          hashParams.get('error');

        let isGoogleLinkPendingWeb = false;
        try {
          isGoogleLinkPendingWeb = sessionStorage.getItem('mindflow_google_link_pending') === 'true';
        } catch {}

        if (redirectErrorDesc) {
          try {
            if (isGoogleLinkPendingWeb) {
              sessionStorage.removeItem('mindflow_google_link_pending');
              sessionStorage.setItem(
                'mindflow_google_link_result',
                JSON.stringify({ ok: false, error: redirectErrorDesc })
              );
            } else {
              sessionStorage.setItem('mindflow_auth_redirect_error', redirectErrorDesc);
            }
          } catch {}
          window.history.replaceState(
            null,
            '',
            window.location.pathname + (isGoogleLinkPendingWeb ? '#/settings' : '#/')
          );
        } else if ((currentHash && currentHash.includes('access_token=')) || pkceCode || tokenHash) {
          try {
            sessionStorage.setItem('mindflow_auth_hydrating', 'true');
          } catch {}
          console.log('[Bootstrap] Detected auth redirect payload. Delaying router to let Supabase process it.');

          const accessToken = hashParams.get('access_token');
          const refreshToken = hashParams.get('refresh_token');
          const linkType = hashParams.get('type') || queryType || '';
          const isRecovery = linkType === 'recovery' || currentHash.includes('type=recovery') || currentHash.includes('reset-password');
          const isEmailVerification = linkType === 'signup' || linkType === 'email' || linkType === 'magiclink';

          // Immediately sanitize address bar to protect against live streaming / shoulder-surfing leaks
          sessionStorage.setItem('mindflow_booted', 'true');
          const sanitizedTargetHash = isRecovery
            ? '#/reset-password'
            : isGoogleLinkPendingWeb
            ? '#/settings'
            : '#/';
          window.history.replaceState(null, '', window.location.pathname + sanitizedTargetHash);
          console.log('[Bootstrap] Sanitized URL address bar immediately prior to session initialization.');

          let sessionEstablished = false;
          try {
            if (accessToken && refreshToken) {
              console.log('[Bootstrap] Manually setting Supabase session from HashRouter URL parameters.');
              const { data: setData, error } = await supabase.auth.setSession({
                access_token: accessToken,
                refresh_token: refreshToken
              });
              if (error) console.error('[Bootstrap] Manual setSession error:', error);
              else {
                sessionEstablished = Boolean(setData?.session);
                console.log('[Bootstrap] Manual setSession success.');
              }
            } else if (pkceCode && typeof (supabase.auth as any).exchangeCodeForSession === 'function') {
              console.log('[Bootstrap] Exchanging PKCE code for Supabase session.');
              const { data: exData, error } = await (supabase.auth as any).exchangeCodeForSession(pkceCode);
              if (error) console.error('[Bootstrap] PKCE exchangeCodeForSession error:', error);
              else sessionEstablished = Boolean(exData?.session);
            } else if (tokenHash && queryType && typeof (supabase.auth as any).verifyOtp === 'function') {
              console.log('[Bootstrap] Verifying token_hash OTP for Supabase session.');
              const { data: otpData, error } = await (supabase.auth as any).verifyOtp({
                token_hash: tokenHash,
                type: queryType,
              });
              if (error) console.error('[Bootstrap] verifyOtp error:', error);
              else sessionEstablished = Boolean(otpData?.session);
            } else {
              console.log('[Bootstrap] Calling getSession to let Supabase process remaining auth state.');
              const { data: sessData } = await supabase.auth.getSession();
              sessionEstablished = Boolean(sessData?.session);
            }
          } finally {
            try {
              sessionStorage.removeItem('mindflow_auth_hydrating');
            } catch {}
          }

          if (sessionEstablished && isEmailVerification) {
            try {
              sessionStorage.setItem('mindflow_email_verified_notice', 'true');
            } catch {}
            try {
              if (typeof BroadcastChannel !== 'undefined') {
                const channel = new BroadcastChannel('mindflow-auth-sync');
                channel.postMessage({ type: 'AUTH_CONFIRMED' });
                channel.close();
              }
            } catch {}
          }

          if (isGoogleLinkPendingWeb) {
            try {
              sessionStorage.removeItem('mindflow_google_link_pending');
              sessionStorage.setItem(
                'mindflow_google_link_result',
                JSON.stringify({ ok: sessionEstablished })
              );
            } catch {}
          }

          console.log('[Bootstrap] Supabase processed auth redirect.');
        }
        // ------------------------------------------

        console.log('[Bootstrap] Finished preliminary steps (hash interception).');
        // 1. Load Config & Feature Flags
        // (Placeholder for fetching remote config via RPC/Supabase)

        // 2. Initialize Supabase & Restore Session
        let hasActiveSession = false;
        try {
          console.log('[Bootstrap] Initializing Supabase & Restoring Session...');
          const { data: { session }, error } = await supabase.auth.getSession();
          if (error) {
              console.error('[Bootstrap] Supabase getSession error:', error);
          } else {
              hasActiveSession = !!session;
              console.log('[Bootstrap] Supabase getSession success. Has session?', !!session);
          }
        } catch (authErr) {
          console.error('[Bootstrap] Auth session restore failed, continuing for potential offline/guest logic:', authErr);
        }

        // 3. Initialize IndexedDB
        // Ensure DB is accessible
        try {
           // We perform a benign query to awake IDB
           // e.g. await db.getConfig()
        } catch (idbErr) {
           console.warn("IDB init warning, proceeding anyway:", idbErr);
        }

        // 4. Hydrate Zustand Stores & Theme
        // Zustand persist handles hydration automatically,
        // but we ensure basic availability here if needed.

        // 5. Initialize Services / AI
        // (Placeholder for preparing Web Workers if needed)

        // 6. Check App Version & Maintenance
        // (Placeholder for future maintenance screen logic)
        // const isMaintenance = false;
        // if (isMaintenance) {
        //    setState({ stage: 'MAINTENANCE', error: null, isReady: false });
        //    return;
        // }

        if (!isMounted) return;
        setState({ stage: 'READY', error: null, isReady: true });

        // Emit telemetry for app startup
        telemetry.emit('app_opened', {
          is_authenticated: hasActiveSession,
        });

      } catch (err: any) {
        console.error('[Bootstrap] Fatal error:', err);
        if (isMounted) {
          // Check if offline to potentially fall back to OFFLINE_INITIALIZATION
          if (!navigator.onLine) {
            setState({ stage: 'OFFLINE_INITIALIZATION', error: err, isReady: true });
          } else {
            setState({ stage: 'FAILED', error: err, isReady: false });
          }
        }
      }
    };

    bootstrap();

    return () => {
      appUrlListener.then(l => l.remove());
      isMounted = false;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return state;
};
