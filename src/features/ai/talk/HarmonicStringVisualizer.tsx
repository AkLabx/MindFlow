import React, { useEffect, useRef } from 'react';

export interface HarmonicStringVisualizerProps {
  userAnalyser: AnalyserNode | null;
  aiAnalyser: AnalyserNode | null;
  audioVolumeRef?: React.MutableRefObject<number>;
  agentState: 'idle' | 'listening' | 'speaking' | 'thinking';
  connectionState: 'idle' | 'connecting' | 'connected' | 'error' | 'disconnected';
  isMuted: boolean;
  height?: number;
  className?: string;
}

/**
 * Gemini / NotebookLM Audio Overview style 3-strand harmonic string visualizer.
 *
 * - User speaking (`connected` + not AI `speaking` + unmuted): vivid Emerald/Cyan multi-string wave
 *   driven directly by real-time microphone time-domain & frequency data.
 * - Mindy speaking (`agentState === 'speaking'`): gentle Indigo/Violet soft harmonic flow.
 * - Idle / Muted / Connecting: sleek resting fine horizontal hairline(s).
 */
export const HarmonicStringVisualizer: React.FC<HarmonicStringVisualizerProps> = ({
  userAnalyser,
  aiAnalyser,
  audioVolumeRef,
  agentState,
  connectionState,
  isMuted,
  height = 58,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);

  const propsRef = useRef({
    userAnalyser,
    aiAnalyser,
    audioVolumeRef,
    agentState,
    connectionState,
    isMuted,
  });
  propsRef.current = {
    userAnalyser,
    aiAnalyser,
    audioVolumeRef,
    agentState,
    connectionState,
    isMuted,
  };

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas || typeof window === 'undefined') return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let cssWidth = Math.max(220, container.clientWidth || 320);
    let cssHeight = Math.max(40, height);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const syncCanvasSize = () => {
      const nextW = Math.max(220, container.clientWidth || 320);
      const nextH = Math.max(40, height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cssWidth = nextW;
      cssHeight = nextH;
      canvas.width = Math.round(nextW * dpr);
      canvas.height = Math.round(nextH * dpr);
      canvas.style.width = `${nextW}px`;
      canvas.style.height = `${nextH}px`;
    };
    syncCanvasSize();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        syncCanvasSize();
      });
      resizeObserver.observe(container);
    }

    // Pre-allocated audio buffers (zero per-frame GC allocation)
    let freqBuf = new Uint8Array(128);
    let timeBuf = new Uint8Array(128);

    let isVisibleInViewport = true;
    let isDocHidden = typeof document !== 'undefined' ? document.hidden : false;
    let phase = 0;
    let smoothedAmp = 0;
    let lastTimeMs = performance.now();

    const STRANDS = [
      { freqMul: 2.2, speedMul: 1.0, phaseOffset: 0.0, ampMul: 1.0, lineWidth: 1.75, alpha: 0.96 },
      { freqMul: 3.4, speedMul: -1.35, phaseOffset: 1.9, ampMul: 0.68, lineWidth: 1.2, alpha: 0.68 },
      { freqMul: 4.8, speedMul: 1.85, phaseOffset: 3.7, ampMul: 0.42, lineWidth: 0.9, alpha: 0.44 },
    ];

    const renderFrame = (nowMs: number) => {
      if (!isVisibleInViewport || isDocHidden) {
        rafRef.current = 0;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
      lastTimeMs = nowMs;

      const {
        userAnalyser: uAnalyser,
        aiAnalyser: aAnalyser,
        audioVolumeRef: volRef,
        agentState: aState,
        connectionState: cState,
        isMuted: muted,
      } = propsRef.current;

      const isUserChannel =
        cState === 'connected' && aState !== 'speaking' && !muted;
      const isAiChannel = cState === 'connected' && aState === 'speaking';
      const isConnecting = cState === 'connecting';

      let activeAnalyser: AnalyserNode | null = null;
      if (isAiChannel) {
        activeAnalyser = aAnalyser;
      } else if (isUserChannel) {
        activeAnalyser = uAnalyser;
      }

      let rawEnergy = 0;
      let timeLen = 0;

      if (activeAnalyser) {
        const binCount = activeAnalyser.frequencyBinCount;
        if (freqBuf.length < binCount) freqBuf = new Uint8Array(binCount);
        activeAnalyser.getByteFrequencyData(freqBuf.subarray(0, binCount));

        const fftLen = activeAnalyser.fftSize || binCount * 2;
        if (timeBuf.length < fftLen) timeBuf = new Uint8Array(fftLen);
        if (typeof activeAnalyser.getByteTimeDomainData === 'function') {
          activeAnalyser.getByteTimeDomainData(timeBuf.subarray(0, fftLen));
          timeLen = fftLen;
        }

        let voiceSum = 0;
        const speechBins = Math.max(4, Math.floor(binCount * 0.45));
        for (let i = 1; i < speechBins; i++) {
          voiceSum += freqBuf[i];
        }
        const avgFreq = voiceSum / Math.max(1, (speechBins - 1) * 255);

        // Also compute time-domain RMS for immediate syllable reactivity
        let sqSum = 0;
        if (timeLen > 0) {
          for (let i = 0; i < timeLen; i++) {
            const centered = (timeBuf[i] - 128) / 128;
            sqSum += centered * centered;
          }
        }
        const rms = timeLen > 0 ? Math.sqrt(sqSum / timeLen) : 0;
        rawEnergy = Math.min(1, Math.max(avgFreq * 2.1, rms * 4.2));
      } else if (isUserChannel && typeof volRef?.current === 'number' && volRef.current > 0.004) {
        rawEnergy = Math.min(1, volRef.current * 4.6);
      } else if (isAiChannel) {
        rawEnergy = 0.22 + 0.12 * Math.abs(Math.sin(nowMs * 0.007));
      } else if (isConnecting) {
        rawEnergy = 0.14;
      }

      const targetAmp = isUserChannel
        ? Math.max(0.055, rawEnergy * (cssHeight * 0.36))
        : isAiChannel
          ? Math.max(0.045, rawEnergy * (cssHeight * 0.21))
          : isConnecting
            ? cssHeight * 0.11
            : 2.4;

      const lerpRate = targetAmp > smoothedAmp ? 18 : 9;
      smoothedAmp += (targetAmp - smoothedAmp) * Math.min(1, dt * lerpRate);
      phase += dt * (isUserChannel ? 5.8 + rawEnergy * 6.5 : isAiChannel ? 4.1 : 2.2);

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssWidth, cssHeight);

      const midY = cssHeight / 2;
      const gradient = ctx.createLinearGradient(0, 0, cssWidth, 0);

      if (cState === 'connected') {
        if (isAiChannel) {
          gradient.addColorStop(0, 'rgba(99, 102, 241, 0.05)');
          gradient.addColorStop(0.25, 'rgba(129, 140, 248, 0.92)');
          gradient.addColorStop(0.5, 'rgba(192, 132, 252, 1)');
          gradient.addColorStop(0.75, 'rgba(129, 140, 248, 0.92)');
          gradient.addColorStop(1, 'rgba(99, 102, 241, 0.05)');
        } else if (muted) {
          gradient.addColorStop(0, 'rgba(248, 113, 113, 0.05)');
          gradient.addColorStop(0.5, 'rgba(248, 113, 113, 0.45)');
          gradient.addColorStop(1, 'rgba(248, 113, 113, 0.05)');
        } else {
          gradient.addColorStop(0, 'rgba(16, 185, 129, 0.06)');
          gradient.addColorStop(0.22, 'rgba(52, 211, 153, 0.95)');
          gradient.addColorStop(0.5, 'rgba(34, 211, 238, 1)');
          gradient.addColorStop(0.78, 'rgba(52, 211, 153, 0.95)');
          gradient.addColorStop(1, 'rgba(16, 185, 129, 0.06)');
        }
      } else if (isConnecting) {
        gradient.addColorStop(0, 'rgba(245, 158, 11, 0.04)');
        gradient.addColorStop(0.5, 'rgba(251, 191, 36, 0.85)');
        gradient.addColorStop(1, 'rgba(245, 158, 11, 0.04)');
      } else {
        gradient.addColorStop(0, 'rgba(129, 140, 248, 0.04)');
        gradient.addColorStop(0.25, 'rgba(129, 140, 248, 0.42)');
        gradient.addColorStop(0.5, 'rgba(56, 189, 248, 0.56)');
        gradient.addColorStop(0.75, 'rgba(129, 140, 248, 0.42)');
        gradient.addColorStop(1, 'rgba(129, 140, 248, 0.04)');
      }

      const steps = 84;
      const glowColor = isAiChannel
        ? 'rgba(129, 140, 248, 0.7)'
        : muted
          ? 'rgba(248, 113, 113, 0.35)'
          : isConnecting
            ? 'rgba(251, 191, 36, 0.5)'
            : isUserChannel
              ? 'rgba(34, 211, 238, 0.8)'
              : 'rgba(148, 163, 184, 0.2)';

      STRANDS.forEach((strand, sIdx) => {
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const x = t * cssWidth;
          // Pin both edges cleanly like a vibrating guitar / NotebookLM string
          const envelope = Math.pow(Math.sin(Math.PI * t), 1.65);

          let sampleOffset = 0;
          if (!reducedMotion && timeLen > 0 && (isUserChannel || isAiChannel)) {
            const idx = Math.min(timeLen - 1, Math.floor(t * (timeLen - 1)));
            const centered = (timeBuf[idx] - 128) / 128;
            sampleOffset = centered * (isUserChannel ? 14 : 6);
          }

          const wave1 = Math.sin(t * Math.PI * strand.freqMul * 2 + phase * strand.speedMul + strand.phaseOffset);
          const wave2 = Math.cos(t * Math.PI * (strand.freqMul + 1.5) - phase * (strand.speedMul * 0.7));
          const displacement = reducedMotion
            ? 0
            : (wave1 * 0.68 + wave2 * 0.32) * smoothedAmp * strand.ampMul +
              sampleOffset * (sIdx === 0 ? 0.65 : 0.35);

          const y = midY + displacement * envelope;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        ctx.strokeStyle = gradient;
        ctx.globalAlpha = strand.alpha;
        ctx.lineWidth = strand.lineWidth;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowBlur = sIdx === 0 && (isUserChannel || isAiChannel) ? 10 : 0;
        ctx.shadowColor = glowColor;
        ctx.stroke();
      });

      ctx.restore();

      if (!reducedMotion) {
        rafRef.current = requestAnimationFrame(renderFrame);
      } else {
        rafRef.current = 0;
      }
    };

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          isVisibleInViewport = entries[0]?.isIntersecting ?? true;
          if (isVisibleInViewport && !isDocHidden && rafRef.current === 0) {
            lastTimeMs = performance.now();
            rafRef.current = requestAnimationFrame(renderFrame);
          }
        },
        { threshold: 0.05 }
      );
      intersectionObserver.observe(container);
    }

    const handleVisibility = () => {
      isDocHidden = document.hidden;
      if (!isDocHidden && isVisibleInViewport && rafRef.current === 0) {
        lastTimeMs = performance.now();
        rafRef.current = requestAnimationFrame(renderFrame);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    rafRef.current = requestAnimationFrame(renderFrame);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [height]);

  return (
    <div
      ref={containerRef}
      data-testid="harmonic-string-visualizer"
      data-channel={
        connectionState !== 'connected'
          ? connectionState
          : agentState === 'speaking'
            ? 'ai-speaking'
            : isMuted
              ? 'muted'
              : 'user-listening'
      }
      className={`w-full relative flex items-center justify-center pointer-events-none select-none ${className}`}
      style={{ height }}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="block w-full h-full" />
    </div>
  );
};

export default HarmonicStringVisualizer;
