import { supabase } from '@/lib/supabase';
import { buildAuthRedirectUrl } from '../utils/authRedirect';
import { formatAuthError } from '../utils/authErrorMapper';
import { isSyntheticPlaceholderEmail } from '../utils/usernameUtils';
import { OTP_LENGTH, sanitizeOtpCode } from '../components/EmailOtpInput';

export type VerificationChannel = 'email_otp' | 'phone_otp';

export interface SendVerificationCodeResult {
  ok: true;
  channel: VerificationChannel;
  normalizedTarget: string;
  message: string;
}

export interface VerifyIdentityCodeResult {
  ok: true;
  channel: VerificationChannel;
  normalizedTarget: string;
}

export interface IdentityVerificationAdapter {
  readonly channel: VerificationChannel;
  readonly isAvailable: boolean;
  readonly label: string;
  readonly description: string;
  sendCode(target: string): Promise<SendVerificationCodeResult>;
  verifyCode(target: string, code: string): Promise<VerifyIdentityCodeResult>;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const emailOtpAdapter: IdentityVerificationAdapter = {
  channel: 'email_otp',
  isAvailable: true,
  label: 'Email OTP',
  description: 'Verify a real email address with a 6-digit code to unlock Email login, password recovery, and Paid Checkout.',

  async sendCode(rawTarget: string): Promise<SendVerificationCodeResult> {
    const cleanEmail = String(rawTarget || '').trim().toLowerCase();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      throw new Error('Please enter a valid email address.');
    }
    if (isSyntheticPlaceholderEmail(cleanEmail)) {
      throw new Error('Please enter a personal email address you can access.');
    }

    const { error } = await supabase.auth.updateUser(
      { email: cleanEmail },
      { emailRedirectTo: buildAuthRedirectUrl('signup') }
    );

    if (error) {
      const msg = String(error.message || '').toLowerCase();
      if (
        msg.includes('already registered') ||
        msg.includes('already been registered') ||
        msg.includes('already in use') ||
        msg.includes('duplicate')
      ) {
        throw new Error(
          'This email is already linked to another MindFlow account. Use a different email or sign in to that account instead.'
        );
      }
      throw new Error(formatAuthError(error, 'otp').message);
    }

    return {
      ok: true,
      channel: 'email_otp',
      normalizedTarget: cleanEmail,
      message: `6-digit verification code sent to ${cleanEmail}. Check your inbox and spam folder.`,
    };
  },

  async verifyCode(rawTarget: string, rawCode: string): Promise<VerifyIdentityCodeResult> {
    const cleanEmail = String(rawTarget || '').trim().toLowerCase();
    const cleanCode = sanitizeOtpCode(rawCode);

    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      throw new Error('Please enter a valid email address.');
    }
    if (cleanCode.length !== OTP_LENGTH) {
      throw new Error(`Please enter the complete ${OTP_LENGTH}-digit verification code.`);
    }

    const { error: verifyError } = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: cleanCode,
      type: 'email_change',
    });

    if (verifyError) {
      const msg = String(verifyError.message || '').toLowerCase();
      if (msg.includes('expired') || msg.includes('invalid') || msg.includes('token')) {
        throw new Error('Invalid or expired 6-digit code. Please check the code or tap Resend.');
      }
      throw new Error(formatAuthError(verifyError, 'verify').message);
    }

    // Stamp verified account metadata (best-effort; auth.users.email is already updated)
    try {
      await supabase.auth.updateUser({
        data: {
          email_verified_real: true,
          auth_tier: 'verified',
        },
      });
    } catch {
      // Non-fatal: sync_user_profile() already synced NEW.email on verifyOtp
    }

    return {
      ok: true,
      channel: 'email_otp',
      normalizedTarget: cleanEmail,
    };
  },
};

const phoneOtpAdapter: IdentityVerificationAdapter = {
  channel: 'phone_otp',
  isAvailable: false,
  label: 'Phone OTP',
  description: 'SMS / WhatsApp verification channel (extensible adapter — coming soon).',

  async sendCode(): Promise<SendVerificationCodeResult> {
    throw new Error('Phone OTP verification is not enabled yet. Please verify with Email OTP.');
  },

  async verifyCode(): Promise<VerifyIdentityCodeResult> {
    throw new Error('Phone OTP verification is not enabled yet. Please verify with Email OTP.');
  },
};

const ADAPTER_REGISTRY: Record<VerificationChannel, IdentityVerificationAdapter> = {
  email_otp: emailOtpAdapter,
  phone_otp: phoneOtpAdapter,
};

export const getIdentityVerificationAdapter = (
  channel: VerificationChannel = 'email_otp'
): IdentityVerificationAdapter => ADAPTER_REGISTRY[channel];

export const listIdentityVerificationAdapters = (): IdentityVerificationAdapter[] =>
  Object.values(ADAPTER_REGISTRY);
