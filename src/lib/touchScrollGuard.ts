/**
 * Centralized touch-scroll & horizontal-overflow arbitration utility (SSOT).
 *
 * Root cause prevented:
 * Applying Tailwind's `touch-pan-x` (`touch-action: pan-x`) directly onto `<table>`,
 * `.katex-display`, or `pre` elements strips `pan-y`. Per W3C Pointer Events spec,
 * Chromium/Brave/Android WebView intersects `touch-action` along the ancestor chain:
 * - Inside a default `touch-action: auto` scroller (`UnifiedSolutionViewerView`),
 *   `touch-pan-x` completely disables vertical scrolling over Match-the-Column tables.
 * - Inside a `touch-pan-y` scroller (`ActiveQuestionSwipeStage`, CBT exam shells),
 *   `pan-y ∩ pan-x = none`, freezing BOTH axes so the screen appears stuck.
 *
 * All content blocks that may horizontally overflow MUST allow BOTH axes
 * (`touch-action: pan-x pan-y` via `.mf-touch-pan-both` / `.mf-table-scroll`) and
 * rely on `isHorizontalScrollTarget()` solely to decide when horizontal slide-swipe
 * yields to native horizontal panning of a genuinely overflowing container.
 */

export const HORIZONTAL_SCROLL_CONTENT_SELECTOR =
  '.mf-table-scroll, .katex-display, pre, table';

export const HORIZONTAL_SCROLL_SWIPE_GUARD_SELECTOR =
  '[data-h-rail="true"], .mf-table-scroll, .katex-display, pre, table';

export const TOUCH_PAN_BOTH_CLASS = 'mf-touch-pan-both';

const OVERFLOW_TOLERANCE_PX = 2;

const elementOverflowsHorizontally = (el: HTMLElement | null): boolean => {
  if (!el) return false;
  return el.scrollWidth > el.clientWidth + OVERFLOW_TOLERANCE_PX;
};

/**
 * Returns true if the touch target lies inside a horizontal scroll rail or content
 * block (table wrapper, KaTeX display block, `<pre>`, or `<table>`) that is
 * currently overflowing horizontally — signalling slide-swipe handlers to stand down.
 *
 * Non-overflowing Match-the-Column tables return `false` so both vertical scrolling
 * and horizontal question swiping remain completely fluid.
 */
export function isHorizontalScrollTarget(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null;
  if (!el || typeof el.closest !== 'function') return false;

  // Check every matching ancestor up to the swipe viewport (e.g., `<table>` inside `.mf-table-scroll`)
  let current: HTMLElement | null = el.closest(HORIZONTAL_SCROLL_SWIPE_GUARD_SELECTOR);
  while (current) {
    if (elementOverflowsHorizontally(current)) {
      return true;
    }
    const parent = current.parentElement;
    current = parent ? parent.closest(HORIZONTAL_SCROLL_SWIPE_GUARD_SELECTOR) : null;
  }
  return false;
}

/**
 * Marks tables, scrollable table wrappers, display math blocks, and `<pre>` blocks
 * inside `root` for safe dual-axis touch scrolling (`pan-x pan-y`) and swipe arbitration.
 *
 * Actively removes stray `touch-pan-x` classes so vertical page scrolling can never be
 * locked when a user drags vertically across a Match-the-Column box.
 */
export function tagHorizontalScrollRegions(root: HTMLElement | null): void {
  if (!root || typeof root.querySelectorAll !== 'function') return;

  const nodes = root.querySelectorAll<HTMLElement>(HORIZONTAL_SCROLL_CONTENT_SELECTOR);
  nodes.forEach((node) => {
    node.setAttribute('data-h-rail', 'true');
    node.classList.remove('touch-pan-x');
    node.classList.add(TOUCH_PAN_BOTH_CLASS);

    // Ensure the table's scroll wrapper (e.g. `overflow-x-auto`) is also safe if external HTML/markdown omits `.mf-table-scroll`
    if (node.tagName === 'TABLE' && node.parentElement) {
      const parent = node.parentElement;
      const overflowX =
        parent.classList.contains('overflow-x-auto') ||
        parent.classList.contains('mf-table-scroll') ||
        (typeof window !== 'undefined' &&
          typeof window.getComputedStyle === 'function' &&
          /^(auto|scroll)$/.test(window.getComputedStyle(parent).overflowX));
      if (overflowX) {
        parent.setAttribute('data-h-rail', 'true');
        parent.classList.remove('touch-pan-x');
        parent.classList.add(TOUCH_PAN_BOTH_CLASS);
      }
    }
  });
}
