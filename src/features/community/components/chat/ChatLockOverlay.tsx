import React, { useState, useEffect } from 'react';
import { Lock, Delete } from 'lucide-react';
import { chatCacheService } from '../../services/chatCacheService';

const safeIsChatLockEnabled = () =>
  typeof chatCacheService?.isChatLockEnabled === 'function'
    ? chatCacheService.isChatLockEnabled()
    : false;

const safeIsChatSessionUnlocked = () =>
  typeof chatCacheService?.isChatSessionUnlocked === 'function'
    ? chatCacheService.isChatSessionUnlocked()
    : true;

const safeVerifyChatLockPin = async (pin: string) =>
  typeof chatCacheService?.verifyChatLockPin === 'function'
    ? chatCacheService.verifyChatLockPin(pin)
    : false;

interface ChatLockOverlayProps {
  children: React.ReactNode;
}

export const ChatLockOverlay: React.FC<ChatLockOverlayProps> = ({ children }) => {
  const [isEnabled, setIsEnabled] = useState(() => safeIsChatLockEnabled());
  const [isUnlocked, setIsUnlocked] = useState(() => safeIsChatSessionUnlocked());
  const [isAppHiddenBlur, setIsAppHiddenBlur] = useState(false);
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setIsEnabled(safeIsChatLockEnabled());
    setIsUnlocked(safeIsChatSessionUnlocked());

    const handleVisibility = () => {
      const enabled = safeIsChatLockEnabled();
      setIsEnabled(enabled);
      if (!enabled) return;
      if (document.visibilityState === 'hidden') {
        setIsAppHiddenBlur(true);
      } else {
        setIsAppHiddenBlur(false);
      }
    };

    const handleWindowBlur = () => {
      if (safeIsChatLockEnabled()) setIsAppHiddenBlur(true);
    };
    const handleWindowFocus = () => setIsAppHiddenBlur(false);

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
    };
  }, []);

  if (!isEnabled) {
    return <>{children}</>;
  }

  if (isAppHiddenBlur && isUnlocked) {
    return (
      <div className="relative h-[100dvh] w-full overflow-hidden">
        <div className="blur-xl pointer-events-none select-none">{children}</div>
        <div
          data-testid="chat-privacy-blur-shield"
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-2xl flex flex-col items-center justify-center text-white"
        >
          <Lock size={36} className="mb-3 text-indigo-400" />
          <p className="text-sm font-semibold">MindFlow Chats Protected</p>
        </div>
      </div>
    );
  }

  if (isUnlocked) {
    return <>{children}</>;
  }

  const handleDigit = async (digit: string) => {
    setErrorMsg('');
    const next = `${pin}${digit}`.slice(0, 6);
    setPin(next);
    if (next.length >= 4) {
      const ok = await safeVerifyChatLockPin(next);
      if (ok) {
        setPin('');
        setIsUnlocked(true);
      } else if (next.length === 6) {
        setErrorMsg('Incorrect PIN. Try again.');
        setPin('');
      }
    }
  };

  const handleVerifySubmit = async () => {
    if (pin.length < 4) {
      setErrorMsg('Enter at least 4 digits.');
      return;
    }
    const ok = await safeVerifyChatLockPin(pin);
    if (ok) {
      setPin('');
      setIsUnlocked(true);
    } else {
      setErrorMsg('Incorrect PIN. Try again.');
      setPin('');
    }
  };

  return (
    <div
      data-testid="chat-pin-lock-screen"
      className="h-[100dvh] w-full flex flex-col items-center justify-center bg-slate-50 dark:bg-[#020617] text-slate-900 dark:text-slate-100 p-6 select-none"
    >
      <div className="w-16 h-16 rounded-2xl bg-indigo-600/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-4">
        <Lock size={30} />
      </div>
      <h1 className="text-lg font-bold">MindFlow Chats Locked</h1>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-5">
        Enter your chat PIN to view conversations
      </p>

      <div className="flex items-center gap-2.5 mb-3">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <span
            key={i}
            className={`w-3.5 h-3.5 rounded-full border transition-all ${
              i < pin.length
                ? 'bg-indigo-600 border-indigo-600 scale-110'
                : 'border-slate-300 dark:border-slate-700'
            }`}
          />
        ))}
      </div>

      {errorMsg && <p className="text-xs text-rose-500 font-medium mb-3">{errorMsg}</p>}

      <div className="grid grid-cols-3 gap-3 max-w-[260px] w-full mt-2">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => handleDigit(d)}
            className="min-h-[52px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-lg font-bold shadow-xs active:scale-90 transition-transform cursor-pointer"
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setPin((p) => p.slice(0, -1))}
          aria-label="Backspace PIN"
          className="min-h-[52px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center active:scale-90 transition-transform cursor-pointer"
        >
          <Delete size={20} />
        </button>
        <button
          type="button"
          onClick={() => handleDigit('0')}
          className="min-h-[52px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-lg font-bold shadow-xs active:scale-90 transition-transform cursor-pointer"
        >
          0
        </button>
        <button
          type="button"
          data-testid="chat-lock-unlock-btn"
          onClick={handleVerifySubmit}
          className="min-h-[52px] rounded-2xl bg-indigo-600 text-white text-xs font-bold shadow-md active:scale-95 transition-transform cursor-pointer"
        >
          Unlock
        </button>
      </div>
    </div>
  );
};
