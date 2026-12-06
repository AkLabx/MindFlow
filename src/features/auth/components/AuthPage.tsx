import React, { useState, useEffect, useRef } from 'react';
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
import { BrandLogo } from '@/components/brand';
import { AnimatePresence, useReducedMotion } from 'framer-motion';
import { triggerHaptic } from '@/lib/haptics';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { ArrowLeft } from 'lucide-react';
import { AuthHeroShowcase } from './AuthHeroShowcase';
import { AuthLegalModal } from './AuthLegalModal';
import { OTP_LENGTH, sanitizeOtpCode } from './EmailOtpInput';
import { CURRENT_AGE_ATTESTATION, CURRENT_TERMS_VERSION } from '@/constants/legal';
import { DB_RPCS } from '@/config/dbTables';
import { telemetry } from '@/lib/telemetry/telemetryService';
import { buildAuthRedirectUrl } from '../utils/authRedirect';
import { formatAuthError, validatePasswordPolicy } from '../utils/authErrorMapper';
import {
  type UsernameAvailabilityStatus,
  checkUsernameAvailability,
  isLikelyEmailIdentifier,
  isSyntheticPlaceholderEmail,
  maskEmailAddress,
  normalizeUsernameInput,
  validateUsernameFormat,
} from '../utils/usernameUtils';
import {
  type AuthView,
  type ResolvedLoginIdentity,
  EMAIL_REGEX,
  LOCKOUT_SECONDS,
  getStoredRateLimit,
  recordFailedAttempt,
  clearRateLimit,
} from './auth/authTypesAndHelpers';
import { SignInEmailStep } from './auth/SignInEmailStep';
import { SignInChooserStep } from './auth/SignInChooserStep';
import { SignInPasswordStep } from './auth/SignInPasswordStep';
import { SignInOtpStep, SignInRecoveryStep } from './auth/SignInOtpAndRecoveryStep';
import { SignUpStep } from './auth/SignUpStep';
import { VerifyEmailWaitStep } from './auth/VerifyEmailWaitStep';

export interface AuthPageProps {
  onBack?: () => void;
  initialMode?: 'signin' | 'signup';
}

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
                    <SignInEmailStep
                      key="view-signin-email"
                      direction={direction}
                      slideVariants={slideVariants}
                      identifier={identifier}
                      error={error}
                      isEmailLoading={isEmailLoading}
                      isGoogleLoading={isGoogleLoading}
                      isResolvingIdentifier={isResolvingIdentifier}
                      emailInputRef={emailInputRef}
                      onIdentifierChange={(nextVal) => {
                        setIdentifier(nextVal);
                        // Clear volatile resolved identity immediately on any identifier edit
                        setLoginIdentity(null);
                        if (isLikelyEmailIdentifier(nextVal)) {
                          setEmail(nextVal);
                        }
                        if (error) setError(null);
                      }}
                      onContinueEmail={(e) => void handleContinueEmail(e)}
                      onGoogleSignIn={handleGoogleSignIn}
                      onOpenSignUp={handleOpenSignUp}
                    />
                  )}

                  {view === 'signin-choose' && (
                    <SignInChooserStep
                      key="view-signin-choose"
                      direction={direction}
                      slideVariants={slideVariants}
                      email={email}
                      isUsernameSignIn={isUsernameSignIn}
                      loginIdentity={loginIdentity}
                      error={error}
                      signInOtpUnregistered={signInOtpUnregistered}
                      lockoutRemaining={lockoutRemaining}
                      isSendingSignInOtp={isSendingSignInOtp}
                      isSendingRecovery={isSendingRecovery}
                      isGoogleLoading={isGoogleLoading}
                      forgotPasswordCooldown={forgotPasswordCooldown}
                      onEditEmail={handleEditEmail}
                      onOpenSignUp={handleOpenSignUp}
                      onTransitionToView={transitionToView}
                      onSendSignInOtp={(navigateOnSuccess = true) => void handleSendSignInOtp(navigateOnSuccess)}
                      onGoogleSignIn={() => void handleGoogleSignIn()}
                      onForgotPassword={() => void handleForgotPassword()}
                    />
                  )}

                  {view === 'signin-password' && (
                    <SignInPasswordStep
                      key="view-signin-password"
                      direction={direction}
                      slideVariants={slideVariants}
                      email={email}
                      isUsernameSignIn={isUsernameSignIn}
                      loginIdentity={loginIdentity}
                      password={password}
                      showPassword={showPassword}
                      error={error}
                      passwordFailedRecovery={passwordFailedRecovery}
                      isEmailNotConfirmed={isEmailNotConfirmed}
                      lockoutRemaining={lockoutRemaining}
                      forgotPasswordCooldown={forgotPasswordCooldown}
                      isEmailLoading={isEmailLoading}
                      isGoogleLoading={isGoogleLoading}
                      isSendingRecovery={isSendingRecovery}
                      isSendingSignInOtp={isSendingSignInOtp}
                      isResendingConfirmation={isResendingConfirmation}
                      passwordInputRef={passwordInputRef}
                      onEditEmail={handleEditEmail}
                      onPasswordChange={(nextVal) => {
                        setPassword(nextVal);
                        if (error) setError(null);
                      }}
                      onToggleShowPassword={() => setShowPassword((prev) => !prev)}
                      onSubmitSignIn={handleSignIn}
                      onForgotPassword={() => void handleForgotPassword()}
                      onGoogleSignIn={() => void handleGoogleSignIn()}
                      onSendSignInOtp={(navigateOnSuccess = true) => void handleSendSignInOtp(navigateOnSuccess)}
                      onResendConfirmation={handleResendConfirmation}
                    />
                  )}

                  {view === 'signin-otp' && (
                    <SignInOtpStep
                      key="view-signin-otp"
                      direction={direction}
                      slideVariants={slideVariants}
                      email={email}
                      isUsernameSignIn={isUsernameSignIn}
                      loginIdentity={loginIdentity}
                      successNotice={successNotice}
                      error={error}
                      lockoutRemaining={lockoutRemaining}
                      otpCode={otpCode}
                      signInOtpCooldown={signInOtpCooldown}
                      isVerifyingOtp={isVerifyingOtp}
                      isSendingSignInOtp={isSendingSignInOtp}
                      onEditEmail={handleEditEmail}
                      onOtpChange={(next) => {
                        setOtpCode(next);
                        if (error) setError(null);
                      }}
                      onVerifySignInOtp={handleVerifySignInOtp}
                      onResendSignInOtp={() => void handleSendSignInOtp(false)}
                      onTransitionToView={transitionToView}
                    />
                  )}

                  {view === 'signin-recovery' && (
                    <SignInRecoveryStep
                      key="view-signin-recovery"
                      direction={direction}
                      slideVariants={slideVariants}
                      email={email}
                      isUsernameSignIn={isUsernameSignIn}
                      loginIdentity={loginIdentity}
                      successNotice={successNotice}
                      error={error}
                      recoveryOtpCode={recoveryOtpCode}
                      forgotPasswordCooldown={forgotPasswordCooldown}
                      isVerifyingRecoveryOtp={isVerifyingRecoveryOtp}
                      isSendingRecovery={isSendingRecovery}
                      onEditEmail={handleEditEmail}
                      onRecoveryOtpChange={(next) => {
                        setRecoveryOtpCode(next);
                        if (error) setError(null);
                      }}
                      onVerifyRecoveryOtp={handleVerifyRecoveryOtp}
                      onResendRecovery={() => void handleForgotPassword()}
                    />
                  )}

                  {view === 'signup' && (
                    <SignUpStep
                      key="view-signup"
                      direction={direction}
                      slideVariants={slideVariants}
                      fullName={fullName}
                      signupUsername={signupUsername}
                      usernameStatus={usernameStatus}
                      usernameStatusMessage={usernameStatusMessage}
                      signupWithoutEmail={signupWithoutEmail}
                      email={email}
                      password={password}
                      confirmPassword={confirmPassword}
                      showPassword={showPassword}
                      showConfirmPassword={showConfirmPassword}
                      agreedToTerms={agreedToTerms}
                      error={error}
                      successNotice={successNotice}
                      existingAccountNotice={existingAccountNotice}
                      signupRecoveryOptions={signupRecoveryOptions}
                      isEmailLoading={isEmailLoading}
                      isGoogleLoading={isGoogleLoading}
                      isSendingSignInOtp={isSendingSignInOtp}
                      isSendingRecovery={isSendingRecovery}
                      lockoutRemaining={lockoutRemaining}
                      forgotPasswordCooldown={forgotPasswordCooldown}
                      fullNameInputRef={fullNameInputRef}
                      signupUsernameInputRef={signupUsernameInputRef}
                      signupEmailInputRef={signupEmailInputRef}
                      signupPasswordInputRef={signupPasswordInputRef}
                      onGoogleSignIn={handleGoogleSignIn}
                      onSubmitSignUp={handleSignUp}
                      onExecuteSignUp={() => void executeSignUp()}
                      onFullNameChange={(nextVal) => {
                        setFullName(nextVal);
                        if (error) setError(null);
                      }}
                      onSignupUsernameChange={(nextVal) => {
                        const cleaned = nextVal.toLowerCase().replace(/\s+/g, '');
                        setSignupUsername(cleaned);
                        if (error) setError(null);
                      }}
                      onUsernameBlur={() => setUsernameTouched(true)}
                      onRetryUsernameCheck={async () => {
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
                      onToggleSignupWithoutEmail={() => {
                        setSignupWithoutEmail((prev) => !prev);
                        setError(null);
                        setExistingAccountNotice(false);
                      }}
                      onEmailChange={(nextVal) => {
                        setEmail(nextVal);
                        if (error) setError(null);
                      }}
                      onPasswordChange={(nextVal) => {
                        setPassword(nextVal);
                        if (error) setError(null);
                      }}
                      onToggleShowPassword={() => setShowPassword((prev) => !prev)}
                      onConfirmPasswordChange={(nextVal) => {
                        setConfirmPassword(nextVal);
                        if (error) setError(null);
                      }}
                      onToggleShowConfirmPassword={() => setShowConfirmPassword((prev) => !prev)}
                      onAgreedToTermsChange={(checked) => {
                        setAgreedToTerms(checked);
                        if (error) setError(null);
                      }}
                      onOpenLegalModal={setLegalModalType}
                      onExistingAccountOtp={(clean) => {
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
                      onExistingAccountRecovery={(clean) => {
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
                      onSwitchToSignIn={() => {
                        triggerHaptic('light');
                        setPassword('');
                        setConfirmPassword('');
                        transitionToView('signin-email', -1);
                      }}
                    />
                  )}

                  {view === 'verify-email' && (
                    <VerifyEmailWaitStep
                      key="view-verify-email"
                      direction={direction}
                      slideVariants={slideVariants}
                      email={email}
                      successNotice={successNotice}
                      error={error}
                      otpCode={otpCode}
                      resendCooldown={resendCooldown}
                      isVerifyingOtp={isVerifyingOtp}
                      isResendingConfirmation={isResendingConfirmation}
                      isCheckingVerification={isCheckingVerification}
                      onEditSignupEmail={() => {
                        triggerHaptic('light');
                        setOtpCode('');
                        transitionToView('signup', -1);
                      }}
                      onOtpChange={(next) => {
                        setOtpCode(next);
                        if (error) setError(null);
                      }}
                      onVerifySignupOtp={handleVerifySignupOtp}
                      onResendConfirmation={handleResendConfirmation}
                      onCheckVerificationManual={() => checkEmailVerificationStatus('manual')}
                      onEditEmail={handleEditEmail}
                    />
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
