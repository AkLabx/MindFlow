import React, { useState, useEffect, useRef, useId } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  classifyNativeGoogleAuthError,
  consumePendingNativeGoogleIdToken,
  getMindFlowGoogleAuthPlugin,
  signInWithNativeGoogle,
} from '../services/nativeGoogleAuthService';

import { supabase } from '../../../lib/supabase';
import { BrandLogo, BrandSpinner } from '@/components/brand';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { triggerHaptic } from '@/lib/haptics';
import { useNotificationStore } from '@/stores/useNotificationStore';
import {
  ArrowLeft,
  AlertCircle,
  AtSign,
  Eye,
  EyeOff,
  CheckCircle2,
  Info,
  Loader2,
  Mail,
  RefreshCw,
  Clock,
  KeyRound,
  Lock,
  User,
  ChevronRight,
} from 'lucide-react';
import { AuthHeroShowcase } from './AuthHeroShowcase';
import { AuthLegalModal } from './AuthLegalModal';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';
import { EmailOtpInput, OTP_LENGTH, sanitizeOtpCode } from './EmailOtpInput';
import { CURRENT_AGE_ATTESTATION, CURRENT_TERMS_VERSION } from '@/constants/legal';
import { DB_RPCS } from '@/config/dbTables';
import { telemetry } from '@/lib/telemetry/telemetryService';
import { buildAuthRedirectUrl } from '../utils/authRedirect';
import { formatAuthError, validatePasswordPolicy } from '../utils/authErrorMapper';
import {
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  type UsernameAvailabilityStatus,
  checkUsernameAvailability,
  isLikelyEmailIdentifier,
  isSyntheticPlaceholderEmail,
  maskEmailAddress,
  normalizeUsernameInput,
  validateUsernameFormat,
} from '../utils/usernameUtils';

export interface AuthPageProps {
  onBack?: () => void;
  initialMode?: 'signin' | 'signup';
}

type AuthView =
  | 'signin-email'
  | 'signin-choose'
  | 'signin-password'
  | 'signin-otp'
  | 'signin-recovery'
  | 'signup'
  | 'verify-email';

interface RateLimitState {
  attempts: number;
  lockedUntil: number | null;
}

const RATE_LIMIT_KEY = 'mindflow_auth_rate_limit';
const MAX_ATTEMPTS = 5;
const LOCKOUT_SECONDS = 30;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const getStoredRateLimit = (): RateLimitState => {
  try {
    const raw = localStorage.getItem(RATE_LIMIT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.lockedUntil && Date.now() < parsed.lockedUntil) {
        return parsed;
      }
    }
  } catch {
    // fallback
  }
  return { attempts: 0, lockedUntil: null };
};

const recordFailedAttempt = (): RateLimitState => {
  const current = getStoredRateLimit();
  const attempts = current.attempts + 1;
  const lockedUntil = attempts >= MAX_ATTEMPTS ? Date.now() + LOCKOUT_SECONDS * 1000 : null;
  const updated = { attempts: lockedUntil ? 0 : attempts, lockedUntil };
  try {
    localStorage.setItem(RATE_LIMIT_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota
  }
  return updated;
};

const clearRateLimit = () => {
  try {
    localStorage.removeItem(RATE_LIMIT_KEY);
  } catch {
    // ignore
  }
};

interface ResolvedLoginIdentity {
  mode: 'email' | 'username';
  resolvedEmail: string;
  username: string | null;
  maskedEmail: string | null;
  hasPassword: boolean;
  hasGoogle: boolean;
  hasRealEmail: boolean;
}

interface ReadOnlyEmailFieldProps {
  email: string;
  mode?: 'email' | 'username';
  maskedHint?: string | null;
  onChangeEmail: () => void;
  changeLabel?: string;
}

/**
 * Displays the user's entered email or resolved @username as a clean, properly labeled
 * read-only input box with leading icon, optional masked inbox hint, and accessible Change action.
 */
const ReadOnlyEmailField: React.FC<ReadOnlyEmailFieldProps> = ({
  email,
  mode = 'email',
  maskedHint,
  onChangeEmail,
  changeLabel = 'Change',
}) => {
  const fieldId = useId();
  const isUsernameMode = mode === 'username';
  const displayValue = isUsernameMode
    ? `@${email.replace(/^@+/, '')}`
    : email;

  return (
    <div>
      <label
        htmlFor={fieldId}
        className="block text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
      >
        {isUsernameMode ? 'Username' : 'Email Address'}
      </label>
      <div
        data-testid="auth-locked-email-field"
        className="flex items-center min-h-[48px] bg-slate-50 dark:bg-slate-800/75 border border-slate-200 dark:border-slate-700 rounded-xl shadow-sm transition-colors"
      >
        {isUsernameMode ? (
          <AtSign
            className="w-4 h-4 text-indigo-500 dark:text-indigo-400 shrink-0 ml-3.5"
            aria-hidden="true"
          />
        ) : (
          <Mail
            className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 ml-3.5"
            aria-hidden="true"
          />
        )}
        <input
          id={fieldId}
          type={isUsernameMode ? 'text' : 'email'}
          value={displayValue}
          readOnly
          aria-readonly="true"
          tabIndex={-1}
          className="select-text w-full min-w-0 bg-transparent px-3 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 truncate focus:outline-none cursor-default"
        />
        <button
          type="button"
          data-testid="auth-change-email-btn"
          onClick={onChangeEmail}
          className="min-h-[44px] px-3.5 mr-0.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/50 rounded-lg active:scale-95 transition-all shrink-0"
        >
          {changeLabel}
        </button>
      </div>
      {isUsernameMode && maskedHint && (
        <p
          data-testid="auth-masked-email-hint"
          className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 px-0.5"
        >
          <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
          <span>
            Linked email: <strong className="font-semibold text-slate-700 dark:text-slate-200">{maskedHint}</strong>
          </span>
        </p>
      )}
    </div>
  );
};

const GoogleIcon: React.FC = () => (
  <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <path d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12s5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24s8.955,20,20,20s20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z" fill="#FFC107" />
    <path d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z" fill="#FF3D00" />
    <path d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36c-5.222,0-9.657-3.356-11.303-7.962l-6.571,4.819C9.656,39.663,16.318,44,24,44z" fill="#4CAF50" />
    <path d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.574l6.19,5.238C41.38,34.464,44,29.561,44,24C44,22.659,43.862,21.35,43.611,20.083z" fill="#1976D2" />
  </svg>
);

export const AuthPage: React.FC<AuthPageProps> = ({ initialMode = 'signin' }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const shouldReduceMotion = useReducedMotion();
  const showToast = useNotificationStore((state) => state.showToast);

  // Clean linear screen state machine (zero parallel tab bars)
  const [view, setView] = useState<AuthView>(() => {
    if (location.pathname.includes('/signup') || initialMode === 'signup') return 'signup';
    return 'signin-email';
  });
  const [direction, setDirection] = useState<1 | -1>(1);

  // Form State
  const initialEmailValue = (location.state as any)?.email || '';
  const [identifier, setIdentifier] = useState(initialEmailValue);
  const [email, setEmail] = useState(initialEmailValue);
  const [signupUsername, setSignupUsername] = useState('');
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState<UsernameAvailabilityStatus>('idle');
  const [usernameStatusMessage, setUsernameStatusMessage] = useState<string | null>(null);
  const [loginIdentity, setLoginIdentity] = useState<ResolvedLoginIdentity | null>(null);
  const [isResolvingIdentifier, setIsResolvingIdentifier] = useState(false);
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [agreedToTerms, setAgreedToTerms] = useState(false);

  // Email OTP State (Signup, Passwordless Sign-In, Recovery)
  const [otpCode, setOtpCode] = useState('');
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [isSendingSignInOtp, setIsSendingSignInOtp] = useState(false);
  const [signInOtpSent, setSignInOtpSent] = useState(false);
  const [signInOtpCooldown, setSignInOtpCooldown] = useState(0);
  const [signInOtpUnregistered, setSignInOtpUnregistered] = useState(false);
  const [recoveryOtpCode, setRecoveryOtpCode] = useState('');
  const [isVerifyingRecoveryOtp, setIsVerifyingRecoveryOtp] = useState(false);
  const [isSendingRecovery, setIsSendingRecovery] = useState(false);

  // Status & Feedback States
  const [error, setError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [isEmailLoading, setIsEmailLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isResendingConfirmation, setIsResendingConfirmation] = useState(false);
  const [existingAccountNotice, setExistingAccountNotice] = useState(false);
  const [passwordFailedRecovery, setPasswordFailedRecovery] = useState(false);
  const [signupWithoutEmail, setSignupWithoutEmail] = useState(false);
  const [signupRecoveryOptions, setSignupRecoveryOptions] = useState<{
    canRetry: boolean;
    suggestGoogleFallback: boolean;
  } | null>(null);
  const [isCheckingVerification, setIsCheckingVerification] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [forgotPasswordCooldown, setForgotPasswordCooldown] = useState(0);

  // Rate Limiting State
  const [lockoutRemaining, setLockoutRemaining] = useState<number>(0);

  // Legal In-App Modal State
  const [legalModalType, setLegalModalType] = useState<'terms' | 'privacy' | null>(null);

  // Refs for programmatic focus & in-flight mutexes
  const emailInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const signupPasswordInputRef = useRef<HTMLInputElement>(null);
  const fullNameInputRef = useRef<HTMLInputElement>(null);
  const signupUsernameInputRef = useRef<HTMLInputElement>(null);
  const signupEmailInputRef = useRef<HTMLInputElement>(null);
  const isCheckingVerificationRef = useRef(false);
  const isSubmittingSignUpRef = useRef(false);
  const isSendingSignInOtpRef = useRef(false);
  const otpSentForEmailRef = useRef<string>('');
  const usernameCheckSeqRef = useRef(0);

  // Active Supabase auth email (strictly volatile in memory — never rendered in UI during username mode)
  const activeAuthEmail = (loginIdentity?.resolvedEmail || email).trim().toLowerCase();
  const isUsernameSignIn = loginIdentity?.mode === 'username' && Boolean(loginIdentity.username);
  const displayContact = isUsernameSignIn
    ? loginIdentity?.maskedEmail || `@${loginIdentity?.username}`
    : activeAuthEmail;
  const displayAccountSummary =
    isUsernameSignIn && loginIdentity?.maskedEmail
      ? `@${loginIdentity.username} (${loginIdentity.maskedEmail})`
      : displayContact;

  // Debounced live username availability check on Create Account
  useEffect(() => {
    if (view !== 'signup') return;

    const clean = normalizeUsernameInput(signupUsername);
    if (!clean) {
      usernameCheckSeqRef.current += 1;
      setUsernameStatus('idle');
      setUsernameStatusMessage(null);
      return;
    }

    const formatCheck = validateUsernameFormat(clean);
    if (!formatCheck.valid) {
      usernameCheckSeqRef.current += 1;
      // Avoid premature length error while user is still typing first 1-2 valid chars unless blurred
      if (formatCheck.reason === 'too_short' && !usernameTouched) {
        setUsernameStatus('idle');
        setUsernameStatusMessage(null);
        return;
      }
      setUsernameStatus(formatCheck.reason === 'reserved' ? 'reserved' : 'invalid');
      setUsernameStatusMessage(formatCheck.message);
      return;
    }

    const controller = new AbortController();
    const seq = ++usernameCheckSeqRef.current;
    setUsernameStatus('checking');
    setUsernameStatusMessage('Checking availability...');

    const timer = window.setTimeout(async () => {
      const result = await checkUsernameAvailability(clean, {
        signal: controller.signal,
        unavailableFallbackMessage: 'Could not check availability right now.',
      });
      if (controller.signal.aborted || seq !== usernameCheckSeqRef.current) return;
      setUsernameStatus(result.status === 'current' ? 'available' : result.status);
      setUsernameStatusMessage(result.message);
    }, 350);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [signupUsername, usernameTouched, view]);

  const clearTransientFeedback = () => {
    setError(null);
    setSuccessNotice(null);
    setExistingAccountNotice(false);
    setPasswordFailedRecovery(false);
    setSignupRecoveryOptions(null);
    setSignInOtpUnregistered(false);
  };

  const transitionToView = (nextView: AuthView, nextDir: 1 | -1) => {
    setDirection(nextDir);
    setView(nextView);
    clearTransientFeedback();
  };

  // Surface any expired/invalid email redirect errors captured by useAppBootstrap
  useEffect(() => {
    try {
      const redirectErr = sessionStorage.getItem('mindflow_auth_redirect_error');
      if (redirectErr) {
        sessionStorage.removeItem('mindflow_auth_redirect_error');
        setError(
          redirectErr.toLowerCase().includes('expired')
            ? 'Your verification or reset link has expired. Please sign in or request a fresh link.'
            : redirectErr
        );
      }
    } catch {}
  }, []);

  // Check rate limit timer
  useEffect(() => {
    const checkLockout = () => {
      const stored = getStoredRateLimit();
      if (stored.lockedUntil && stored.lockedUntil > Date.now()) {
        const remaining = Math.ceil((stored.lockedUntil - Date.now()) / 1000);
        setLockoutRemaining(remaining);
      } else {
        setLockoutRemaining(0);
      }
    };

    checkLockout();
    const interval = setInterval(checkLockout, 1000);
    return () => clearInterval(interval);
  }, []);

  // Cooldown countdowns
  useEffect(() => {
    if (forgotPasswordCooldown <= 0) return;
    const timer = setTimeout(() => setForgotPasswordCooldown((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [forgotPasswordCooldown]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => setResendCooldown((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (signInOtpCooldown <= 0) return;
    const timer = setTimeout(() => setSignInOtpCooldown((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [signInOtpCooldown]);

  // Programmatic focus transitions across linear steps (MWG multi-page forms).
  // On Android APK & coarse-pointer touch screens, skip auto-focus on Screen 1 ('signin-email')
  // so the soft keyboard does not cover "Continue with Google" and "Create Account" on launch.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (view === 'signin-email') {
        const isCoarseMobileInput =
          Capacitor.isNativePlatform() ||
          Boolean(typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)')?.matches);
        if (!isCoarseMobileInput) {
          emailInputRef.current?.focus();
        }
      } else if (view === 'signin-password') {
        passwordInputRef.current?.focus();
      } else if (view === 'signup') {
        fullNameInputRef.current?.focus();
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [view]);

  // Recover seamlessly if Android recreated MainActivity while Google's SignInHubActivity sheet was open
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let cancelled = false;
    let pluginListenerHandle: { remove: () => Promise<void> } | null = null;

    const completePendingNativeToken = async (idToken: string | null | undefined) => {
      const cleanToken = String(idToken || '').trim();
      if (!cleanToken || cancelled) return;
      setIsGoogleLoading(true);
      setError(null);
      try {
        const { error: sError } = await supabase.auth.signInWithIdToken({
          provider: 'google',
          token: cleanToken,
        });
        if (sError) throw sError;
        triggerHaptic('success');
        telemetry.emit('auth_login_succeeded', { provider: 'google' });
      } catch (err: any) {
        if (!cancelled) {
          setError(err?.message || 'Google sign-in was interrupted. Please tap Continue with Google to retry.');
          triggerHaptic('error');
        }
      } finally {
        if (!cancelled) {
          setIsGoogleLoading(false);
        }
      }
    };

    void consumePendingNativeGoogleIdToken().then((pendingToken) => {
      if (pendingToken) {
        void completePendingNativeToken(pendingToken);
      }
    });

    const plugin = getMindFlowGoogleAuthPlugin();
    if (typeof plugin.addListener === 'function') {
      plugin
        .addListener('pendingGoogleSignInReady', (payload) => {
          void completePendingNativeToken(payload?.idToken || payload?.authentication?.idToken);
        })
        .then((handle) => {
          pluginListenerHandle = handle;
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
      void pluginListenerHandle?.remove().catch(() => {});
    };
  }, []);

  // Deterministic hierarchical back target (DEC-0002)
  const handleLogicalBack = () => {
    triggerHaptic('light');
    switch (view) {
      case 'signin-password':
      case 'signin-otp':
      case 'signin-recovery':
        setOtpCode('');
        setRecoveryOtpCode('');
        transitionToView('signin-choose', -1);
        return;
      case 'signin-choose':
        transitionToView('signin-email', -1);
        return;
      case 'signup':
        setPassword('');
        setConfirmPassword('');
        transitionToView('signin-email', -1);
        return;
      case 'verify-email':
        setOtpCode('');
        transitionToView('signup', -1);
        return;
      default:
        return;
    }
  };

  // Escape (Web) & Android Hardware Back navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (legalModalType) {
          triggerHaptic('light');
          setLegalModalType(null);
          return;
        }
        if (view !== 'signin-email') {
          e.preventDefault();
          handleLogicalBack();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [view, legalModalType]);

  // Capacitor Android Hardware & Gesture Back Button Listener
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let listenerHandle: any = null;
    const registerBackHandler = async () => {
      listenerHandle = await App.addListener('backButton', () => {
        if (legalModalType) {
          triggerHaptic('light');
          setLegalModalType(null);
          return;
        }
        if (view !== 'signin-email') {
          handleLogicalBack();
          return;
        }
        App.minimizeApp();
      });
    };

    registerBackHandler();

    return () => {
      if (listenerHandle?.remove) {
        listenerHandle.remove();
      }
    };
  }, [view, legalModalType]);

  const handleEditEmail = () => {
    triggerHaptic('light');
    setLoginIdentity(null);
    setOtpCode('');
    setRecoveryOtpCode('');
    setPassword('');
    transitionToView('signin-email', -1);
  };

  const handleOpenSignUp = () => {
    triggerHaptic('light');
    setLoginIdentity(null);
    setPassword('');
    setConfirmPassword('');
    setOtpCode('');
    setRecoveryOtpCode('');
    const rawId = identifier.trim();
    if (rawId) {
      if (isLikelyEmailIdentifier(rawId)) {
        setEmail(rawId.toLowerCase());
      } else {
        const cleanHandle = normalizeUsernameInput(rawId, { stripLeadingAt: true });
        if (cleanHandle && !signupUsername) {
          setSignupUsername(cleanHandle);
        }
      }
    }
    transitionToView('signup', 1);
  };

  const handleOpenSignIn = () => {
    triggerHaptic('light');
    setPassword('');
    setConfirmPassword('');
    setOtpCode('');
    setRecoveryOtpCode('');
    const trimmed = email.trim().toLowerCase();
    if (trimmed && EMAIL_REGEX.test(trimmed)) {
      setEmail(trimmed);
      setIdentifier(trimmed);
      setLoginIdentity({
        mode: 'email',
        resolvedEmail: trimmed,
        username: null,
        maskedEmail: null,
        hasPassword: true,
        hasGoogle: false,
        hasRealEmail: !isSyntheticPlaceholderEmail(trimmed),
      });
      transitionToView('signin-choose', -1);
    } else {
      setLoginIdentity(null);
      transitionToView('signin-email', -1);
    }
  };

  /**
   * Step 1 Submit (Sign In): Accept Email or @Username and advance to stacked method chooser.
   * Email inputs advance directly (zero email enumeration). Username inputs resolve via
   * `resolve_login_identifier` RPC into volatile state (`resolvedEmail` never exposed in UI).
   */
  const handleContinueEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    clearTransientFeedback();

    const raw = identifier.trim();
    if (!raw) {
      triggerHaptic('error');
      setError('Please enter your email address or username.');
      emailInputRef.current?.focus();
      return;
    }

    // Path A: Email address input (neutral direct transition — prevents email enumeration)
    if (isLikelyEmailIdentifier(raw)) {
      const cleanEmail = raw.toLowerCase();
      if (!EMAIL_REGEX.test(cleanEmail)) {
        triggerHaptic('error');
        setError('Please enter a valid email address.');
        emailInputRef.current?.focus();
        return;
      }

      if (otpSentForEmailRef.current && otpSentForEmailRef.current !== cleanEmail) {
        setSignInOtpSent(false);
        setSignInOtpCooldown(0);
        setForgotPasswordCooldown(0);
        setOtpCode('');
        setRecoveryOtpCode('');
        otpSentForEmailRef.current = '';
      }

      triggerHaptic('light');
      setEmail(cleanEmail);
      setIdentifier(cleanEmail);
      setLoginIdentity({
        mode: 'email',
        resolvedEmail: cleanEmail,
        username: null,
        maskedEmail: null,
        hasPassword: true,
        hasGoogle: false,
        hasRealEmail: !isSyntheticPlaceholderEmail(cleanEmail),
      });
      transitionToView('signin-choose', 1);
      return;
    }

    // Path B: Username input (optional leading '@')
    const handle = normalizeUsernameInput(raw, { stripLeadingAt: true });
    const formatCheck = validateUsernameFormat(handle);
    if (!formatCheck.valid && formatCheck.reason !== 'reserved') {
      triggerHaptic('error');
      setError(
        'Please enter a valid email address or username (3–24 chars: lowercase letters, numbers, _, .).'
      );
      emailInputRef.current?.focus();
      return;
    }

    setIsResolvingIdentifier(true);
    try {
      const { data, error: rpcError } = await supabase.rpc(DB_RPCS.RESOLVE_LOGIN_IDENTIFIER, {
        p_identifier: raw,
      });

      if (rpcError) throw rpcError;

      const resolved = data as {
        found?: boolean;
        username?: string | null;
        masked_email?: string | null;
        resolved_email?: string | null;
        has_password?: boolean;
        has_google?: boolean;
        has_real_email?: boolean;
      } | null;

      if (!resolved?.found || !resolved.resolved_email) {
        triggerHaptic('error');
        setLoginIdentity(null);
        setError(
          `No MindFlow account found for "@${handle}". Check the spelling or sign in with your email address.`
        );
        emailInputRef.current?.focus();
        return;
      }

      const resolvedEmail = String(resolved.resolved_email).trim().toLowerCase();
      const canonicalHandle = resolved.username || handle;
      const hasRealEmail =
        resolved.has_real_email !== undefined
          ? Boolean(resolved.has_real_email) && !isSyntheticPlaceholderEmail(resolvedEmail)
          : !isSyntheticPlaceholderEmail(resolvedEmail);
      const masked = hasRealEmail
        ? resolved.masked_email || maskEmailAddress(resolvedEmail)
        : null;

      if (otpSentForEmailRef.current && otpSentForEmailRef.current !== resolvedEmail) {
        setSignInOtpSent(false);
        setSignInOtpCooldown(0);
        setForgotPasswordCooldown(0);
        setOtpCode('');
        setRecoveryOtpCode('');
        otpSentForEmailRef.current = '';
      }

      triggerHaptic('light');
      setLoginIdentity({
        mode: 'username',
        resolvedEmail,
        username: canonicalHandle,
        maskedEmail: masked,
        hasPassword: Boolean(resolved.has_password),
        hasGoogle: Boolean(resolved.has_google),
        hasRealEmail,
      });
      transitionToView('signin-choose', 1);
    } catch (err: any) {
      setLoginIdentity(null);
      setError(formatAuthError(err, 'signin').message);
      triggerHaptic('error');
    } finally {
      setIsResolvingIdentifier(false);
    }
  };

  /**
   * Sign In with Password Submit
   */
  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessNotice(null);

    if (lockoutRemaining > 0) {
      setError(`Too many failed attempts. Please wait ${lockoutRemaining}s before trying again.`);
      return;
    }

    if (!password) {
      setError('Password is required.');
      passwordInputRef.current?.focus();
      return;
    }

    if (!activeAuthEmail) {
      transitionToView('signin-email', -1);
      return;
    }

    setIsEmailLoading(true);

    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: activeAuthEmail,
        password,
      });

      if (signInError) {
        const updated = recordFailedAttempt();
        if (updated.lockedUntil) {
          setLockoutRemaining(LOCKOUT_SECONDS);
          throw new Error(`Account temporarily locked for ${LOCKOUT_SECONDS}s due to repeated failed attempts.`);
        }

        if (signInError.message === 'Invalid login credentials') {
          setPasswordFailedRecovery(true);
          if (isUsernameSignIn && loginIdentity && !loginIdentity.hasPassword) {
            throw new Error(
              'This account was created with Google and has no password yet. Use Login with Email OTP or Continue with Google, then link a password in Edit Profile.'
            );
          }
          if (isUsernameSignIn && loginIdentity && !loginIdentity.hasRealEmail) {
            throw new Error(
              'Incorrect password for this username. Please check your password and try again.'
            );
          }
          throw new Error(
            isUsernameSignIn
              ? 'Invalid username or password. If you signed up with Google, try Continue with Google or Login with Email OTP.'
              : 'Invalid email or password. If you created this account with Google, try Continue with Google or Login with Email OTP.'
          );
        }
        if (signInError.message?.toLowerCase().includes('email not confirmed')) {
          throw new Error('Email not confirmed. Please verify your inbox or click Resend below.');
        }
        throw signInError;
      }

      if (data?.session) {
        clearRateLimit();
        telemetry.emit('auth_login_succeeded', { provider: 'email' });
        triggerHaptic('success');
      } else {
        throw new Error('Unable to establish session. Please verify your email.');
      }
    } catch (err: any) {
      const formatted = formatAuthError(err, 'signin');
      setError(formatted.message);
      triggerHaptic('error');
    } finally {
      setIsEmailLoading(false);
    }
  };

  /**
   * Mutex-guarded Email + Username + Password Account Creation (single vertical Create Account form)
   */
  const executeSignUp = async () => {
    if (isSubmittingSignUpRef.current) return;

    setError(null);
    setSuccessNotice(null);
    setExistingAccountNotice(false);
    setSignupRecoveryOptions(null);

    const cleanName = fullName.trim();
    if (!cleanName) {
      setError('Please enter your full name.');
      fullNameInputRef.current?.focus();
      return;
    }

    setUsernameTouched(true);
    const usernameCheck = validateUsernameFormat(signupUsername);
    if (!usernameCheck.valid) {
      setUsernameStatus(usernameCheck.reason === 'reserved' ? 'reserved' : 'invalid');
      setUsernameStatusMessage(usernameCheck.message);
      setError(usernameCheck.message || 'Please choose a valid username.');
      signupUsernameInputRef.current?.focus();
      return;
    }
    const cleanUsername = usernameCheck.normalized;
    setSignupUsername(cleanUsername);

    if (usernameStatus === 'taken') {
      setError(`@${cleanUsername} is already taken. Please choose another username.`);
      signupUsernameInputRef.current?.focus();
      return;
    }
    if (usernameStatus === 'reserved') {
      setError('This username is reserved. Please choose another.');
      signupUsernameInputRef.current?.focus();
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!signupWithoutEmail) {
      if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
        setError('Please enter a valid email address.');
        signupEmailInputRef.current?.focus();
        return;
      }
      if (isSyntheticPlaceholderEmail(cleanEmail)) {
        setError('Please enter a personal email address you can access.');
        signupEmailInputRef.current?.focus();
        return;
      }
      setEmail(cleanEmail);
    }

    const passwordCheck = validatePasswordPolicy(password);
    if (!passwordCheck.valid) {
      setError(passwordCheck.message || 'Please choose a stronger password.');
      signupPasswordInputRef.current?.focus();
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match. Please re-enter.');
      return;
    }

    if (!agreedToTerms) {
      setError('Please confirm your age and agree to the Terms of Service & Privacy Policy.');
      return;
    }

    isSubmittingSignUpRef.current = true;
    setIsEmailLoading(true);

    try {
      // Authoritative pre-flight uniqueness check if not already confirmed available
      if (usernameStatus !== 'available') {
        const availResult = await checkUsernameAvailability(cleanUsername, {
          unavailableFallbackMessage: 'Could not check availability right now.',
        });
        if (!availResult.available && availResult.status !== 'error') {
          const msg =
            availResult.status === 'taken'
              ? `@${cleanUsername} is already taken. Please choose another username.`
              : availResult.message;
          setUsernameStatus(availResult.status);
          setUsernameStatusMessage(msg);
          setError(msg);
          triggerHaptic('error');
          signupUsernameInputRef.current?.focus();
          return;
        }
      }

      if (signupWithoutEmail) {
        const { data: fnData, error: fnError } = await supabase.functions.invoke(
          'register-username-account',
          {
            body: {
              full_name: cleanName,
              username: cleanUsername,
              password,
              terms_accepted_version: CURRENT_TERMS_VERSION,
              age_confirmed: CURRENT_AGE_ATTESTATION,
            },
          }
        );

        if (fnError || !fnData?.ok || !fnData?.auth_email) {
          let errMessage = fnData?.error || fnError?.message || 'Could not create username account.';
          if (fnError && typeof (fnError as any)?.context?.json === 'function') {
            try {
              const errBody = await (fnError as any).context.json();
              if (errBody?.error) errMessage = String(errBody.error);
            } catch {
              // ignore JSON parse errors
            }
          }
          if (errMessage.toLowerCase().includes('already taken')) {
            setUsernameStatus('taken');
            setUsernameStatusMessage(errMessage);
          }
          throw new Error(errMessage);
        }

        const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
          email: String(fnData.auth_email),
          password,
        });

        if (signInErr || !signInData?.session) {
          throw signInErr || new Error('Account created, but automatic sign-in failed. Please sign in with your username and password.');
        }

        clearRateLimit();
        triggerHaptic('success');
        telemetry.emit('auth_signup_attempted', { provider: 'email' });
        telemetry.emit('auth_login_succeeded', { provider: 'email' });
        setSuccessNotice(`Welcome, @${cleanUsername}! Signing you in...`);
        return;
      }

      const emailRedirectTo = buildAuthRedirectUrl('signup');
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo,
          data: {
            full_name: cleanName,
            display_name: cleanName,
            username: cleanUsername,
            username_confirmed: true,
            terms_accepted_version: CURRENT_TERMS_VERSION,
            terms_accepted_at: new Date().toISOString(),
            age_confirmed: CURRENT_AGE_ATTESTATION,
          },
        },
      });

      if (signUpError) {
        const msg = String(signUpError.message || '').toLowerCase();
        if (msg.includes('already registered') || msg.includes('already exists')) {
          try {
            localStorage.removeItem('mindflow_is_signup');
          } catch {}
          setExistingAccountNotice(true);
          setError('An account with this email already exists. Please sign in or reset your password.');
          triggerHaptic('warning');
          return;
        }
        throw signUpError;
      }

      // Supabase Free Tier obfuscates existing accounts by returning a user with empty identities[]
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        try {
          localStorage.removeItem('mindflow_is_signup');
        } catch {}
        setExistingAccountNotice(true);
        setError('An account with this email already exists. Please sign in with your password, Google, or reset your password.');
        triggerHaptic('warning');
        return;
      }

      if (data?.user) {
        try {
          localStorage.setItem('mindflow_is_signup', 'true');
        } catch {
          // ignore storage quota errors
        }
        triggerHaptic('success');
        telemetry.emit('auth_signup_attempted', { provider: 'email' });
        if (data?.session) {
          clearRateLimit();
          setSuccessNotice('Account created successfully! Signing you in...');
        } else {
          setResendCooldown(60);
          setOtpCode('');
          transitionToView('verify-email', 1);
        }
      }
    } catch (err: any) {
      const formatted = formatAuthError(err, 'signup');
      setError(formatted.message);
      if (formatted.canRetry || formatted.suggestGoogleFallback) {
        setSignupRecoveryOptions({
          canRetry: formatted.canRetry,
          suggestGoogleFallback: formatted.suggestGoogleFallback,
        });
      }
      triggerHaptic('error');
    } finally {
      isSubmittingSignUpRef.current = false;
      setIsEmailLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeSignUp();
  };

  /**
   * Checks whether newly registered email is confirmed (cross-tab session or signInWithPassword)
   * without tripping brute-force lockout on 'Email not confirmed'.
   */
  const checkEmailVerificationStatus = async (source: 'auto' | 'manual' = 'manual') => {
    if (isCheckingVerificationRef.current) return;
    isCheckingVerificationRef.current = true;
    if (source === 'manual') {
      setIsCheckingVerification(true);
      setError(null);
    }

    try {
      if (typeof (supabase.auth as any)?.getSession === 'function') {
        const { data: sessData } = await supabase.auth.getSession();
        if (sessData?.session) {
          clearRateLimit();
          telemetry.emit('auth_login_succeeded', { provider: 'email' });
          triggerHaptic('success');
          return;
        }
      }

      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !password) {
        if (source === 'manual') {
          setError('Please sign in with your email and password after confirming your inbox link.');
        }
        return;
      }

      const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (signInData?.session) {
        clearRateLimit();
        telemetry.emit('auth_login_succeeded', { provider: 'email' });
        triggerHaptic('success');
        showToast({
          title: 'Email Verified!',
          message: 'Your account is confirmed. Welcome to MindFlow!',
          variant: 'success',
        });
        return;
      }

      if (signInErr) {
        const msg = String(signInErr.message || '').toLowerCase();
        if (msg.includes('email not confirmed')) {
          if (source === 'manual') {
            setError(
              `Still waiting for verification. Please click the confirmation link sent to ${cleanEmail}, then tap Continue.`
            );
            triggerHaptic('warning');
          }
          return;
        }
        if (source === 'manual') {
          setError(formatAuthError(signInErr, 'verify').message);
          triggerHaptic('error');
        }
      }
    } catch (err: any) {
      if (source === 'manual') {
        setError(formatAuthError(err, 'verify').message);
      }
    } finally {
      isCheckingVerificationRef.current = false;
      if (source === 'manual') {
        setIsCheckingVerification(false);
      }
    }
  };

  // Automated 3-layer verification watcher on Verify Your Email view
  useEffect(() => {
    if (view !== 'verify-email') return;

    let pollCount = 0;
    const MAX_POLLS = 75;

    const handleVisibilityOrFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        checkEmailVerificationStatus('auto');
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel('mindflow-auth-sync');
        channel.onmessage = (msg) => {
          if (msg?.data?.type === 'AUTH_CONFIRMED') {
            checkEmailVerificationStatus('auto');
          }
        };
      }
    } catch {}

    const intervalId = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      pollCount += 1;
      if (pollCount > MAX_POLLS) {
        clearInterval(intervalId);
        return;
      }
      checkEmailVerificationStatus('auto');
    }, 4000);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      try {
        channel?.close();
      } catch {}
    };
  }, [view, email, password]);

  /**
   * Resend Email Confirmation
   */
  const handleResendConfirmation = async () => {
    if (resendCooldown > 0 && view === 'verify-email') return;
    if (!activeAuthEmail) return;
    setIsResendingConfirmation(true);
    setError(null);
    try {
      const emailRedirectTo = buildAuthRedirectUrl('signup');
      const { error: resendError } = await supabase.auth.resend({
        type: 'signup',
        email: activeAuthEmail,
        options: {
          emailRedirectTo,
        },
      });
      if (resendError) throw resendError;
      setResendCooldown(60);
      showToast({
        title: 'Confirmation Resent',
        message: `A fresh verification link was sent to ${displayContact}.`,
        variant: 'success',
      });
      setSuccessNotice(`Fresh verification code and link sent to ${displayContact}. Check your inbox and spam folder.`);
      triggerHaptic('success');
    } catch (err: any) {
      setError(formatAuthError(err, 'resend').message);
      triggerHaptic('error');
    } finally {
      setIsResendingConfirmation(false);
    }
  };

  /**
   * Forgot Password Handler with Cooldown — transitions into dedicated Recovery screen
   */
  const handleForgotPassword = async (overrideEmail?: string) => {
    if (forgotPasswordCooldown > 0 || isSendingRecovery) {
      if (forgotPasswordCooldown > 0 && view !== 'signin-recovery') {
        transitionToView('signin-recovery', 1);
      }
      return;
    }
    triggerHaptic('light');

    const cleanEmail = (overrideEmail || activeAuthEmail).trim().toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      transitionToView('signin-email', -1);
      return;
    }
    if (isSyntheticPlaceholderEmail(cleanEmail)) {
      setError('Password recovery requires a verified email address. Please sign in with your password.');
      triggerHaptic('warning');
      return;
    }

    setIsSendingRecovery(true);
    setIsEmailLoading(true);
    setError(null);
    try {
      const redirectUrl = buildAuthRedirectUrl('recovery');
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: redirectUrl,
      });

      if (resetError) throw resetError;

      setExistingAccountNotice(false);
      setRecoveryOtpCode('');
      setForgotPasswordCooldown(60);
      transitionToView('signin-recovery', 1);
      setSuccessNotice(`6-digit recovery code and reset link sent to ${displayAccountSummary}.`);
      showToast({
        title: 'Reset Code & Link Sent',
        message: `6-digit recovery code and reset link delivered to ${displayContact}`,
        variant: 'success',
      });
      triggerHaptic('success');
    } catch (err: any) {
      setError(formatAuthError(err, 'recovery').message);
      triggerHaptic('error');
    } finally {
      setIsSendingRecovery(false);
      setIsEmailLoading(false);
    }
  };

  /**
   * Verify 6-Digit Signup OTP (in-app alongside 3-layer link auto-detection)
   */
  const handleVerifySignupOtp = async (rawCode: string) => {
    const code = sanitizeOtpCode(rawCode);
    setError(null);
    setSuccessNotice(null);

    if (code.length !== OTP_LENGTH) {
      triggerHaptic('error');
      setError(`Please enter the complete ${OTP_LENGTH}-digit verification code.`);
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    setIsVerifyingOtp(true);

    try {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: code,
        type: 'signup',
      });

      if (verifyError) {
        const msg = String(verifyError.message || '').toLowerCase();
        if (msg.includes('expired') || msg.includes('invalid') || msg.includes('token')) {
          throw new Error('Invalid or expired verification code. Please check the 6-digit code or tap Resend.');
        }
        throw verifyError;
      }

      if (data?.session || data?.user) {
        clearRateLimit();
        telemetry.emit('auth_login_succeeded', { provider: 'email' });
        triggerHaptic('success');
        showToast({
          title: 'Email Verified!',
          message: 'Your account is confirmed. Welcome to MindFlow!',
          variant: 'success',
        });
      } else {
        throw new Error('Verification succeeded, but no session was returned. Please sign in.');
      }
    } catch (err: any) {
      setError(formatAuthError(err, 'verify').message);
      triggerHaptic('error');
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  /**
   * Send Passwordless Sign-In Email OTP (`shouldCreateUser: false` enforces DPDP consent on Create Account)
   */
  const handleSendSignInOtp = async (navigateOnSuccess = true, overrideEmail?: string) => {
    const cleanEmail = (overrideEmail || activeAuthEmail).trim().toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      transitionToView('signin-email', -1);
      return;
    }
    if (isSyntheticPlaceholderEmail(cleanEmail)) {
      setError('This username-only account does not have a verified email yet. Sign in with your password.');
      triggerHaptic('warning');
      return;
    }

    // If an OTP was already sent for this exact email while cooldown is active, open OTP screen without re-sending
    if (
      navigateOnSuccess &&
      signInOtpSent &&
      otpSentForEmailRef.current === cleanEmail &&
      signInOtpCooldown > 0
    ) {
      transitionToView('signin-otp', 1);
      return;
    }

    if (signInOtpCooldown > 0 || isSendingSignInOtpRef.current) return;

    setError(null);
    setSuccessNotice(null);
    setSignInOtpUnregistered(false);

    if (lockoutRemaining > 0) {
      setError(`Too many failed attempts. Please wait ${lockoutRemaining}s before trying again.`);
      return;
    }

    isSendingSignInOtpRef.current = true;
    setIsSendingSignInOtp(true);
    try {
      const { error: otpError } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: buildAuthRedirectUrl('signup'),
        },
      });

      if (otpError) {
        const msg = String(otpError.message || '').toLowerCase();
        if (
          msg.includes('signups not allowed') ||
          msg.includes('user not found') ||
          msg.includes('not registered') ||
          msg.includes('no user')
        ) {
          setSignInOtpUnregistered(true);
          setError('No MindFlow account found for this email. Please create an account to accept Terms & age consent.');
          triggerHaptic('warning');
          return;
        }
        throw otpError;
      }

      otpSentForEmailRef.current = cleanEmail;
      setSignInOtpSent(true);
      setSignInOtpCooldown(60);
      setOtpCode('');
      if (navigateOnSuccess) {
        transitionToView('signin-otp', 1);
      }
      setSuccessNotice(
        `6-digit sign-in code sent to ${displayAccountSummary}. Check your inbox and spam folder.`
      );
      showToast({
        title: 'Sign-In Code Sent',
        message: `We sent a 6-digit code to ${displayContact}.`,
        variant: 'success',
      });
      triggerHaptic('success');
    } catch (err: any) {
      setError(formatAuthError(err, 'otp').message);
      triggerHaptic('error');
    } finally {
      isSendingSignInOtpRef.current = false;
      setIsSendingSignInOtp(false);
    }
  };

  /**
   * Verify 6-Digit Passwordless Sign-In OTP
   */
  const handleVerifySignInOtp = async (rawCode: string) => {
    const code = sanitizeOtpCode(rawCode);
    setError(null);
    setSuccessNotice(null);

    if (lockoutRemaining > 0) {
      setError(`Too many failed attempts. Please wait ${lockoutRemaining}s before trying again.`);
      return;
    }

    if (code.length !== OTP_LENGTH) {
      triggerHaptic('error');
      setError(`Please enter the complete ${OTP_LENGTH}-digit sign-in code.`);
      return;
    }

    const cleanEmail = activeAuthEmail;
    setIsVerifyingOtp(true);
    try {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: code,
        type: 'email',
      });

      if (verifyError) {
        const updated = recordFailedAttempt();
        if (updated.lockedUntil) {
          setLockoutRemaining(LOCKOUT_SECONDS);
          throw new Error(`Account temporarily locked for ${LOCKOUT_SECONDS}s due to repeated failed attempts.`);
        }
        const msg = String(verifyError.message || '').toLowerCase();
        if (msg.includes('expired') || msg.includes('invalid') || msg.includes('token')) {
          throw new Error('Invalid or expired sign-in code. Please check the 6-digit code or request a fresh one.');
        }
        throw verifyError;
      }

      if (data?.session) {
        clearRateLimit();
        telemetry.emit('auth_login_succeeded', { provider: 'email' });
        triggerHaptic('success');
      } else {
        throw new Error('Unable to establish session. Please request a fresh code.');
      }
    } catch (err: any) {
      setError(formatAuthError(err, 'verify').message);
      triggerHaptic('error');
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  /**
   * Verify 6-Digit Password Recovery OTP and route directly to #/reset-password
   */
  const handleVerifyRecoveryOtp = async (rawCode: string) => {
    const code = sanitizeOtpCode(rawCode);
    setError(null);
    setSuccessNotice(null);

    if (code.length !== OTP_LENGTH) {
      triggerHaptic('error');
      setError(`Please enter the complete ${OTP_LENGTH}-digit recovery code.`);
      return;
    }

    const cleanEmail = activeAuthEmail;
    setIsVerifyingRecoveryOtp(true);

    // Prevent NavigationManager GUEST_ONLY policy from redirecting to /dashboard before /reset-password mounts
    try {
      sessionStorage.setItem('mindflow_recovery_otp_pending', 'true');
    } catch {}

    try {
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: code,
        type: 'recovery',
      });

      if (verifyError) {
        try {
          sessionStorage.removeItem('mindflow_recovery_otp_pending');
        } catch {}
        const msg = String(verifyError.message || '').toLowerCase();
        if (msg.includes('expired') || msg.includes('invalid') || msg.includes('token')) {
          throw new Error('Invalid or expired recovery code. Please check the 6-digit code or request a new reset email.');
        }
        throw verifyError;
      }

      if (data?.session || data?.user) {
        clearRateLimit();
        telemetry.emit('auth_login_succeeded', { provider: 'email' });
        triggerHaptic('success');
        showToast({
          title: 'Recovery Code Verified',
          message: 'Create your new MindFlow password now.',
          variant: 'success',
        });
        navigate('/reset-password', { replace: true });
      } else {
        try {
          sessionStorage.removeItem('mindflow_recovery_otp_pending');
        } catch {}
        throw new Error('Unable to start recovery session. Please use the email reset link or request a new code.');
      }
    } catch (err: any) {
      try {
        sessionStorage.removeItem('mindflow_recovery_otp_pending');
      } catch {}
      setError(formatAuthError(err, 'verify').message);
      triggerHaptic('error');
    } finally {
      setIsVerifyingRecoveryOtp(false);
    }
  };

  /**
   * Google OAuth Handler with Native OIDC idToken Bridge & Play Store Error Classification
   */
  const handleGoogleSignIn = async () => {
    setIsGoogleLoading(true);
    setError(null);
    setSuccessNotice(null);

    if (Capacitor.isNativePlatform()) {
      try {
        const { idToken } = await signInWithNativeGoogle();
        const { error: sError } = await supabase.auth.signInWithIdToken({
          provider: 'google',
          token: idToken,
        });

        if (sError) throw sError;
        triggerHaptic('success');
        telemetry.emit('auth_login_succeeded', { provider: 'google' });
      } catch (err: any) {
        const classified = classifyNativeGoogleAuthError(err);
        if (classified.isCancelled) {
          console.log('[Auth] Google sign-in cancelled by user (12501).');
        } else {
          setError(classified.userMessage);
          triggerHaptic('error');
        }
      } finally {
        setIsGoogleLoading(false);
      }
    } else {
      try {
        const { error: oAuthError } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: buildAuthRedirectUrl('oauth'),
          },
        });
        if (oAuthError) throw oAuthError;
        triggerHaptic('success');
      } catch (err: any) {
        setError(err.message || 'Google sign in failed');
        setIsGoogleLoading(false);
      }
    }
  };

  const slideVariants = {
    enter: (dir: number) => ({
      x: shouldReduceMotion ? 0 : dir > 0 ? 28 : -28,
      opacity: 0,
    }),
    center: {
      x: 0,
      opacity: 1,
    },
    exit: (dir: number) => ({
      x: shouldReduceMotion ? 0 : dir > 0 ? -28 : 28,
      opacity: 0,
    }),
  };

  const isEmailNotConfirmed = error?.toLowerCase().includes('email not confirmed');
  const showBackControl = view !== 'signin-email';
  const showPassiveFooter = view !== 'signup' && view !== 'verify-email';

  const viewCopy: Record<AuthView, { appBar: string; heading: string; subtitle: string; backLabel: string }> = {
    'signin-email': {
      appBar: 'Sign In',
      heading: 'Welcome Back',
      subtitle: 'Sign in to continue your exam preparation',
      backLabel: 'Back',
    },
    'signin-choose': {
      appBar: 'Sign In',
      heading: 'Sign In to MindFlow',
      subtitle: 'Choose how you would like to continue',
      backLabel: 'Back to email input',
    },
    'signin-password': {
      appBar: 'Password Sign In',
      heading: 'Enter Password',
      subtitle: 'Use your MindFlow password to sign in',
      backLabel: 'Back to sign-in options',
    },
    'signin-otp': {
      appBar: 'Email OTP',
      heading: 'Enter Sign-In Code',
      subtitle: 'Enter the 6-digit code sent to your inbox',
      backLabel: 'Back to sign-in options',
    },
    'signin-recovery': {
      appBar: 'Reset Password',
      heading: 'Reset Password',
      subtitle: 'Enter the 6-digit recovery code or use your email link',
      backLabel: 'Back to sign-in options',
    },
    signup: {
      appBar: 'Create Account',
      heading: 'Create Your Account',
      subtitle: 'Start your AI-powered exam preparation',
      backLabel: 'Back to sign in',
    },
    'verify-email': {
      appBar: 'Verify Email',
      heading: 'Verify Your Email',
      subtitle: 'Enter the 6-digit code or open the link in your inbox',
      backLabel: 'Back to create account',
    },
  };

  const activeCopy = viewCopy[view];

  return (
    <main
      id="main-content"
      role="main"
      className="min-h-[100dvh] w-full flex flex-col lg:items-center lg:justify-center relative bg-slate-50 dark:bg-slate-950 lg:bg-gradient-to-br lg:from-slate-50 lg:via-indigo-50/30 lg:to-purple-50/20 lg:dark:from-slate-950 lg:dark:via-slate-900 lg:dark:to-indigo-950/40 p-0 md:p-4 lg:p-8 pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] overflow-x-clip select-none"
    >
      {/* Subtle top ambient gradient on desktop */}
      <div className="hidden lg:block absolute top-0 inset-x-0 h-72 bg-gradient-to-b from-indigo-500/10 via-purple-500/5 to-transparent pointer-events-none" />

      {/* Main Responsive Shell: Edge-to-edge native surface on mobile, elevated split card on desktop */}
      <div className="relative z-10 w-full max-w-5xl my-0 lg:my-auto bg-white dark:bg-slate-900 border-0 md:border border-slate-200/80 dark:border-slate-800 rounded-none md:rounded-3xl shadow-none md:shadow-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[100dvh] md:min-h-[600px] lg:min-h-[680px] flex-1 lg:flex-initial">
        {/* Left Column: Desktop Hero Showcase */}
        <div className="hidden lg:flex lg:col-span-7 h-full">
          <AuthHeroShowcase />
        </div>

        {/* Right Column: Interactive Auth Console */}
        <div className="col-span-12 lg:col-span-5 flex flex-col justify-between bg-white dark:bg-slate-900 flex-1">
          {/* Android-Native Sticky Top App Bar on Mobile sub-screens */}
          {showBackControl && (
            <div className="flex items-center h-14 px-3 border-b border-slate-100 dark:border-slate-800/80 lg:hidden shrink-0 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md sticky top-0 z-20">
              <button
                type="button"
                onClick={handleLogicalBack}
                aria-label={activeCopy.backLabel}
                data-testid="auth-mobile-back-btn"
                className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-slate-700 dark:text-slate-200 active:bg-slate-100 dark:active:bg-slate-800 active:scale-95 transition-all"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <span className="ml-1.5 font-semibold text-sm text-slate-800 dark:text-slate-100">
                {activeCopy.appBar}
              </span>
            </div>
          )}

          <div className="p-5 sm:p-8 lg:p-10 flex-1 flex flex-col justify-between">
            <div>
              {/* Brand Header (Zero Parallel Tabs) */}
              <header className="flex flex-col items-center text-center mb-6 shrink-0 relative">
                {showBackControl && (
                  <button
                    type="button"
                    onClick={handleLogicalBack}
                    aria-label={activeCopy.backLabel}
                    data-testid="auth-desktop-back-btn"
                    className="hidden lg:flex absolute left-0 top-0 min-w-[44px] min-h-[44px] items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 transition-all"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                )}

                <div className="mb-3">
                  <BrandLogo variant="wordmark" size="md" />
                </div>

                <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                  {activeCopy.heading}
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
                  {activeCopy.subtitle}
                </p>
              </header>

              {/* Animated Linear Screen Container */}
              <div className="w-full relative overflow-hidden p-1 -m-1">
                <AnimatePresence mode="wait" custom={direction} initial={false}>
                  {view === 'signin-email' && (
                    /* ================= SCREEN 1: SIGN IN HOME ================= */
                    <motion.div
                      key="view-signin-email"
                      custom={direction}
                      variants={slideVariants}
                      initial="enter"
                      animate="center"
                      exit="exit"
                      transition={{ duration: 0.2, ease: 'easeOut' }}
                      data-testid="auth-view-signin-email"
                      className="w-full flex flex-col gap-4"
                    >
                      {/* Google OAuth */}
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          handleGoogleSignIn();
                        }}
                        disabled={isEmailLoading || isGoogleLoading}
                        className={`w-full min-h-[48px] flex justify-center items-center gap-3 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/50 text-sm transition-all shadow-sm active:scale-[0.98] select-none ${
                          isEmailLoading ? 'opacity-50 cursor-not-allowed' : isGoogleLoading ? 'cursor-wait' : ''
                        }`}
                      >
                        {isGoogleLoading ? (
                          <>
                            <BrandSpinner variant="inline" size="sm" className="text-indigo-600 dark:text-indigo-400" />
                            <span>Connecting Google...</span>
                          </>
                        ) : (
                          <>
                            <GoogleIcon />
                            <span>Continue with Google</span>
                          </>
                        )}
                      </button>

                      <div className="relative">
                        <div aria-hidden="true" className="absolute inset-0 flex items-center">
                          <div className="w-full border-t border-slate-200 dark:border-slate-800" />
                        </div>
                        <div className="relative flex justify-center text-xs">
                          <span className="px-3 bg-white dark:bg-slate-900 text-slate-400 font-medium">
                            or continue with email or username
                          </span>
                        </div>
                      </div>

                      <form onSubmit={(e) => void handleContinueEmail(e)} noValidate className="space-y-4">
                        <div>
                          <label
                            htmlFor="email-input"
                            className="block text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
                          >
                            Email or Username
                          </label>
                          <div className="relative flex items-center">
                            {identifier.trim().startsWith('@') ? (
                              <AtSign
                                className="w-4 h-4 text-indigo-500 dark:text-indigo-400 absolute left-3.5 pointer-events-none"
                                aria-hidden="true"
                              />
                            ) : (
                              <Mail
                                className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 pointer-events-none"
                                aria-hidden="true"
                              />
                            )}
                            <input
                              ref={emailInputRef}
                              id="email-input"
                              name="username"
                              type="text"
                              inputMode="email"
                              enterKeyHint="next"
                              autoComplete="username"
                              autoCorrect="off"
                              autoCapitalize="none"
                              spellCheck={false}
                              required
                              value={identifier}
                              onChange={(e) => {
                                const nextVal = e.target.value;
                                setIdentifier(nextVal);
                                // Clear volatile resolved identity immediately on any identifier edit
                                setLoginIdentity(null);
                                if (isLikelyEmailIdentifier(nextVal)) {
                                  setEmail(nextVal);
                                }
                                if (error) setError(null);
                              }}
                              aria-invalid={error ? 'true' : 'false'}
                              placeholder="Enter your email or @username"
                              className="select-text block w-full pl-10 pr-4 min-h-[48px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-base sm:text-sm focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 transition-all shadow-sm"
                            />
                          </div>
                        </div>

                        <AnimatePresence>
                          {error && (
                            <motion.div
                              role="alert"
                              aria-live="assertive"
                              initial={{ opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -4 }}
                              className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 text-xs font-medium"
                            >
                              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                              <span>{error}</span>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        <button
                          type="submit"
                          disabled={isResolvingIdentifier || isGoogleLoading}
                          className="w-full min-h-[48px] flex justify-center items-center gap-2 bg-indigo-600 text-white font-semibold px-4 rounded-xl hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/50 text-sm transition-all shadow-md shadow-indigo-500/20 active:scale-[0.98] select-none disabled:opacity-60"
                        >
                          {isResolvingIdentifier ? (
                            <>
                              <BrandSpinner variant="inline" size="sm" />
                              <span>Finding Account...</span>
                            </>
                          ) : (
                            <span>Continue</span>
                          )}
                        </button>
                      </form>

                      {/* Clear, Unmistakable Create Account Switch */}
                      <div className="pt-1">
                        <button
                          type="button"
                          data-testid="switch-to-signup-btn"
                          onClick={handleOpenSignUp}
                          className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/90 bg-slate-50/70 dark:bg-slate-800/50 hover:bg-slate-100/80 dark:hover:bg-slate-800 text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
                        >
                          <span>New to MindFlow?</span>
                          <span className="font-semibold text-indigo-600 dark:text-indigo-400">Create Account</span>
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {view === 'signin-choose' && (
                    /* ================= SCREEN 2: STACKED SIGN-IN METHOD CHOOSER ================= */
                    <motion.div
                      key="view-signin-choose"
                      custom={direction}
                      variants={slideVariants}
                      initial="enter"
                      animate="center"
                      exit="exit"
                      transition={{ duration: 0.2, ease: 'easeOut' }}
                      data-testid="auth-view-signin-choose"
                      className="w-full flex flex-col gap-4"
                    >
                      <ReadOnlyEmailField
                        email={isUsernameSignIn ? (loginIdentity?.username || '') : email}
                        mode={isUsernameSignIn ? 'username' : 'email'}
                        maskedHint={isUsernameSignIn ? loginIdentity?.maskedEmail : null}
                        onChangeEmail={handleEditEmail}
                      />

                      {/* Guided banner for Username+Password-only accounts with no linked real email */}
                      {isUsernameSignIn && loginIdentity && !loginIdentity.hasRealEmail && (
                        <div
                          data-testid="username-only-signin-notice"
                          className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-xs leading-relaxed"
                        >
                          <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>
                            This account signs in with <strong>@username + Password</strong> (no email linked yet). Link &amp; verify an email in <strong>Profile</strong> anytime to unlock Email OTP &amp; password recovery.
                          </span>
                        </div>
                      )}

                      {/* Guided banner for Google-created accounts with no linked password yet */}
                      {isUsernameSignIn && loginIdentity && loginIdentity.hasRealEmail && !loginIdentity.hasPassword && (
                        <div
                          data-testid="google-no-password-notice"
                          className="flex items-start gap-2.5 p-3 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800/70 text-indigo-800 dark:text-indigo-200 text-xs leading-relaxed"
                        >
                          <Info className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>
                            This account uses <strong>Google Sign-In</strong> and doesn&apos;t have a password yet. Sign in instantly with <strong>Email OTP</strong> or <strong>Google</strong> — you can set a password anytime in <strong>Edit Profile</strong>.
                          </span>
                        </div>
                      )}

                      {/* Error Alert (e.g., Unregistered Email DPDP Redirect or Lockout) */}
                      <AnimatePresence>
                        {error && (
                          <motion.div
                            role="alert"
                            aria-live="assertive"
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            className="flex flex-col gap-2.5 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 text-xs font-medium"
                          >
                            <div className="flex items-start gap-2">
                              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                              <span>{error}</span>
                            </div>
                            {signInOtpUnregistered && (
                              <button
                                type="button"
                                data-testid="choose-create-account-instead-btn"
                                onClick={handleOpenSignUp}
                                className="self-start min-h-[44px] px-3.5 py-2 rounded-lg bg-indigo-600 text-white font-semibold text-xs hover:bg-indigo-700 active:scale-95 transition-all"
                              >
                                Create Account Instead
                              </button>
                            )}
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {lockoutRemaining > 0 && (
                        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-2">
                          <Clock className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                          <span>Too many attempts. Lockout active: <strong>{lockoutRemaining}s</strong></span>
                        </div>
                      )}

                      {/* Vertically Stacked Method Buttons (Zero Tabs) */}
                      {isUsernameSignIn && loginIdentity && !loginIdentity.hasRealEmail ? (
                        <div className="flex flex-col gap-3 pt-1">
                          <button
                            type="button"
                            data-testid="choose-login-password"
                            onClick={() => {
                              triggerHaptic('light');
                              transitionToView('signin-password', 1);
                            }}
                            disabled={lockoutRemaining > 0}
                            className="w-full min-h-[52px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-between shadow-md shadow-indigo-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/50 active:scale-[0.98] transition-all disabled:opacity-60"
                          >
                            <span className="flex items-center gap-3">
                              <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>Login with Password</span>
                            </span>
                            <ChevronRight className="w-4 h-4 shrink-0 opacity-85" aria-hidden="true" />
                          </button>
                        </div>
                      ) : isUsernameSignIn && loginIdentity && !loginIdentity.hasPassword ? (
                        <div className="flex flex-col gap-3 pt-1">
                          <button
                            type="button"
                            data-testid="choose-login-otp"
                            onClick={() => {
                              triggerHaptic('light');
                              void handleSendSignInOtp(true);
                            }}
                            disabled={isSendingSignInOtp || isSendingRecovery || lockoutRemaining > 0}
                            className="w-full min-h-[52px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-between shadow-md shadow-indigo-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/50 active:scale-[0.98] transition-all disabled:opacity-60"
                          >
                            {isSendingSignInOtp ? (
                              <span className="flex items-center gap-3 mx-auto">
                                <BrandSpinner variant="inline" size="sm" />
                                <span>Sending 6-Digit Code...</span>
                              </span>
                            ) : (
                              <>
                                <span className="flex items-center gap-3">
                                  <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
                                  <span>Login with Email OTP</span>
                                </span>
                                <ChevronRight className="w-4 h-4 shrink-0 opacity-85" aria-hidden="true" />
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            data-testid="choose-login-google"
                            onClick={() => {
                              triggerHaptic('light');
                              void handleGoogleSignIn();
                            }}
                            disabled={isSendingSignInOtp || isGoogleLoading}
                            className="w-full min-h-[52px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 text-slate-900 dark:text-white font-semibold text-sm flex items-center justify-between shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/50 active:scale-[0.98] transition-all disabled:opacity-60"
                          >
                            <span className="flex items-center gap-3">
                              <GoogleIcon />
                              <span>{isGoogleLoading ? 'Connecting Google...' : 'Continue with Google'}</span>
                            </span>
                            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                          </button>

                          <div className="flex justify-center pt-1">
                            <button
                              type="button"
                              data-testid="choose-forgot-password"
                              onClick={() => void handleForgotPassword()}
                              disabled={isSendingRecovery || isSendingSignInOtp}
                              className="min-h-[44px] px-3 inline-flex items-center justify-center text-xs sm:text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline active:scale-95 transition-all disabled:opacity-50"
                            >
                              {isSendingRecovery
                                ? 'Sending Reset Code...'
                                : forgotPasswordCooldown > 0
                                ? `Reset Code Sent (${forgotPasswordCooldown}s)`
                                : 'Set a Password via Email Code'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex flex-col gap-3 pt-1">
                            <button
                              type="button"
                              data-testid="choose-login-password"
                              onClick={() => {
                                triggerHaptic('light');
                                transitionToView('signin-password', 1);
                              }}
                              disabled={isSendingSignInOtp || isSendingRecovery}
                              className="w-full min-h-[52px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-between shadow-md shadow-indigo-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/50 active:scale-[0.98] transition-all disabled:opacity-60"
                            >
                              <span className="flex items-center gap-3">
                                <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                                <span>Login with Password</span>
                              </span>
                              <ChevronRight className="w-4 h-4 shrink-0 opacity-85" aria-hidden="true" />
                            </button>

                            <button
                              type="button"
                              data-testid="choose-login-otp"
                              onClick={() => {
                                triggerHaptic('light');
                                void handleSendSignInOtp(true);
                              }}
                              disabled={isSendingSignInOtp || isSendingRecovery || lockoutRemaining > 0}
                              className="w-full min-h-[52px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 text-slate-900 dark:text-white font-semibold text-sm flex items-center justify-between shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/50 active:scale-[0.98] transition-all disabled:opacity-60"
                            >
                              {isSendingSignInOtp ? (
                                <span className="flex items-center gap-3 mx-auto">
                                  <BrandSpinner variant="inline" size="sm" className="text-indigo-600 dark:text-indigo-400" />
                                  <span>Sending 6-Digit Code...</span>
                                </span>
                              ) : (
                                <>
                                  <span className="flex items-center gap-3">
                                    <KeyRound className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
                                    <span>Login with Email OTP</span>
                                  </span>
                                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                                </>
                              )}
                            </button>

                            {!isUsernameSignIn && (
                              <button
                                type="button"
                                data-testid="choose-login-google"
                                onClick={() => {
                                  triggerHaptic('light');
                                  void handleGoogleSignIn();
                                }}
                                disabled={isSendingSignInOtp || isSendingRecovery || isGoogleLoading}
                                className="w-full min-h-[52px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 text-slate-900 dark:text-white font-semibold text-sm flex items-center justify-between shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/50 active:scale-[0.98] transition-all disabled:opacity-60"
                              >
                                <span className="flex items-center gap-3">
                                  <GoogleIcon />
                                  <span>{isGoogleLoading ? 'Connecting Google...' : 'Continue with Google'}</span>
                                </span>
                                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                              </button>
                            )}
                          </div>

                          {/* Subtle Hyperlink: Forgot Password */}
                          <div className="flex justify-center pt-1">
                            <button
                              type="button"
                              data-testid="choose-forgot-password"
                              onClick={() => void handleForgotPassword()}
                              disabled={isSendingRecovery || isSendingSignInOtp}
                              className="min-h-[44px] px-3 inline-flex items-center justify-center text-xs sm:text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline active:scale-95 transition-all disabled:opacity-50"
                            >
                              {isSendingRecovery
                                ? 'Sending Reset Code...'
                                : forgotPasswordCooldown > 0
                                ? `Reset Code Sent (${forgotPasswordCooldown}s)`
                                : 'Forgot Password?'}
                            </button>
                          </div>
                        </>
                      )}
                    </motion.div>
                  )}

                  {view === 'signin-password' && (
                    /* ================= SCREEN 3A: LOGIN WITH PASSWORD ================= */
                    <motion.div
                      key="view-signin-password"
                      custom={direction}
                      variants={slideVariants}
                      initial="enter"
                      animate="center"
                      exit="exit"
                      transition={{ duration: 0.2, ease: 'easeOut' }}
                      data-testid="auth-view-signin-password"
                      className="w-full flex flex-col gap-4"
                    >
                      <ReadOnlyEmailField
                        email={isUsernameSignIn ? (loginIdentity?.username || '') : email}
                        mode={isUsernameSignIn ? 'username' : 'email'}
                        maskedHint={isUsernameSignIn ? loginIdentity?.maskedEmail : null}
                        onChangeEmail={handleEditEmail}
                      />

                      <form onSubmit={handleSignIn} noValidate className="space-y-4">
                        {/* Hidden username for browser Password Manager autofill compliance (never exposes raw email in username mode) */}
                        <input
                          type={isUsernameSignIn ? 'text' : 'email'}
                          name="username"
                          value={isUsernameSignIn ? (loginIdentity?.username || '') : email}
                          autoComplete="username"
                          tabIndex={-1}
                          className="sr-only"
                          readOnly
                        />

                        <div>
                          <div className="flex justify-between items-center mb-1">
                            <label
                              htmlFor="password-input"
                              className="block text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200"
                            >
                              Password
                            </label>
                            {(!isUsernameSignIn || loginIdentity?.hasRealEmail !== false) && (
                              <button
                                type="button"
                                onClick={() => void handleForgotPassword()}
                                disabled={isEmailLoading || isSendingRecovery}
                                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline disabled:opacity-50 min-h-[44px] flex items-center px-1"
                              >
                                {forgotPasswordCooldown > 0
                                  ? `Retry in ${forgotPasswordCooldown}s`
                                  : 'Forgot Password?'}
                              </button>
                            )}
                          </div>

                          <div className="relative flex items-center">
                            <Lock
                              className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 pointer-events-none"
                              aria-hidden="true"
                            />
                            <input
                              ref={passwordInputRef}
                              id="password-input"
                              name="password"
                              type={showPassword ? 'text' : 'password'}
                              enterKeyHint="go"
                              autoComplete="current-password"
                              required
                              value={password}
                              onChange={(e) => {
                                setPassword(e.target.value);
                                if (error) setError(null);
                              }}
                              aria-invalid={error ? 'true' : undefined}
                              placeholder="Enter your password"
                              className="select-text block w-full pl-10 pr-12 min-h-[48px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-base sm:text-sm focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 transition-all shadow-sm"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('light');
                                setShowPassword((prev) => !prev);
                              }}
                              aria-pressed={showPassword}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute inset-y-0 right-0 min-w-[44px] w-12 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 active:scale-95 transition-all"
                            >
                              {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                            </button>
                          </div>
                        </div>

                        <AnimatePresence>
                          {error && (
                            <motion.div
                              role="alert"
                              aria-live="assertive"
                              initial={{ opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -4 }}
                              className="flex flex-col gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 text-xs font-medium"
                            >
                              <div className="flex items-start gap-2">
                                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                                <span>{error}</span>
                              </div>
                              {passwordFailedRecovery && (!isUsernameSignIn || loginIdentity?.hasRealEmail !== false) && (
                                <div
                                  data-testid="signin-password-fallback-actions"
                                  className="flex flex-wrap items-center gap-2 pt-1"
                                >
                                  <button
                                    type="button"
                                    data-testid="signin-password-google-fallback"
                                    onClick={() => {
                                      triggerHaptic('light');
                                      void handleGoogleSignIn();
                                    }}
                                    disabled={isEmailLoading || isGoogleLoading}
                                    className="min-h-[44px] px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-semibold text-xs hover:bg-rose-50 dark:hover:bg-rose-950/60 active:scale-95 transition-all inline-flex items-center gap-1.5 disabled:opacity-50"
                                  >
                                    <GoogleIcon />
                                    <span>Continue with Google</span>
                                  </button>
                                  <button
                                    type="button"
                                    data-testid="signin-password-otp-fallback"
                                    onClick={() => {
                                      triggerHaptic('light');
                                      void handleSendSignInOtp(true);
                                    }}
                                    disabled={isSendingSignInOtp || isEmailLoading || lockoutRemaining > 0}
                                    className="min-h-[44px] px-3 py-2 rounded-lg bg-indigo-600 text-white font-semibold text-xs hover:bg-indigo-700 active:scale-95 transition-all inline-flex items-center gap-1.5 disabled:opacity-50"
                                  >
                                    <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>{isSendingSignInOtp ? 'Sending Code...' : 'Login with Email OTP'}</span>
                                  </button>
                                </div>
                              )}
                              {isEmailNotConfirmed && (
                                <button
                                  type="button"
                                  onClick={handleResendConfirmation}
                                  disabled={isResendingConfirmation}
                                  className="self-start mt-1 min-h-[44px] px-3 py-2 rounded-lg bg-rose-600 text-white font-semibold text-xs hover:bg-rose-700 active:scale-95 transition-all flex items-center gap-1.5"
                                >
                                  {isResendingConfirmation ? (
                                    <>
                                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                      <span>Resending...</span>
                                    </>
                                  ) : (
                                    <>
                                      <Mail className="w-3.5 h-3.5" />
                                      <span>Resend Confirmation Email</span>
                                    </>
                                  )}
                                </button>
                              )}
                            </motion.div>
                          )}
                        </AnimatePresence>

                        {lockoutRemaining > 0 && (
                          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-2">
                            <Clock className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                            <span>Too many attempts. Lockout active: <strong>{lockoutRemaining}s</strong></span>
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={isEmailLoading || isGoogleLoading || lockoutRemaining > 0}
                          className="w-full min-h-[48px] flex justify-center items-center gap-2 bg-indigo-600 text-white font-semibold px-4 rounded-xl hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/50 text-sm transition-all shadow-md shadow-indigo-500/20 active:scale-[0.98] select-none disabled:opacity-50"
                        >
                          {isEmailLoading ? (
                            <>
                              <BrandSpinner variant="inline" size="sm" />
                              <span>Signing In...</span>
                            </>
                          ) : (
                            <span>Sign In</span>
                          )}
                        </button>
                      </form>

                      {(!isUsernameSignIn || loginIdentity?.hasRealEmail !== false) && (
                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              void handleSendSignInOtp(true);
                            }}
                            disabled={isSendingSignInOtp || isEmailLoading}
                            className="min-h-[44px] px-3 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-95 transition-all"
                          >
                            {isSendingSignInOtp ? 'Sending 6-Digit Code...' : 'Login with Email OTP instead'}
                          </button>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {view === 'signin-otp' && (
                    /* ================= SCREEN 3B: LOGIN WITH EMAIL OTP ================= */
                    <motion.div
                      key="view-signin-otp"
                      custom={direction}
                      variants={slideVariants}
                      initial="enter"
                      animate="center"
                      exit="exit"
                      transition={{ duration: 0.2, ease: 'easeOut' }}
                      data-testid="auth-view-signin-otp"
                      className="w-full flex flex-col gap-4"
                    >
                      <ReadOnlyEmailField
                        email={isUsernameSignIn ? (loginIdentity?.username || '') : email}
                        mode={isUsernameSignIn ? 'username' : 'email'}
                        maskedHint={isUsernameSignIn ? loginIdentity?.maskedEmail : null}
                        onChangeEmail={handleEditEmail}
                      />

                      {successNotice && (
                        <div
                          role="status"
                          aria-live="polite"
                          className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" aria-hidden="true" />
                          <span>{successNotice}</span>
                        </div>
                      )}

                      {error && (
                        <div
                          role="alert"
                          aria-live="assertive"
                          className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 text-xs font-medium"
                        >
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{error}</span>
                        </div>
                      )}

                      {lockoutRemaining > 0 && (
                        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-2">
                          <Clock className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                          <span>Too many attempts. Lockout active: <strong>{lockoutRemaining}s</strong></span>
                        </div>
                      )}

                      <EmailOtpInput
                        autoFocus
                        value={otpCode}
                        onChange={(next) => {
                          setOtpCode(next);
                          if (error) setError(null);
                        }}
                        onSubmit={handleVerifySignInOtp}
                        onResend={() => void handleSendSignInOtp(false)}
                        resendCooldown={signInOtpCooldown}
                        isVerifying={isVerifyingOtp}
                        isResending={isSendingSignInOtp}
                        disabled={lockoutRemaining > 0}
                        label="6-Digit Sign-In Code"
                        hint={
                          isUsernameSignIn && loginIdentity?.maskedEmail
                            ? `Enter the 6-digit code sent to ${loginIdentity.maskedEmail} for @${loginIdentity.username}.`
                            : 'Enter or paste the 6-digit code from your email.'
                        }
                        submitLabel="Verify & Sign In"
                        verifyingLabel="Signing In..."
                        resendLabel="Resend Sign-In Code"
                        error={error}
                        testIdPrefix="signin-otp"
                      />

                      {(!isUsernameSignIn || loginIdentity?.hasPassword) && (
                        <div className="flex justify-center">
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('light');
                              transitionToView('signin-password', -1);
                            }}
                            className="min-h-[44px] px-3 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-95 transition-all"
                          >
                            Login with Password instead
                          </button>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {view === 'signin-recovery' && (
                    /* ================= SCREEN 3C: DEDICATED RECOVERY OTP ================= */
                    <motion.div
                      key="view-signin-recovery"
                      custom={direction}
                      variants={slideVariants}
                      initial="enter"
                      animate="center"
                      exit="exit"
                      transition={{ duration: 0.2, ease: 'easeOut' }}
                      data-testid="recovery-otp-card"
                      className="w-full flex flex-col gap-4"
                    >
                      <ReadOnlyEmailField
                        email={isUsernameSignIn ? (loginIdentity?.username || '') : email}
                        mode={isUsernameSignIn ? 'username' : 'email'}
                        maskedHint={isUsernameSignIn ? loginIdentity?.maskedEmail : null}
                        onChangeEmail={handleEditEmail}
                      />

                      {successNotice && (
                        <div
                          role="status"
                          aria-live="polite"
                          className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" aria-hidden="true" />
                          <span>{successNotice}</span>
                        </div>
                      )}

                      {error && (
                        <div
                          role="alert"
                          aria-live="assertive"
                          className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 text-xs font-medium"
                        >
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{error}</span>
                        </div>
                      )}

                      <EmailOtpInput
                        autoFocus
                        value={recoveryOtpCode}
                        onChange={(next) => {
                          setRecoveryOtpCode(next);
                          if (error) setError(null);
                        }}
                        onSubmit={handleVerifyRecoveryOtp}
                        onResend={() => void handleForgotPassword()}
                        resendCooldown={forgotPasswordCooldown}
                        isVerifying={isVerifyingRecoveryOtp}
                        isResending={isSendingRecovery}
                        label="6-Digit Recovery Code"
                        hint={
                          isUsernameSignIn && loginIdentity?.maskedEmail
                            ? `Enter the 6-digit recovery code sent to ${loginIdentity.maskedEmail} for @${loginIdentity.username}.`
                            : 'Enter the recovery code from your inbox, or click the reset link.'
                        }
                        submitLabel="Verify Recovery Code"
                        verifyingLabel="Verifying Recovery Code..."
                        resendLabel="Resend Reset Code"
                        error={error}
                        testIdPrefix="recovery-otp"
                      />
                    </motion.div>
                  )}

                  {view === 'signup' && (
                    /* ================= SCREEN 4: SINGLE VERTICAL CREATE ACCOUNT ================= */
                    <motion.div
                      key="view-signup"
                      custom={direction}
                      variants={slideVariants}
                      initial="enter"
                      animate="center"
                      exit="exit"
                      transition={{ duration: 0.2, ease: 'easeOut' }}
                      data-testid="auth-view-signup"
                      className="w-full flex flex-col gap-3.5"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          handleGoogleSignIn();
                        }}
                        disabled={isEmailLoading || isGoogleLoading}
                        className={`w-full min-h-[48px] flex justify-center items-center gap-3 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-semibold px-4 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/50 text-sm transition-all shadow-sm active:scale-[0.98] select-none ${
                          isEmailLoading ? 'opacity-50 cursor-not-allowed' : isGoogleLoading ? 'cursor-wait' : ''
                        }`}
                      >
                        {isGoogleLoading ? (
                          <>
                            <BrandSpinner variant="inline" size="sm" className="text-indigo-600 dark:text-indigo-400" />
                            <span>Connecting Google...</span>
                          </>
                        ) : (
                          <>
                            <GoogleIcon />
                            <span>Sign up with Google</span>
                          </>
                        )}
                      </button>

                      <div className="relative">
                        <div aria-hidden="true" className="absolute inset-0 flex items-center">
                          <div className="w-full border-t border-slate-200 dark:border-slate-800" />
                        </div>
                        <div className="relative flex justify-center text-xs">
                          <span className="px-3 bg-white dark:bg-slate-900 text-slate-400 font-medium">
                            or sign up with email
                          </span>
                        </div>
                      </div>

                      <form onSubmit={handleSignUp} noValidate className="space-y-3.5">
                        {/* Full Name */}
                        <div>
                          <label
                            htmlFor="fullname-input"
                            className="block text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1"
                          >
                            Full Name
                          </label>
                          <div className="relative flex items-center">
                            <User
                              className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 pointer-events-none"
                              aria-hidden="true"
                            />
                            <input
                              ref={fullNameInputRef}
                              id="fullname-input"
                              name="full-name"
                              type="text"
                              enterKeyHint="next"
                              autoComplete="name"
                              required
                              value={fullName}
                              onChange={(e) => {
                                setFullName(e.target.value);
                                if (error) setError(null);
                              }}
                              placeholder="Enter your full name"
                              className="select-text block w-full pl-10 pr-4 min-h-[48px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-base sm:text-sm focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 transition-all shadow-sm"
                            />
                          </div>
                        </div>

                        {/* Unique Username */}
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <label
                              htmlFor="signup-username-input"
                              className="block text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200"
                            >
                              Username
                            </label>
                            <span
                              id="signup-username-hint"
                              className="text-[11px] text-slate-500 dark:text-slate-400"
                            >
                              {USERNAME_MIN_LENGTH}–{USERNAME_MAX_LENGTH} chars (a-z, 0-9, _, .)
                            </span>
                          </div>
                          <div className="relative flex items-center">
                            <AtSign
                              className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 pointer-events-none"
                              aria-hidden="true"
                            />
                            <input
                              ref={signupUsernameInputRef}
                              id="signup-username-input"
                              name="username"
                              type="text"
                              enterKeyHint="next"
                              autoComplete="username"
                              autoCorrect="off"
                              autoCapitalize="none"
                              spellCheck={false}
                              required
                              minLength={USERNAME_MIN_LENGTH}
                              maxLength={USERNAME_MAX_LENGTH}
                              value={signupUsername}
                              onChange={(e) => {
                                const cleaned = e.target.value.toLowerCase().replace(/\s+/g, '');
                                setSignupUsername(cleaned);
                                if (error) setError(null);
                              }}
                              onBlur={() => setUsernameTouched(true)}
                              aria-describedby={
                                usernameStatusMessage
                                  ? 'signup-username-hint signup-username-status'
                                  : 'signup-username-hint'
                              }
                              aria-invalid={
                                usernameStatus === 'invalid' ||
                                usernameStatus === 'taken' ||
                                usernameStatus === 'reserved'
                                  ? 'true'
                                  : 'false'
                              }
                              placeholder="e.g. aarav_sharma"
                              className={`select-text block w-full pl-10 pr-10 min-h-[48px] bg-white dark:bg-slate-800 border rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-base sm:text-sm focus:outline-none focus:ring-2 transition-all shadow-sm ${
                                usernameStatus === 'available'
                                  ? 'border-emerald-500 focus:border-emerald-600 focus:ring-emerald-500/20'
                                  : usernameStatus === 'taken' ||
                                    usernameStatus === 'reserved' ||
                                    usernameStatus === 'invalid'
                                  ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                                  : 'border-slate-200 dark:border-slate-700 focus:border-indigo-600 focus:ring-indigo-600/20'
                              }`}
                            />
                            <span
                              className="absolute right-3.5 flex items-center pointer-events-none"
                              aria-hidden="true"
                            >
                              {usernameStatus === 'checking' && (
                                <Loader2 className="w-4 h-4 text-indigo-500 animate-spin" />
                              )}
                              {usernameStatus === 'available' && (
                                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                              )}
                              {(usernameStatus === 'taken' ||
                                usernameStatus === 'reserved' ||
                                usernameStatus === 'invalid') && (
                                <AlertCircle className="w-4 h-4 text-rose-500" />
                              )}
                            </span>
                          </div>
                          {usernameStatusMessage && (
                            <div className="mt-1 flex items-center justify-between gap-2">
                              <p
                                id="signup-username-status"
                                data-testid="signup-username-status"
                                role={usernameStatus === 'error' ? 'alert' : 'status'}
                                aria-live="polite"
                                className={`text-xs font-medium ${
                                  usernameStatus === 'available'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : usernameStatus === 'checking'
                                    ? 'text-slate-500 dark:text-slate-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {usernameStatusMessage}
                              </p>
                              {usernameStatus === 'error' && (
                                <button
                                  type="button"
                                  data-testid="signup-username-retry"
                                  onClick={async () => {
                                    const clean = normalizeUsernameInput(signupUsername);
                                    const seq = ++usernameCheckSeqRef.current;
                                    setUsernameStatus('checking');
                                    setUsernameStatusMessage('Checking availability...');
                                    const res = await checkUsernameAvailability(clean, {
                                      unavailableFallbackMessage: 'Could not check availability right now.',
                                    });
                                    if (seq !== usernameCheckSeqRef.current) return;
                                    setUsernameStatus(res.status === 'current' ? 'available' : res.status);
                                    setUsernameStatusMessage(res.message);
                                  }}
                                  className="min-h-[44px] px-2.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline active:scale-95 shrink-0 cursor-pointer"
                                >
                                  Retry
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Email Address (Optional Bounce-Free Username+Password Mode) */}
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <label
                              htmlFor="signup-email-input"
                              className="block text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200"
                            >
                              {signupWithoutEmail ? 'Email Address (Skipped)' : 'Email Address'}
                            </label>
                            <button
                              type="button"
                              data-testid="signup-skip-email-toggle"
                              aria-pressed={signupWithoutEmail}
                              onClick={() => {
                                triggerHaptic('light');
                                setSignupWithoutEmail((prev) => !prev);
                                setError(null);
                                setExistingAccountNotice(false);
                              }}
                              className="min-h-[44px] px-2 -my-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline active:scale-95 transition-all cursor-pointer"
                            >
                              {signupWithoutEmail ? 'Add email instead' : 'Sign up without email'}
                            </button>
                          </div>

                          {signupWithoutEmail ? (
                            <div
                              data-testid="signup-no-email-warning"
                              className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-xs leading-relaxed"
                            >
                              <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                              <span>
                                <strong>Instant Username + Password account:</strong> Access Custom Quiz Studio, Free PYQ &amp; Demo Mocks, Bookmarks, Tools, and AI Tutor immediately.{' '}
                                <strong>Note:</strong> Password recovery, Email OTP login, and Paid Checkout stay locked until you verify an email in <strong>Profile</strong>.
                              </span>
                            </div>
                          ) : (
                            <div className="relative flex items-center">
                              <Mail
                                className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 pointer-events-none"
                                aria-hidden="true"
                              />
                              <input
                                ref={signupEmailInputRef}
                                id="signup-email-input"
                                name="email"
                                type="email"
                                inputMode="email"
                                enterKeyHint="next"
                                autoComplete="email"
                                autoCorrect="off"
                                autoCapitalize="none"
                                spellCheck={false}
                                required
                                value={email}
                                onChange={(e) => {
                                  setEmail(e.target.value);
                                  if (error) setError(null);
                                }}
                                placeholder="Enter your email address"
                                className="select-text block w-full pl-10 pr-4 min-h-[48px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-base sm:text-sm focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 transition-all shadow-sm"
                              />
                            </div>
                          )}
                        </div>

                        {/* Password & Strength Meter */}
                        <div>
                          <label
                            htmlFor="signup-password"
                            className="block text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1"
                          >
                            Choose Password
                          </label>
                          <div className="relative flex items-center">
                            <Lock
                              className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 pointer-events-none"
                              aria-hidden="true"
                            />
                            <input
                              ref={signupPasswordInputRef}
                              id="signup-password"
                              name="new-password"
                              type={showPassword ? 'text' : 'password'}
                              enterKeyHint="next"
                              autoComplete="new-password"
                              required
                              value={password}
                              onChange={(e) => {
                                setPassword(e.target.value);
                                if (error) setError(null);
                              }}
                              placeholder="At least 8 characters"
                              className="select-text block w-full pl-10 pr-12 min-h-[48px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-base sm:text-sm focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 transition-all shadow-sm"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('light');
                                setShowPassword((prev) => !prev);
                              }}
                              aria-pressed={showPassword}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute inset-y-0 right-0 min-w-[44px] w-12 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 active:scale-95 transition-all"
                            >
                              {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                            </button>
                          </div>
                          <PasswordStrengthMeter password={password} />
                        </div>

                        {/* Confirm Password */}
                        <div>
                          <label
                            htmlFor="confirm-password"
                            className="block text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1"
                          >
                            Confirm Password
                          </label>
                          <div className="relative flex items-center">
                            <Lock
                              className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 pointer-events-none"
                              aria-hidden="true"
                            />
                            <input
                              id="confirm-password"
                              name="confirm-password"
                              type={showConfirmPassword ? 'text' : 'password'}
                              enterKeyHint="done"
                              autoComplete="new-password"
                              required
                              value={confirmPassword}
                              onChange={(e) => {
                                setConfirmPassword(e.target.value);
                                if (error) setError(null);
                              }}
                              placeholder="Re-enter password"
                              className="select-text block w-full pl-10 pr-12 min-h-[48px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-base sm:text-sm focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 transition-all shadow-sm"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('light');
                                setShowConfirmPassword((prev) => !prev);
                              }}
                              aria-pressed={showConfirmPassword}
                              aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                              className="absolute inset-y-0 right-0 min-w-[44px] w-12 flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 active:scale-95 transition-all"
                            >
                              {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                            </button>
                          </div>
                        </div>

                        {/* DPDP Act 2023 Statutory Minor / Learner Consent Clause */}
                        <div className="pt-0.5 space-y-1">
                          <label
                            htmlFor="terms-consent"
                            data-testid="terms-consent-target"
                            className="flex items-start gap-2.5 min-h-[44px] py-1.5 cursor-pointer select-none"
                          >
                            <span className="inline-flex items-center justify-center min-w-[28px] min-h-[28px] shrink-0 mt-0.5">
                              <input
                                id="terms-consent"
                                type="checkbox"
                                checked={agreedToTerms}
                                onChange={(e) => {
                                  triggerHaptic('light');
                                  setAgreedToTerms(e.target.checked);
                                  if (error) setError(null);
                                }}
                                className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer shrink-0 accent-indigo-600"
                              />
                            </span>
                            <span className="text-xs text-slate-600 dark:text-slate-300 leading-normal">
                              I confirm I am 18+, or have parental/guardian consent if under 18, and agree to the MindFlow Terms of Service and Privacy Policy.
                            </span>
                          </label>
                          <div
                            data-testid="signup-legal-links"
                            className="flex flex-wrap items-center gap-2 pl-8"
                          >
                            <button
                              type="button"
                              data-testid="signup-terms-link"
                              onClick={() => {
                                triggerHaptic('light');
                                setLegalModalType('terms');
                              }}
                              className="min-h-[44px] min-w-[44px] inline-flex items-center px-3 py-2 rounded-lg text-xs font-semibold text-indigo-600 dark:text-indigo-400 underline underline-offset-2 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 hover:text-indigo-700 active:scale-95 transition-all cursor-pointer"
                            >
                              Terms of Service
                            </button>
                            <button
                              type="button"
                              data-testid="signup-privacy-link"
                              onClick={() => {
                                triggerHaptic('light');
                                setLegalModalType('privacy');
                              }}
                              className="min-h-[44px] min-w-[44px] inline-flex items-center px-3 py-2 rounded-lg text-xs font-semibold text-indigo-600 dark:text-indigo-400 underline underline-offset-2 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 hover:text-indigo-700 active:scale-95 transition-all cursor-pointer"
                            >
                              Privacy Policy
                            </button>
                          </div>
                        </div>

                        {/* Error & Success Alerts */}
                        <AnimatePresence>
                          {error && (
                            <motion.div
                              role="alert"
                              aria-live="assertive"
                              initial={{ opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -4 }}
                              className="flex flex-col gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 text-xs font-medium"
                            >
                              <div className="flex items-start gap-2">
                                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                                <span>{error}</span>
                              </div>
                              {existingAccountNotice && (
                                <div
                                  data-testid="existing-account-recovery-actions"
                                  className="flex flex-col gap-2 pt-1.5"
                                >
                                  <p className="text-[11px] text-rose-700/90 dark:text-rose-300/90 leading-snug">
                                    1 Email = 1 Unified MindFlow Account (keeps your courses, progress &amp; Student ID together):
                                  </p>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      data-testid="existing-account-google-btn"
                                      onClick={() => {
                                        triggerHaptic('light');
                                        void handleGoogleSignIn();
                                      }}
                                      disabled={isEmailLoading || isGoogleLoading}
                                      className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-semibold text-xs hover:bg-slate-50 dark:hover:bg-slate-800 active:scale-95 transition-all inline-flex items-center gap-1.5 disabled:opacity-50"
                                    >
                                      <GoogleIcon />
                                      <span>Continue with Google</span>
                                    </button>
                                    <button
                                      type="button"
                                      data-testid="existing-account-otp-btn"
                                      onClick={() => {
                                        const clean = email.trim().toLowerCase();
                                        triggerHaptic('light');
                                        setIdentifier(clean);
                                        setLoginIdentity({
                                          mode: 'email',
                                          resolvedEmail: clean,
                                          username: null,
                                          maskedEmail: null,
                                          hasPassword: true,
                                          hasGoogle: false,
                                          hasRealEmail: true,
                                        });
                                        void handleSendSignInOtp(true, clean);
                                      }}
                                      disabled={isSendingSignInOtp || isEmailLoading || lockoutRemaining > 0}
                                      className="min-h-[44px] px-3 py-2 rounded-lg bg-indigo-600 text-white font-semibold text-xs hover:bg-indigo-700 active:scale-95 transition-all inline-flex items-center gap-1.5 disabled:opacity-50"
                                    >
                                      <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>{isSendingSignInOtp ? 'Sending Code...' : 'Login with Email OTP'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      data-testid="existing-account-recovery-btn"
                                      onClick={() => {
                                        const clean = email.trim().toLowerCase();
                                        triggerHaptic('light');
                                        setIdentifier(clean);
                                        setLoginIdentity({
                                          mode: 'email',
                                          resolvedEmail: clean,
                                          username: null,
                                          maskedEmail: null,
                                          hasPassword: true,
                                          hasGoogle: false,
                                          hasRealEmail: true,
                                        });
                                        void handleForgotPassword(clean);
                                      }}
                                      disabled={isEmailLoading || isSendingRecovery || forgotPasswordCooldown > 0}
                                      className="min-h-[44px] px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 font-semibold text-xs hover:bg-rose-50 dark:hover:bg-rose-950/60 active:scale-95 transition-all disabled:opacity-50"
                                    >
                                      {forgotPasswordCooldown > 0
                                        ? `Retry Reset (${forgotPasswordCooldown}s)`
                                        : 'Set / Reset Password'}
                                    </button>
                                  </div>
                                </div>
                              )}
                              {!existingAccountNotice && signupRecoveryOptions && (
                                <div
                                  data-testid="signup-timeout-recovery"
                                  className="flex flex-wrap items-center gap-2 pt-1"
                                >
                                  {signupRecoveryOptions.canRetry && (
                                    <button
                                      type="button"
                                      data-testid="signup-retry-btn"
                                      onClick={() => {
                                        triggerHaptic('light');
                                        telemetry.emit('recovery_action_clicked', {
                                          view: 'auth_signup',
                                          actionChosen: 'retry_signup',
                                        });
                                        void executeSignUp();
                                      }}
                                      disabled={isEmailLoading || isGoogleLoading}
                                      className="min-h-[44px] px-3.5 py-2 rounded-lg bg-indigo-600 text-white font-semibold text-xs hover:bg-indigo-700 active:scale-95 transition-all flex items-center gap-1.5 disabled:opacity-50"
                                    >
                                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Try Again</span>
                                    </button>
                                  )}
                                  {signupRecoveryOptions.suggestGoogleFallback && (
                                    <button
                                      type="button"
                                      data-testid="signup-google-fallback-btn"
                                      onClick={() => {
                                        triggerHaptic('light');
                                        telemetry.emit('recovery_action_clicked', {
                                          view: 'auth_signup',
                                          actionChosen: 'google_fallback',
                                        });
                                        void handleGoogleSignIn();
                                      }}
                                      disabled={isEmailLoading || isGoogleLoading}
                                      className="min-h-[44px] px-3.5 py-2 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 font-semibold text-xs hover:bg-rose-50 dark:hover:bg-rose-950/60 active:scale-95 transition-all disabled:opacity-50"
                                    >
                                      Continue with Google
                                    </button>
                                  )}
                                </div>
                              )}
                            </motion.div>
                          )}
                          {successNotice && (
                            <motion.div
                              role="status"
                              aria-live="polite"
                              initial={{ opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -4 }}
                              className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs"
                            >
                              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" aria-hidden="true" />
                              <span>{successNotice}</span>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        {/* Primary Create Account Submit */}
                        <button
                          type="submit"
                          disabled={isEmailLoading || isGoogleLoading}
                          className="w-full min-h-[48px] flex justify-center items-center gap-2 bg-indigo-600 text-white font-semibold px-4 rounded-xl hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/50 text-sm transition-all shadow-md shadow-indigo-500/20 active:scale-[0.98] select-none disabled:opacity-50"
                        >
                          {isEmailLoading ? (
                            <>
                              <BrandSpinner variant="inline" size="sm" />
                              <span>Creating Account...</span>
                            </>
                          ) : (
                            <span>Create Account</span>
                          )}
                        </button>
                      </form>

                      {/* Clear Sign In Switch */}
                      <div className="pt-1">
                        <button
                          type="button"
                          data-testid="switch-to-signin-btn"
                          onClick={() => {
                            triggerHaptic('light');
                            setPassword('');
                            setConfirmPassword('');
                            transitionToView('signin-email', -1);
                          }}
                          className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/90 bg-slate-50/70 dark:bg-slate-800/50 hover:bg-slate-100/80 dark:hover:bg-slate-800 text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
                        >
                          <span>Already have an account?</span>
                          <span className="font-semibold text-indigo-600 dark:text-indigo-400">Sign In</span>
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {view === 'verify-email' && (
                    /* ================= SCREEN 5: VERIFY EMAIL (OTP + AUTO LINK) ================= */
                    <motion.div
                      key="view-verify-email"
                      custom={direction}
                      variants={slideVariants}
                      initial="enter"
                      animate="center"
                      exit="exit"
                      transition={{ duration: 0.2, ease: 'easeOut' }}
                      data-testid="auth-verify-email-step"
                      className="w-full flex flex-col gap-3.5"
                    >
                      <ReadOnlyEmailField
                        email={email}
                        onChangeEmail={() => {
                          triggerHaptic('light');
                          setOtpCode('');
                          transitionToView('signup', -1);
                        }}
                        changeLabel="Edit"
                      />

                      <div className="flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800/60 text-xs font-medium text-indigo-700 dark:text-indigo-300">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                        <span>Auto-detecting inbox confirmation...</span>
                      </div>

                      {successNotice && (
                        <div
                          role="status"
                          aria-live="polite"
                          className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" aria-hidden="true" />
                          <span>{successNotice}</span>
                        </div>
                      )}

                      {error && (
                        <div
                          role="alert"
                          aria-live="assertive"
                          className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 text-xs font-medium"
                        >
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{error}</span>
                        </div>
                      )}

                      <EmailOtpInput
                        autoFocus
                        value={otpCode}
                        onChange={(next) => {
                          setOtpCode(next);
                          if (error) setError(null);
                        }}
                        onSubmit={handleVerifySignupOtp}
                        onResend={handleResendConfirmation}
                        resendCooldown={resendCooldown}
                        isVerifying={isVerifyingOtp}
                        isResending={isResendingConfirmation}
                        label="6-Digit Verification Code"
                        hint="Enter the 6-digit code from your inbox, or click the confirmation link."
                        submitLabel="Verify 6-Digit Code"
                        verifyingLabel="Verifying Code..."
                        resendLabel="Resend Code & Link"
                        error={error}
                        testIdPrefix="signup-otp"
                      />

                      <div className="relative">
                        <div aria-hidden="true" className="absolute inset-0 flex items-center">
                          <div className="w-full border-t border-slate-200 dark:border-slate-800" />
                        </div>
                        <div className="relative flex justify-center text-[11px]">
                          <span className="px-2.5 bg-white dark:bg-slate-900 text-slate-400">
                            Or if you clicked the email link
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => checkEmailVerificationStatus('manual')}
                          disabled={isCheckingVerification || isVerifyingOtp}
                          data-testid="auth-verify-continue-btn"
                          className="min-h-[44px] px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold text-xs hover:bg-indigo-100/70 dark:hover:bg-indigo-950/70 active:scale-95 transition-all flex items-center justify-center gap-1.5 disabled:opacity-60"
                        >
                          {isCheckingVerification ? (
                            <>
                              <BrandSpinner variant="inline" size="sm" />
                              <span>Checking...</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>I&apos;ve Verified — Continue</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={handleEditEmail}
                          className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-xs hover:bg-slate-50 dark:hover:bg-slate-700 active:scale-95 transition-all flex items-center justify-center gap-1.5"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Change Email</span>
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Single Passive Footer Legal Notice (omitted on Create Account & Verify Email) */}
            {showPassiveFooter && (
              <footer className="pt-6 mt-4 border-t border-slate-100 dark:border-slate-800/80 text-center select-none">
                <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-center gap-1 leading-normal">
                  <span>By continuing, you agree to our</span>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setLegalModalType('terms');
                    }}
                    className="font-semibold text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 underline min-h-[44px] inline-flex items-center px-1"
                  >
                    Terms of Service
                  </button>
                  <span>and</span>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setLegalModalType('privacy');
                    }}
                    className="font-semibold text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 underline min-h-[44px] inline-flex items-center px-1"
                  >
                    Privacy Policy
                  </button>
                  <span>.</span>
                </p>
              </footer>
            )}
          </div>
        </div>
      </div>

      {/* In-App Zero-Latency Legal Viewer Dialog */}
      <AuthLegalModal
        isOpen={legalModalType !== null}
        type={legalModalType}
        onClose={() => setLegalModalType(null)}
      />
    </main>
  );
};

export default AuthPage;
