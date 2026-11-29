import React, { useState, useRef, useEffect } from 'react';
import { Play, Pause, Mic } from 'lucide-react';
import { PresenceAvatar } from '../../../../components/ui/PresenceAvatar';

interface VoiceNotePlayerProps {
  audioUrl: string;
  duration?: number | null;
  senderAvatar?: string | null;
  senderId?: string;
  senderName?: string;
  isMine: boolean;
}

export const VoiceNotePlayer: React.FC<VoiceNotePlayerProps> = ({
  audioUrl,
  duration = 0,
  senderAvatar,
  senderId = '',
  senderName = 'User',
  isMine,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(duration || 0);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const totalDurationRef = useRef<number>(duration || 0);
  totalDurationRef.current = totalDuration;

  useEffect(() => {
    if (duration && duration > 0) {
      const rounded = Math.round(duration);
      totalDurationRef.current = rounded;
      setTotalDuration(rounded);
    }
  }, [duration]);

  // Create Audio element ONLY when audioUrl or prop duration changes (never on totalDuration state updates)
  useEffect(() => {
    const audio = new Audio(audioUrl);
    audioRef.current = audio;

    audio.onloadedmetadata = () => {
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

    audio.ontimeupdate = () => {
      setCurrentTime(audio.currentTime);
      if (!isFinite(totalDurationRef.current) || totalDurationRef.current <= 0) {
        if (audio.duration && isFinite(audio.duration)) {
          const rounded = Math.round(audio.duration);
          totalDurationRef.current = rounded;
          setTotalDuration(rounded);
        } else if (duration && duration > 0) {
          const rounded = Math.round(duration);
          totalDurationRef.current = rounded;
          setTotalDuration(rounded);
        }
      }
    };

    audio.onended = () => {
      setIsPlaying(false);
      setCurrentTime(0);
    };

    return () => {
      audio.pause();
      audioRef.current = null;
    };
  }, [audioUrl, duration]);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.playbackRate = playbackRate;
      audioRef.current.play().catch(console.error);
      setIsPlaying(true);
    }
  };

  const cycleSpeed = () => {
    const nextRate: 1 | 1.5 | 2 = playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1;
    setPlaybackRate(nextRate);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!audioRef.current || !totalDuration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetTime = pos * totalDuration;
    audioRef.current.currentTime = targetTime;
    setCurrentTime(targetTime);
  };

  const formatSecs = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const bars = [
    30, 45, 80, 60, 40, 75, 90, 65, 50, 85, 100, 70, 55, 90, 65, 45, 80, 50, 40, 70, 85, 60, 40,
    30,
  ];

  const progressPercent = totalDuration > 0 ? (currentTime / totalDuration) * 100 : 0;

  return (
    <div className="flex items-center gap-2 py-1 min-w-[220px] max-w-[280px] select-none">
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
          role="slider"
          aria-label="Seek voice message"
          aria-valuemin={0}
          aria-valuemax={totalDuration}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          className="flex items-center gap-[2.5px] h-6 cursor-pointer relative py-1"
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
          <span className="tabular-nums">
            {isPlaying ? formatSecs(currentTime) : formatSecs(totalDuration)}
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
