import React, { useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import { hasVerifiedRealEmail } from '../utils/usernameUtils';
import { VerifyIdentityModal } from './VerifyIdentityModal';

const DISMISS_STORAGE_KEY = 'mindflow_unverified_banner_dismissed_v1';

const readDismissedState = (): boolean => {
  try {
    return window.sessionStorage.getItem(DISMISS_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
};

export interface UnverifiedAccountBannerProps {
  user: { email?: string | null; user_metadata?: Record<string, any> | null } | null | undefined;
  profile?: { email?: string | null } | null;
  placement: 'dashboard' | 'profile';
  onVerifyClick?: () => void;
}

/**
 * Subtle, non-blocking, session-dismissible soft banner/pill for unverified
 * basic_username accounts prompting 1-tap Email OTP verification.
 */
export const UnverifiedAccountBanner: React.FC<UnverifiedAccountBannerProps> = ({
  user,
  profile,
  placement,
  onVerifyClick,
}) => {
  const [dismissed, setDismissed] = useState<boolean>(readDismissedState);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);

  if (!user || hasVerifiedRealEmail(user as any, profile) || dismissed) {
    return null;
  }

  const handleDismiss = () => {
    triggerHaptic('light');
    setDismissed(true);
    try {
      window.sessionStorage.setItem(DISMISS_STORAGE_KEY, '1');
    } catch {
      // Ignore storage failures in restricted WebViews
    }
  };

  const handleVerify = () => {
    triggerHaptic('light');
    if (onVerifyClick) {
      onVerifyClick();
    } else {
      setIsVerifyModalOpen(true);
    }
  };

  return (
    <>
      <div
        role="region"
        aria-label="Account verification reminder"
        data-testid={`unverified-account-banner-${placement}`}
        className="w-full rounded-2xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/90 dark:border-amber-800/70 px-3.5 py-2.5 shadow-2xs flex items-center justify-between gap-2.5"
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="w-8 h-8 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-4 h-4" aria-hidden="true" />
          </div>
          <p className="text-xs sm:text-sm font-semibold text-amber-950 dark:text-amber-100 leading-snug">
            Secure your account —{' '}
            <span className="font-normal text-amber-900/90 dark:text-amber-200/90">
              Verify Email for password recovery &amp; paid courses
            </span>
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid={`unverified-banner-verify-btn-${placement}`}
            onClick={handleVerify}
            className="min-h-[44px] px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold active:scale-95 transition-all cursor-pointer whitespace-nowrap"
          >
            Verify
          </button>
          <button
            type="button"
            data-testid={`unverified-banner-dismiss-btn-${placement}`}
            onClick={handleDismiss}
            aria-label="Dismiss verification reminder"
            className="min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center text-amber-800/70 dark:text-amber-300/80 hover:bg-amber-100/80 dark:hover:bg-amber-900/40 active:scale-95 transition-all cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {!onVerifyClick && (
        <VerifyIdentityModal
          isOpen={isVerifyModalOpen}
          onClose={() => setIsVerifyModalOpen(false)}
          title="Secure Your Account"
          reason="Link and verify a real email address with a 6-digit code to enable Forgot Password recovery, Paid Course checkout, and Community posting."
        />
      )}
    </>
  );
};
