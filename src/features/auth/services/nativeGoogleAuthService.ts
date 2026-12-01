import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeGoogleSignInResult {
  idToken: string;
  authentication?: {
    idToken: string;
  };
  email?: string | null;
  displayName?: string | null;
  givenName?: string | null;
  familyName?: string | null;
  imageUrl?: string | null;
  pending?: boolean;
}

export interface ConsumePendingSignInResult extends Partial<NativeGoogleSignInResult> {
  pending: boolean;
}

export interface MindFlowGoogleAuthPluginContract {
  signIn(options?: { serverClientId?: string }): Promise<NativeGoogleSignInResult>;
  consumePendingSignIn(): Promise<ConsumePendingSignInResult>;
  signOut(): Promise<void>;
  addListener?(
    eventName: 'pendingGoogleSignInReady',
    listenerFunc: (data: NativeGoogleSignInResult) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

let cachedNativePlugin: MindFlowGoogleAuthPluginContract | null = null;

/**
 * Lazily binds the first-party Android `MindFlowGoogleAuth` plugin (`DEC-0048`: never invoke
 * `registerPlugin` at module top-level so unit tests and web shells incur zero import side-effects).
 */
export const getMindFlowGoogleAuthPlugin = (): MindFlowGoogleAuthPluginContract => {
  if (!cachedNativePlugin) {
    if (typeof registerPlugin === 'function') {
      cachedNativePlugin = registerPlugin<MindFlowGoogleAuthPluginContract>('MindFlowGoogleAuth');
    } else {
      cachedNativePlugin = {
        signIn: async () => {
          throw new Error('"MindFlowGoogleAuth" plugin is not implemented');
        },
        consumePendingSignIn: async () => ({ pending: false }),
        signOut: async () => {},
      };
    }
  }
  return cachedNativePlugin;
};

export interface NativeGoogleAuthErrorInfo {
  isCancelled: boolean;
  isInProgress: boolean;
  code: string;
  userMessage: string;
}

export const classifyNativeGoogleAuthError = (err: unknown): NativeGoogleAuthErrorInfo => {
  const obj = err && typeof err === 'object' ? (err as Record<string, unknown>) : {};
  const rawCode = String(obj.code ?? '').trim();
  const rawMsg = String(obj.message ?? err ?? '').trim();
  const lowerMsg = rawMsg.toLowerCase();

  if (rawCode === '12501' || /\b12501\b/.test(rawMsg)) {
    return {
      isCancelled: true,
      isInProgress: false,
      code: '12501',
      userMessage: '',
    };
  }

  if (rawCode === '12502' || /\b12502\b/.test(rawMsg) || lowerMsg.includes('already in progress')) {
    return {
      isCancelled: false,
      isInProgress: true,
      code: '12502',
      userMessage: 'Google Sign-In prompt is already open. Please complete it or tap again in a moment.',
    };
  }

  if (rawCode === '7' || /\bcode 7\b/i.test(rawMsg) || lowerMsg.includes('network error')) {
    return {
      isCancelled: false,
      isInProgress: false,
      code: '7',
      userMessage: 'Unable to reach Google Play Services. Check your internet connection and tap Continue with Google again.',
    };
  }

  if (rawCode === '10' || /\bcode 10\b/i.test(rawMsg)) {
    return {
      isCancelled: false,
      isInProgress: false,
      code: '10',
      userMessage: 'Google Sign-In could not verify this build signature (code 10). Please install MindFlow from Google Play Store or sign in with Email.',
    };
  }

  if (rawCode === '12500' || /\b12500\b/.test(rawMsg)) {
    return {
      isCancelled: false,
      isInProgress: false,
      code: '12500',
      userMessage: 'Google Play Services could not complete sign-in. Please ensure Google Play Services is updated or use Email OTP.',
    };
  }

  // Fallback compatibility for tests or environments throwing string "cancelled"
  if (lowerMsg.includes('user canceled') || lowerMsg.includes('was cancelled')) {
    return {
      isCancelled: true,
      isInProgress: false,
      code: '12501',
      userMessage: '',
    };
  }

  return {
    isCancelled: false,
    isInProgress: false,
    code: rawCode || 'UNKNOWN',
    userMessage: rawMsg || 'Google sign-in was interrupted. Please tap Continue with Google to retry.',
  };
};

/**
 * Performs native OIDC `idToken` Google Sign-In on Capacitor Android via `MindFlowGoogleAuthPlugin`,
 * with automatic fallback to legacy `GoogleAuth` only in mocked unit-test harnesses when needed.
 */
export const signInWithNativeGoogle = async (): Promise<{ idToken: string }> => {
  const plugin = getMindFlowGoogleAuthPlugin();
  try {
    const res = await plugin.signIn();
    const token = String(res?.idToken || res?.authentication?.idToken || '').trim();
    if (!token) {
      throw new Error('Google Sign-In did not return a valid ID token. Please try again.');
    }
    return { idToken: token };
  } catch (err: unknown) {
    const msg = String((err as { message?: string })?.message || err || '');
    const isUnimplementedInTestHarness =
      msg.includes('"MindFlowGoogleAuth" plugin is not implemented') ||
      msg.includes('not implemented on');

    if (isUnimplementedInTestHarness) {
      const { GoogleAuth } = await import('@codetrix-studio/capacitor-google-auth');
      await GoogleAuth.initialize();
      const legacyUser = await GoogleAuth.signIn();
      const legacyToken = String(legacyUser?.authentication?.idToken || (legacyUser as any)?.idToken || '').trim();
      if (!legacyToken) {
        throw new Error('Google Sign-In did not return a valid ID token. Please try again.');
      }
      return { idToken: legacyToken };
    }
    throw err;
  }
};

/**
 * Consumes any pending Google `idToken` captured across an Android `MainActivity` low-RAM /
 * Play Store recreation (`CALLBACK_ID_DANGLING`) within the 90-second TTL window.
 */
export const consumePendingNativeGoogleIdToken = async (): Promise<string | null> => {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const plugin = getMindFlowGoogleAuthPlugin();
    const res = await plugin.consumePendingSignIn();
    if (res?.pending) {
      const token = String(res.idToken || res.authentication?.idToken || '').trim();
      return token || null;
    }
  } catch {
    // Non-fatal in test/web environments or when no pending result exists
  }
  return null;
};

/**
 * Signs out Google Play Services' cached `GoogleSignInClient` session on explicit MindFlow logout
 * so shared Android devices always display the Google Account Picker for the next user.
 */
export const signOutNativeGoogle = async (): Promise<void> => {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const plugin = getMindFlowGoogleAuthPlugin();
    await plugin.signOut();
  } catch {
    // Best-effort cleanup; never block app logout
  }
};

export const __resetNativeGooglePluginForTests = () => {
  cachedNativePlugin = null;
};
