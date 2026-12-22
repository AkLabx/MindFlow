/**
 * MindFlow 18-Named-Morph-Target Hindi (Devanagari) + English Viseme & Audio Engine.
 * Zero external dependencies, 0 KB downloads, works seamlessly with both:
 *  1. Text/Subtitle Phonetic Alignment (Devanagari + Roman English)
 *  2. Live 24 kHz Gemini PCM Spectral-Formant Audio (`AnalyserNode`)
 */

export const OCULUS_14_VISEMES = [
  'viseme_PP', // प ब म फ(bilabial) / P B M
  'viseme_FF', // फ़ व / F V
  'viseme_TH', // त थ द ध / TH
  'viseme_DD', // ट ठ ड ढ / D T
  'viseme_nn', // न ण ञ ङ ल ं / N L
  'viseme_kk', // क ख ग घ ह / K G H
  'viseme_SS', // स श ष ज़ / S Z
  'viseme_CH', // च छ ज झ य / CH J SH
  'viseme_RR', // र ड़ ढ़ ऋ / R
  'viseme_aa', // अ आ ा / A AA
  'viseme_E',  // ए ऐ े ै / E AE
  'viseme_I',  // इ ई ि ी / I EE
  'viseme_O',  // ओ औ ो ौ / O AU
  'viseme_U',  // उ ऊ ु ू / U OO
] as const;

export type OculusVisemeName = (typeof OCULUS_14_VISEMES)[number];

export const EXPRESSION_4_MORPHS = [
  'jawOpen',
  'eyeBlinkLeft',
  'eyeBlinkRight',
  'browInnerUp',
] as const;

export const MINDY_18_MORPH_TARGETS = [
  ...OCULUS_14_VISEMES,
  ...EXPRESSION_4_MORPHS,
] as const;

export type MindyMorphTargetName = (typeof MINDY_18_MORPH_TARGETS)[number];
export type MindyMorphWeights = Record<MindyMorphTargetName, number>;

export function createZeroMorphWeights(): MindyMorphWeights {
  return {
    viseme_PP: 0,
    viseme_FF: 0,
    viseme_TH: 0,
    viseme_DD: 0,
    viseme_nn: 0,
    viseme_kk: 0,
    viseme_SS: 0,
    viseme_CH: 0,
    viseme_RR: 0,
    viseme_aa: 0,
    viseme_E: 0,
    viseme_I: 0,
    viseme_O: 0,
    viseme_U: 0,
    jawOpen: 0,
    eyeBlinkLeft: 0,
    eyeBlinkRight: 0,
    browInnerUp: 0,
  };
}

export interface VisemeCue {
  viseme: OculusVisemeName | 'sil';
  startSec: number;
  endSec: number;
  jawOpen: number;
  emphasis: number;
  label: string;
}

// Devanagari Unicode phonetic map covering all Hindi swars, matras, vyanjans & nuktas
const DEVANAGARI_MAP: Record<string, { v: OculusVisemeName; dur: number; jaw: number; emp: number }> = {
  // Swars (Vowels)
  'अ': { v: 'viseme_aa', dur: 0.085, jaw: 0.58, emp: 0.5 },
  'आ': { v: 'viseme_aa', dur: 0.13, jaw: 0.92, emp: 0.85 },
  'इ': { v: 'viseme_I', dur: 0.085, jaw: 0.34, emp: 0.55 },
  'ई': { v: 'viseme_I', dur: 0.125, jaw: 0.38, emp: 0.72 },
  'उ': { v: 'viseme_U', dur: 0.09, jaw: 0.42, emp: 0.55 },
  'ऊ': { v: 'viseme_U', dur: 0.13, jaw: 0.48, emp: 0.78 },
  'ऋ': { v: 'viseme_RR', dur: 0.1, jaw: 0.36, emp: 0.5 },
  'ए': { v: 'viseme_E', dur: 0.115, jaw: 0.56, emp: 0.75 },
  'ऐ': { v: 'viseme_E', dur: 0.13, jaw: 0.72, emp: 0.82 },
  'ओ': { v: 'viseme_O', dur: 0.12, jaw: 0.62, emp: 0.78 },
  'औ': { v: 'viseme_O', dur: 0.135, jaw: 0.74, emp: 0.85 },

  // Matras (Dependent Vowel Signs — override inherent schwa!)
  'ा': { v: 'viseme_aa', dur: 0.125, jaw: 0.92, emp: 0.85 },
  'ि': { v: 'viseme_I', dur: 0.08, jaw: 0.32, emp: 0.5 },
  'ी': { v: 'viseme_I', dur: 0.12, jaw: 0.36, emp: 0.72 },
  'ु': { v: 'viseme_U', dur: 0.085, jaw: 0.4, emp: 0.52 },
  'ू': { v: 'viseme_U', dur: 0.125, jaw: 0.48, emp: 0.76 },
  'ृ': { v: 'viseme_RR', dur: 0.095, jaw: 0.36, emp: 0.5 },
  'े': { v: 'viseme_E', dur: 0.11, jaw: 0.54, emp: 0.72 },
  'ै': { v: 'viseme_E', dur: 0.125, jaw: 0.7, emp: 0.8 },
  'ो': { v: 'viseme_O', dur: 0.115, jaw: 0.62, emp: 0.78 },
  'ौ': { v: 'viseme_O', dur: 0.13, jaw: 0.74, emp: 0.84 },
  'ॉ': { v: 'viseme_O', dur: 0.11, jaw: 0.68, emp: 0.72 },
  'ं': { v: 'viseme_nn', dur: 0.065, jaw: 0.24, emp: 0.35 },
  'ँ': { v: 'viseme_nn', dur: 0.07, jaw: 0.28, emp: 0.38 },
  'ः': { v: 'viseme_kk', dur: 0.07, jaw: 0.45, emp: 0.45 },

  // Velars (क वर्ग)
  'क': { v: 'viseme_kk', dur: 0.072, jaw: 0.44, emp: 0.52 },
  'ख': { v: 'viseme_kk', dur: 0.078, jaw: 0.5, emp: 0.58 },
  'ग': { v: 'viseme_kk', dur: 0.072, jaw: 0.44, emp: 0.5 },
  'घ': { v: 'viseme_kk', dur: 0.078, jaw: 0.48, emp: 0.56 },
  'ङ': { v: 'viseme_nn', dur: 0.07, jaw: 0.3, emp: 0.35 },
  'ह': { v: 'viseme_kk', dur: 0.075, jaw: 0.56, emp: 0.52 },

  // Palatals (च वर्ग)
  'च': { v: 'viseme_CH', dur: 0.075, jaw: 0.3, emp: 0.58 },
  'छ': { v: 'viseme_CH', dur: 0.08, jaw: 0.34, emp: 0.62 },
  'ज': { v: 'viseme_CH', dur: 0.075, jaw: 0.3, emp: 0.55 },
  'झ': { v: 'viseme_CH', dur: 0.08, jaw: 0.34, emp: 0.6 },
  'ञ': { v: 'viseme_nn', dur: 0.068, jaw: 0.26, emp: 0.38 },
  'य': { v: 'viseme_I', dur: 0.075, jaw: 0.36, emp: 0.5 },

  // Retroflex (ट वर्ग)
  'ट': { v: 'viseme_DD', dur: 0.072, jaw: 0.34, emp: 0.56 },
  'ठ': { v: 'viseme_DD', dur: 0.078, jaw: 0.38, emp: 0.6 },
  'ड': { v: 'viseme_DD', dur: 0.072, jaw: 0.34, emp: 0.52 },
  'ढ': { v: 'viseme_DD', dur: 0.078, jaw: 0.38, emp: 0.56 },
  'ण': { v: 'viseme_nn', dur: 0.07, jaw: 0.28, emp: 0.4 },
  'ड़': { v: 'viseme_RR', dur: 0.072, jaw: 0.34, emp: 0.5 },
  'ढ़': { v: 'viseme_RR', dur: 0.076, jaw: 0.38, emp: 0.54 },

  // Dentals (त वर्ग — tongue near teeth!)
  'त': { v: 'viseme_TH', dur: 0.072, jaw: 0.26, emp: 0.52 },
  'थ': { v: 'viseme_TH', dur: 0.08, jaw: 0.3, emp: 0.58 },
  'द': { v: 'viseme_TH', dur: 0.072, jaw: 0.28, emp: 0.5 },
  'ध': { v: 'viseme_TH', dur: 0.08, jaw: 0.32, emp: 0.56 },
  'न': { v: 'viseme_nn', dur: 0.072, jaw: 0.28, emp: 0.45 },
  'ल': { v: 'viseme_nn', dur: 0.076, jaw: 0.34, emp: 0.48 },

  // Labials & Labiodentals (प वर्ग — lips pressed / tucked!)
  'प': { v: 'viseme_PP', dur: 0.076, jaw: 0.0, emp: 0.62 },
  'फ': { v: 'viseme_FF', dur: 0.084, jaw: 0.16, emp: 0.64 },
  'फ़': { v: 'viseme_FF', dur: 0.084, jaw: 0.16, emp: 0.64 },
  'ब': { v: 'viseme_PP', dur: 0.076, jaw: 0.0, emp: 0.58 },
  'भ': { v: 'viseme_PP', dur: 0.082, jaw: 0.04, emp: 0.62 },
  'म': { v: 'viseme_PP', dur: 0.082, jaw: 0.0, emp: 0.52 },
  'व': { v: 'viseme_FF', dur: 0.08, jaw: 0.18, emp: 0.55 },

  // Sibilants & Liquids (श ष स र)
  'श': { v: 'viseme_CH', dur: 0.084, jaw: 0.24, emp: 0.58 },
  'ष': { v: 'viseme_CH', dur: 0.084, jaw: 0.24, emp: 0.58 },
  'स': { v: 'viseme_SS', dur: 0.086, jaw: 0.18, emp: 0.56 },
  'ज़': { v: 'viseme_SS', dur: 0.082, jaw: 0.18, emp: 0.54 },
  'र': { v: 'viseme_RR', dur: 0.075, jaw: 0.34, emp: 0.54 },
};

const IS_DEVANAGARI_CONSONANT = (ch: string) => ch >= 'क' && ch <= 'ह';
const IS_DEVANAGARI_MATRA = (ch: string) =>
  (ch >= '\u093E' && ch <= '\u094C') || ch === 'ॉ' || ch === '्';

/**
 * Converts any Hindi (Devanagari) + English sentence into a crisp, natural
 * 14-Oculus-Viseme timeline (handling Hindi inherent schwa, matras, halant clusters,
 * and English digraphs like th/ch/sh/ph/oo/ee).
 */
export function textToHindiEnglishVisemes(rawText: string): {
  cues: VisemeCue[];
  totalDurationSec: number;
} {
  const text = rawText.trim();
  const cues: VisemeCue[] = [];
  let cursor = 0;

  const pushCue = (
    viseme: OculusVisemeName | 'sil',
    dur: number,
    jawOpen: number,
    emphasis: number,
    label: string
  ) => {
    cues.push({ viseme, startSec: cursor, endSec: cursor + dur, jawOpen, emphasis, label });
    cursor += dur;
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1] ?? '';

    // Whitespace / Punctuation -> natural breath pause
    if (/\s/.test(ch)) {
      pushCue('sil', 0.065, 0, 0.1, ' ');
      continue;
    }
    if (/[।.,!?;:—\-]/.test(ch)) {
      pushCue('sil', ch === '!' || ch === '?' ? 0.18 : 0.15, 0, ch === '!' ? 0.6 : 0.1, ch);
      continue;
    }

    // Handle Devanagari Nukta combinations (फ़, ज़, ड़, ढ़)
    if (next === '़' && DEVANAGARI_MAP[ch + next]) {
      const m = DEVANAGARI_MAP[ch + next];
      pushCue(m.v, m.dur, m.jaw, m.emp, ch + next);
      i++;
      const after = text[i + 1] ?? '';
      if (after !== '्' && !IS_DEVANAGARI_MATRA(after) && after && !/\s|[।.,!?]/.test(after)) {
        pushCue('viseme_aa', 0.062, 0.52, 0.42, ch + next + '·अ');
      }
      continue;
    }

    // Skip standalone halant (suppresses schwa!) or nukta
    if (ch === '्' || ch === '़') continue;

    // Devanagari character
    if (DEVANAGARI_MAP[ch]) {
      const m = DEVANAGARI_MAP[ch];
      pushCue(m.v, m.dur, m.jaw, m.emp, ch);
      // Hindi inherent 'अ' (schwa) after consonant when not followed by matra/halant/word-end
      if (
        IS_DEVANAGARI_CONSONANT(ch) &&
        next &&
        !IS_DEVANAGARI_MATRA(next) &&
        !/\s|[।.,!?;:\-]/.test(next)
      ) {
        pushCue('viseme_aa', 0.058, 0.5, 0.4, `${ch}·अ`);
      }
      continue;
    }

    // English digraphs & letters (case-insensitive)
    const lower = ch.toLowerCase();
    const pair = (ch + next).toLowerCase();

    if (pair === 'th') { pushCue('viseme_TH', 0.08, 0.26, 0.52, 'th'); i++; continue; }
    if (pair === 'ch' || pair === 'sh') { pushCue('viseme_CH', 0.085, 0.28, 0.6, pair); i++; continue; }
    if (pair === 'ph') { pushCue('viseme_FF', 0.08, 0.16, 0.58, 'ph'); i++; continue; }
    if (pair === 'oo') { pushCue('viseme_U', 0.115, 0.44, 0.72, 'oo'); i++; continue; }
    if (pair === 'ee' || pair === 'ea') { pushCue('viseme_I', 0.11, 0.36, 0.7, pair); i++; continue; }
    if (pair === 'aa' || pair === 'ar') { pushCue('viseme_aa', 0.115, 0.85, 0.8, pair); i++; continue; }
    if (pair === 'ou' || pair === 'ow') { pushCue('viseme_O', 0.11, 0.62, 0.74, pair); i++; continue; }
    if (pair === 'ng') { pushCue('viseme_nn', 0.075, 0.28, 0.42, 'ng'); i++; continue; }

    switch (lower) {
      case 'p': case 'b': case 'm': pushCue('viseme_PP', 0.075, 0.0, 0.6, ch); break;
      case 'f': case 'v': pushCue('viseme_FF', 0.08, 0.16, 0.58, ch); break;
      case 't': case 'd': pushCue('viseme_DD', 0.07, 0.3, 0.52, ch); break;
      case 'n': case 'l': pushCue('viseme_nn', 0.072, 0.28, 0.46, ch); break;
      case 'k': case 'g': case 'c': case 'q': case 'h': pushCue('viseme_kk', 0.072, 0.46, 0.52, ch); break;
      case 's': case 'z': case 'x': pushCue('viseme_SS', 0.084, 0.18, 0.56, ch); break;
      case 'j': pushCue('viseme_CH', 0.076, 0.3, 0.56, ch); break;
      case 'r': pushCue('viseme_RR', 0.076, 0.34, 0.52, ch); break;
      case 'a': pushCue('viseme_aa', 0.105, 0.84, 0.78, ch); break;
      case 'e': pushCue('viseme_E', 0.095, 0.52, 0.68, ch); break;
      case 'i': case 'y': pushCue('viseme_I', 0.092, 0.34, 0.64, ch); break;
      case 'o': pushCue('viseme_O', 0.105, 0.62, 0.74, ch); break;
      case 'u': case 'w': pushCue('viseme_U', 0.1, 0.44, 0.68, ch); break;
      default: break;
    }
  }

  // Soft landing silence at phrase end
  pushCue('sil', 0.16, 0, 0, '·');
  return { cues, totalDurationSec: Math.max(0.2, cursor) };
}

/**
 * Samples the active Oculus viseme cue at time `tSec` (loops cleanly for preview demo).
 */
export function sampleTimelineMorphs(
  timeline: { cues: VisemeCue[]; totalDurationSec: number },
  tSec: number
): { target: MindyMorphWeights; activeCue: VisemeCue | null } {
  const out = createZeroMorphWeights();
  if (!timeline.cues.length) return { target: out, activeCue: null };

  const wrapped = ((tSec % timeline.totalDurationSec) + timeline.totalDurationSec) % timeline.totalDurationSec;
  let active: VisemeCue | null = null;
  let nextCue: VisemeCue | null = null;

  for (let i = 0; i < timeline.cues.length; i++) {
    const c = timeline.cues[i];
    if (wrapped >= c.startSec && wrapped < c.endSec) {
      active = c;
      nextCue = timeline.cues[(i + 1) % timeline.cues.length] ?? null;
      break;
    }
  }
  if (!active) active = timeline.cues[timeline.cues.length - 1];

  const dur = Math.max(0.02, active.endSec - active.startSec);
  const localP = (wrapped - active.startSec) / dur;
  // Smooth bell co-articulation into next phoneme near last 28% of cue!
  const blendNext = localP > 0.72 && nextCue ? (localP - 0.72) / 0.28 : 0;

  if (active.viseme !== 'sil') {
    out[active.viseme] = Math.max(0, 1 - blendNext * 0.55);
  }
  if (blendNext > 0 && nextCue && nextCue.viseme !== 'sil') {
    out[nextCue.viseme] = Math.max(out[nextCue.viseme], blendNext * 0.6);
  }

  out.jawOpen =
    active.jawOpen * (1 - blendNext) + (nextCue ? nextCue.jawOpen * blendNext : 0);
  out.browInnerUp = Math.min(1, active.emphasis * 0.82);

  return { target: out, activeCue: active };
}

/**
 * Real-time 5-band Spectral-Formant Audio-to-Viseme Classifier for live `AnalyserNode`
 * (24 kHz Gemini PCM stream). Pure zero-dependency Web Audio FFT classifier!
 */
export function classifyAudioToVisemes(
  analyser: AnalyserNode,
  buf: Uint8Array<ArrayBuffer>
): { target: MindyMorphWeights; energy: number; dominant: OculusVisemeName | 'sil' } {
  const out = createZeroMorphWeights();
  const n = analyser.frequencyBinCount;
  const view = buf.length >= n ? buf.subarray(0, n) : new Uint8Array(new ArrayBuffer(n));
  analyser.getByteFrequencyData(view);

  const avg = (a: number, b: number) => {
    const s = Math.max(0, Math.floor(n * a));
    const e = Math.max(s + 1, Math.min(n, Math.floor(n * b)));
    let sum = 0;
    for (let i = s; i < e; i++) sum += view[i];
    return sum / ((e - s) * 255);
  };

  const bLow = avg(0.02, 0.12);   // Fundamental + F1 low (O/U)
  const bF1 = avg(0.12, 0.26);    // Open vowel F1 (aa/E)
  const bF2 = avg(0.26, 0.48);    // Front vowel F2 (E/I)
  const bMid = avg(0.48, 0.68);   // Mid consonants (CH/RR/DD)
  const bHigh = avg(0.68, 0.94);  // Sibilants & fricatives (SS/FF/TH)

  const energy = Math.min(1, (bLow * 0.3 + bF1 * 0.35 + bF2 * 0.25 + bHigh * 0.1) * 1.9);
  if (energy < 0.06) {
    out.viseme_PP = 0.25;
    return { target: out, energy: 0, dominant: 'sil' };
  }

  let dominant: OculusVisemeName = 'viseme_aa';
  if (bHigh > bF1 * 0.95 && bHigh > 0.14) {
    out.viseme_SS = Math.min(1, bHigh * 2.2);
    out.viseme_FF = Math.min(0.45, bHigh * 0.9);
    out.jawOpen = 0.22;
    dominant = 'viseme_SS';
  } else if (bMid > bF1 * 0.9 && bMid > 0.16) {
    out.viseme_CH = Math.min(1, bMid * 2.0);
    out.viseme_RR = Math.min(0.4, bMid * 0.7);
    out.jawOpen = 0.32;
    dominant = 'viseme_CH';
  } else if (bF2 > bLow * 1.15 && bF2 > bF1 * 0.85) {
    out.viseme_I = Math.min(1, bF2 * 1.85);
    out.viseme_E = Math.min(0.75, bF1 * 1.4);
    out.jawOpen = 0.42;
    dominant = bF2 > bF1 ? 'viseme_I' : 'viseme_E';
  } else if (bLow > bF2 * 1.35) {
    out.viseme_O = Math.min(1, bLow * 1.9);
    out.viseme_U = Math.min(0.75, bLow * 1.45);
    out.jawOpen = 0.54;
    dominant = bLow > bF1 * 1.25 ? 'viseme_U' : 'viseme_O';
  } else {
    out.viseme_aa = Math.min(1, energy * 1.25);
    out.jawOpen = Math.min(0.95, energy * 1.05);
    dominant = 'viseme_aa';
  }

  out.browInnerUp = Math.min(1, energy * 0.78);
  return { target: out, energy, dominant };
}

export function smoothMorphWeights(
  current: MindyMorphWeights,
  target: MindyMorphWeights,
  dt: number,
  attackSpeed = 18,
  releaseSpeed = 7.5
): void {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  for (const key of MINDY_18_MORPH_TARGETS) {
    const rising = target[key] > current[key];
    const rate = rising
      ? attackSpeed
      : key === 'browInnerUp'
        ? releaseSpeed * 0.55
        : releaseSpeed;
    const alpha = 1 - Math.exp(-rate * safeDt);
    current[key] += (target[key] - current[key]) * alpha;
  }
}
