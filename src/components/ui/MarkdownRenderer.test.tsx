/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MarkdownRenderer, escapeCurrencyDollars } from './MarkdownRenderer';
import { formatOptionText } from '../../features/quiz/utils/questionFormatter';
import { renderSafeExportHtml } from '../../features/tools/text-exporter/TextExporter';

describe('MarkdownRenderer XSS Safety & Math/Markdown Fidelity', () => {
  afterEach(() => {
    cleanup();
  });

  it('neutralizes malicious script tags, event handlers, and javascript: URLs without rehypeRaw/pre-DOMPurify', () => {
    const payload = `Safe **Explanation** <script>window.__xss=true</script><img src="x" onerror="window.__imgXss=true" alt="pic" /> [click](javascript:alert(1))`;
    const { container } = render(<MarkdownRenderer content={payload} />);

    expect(screen.getByText('Explanation')).toBeTruthy();
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    const link = container.querySelector('a');
    if (link) {
      expect(link.getAttribute('href') || '').not.toContain('javascript:');
    }
    expect((window as any).__xss).toBeUndefined();
    expect((window as any).__imgXss).toBeUndefined();
  });

  it('renders GFM tables and KaTeX expressions cleanly', () => {
    const md = `| Concept | Value |\n| --- | --- |\n| Speed | High |\n\nInline formula: $x^2 + y^2$`;
    const { container } = render(<MarkdownRenderer content={md} />);

    expect(screen.getByText('Concept')).toBeTruthy();
    expect(screen.getByText('Speed')).toBeTruthy();
    expect(container.querySelector('table')).toBeTruthy();
    expect(container.querySelector('.katex')).toBeTruthy();
    expect(container.querySelector('.katex-error')).toBeNull();
  });

  it('renders MAT183 fraction inequalities with < and > without &lt;/&gt; KaTeX errors', () => {
    const optA = `$\\frac{13}{18} < \\frac{29}{36} < \\frac{51}{60} < \\frac{41}{45}$`;
    const mixed = `**विकल्प B ($\\frac{13}{18} < \\frac{51}{60} < \\frac{29}{36} < \\frac{41}{45}$):** जो गलत है क्योंकि $153 > 145$।`;
    const { container } = render(
      <>
        <MarkdownRenderer content={optA} />
        <MarkdownRenderer content={mixed} />
      </>
    );

    expect(container.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(3);
    expect(container.querySelector('.katex-error')).toBeNull();
    expect(container.textContent).not.toContain('&lt;');
    expect(container.textContent).not.toContain('&gt;');
  });

  it('preserves angle brackets without spaces in prose (PHY388 0<n<2) and inline math ($a<b$ and $c>d$)', () => {
    const prose = 'जहाँ k > 0 और 0<n<2 है।';
    const math = 'If $a<b$ and $c>d$ then compare.';
    const { container } = render(
      <>
        <MarkdownRenderer content={prose} />
        <MarkdownRenderer content={math} />
      </>
    );

    expect(container.textContent).toContain('0<n<2 है।');
    expect(container.querySelector('.katex-error')).toBeNull();
    expect(container.querySelectorAll('.katex').length).toBe(2);
    expect(container.textContent).toContain('and');
  });

  it('renders backticked < and > symbols literally without double-escaping to &lt;/&gt;', () => {
    const md = 'symbol `<` with descending symbol `>`';
    const { container } = render(<MarkdownRenderer content={md} />);

    const codes = Array.from(container.querySelectorAll('code')).map((el) => el.textContent);
    expect(codes).toEqual(['<', '>']);
  });

  it('renders LaTeX matrices using & and \\\\ cleanly', () => {
    const matrix = '$\\begin{pmatrix}1&1&0\\\\0&1&1\\\\1&0&1\\end{pmatrix}$';
    const { container } = render(<MarkdownRenderer content={matrix} />);

    expect(container.querySelector('.katex')).toBeTruthy();
    expect(container.querySelector('.katex-error')).toBeNull();
  });

  it('escapes prose currency dollar pairs without corrupting real LaTeX math or code spans', () => {
    const english = 'Total $863.1 billion (Merchandise $441.8 billion, Services $421.3 billion)';
    const bilingual = 'India announced a $500 million loan. भारत ने $500 मिलियन का ऋण दिया।';
    const range = 'Poverty line shifted from $2.15 to $3.00 per day.';
    const math = 'If $100 < 200$ and price is $500 million';

    const { container } = render(
      <>
        <MarkdownRenderer content={english} />
        <MarkdownRenderer content={bilingual} />
        <MarkdownRenderer content={range} />
        <MarkdownRenderer content={math} />
      </>
    );

    expect(container.textContent).toContain('$863.1 billion (Merchandise $441.8 billion, Services $421.3 billion)');
    expect(container.textContent).toContain('$500 million loan. भारत ने $500 मिलियन का ऋण दिया।');
    expect(container.textContent).toContain('$2.15 to $3.00');
    expect(container.querySelectorAll('.katex').length).toBe(1);
    expect(container.querySelector('.katex-error')).toBeNull();
    expect(escapeCurrencyDollars('`$500 million`')).toBe('`$500 million`');
    expect(escapeCurrencyDollars('$$x = 500$$')).toBe('$$x = 500$$');
  });

  it('guards formatOptionText from turning numeric options like 1-4 into I-4 while preserving match codes', () => {
    expect(formatOptionText('1-4')).toBe('1-4');
    expect(formatOptionText('$1-x$')).toBe('$1-x$');
    expect(formatOptionText('11-a, 1-b')).toBe('II-a, I-b');
    expect(formatOptionText('D-l')).toBe('D-1');
  });

  it('hardens TextExporter Markdown-to-HTML export against raw HTML and javascript: XSS', () => {
    const html = renderSafeExportHtml(
      'Safe **bold** <script>alert(1)</script><img src="x" onerror="alert(2)"> [bad](javascript:alert(3)) [good](https://mindflow.app)'
    );
    const wrapper = document.createElement('div');
    wrapper.innerHTML = html;

    expect(wrapper.querySelector('strong')?.textContent).toBe('bold');
    expect(wrapper.querySelector('script')).toBeNull();
    expect(wrapper.querySelector('img')).toBeNull();
    const links = Array.from(wrapper.querySelectorAll('a'));
    expect(links.length).toBe(1);
    expect(links[0].getAttribute('href')).toBe('https://mindflow.app');
    expect(html).toContain('&lt;script&gt;');
  });
});
