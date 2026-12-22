import { ENV } from '@/config/environment';
import type { MindyEmoteId } from '../components/mindy/mindyEmotes';
import { sanitizeVoiceSpeed, timeScaleFloat32PCM, type VoiceSpeed } from '../talk/audio-helpers';

export type MindyClipKey = 'intro_run' | 'intro_greet' | Exclude<MindyEmoteId, 'none'>;

export interface MindyAudioManifest {
  version?: string;
  voice?: string;
  format?: 'mp3' | 'wav' | 'ogg';
  clips?: Partial<
    Record<
      MindyClipKey,
      {
        path: string;
        durationSec?: number;
        sizeBytes?: number;
        contentType?: string;
      }
    >
  >;
}

const DEFAULT_CLIP_PATHS: Record<MindyClipKey, string> = {
  intro_run: 'intro_run.mp3',
  intro_greet: 'intro_greet.mp3',
  wave: 'emotes/wave.mp3',
  namaste_bow: 'emotes/namaste_bow.mp3',
  heart_pop: 'emotes/heart_pop.mp3',
  thumbs_up: 'emotes/thumbs_up.mp3',
  peace_pose: 'emotes/peace_pose.mp3',
  victory_dance: 'emotes/victory_dance.mp3',
  thinking_chin: 'emotes/thinking_chin.mp3',
  hero_spin: 'emotes/hero_spin.mp3',
};

const ALL_CLIP_KEYS = Object.keys(DEFAULT_CLIP_PATHS) as MindyClipKey[];

export function getMindyAudioBaseUrl(): string {
  return `${ENV.SUPABASE_URL.replace(/\/+$/, '')}/storage/v1/object/public/mindy-audio`;
}

export function resolveMindyClipUrl(key: MindyClipKey, manifest?: MindyAudioManifest | null): string {
  const rel = manifest?.clips?.[key]?.path || DEFAULT_CLIP_PATHS[key];
  return `${getMindyAudioBaseUrl()}/${rel.replace(/^\/+/, '')}`;
}

export interface IntroSequenceCallbacks {
  speed?: VoiceSpeed;
  onPhase?: (phase: 'run' | 'greet' | 'idle') => void;
  onEnd?: () => void;
}

/**
 * Zero-Live-API-Call Pre-Recorded Audio Engine for Mindy's entrance sequence & 8 emotes.
 *
 * - Fetches & caches MP3/WAV clips from public Supabase Storage bucket `mindy-audio`.
 * - Plays through a dedicated Web Audio `AnalyserNode` so 3D Mindy lip-syncs in real time.
 * - Supports pitch-preserved Voice Speed control (`0.85x`–`1.25x`).
 * - Handles browser autoplay restrictions (`NotAllowedError`) gracefully with zero uncaught errors.
 */
class MindyAudioPlayer {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private activeSource: AudioBufferSourceNode | null = null;
  private rawBuffers = new Map<MindyClipKey, ArrayBuffer>();
  private decodedBuffers = new Map<MindyClipKey, AudioBuffer>();
  private inflightFetches = new Map<MindyClipKey, Promise<ArrayBuffer | null>>();
  private manifest: MindyAudioManifest | null = null;
  private manifestPromise: Promise<MindyAudioManifest | null> | null = null;
  private seqToken = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return null;

    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioCtxCtor();
      const analyser = this.ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      analyser.connect(this.ctx.destination);
      this.analyser = analyser;
    }
    return this.ctx;
  }

  getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  private async loadManifest(): Promise<MindyAudioManifest | null> {
    if (this.manifest) return this.manifest;
    if (!this.manifestPromise) {
      this.manifestPromise = fetch(`${getMindyAudioBaseUrl()}/manifest.json`, { cache: 'force-cache' })
        .then(async (res) => {
          if (!res.ok) return null;
          const data = (await res.json()) as MindyAudioManifest;
          this.manifest = data;
          return data;
        })
        .catch(() => null);
    }
    return this.manifestPromise;
  }

  private async fetchRawClip(key: MindyClipKey): Promise<ArrayBuffer | null> {
    const cached = this.rawBuffers.get(key);
    if (cached) return cached;

    const inflight = this.inflightFetches.get(key);
    if (inflight) return inflight;

    const promise = (async () => {
      try {
        const manifest = await this.loadManifest();
        const url = resolveMindyClipUrl(key, manifest);
        const res = await fetch(url, { cache: 'force-cache' });
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        if (arr.byteLength > 0) {
          this.rawBuffers.set(key, arr);
          return arr;
        }
        return null;
      } catch {
        return null;
      } finally {
        this.inflightFetches.delete(key);
      }
    })();

    this.inflightFetches.set(key, promise);
    return promise;
  }

  private async getDecodedBuffer(key: MindyClipKey): Promise<AudioBuffer | null> {
    const cached = this.decodedBuffers.get(key);
    if (cached) return cached;

    const ctx = this.ensureContext();
    if (!ctx) return null;

    const raw = await this.fetchRawClip(key);
    if (!raw) return null;

    try {
      // Slice creates an independent copy so decodeAudioData never detaches cached ArrayBuffer
      const decoded = await ctx.decodeAudioData(raw.slice(0));
      this.decodedBuffers.set(key, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  /**
   * Non-blocking preload for intro + all 8 emote clips from Supabase Storage.
   * Prioritizes `intro_run` & `intro_greet` first for instant entry response.
   */
  preloadAll(): void {
    if (typeof window === 'undefined') return;
    void this.fetchRawClip('intro_run');
    void this.fetchRawClip('intro_greet');
    setTimeout(() => {
      for (const key of ALL_CLIP_KEYS) {
        if (key === 'intro_run' || key === 'intro_greet') continue;
        void this.fetchRawClip(key);
      }
    }, 250);
  }

  private stopActiveSource(): void {
    if (this.activeSource) {
      try {
        this.activeSource.onended = null;
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Ignore already stopped source
      }
      this.activeSource = null;
    }
  }

  stopAll(): void {
    this.seqToken += 1;
    this.stopActiveSource();
  }

  private async playDecoded(
    key: MindyClipKey,
    speed: VoiceSpeed,
    token: number
  ): Promise<{ started: boolean; blockedByAutoplay?: boolean; ended?: Promise<void> }> {
    const ctx = this.ensureContext();
    if (!ctx || !this.analyser) return { started: false };

    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
    } catch {
      return { started: false, blockedByAutoplay: true };
    }

    if (token !== this.seqToken) return { started: false };

    if (ctx.state !== 'running') {
      return { started: false, blockedByAutoplay: true };
    }

    const decoded = await this.getDecodedBuffer(key);
    if (!decoded || token !== this.seqToken) return { started: false };

    this.stopActiveSource();

    const safeSpeed = sanitizeVoiceSpeed(speed);
    let playbackBuffer = decoded;

    // Apply lightweight pitch-preserved WSOLA scaling when speed != 1.0x
    if (Math.abs(safeSpeed - 1.0) >= 0.01) {
      const mono = decoded.getChannelData(0);
      const scaled = timeScaleFloat32PCM(mono, safeSpeed, decoded.sampleRate);
      const target = ctx.createBuffer(1, scaled.length, decoded.sampleRate);
      target.getChannelData(0).set(scaled);
      playbackBuffer = target;
    }

    const source = ctx.createBufferSource();
    source.buffer = playbackBuffer;
    source.connect(this.analyser);
    this.activeSource = source;

    const ended = new Promise<void>((resolve) => {
      source.onended = () => {
        if (this.activeSource === source) {
          this.activeSource = null;
        }
        try {
          source.disconnect();
        } catch {}
        resolve();
      };
    });

    try {
      source.start(0);
      return { started: true, ended };
    } catch {
      this.activeSource = null;
      return { started: false, blockedByAutoplay: true };
    }
  }

  /**
   * Plays `intro_run` followed immediately by `intro_greet`.
   * Gracefully reports `blockedByAutoplay: true` if opened without a user gesture.
   */
  async playIntroSequence({
    speed = 1.0,
    onPhase,
    onEnd,
  }: IntroSequenceCallbacks = {}): Promise<{ started: boolean; blockedByAutoplay?: boolean }> {
    const token = ++this.seqToken;
    this.stopActiveSource();

    onPhase?.('run');
    const runRes = await this.playDecoded('intro_run', speed, token);
    if (token !== this.seqToken) return { started: false };

    if (!runRes.started) {
      onPhase?.('idle');
      return { started: false, blockedByAutoplay: runRes.blockedByAutoplay };
    }

    if (runRes.ended) {
      void runRes.ended.then(async () => {
        if (token !== this.seqToken) return;
        onPhase?.('greet');
        const greetRes = await this.playDecoded('intro_greet', speed, token);
        if (token !== this.seqToken) return;
        if (greetRes.ended) {
          await greetRes.ended;
        }
        if (token === this.seqToken) {
          onPhase?.('idle');
          onEnd?.();
        }
      });
    }

    return { started: true };
  }

  /**
   * Immediately plays one of the 8 cached emote clips with lip-sync (zero live API calls).
   */
  async playEmote(
    emoteId: Exclude<MindyEmoteId, 'none'>,
    speed: VoiceSpeed = 1.0,
    onEnd?: () => void
  ): Promise<{ started: boolean; blockedByAutoplay?: boolean }> {
    const token = ++this.seqToken;
    this.stopActiveSource();

    const res = await this.playDecoded(emoteId, speed, token);
    if (token !== this.seqToken) return { started: false };

    if (res.ended) {
      void res.ended.then(() => {
        if (token === this.seqToken) onEnd?.();
      });
    } else if (!res.started) {
      onEnd?.();
    }

    return { started: res.started, blockedByAutoplay: res.blockedByAutoplay };
  }
}

export const mindyAudioService = new MindyAudioPlayer();
export { ALL_CLIP_KEYS as MINDY_AUDIO_CLIP_KEYS, DEFAULT_CLIP_PATHS as MINDY_DEFAULT_CLIP_PATHS };
