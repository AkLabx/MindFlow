/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { QuizOption } from '../components/QuizOption';
import { QuizExplanationV4 } from '../components/v4/QuizExplanationV4';
import { flattenExplanationV4ToText, stripV4InlineTokens } from '../utils/quizV4Adapter';
import { prepareQuestionTextForTts } from '../utils/ttsTextSanitizer';
import type { Question } from '@/types/models';

const SYMBOL_MATRIX_CASES: Array<{ category: string; markdown: string }> = [
  {
    category: '1. Powers, Roots & Surds',
    markdown:
      'Individual volumes: $3^3 = 27$, $4^3 = 64$, $5^3 = 125$, $x^{n+1}$, $10^{-6}$, $\\sqrt{144} = 12$, $\\sqrt[3]{216} = 6$, $\\sqrt[n]{a^m} = a^{m/n}$.',
  },
  {
    category: '2. Fractions, Ratios & Percentages',
    markdown:
      'Value $\\frac{a+b}{c}$, display $\\dfrac{3}{4}$, mixed $12\\frac{1}{2}\\%$, ratio $a : b = 3 : 4$, proportionality $F \\propto ma$.',
  },
  {
    category: '3. Operators & Inequalities',
    markdown:
      'Relations: $a \\times b \\div c$, $x \\pm y \\mp z$, $a \\neq b$, $x \\leq 10$, $y \\geq 0$, $\\pi \\approx 3.14$, $a \\equiv b \\pmod{n}$, $\\infty$, $\\therefore$, $\\because$.',
  },
  {
    category: '4. Geometry & Trigonometry',
    markdown:
      'In $\\triangle ABC \\cong \\triangle DEF$, $\\angle ABC = 90^\\circ$, $AB \\parallel CD$, $PQ \\perp RS$, area $\\pi r^2$, $\\sin^2\\theta + \\cos^2\\theta = 1$, $\\tan 45^\\circ = 1$.',
  },
  {
    category: '5. Combinatorics, Series & Statistics',
    markdown:
      'Counts: $^nC_r = \\binom{n}{r}$, $^nP_r = \\frac{n!}{(n-r)!}$, $\\sum_{i=1}^{n} x_i$, mean $\\bar{x}$, variance $\\sigma^2$, $\\log_{10} 100 = 2$.',
  },
  {
    category: '6. Calculus & Matrices',
    markdown:
      'Limit $\\lim_{x\\to 0}\\frac{\\sin x}{x} = 1$, derivative $\\frac{dy}{dx}$, integral $\\int_0^1 x^2\\,dx$, matrix $\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}$, det $\\begin{vmatrix} 1 & 2 \\\\ 3 & 4 \\end{vmatrix}$.',
  },
  {
    category: '7. Set Theory & Logic',
    markdown:
      'Sets: $x \\in A$, $y \\notin B$, $A \\subset B \\subseteq C$, $A \\cup B$, $A \\cap B = \\emptyset$, $\\forall x \\exists y (P \\Rightarrow Q \\Leftrightarrow R)$.',
  },
  {
    category: '8. Physics & SI Units',
    markdown:
      'Mechanics: $\\vec{F} = m\\vec{a}$, $g = 9.8\\text{ m/s}^2$, $\\Delta x$, $\\lambda$, $\\nu$, $\\omega$, $10\\,\\Omega$, $5\\,\\mu\\text{F}$, $\\varepsilon_0$, $\\rho = \\frac{m}{V}$.',
  },
  {
    category: '9. Chemistry (Standard KaTeX without mhchem)',
    markdown:
      'Reactions: $\\mathrm{2H_2 + O_2 \\rightarrow 2H_2O}$, $\\mathrm{CaCO_3 \\xrightarrow{\\Delta} CaO + CO_2\\uparrow}$, $\\mathrm{N_2 + 3H_2 \\rightleftharpoons 2NH_3}$, ions $\\mathrm{SO_4^{2-}}$, $\\mathrm{Fe^{3+}}$, isotope ${}_{6}^{12}\\mathrm{C}$, $\\mathrm{pH} = -\\log[\\mathrm{H^+}]$.',
  },
  {
    category: '10. Economics, Currency & Bilingual Hindi+Math',
    markdown:
      'Budget ₹1,500 crore, IMF loan $500 billion & $200 million; formula $\\text{GDP} = C + I + G + (X - M)$; आयतन $= 3^3 + 4^3 + 5^3 = 216\\text{ सेमी}^3$.',
  },
];

describe('v1.0.393.22 — 10-Category Math/Science/Economics/Hindi Symbol Matrix (Zero KaTeX Errors)', () => {
  afterEach(() => {
    cleanup();
  });

  for (const { category, markdown } of SYMBOL_MATRIX_CASES) {
    it(`renders ${category} cleanly via KaTeX with zero .katex-error`, () => {
      const { container } = render(<MarkdownRenderer content={markdown} />);
      expect(container.querySelectorAll('.katex').length).toBeGreaterThan(0);
      expect(container.querySelectorAll('.katex-error').length).toBe(0);
    });
  }
});

describe('v1.0.393.22 — Full XSS-Safe Inline Formatting Grammar (No rehypeRaw)', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders **bold**, *italic*, ++underline++, ==highlight==, {{box:...}}, {{ok/bad/accent:...}}, ~~strike~~, inline code, lists & blockquote cleanly', () => {
    const md = [
      'Use **Article 110**, *Homo sapiens*, ++Money Bill++, ==1757==, {{box:BPSC}}, {{ok:Valid}}, {{bad:Trap}}, {{accent:Key}}, ~~Wrong~~, and `Ctrl+Shift+Esc`.',
      '',
      '- Bullet one',
      '- Bullet two',
      '',
      '> Classic exam insight',
    ].join('\n');

    const { container } = render(<MarkdownRenderer content={md} />);

    const strong = container.querySelector('strong');
    expect(strong?.textContent).toBe('Article 110');
    expect(strong?.className).toContain('font-bold');
    // Guardrail #1: strong & em inherit current text color (never hardcode text-slate-900 / text-slate-800)
    expect(strong?.className).not.toContain('text-slate-900');

    const em = container.querySelector('em');
    expect(em?.textContent).toBe('Homo sapiens');
    expect(em?.className).toContain('italic');
    expect(em?.className).not.toContain('text-slate-800');

    const underline = container.querySelector('u.mf-semantic-underline');
    expect(underline?.textContent).toBe('Money Bill');
    expect(underline?.className).toContain('underline');

    expect(container.querySelector('mark.mf-semantic-mark')?.textContent).toBe('1757');
    expect(container.querySelector('[data-mf-tag="box"]')?.textContent).toBe('BPSC');
    expect(container.querySelector('[data-mf-tag="ok"]')?.textContent).toBe('Valid');
    expect(container.querySelector('[data-mf-tag="bad"]')?.textContent).toBe('Trap');
    expect(container.querySelector('[data-mf-tag="accent"]')?.textContent).toBe('Key');
    expect(container.querySelector('del')?.textContent).toBe('Wrong');
    expect(container.querySelector('code')?.textContent).toBe('Ctrl+Shift+Esc');
    expect(container.querySelector('ul')?.className).toContain('list-disc');
    expect(container.querySelector('blockquote')).toBeTruthy();
  });

  it('guards C++, G++, inline code, math, and XSS payloads inside ++underline++ and {{box:...}}', () => {
    const md =
      'C++ and G++ use `++i` and `i++`; `++code++` and $a++b$ stay safe; ++Safe Term++ and ++<script>window.__uXss=1</script>++ and {{box:<img src=x onerror=alert(1)>}}.';
    const { container } = render(<MarkdownRenderer content={md} />);

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect((window as any).__uXss).toBeUndefined();
    const underlines = Array.from(container.querySelectorAll('u.mf-semantic-underline')).map(
      (el) => el.textContent
    );
    expect(underlines).toContain('Safe Term');
    expect(underlines.join(' ')).not.toContain('C++');
    expect(underlines.join(' ')).not.toContain('G++');
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
    expect(container.textContent).toContain('<script>window.__uXss=1</script>');
    expect(container.querySelectorAll('code')[0]?.textContent).toBe('++i');
    expect(container.querySelector('.katex-error')).toBeNull();
  });

  it('strips ++underline++, ==highlight==, and {{ok|bad|accent|box:...}} in flattenExplanationV4ToText and TTS while preserving C++ code blocks', () => {
    expect(
      stripV4InlineTokens(
        'In ++Polity++, ==Article 110== is {{box:Money Bill}} ({{ok:Lok Sabha}}, {{bad:Rajya Sabha}}) and `C++` stays.'
      )
    ).toBe('In Polity, Article 110 is Money Bill (Lok Sabha, Rajya Sabha) and `C++` stays.');

    const flat = flattenExplanationV4ToText(
      {
        hook: 'Key ++Article 110++ and {{box:Money Bill}} in ==Polity==.',
        blocks: [{ type: 'code', language: 'cpp', code: 'int x = 0; ++x; // C++' }],
      },
      'en',
      'BI'
    );
    expect(flat).toContain('Key Article 110 and Money Bill in Polity.');
    expect(flat).not.toContain('++Article');
    expect(flat).not.toContain('{{box:');
    expect(flat).toContain('++x; // C++');

    const spoken = prepareQuestionTextForTts(
      'Check ++Money Bill++ and {{box:Article 110}} for ==1757==.',
      'en-IN'
    );
    expect(spoken).toBe('Check Money Bill and Article 110 for 1757.');
  });
});

describe('v1.0.393.22 — Inline why_wrong inside Option Card & Bold Bilingual Quick Check', () => {
  afterEach(() => {
    cleanup();
  });

  it('QuizOption renders why_wrong INSIDE the same option card (zero detached sibling box) and hides it in Mock Mode', () => {
    const whyWrong = {
      en: 'A **stenographer** writes in *shorthand*, not maps.',
      hi: '**स्टेनोग्राफर** आशुलिपि में लिखता है, मानचित्र नहीं।',
    };

    const { rerender } = render(
      <QuizOption
        option="stenographer"
        optionIndex={0}
        isSelected={true}
        isCorrect={false}
        isAnswered={true}
        isHidden={false}
        isMockMode={false}
        languageMode="bilingual"
        whyWrong={whyWrong}
        langMode="EN"
        onClick={() => {}}
      />
    );

    const card = screen.getByTestId('quiz-option-card-0');
    const note = screen.getByTestId('option-why-wrong-0');
    expect(card.contains(note)).toBe(true);
    expect(note.textContent).toContain('stenographer');
    expect(note.textContent).toContain('स्टेनोग्राफर');
    expect(note.querySelector('strong')?.textContent).toBe('stenographer');

    rerender(
      <QuizOption
        option="stenographer"
        optionIndex={0}
        isSelected={true}
        isCorrect={false}
        isAnswered={true}
        isHidden={false}
        isMockMode={true}
        languageMode="bilingual"
        whyWrong={whyWrong}
        langMode="EN"
        onClick={() => {}}
      />
    );
    expect(screen.queryByTestId('option-why-wrong-0')).toBeNull();
  });

  it('QuizExplanationV4 renders Quick Check question in bold with both English and Hindi + inline KaTeX math', () => {
    const q: Question = {
      id: 'q-qc-bi-1',
      sourceInfo: { examName: 'BPSC', examYear: 2025 },
      classification: { subject: 'Mathematics', topic: 'Mensuration' },
      tags: ['Cubes'],
      properties: { difficulty: 'Medium', questionType: 'MCQ' },
      question: 'Sample cube question',
      options: ['6 cm', '5 cm', '4 cm', '3 cm'],
      correct: '6 cm',
      explanation: {},
      schema_version: 4,
      render_meta: { lang_mode: 'BI', has_latex: true },
      explanation_v4: {
        hook: { en: 'Volume is conserved.', hi: 'आयतन संरक्षित रहता है।' },
        blocks: [
          {
            type: 'steps',
            items: [
              {
                en: 'Calculate volumes: $3^3 = 27$, $4^3 = 64$, $5^3 = 125$.',
                hi: 'आयतन निकालें: $3^3 = 27$, $4^3 = 64$, $5^3 = 125$।',
              },
            ],
          },
        ],
        quick_check: {
          q: {
            en: 'What is $\\sqrt[3]{216}$?',
            hi: '$\\sqrt[3]{216}$ का मान क्या है?',
          },
          a: { en: '$6$', hi: '$6$' },
        },
      },
    };

    const { container } = render(<QuizExplanationV4 question={q} uiLang="bilingual" />);
    const qcEn = screen.getByTestId('v4-quick-check-question');
    const qcHi = screen.getByTestId('v4-quick-check-question-hi');
    expect(qcEn.className).toContain('font-bold');
    expect(qcHi.getAttribute('lang')).toBe('hi');
    expect(qcEn.querySelector('.katex')).toBeTruthy();
    expect(qcHi.querySelector('.katex')).toBeTruthy();
    expect(container.querySelectorAll('.katex-error').length).toBe(0);
  });
});
