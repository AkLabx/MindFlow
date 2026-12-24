/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import {
    TOUCH_PAN_BOTH_CLASS,
    isHorizontalScrollTarget,
    tagHorizontalScrollRegions,
} from '../touchScrollGuard';

describe('touchScrollGuard (Match-the-Column & horizontal overflow scroll fix)', () => {
    it('strips stray touch-pan-x and applies dual-axis mf-touch-pan-both on tables, wrappers, KaTeX, and pre', () => {
        const root = document.createElement('div');
        root.innerHTML = `
            <div class="overflow-x-auto">
                <table class="touch-pan-x"><tbody><tr><td>A. Art 51A</td><td>1. Duty</td></tr></tbody></table>
            </div>
            <div class="katex-display touch-pan-x">x = 1</div>
            <pre class="touch-pan-x">code block</pre>
        `;

        tagHorizontalScrollRegions(root);

        const table = root.querySelector('table') as HTMLElement;
        const wrapper = root.querySelector('.overflow-x-auto') as HTMLElement;
        const katex = root.querySelector('.katex-display') as HTMLElement;
        const pre = root.querySelector('pre') as HTMLElement;

        for (const el of [table, wrapper, katex, pre]) {
            expect(el.classList.contains('touch-pan-x')).toBe(false);
            expect(el.classList.contains(TOUCH_PAN_BOTH_CLASS)).toBe(true);
            expect(el.getAttribute('data-h-rail')).toBe('true');
        }
    });

    it('returns false for non-overflowing Match-the-Column tables and true when wrapper overflows horizontally', () => {
        const wrapper = document.createElement('div');
        wrapper.className = 'mf-table-scroll';
        wrapper.setAttribute('data-h-rail', 'true');
        const table = document.createElement('table');
        const cell = document.createElement('td');
        cell.textContent = 'A. Article 51A (c)';
        table.appendChild(cell);
        wrapper.appendChild(table);

        // Non-overflowing table: both vertical scroll & horizontal question swipe allowed
        Object.defineProperty(wrapper, 'clientWidth', { value: 340, configurable: true });
        Object.defineProperty(wrapper, 'scrollWidth', { value: 340, configurable: true });
        Object.defineProperty(table, 'clientWidth', { value: 340, configurable: true });
        Object.defineProperty(table, 'scrollWidth', { value: 340, configurable: true });
        expect(isHorizontalScrollTarget(cell)).toBe(false);

        // Overflowing wrapper (even if inner table reports equal widths): swipe yields to table pan
        Object.defineProperty(wrapper, 'scrollWidth', { value: 520, configurable: true });
        expect(isHorizontalScrollTarget(cell)).toBe(true);
    });

    it('renders MarkdownRenderer Match-the-Column GFM tables with dual-axis scroll wrapper and zero touch-pan-x', () => {
        const md = [
            'Match List-I with List-II:',
            '',
            '| LIST-I | LIST-II |',
            '| :--- | :--- |',
            '| A. Article 51 A (c) | 1. Educate children between 6 and 14 years |',
            '| B. Article 51 A (f) | 2. Uphold sovereignty of India |',
        ].join('\n');

        render(<MarkdownRenderer content={md} />);
        const region = screen.getByRole('region', { name: 'Match or comparison table' });
        const table = region.querySelector('table');

        expect(region.getAttribute('data-h-rail')).toBe('true');
        expect(region.className).toContain('mf-table-scroll');
        expect(region.className).toContain(TOUCH_PAN_BOTH_CLASS);
        expect(region.className).toContain('overscroll-x-contain');
        expect(region.className).not.toContain('touch-pan-x');
        expect(table?.className).toContain(TOUCH_PAN_BOTH_CLASS);
        expect(table?.className).not.toContain('touch-pan-x');
    });
});
