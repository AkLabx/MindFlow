import React, { useEffect, useRef, useState } from 'react';
import { CrewMascot, MascotVisualState } from '@/features/onboarding/components/MindFlowCrewMascots';
import type { CrewAvatarId } from '../config/crewPersonas';
import {
  mountMindyGirlScene,
  type MindyController,
  type MindyEmoteId,
} from './mindy/mindyGirlScene';

export type Avatar3DState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'cheering' | 'sleeping' | 'curious';

export interface MindyEmoteRequest {
  id: Exclude<MindyEmoteId, 'none'>;
  nonce: number;
}

export interface CrewAvatar3DProps {
  crewId?: CrewAvatarId;
  agentState?: Avatar3DState;
  size?: number;
  /** When true, fills parent container responsively via ResizeObserver instead of fixed size×size pixels */
  responsive?: boolean;
  /** 'stage' renders the bright pastel 3D studio, run-in entrance & 360° icons; 'compact' frames cleanly for cards */
  sceneMode?: 'compact' | 'stage';
  userAnalyser?: AnalyserNode | null;
  aiAnalyser?: AnalyserNode | null;
  audioVolumeRef?: React.MutableRefObject<number>;
  /** Live AI subtitle text blended with `aiAnalyser` FFT for Hindi/English 14-Oculus-Viseme lip-sync */
  subtitleText?: string;
  /** Optional Free Fire–style emote trigger (increment `nonce` to replay) */
  emoteRequest?: MindyEmoteRequest | null;
  interactive?: boolean;
  onAvatarTap?: () => void;
  className?: string;
}

/**
 * Pure helper computing Mindy's mouth openness strictly from AI speech output.
 * Guarantee: NEVER reads user microphone audio (`userAnalyser`) so Mindy never moves her lips
 * while the user is speaking (`listening` / `idle` / `thinking` / `sleeping`).
 */
export function computeAvatarMouthEnergy(
  state: Avatar3DState,
  aiAnalyser: AnalyserNode | null | undefined,
  freqBuffer: Uint8Array<ArrayBuffer>,
  elapsedSec: number
): { rawEnergy: number; midBandEnergy: number } {
  if (state !== 'speaking') {
    return { rawEnergy: 0, midBandEnergy: 0 };
  }

  if (aiAnalyser) {
    const binCount = aiAnalyser.frequencyBinCount;
    const targetBuf: Uint8Array<ArrayBuffer> =
      freqBuffer.length >= binCount ? freqBuffer : new Uint8Array(new ArrayBuffer(binCount));
    aiAnalyser.getByteFrequencyData(targetBuf.subarray(0, binCount));
    let lowSum = 0;
    let midSum = 0;
    const lowEnd = Math.max(1, Math.floor(binCount * 0.2));
    const midEnd = Math.max(lowEnd + 1, Math.floor(binCount * 0.58));
    for (let i = 0; i < lowEnd; i++) lowSum += targetBuf[i];
    for (let i = lowEnd; i < midEnd; i++) midSum += targetBuf[i];
    return {
      rawEnergy: Math.min(1, (lowSum / (lowEnd * 255)) * 1.45),
      midBandEnergy: Math.min(1, (midSum / ((midEnd - lowEnd) * 255)) * 1.55),
    };
  }

  // Fallback speaking cadence only when Gemini audio output state is active without Analyser hardware
  return {
    rawEnergy: 0.24 + 0.22 * Math.abs(Math.sin(elapsedSec * 9.2)),
    midBandEnergy: 0.18 + 0.18 * Math.abs(Math.cos(elapsedSec * 12.6)),
  };
}

function mapStateToSvgFallback(state: Avatar3DState): MascotVisualState {
  if (state === 'sleeping') return 'sleeping';
  if (state === 'cheering' || state === 'speaking') return 'cheering';
  if (state === 'thinking' || state === 'listening') return 'curious';
  return 'waving';
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Procedural Three.js 3D Girl Avatar ("Mindy") — ₹0 cost, 0 KB external downloads.
 *
 * - 18 named morph targets (14 Oculus Visemes + jawOpen, eyeBlinkLeft/Right, browInnerUp).
 * - Full Hindi (Devanagari) + English phonetic lip-sync blended with real 24 kHz Gemini `aiAnalyser` FFT.
 * - Strict Mouth Isolation: lips ONLY animate when `agentState === 'speaking'`.
 * - 8 Free Fire–style choreographed emotes with 5-finger articulated hands & 3D VFX bursts.
 * - Bright pastel daylight stage with knee-bending run-in entrance, fine silky hair & 360° floating icons.
 */
export const CrewAvatar3D: React.FC<CrewAvatar3DProps> = ({
  crewId = 'milo',
  agentState = 'idle',
  size = 220,
  responsive = false,
  sceneMode = 'compact',
  aiAnalyser = null,
  subtitleText = '',
  emoteRequest = null,
  interactive = true,
  onAvatarTap,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<MindyController | null>(null);
  const [webglFailed, setWebglFailed] = useState<boolean>(() => prefersReducedMotion());

  const aiAnalyserRef = useRef<AnalyserNode | null>(aiAnalyser);
  aiAnalyserRef.current = aiAnalyser;
  const subtitleRef = useRef<string>(subtitleText);
  subtitleRef.current = subtitleText;
  const onAvatarTapRef = useRef(onAvatarTap);
  onAvatarTapRef.current = onAvatarTap;

  useEffect(() => {
    if (webglFailed) return;
    const host = containerRef.current;
    if (!host || typeof window === 'undefined') return;

    let ctrl: MindyController;
    try {
      ctrl = mountMindyGirlScene(host, {
        sceneMode,
        interactive,
        onAvatarTap: () => onAvatarTapRef.current?.(),
        onContextLost: () => setWebglFailed(true),
        getAiAnalyser: () => aiAnalyserRef.current,
        getSubtitleText: () => subtitleRef.current,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    controllerRef.current = ctrl;
    ctrl.setState(agentState);

    return () => {
      controllerRef.current = null;
      ctrl.dispose();
    };
    // Intentionally mount WebGL scene once per mode/interactivity change; dynamic state pushes via refs/effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sceneMode, interactive, webglFailed]);

  useEffect(() => {
    controllerRef.current?.setState(agentState);
  }, [agentState]);

  useEffect(() => {
    if (emoteRequest) {
      controllerRef.current?.playEmote(emoteRequest.id);
    }
  }, [emoteRequest]);

  if (webglFailed) {
    const fallbackSize =
      size >= 160 ? 'hero' : size >= 100 ? 'xl' : size >= 70 ? 'lg' : size >= 48 ? 'md' : 'sm';
    return (
      <div
        className={`inline-flex items-center justify-center ${responsive ? 'w-full h-full' : ''} ${className}`}
        style={responsive ? undefined : { width: size, height: size }}
        data-testid="crew-avatar-3d-fallback"
      >
        <CrewMascot
          id={crewId}
          size={fallbackSize}
          state={mapStateToSvgFallback(agentState)}
          disableFlightAnchor
        />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`relative inline-flex items-center justify-center select-none ${
        interactive ? 'touch-none cursor-grab active:cursor-grabbing' : 'touch-none'
      } ${responsive ? 'w-full h-full' : ''} ${className}`}
      style={responsive ? undefined : { width: size, height: size }}
      data-testid="crew-avatar-3d"
      data-crew-id={crewId}
      data-scene-mode={sceneMode}
    />
  );
};

export default CrewAvatar3D;
