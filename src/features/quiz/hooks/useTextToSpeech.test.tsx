/**
 * @vitest-environment jsdom
 */
import { renderHook, act } from '@testing-library/react';
import { useTextToSpeech } from './useTextToSpeech';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

class MockUtterance {
  text: string;
  lang = '';
  rate = 1;
  voice: SpeechSynthesisVoice | null = null;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: any) => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

describe('useTextToSpeech (v1.0.386.2 Native TTS)', () => {
  let spokenUtterances: MockUtterance[];
  let cancelMock: ReturnType<typeof vi.fn>;
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    spokenUtterances = [];
    cancelMock = vi.fn();
    fetchSpy = vi.fn();
    global.fetch = fetchSpy as any;

    (global as any).SpeechSynthesisUtterance = MockUtterance;
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      writable: true,
      value: {
        getVoices: vi.fn(() => [
          { name: 'English India', lang: 'en-IN' } as SpeechSynthesisVoice,
          { name: 'Hindi India', lang: 'hi-IN' } as SpeechSynthesisVoice,
        ]),
        speak: vi.fn((u: MockUtterance) => {
          spokenUtterances.push(u);
          u.onstart?.();
          u.onend?.();
        }),
        cancel: cancelMock,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses zero-secret Native SpeechSynthesis without calling fetch or requiring client API keys', async () => {
    const { result } = renderHook(() => useTextToSpeech());

    await act(async () => {
      await result.current.speak('**Assertion (A):** Enzymes act as $\\frac{1}{2}$ catalysts.', {
        lang: 'en-IN',
      });
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(spokenUtterances.length).toBe(1);
    expect(spokenUtterances[0].lang).toBe('en-IN');
    expect(spokenUtterances[0].voice?.lang).toBe('en-IN');
    // Strips Markdown ** and converts LaTeX \frac{1}{2} to spoken text
    expect(spokenUtterances[0].text).not.toContain('**');
    expect(spokenUtterances[0].text).not.toContain('\\frac');
    expect(spokenUtterances[0].text).toContain('1 over 2');
  });

  it('strictly selects a hi-IN voice for Hindi text instead of en-IN', async () => {
    const { result } = renderHook(() => useTextToSpeech());

    await act(async () => {
      await result.current.speak('**अभिकथन (A):** एंजाइम जैविक उत्प्रेरक होते हैं।');
    });

    expect(spokenUtterances.length).toBe(1);
    expect(spokenUtterances[0].lang).toBe('hi-IN');
    expect(spokenUtterances[0].voice?.lang).toBe('hi-IN');
    expect(spokenUtterances[0].text).not.toContain('**');
  });

  it('chunks long questions (>180 chars) cleanly across sentence boundaries', async () => {
    const { result } = renderHook(() => useTextToSpeech());
    const longQuestion =
      'Consider the following statements regarding the Constitution of India. ' +
      'Statement 1: The Preamble is an integral part of the Constitution as held in Kesavananda Bharati. ' +
      'Statement 2: Directive Principles of State Policy are non-justiciable in nature.';

    await act(async () => {
      await result.current.speak(longQuestion, { lang: 'en-IN' });
    });

    expect(spokenUtterances.length).toBeGreaterThanOrEqual(2);
    expect(spokenUtterances.every((u) => u.text.length <= 180)).toBe(true);
  });
});
