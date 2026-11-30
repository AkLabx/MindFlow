import React, { useState, useRef, useEffect, useCallback, useId } from 'react';
import { Play, Pause, Mic, AlertCircle } from 'lucide-react';
import { PresenceAvatar } from '../../../../components/ui/PresenceAvatar';
import * as chatApi from '../../api/chatApi';

const hasResolveExport = (): boolean =>
  Object.keys(chatApi).includes('resolveChatMediaUrls') &&
  typeof chatApi.resolveChatMediaUrls === 'function';

const VOICE_PLAY_EVENT = 'mindflow:voice-play';
const DEFAULT_WAVEFORM_BARS = [
  30, 45, 80, 60, 40, 75, 90, 65, 50, 85, 100, 70, 55, 90, 65, 45, 80, 50, 40, 70, 85, 60, 40,
  30,
];

function normalizeWaveformPeaks(peaks?: number[] | null): number[] {
  if (!Array.isArray(peaks) || peaks.length === 0) {
    return DEFAULT_WAVEFORM_BARS;
  }
  const maxRaw = Math.max(...peaks, 1);
  // Peaks captured in chat_room_messages are 0..15 quantized integers; scale safely to 22..100%
  const scaleMax = maxRaw <= 15 ? 15 : 100;
  return peaks.slice(0, 32).map((val) => {
    const ratio = Math.max(0, Math.min(1, Number(val || 0) / scaleMax));
    return Math.round(22 + ratio * 78);
  });
}

interface VoiceNotePlayerProps {
  audioUrl: string;
  rawAudioUrl?: string | null;
  duration?: number | null;
  peaks?: number[] | null;
  senderAvatar?: string | null;
  senderId?: string;
  senderName?: string;
  isMine: boolean;
}

export const VoiceNotePlayer: React.FC<VoiceNotePlayerProps> = ({
  audioUrl,
  rawAudioUrl = null,
  duration = 0,
  peaks = null,
  senderAvatar,
  senderId = '',
  senderName = 'User',
  isMine,
}) => {
  const playerId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [isVisibleNearViewport, setIsVisibleNearViewport] = useState(
    () => typeof IntersectionObserver === 'undefined'
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasAudioError, setHasAudioError] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(duration || 0);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlLoadedRef = useRef<string | null>(null);
  const fetchedBlobUrlRef = useRef<string | null>(null);
  const didTryBlobRecoveryRef = useRef(false);
  const isSeekingRef = useRef(false);
  const totalDurationRef = useRef<number>(duration || 0);
  totalDurationRef.current = totalDuration;

  const revokeFetchedBlob = useCallback(() => {
    if (fetchedBlobUrlRef.current) {
      try {
        URL.revokeObjectURL(fetchedBlobUrlRef.current);
      } catch {
        // Ignore
      }
      fetchedBlobUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (duration && duration > 0) {
      const rounded = Math.round(duration);
      totalDurationRef.current = rounded;
      setTotalDuration(rounded);
    }
  }, [duration]);

  // Lazy-hydrate offscreen audio elements via IntersectionObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsVisibleNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisibleNearViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: '250px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const resolvePlayableRemoteUrl = useCallback(async (): Promise<string> => {
    const candidate = rawAudioUrl || audioUrl;
    if (
      candidate &&
      !candidate.startsWith('blob:') &&
      !candidate.startsWith('data:') &&
      (!candidate.includes('?token=') || Boolean(rawAudioUrl)) &&
      hasResolveExport()
    ) {
      try {
        const signedMap = await chatApi.resolveChatMediaUrls([candidate]);
        const fresh = signedMap.get(candidate);
        if (fresh) return fresh;
      } catch {
        // Fall through to original audioUrl
      }
    }
    return audioUrl;
  }, [audioUrl, rawAudioUrl]);

  const recoverViaBlobAndPlay = useCallback(
    async (audio: HTMLAudioElement, shouldPlay: boolean) => {
      if (didTryBlobRecoveryRef.current) return false;
      didTryBlobRecoveryRef.current = true;
      try {
        const targetUrl = await resolvePlayableRemoteUrl();
        if (!targetUrl || targetUrl.startsWith('blob:') || targetUrl.startsWith('data:')) {
          return false;
        }
        if (typeof fetch !== 'function' || typeof URL?.createObjectURL !== 'function') {
          return false;
        }
        const res = await fetch(targetUrl);
        if (!res.ok) return false;
        const rawBlob = await res.blob();
        if (!rawBlob || rawBlob.size === 0) return false;
        revokeFetchedBlob();
        const blobUrl = URL.createObjectURL(rawBlob);
        fetchedBlobUrlRef.current = blobUrl;
        audio.src = blobUrl;
        audio.muted = false;
        audio.volume = 1;
        audio.load?.();
        setHasAudioError(false);
        if (shouldPlay) {
          audio.playbackRate = playbackRate;
          await Promise.resolve(audio.play());
          setIsPlaying(true);
        }
        return true;
      } catch {
        return false;
      }
    },
    [playbackRate, resolvePlayableRemoteUrl, revokeFetchedBlob]
  );

  const ensureAudioElement = useCallback((): HTMLAudioElement | null => {
    if (!audioUrl) return null;
    if (audioRef.current && audioUrlLoadedRef.current === audioUrl) {
      return audioRef.current;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    didTryBlobRecoveryRef.current = false;
    setHasAudioError(false);

    const initialSrc = fetchedBlobUrlRef.current || audioUrl;
    const audio = new Audio(initialSrc);
    try {
      audio.preload = 'metadata';
      audio.muted = false;
      audio.volume = 1;
    } catch {
      // Ignore read-only properties in partial test mocks
    }
    audioRef.current = audio;
    audioUrlLoadedRef.current = audioUrl;

    const syncDurationFromEl = () => {
      if (audio.duration && !isNaN(audio.duration) && isFinite(audio.duration)) {
        const rounded = Math.round(audio.duration);
        totalDurationRef.current = rounded;
        setTotalDuration(rounded);
      } else if (duration && duration > 0) {
        const rounded = Math.round(duration);
        totalDurationRef.current = rounded;
        setTotalDuration(rounded);
      }
    };

    audio.onloadedmetadata = syncDurationFromEl;
    audio.ondurationchange = syncDurationFromEl;

    audio.ontimeupdate = () => {
      if (!isSeekingRef.current) {
        setCurrentTime(audio.currentTime);
      }
      if (!isFinite(totalDurationRef.current) || totalDurationRef.current <= 0) {
        syncDurationFromEl();
      }
    };

    audio.onended = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };

    audio.onerror = () => {
      void recoverViaBlobAndPlay(audio, false).then((ok) => {
        if (!ok) {
          setIsPlaying(false);
          setHasAudioError(true);
        }
      });
    };

    return audio;
  }, [audioUrl, duration, recoverViaBlobAndPlay]);

  // Preload metadata once bubble approaches viewport; teardown on unmount or URL rotation
  useEffect(() => {
    if (isVisibleNearViewport && audioUrl) {
      ensureAudioElement();
    }
  }, [isVisibleNearViewport, audioUrl, ensureAudioElement]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      audioUrlLoadedRef.current = null;
      revokeFetchedBlob();
      setIsPlaying(false);
    };
  }, [audioUrl, revokeFetchedBlob]);

  // Single-active-player coordination across all mounted voice bubbles
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOtherPlay = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string }>).detail;
      if (detail?.id && detail.id !== playerId && audioRef.current) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    };
    window.addEventListener(VOICE_PLAY_EVENT, handleOtherPlay);
    return () => window.removeEventListener(VOICE_PLAY_EVENT, handleOtherPlay);
  }, [playerId]);

  const togglePlay = async () => {
    const audio = ensureAudioElement();
    if (!audio) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(VOICE_PLAY_EVENT, { detail: { id: playerId } }));
    }

    setHasAudioError(false);
    try {
      audio.muted = false;
      audio.volume = 1;
      audio.playbackRate = playbackRate;
    } catch {
      // Ignore read-only properties in partial test mocks
    }

    try {
      if (audioUrl.includes('/object/public/chat_media/') && !fetchedBlobUrlRef.current) {
        const freshUrl = await resolvePlayableRemoteUrl();
        if (freshUrl && freshUrl !== audio.src) {
          audio.src = freshUrl;
          audio.load?.();
        }
      }
      await Promise.resolve(audio.play());
      setIsPlaying(true);
    } catch (err) {
      const recovered = await recoverViaBlobAndPlay(audio, true);
      if (!recovered) {
        console.error('Voice playback failed:', err);
        setIsPlaying(false);
        setHasAudioError(true);
      }
    }
  };

  const cycleSpeed = () => {
    const nextRate: 1 | 1.5 | 2 = playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1;
    setPlaybackRate(nextRate);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  };

  const seekByClientX = (containerEl: HTMLDivElement, clientX: number) => {
    const audio = ensureAudioElement();
    const effectiveDuration = totalDuration || duration || 0;
    if (!audio || !effectiveDuration) return;
    const rect = containerEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pos = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const targetTime = pos * effectiveDuration;
    audio.currentTime = targetTime;
    setCurrentTime(targetTime);
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    seekByClientX(e.currentTarget, e.clientX);
  };

  const handleWaveformPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    isSeekingRef.current = true;
    seekByClientX(e.currentTarget, e.clientX);
  };

  const handleWaveformPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isSeekingRef.current) return;
    seekByClientX(e.currentTarget, e.clientX);
  };

  const handleWaveformPointerEnd = () => {
    isSeekingRef.current = false;
  };

  const handleSliderKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const audio = ensureAudioElement();
    if (!audio || !totalDuration) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.min(totalDuration, currentTime + 2);
      audio.currentTime = next;
      setCurrentTime(next);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      const next = Math.max(0, currentTime - 2);
      audio.currentTime = next;
      setCurrentTime(next);
    }
  };

  const formatSecs = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const bars = normalizeWaveformPeaks(peaks);

  const progressPercent = totalDuration > 0 ? (currentTime / totalDuration) * 100 : 0;

  return (
    <div
      ref={containerRef}
      data-testid="voice-note-player"
      data-audio-hydrated={isVisibleNearViewport ? 'true' : 'false'}
      className="flex items-center gap-2 py-1 min-w-[220px] max-w-[280px] select-none"
    >
      {/* Sender Avatar with Microphone badge (w-5 h-5 valid Tailwind v3) */}
      <div className="relative w-10 h-10 rounded-full shrink-0">
        <PresenceAvatar
          userId={senderId}
          avatarUrl={senderAvatar}
          altText={senderName}
          className="w-full h-full rounded-full object-cover"
        />
        <div
          data-testid="voice-note-mic-badge"
          className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full ${
            isMine ? 'bg-indigo-700 text-white' : 'bg-indigo-600 text-white'
          } flex items-center justify-center border-2 border-white dark:border-slate-900 shadow-xs`}
        >
          <Mic size={10} strokeWidth={2.5} />
        </div>
      </div>

      {/* Play/Pause Button (44x44px touch target) */}
      <button
        type="button"
        onClick={togglePlay}
        className={`min-w-[44px] min-h-[44px] w-11 h-11 rounded-full flex items-center justify-center shrink-0 shadow-sm active:scale-95 transition-all cursor-pointer ${
          isMine
            ? 'bg-white text-indigo-600 hover:bg-white/90'
            : 'bg-indigo-600 text-white hover:bg-indigo-700'
        }`}
        aria-label={isPlaying ? 'Pause voice message' : 'Play voice message'}
      >
        {isPlaying ? (
          <Pause size={16} fill="currentColor" />
        ) : (
          <Play size={16} fill="currentColor" className="ml-0.5" />
        )}
      </button>

      {/* Waveform Scrubber & Timer */}
      <div className="flex-1 min-w-0 flex flex-col justify-center">
        <div
          onClick={handleSeek}
          onPointerDown={handleWaveformPointerDown}
          onPointerMove={handleWaveformPointerMove}
          onPointerUp={handleWaveformPointerEnd}
          onPointerCancel={handleWaveformPointerEnd}
          onKeyDown={handleSliderKeyDown}
          role="slider"
          aria-label="Seek voice message"
          aria-valuemin={0}
          aria-valuemax={totalDuration}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          className="flex items-center gap-[2.5px] h-6 cursor-pointer relative py-1 touch-none"
          title="Seek voice message"
        >
          {bars.map((barHeight, idx) => {
            const barProgress = (idx / bars.length) * 100;
            const isFilled = barProgress <= progressPercent;

            return (
              <div
                key={idx}
                style={{ height: `${barHeight}%` }}
                className={`w-[3px] rounded-full transition-colors duration-150 ${
                  isFilled
                    ? isMine
                      ? 'bg-white'
                      : 'bg-indigo-600 dark:bg-indigo-400'
                    : isMine
                    ? 'bg-white/30'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              />
            );
          })}
        </div>

        <div
          className={`flex items-center justify-between text-[11px] font-medium ${
            isMine ? 'text-indigo-100' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <span className="tabular-nums flex items-center gap-1">
            {hasAudioError ? (
              <span className="text-rose-200 dark:text-rose-400 inline-flex items-center gap-0.5 font-semibold">
                <AlertCircle size={11} /> Tap to retry
              </span>
            ) : isPlaying ? (
              formatSecs(currentTime)
            ) : (
              formatSecs(totalDuration)
            )}
          </span>
          <button
            type="button"
            onClick={cycleSpeed}
            aria-label={`Playback speed ${playbackRate}x`}
            className={`min-w-[44px] min-h-[32px] px-2 text-[10px] font-bold rounded-full inline-flex items-center justify-center active:scale-95 transition-all cursor-pointer ${
              isMine
                ? 'bg-white/20 text-white hover:bg-white/30'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
            }`}
          >
            {playbackRate}x
          </button>
        </div>
      </div>
    </div>
  );
};
