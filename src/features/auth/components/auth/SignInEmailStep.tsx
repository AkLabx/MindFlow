import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertCircle, AtSign, Mail } from 'lucide-react';
import { BrandSpinner } from '@/components/brand';
import { triggerHaptic } from '@/lib/haptics';
import { GoogleIcon, type AuthSlideVariants } from './authTypesAndHelpers';

export interface SignInEmailStepProps {
  direction: 1 | -1;
  slideVariants: AuthSlideVariants;
  identifier: string;
  error: string | null;
  isEmailLoading: boolean;
  isGoogleLoading: boolean;
  isResolvingIdentifier: boolean;
  emailInputRef: React.RefObject<HTMLInputElement | null>;
  onIdentifierChange: (nextVal: string) => void;
  onContinueEmail: (e: React.FormEvent) => void;
  onGoogleSignIn: () => void;
  onOpenSignUp: () => void;
}

export const SignInEmailStep: React.FC<SignInEmailStepProps> = ({
  direction,
  slideVariants,
  identifier,
  error,
  isEmailLoading,
  isGoogleLoading,
  isResolvingIdentifier,
  emailInputRef,
  onIdentifierChange,
  onContinueEmail,
  onGoogleSignIn,
  onOpenSignUp,
}) => (
  /* ================= SCREEN 1: SIGN IN HOME ================= */
  <motion.div
    key="view-signin-email"
    custom={direction}
    variants={slideVariants}
    initial="enter"
    animate="center"
    exit="exit"
    transition={{ duration: 0.2, ease: 'easeOut' }}
    data-testid="auth-view-signin-email"
    className="w-full flex flex-col gap-4"
  >
    {/* Google OAuth */}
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
          <span>Continue with Google</span>
        </>
      )}
    </button>

    <div className="relative">
      <div aria-hidden="true" className="absolute inset-0 flex items-center">
        <div className="w-full border-t border-slate-200 dark:border-slate-800" />
      </div>
      <div className="relative flex justify-center text-xs">
        <span className="px-3 bg-white dark:bg-slate-900 text-slate-400 font-medium">
          or continue with email or username
        </span>
      </div>
    </div>

    <form onSubmit={onContinueEmail} noValidate className="space-y-4">
      <div>
        <label
          htmlFor="email-input"
          className="block text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 mb-1.5"
        >
          Email or Username
        </label>
        <div className="relative flex items-center">
          {identifier.trim().startsWith('@') ? (
            <AtSign
              className="w-4 h-4 text-indigo-500 dark:text-indigo-400 absolute left-3.5 pointer-events-none"
              aria-hidden="true"
            />
          ) : (
            <Mail
              className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 pointer-events-none"
              aria-hidden="true"
            />
          )}
          <input
            ref={emailInputRef}
            id="email-input"
            name="username"
            type="text"
            inputMode="email"
            enterKeyHint="next"
            autoComplete="username"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={identifier}
            onChange={(e) => onIdentifierChange(e.target.value)}
            aria-invalid={error ? 'true' : 'false'}
            placeholder="Enter your email or @username"
            className="select-text block w-full pl-10 pr-4 min-h-[48px] bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 text-base sm:text-sm focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 transition-all shadow-sm"
          />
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
            className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 text-xs font-medium"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="submit"
        disabled={isResolvingIdentifier || isGoogleLoading}
        className="w-full min-h-[48px] flex justify-center items-center gap-2 bg-indigo-600 text-white font-semibold px-4 rounded-xl hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600/50 text-sm transition-all shadow-md shadow-indigo-500/20 active:scale-[0.98] select-none disabled:opacity-60"
      >
        {isResolvingIdentifier ? (
          <>
            <BrandSpinner variant="inline" size="sm" />
            <span>Finding Account...</span>
          </>
        ) : (
          <span>Continue</span>
        )}
      </button>
    </form>

    {/* Clear, Unmistakable Create Account Switch */}
    <div className="pt-1">
      <button
        type="button"
        data-testid="switch-to-signup-btn"
        onClick={onOpenSignUp}
        className="w-full min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700/90 bg-slate-50/70 dark:bg-slate-800/50 hover:bg-slate-100/80 dark:hover:bg-slate-800 text-xs sm:text-sm text-slate-600 dark:text-slate-300 font-medium flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all"
      >
        <span>New to MindFlow?</span>
        <span className="font-semibold text-indigo-600 dark:text-indigo-400">Create Account</span>
      </button>
    </div>
  </motion.div>
);
