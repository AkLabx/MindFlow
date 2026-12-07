import type { NavigateFunction, NavigateOptions, To } from 'react-router-dom';
import type React from 'react';

interface DocumentWithViewTransition {
  startViewTransition?: (updateCallback: () => void | Promise<void>) => {
    ready: Promise<void>;
    finished: Promise<void>;
    updateCallbackDone: Promise<void>;
  };
}

function shouldSkipViewTransition(): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') return true;
  if (typeof window.matchMedia === 'function') {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return true;
    }
  }
  const doc = document as DocumentWithViewTransition;
  return typeof doc.startViewTransition !== 'function';
}

/**
 * SOTA #3: MWG Shared-Element View Transitions helper (`DEC-0007`).
 * Wraps React Router `navigate` inside `document.startViewTransition()` when supported,
 * falling back instantly on older Android WebViews or `prefers-reduced-motion: reduce`.
 */
export function navigateWithViewTransition(
  navigate: NavigateFunction,
  to: To,
  options?: NavigateOptions
): void {
  if (shouldSkipViewTransition()) {
    navigate(to, options);
    return;
  }

  const doc = document as DocumentWithViewTransition;
  try {
    doc.startViewTransition!(() => {
      navigate(to, options);
    });
  } catch {
    navigate(to, options);
  }
}

/**
 * Assigns a CSS `view-transition-name` token cleanly for shared-element hero morphing
 * (e.g., Series cover card -> Series detail header, or Ada avatar -> 3D stage).
 */
export function getViewTransitionStyle(name?: string | null): React.CSSProperties | undefined {
  if (!name) return undefined;
  const safeName = name.replace(/[^a-zA-Z0-9_-]/g, '-');
  return { viewTransitionName: safeName } as React.CSSProperties;
}
