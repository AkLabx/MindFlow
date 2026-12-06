import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertCircle,
  AtSign,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  User,
} from 'lucide-react';
import { BrandSpinner } from '@/components/brand';
import { triggerHaptic } from '@/lib/haptics';
import { telemetry } from '@/lib/telemetry/telemetryService';
import { PasswordStrengthMeter } from '../PasswordStrengthMeter';
import {
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  type UsernameAvailabilityStatus,
} from '../../utils/usernameUtils';
import { GoogleIcon, type AuthSlideVariants } from './authTypesAndHelpers';

export interface SignUpStepProps {
  direction: 1 | -1;
  slideVariants: AuthSlideVariants;
  fullName: string;
  signupUsername: string;
  usernameStatus: UsernameAvailabilityStatus;
  usernameStatusMessage: string | null;
  signupWithoutEmail: boolean;
  email: string;
  password: string;
  confirmPassword: string;
  showPassword: boolean;
  showConfirmPassword: boolean;
  agreedToTerms: boolean;
  error: string | null;
  successNotice: string | null;
  existingAccountNotice: boolean;
  signupRecoveryOptions: { canRetry: boolean; suggestGoogleFallback: boolean } | null;
  isEmailLoading: boolean;
  isGoogleLoading: boolean;
  isSendingSignInOtp: boolean;
  isSendingRecovery: boolean;
  lockoutRemaining: number;
  forgotPasswordCooldown: number;
  fullNameInputRef: React.RefObject<HTMLInputElement | null>;
  signupUsernameInputRef: React.RefObject<HTMLInputElement | null>;
  signupEmailInputRef: React.RefObject<HTMLInputElement | null>;
  signupPasswordInputRef: React.RefObject<HTMLInputElement | null>;
  onGoogleSignIn: () => void;
  onSubmitSignUp: (e: React.FormEvent) => void;
  onExecuteSignUp: () => void;
  onFullNameChange: (nextVal: string) => void;
  onSignupUsernameChange: (nextVal: string) => void;
  onUsernameBlur: () => void;
  onRetryUsernameCheck: () => void;
  onToggleSignupWithoutEmail: () => void;
  onEmailChange: (nextVal: string) => void;
  onPasswordChange: (nextVal: string) => void;
  onToggleShowPassword: () => void;
  onConfirmPasswordChange: (nextVal: string) => void;
  onToggleShowConfirmPassword: () => void;
  onAgreedToTermsChange: (checked: boolean) => void;
  onOpenLegalModal: (type: 'terms' | 'privacy') => void;
  onExistingAccountOtp: (cleanEmail: string) => void;
  onExistingAccountRecovery: (cleanEmail: string) => void;
  onSwitchToSignIn: () => void;
}

export const SignUpStep: React.FC<SignUpStepProps> = ({
  direction,
  slideVariants,
  fullName,
  signupUsername,
  usernameStatus,
  usernameStatusMessage,
  signupWithoutEmail,
  email,
  password,
  confirmPassword,
  showPassword,
  showConfirmPassword,
  agreedToTerms,
  error,
  successNotice,
  existingAccountNotice,
  signupRecoveryOptions,
  isEmailLoading,
  isGoogleLoading,
  isSendingSignInOtp,
  isSendingRecovery,
  lockoutRemaining,
  forgotPasswordCooldown,
  fullNameInputRef,
  signupUsernameInputRef,
  signupEmailInputRef,
  signupPasswordInputRef,
  onGoogleSignIn,
  onSubmitSignUp,
  onExecuteSignUp,
  onFullNameChange,
  onSignupUsernameChange,
  onUsernameBlur,
  onRetryUsernameCheck,
  onToggleSignupWithoutEmail,
  onEmailChange,
  onPasswordChange,
  onToggleShowPassword,
  onConfirmPasswordChange,
  onToggleShowConfirmPassword,
  onAgreedToTermsChange,
  onOpenLegalModal,
  onExistingAccountOtp,
  onExistingAccountRecovery,
  onSwitchToSignIn,
}) => (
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
        onGoogleSignIn();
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

    <form onSubmit={onSubmitSignUp} noValidate className="space-y-3.5">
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
            onChange={(e) => onFullNameChange(e.target.value)}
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
            onChange={(e) => onSignupUsernameChange(e.target.value)}
            onBlur={onUsernameBlur}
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
                onClick={onRetryUsernameCheck}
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
              onToggleSignupWithoutEmail();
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
              onChange={(e) => onEmailChange(e.target.value)}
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
            onChange={(e) => onPasswordChange(e.target.value)}
            placeholder="At least 8 characters"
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
            onChange={(e) => onConfirmPasswordChange(e.target.value)}
            placeholder="Re-enter password"
            className="select-text block w-full pl-10 pr-12 min-h-[48px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-base sm:text-sm focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 transition-all shadow-sm"
          />
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onToggleShowConfirmPassword();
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
                onAgreedToTermsChange(e.target.checked);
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
              onOpenLegalModal('terms');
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
              onOpenLegalModal('privacy');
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
                      onGoogleSignIn();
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
                      onExistingAccountOtp(clean);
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
                      onExistingAccountRecovery(clean);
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
                      onExecuteSignUp();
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
                      onGoogleSignIn();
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
        onClick={onSwitchToSignIn}
        className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/90 bg-slate-50/70 dark:bg-slate-800/50 hover:bg-slate-100/80 dark:hover:bg-slate-800 text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
      >
        <span>Already have an account?</span>
        <span className="font-semibold text-indigo-600 dark:text-indigo-400">Sign In</span>
      </button>
    </div>
  </motion.div>
);
