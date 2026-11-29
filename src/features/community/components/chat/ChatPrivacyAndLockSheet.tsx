import React, { useState, useEffect } from 'react';
import { Shield, Lock, Timer, Eye, CheckCheck, Bell, X } from 'lucide-react';
import { NativeDialog } from '../../../../components/ui/NativeDialog';
import {
  ChatPrivacySettings,
  DEFAULT_CHAT_PRIVACY,
  fetchChatPrivacyPreferences,
  saveChatPrivacyPreferences,
} from '../../services/nativePushService';
import { chatCacheService } from '../../services/chatCacheService';
import { useNotification } from '../../../../hooks/useNotification';

interface ChatPrivacyAndLockSheetProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
  roomId?: string;
  currentDisappearingSeconds?: number | null;
  onChangeDisappearingSeconds?: (seconds: number | null) => Promise<void> | void;
  onPrivacyUpdated?: (settings: ChatPrivacySettings) => void;
}

const DISAPPEARING_OPTIONS: { label: string; value: number | null }[] = [
  { label: 'Off', value: null },
  { label: '24 Hours', value: 86400 },
  { label: '7 Days', value: 604800 },
  { label: '90 Days', value: 7776000 },
];

export const ChatPrivacyAndLockSheet: React.FC<ChatPrivacyAndLockSheetProps> = ({
  isOpen,
  onClose,
  userId,
  roomId,
  currentDisappearingSeconds = null,
  onChangeDisappearingSeconds,
  onPrivacyUpdated,
}) => {
  const { showToast } = useNotification();
  const [settings, setSettings] = useState<ChatPrivacySettings>(DEFAULT_CHAT_PRIVACY);
  const [pinInput, setPinInput] = useState('');
  const [isSettingPin, setIsSettingPin] = useState(false);
  const [isLockActive, setIsLockActive] = useState(() =>
    typeof chatCacheService?.isChatLockEnabled === 'function'
      ? chatCacheService.isChatLockEnabled()
      : false
  );

  useEffect(() => {
    if (!isOpen || !userId) return;
    fetchChatPrivacyPreferences(userId).then(setSettings);
    setIsLockActive(
      typeof chatCacheService?.isChatLockEnabled === 'function'
        ? chatCacheService.isChatLockEnabled()
        : false
    );
  }, [isOpen, userId]);

  const updatePrivacy = async (patch: Partial<ChatPrivacySettings>) => {
    const optimistic = { ...settings, ...patch };
    setSettings(optimistic);
    onPrivacyUpdated?.(optimistic);
    try {
      const saved = await saveChatPrivacyPreferences(userId, patch);
      setSettings(saved);
      onPrivacyUpdated?.(saved);
    } catch {
      showToast({ title: 'Error', message: 'Could not save privacy setting.', variant: 'error' });
    }
  };

  const handleEnablePinLock = async () => {
    const clean = pinInput.trim();
    if (!/^\d{4,6}$/.test(clean)) {
      showToast({
        title: 'Invalid PIN',
        message: 'Enter a 4 to 6 digit numeric PIN.',
        variant: 'error',
      });
      return;
    }
    await chatCacheService.setChatLockPin?.(clean);
    setIsLockActive(true);
    setPinInput('');
    setIsSettingPin(false);
    await updatePrivacy({ chat_lock_enabled: true });
    showToast({ title: 'Chat Lock Enabled', message: 'Chats are now protected with PIN & blur shield.', variant: 'success' });
  };

  const handleDisablePinLock = async () => {
    chatCacheService.disableChatLock?.();
    setIsLockActive(false);
    setIsSettingPin(false);
    await updatePrivacy({ chat_lock_enabled: false });
    showToast({ title: 'Chat Lock Disabled', message: 'PIN lock removed.', variant: 'info' });
  };

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={onClose}
      variant="bottom-sheet"
      ariaLabel="Chat privacy and disappearing messages"
      dataTestId="chat-privacy-lock-dialog"
      panelClassName="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200/80 dark:border-slate-800 max-h-[85dvh] flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <Shield size={18} className="text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Chat Privacy & Security
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close privacy settings"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
        >
          <X size={20} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-5 pb-[max(1.5rem,env(safe-area-inset-bottom,0px))]">
        {/* Disappearing Messages (Per-Room when inside room) */}
        {roomId && onChangeDisappearingSeconds && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
              <Timer size={16} className="text-amber-500" />
              <span>Disappearing Messages</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              New messages in this chat automatically erase after the selected timer.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              {DISAPPEARING_OPTIONS.map((opt) => {
                const selected = (currentDisappearingSeconds ?? null) === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    data-testid={`disappearing-opt-${opt.value ?? 'off'}`}
                    onClick={() => onChangeDisappearingSeconds(opt.value)}
                    className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold border transition-all active:scale-95 cursor-pointer ${
                      selected
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Reciprocal Read Receipts */}
        <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <CheckCheck size={16} className="text-sky-500" />
              <span>Read Receipts</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              If turned off, you won&apos;t send or see blue read ticks.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.read_receipts}
            data-testid="toggle-read-receipts"
            onClick={() => updatePrivacy({ read_receipts: !settings.read_receipts })}
            className={`min-w-[52px] min-h-[44px] flex items-center justify-center rounded-xl px-3 text-xs font-bold transition-all active:scale-95 cursor-pointer ${
              settings.read_receipts
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300'
            }`}
          >
            {settings.read_receipts ? 'ON' : 'OFF'}
          </button>
        </div>

        {/* Online & Last Seen Visibility */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
            <Eye size={16} className="text-emerald-500" />
            <span>Online & Last Seen</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'everyone', label: 'Everyone' },
              { id: 'mutual', label: 'Mutual' },
              { id: 'nobody', label: 'Nobody' },
            ].map((opt) => {
              const selected = settings.online_visibility === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`online-vis-${opt.id}`}
                  onClick={() => updatePrivacy({ online_visibility: opt.id as any })}
                  className={`min-h-[44px] px-2 rounded-xl text-xs font-semibold border transition-all active:scale-95 cursor-pointer ${
                    selected
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Lockscreen Notification Privacy */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
            <Bell size={16} className="text-indigo-500" />
            <span>Lockscreen Push Preview</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 'full', label: 'Full Text' },
              { id: 'sender_only', label: 'Name Only' },
              { id: 'hidden', label: 'Hidden' },
            ].map((opt) => {
              const selected = settings.lockscreen_preview === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`lockscreen-mode-${opt.id}`}
                  onClick={() => updatePrivacy({ lockscreen_preview: opt.id as any })}
                  className={`min-h-[44px] px-2 rounded-xl text-xs font-semibold border transition-all active:scale-95 cursor-pointer ${
                    selected
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Chat App Lock (PIN + Switcher Blur) */}
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Lock size={16} className="text-purple-500" />
                <span>Chat PIN Lock & App-Switch Blur</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Blur chat screens when switching apps and require PIN on reopen.
              </p>
            </div>
            {isLockActive ? (
              <button
                type="button"
                data-testid="disable-chat-lock-btn"
                onClick={handleDisablePinLock}
                className="min-h-[44px] px-3 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-bold active:scale-95 cursor-pointer shrink-0"
              >
                Disable
              </button>
            ) : (
              <button
                type="button"
                data-testid="enable-chat-lock-btn"
                onClick={() => setIsSettingPin((p) => !p)}
                className="min-h-[44px] px-3 rounded-xl bg-indigo-600 text-white text-xs font-bold active:scale-95 cursor-pointer shrink-0"
              >
                Set PIN
              </button>
            )}
          </div>

          {isSettingPin && !isLockActive && (
            <div className="flex items-center gap-2">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                placeholder="4-6 digit PIN"
                aria-label="New 4 to 6 digit chat PIN"
                className="flex-1 min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                data-testid="save-chat-pin-btn"
                onClick={handleEnablePinLock}
                className="min-h-[44px] px-4 rounded-xl bg-indigo-600 text-white text-xs font-bold active:scale-95 cursor-pointer"
              >
                Save PIN
              </button>
            </div>
          )}
        </div>
      </div>
    </NativeDialog>
  );
};
