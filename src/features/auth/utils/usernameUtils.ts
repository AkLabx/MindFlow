import type { User } from '@supabase/supabase-js';
import { DB_RPCS } from '@/config/dbTables';
import { supabase } from '@/lib/supabase';

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 24;
export const SYNTHETIC_NOEMAIL_DOMAIN = '@noemail.mindflow.internal';

/**
 * Returns true when an auth email is an internal bounce-free synthetic placeholder
 * generated for Username + Password-only accounts. Synthetic emails MUST NEVER be shown in UI.
 */
export const isSyntheticPlaceholderEmail = (email?: string | null): boolean => {
  const clean = String(email || '').trim().toLowerCase();
  return clean.endsWith(SYNTHETIC_NOEMAIL_DOMAIN);
};

/**
 * Returns the user's visible real email address, or `null` when the account uses a synthetic
 * placeholder email or has no email attached.
 */
export const getVisibleAccountEmail = (
  user?: { email?: string | null } | null,
  profile?: { email?: string | null } | null
): string | null => {
  const candidates = [user?.email, profile?.email];
  for (const candidate of candidates) {
    const clean = String(candidate || '').trim();
    if (clean && !isSyntheticPlaceholderEmail(clean)) {
      return clean;
    }
  }
  return null;
};

/**
 * Returns true when the authenticated user has a real (non-synthetic) email address linked.
 */
export const hasVerifiedRealEmail = (
  user?: User | null,
  profile?: { email?: string | null } | null
): boolean => {
  const visibleEmail = getVisibleAccountEmail(user, profile);
  if (!visibleEmail) return false;
  const meta = (user?.user_metadata || {}) as Record<string, unknown>;
  if (meta.email_verified_real === false) return false;
  return true;
};

export const USERNAME_PATTERN = '^[a-z0-9_][a-z0-9_.]{1,22}[a-z0-9_]$';
const USERNAME_REGEX = /^[a-z0-9_][a-z0-9_.]{1,22}[a-z0-9_]$/;
const ALLOWED_CHARS_REGEX = /^[a-z0-9_.]+$/;

export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  'admin',
  'administrator',
  'root',
  'support',
  'help',
  'mindflow',
  'official',
  'staff',
  'moderator',
  'mod',
  'system',
  'security',
  'billing',
  'payments',
  'api',
  'auth',
  'login',
  'signin',
  'signup',
  'register',
  'logout',
  'profile',
  'settings',
  'dashboard',
  'account',
  'accounts',
  'about',
  'privacy',
  'terms',
  'contact',
  'null',
  'undefined',
  'anonymous',
  'guest',
  'me',
  'user',
  'users',
  'student',
  'team',
  'info',
  'noreply',
  'test',
]);

export type UsernameValidationReason =
  | 'empty'
  | 'has_at'
  | 'too_short'
  | 'too_long'
  | 'edge_dot'
  | 'consecutive_dots'
  | 'invalid_chars'
  | 'reserved'
  | null;

export interface UsernameValidationResult {
  valid: boolean;
  normalized: string;
  reason: UsernameValidationReason;
  message: string | null;
}

/**
 * Normalizes a raw username input to lowercase trimmed text.
 * Pass `stripLeadingAt: true` ONLY for Sign-In identifier resolution so `@handle` works seamlessly;
 * never store `@` in persisted usernames.
 */
export const normalizeUsernameInput = (
  raw: string,
  options?: { stripLeadingAt?: boolean }
): string => {
  const trimmed = String(raw || '').trim().toLowerCase();
  return options?.stripLeadingAt ? trimmed.replace(/^@+/, '') : trimmed;
};

/**
 * Returns true when an identifier looks like an email address (contains `@` after position 0).
 * A leading `@handle` (atIndex === 0) is treated as a username, not an email.
 */
export const isLikelyEmailIdentifier = (raw: string): boolean => {
  const trimmed = String(raw || '').trim();
  const atIndex = trimmed.indexOf('@');
  return atIndex > 0;
};

/**
 * Validates MindFlow's canonical username policy:
 * 3-24 chars, lowercase [a-z0-9_.], never '@', no leading/trailing '.', no '..', non-reserved.
 */
export const validateUsernameFormat = (raw: string): UsernameValidationResult => {
  const normalized = normalizeUsernameInput(raw);

  if (!normalized) {
    return {
      valid: false,
      normalized,
      reason: 'empty',
      message: 'Please choose a username.',
    };
  }

  if (normalized.includes('@')) {
    return {
      valid: false,
      normalized,
      reason: 'has_at',
      message: "Username cannot include '@'. Use letters, numbers, underscores, or dots.",
    };
  }

  if (normalized.length < USERNAME_MIN_LENGTH) {
    return {
      valid: false,
      normalized,
      reason: 'too_short',
      message: `Username must be at least ${USERNAME_MIN_LENGTH} characters.`,
    };
  }

  if (normalized.length > USERNAME_MAX_LENGTH) {
    return {
      valid: false,
      normalized,
      reason: 'too_long',
      message: `Username must be at most ${USERNAME_MAX_LENGTH} characters.`,
    };
  }

  if (!ALLOWED_CHARS_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      reason: 'invalid_chars',
      message: 'Use only lowercase letters, numbers, underscores (_), or dots (.).',
    };
  }

  if (normalized.startsWith('.') || normalized.endsWith('.')) {
    return {
      valid: false,
      normalized,
      reason: 'edge_dot',
      message: 'Username cannot start or end with a dot.',
    };
  }

  if (normalized.includes('..')) {
    return {
      valid: false,
      normalized,
      reason: 'consecutive_dots',
      message: 'Username cannot contain consecutive dots (..).',
    };
  }

  if (!USERNAME_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      reason: 'invalid_chars',
      message: 'Use 3–24 lowercase letters, numbers, underscores, or dots.',
    };
  }

  if (RESERVED_USERNAMES.has(normalized)) {
    return {
      valid: false,
      normalized,
      reason: 'reserved',
      message: 'This username is reserved. Please pick another.',
    };
  }

  return {
    valid: true,
    normalized,
    reason: null,
    message: null,
  };
};

/**
 * Masks an email address for UI display on username sign-in flows (e.g. `aalok@gmail.com` -> `a***k@gmail.com`).
 */
export const maskEmailAddress = (email: string | null | undefined): string => {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean || isSyntheticPlaceholderEmail(clean)) return '';
  const atIndex = clean.indexOf('@');
  if (atIndex <= 0 || atIndex === clean.length - 1) return '';

  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex + 1);

  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }

  return `${local[0]}***${local[local.length - 1]}@${domain}`;
};

/**
 * Masks a phone number for privacy during screen sharing/recordings
 * (e.g. `+91 9876543210` -> `+91 98******10`, `9876543210` -> `98******10`).
 */
export const maskPhoneNumber = (phone: string | null | undefined): string => {
  const clean = String(phone || '').trim();
  if (!clean) return '';
  const digits = clean.replace(/\D/g, '');
  if (digits.length < 4) return '****';

  // Preserve optional country code prefix (e.g. +91) when present
  const prefixMatch = clean.match(/^(\+\d{1,3})[\s-]?(.+)$/);
  if (prefixMatch) {
    const countryPrefix = prefixMatch[1];
    const nationalDigits = prefixMatch[2].replace(/\D/g, '');
    if (nationalDigits.length >= 6) {
      const hiddenLen = Math.max(4, nationalDigits.length - 4);
      return `${countryPrefix} ${nationalDigits.slice(0, 2)}${'*'.repeat(hiddenLen)}${nationalDigits.slice(-2)}`;
    }
    return `${countryPrefix} ${'*'.repeat(Math.max(4, nationalDigits.length - 2))}${nationalDigits.slice(-2)}`;
  }

  const hiddenLen = Math.max(4, digits.length - 4);
  return `${digits.slice(0, 2)}${'*'.repeat(hiddenLen)}${digits.slice(-2)}`;
};

export type MembershipTier = 'FREE' | 'PLUS' | 'PRO';

/**
 * Maps `profiles.subscription_status` case-insensitively to canonical UI membership tiers:
 * `'pro'` -> `'PRO'`, `'plus'` or `'spark'` -> `'PLUS'`, default -> `'FREE'`.
 */
export const resolveMembershipTier = (subscriptionStatus?: string | null): MembershipTier => {
  const normalized = String(subscriptionStatus || 'free').trim().toLowerCase();
  if (normalized === 'pro') return 'PRO';
  if (normalized === 'plus' || normalized === 'spark') return 'PLUS';
  return 'FREE';
};

export interface MembershipTierVisuals {
  tier: MembershipTier;
  label: string;
  ringClass: string;
  badgeClass: string;
}

export const getMembershipTierVisuals = (
  subscriptionStatus?: string | null
): MembershipTierVisuals => {
  const tier = resolveMembershipTier(subscriptionStatus);
  switch (tier) {
    case 'PRO':
      return {
        tier: 'PRO',
        label: 'PRO',
        ringClass:
          'bg-gradient-to-tr from-amber-500 via-yellow-400 to-amber-600 shadow-amber-500/25',
        badgeClass:
          'bg-gradient-to-r from-amber-500/15 to-yellow-500/15 text-amber-800 dark:text-amber-300 border-amber-400/60 dark:border-amber-600/60',
      };
    case 'PLUS':
      return {
        tier: 'PLUS',
        label: 'PLUS',
        ringClass:
          'bg-gradient-to-tr from-indigo-600 via-blue-500 to-sky-400 shadow-indigo-500/25',
        badgeClass:
          'bg-gradient-to-r from-indigo-500/15 to-sky-500/15 text-indigo-700 dark:text-sky-300 border-indigo-300/70 dark:border-indigo-700/70',
      };
    case 'FREE':
    default:
      return {
        tier: 'FREE',
        label: 'FREE',
        ringClass:
          'bg-gradient-to-tr from-slate-300 via-slate-200 to-slate-400 dark:from-slate-600 dark:via-slate-500 dark:to-slate-700',
        badgeClass:
          'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
      };
  }
};

export type UsernameAvailabilityStatus =
  | 'idle'
  | 'invalid'
  | 'checking'
  | 'available'
  | 'current'
  | 'taken'
  | 'reserved'
  | 'error';

export interface UsernameAvailabilityCheckResult {
  status: Exclude<UsernameAvailabilityStatus, 'idle' | 'checking'>;
  available: boolean;
  isCurrent: boolean;
  normalized: string;
  message: string;
  retried: boolean;
}

export const GOOGLE_USERNAME_CLAIM_CUTOFF_ISO = '2026-11-28T18:00:00Z';
const OAUTH_USERNAME_CONFIRMED_PREFIX = 'mindflow_oauth_username_confirmed_';

export const getOAuthUsernameConfirmedStorageKey = (userId: string): string =>
  `${OAUTH_USERNAME_CONFIRMED_PREFIX}${userId}`;

export const markOAuthUsernameConfirmedLocally = (userId: string): void => {
  if (!userId || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(getOAuthUsernameConfirmedStorageKey(userId), 'true');
  } catch {
    // Ignore private browsing or storage quota errors
  }
};

/**
 * Determines whether an error from `check_username_available` is likely transient
 * (network drop, timeout, or 5xx gateway error) and safe for a 1-shot retry.
 */
export const isTransientUsernameRpcError = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return true;
  const anyErr = err as { status?: unknown; code?: unknown; message?: unknown; name?: unknown };
  const status = typeof anyErr.status === 'number' ? anyErr.status : Number(anyErr.status);
  if (Number.isFinite(status)) {
    if (status === 401 || status === 403 || status === 400 || status === 404) return false;
    if (status === 408 || status === 429 || status >= 500) return true;
  }

  const name = String(anyErr.name || '').toLowerCase();
  if (name === 'aborterror') return false;

  const message = `${String(anyErr.code || '')} ${String(anyErr.message || '')}`.toLowerCase();
  if (
    message.includes('unauthorized') ||
    message.includes('forbidden') ||
    message.includes('permission denied') ||
    message.includes('jwt')
  ) {
    return false;
  }

  return true;
};

const sleepWithSignal = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal?.aborted || ms <= 0) {
      resolve();
      return;
    }
    const timer = globalThis.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      globalThis.clearTimeout(timer);
      resolve();
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });

/**
 * Checks username format locally, then queries `check_username_available` with a single
 * automatic retry (`250ms` backoff) if a transient network/5xx drop occurs.
 */
export async function checkUsernameAvailability(
  rawUsername: string,
  options?: {
    signal?: AbortSignal;
    retryDelayMs?: number;
    unavailableFallbackMessage?: string;
  }
): Promise<UsernameAvailabilityCheckResult> {
  const formatCheck = validateUsernameFormat(rawUsername);
  const clean = formatCheck.normalized;

  if (!formatCheck.valid) {
    return {
      status: formatCheck.reason === 'reserved' ? 'reserved' : 'invalid',
      available: false,
      isCurrent: false,
      normalized: clean,
      message: formatCheck.message || 'Use 3–24 lowercase letters, numbers, underscores, or dots.',
      retried: false,
    };
  }

  if (typeof (supabase as any)?.rpc !== 'function') {
    return {
      status: 'available',
      available: true,
      isCurrent: false,
      normalized: clean,
      message: `@${clean} is available`,
      retried: false,
    };
  }

  const fallbackErrorMsg =
    options?.unavailableFallbackMessage || 'Could not check availability right now.';
  const retryDelayMs = options?.retryDelayMs ?? 250;

  let retried = false;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (options?.signal?.aborted) {
      return {
        status: 'error',
        available: false,
        isCurrent: false,
        normalized: clean,
        message: fallbackErrorMsg,
        retried,
      };
    }

    try {
      const { data, error: rpcError } = await supabase.rpc(DB_RPCS.CHECK_USERNAME_AVAILABLE, {
        p_username: clean,
      });

      if (rpcError) {
        if (attempt === 0 && isTransientUsernameRpcError(rpcError) && !options?.signal?.aborted) {
          retried = true;
          await sleepWithSignal(retryDelayMs, options?.signal);
          continue;
        }
        return {
          status: 'error',
          available: false,
          isCurrent: false,
          normalized: clean,
          message: fallbackErrorMsg,
          retried,
        };
      }

      const result = data as {
        available?: boolean;
        reason?: string | null;
        is_current?: boolean;
      } | null;

      if (result?.is_current) {
        return {
          status: 'current',
          available: true,
          isCurrent: true,
          normalized: clean,
          message: 'This is your current username.',
          retried,
        };
      }
      if (result?.available) {
        return {
          status: 'available',
          available: true,
          isCurrent: false,
          normalized: clean,
          message: `@${clean} is available`,
          retried,
        };
      }
      if (result?.reason === 'reserved') {
        return {
          status: 'reserved',
          available: false,
          isCurrent: false,
          normalized: clean,
          message: 'This username is reserved. Please pick another.',
          retried,
        };
      }
      if (result?.reason === 'taken') {
        return {
          status: 'taken',
          available: false,
          isCurrent: false,
          normalized: clean,
          message: `@${clean} is already taken.`,
          retried,
        };
      }

      return {
        status: 'invalid',
        available: false,
        isCurrent: false,
        normalized: clean,
        message: 'Use 3–24 lowercase letters, numbers, underscores, or dots.',
        retried,
      };
    } catch (err) {
      if (attempt === 0 && isTransientUsernameRpcError(err) && !options?.signal?.aborted) {
        retried = true;
        await sleepWithSignal(retryDelayMs, options?.signal);
        continue;
      }
      return {
        status: 'error',
        available: false,
        isCurrent: false,
        normalized: clean,
        message: fallbackErrorMsg,
        retried,
      };
    }
  }

  return {
    status: 'error',
    available: false,
    isCurrent: false,
    normalized: clean,
    message: fallbackErrorMsg,
    retried,
  };
}

/**
 * Returns true only for newly created Google OAuth accounts that have not yet reviewed/claimed
 * their initial auto-generated `@username`. Legacy accounts and email-signup users are excluded.
 */
export const shouldPromptGoogleUsernameClaim = (
  user: User | null | undefined,
  profile: { username?: string | null } | null | undefined,
  pathname = ''
): boolean => {
  if (!user?.id || !profile?.username) return false;
  if (pathname.includes('/reset-password') || pathname.includes('/onboarding')) return false;

  const provider = String(user.app_metadata?.provider || '').toLowerCase();
  const hasGoogleIdentity =
    Array.isArray(user.identities) &&
    user.identities.some((ident) => String(ident?.provider || '').toLowerCase() === 'google');

  if (provider !== 'google' && !hasGoogleIdentity) return false;

  const metadata = (user.user_metadata || {}) as Record<string, unknown>;
  if (metadata.username_confirmed === true) return false;
  if (typeof metadata.username === 'string' && metadata.username.trim().length >= USERNAME_MIN_LENGTH) {
    return false;
  }

  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage?.getItem(getOAuthUsernameConfirmedStorageKey(user.id)) === 'true'
    ) {
      return false;
    }
  } catch {
    // Ignore storage read errors
  }

  const createdAtMs = Date.parse(String(user.created_at || ''));
  const cutoffMs = Date.parse(GOOGLE_USERNAME_CLAIM_CUTOFF_ISO);
  if (!Number.isFinite(createdAtMs) || createdAtMs < cutoffMs) {
    return false;
  }

  return true;
};
