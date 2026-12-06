import React, { useId } from 'react';
import { AtSign, Mail } from 'lucide-react';
import type { Variants } from 'framer-motion';

export type AuthView =
  | 'signin-email'
  | 'signin-choose'
  | 'signin-password'
  | 'signin-otp'
  | 'signin-recovery'
  | 'signup'
  | 'verify-email';

export interface RateLimitState {
  attempts: number;
  lockedUntil: number | null;
}

export const RATE_LIMIT_KEY = 'mindflow_auth_rate_limit';
export const MAX_ATTEMPTS = 5;
export const LOCKOUT_SECONDS = 30;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const getStoredRateLimit = (): RateLimitState => {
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

export const recordFailedAttempt = (): RateLimitState => {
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

export const clearRateLimit = () => {
  try {
    localStorage.removeItem(RATE_LIMIT_KEY);
  } catch {
    // ignore
  }
};

export interface ResolvedLoginIdentity {
  mode: 'email' | 'username';
  resolvedEmail: string;
  username: string | null;
  maskedEmail: string | null;
  hasPassword: boolean;
  hasGoogle: boolean;
  hasRealEmail: boolean;
}

export interface ReadOnlyEmailFieldProps {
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
export const ReadOnlyEmailField: React.FC<ReadOnlyEmailFieldProps> = ({
  email,
  mode = 'email',
  maskedHint,
  onChangeEmail,
  changeLabel = 'Change',
}) => {
  const fieldId = useId();
  const isUsernameMode = mode === 'username';
  const displayValue = isUsernameMode ? `@${email.replace(/^@+/, '')}` : email;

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

export const GoogleIcon: React.FC = () => (
  <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <path d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12s5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24s8.955,20,20,20s20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z" fill="#FFC107" />
    <path d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z" fill="#FF3D00" />
    <path d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36c-5.222,0-9.657-3.356-11.303-7.962l-6.571,4.819C9.656,39.663,16.318,44,24,44z" fill="#4CAF50" />
    <path d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.574l6.19,5.238C41.38,34.464,44,29.561,44,24C44,22.659,43.862,21.35,43.611,20.083z" fill="#1976D2" />
  </svg>
);

export type AuthSlideVariants = Variants;
