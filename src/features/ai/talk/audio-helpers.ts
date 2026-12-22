/**
 * Audio Helpers for Gemini Multimodal Live API.
 */

export type VoiceSpeed = 0.85 | 1.0 | 1.15 | 1.25;

export interface VoiceSpeedOption {
  value: VoiceSpeed;
  label: string;
  caption: string;
}

export const VOICE_SPEED_OPTIONS: VoiceSpeedOption[] = [
  { value: 0.85, label: '0.85x', caption: 'Slow' },
  { value: 1.0, label: '1.0x', caption: 'Normal' },
  { value: 1.15, label: '1.15x', caption: 'Fast' },
  { value: 1.25, label: '1.25x', caption: 'Very Fast' },
];

export function sanitizeVoiceSpeed(val: unknown): VoiceSpeed {
  const num = Number(val);
  if (num === 0.85 || num === 1.0 || num === 1.15 || num === 1.25) {
    return num;
  }
  return 1.0;
}

/**
 * Ultra-lightweight Hann-windowed WSOLA time-scale modification for pitch-preserved
 * voice speed control on 24 kHz mono PCM streams (zero external dependencies).
 * Zero-copy passthrough at 1.0x or tiny buffers.
 */
export function timeScaleFloat32PCM(
  input: Float32Array,
  rate: number,
  sampleRate = 24000
): Float32Array {
  if (!Number.isFinite(rate) || Math.abs(rate - 1.0) < 0.01 || input.length < 512) {
    return input;
  }

  const safeRate = Math.max(0.75, Math.min(1.5, rate));
  // Scale window smoothly with sampleRate (480 samples @ 24 kHz = 20ms frame)
  const baseWin = Math.round((sampleRate / 24000) * 480);
  const winSize = Math.max(256, baseWin % 2 === 0 ? baseWin : baseWin + 1);
  if (input.length <= winSize) {
    return input;
  }

  const hopOut = winSize >> 1;
  const hopIn = Math.max(1, Math.round(hopOut * safeRate));
  const searchRadius = Math.min(72, Math.max(16, Math.round((sampleRate / 24000) * 72)));
  const outLength = Math.max(winSize, Math.round(input.length / safeRate));
  const output = new Float32Array(outLength);

  // Precompute periodic Hann window for unity overlap-add at 50% hop
  const hann = new Float32Array(winSize);
  for (let i = 0; i < winSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / winSize));
  }

  let readPos = 0;
  let writePos = 0;
  const maxStart = input.length - winSize;

  // Copy initial frame directly
  for (let i = 0; i < winSize && i < outLength; i++) {
    output[i] = input[i] * hann[i];
  }
  writePos += hopOut;
  readPos += hopIn;

  while (writePos + winSize <= outLength && readPos <= maxStart) {
    // Search best correlation offset against tail of previously written overlap
    const lo = Math.max(0, readPos - searchRadius);
    const hi = Math.min(maxStart, readPos + searchRadius);
    let bestPos = readPos;
    let bestScore = -Infinity;

    for (let cand = lo; cand <= hi; cand += 2) {
      let score = 0;
      for (let i = 0; i < hopOut; i += 4) {
        score += output[writePos + i] * input[cand + i];
      }
      if (score > bestScore) {
        bestScore = score;
        bestPos = cand;
      }
    }

    for (let i = 0; i < winSize; i++) {
      output[writePos + i] += input[bestPos + i] * hann[i];
    }

    writePos += hopOut;
    readPos = Math.round(writePos * safeRate);
  }

  // Soft peak clamp to guard against minor constructive spikes
  for (let i = 0; i < output.length; i++) {
    if (output[i] > 1) output[i] = 1;
    else if (output[i] < -1) output[i] = -1;
  }

  return output;
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export function floatTo16BitPCM(float32Array: Float32Array): ArrayBuffer {
  const buffer = new ArrayBuffer(float32Array.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32Array.length; i++) {
    let s = Math.max(-1, Math.min(1, float32Array[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
  }
  return buffer;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export const AudioRecorderWorkletCode = `
class RecorderProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bufferSize = 2048;
    this.buffer = new Float32Array(this.bufferSize);
    this.index = 0;
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    if (input && input.length > 0) {
      const channelData = input[0];
      for (let i = 0; i < channelData.length; i++) {
        this.buffer[this.index++] = channelData[i];
        if (this.index >= this.bufferSize) {
          this.port.postMessage(this.buffer);
          this.index = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor('recorder-worklet', RecorderProcessor);
`;

/**
 * Plays sound effects for UI interactions.
 */
export const playSfx = (ctx: AudioContext | null, type: 'click' | 'connect' | 'disconnect') => {
  if (!ctx || ctx.state === 'closed') return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const now = ctx.currentTime;

    if (type === 'click') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, now);
      osc.frequency.exponentialRampToValueAtTime(300, now + 0.05);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.linearRampToValueAtTime(0, now + 0.05);
      osc.start(now);
      osc.stop(now + 0.05);
    } else if (type === 'connect') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.linearRampToValueAtTime(880, now + 0.15);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.linearRampToValueAtTime(0.1, now + 0.1);
      gain.gain.linearRampToValueAtTime(0, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (type === 'disconnect') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(400, now);
      osc.frequency.linearRampToValueAtTime(200, now + 0.2);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.linearRampToValueAtTime(0, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.2);
    }
  } catch (e) {
    // Ignore sfx errors
  }
};
