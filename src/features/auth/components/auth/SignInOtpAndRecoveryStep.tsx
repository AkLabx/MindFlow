import React from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import { EmailOtpInput } from '../EmailOtpInput';
import {
  ReadOnlyEmailField,
  type AuthSlideVariants,
  type AuthView,
  type ResolvedLoginIdentity,
} from './authTypesAndHelpers';

export interface SignInOtpStepProps {
  direction: 1 | -1;
  slideVariants: AuthSlideVariants;
  email: string;
  isUsernameSignIn: boolean;
  loginIdentity: ResolvedLoginIdentity | null;
  successNotice: string | null;
  error: string | null;
  lockoutRemaining: number;
  otpCode: string;
  signInOtpCooldown: number;
  isVerifyingOtp: boolean;
  isSendingSignInOtp: boolean;
  onEditEmail: () => void;
  onOtpChange: (nextVal: string) => void;
  onVerifySignInOtp: (rawCode: string) => void;
  onResendSignInOtp: () => void;
  onTransitionToView: (nextView: AuthView, dir: 1 | -1) => void;
}

export const SignInOtpStep: React.FC<SignInOtpStepProps> = ({
  direction,
  slideVariants,
  email,
  isUsernameSignIn,
  loginIdentity,
  successNotice,
  error,
  lockoutRemaining,
  otpCode,
  signInOtpCooldown,
  isVerifyingOtp,
  isSendingSignInOtp,
  onEditEmail,
  onOtpChange,
  onVerifySignInOtp,
  onResendSignInOtp,
  onTransitionToView,
}) => (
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
      onChangeEmail={onEditEmail}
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
      onChange={onOtpChange}
      onSubmit={onVerifySignInOtp}
      onResend={onResendSignInOtp}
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
            onTransitionToView('signin-password', -1);
          }}
          className="min-h-[44px] px-3 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-95 transition-all"
        >
          Login with Password instead
        </button>
      </div>
    )}
  </motion.div>
);

export interface SignInRecoveryStepProps {
  direction: 1 | -1;
  slideVariants: AuthSlideVariants;
  email: string;
  isUsernameSignIn: boolean;
  loginIdentity: ResolvedLoginIdentity | null;
  successNotice: string | null;
  error: string | null;
  recoveryOtpCode: string;
  forgotPasswordCooldown: number;
  isVerifyingRecoveryOtp: boolean;
  isSendingRecovery: boolean;
  onEditEmail: () => void;
  onRecoveryOtpChange: (nextVal: string) => void;
  onVerifyRecoveryOtp: (rawCode: string) => void;
  onResendRecovery: () => void;
}

export const SignInRecoveryStep: React.FC<SignInRecoveryStepProps> = ({
  direction,
  slideVariants,
  email,
  isUsernameSignIn,
  loginIdentity,
  successNotice,
  error,
  recoveryOtpCode,
  forgotPasswordCooldown,
  isVerifyingRecoveryOtp,
  isSendingRecovery,
  onEditEmail,
  onRecoveryOtpChange,
  onVerifyRecoveryOtp,
  onResendRecovery,
}) => (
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
      onChangeEmail={onEditEmail}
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
      onChange={onRecoveryOtpChange}
      onSubmit={onVerifyRecoveryOtp}
      onResend={onResendRecovery}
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
);
