export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 24;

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
  const atIndex = clean.indexOf('@');
  if (atIndex <= 0 || atIndex === clean.length - 1) return '';

  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex + 1);

  if (local.length <= 2) {
    return `${local[0]}***@${domain}`;
  }

  return `${local[0]}***${local[local.length - 1]}@${domain}`;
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
