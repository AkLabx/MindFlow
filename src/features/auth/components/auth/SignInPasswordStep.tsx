import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertCircle, Clock, Eye, EyeOff, KeyRound, Lock, Mail, RefreshCw } from 'lucide-react';
import { BrandSpinner } from '@/components/brand';
import { triggerHaptic } from '@/lib/haptics';
import {
  GoogleIcon,
  ReadOnlyEmailField,
  type AuthSlideVariants,
  type ResolvedLoginIdentity,
} from './authTypesAndHelpers';

export interface SignInPasswordStepProps {
  direction: 1 | -1;
  slideVariants: AuthSlideVariants;
  email: string;
  isUsernameSignIn: boolean;
  loginIdentity: ResolvedLoginIdentity | null;
  password: string;
  showPassword: boolean;
  error: string | null;
  passwordFailedRecovery: boolean;
  isEmailNotConfirmed: boolean | undefined;
  lockoutRemaining: number;
  forgotPasswordCooldown: number;
  isEmailLoading: boolean;
  isGoogleLoading: boolean;
  isSendingRecovery: boolean;
  isSendingSignInOtp: boolean;
  isResendingConfirmation: boolean;
  passwordInputRef: React.RefObject<HTMLInputElement | null>;
  onEditEmail: () => void;
  onPasswordChange: (nextVal: string) => void;
  onToggleShowPassword: () => void;
  onSubmitSignIn: (e: React.FormEvent) => void;
  onForgotPassword: () => void;
  onGoogleSignIn: () => void;
  onSendSignInOtp: (navigateOnSuccess?: boolean) => void;
  onResendConfirmation: () => void;
}

export const SignInPasswordStep: React.FC<SignInPasswordStepProps> = ({
  direction,
  slideVariants,
  email,
  isUsernameSignIn,
  loginIdentity,
  password,
  showPassword,
  error,
  passwordFailedRecovery,
  isEmailNotConfirmed,
  lockoutRemaining,
  forgotPasswordCooldown,
  isEmailLoading,
  isGoogleLoading,
  isSendingRecovery,
  isSendingSignInOtp,
  isResendingConfirmation,
  passwordInputRef,
  onEditEmail,
  onPasswordChange,
  onToggleShowPassword,
  onSubmitSignIn,
  onForgotPassword,
  onGoogleSignIn,
  onSendSignInOtp,
  onResendConfirmation,
}) => (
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
      onChangeEmail={onEditEmail}
    />

    <form onSubmit={onSubmitSignIn} noValidate className="space-y-4">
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
              onClick={onForgotPassword}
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
            onChange={(e) => onPasswordChange(e.target.value)}
            aria-invalid={error ? 'true' : undefined}
            placeholder="Enter your password"
            className="select-text block w-full pl-10 pr-12 min-h-[48px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-base sm:text-sm focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 transition-all shadow-sm"
          />
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onToggleShowPassword();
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
                    onGoogleSignIn();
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
                    onSendSignInOtp(true);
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
                onClick={onResendConfirmation}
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
            onSendSignInOtp(true);
          }}
          disabled={isSendingSignInOtp || isEmailLoading}
          className="min-h-[44px] px-3 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 active:scale-95 transition-all"
        >
          {isSendingSignInOtp ? 'Sending 6-Digit Code...' : 'Login with Email OTP instead'}
        </button>
      </div>
    )}
  </motion.div>
);
