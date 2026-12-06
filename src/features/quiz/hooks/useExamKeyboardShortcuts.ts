import { useEffect, useRef } from 'react';

export interface UseExamKeyboardShortcutsOptions {
    /** Disables all keyboard shortcuts (e.g., when paused or a drawer/modal is open). */
    disabled?: boolean;
    /** Number of selectable options on the active question (`1`–`9`, typically `1`–`4` or `1`–`5`). */
    optionCount: number;
    /** Select option by 0-based index (`1` -> 0, `2` -> 1, `3` -> 2, `4` -> 3). */
    onSelectOption?: (optionIndex: number) => void;
    /** Advance to next question (`N` or `ArrowRight`). */
    onNext?: () => void;
    /** Return to previous question (`P` or `ArrowLeft`). */
    onPrev?: () => void;
    /** Toggle Mark for Review in CBT or Question Map in Learning/Solution (`M`). */
    onMark?: () => void;
    /** Toggle Bookmark/Save question (`B`). */
    onBookmark?: () => void;
}

const isEditableElement = (target: EventTarget | null): boolean => {
    if (!target || typeof (target as HTMLElement).tagName !== 'string') return false;
    const el = target as HTMLElement;
    const tag = el.tagName.toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (el.isContentEditable) return true;
    return Boolean(el.closest?.('input, textarea, select, [contenteditable="true"]'));
};

const hasOpenTopLayerOverlay = (): boolean => {
    if (typeof document === 'undefined') return false;
    if (document.querySelector('dialog[open]')) return true;
    try {
        if (document.querySelector('[popover]:popover-open')) return true;
    } catch {
        // Ignore JSDOM / older engine selector errors for :popover-open
    }
    return false;
};

/**
 * Shared desktop & external-keyboard shortcut engine across Learning Mode,
 * all 3 CBT shells, and the Solution Viewer (`1–4`/`N`/`P`/`M`/`B`).
 * Uses a ref-backed listener so per-second countdown ticks never detach/rebind `keydown`.
 */
export function useExamKeyboardShortcuts(options: UseExamKeyboardShortcutsOptions): void {
    const optionsRef = useRef(options);
    optionsRef.current = options;

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const handleKeyDown = (event: KeyboardEvent) => {
            const current = optionsRef.current;
            if (current.disabled || event.defaultPrevented) return;
            if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
            if ((event as { isComposing?: boolean }).isComposing) return;
            if (isEditableElement(event.target)) return;
            if (hasOpenTopLayerOverlay()) return;

            const key = event.key;
            if (/^[1-9]$/.test(key)) {
                const idx = Number(key) - 1;
                if (idx >= 0 && idx < current.optionCount && current.onSelectOption) {
                    event.preventDefault();
                    current.onSelectOption(idx);
                }
                return;
            }

            const lower = key.toLowerCase();
            if (lower === 'n' || key === 'ArrowRight') {
                if (current.onNext) {
                    event.preventDefault();
                    current.onNext();
                }
                return;
            }

            if (lower === 'p' || key === 'ArrowLeft') {
                if (current.onPrev) {
                    event.preventDefault();
                    current.onPrev();
                }
                return;
            }

            if (lower === 'm') {
                if (current.onMark) {
                    event.preventDefault();
                    current.onMark();
                }
                return;
            }

            if (lower === 'b') {
                if (current.onBookmark) {
                    event.preventDefault();
                    current.onBookmark();
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, []);
}
