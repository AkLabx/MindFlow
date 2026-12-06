import React from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, ArrowLeft, CheckCircle2, RefreshCw } from 'lucide-react';
import { BrandSpinner } from '@/components/brand';
import { EmailOtpInput } from '../EmailOtpInput';
import { ReadOnlyEmailField, type AuthSlideVariants } from './authTypesAndHelpers';

export interface VerifyEmailWaitStepProps {
  direction: 1 | -1;
  slideVariants: AuthSlideVariants;
  email: string;
  successNotice: string | null;
  error: string | null;
  otpCode: string;
  resendCooldown: number;
  isVerifyingOtp: boolean;
  isResendingConfirmation: boolean;
  isCheckingVerification: boolean;
  onEditSignupEmail: () => void;
  onOtpChange: (nextVal: string) => void;
  onVerifySignupOtp: (rawCode: string) => void;
  onResendConfirmation: () => void;
  onCheckVerificationManual: () => void;
  onEditEmail: () => void;
}

export const VerifyEmailWaitStep: React.FC<VerifyEmailWaitStepProps> = ({
  direction,
  slideVariants,
  email,
  successNotice,
  error,
  otpCode,
  resendCooldown,
  isVerifyingOtp,
  isResendingConfirmation,
  isCheckingVerification,
  onEditSignupEmail,
  onOtpChange,
  onVerifySignupOtp,
  onResendConfirmation,
  onCheckVerificationManual,
  onEditEmail,
}) => (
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
      onChangeEmail={onEditSignupEmail}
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
      onChange={onOtpChange}
      onSubmit={onVerifySignupOtp}
      onResend={onResendConfirmation}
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
        onClick={onCheckVerificationManual}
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
        onClick={onEditEmail}
        className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold text-xs hover:bg-slate-50 dark:hover:bg-slate-700 active:scale-95 transition-all flex items-center justify-center gap-1.5"
      >
        <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Change Email</span>
      </button>
    </div>
  </motion.div>
);
