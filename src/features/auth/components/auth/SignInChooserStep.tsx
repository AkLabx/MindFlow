import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertCircle, ChevronRight, Clock, Info, KeyRound, Lock } from 'lucide-react';
import { BrandSpinner } from '@/components/brand';
import { triggerHaptic } from '@/lib/haptics';
import {
  GoogleIcon,
  ReadOnlyEmailField,
  type AuthSlideVariants,
  type AuthView,
  type ResolvedLoginIdentity,
} from './authTypesAndHelpers';

export interface SignInChooserStepProps {
  direction: 1 | -1;
  slideVariants: AuthSlideVariants;
  email: string;
  isUsernameSignIn: boolean;
  loginIdentity: ResolvedLoginIdentity | null;
  error: string | null;
  signInOtpUnregistered: boolean;
  lockoutRemaining: number;
  isSendingSignInOtp: boolean;
  isSendingRecovery: boolean;
  isGoogleLoading: boolean;
  forgotPasswordCooldown: number;
  onEditEmail: () => void;
  onOpenSignUp: () => void;
  onTransitionToView: (nextView: AuthView, dir: 1 | -1) => void;
  onSendSignInOtp: (navigateOnSuccess?: boolean) => void;
  onGoogleSignIn: () => void;
  onForgotPassword: () => void;
}

export const SignInChooserStep: React.FC<SignInChooserStepProps> = ({
  direction,
  slideVariants,
  email,
  isUsernameSignIn,
  loginIdentity,
  error,
  signInOtpUnregistered,
  lockoutRemaining,
  isSendingSignInOtp,
  isSendingRecovery,
  isGoogleLoading,
  forgotPasswordCooldown,
  onEditEmail,
  onOpenSignUp,
  onTransitionToView,
  onSendSignInOtp,
  onGoogleSignIn,
  onForgotPassword,
}) => (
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
      onChangeEmail={onEditEmail}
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
              onClick={onOpenSignUp}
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
            onTransitionToView('signin-password', 1);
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
            onSendSignInOtp(true);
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
            onGoogleSignIn();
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
            onClick={onForgotPassword}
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
              onTransitionToView('signin-password', 1);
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
              onSendSignInOtp(true);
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
                onGoogleSignIn();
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
            onClick={onForgotPassword}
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
);
