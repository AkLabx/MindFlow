import React, { useEffect, useId, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { AlertCircle, AtSign, CheckCircle2, Loader2, Sparkles } from 'lucide-react';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { DB_TABLES } from '@/config/dbTables';
import { triggerHaptic } from '@/lib/haptics';
import { supabase } from '@/lib/supabase';
import { useNotificationStore } from '@/stores/useNotificationStore';
import type { AuthProfile } from '../context/AuthContext';
import {
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  type UsernameAvailabilityStatus,
  checkUsernameAvailability,
  markOAuthUsernameConfirmedLocally,
  normalizeUsernameInput,
  validateUsernameFormat,
} from '../utils/usernameUtils';

interface GoogleUsernameClaimDialogProps {
  isOpen: boolean;
  user: User | null;
  profile: AuthProfile | null;
  onConfirmed: () => void;
  refreshUser: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

/**
 * One-time modal confirmation shown to newly created Google OAuth accounts so students
 * can review or claim a personalized `@username` right after first sign-in.
 */
export const GoogleUsernameClaimDialog: React.FC<GoogleUsernameClaimDialogProps> = ({
  isOpen,
  user,
  profile,
  onConfirmed,
  refreshUser,
  refreshProfile,
}) => {
  const titleId = useId();
  const descId = useId();
  const hintId = useId();
  const statusId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const checkSeqRef = useRef(0);
  const { showToast } = useNotificationStore();

  const currentClean = normalizeUsernameInput(profile?.username || '');
  const [draft, setDraft] = useState(currentClean);
  const [touched, setTouched] = useState(false);
  const [status, setStatus] = useState<UsernameAvailabilityStatus>('current');
  const [statusMessage, setStatusMessage] = useState<string | null>(
    currentClean ? `@${currentClean} is reserved for your account.` : null
  );
  const [submitting, setSubmitting] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    if (!isOpen) {
      setTouched(false);
      setSubmitting(false);
      return;
    }
    if (!touched && currentClean) {
      setDraft(currentClean);
      setStatus('current');
      setStatusMessage(`@${currentClean} is ready for your account.`);
    }
  }, [isOpen, currentClean, touched]);

  useEffect(() => {
    if (!isOpen) return;

    const clean = normalizeUsernameInput(draft);
    if (!clean) {
      checkSeqRef.current += 1;
      setStatus('invalid');
      setStatusMessage('Please enter a username.');
      return;
    }

    const formatCheck = validateUsernameFormat(clean);
    if (!formatCheck.valid) {
      checkSeqRef.current += 1;
      setStatus(formatCheck.reason === 'reserved' ? 'reserved' : 'invalid');
      setStatusMessage(formatCheck.message);
      return;
    }

    if (clean === currentClean) {
      checkSeqRef.current += 1;
      setStatus('current');
      setStatusMessage(`@${clean} is ready for your account.`);
      return;
    }

    const controller = new AbortController();
    const seq = ++checkSeqRef.current;
    setStatus('checking');
    setStatusMessage('Checking availability...');

    const timer = window.setTimeout(async () => {
      const result = await checkUsernameAvailability(clean, {
        signal: controller.signal,
        unavailableFallbackMessage: 'Could not verify availability right now.',
      });
      if (controller.signal.aborted || seq !== checkSeqRef.current) return;
      setStatus(result.status);
      setStatusMessage(result.message);
    }, 350);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [draft, isOpen, currentClean, retryNonce]);

  const handleDismissAsOneTime = () => {
    if (submitting) return;
    if (user?.id) {
      markOAuthUsernameConfirmedLocally(user.id);
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        supabase.auth
          .updateUser({
            data: {
              ...(currentClean ? { username: currentClean } : {}),
              username_confirmed: true,
            },
          })
          .catch(() => {});
      }
    }
    onConfirmed();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id || submitting) return;

    const formatCheck = validateUsernameFormat(draft);
    if (!formatCheck.valid) {
      setStatus(formatCheck.reason === 'reserved' ? 'reserved' : 'invalid');
      setStatusMessage(formatCheck.message);
      triggerHaptic('error');
      inputRef.current?.focus();
      return;
    }

    const clean = formatCheck.normalized;
    checkSeqRef.current += 1;
    setSubmitting(true);

    try {
      const isChangingHandle = clean !== currentClean;

      if (isChangingHandle && status !== 'available') {
        const preflight = await checkUsernameAvailability(clean, {
          unavailableFallbackMessage: 'Could not verify availability right now.',
        });
        setStatus(preflight.status);
        setStatusMessage(preflight.message);
        if (!preflight.available) {
          triggerHaptic('error');
          inputRef.current?.focus();
          return;
        }
      }

      if (isChangingHandle) {
        const { error: updateErr } = await supabase
          .from(DB_TABLES.USER.PROFILES)
          .update({ username: clean })
          .eq('id', user.id);

        if (updateErr) {
          if (updateErr.code === '23505') {
            setStatus('taken');
            setStatusMessage(`@${clean} is already taken.`);
          } else {
            setStatus('error');
            setStatusMessage(updateErr.message || 'Could not claim this username. Please try again.');
          }
          triggerHaptic('error');
          inputRef.current?.focus();
          return;
        }
      }

      markOAuthUsernameConfirmedLocally(user.id);
      await supabase.auth
        .updateUser({
          data: {
            username: clean,
            username_confirmed: true,
          },
        })
        .catch(() => {});

      await refreshUser().catch(() => {});
      await refreshProfile().catch(() => {});

      triggerHaptic('success');
      showToast({
        title: isChangingHandle ? 'Username Claimed' : 'Username Confirmed',
        message: `You're all set as @${clean}!`,
        variant: 'success',
      });
      onConfirmed();
    } catch (err: any) {
      setStatus('error');
      setStatusMessage(err?.message || 'Unable to save username right now.');
      triggerHaptic('error');
    } finally {
      setSubmitting(false);
    }
  };

  const cleanDraft = normalizeUsernameInput(draft);
  const isChanging = cleanDraft !== currentClean;
  const isBlockedStatus = status === 'taken' || status === 'reserved' || status === 'invalid';

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={handleDismissAsOneTime}
      variant="center"
      dismissible={!submitting}
      ariaLabelledBy={titleId}
      ariaDescribedBy={descId}
      initialFocusRef={inputRef}
      dataTestId="google-username-claim-dialog"
      className="max-w-md w-full"
      panelClassName="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl w-full border border-slate-200 dark:border-slate-800 overflow-hidden"
    >
      <form onSubmit={handleSubmit} noValidate className="p-6 space-y-5">
        <div className="space-y-2 text-center">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
            <Sparkles className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1
            id={titleId}
            className="text-xl font-bold text-slate-900 dark:text-white tracking-tight"
          >
            Choose Your @username
          </h1>
          <p
            id={descId}
            className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed"
          >
            Welcome to MindFlow! Keep your suggested handle or personalize how friends and study groups find you.
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label
              htmlFor="google-claim-username-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Username
            </label>
            <span
              id={hintId}
              className="text-[11px] text-slate-500 dark:text-slate-400"
            >
              {USERNAME_MIN_LENGTH}–{USERNAME_MAX_LENGTH} chars (a-z, 0-9, _, .)
            </span>
          </div>

          <div className="relative flex items-center">
            <AtSign
              className="w-4 h-4 text-indigo-500 dark:text-indigo-400 absolute left-3.5 pointer-events-none"
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              id="google-claim-username-input"
              data-testid="google-claim-username-input"
              name="username"
              type="text"
              autoComplete="username"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              minLength={USERNAME_MIN_LENGTH}
              maxLength={USERNAME_MAX_LENGTH}
              value={draft}
              onChange={(e) => {
                setTouched(true);
                setDraft(e.target.value.toLowerCase().replace(/\s+/g, ''));
              }}
              aria-describedby={statusMessage ? `${hintId} ${statusId}` : hintId}
              aria-invalid={isBlockedStatus ? 'true' : 'false'}
              placeholder="e.g. aarav_sharma"
              className={`select-text block w-full pl-10 pr-10 min-h-[48px] bg-white dark:bg-slate-800 border rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-base sm:text-sm focus:outline-none focus:ring-2 transition-all shadow-sm ${
                status === 'available' || status === 'current'
                  ? 'border-emerald-500 focus:border-emerald-600 focus:ring-emerald-500/20'
                  : isBlockedStatus
                  ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
                  : 'border-slate-200 dark:border-slate-700 focus:border-indigo-600 focus:ring-indigo-600/20'
              }`}
            />
            <span className="absolute right-3.5 flex items-center pointer-events-none" aria-hidden="true">
              {status === 'checking' && <Loader2 className="w-4 h-4 text-indigo-500 animate-spin" />}
              {(status === 'available' || status === 'current') && (
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              )}
              {isBlockedStatus && <AlertCircle className="w-4 h-4 text-rose-500" />}
            </span>
          </div>

          {statusMessage && (
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <p
                id={statusId}
                data-testid="google-claim-username-status"
                role={status === 'error' || isBlockedStatus ? 'alert' : 'status'}
                aria-live="polite"
                className={`text-xs font-medium ${
                  status === 'available' || status === 'current'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : status === 'checking'
                    ? 'text-slate-500 dark:text-slate-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {statusMessage}
              </p>
              {status === 'error' && (
                <button
                  type="button"
                  data-testid="google-claim-username-retry"
                  onClick={() => setRetryNonce((n) => n + 1)}
                  className="min-h-[44px] px-2.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline active:scale-95 shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2.5 pt-1">
          <button
            type="submit"
            data-testid="google-claim-submit-btn"
            disabled={submitting || isBlockedStatus}
            className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-95 transition-all cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Saving...</span>
              </>
            ) : isChanging && cleanDraft ? (
              <span>Claim @{cleanDraft}</span>
            ) : (
              <span>Keep @{currentClean || cleanDraft}</span>
            )}
          </button>

          <button
            type="button"
            data-testid="google-claim-skip-btn"
            onClick={handleDismissAsOneTime}
            disabled={submitting}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium text-sm active:scale-95 transition-all cursor-pointer"
          >
            Skip for Now
          </button>
        </div>
      </form>
    </NativeDialog>
  );
};
