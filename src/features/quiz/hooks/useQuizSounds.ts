import { useCallback, useEffect } from 'react';
import { useSettingsStore } from '../../../stores/useSettingsStore';

let sharedAudioCtx: AudioContext | null = null;
let unlockListenersAttached = false;

function getOrCreateSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedAudioCtx) {
    const AudioCtxCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return null;
    try {
      sharedAudioCtx = new AudioCtxCtor();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

function handleFirstGestureUnlock() {
  const ctx = getOrCreateSharedAudioContext();
  if (!ctx) return;

  const detach = () => {
    if (!unlockListenersAttached || typeof window === 'undefined') return;
    window.removeEventListener('pointerdown', handleFirstGestureUnlock, true);
    window.removeEventListener('touchstart', handleFirstGestureUnlock, true);
    window.removeEventListener('keydown', handleFirstGestureUnlock, true);
    unlockListenersAttached = false;
  };

  if (ctx.state === 'suspended') {
    ctx.resume()
      .then(() => {
        if (ctx.state === 'running') detach();
      })
      .catch(() => {});
  } else if (ctx.state === 'running') {
    detach();
  }
}

function attachGlobalAudioUnlock() {
  if (unlockListenersAttached || typeof window === 'undefined') return;
  unlockListenersAttached = true;
  window.addEventListener('pointerdown', handleFirstGestureUnlock, { capture: true, passive: true });
  window.addEventListener('touchstart', handleFirstGestureUnlock, { capture: true, passive: true });
  window.addEventListener('keydown', handleFirstGestureUnlock, { capture: true, passive: true });
}

/** Reset singleton context — intended for unit tests only. */
export function __resetQuizAudioContextForTests() {
  sharedAudioCtx = null;
  if (unlockListenersAttached && typeof window !== 'undefined') {
    window.removeEventListener('pointerdown', handleFirstGestureUnlock, true);
    window.removeEventListener('touchstart', handleFirstGestureUnlock, true);
    window.removeEventListener('keydown', handleFirstGestureUnlock, true);
  }
  unlockListenersAttached = false;
}

function scheduleWithUnlockedContext(renderSound: (ctx: AudioContext) => void) {
  const ctx = getOrCreateSharedAudioContext();
  if (!ctx) return;

  const invokeSafely = () => {
    try {
      renderSound(ctx);
    } catch {
      // Ignore Web Audio scheduling errors on unsupported/mock runtimes
    }
  };

  if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
    Promise.resolve(ctx.resume())
      .then(() => {
        invokeSafely();
      })
      .catch(() => {});
  } else {
    invokeSafely();
  }
}

/**
 * Synthesized sound-effects hook for all MindFlow quiz and mock exam interfaces.
 * Uses a shared singleton AudioContext unlocked on first user gesture and awaits
 * AudioContext.resume() before scheduling oscillators so tones play reliably on
 * Android WebView and desktop browsers.
 */
export const useQuizSounds = (soundEnabledOverride?: boolean) => {
  const globalSoundEnabled = useSettingsStore((state) => state.isSoundEnabled);
  const isSoundEnabled = soundEnabledOverride !== undefined ? soundEnabledOverride : globalSoundEnabled;

  useEffect(() => {
    attachGlobalAudioUnlock();
  }, []);

  /** Soft tactile click for option selection, palette jumps, and bookmarking. */
  const playTap = useCallback(() => {
    if (!isSoundEnabled) return;
    scheduleWithUnlockedContext((ctx) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(680, now + 0.045);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    });
  }, [isSoundEnabled]);

  /** Cheerful 2-note ascending chime for correct answers. */
  const playCorrect = useCallback(() => {
    if (!isSoundEnabled) return;
    scheduleWithUnlockedContext((ctx) => {
      const now = ctx.currentTime;

      const playNote = (freq: number, startOffset: number, duration: number, peakGain: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(peakGain, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.01);
      };

      playNote(587.33, 0, 0.14, 0.24); // D5
      playNote(880.0, 0.08, 0.22, 0.28); // A5
    });
  }, [isSoundEnabled]);

  /** Distinct low double-buzz for wrong answers. */
  const playWrong = useCallback(() => {
    if (!isSoundEnabled) return;
    scheduleWithUnlockedContext((ctx) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(185, now);
      osc.frequency.linearRampToValueAtTime(125, now + 0.26);

      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.29);
    });
  }, [isSoundEnabled]);

  /** Crisp timer tick for countdown warnings. */
  const playTick = useCallback(() => {
    if (!isSoundEnabled) return;
    scheduleWithUnlockedContext((ctx) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(920, now);

      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    });
  }, [isSoundEnabled]);

  /** Celebratory 3-note triad on quiz / mock test submission. */
  const playSubmit = useCallback(() => {
    if (!isSoundEnabled) return;
    scheduleWithUnlockedContext((ctx) => {
      const now = ctx.currentTime;
      const notes = [523.25, 659.25, 783.99]; // C5 - E5 - G5
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const start = now + idx * 0.07;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.22, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.25);
      });
    });
  }, [isSoundEnabled]);

  return { playTap, playCorrect, playWrong, playTick, playSubmit };
};
