import { useState, useRef, useEffect, useCallback } from 'react';
import {
  chunkTtsText,
  prepareQuestionTextForTts,
  type TtsLangCode,
} from '../utils/ttsTextSanitizer';

export interface SpeakOptions {
  /** Target BCP-47 speech language. Auto-detected from Devanagari script if omitted. */
  lang?: TtsLangCode;
  /** Speech rate (default 0.96 for clear exam question reading). */
  rate?: number;
  /** Skip sanitizer if caller already sanitized text. */
  alreadySanitized?: boolean;
}

interface UseTextToSpeechReturn {
  /** Trigger native text-to-speech playback with automatic sanitization & chunking. */
  speak: (text: string, options?: SpeakOptions) => Promise<void>;
  /** Stop playback immediately and invalidate any queued chunks. */
  stop: () => void;
  /** Whether speech is currently playing. */
  isPlaying: boolean;
  /** Whether voices are briefly initializing before playback starts. */
  isLoading: boolean;
  /** Error message if speech synthesis is unavailable or fails. */
  error: string | null;
}

const DEVANAGARI_RE = /[\u0900-\u097F]/;

function detectSpeechLang(text: string): TtsLangCode {
  return DEVANAGARI_RE.test(text) ? 'hi-IN' : 'en-IN';
}

function waitForVoices(synth: SpeechSynthesis, timeoutMs = 350): Promise<SpeechSynthesisVoice[]> {
  const existing = typeof synth.getVoices === 'function' ? synth.getVoices() : [];
  if (existing.length > 0) return Promise.resolve(existing);

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (typeof synth.removeEventListener === 'function') {
        synth.removeEventListener('voiceschanged', handleVoicesChanged);
      }
      resolve(typeof synth.getVoices === 'function' ? synth.getVoices() : []);
    };

    const handleVoicesChanged = () => finish();
    const timer = setTimeout(finish, timeoutMs);

    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', handleVoicesChanged);
    } else {
      // Fallback for minimal environments without EventTarget on speechSynthesis
      const prevHandler = synth.onvoiceschanged;
      synth.onvoiceschanged = (ev) => {
        if (typeof prevHandler === 'function') {
          prevHandler.call(synth, ev);
        }
        finish();
      };
    }
  });
}

function selectVoiceForLang(
  voices: SpeechSynthesisVoice[],
  lang: TtsLangCode
): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;
  const normalizedLang = lang.toLowerCase();

  if (normalizedLang.startsWith('hi')) {
    // Strictly select a Hindi voice (NEVER fall back to en-IN just because it contains 'IN')
    return (
      voices.find((v) => v.lang.toLowerCase() === 'hi-in') ??
      voices.find((v) => v.lang.toLowerCase().startsWith('hi')) ??
      null
    );
  }

  return (
    voices.find((v) => v.lang.toLowerCase() === 'en-in') ??
    voices.find((v) => v.lang.toLowerCase().startsWith('en-')) ??
    voices.find((v) => v.lang.toLowerCase() === 'en') ??
    null
  );
}

/**
 * Reliable, zero-secret Native Text-to-Speech hook using `window.speechSynthesis`.
 * Sanitizes HTML/Markdown/LaTeX, picks strict language-matched voices (`hi-IN` vs `en-IN`),
 * and chunks long exam stems at sentence boundaries so Chrome/Android WebView never truncates playback.
 */
export function useTextToSpeech(): UseTextToSpeechReturn {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const playbackSeqRef = useRef(0);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  const stop = useCallback(() => {
    playbackSeqRef.current += 1;
    activeUtteranceRef.current = null;
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancel errors on unsupported WebView implementations
      }
    }
    setIsLoading(false);
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    return () => {
      playbackSeqRef.current += 1;
      activeUtteranceRef.current = null;
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore unmount cancel error
        }
      }
    };
  }, []);

  const speak = useCallback(async (rawText: string, options?: SpeakOptions) => {
    const seq = ++playbackSeqRef.current;
    setError(null);

    if (
      typeof window === 'undefined' ||
      !window.speechSynthesis ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      setIsPlaying(false);
      setIsLoading(false);
      setError('Read-aloud is not supported on this device browser.');
      return;
    }

    const lang: TtsLangCode = options?.lang ?? detectSpeechLang(rawText);
    const cleanedText = options?.alreadySanitized
      ? rawText.trim()
      : prepareQuestionTextForTts(rawText, lang);

    if (!cleanedText) {
      setIsPlaying(false);
      setIsLoading(false);
      return;
    }

    const synth = window.speechSynthesis;
    try {
      synth.cancel();
    } catch {
      // Ignore cancel errors
    }

    setIsLoading(true);
    const voices = await waitForVoices(synth);
    if (playbackSeqRef.current !== seq) {
      setIsLoading(false);
      return;
    }

    const matchedVoice = selectVoiceForLang(voices, lang);
    const chunks = chunkTtsText(cleanedText, 180);
    const rate = options?.rate ?? 0.96;

    setIsLoading(false);
    setIsPlaying(true);

    try {
      for (const chunk of chunks) {
        if (playbackSeqRef.current !== seq) break;

        await new Promise<void>((resolve, reject) => {
          const utterance = new SpeechSynthesisUtterance(chunk);
          utterance.lang = lang;
          utterance.rate = rate;
          if (matchedVoice) {
            utterance.voice = matchedVoice;
          }

          activeUtteranceRef.current = utterance;

          utterance.onstart = () => {
            if (playbackSeqRef.current === seq) {
              setIsPlaying(true);
            }
          };

          utterance.onend = () => {
            if (activeUtteranceRef.current === utterance) {
              activeUtteranceRef.current = null;
            }
            resolve();
          };

          utterance.onerror = (event: SpeechSynthesisErrorEvent | any) => {
            if (activeUtteranceRef.current === utterance) {
              activeUtteranceRef.current = null;
            }
            const errType = String(event?.error ?? '').toLowerCase();
            // 'interrupted' and 'canceled' happen normally when user stops or switches questions
            if (
              playbackSeqRef.current !== seq ||
              errType === 'interrupted' ||
              errType === 'canceled'
            ) {
              resolve();
              return;
            }
            reject(new Error(errType ? `TTS error: ${errType}` : 'Unable to read question aloud.'));
          };

          synth.speak(utterance);
        });
      }
    } catch (err: any) {
      if (playbackSeqRef.current === seq) {
        setError(err?.message || 'Unable to read question aloud.');
      }
    } finally {
      if (playbackSeqRef.current === seq) {
        setIsPlaying(false);
        setIsLoading(false);
      }
    }
  }, []);

  return { speak, stop, isPlaying, isLoading, error };
}
