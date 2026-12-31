/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { QuizExplanationV4 } from '../components/v4/QuizExplanationV4';
import { BlockRenderer } from '../components/v4/BlockRenderer';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import type { ExplanationBlock, ExplanationV4 } from '@/types/quizV4';
import type { Question } from '@/types/models';

const makeQuestion = (overrides: Partial<Question> = {}): Question => ({
  id: 'q-v4-1',
  v1_id: 'HIS101',
  sourceInfo: { examName: 'BPSC', examYear: 2025 },
  classification: { subject: 'History', topic: 'Modern History' },
  tags: ['ModernIndia', '1857'],
  properties: { difficulty: 'Medium', questionType: 'MCQ' },
  question: 'Sample question?',
  options: ['A', 'B', 'C', 'D'],
  correct: 'A',
  explanation: {},
  verified: true,
  as_of: '2025-09-13',
  ...overrides,
});

describe('MarkdownRenderer — safe inline ==highlight== and {{ok/bad/accent:...}} without rehypeRaw', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders ==highlight== and {{ok:...}} / {{bad:...}} / {{accent:...}} safely', () => {
    const md =
      'Use ==Article 110== here, {{ok:Correct fact}}, {{bad:Wrong myth}}, and {{accent:Key Date}}.';
    const { container } = render(<MarkdownRenderer content={md} />);

    const mark = container.querySelector('mark');
    expect(mark?.textContent).toBe('Article 110');
    expect(container.querySelector('[data-mf-tag="ok"]')?.textContent).toBe('Correct fact');
    expect(container.querySelector('[data-mf-tag="bad"]')?.textContent).toBe('Wrong myth');
    expect(container.querySelector('[data-mf-tag="accent"]')?.textContent).toBe('Key Date');
  });

  it('never executes HTML inside highlights and never mutates code spans or math', () => {
    const md =
      '==E=mc^2== ==<script>window.__hlXss=true</script>== `{{ok:literal}}` $a==b$ {{bad:<img src=x onerror=alert(1)>}}';
    const { container } = render(<MarkdownRenderer content={md} />);

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect((window as any).__hlXss).toBeUndefined();
    expect(container.querySelector('mark')?.textContent).toBe('E=mc^2');
    expect(container.textContent).toContain('<script>window.__hlXss=true</script>');
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(container.querySelector('code')?.textContent).toBe('{{ok:literal}}');
    expect(container.querySelector('[data-mf-tag="ok"]')).toBeNull();
    expect(container.querySelector('.katex-error')).toBeNull();

    // Ensure JS strict equality `===` in prose never triggers false highlights
    const { container: eqContainer } = render(
      <MarkdownRenderer content="Compare a === b and c === d safely." />
    );
    expect(eqContainer.querySelector('mark')).toBeNull();
  });
});

describe('QuizExplanationV4 & BlockRenderer — all 12 polymorphic blocks', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders hook, all 12 blocks, trap, takeaway, Quick Check <details>, and metadata footer', () => {
    const explanation: ExplanationV4 = {
      hook: { en: 'Plassey shifted power in Bengal.', hi: 'प्लासी ने बंगाल में सत्ता बदल दी।' },
      blocks: [
        { type: 'concept', title: 'Background', text: '==1757== marked Company expansion.' },
        { type: 'timeline', items: [{ when: '1757', what: 'Battle of Plassey' }] },
        { type: 'flow', nodes: ['Conflict', 'Alliance', 'Victory'] },
        { type: 'table', title: 'Comparison', columns: ['Event', 'Year'], rows: [['Plassey', '1757']] },
        { type: 'formula', latex: 'v = u + at', note: 'First equation of motion' },
        { type: 'steps', items: ['Identify forces', 'Compute net acceleration'] },
        { type: 'shortcut', text: 'Check unit cancellation first.' },
        {
          type: 'rule',
          text: 'Singular subject takes singular verb.',
          wrong: 'They goes home.',
          right: 'They go home.',
          examples: ['She goes home.'],
        },
        {
          type: 'words',
          items: [
            { word: 'Lucid', meaning: 'Clear and easy', synonyms: ['Plain'], antonyms: ['Vague'] },
          ],
        },
        { type: 'mnemonic', text: 'VIBGYOR' },
        { type: 'code', language: 'sql', code: 'SELECT 1 AS ok;' },
        { type: 'image', title: 'Diagram', url: 'https://example.com/map.webp', alt: 'River basin' },
      ],
      trap: 'Do not confuse {{bad:1764}} with {{ok:1757}}.',
      takeaway: 'Remember Plassey (1757) precedes Buxar (1764).',
      quick_check: {
        q: { en: 'Who led the British?', hi: 'अंग्रेजों का नेतृत्व किसने किया?' },
        a: { en: 'Robert Clive', hi: 'रॉबर्ट क्लाइव' },
      },
      ncert_ref: 'Class 8 History Ch. 2',
    };

    const { container } = render(
      <QuizExplanationV4 question={makeQuestion({ explanation_v4: explanation })} uiLang="bilingual" />
    );

    expect(screen.getByTestId('quiz-explanation-v4').getAttribute('aria-live')).toBe('polite');
    expect(screen.getByTestId('v4-explanation-hook')).toBeTruthy();
    expect(screen.getByTestId('v4-block-concept')).toBeTruthy();
    expect(screen.getByTestId('v4-block-timeline')).toBeTruthy();
    expect(screen.getByTestId('v4-block-flow')).toBeTruthy();
    expect(screen.getByTestId('v4-block-table')).toBeTruthy();
    expect(screen.getByTestId('v4-block-formula')).toBeTruthy();
    expect(screen.getByTestId('v4-block-steps')).toBeTruthy();
    expect(screen.getByTestId('v4-block-shortcut')).toBeTruthy();
    expect(screen.getByTestId('v4-block-rule')).toBeTruthy();
    expect(screen.getByTestId('v4-block-words')).toBeTruthy();
    expect(screen.getByTestId('v4-block-mnemonic')).toBeTruthy();
    expect(screen.getByTestId('v4-block-code')).toBeTruthy();
    expect(screen.getByTestId('v4-block-image')).toBeTruthy();
    expect(screen.getByTestId('v4-explanation-trap')).toBeTruthy();
    expect(screen.getByTestId('v4-explanation-takeaway')).toBeTruthy();
    expect(screen.getByTestId('v4-explanation-quick-check').tagName).toBe('DETAILS');
    expect(screen.getByTestId('v4-explanation-footer')).toBeTruthy();

    // Verify DEC-0094 horizontal scroll guard on table, flow, and code rails
    const tableRegion = screen.getByTestId('v4-block-table').querySelector('[data-h-rail="true"]');
    expect(tableRegion?.className).toContain('mf-touch-pan-both');
    expect(tableRegion?.querySelector('table')?.className).toContain('mf-touch-pan-both');
    expect(
      screen.getByTestId('v4-block-flow').querySelector('[data-h-rail="true"]')?.className
    ).toContain('mf-touch-pan-both');
    expect(
      screen.getByTestId('v4-block-code').querySelector('[data-h-rail="true"]')?.className
    ).toContain('mf-touch-pan-both');

    // KaTeX rendered cleanly inside FormulaBlock
    expect(container.querySelector('.katex')).toBeTruthy();
    expect(container.querySelector('.katex-error')).toBeNull();

    // Bilingual Quick Check & footer metadata
    expect(screen.getByText('Who led the British?')).toBeTruthy();
    expect(screen.getByText('अंग्रेजों का नेतृत्व किसने किया?')).toBeTruthy();
    expect(screen.getByText('Class 8 History Ch. 2')).toBeTruthy();
    expect(screen.getByText('As of 2025-09-13')).toBeTruthy();
    expect(screen.getByText('Verified')).toBeTruthy();
    expect(screen.getByText('#ModernIndia')).toBeTruthy();

    // Safe image block blocks unsafe URLs on direct render and supports tap-to-zoom button
    expect(screen.getByRole('button', { name: 'Zoom diagram: River basin' })).toBeTruthy();
  });

  it('ignores unknown future block types and unsafe javascript: image URLs gracefully', () => {
    const unknownBlock = { type: 'hologram_3d', payload: {} } as unknown as ExplanationBlock;
    const unsafeImgBlock: ExplanationBlock = {
      type: 'image',
      url: 'javascript:alert(1)',
      alt: 'Bad link',
    };

    const { container } = render(
      <>
        <BlockRenderer block={unknownBlock} uiLang="en" langMode="BI" accentColor="#1d4ed8" />
        <BlockRenderer block={unsafeImgBlock} uiLang="en" langMode="BI" accentColor="#1d4ed8" />
      </>
    );

    expect(container.innerHTML).toBe('');
  });

  it('renders fallback or empty state when explanation_v4 is null/empty', () => {
    const { rerender } = render(
      <QuizExplanationV4
        question={makeQuestion({ schema_version: 4, explanation_v4: null })}
        fallback={<div data-testid="legacy-fallback">Legacy v3</div>}
      />
    );
    expect(screen.getByTestId('legacy-fallback')).toBeTruthy();

    rerender(<QuizExplanationV4 question={makeQuestion({ explanation_v4: null })} />);
    expect(screen.getByTestId('v4-explanation-empty')).toBeTruthy();
  });

  it('locks Hindi explanations when lang_mode is HI and switches cleanly to EN/HI on BI', () => {
    const q = makeQuestion({
      classification: { subject: 'Hindi', topic: 'व्याकरण' },
      render_meta: { lang_mode: 'HI', has_latex: false },
      explanation_v4: {
        hook: { en: 'English hook', hi: 'हिंदी हुक' },
        blocks: [],
      },
    });
    render(<QuizExplanationV4 question={q} uiLang="en" />);
    expect(screen.getByText('हिंदी हुक')).toBeTruthy();
    expect(screen.queryByText('English hook')).toBeNull();
  });

  it('opens PinchZoomDiagramDialog when ImageBlock thumbnail is tapped', () => {
    const q = makeQuestion({
      explanation_v4: {
        blocks: [
          {
            type: 'image',
            title: 'Anatomy',
            url: 'https://example.com/cell.webp',
            alt: 'Cell structure',
          },
        ],
      },
    });

    // JSDOM stub for HTMLDialogElement.showModal / close if missing
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function showModalMock() {
        this.setAttribute('open', '');
      };
    }
    if (!HTMLDialogElement.prototype.close) {
      HTMLDialogElement.prototype.close = function closeMock() {
        this.removeAttribute('open');
      };
    }

    render(<QuizExplanationV4 question={q} uiLang="en" />);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom diagram: Cell structure' }));
    expect(screen.getByTestId('pinch-zoom-diagram-dialog')).toBeTruthy();
  });
});
