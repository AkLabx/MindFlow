import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import Cropper from 'react-easy-crop';
import {
  User,
  Mail,
  Lock,
  Loader2,
  Check,
  AlertTriangle,
  Pencil,
  X,
  Phone,
  Calendar,
  Target,
  FileText,
  Trash2,
  ShieldAlert,
  ChevronRight,
  AtSign,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../../../lib/supabase';
import { Button } from '../../../components/Button/Button';
import { DedicatedPageHeader } from '@/components/ui/DedicatedPageHeader';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { PresenceAvatar } from '@/components/ui/PresenceAvatar';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';
import { MIN_PASSWORD_LENGTH, buildAuthRedirectUrl } from '../utils/authRedirect';
import { formatAuthError, validatePasswordPolicy } from '../utils/authErrorMapper';
import {
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  checkUsernameAvailability,
  getVisibleAccountEmail,
  hasVerifiedRealEmail,
  normalizeUsernameInput,
  validateUsernameFormat,
} from '../utils/usernameUtils';
import { VerifyIdentityModal } from './VerifyIdentityModal';
import { DB_TABLES } from '@/config/dbTables';
import { getCanonicalAvatarUrl } from '@/utils/avatar';
import { triggerHaptic } from '@/lib/haptics';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { useExamContextStore } from '@/stores/useExamContextStore';
import { getCanonicalExamById } from '@/features/dashboard';
import { ROUTES } from '@/config/routes';

interface SettingsPageProps {
  onBack: () => void;
}

const createImage = (url: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener('load', () => resolve(image));
    image.addEventListener('error', (error) => reject(error));
    image.setAttribute('crossOrigin', 'anonymous');
    image.src = url;
  });

async function getCroppedImg(
  imageSrc: string,
  pixelCrop: { x: number; y: number; width: number; height: number }
): Promise<Blob | null> {
  const image = await createImage(imageSrc);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  canvas.width = pixelCrop.width;
  canvas.height = pixelCrop.height;

  ctx.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    pixelCrop.width,
    pixelCrop.height
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Canvas is empty'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      0.92
    );
  });
}

const EditableField: React.FC<{
  id: string;
  label: string;
  value: string;
  onSave: (newValue: string) => Promise<void>;
  icon: React.ElementType;
  placeholder?: string;
  type?: string;
  allowClear?: boolean;
}> = ({ id, label, value, onSave, icon: Icon, placeholder, type = 'text', allowClear = false }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [currentValue, setCurrentValue] = useState(value);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sync internal value when async profileData loads while not actively editing
  useEffect(() => {
    if (!isEditing) {
      setCurrentValue(value);
    }
  }, [value, isEditing]);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
    }
  }, [isEditing]);

  const handleSave = async () => {
    setLoading(true);
    try {
      await onSave(currentValue.trim());
      setIsEditing(false);
    } catch {
      // Keep edit mode open so user can correct invalid/conflicting input
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <label
        htmlFor={id}
        className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5"
      >
        {label}
      </label>
      <div className="relative flex items-center">
        <Icon
          className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500 pointer-events-none"
          aria-hidden="true"
        />
        <input
          id={id}
          ref={inputRef}
          type={type}
          placeholder={placeholder}
          value={currentValue}
          onChange={(e) => setCurrentValue(e.target.value)}
          readOnly={!isEditing}
          className={`w-full min-h-[48px] pl-10 py-2.5 border rounded-xl outline-none text-sm transition-all ${
            isEditing
              ? 'pr-24 bg-white dark:bg-slate-800 border-indigo-400 dark:border-indigo-500 text-slate-900 dark:text-white ring-2 ring-indigo-500/20'
              : 'pr-12 bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
          } placeholder-slate-400 dark:placeholder-slate-500`}
        />
        <div className="absolute right-1 top-1/2 -translate-y-1/2 flex gap-0.5">
          {isEditing ? (
            <>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={loading}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                aria-label={`Save ${label}`}
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsEditing(false);
                  setCurrentValue(value);
                }}
                disabled={loading}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 active:scale-95 transition-all cursor-pointer"
                aria-label={`Cancel editing ${label}`}
              >
                <X className="w-4 h-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setIsEditing(true);
              }}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 active:scale-95 transition-all cursor-pointer"
              aria-label={`Edit ${label}`}
            >
              <Pencil className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
      {allowClear && isEditing && currentValue.length > 0 && (
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
          Clear the field and tap save to remove it.
        </p>
      )}
    </div>
  );
};

type UsernameCheckState = 'idle' | 'checking' | 'available' | 'current' | 'taken' | 'reserved' | 'invalid' | 'error';

const SettingsPage: React.FC<SettingsPageProps> = ({ onBack }) => {
  const navigate = useNavigate();
  const { user, profile: contextProfile, refreshUser, refreshProfile } = useAuth();
  const queryClient = useQueryClient();
  const showToast = useNotificationStore((state) => state.showToast);
  const { activeExamId } = useExamContextStore();
  const activeExamObj = getCanonicalExamById(activeExamId);

  const [profile, setProfile] = useState<any>(contextProfile || null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const messageTimerRef = useRef<number | null>(null);

  // Avatar crop/upload state (moved from ProfilePage)
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<any>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  // Live @username editor state
  const [isEditingUsername, setIsEditingUsername] = useState(false);
  const [usernameDraft, setUsernameDraft] = useState('');
  const [usernameCheckState, setUsernameCheckState] = useState<UsernameCheckState>('idle');
  const [usernameCheckMsg, setUsernameCheckMsg] = useState<string | null>(null);
  const [savingUsername, setSavingUsername] = useState(false);
  const usernameSeqRef = useRef(0);

  // Security / Password state
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isVerifyEmailOpen, setIsVerifyEmailOpen] = useState(false);

  const { data: profileData } = useQuery({
    queryKey: ['settings-profile', user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data, error: fetchErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();
      if (fetchErr) throw fetchErr;
      return data;
    },
    enabled: !!user,
  });

  useEffect(() => {
    if (profileData) {
      setProfile(profileData);
    } else if (contextProfile) {
      setProfile(contextProfile);
    }
  }, [profileData, contextProfile]);

  useEffect(() => {
    if (!isEditingUsername) {
      setUsernameDraft(profile?.username || '');
    }
  }, [profile?.username, isEditingUsername]);

  useEffect(() => {
    return () => {
      if (messageTimerRef.current !== null) {
        window.clearTimeout(messageTimerRef.current);
      }
    };
  }, []);

  const showMessage = useCallback((msg: string, isError = false) => {
    if (isError) {
      setError(msg);
      setMessage(null);
    } else {
      setMessage(msg);
      setError(null);
    }
    if (messageTimerRef.current !== null) {
      window.clearTimeout(messageTimerRef.current);
    }
    messageTimerRef.current = window.setTimeout(() => {
      setError(null);
      setMessage(null);
    }, 4500);
  }, []);

  // Debounced live @username availability check while editing
  useEffect(() => {
    if (!isEditingUsername) {
      setUsernameCheckState('idle');
      setUsernameCheckMsg(null);
      return;
    }

    const clean = normalizeUsernameInput(usernameDraft);
    const current = normalizeUsernameInput(profile?.username || '');

    if (!clean) {
      usernameSeqRef.current += 1;
      setUsernameCheckState('invalid');
      setUsernameCheckMsg('Username cannot be empty.');
      return;
    }

    const check = validateUsernameFormat(clean);
    if (!check.valid) {
      usernameSeqRef.current += 1;
      setUsernameCheckState(check.reason === 'reserved' ? 'reserved' : 'invalid');
      setUsernameCheckMsg(check.message);
      return;
    }

    if (clean === current) {
      usernameSeqRef.current += 1;
      setUsernameCheckState('current');
      setUsernameCheckMsg('This is your current username.');
      return;
    }

    const controller = new AbortController();
    const seq = ++usernameSeqRef.current;
    setUsernameCheckState('checking');
    setUsernameCheckMsg('Checking availability...');

    const timer = window.setTimeout(async () => {
      const result = await checkUsernameAvailability(clean, {
        signal: controller.signal,
        unavailableFallbackMessage: 'Could not verify availability right now.',
      });
      if (controller.signal.aborted || seq !== usernameSeqRef.current) return;
      setUsernameCheckState(result.status);
      setUsernameCheckMsg(result.message);
    }, 350);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [usernameDraft, isEditingUsername, profile?.username]);

  const invalidateProfileQueries = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['settings-profile', user?.id] });
    queryClient.invalidateQueries({ queryKey: ['profile'] });
    queryClient.invalidateQueries({ queryKey: ['user-profile'] });
    queryClient.invalidateQueries({ queryKey: ['community-posts'] });
    queryClient.invalidateQueries({ queryKey: ['community-search'] });
    queryClient.invalidateQueries({ queryKey: ['user-posts'] });
    queryClient.invalidateQueries({ queryKey: ['community-comments'] });
    queryClient.invalidateQueries({ queryKey: ['chat-rooms'] });
  }, [queryClient, user?.id]);

  const handleSaveUsername = async () => {
    if (!user) return;
    const formatCheck = validateUsernameFormat(usernameDraft);
    if (!formatCheck.valid) {
      showMessage(formatCheck.message || 'Invalid username format.', true);
      return;
    }
    const clean = formatCheck.normalized;

    if (clean === normalizeUsernameInput(profile?.username || '')) {
      setIsEditingUsername(false);
      return;
    }

    if (usernameCheckState === 'taken' || usernameCheckState === 'reserved') {
      showMessage(usernameCheckMsg || 'Username is not available.', true);
      return;
    }

    setSavingUsername(true);
    try {
      const { error: updateErr } = await supabase
        .from(DB_TABLES.USER.PROFILES)
        .update({ username: clean })
        .eq('id', user.id);

      if (updateErr) {
        if (updateErr.code === '23505') {
          setUsernameCheckState('taken');
          setUsernameCheckMsg(`@${clean} is already taken.`);
          showMessage('Username is already taken.', true);
        } else {
          showMessage(updateErr.message || 'Could not update username.', true);
        }
        return;
      }

      setProfile((prev: any) => ({ ...(prev || {}), username: clean }));
      setIsEditingUsername(false);
      triggerHaptic('success');
      showMessage(`Username updated to @${clean}!`);
      await refreshUser().catch(() => {});
      if (typeof refreshProfile === 'function') {
        await refreshProfile().catch(() => {});
      }
      invalidateProfileQueries();
    } finally {
      setSavingUsername(false);
    }
  };

  const updateMetadata = async (key: string, value: string, successMessage: string) => {
    if (!user) return;
    const trimmed = value.trim();

    if (key === 'full_name' && !trimmed) {
      showMessage('Full name cannot be empty.', true);
      throw new Error('Full name is required');
    }

    const { error: updateErr } = await supabase.auth.updateUser({
      data: { [key]: trimmed },
    });

    if (updateErr) {
      showMessage(updateErr.message, true);
      throw updateErr;
    }

    setProfile((prev: any) => ({ ...(prev || {}), [key]: trimmed || null }));
    triggerHaptic('success');
    showMessage(trimmed ? successMessage : `${key === 'phone' ? 'Phone number' : 'Field'} cleared.`);
    await refreshUser().catch(() => {});
    if (typeof refreshProfile === 'function') {
      await refreshProfile().catch(() => {});
    }
    invalidateProfileQueries();
  };

  const onCropComplete = useCallback((_croppedArea: any, croppedPixels: any) => {
    setCroppedAreaPixels(croppedPixels);
  }, []);

  const handleAvatarFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      const reader = new FileReader();
      reader.addEventListener('load', () => {
        setCrop({ x: 0, y: 0 });
        setZoom(1);
        setImageSrc(reader.result as string);
      });
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const handleAvatarUpload = async () => {
    if (!user || !croppedAreaPixels || !imageSrc) return;

    setUploadingAvatar(true);
    setError(null);
    try {
      const croppedImage = await getCroppedImg(imageSrc, croppedAreaPixels);
      if (!croppedImage) throw new Error('Failed to crop image.');

      const fileName = `${user.id}-${Date.now()}.jpg`;
      const filePath = `avatars/${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(filePath, croppedImage, { upsert: true, contentType: 'image/jpeg' });

      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from('avatars').getPublicUrl(filePath);

      const { error: updateUserError } = await supabase.auth.updateUser({
        data: { avatar_url: publicUrl },
      });
      if (updateUserError) throw updateUserError;

      setProfile((prev: any) => ({ ...(prev || {}), avatar_url: publicUrl }));
      await refreshUser().catch(() => {});
      if (typeof refreshProfile === 'function') {
        await refreshProfile().catch(() => {});
      }
      invalidateProfileQueries();
      triggerHaptic('success');
      showToast({
        title: 'Photo Updated',
        message: 'Your profile picture has been updated.',
        variant: 'success',
      });
      setImageSrc(null);
    } catch (err: any) {
      showMessage(`Photo upload failed: ${err?.message || 'Please try again.'}`, true);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const identities = Array.isArray(user?.identities) ? user.identities : [];
  const hasEmailIdentity = identities.some((identity) => identity.provider === 'email');
  const hasGoogleIdentity = identities.some((identity) => identity.provider === 'google');
  const isVerifiedRealEmail = hasVerifiedRealEmail(user, profile);
  const [isLinkingGoogle, setIsLinkingGoogle] = useState(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('mindflow_google_link_result');
      if (!raw) return;
      sessionStorage.removeItem('mindflow_google_link_result');
      const parsed = JSON.parse(raw) as { ok?: boolean; error?: string };
      if (parsed?.ok) {
        triggerHaptic('success');
        showToast({
          title: 'Google Account Connected',
          message: 'You can now sign in with Google or your MindFlow credentials.',
          variant: 'success',
          duration: 4500,
        });
        showMessage('Google account linked successfully!');
        void refreshUser().catch(() => {});
        void refreshProfile().catch(() => {});
      } else {
        showMessage(parsed?.error || 'Could not complete Google account linking. Please try again.', true);
      }
    } catch {}
  }, [refreshProfile, refreshUser, showToast]);

  const handleLinkGoogleAccount = async () => {
    if (isLinkingGoogle || hasGoogleIdentity) return;
    triggerHaptic('light');
    setIsLinkingGoogle(true);
    try {
      try {
        sessionStorage.setItem('mindflow_google_link_pending', 'true');
      } catch {}
      const { error: linkError } = await supabase.auth.linkIdentity({
        provider: 'google',
        options: {
          redirectTo: buildAuthRedirectUrl('oauth'),
        },
      });
      if (linkError) {
        try {
          sessionStorage.removeItem('mindflow_google_link_pending');
        } catch {}
        const rawMsg = String(linkError.message || '').toLowerCase();
        if (rawMsg.includes('manual linking is disabled')) {
          showMessage(
            'Google account linking is not enabled on the server yet. Please contact support or sign in with your linked email.',
            true
          );
        } else if (rawMsg.includes('already') || rawMsg.includes('linked') || rawMsg.includes('exists')) {
          showMessage(
            'This Google account is already linked to another MindFlow account.',
            true
          );
        } else {
          showMessage(formatAuthError(linkError, 'signin').message, true);
        }
      } else {
        await refreshUser().catch(() => {});
        triggerHaptic('success');
        showMessage('Redirecting to Google to link your account...');
      }
    } catch (err: any) {
      try {
        sessionStorage.removeItem('mindflow_google_link_pending');
      } catch {}
      showMessage(formatAuthError(err, 'signin').message, true);
    } finally {
      setIsLinkingGoogle(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      showMessage('Password cannot be empty.', true);
      return;
    }

    const policy = validatePasswordPolicy(password);
    if (!policy.valid) {
      showMessage(policy.message || `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`, true);
      return;
    }

    if (password !== confirmPassword) {
      showMessage('Passwords do not match.', true);
      return;
    }

    setLoading(true);
    try {
      const { error: pwdError } = await supabase.auth.updateUser({ password });
      if (pwdError) {
        showMessage(formatAuthError(pwdError, 'password_update').message, true);
      } else {
        await refreshUser().catch(() => {});
        triggerHaptic('success');
        showMessage(
          hasEmailIdentity
            ? 'Password updated successfully!'
            : 'Password linked! You can now also sign in using your username or email and password.'
        );
        setPassword('');
        setConfirmPassword('');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteAccount = () => {
    navigate(ROUTES.SETTINGS.DELETE_ACCOUNT);
  };

  const displayAvatarUrl = getCanonicalAvatarUrl(profile, user);
  const displayTargetExam =
    activeExamObj?.displayName ||
    profile?.target_exam ||
    (user?.user_metadata?.target_exam as string) ||
    'Not Set';

  return (
    <>
      <div className="min-h-[100dvh] w-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-32 md:pb-20 scroll-mb-28 overflow-x-clip transition-colors duration-200">
        <DedicatedPageHeader
          title="Edit Profile & Security"
          onBack={onBack}
          backLabel="Back to Profile"
          maxWidthClass="max-w-2xl"
        />

        <div className="max-w-2xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5">
          {error && (
            <div
              role="alert"
              aria-live="assertive"
              className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 px-4 py-3 rounded-xl flex items-center gap-3"
            >
              <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span className="text-sm font-medium">{error}</span>
            </div>
          )}
          {message && (
            <div
              role="status"
              aria-live="polite"
              className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-300 px-4 py-3 rounded-xl flex items-center gap-3"
            >
              <Check className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span className="text-sm font-medium">{message}</span>
            </div>
          )}

          {/* --- Profile Photo Card (Relocated from Read-Only ProfilePage) --- */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-5">
            <div className="flex items-center gap-4">
              <div className="relative shrink-0">
                <PresenceAvatar
                  userId={user?.id || ''}
                  avatarUrl={displayAvatarUrl}
                  altText="Profile avatar"
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border-2 border-slate-200 dark:border-slate-700"
                />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Profile Photo</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Upload a clear square image (JPG or PNG).
                </p>
                <input
                  type="file"
                  ref={avatarInputRef}
                  className="hidden"
                  onChange={handleAvatarFileSelect}
                  accept="image/png, image/jpeg, image/webp"
                />
                <button
                  type="button"
                  data-testid="settings-change-photo-btn"
                  onClick={() => {
                    triggerHaptic('light');
                    avatarInputRef.current?.click();
                  }}
                  disabled={uploadingAvatar}
                  className="mt-2.5 min-h-[44px] px-4 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-xs font-bold inline-flex items-center gap-2 hover:bg-indigo-100 dark:hover:bg-indigo-950/80 active:scale-95 transition-all touch-manipulation cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-4 h-4" aria-hidden="true" />
                  <span>Change Photo</span>
                </button>
              </div>
            </div>
          </section>

          {/* --- Personal Information Card --- */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-5 sm:p-6">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mb-4">
              Personal Information
            </h2>
            <div className="space-y-4">
              <EditableField
                id="settings-fullname"
                label="Full Name"
                icon={User}
                value={profile?.full_name || (user?.user_metadata?.full_name as string) || ''}
                onSave={(v) => updateMetadata('full_name', v, 'Full name updated!')}
                placeholder="Enter your full name"
              />

              {/* Dedicated Live @Username Editor */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="settings-username"
                    className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider"
                  >
                    Username
                  </label>
                  <span className="text-[11px] text-slate-400 dark:text-slate-500">
                    {USERNAME_MIN_LENGTH}–{USERNAME_MAX_LENGTH} chars (a-z, 0-9, _, .)
                  </span>
                </div>
                <div className="relative flex items-center">
                  <AtSign
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-indigo-500 dark:text-indigo-400 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="settings-username"
                    data-testid="settings-username-input"
                    type="text"
                    autoComplete="username"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={USERNAME_MAX_LENGTH}
                    readOnly={!isEditingUsername}
                    value={usernameDraft}
                    onChange={(e) =>
                      setUsernameDraft(e.target.value.toLowerCase().replace(/\s+/g, ''))
                    }
                    placeholder="your_username"
                    className={`w-full min-h-[48px] pl-10 py-2.5 border rounded-xl outline-none text-sm transition-all ${
                      isEditingUsername
                        ? 'pr-24 bg-white dark:bg-slate-800 border-indigo-400 dark:border-indigo-500 text-slate-900 dark:text-white ring-2 ring-indigo-500/20'
                        : 'pr-12 bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                    }`}
                  />
                  <div className="absolute right-1 top-1/2 -translate-y-1/2 flex gap-0.5">
                    {isEditingUsername ? (
                      <>
                        <button
                          type="button"
                          data-testid="settings-username-save"
                          onClick={() => void handleSaveUsername()}
                          disabled={
                            savingUsername ||
                            usernameCheckState === 'taken' ||
                            usernameCheckState === 'reserved' ||
                            usernameCheckState === 'invalid'
                          }
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 active:scale-95 transition-all cursor-pointer disabled:opacity-40"
                          aria-label="Save Username"
                        >
                          {savingUsername ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Check className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsEditingUsername(false);
                            setUsernameDraft(profile?.username || '');
                          }}
                          disabled={savingUsername}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 active:scale-95 transition-all cursor-pointer"
                          aria-label="Cancel editing Username"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        data-testid="settings-username-edit"
                        onClick={() => {
                          triggerHaptic('light');
                          setIsEditingUsername(true);
                        }}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-400 active:scale-95 transition-all cursor-pointer"
                        aria-label="Edit Username"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
                {isEditingUsername && usernameCheckMsg && (
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <p
                      data-testid="settings-username-status"
                      role={usernameCheckState === 'error' ? 'alert' : 'status'}
                      aria-live="polite"
                      className={`text-xs font-medium flex items-center gap-1.5 ${
                        usernameCheckState === 'available' || usernameCheckState === 'current'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : usernameCheckState === 'checking'
                          ? 'text-slate-500 dark:text-slate-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {usernameCheckState === 'checking' && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                      )}
                      {(usernameCheckState === 'available' || usernameCheckState === 'current') && (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{usernameCheckMsg}</span>
                    </p>
                    {usernameCheckState === 'error' && (
                      <button
                        type="button"
                        data-testid="settings-username-retry"
                        onClick={async () => {
                          triggerHaptic('light');
                          const clean = normalizeUsernameInput(usernameDraft);
                          const seq = ++usernameSeqRef.current;
                          setUsernameCheckState('checking');
                          setUsernameCheckMsg('Checking availability...');
                          const result = await checkUsernameAvailability(clean, {
                            unavailableFallbackMessage: 'Could not verify availability right now.',
                          });
                          if (seq !== usernameSeqRef.current) return;
                          setUsernameCheckState(result.status);
                          setUsernameCheckMsg(result.message);
                        }}
                        className="min-h-[44px] px-2.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline active:scale-95 shrink-0 cursor-pointer"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                )}
              </div>

              <EditableField
                id="settings-bio"
                label="Bio"
                icon={FileText}
                value={profile?.bio || (user?.user_metadata?.bio as string) || ''}
                onSave={(v) => updateMetadata('bio', v, 'Bio updated!')}
                placeholder="Write a short bio"
                allowClear
              />

              {/* Read-Only Target Exam Link (Single Owner: ProfilePage ManageTargetExamsModal per DEC-0029) */}
              <div>
                <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5">
                  Target Exam
                </label>
                <div className="flex items-center justify-between gap-2 min-h-[48px] pl-3.5 pr-1.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Target className="w-4 h-4 text-indigo-500 dark:text-indigo-400 shrink-0" aria-hidden="true" />
                    <span className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                      {displayTargetExam}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onBack();
                    }}
                    className="min-h-[44px] px-3 rounded-lg text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 active:scale-95 transition-all shrink-0 cursor-pointer"
                  >
                    Manage on Profile
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <EditableField
                  id="settings-phone"
                  label="Phone Number"
                  icon={Phone}
                  type="tel"
                  value={profile?.phone || (user?.user_metadata?.phone as string) || ''}
                  onSave={(v) => updateMetadata('phone', v, 'Phone updated!')}
                  placeholder="+91 XXXXX XXXXX"
                  allowClear
                />
                <EditableField
                  id="settings-dob"
                  label="Date of Birth"
                  icon={Calendar}
                  type="date"
                  value={profile?.dob || (user?.user_metadata?.dob as string) || ''}
                  onSave={(v) => updateMetadata('dob', v, 'Date of birth updated!')}
                  allowClear
                />
              </div>

              <div>
                <label
                  htmlFor="settings-email"
                  className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5"
                >
                  Email Address
                </label>
                {hasVerifiedRealEmail(user, profile) ? (
                  <div className="relative">
                    <Mail
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500"
                      aria-hidden="true"
                    />
                    <input
                      id="settings-email"
                      data-testid="settings-email-input"
                      type="email"
                      value={getVisibleAccountEmail(user, profile) || ''}
                      readOnly
                      className="w-full min-h-[48px] pl-10 pr-4 py-2.5 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 cursor-not-allowed text-sm"
                    />
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 min-h-[48px] pl-3.5 pr-1.5 py-1.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Mail className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                      <span
                        data-testid="settings-email-unlinked"
                        className="text-sm font-medium text-amber-900 dark:text-amber-200 truncate"
                      >
                        Not linked — Verify Email
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="settings-verify-email-btn"
                      onClick={() => {
                        triggerHaptic('light');
                        setIsVerifyEmailOpen(true);
                      }}
                      className="min-h-[44px] px-3 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 active:scale-95 transition-all shrink-0 cursor-pointer"
                    >
                      Verify Email
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* --- Safety & Activity Card --- */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-5 sm:p-6">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white mb-4">
              Safety &amp; Activity
            </h2>
            <button
              type="button"
              onClick={() => navigate(ROUTES.SETTINGS.MY_REPORTS)}
              className="w-full min-h-[52px] flex items-center justify-between p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-[0.99] transition-all cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-rose-100 dark:bg-rose-950/50 rounded-xl flex items-center justify-center text-rose-600 dark:text-rose-400">
                  <ShieldAlert className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="text-left">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">My Reports</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Track the status of your reports
                  </p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
            </button>
          </section>

          {/* --- Security Settings Card --- */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                Security Settings
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                {hasGoogleIdentity && (
                  <span
                    data-testid="settings-badge-google-connected"
                    className="px-2.5 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800"
                  >
                    Google Connected
                  </span>
                )}
                {hasEmailIdentity && (
                  <span
                    data-testid="settings-badge-password-enabled"
                    className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                  >
                    Password Enabled
                  </span>
                )}
              </div>
            </div>

            {!hasGoogleIdentity && isVerifiedRealEmail && (
              <div
                data-testid="settings-link-google-section"
                className="mb-5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/90 dark:border-slate-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Link Google Account
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Connect Google for 1-tap sign-in under your same unified MindFlow account &amp; purchases.
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="settings-link-google-btn"
                  disabled={isLinkingGoogle}
                  onClick={() => void handleLinkGoogleAccount()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-2xs active:scale-95 transition-all shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {isLinkingGoogle ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Connecting...</span>
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                        />
                      </svg>
                      <span>Link Google Account</span>
                    </>
                  )}
                </button>
              </div>
            )}

            <div className="mb-6">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-1">
                {hasEmailIdentity ? 'Change Password' : 'Set a Password (Link Email Login)'}
              </h3>
              {!hasEmailIdentity && (
                <div
                  data-testid="settings-google-password-guidance"
                  className="mb-3 p-3 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200/80 dark:border-indigo-800/70 text-xs text-indigo-900 dark:text-indigo-200 leading-relaxed"
                >
                  <strong>1 Email = 1 Unified Account:</strong> You signed up with Google, so you don&apos;t have a password yet. Set an {MIN_PASSWORD_LENGTH}+ character password below (uppercase, lowercase, number &amp; symbol) to also sign in using your <strong>@username</strong> or <strong>email + password</strong> on the same account.
                </div>
              )}
              <form onSubmit={handleUpdatePassword} noValidate className="space-y-3.5">
                <div>
                  <div className="relative flex items-center">
                    <Lock
                      className="absolute left-3.5 w-4 h-4 text-slate-400 dark:text-slate-500 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="settings-new-password"
                      name="new-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      minLength={MIN_PASSWORD_LENGTH}
                      aria-label="New Password"
                      placeholder={`New Password (min ${MIN_PASSWORD_LENGTH} chars)`}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full min-h-[48px] pl-10 pr-12 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide new password' : 'Show new password'}
                      aria-pressed={showPassword}
                      className="absolute right-0 inset-y-0 min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <PasswordStrengthMeter password={password} />
                </div>

                <div className="relative flex items-center">
                  <Lock
                    className="absolute left-3.5 w-4 h-4 text-slate-400 dark:text-slate-500 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="settings-confirm-password"
                    name="confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    minLength={MIN_PASSWORD_LENGTH}
                    aria-label="Confirm New Password"
                    placeholder="Confirm New Password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full min-h-[48px] pl-10 pr-12 py-2.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    aria-pressed={showConfirmPassword}
                    className="absolute right-0 inset-y-0 min-w-[44px] flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                <Button
                  type="submit"
                  disabled={loading}
                  variant="secondary"
                  className="w-full sm:w-auto min-h-[44px] active:scale-95"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin mr-2" /> Updating...
                    </>
                  ) : hasEmailIdentity ? (
                    'Update Password'
                  ) : (
                    'Link Password'
                  )}
                </Button>
              </form>
            </div>

            <div className="pt-5 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-rose-600 dark:text-rose-400 flex items-center gap-2 mb-1.5">
                <AlertTriangle className="w-4 h-4" aria-hidden="true" /> Danger Zone
              </h3>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mb-3.5">
                Once you delete your account, there is no going back. Please be certain.
              </p>
              <button
                type="button"
                onClick={handleDeleteAccount}
                className="min-h-[44px] px-4 py-2 border border-rose-200 dark:border-rose-900/70 bg-rose-50/40 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 font-bold text-sm rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/60 active:scale-95 transition-all inline-flex items-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" /> Delete Account
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Native Top-Layer Avatar Cropper Dialog (Android HW back safe) */}
      <NativeDialog
        isOpen={!!imageSrc}
        onClose={() => {
          if (!uploadingAvatar) setImageSrc(null);
        }}
        ariaLabelledBy="avatar-cropper-title"
        panelClassName="max-w-md w-full bg-white dark:bg-slate-900 rounded-3xl overflow-hidden border border-slate-200 dark:border-slate-800"
      >
        <div className="p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2
              id="avatar-cropper-title"
              className="text-base font-bold text-slate-900 dark:text-white"
            >
              Crop Profile Photo
            </h2>
            <button
              type="button"
              onClick={() => !uploadingAvatar && setImageSrc(null)}
              disabled={uploadingAvatar}
              aria-label="Close cropper"
              className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {imageSrc && (
            <div className="relative w-full h-64 sm:h-72 rounded-2xl overflow-hidden bg-slate-900">
              <Cropper
                image={imageSrc}
                crop={crop}
                zoom={zoom}
                aspect={1}
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onCropComplete={onCropComplete}
                cropShape="round"
                showGrid={false}
              />
            </div>
          )}

          <div>
            <label
              htmlFor="avatar-zoom-range"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5"
            >
              Zoom
            </label>
            <input
              id="avatar-zoom-range"
              type="range"
              min={1}
              max={3}
              step={0.1}
              value={zoom}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg accent-indigo-600 cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setImageSrc(null)}
              disabled={uploadingAvatar}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-sm hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-95 transition-all cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleAvatarUpload()}
              disabled={uploadingAvatar}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-indigo-600 text-white font-bold text-sm hover:bg-indigo-700 active:scale-95 transition-all inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {uploadingAvatar ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Uploading...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" /> Apply Photo
                </>
              )}
            </button>
          </div>
        </div>
      </NativeDialog>

      <VerifyIdentityModal
        isOpen={isVerifyEmailOpen}
        onClose={() => setIsVerifyEmailOpen(false)}
      />
    </>
  );
};

export default SettingsPage;
