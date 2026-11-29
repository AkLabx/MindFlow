import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Mail, ShieldCheck, X } from 'lucide-react';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { BrandSpinner } from '@/components/brand';
import { triggerHaptic } from '@/lib/haptics';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { useAuth } from '../context/AuthContext';
import { hasVerifiedRealEmail } from '../utils/usernameUtils';
import { EmailOtpInput } from './EmailOtpInput';
import {
  getIdentityVerificationAdapter,
  type VerificationChannel,
} from '../services/identityVerificationService';

export interface VerifyIdentityModalProps {
  isOpen: boolean;
  onClose: () => void;
  channel?: VerificationChannel;
  title?: string;
  reason?: string;
  initialTarget?: string;
  onVerified?: (verifiedTarget: string) => void | Promise<void>;
}

export const VerifyIdentityModal: React.FC<VerifyIdentityModalProps> = ({
  isOpen,
  onClose,
  channel = 'email_otp',
  title = 'Verify Your Email',
  reason = 'Link and verify a real email address to unlock Email sign-in, Forgot Password recovery, and Paid Course checkout.',
  initialTarget = '',
  onVerified,
}) => {
  let auth: ReturnType<typeof useAuth> | null = null;
  try {
    auth = useAuth();
  } catch {
    auth = null;
  }
  const refreshUser = auth?.refreshUser;
  const refreshProfile = auth?.refreshProfile;
  const showToast = useNotificationStore((state) => state.showToast);
  const adapter = getIdentityVerificationAdapter(channel);

  const [step, setStep] = useState<'enter' | 'otp'>('enter');
  const [target, setTarget] = useState(initialTarget);
  const [otpCode, setOtpCode] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setStep('enter');
    setTarget(initialTarget);
    setOtpCode('');
    setError(null);
    setStatusMessage(null);
  }, [isOpen, initialTarget]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((prev) => prev - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const handleSendCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isSending || cooldown > 0) return;
    setError(null);
    setStatusMessage(null);
    setIsSending(true);
    try {
      const result = await adapter.sendCode(target);
      setTarget(result.normalizedTarget);
      setStatusMessage(result.message);
      setStep('otp');
      setOtpCode('');
      setCooldown(60);
      triggerHaptic('success');
    } catch (err: any) {
      setError(err?.message || 'Could not send verification code.');
      triggerHaptic('error');
    } finally {
      setIsSending(false);
    }
  };

  const handleVerifyCode = async (code: string) => {
    if (isVerifying) return;
    setError(null);
    setIsVerifying(true);
    try {
      const result = await adapter.verifyCode(target, code);
      await Promise.allSettled([
        refreshUser?.(),
        refreshProfile?.(),
      ]);
      triggerHaptic('success');
      showToast({
        variant: 'success',
        title: 'Email Verified & Linked',
        message: `${result.normalizedTarget} is now linked to your account.`,
      });
      await onVerified?.(result.normalizedTarget);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not verify code.');
      triggerHaptic('error');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={() => {
        if (!isSending && !isVerifying) onClose();
      }}
      variant="bottom-sheet"
      ariaLabelledBy="verify-identity-modal-title"
      dataTestId="verify-identity-modal"
      className="sm:max-w-md sm:mx-auto"
      panelClassName="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2
              id="verify-identity-modal-title"
              className="text-base font-extrabold text-slate-900 dark:text-white truncate"
            >
              {title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {adapter.label}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!isSending && !isVerifying) onClose();
          }}
          disabled={isSending || isVerifying}
          aria-label="Close verification dialog"
          className="min-w-[44px] min-h-[44px] -mr-2 -mt-1 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        {reason}
      </p>

      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-2 p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" aria-hidden="true" />
          <span>{statusMessage}</span>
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

      {step === 'enter' ? (
        <form onSubmit={(e) => void handleSendCode(e)} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="verify-identity-email-input"
              className="block text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider mb-1.5"
            >
              Email Address
            </label>
            <div className="relative flex items-center">
              <Mail
                className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="verify-identity-email-input"
                data-testid="verify-identity-email-input"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={target}
                onChange={(e) => {
                  setTarget(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="you@example.com"
                className="select-text block w-full pl-10 pr-4 min-h-[48px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-sm focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 transition-all"
              />
            </div>
          </div>

          <button
            type="submit"
            data-testid="verify-identity-send-btn"
            disabled={isSending || !adapter.isAvailable}
            className="w-full min-h-[48px] px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-md shadow-indigo-500/20 active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer"
          >
            {isSending ? (
              <>
                <BrandSpinner variant="inline" size="sm" />
                <span>Sending 6-Digit Code...</span>
              </>
            ) : (
              <span>Send 6-Digit Verification Code</span>
            )}
          </button>
        </form>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs">
            <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
              {target}
            </span>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setStep('enter');
                setOtpCode('');
                setError(null);
              }}
              className="min-h-[44px] px-2.5 text-indigo-600 dark:text-indigo-400 font-bold hover:underline active:scale-95 shrink-0 cursor-pointer"
            >
              Change
            </button>
          </div>

          <EmailOtpInput
            autoFocus
            value={otpCode}
            onChange={(next) => {
              setOtpCode(next);
              if (error) setError(null);
            }}
            onSubmit={handleVerifyCode}
            onResend={() => void handleSendCode()}
            resendCooldown={cooldown}
            isVerifying={isVerifying}
            isResending={isSending}
            label="6-Digit Email Verification Code"
            hint={`Enter the 6-digit code sent to ${target}.`}
            submitLabel="Verify & Link Email"
            verifyingLabel="Verifying..."
            resendLabel="Resend Code"
            error={error}
            testIdPrefix="verify-identity-otp"
          />
        </div>
      )}
    </NativeDialog>
  );
};

export interface VerificationGateOptions {
  title?: string;
  reason?: string;
}

/**
 * Reusable progressive-verification gate hook for write actions (Community posts/comments,
 * Chat messages/reactions, Paid Checkout). Read/browse stays 0ms instant; unverified
 * basic_username accounts are prompted with VerifyIdentityModal (email_otp) before mutating.
 */
export const useVerificationGate = (
  user: { email?: string | null; user_metadata?: Record<string, any> | null } | null | undefined,
  profile?: { email?: string | null } | null
) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalTitle, setModalTitle] = useState('Verify Your Email');
  const [modalReason, setModalReason] = useState(
    'Verify a real email address with a 6-digit code to unlock posting, commenting, and chat messaging.'
  );
  const [justVerified, setJustVerified] = useState(false);
  const pendingActionRef = useRef<(() => void | Promise<void>) | null>(null);

  const isVerified = justVerified || hasVerifiedRealEmail(user as any, profile);

  const requireVerified = useCallback(
    (action: () => void | Promise<void>, options?: VerificationGateOptions): boolean => {
      if (isVerified) {
        void action();
        return true;
      }
      pendingActionRef.current = action;
      if (options?.title) setModalTitle(options.title);
      if (options?.reason) setModalReason(options.reason);
      setIsModalOpen(true);
      return false;
    },
    [isVerified]
  );

  const closeModal = useCallback(() => {
    pendingActionRef.current = null;
    setIsModalOpen(false);
  }, []);

  const handleVerified = useCallback(async () => {
    setJustVerified(true);
    const pending = pendingActionRef.current;
    pendingActionRef.current = null;
    if (pending) {
      await pending();
    }
  }, []);

  return {
    isVerified,
    isModalOpen,
    modalTitle,
    modalReason,
    requireVerified,
    closeModal,
    handleVerified,
  };
};
