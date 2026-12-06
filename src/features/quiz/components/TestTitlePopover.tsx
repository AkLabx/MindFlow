import React, { useEffect, useId, useRef, useState } from 'react';
import { Info, X } from 'lucide-react';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '@/utils/cn';

export interface TestTitlePopoverProps {
  title: string;
  subtitle?: string | null;
  badge?: string | null;
  variant?: 'indigo' | 'light' | 'navy';
  className?: string;
  titleClassName?: string;
}

/**
 * Tappable truncated test title with a Top-Layer MWG Popover (`popover="auto"`)
 * revealing the complete un-truncated test name and session context on tap.
 * Panel DOM mounts lazily only while open so closed popovers never duplicate
 * heading text or clutter the accessibility tree.
 */
export const TestTitlePopover: React.FC<TestTitlePopoverProps> = ({
  title,
  subtitle,
  badge,
  variant = 'light',
  className,
  titleClassName,
}) => {
  const popoverId = useId();
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const supportsNativePopover =
    typeof HTMLElement !== 'undefined' &&
    typeof (HTMLElement.prototype as unknown as { showPopover?: () => void }).showPopover === 'function';

  // Promote mounted panel into the browser Top Layer when native Popover API is supported
  useEffect(() => {
    if (!isOpen) return;

    if (supportsNativePopover && popoverRef.current) {
      const el = popoverRef.current as HTMLDivElement & {
        showPopover?: () => void;
        hidePopover?: () => void;
      };
      const handleToggle = (ev: Event) => {
        const nextState = (ev as unknown as { newState?: string }).newState;
        if (nextState === 'closed') {
          setIsOpen(false);
        }
      };
      el.addEventListener('toggle', handleToggle);
      try {
        el.showPopover?.();
      } catch {
        // Ignore if already open or unsupported in environment
      }
      return () => {
        el.removeEventListener('toggle', handleToggle);
        try {
          el.hidePopover?.();
        } catch {
          // Ignore
        }
      };
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !popoverRef.current?.contains(target) &&
        !triggerRef.current?.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [isOpen, supportsNativePopover]);

  const handleToggle = () => {
    triggerHaptic('selection');
    setIsOpen((prev) => !prev);
  };

  const handleClose = () => {
    setIsOpen(false);
  };

  const buttonTextClasses =
    variant === 'indigo'
      ? 'text-white hover:bg-indigo-700/70 dark:hover:bg-indigo-800/70'
      : variant === 'navy'
        ? 'text-white hover:bg-white/10'
        : 'text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800';

  const infoIconClasses =
    variant === 'indigo' || variant === 'navy'
      ? 'text-white/75'
      : 'text-slate-400 dark:text-slate-500';

  return (
    <div className={cn('relative min-w-0 flex-1', className)}>
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={isOpen ? popoverId : undefined}
        aria-label={`View full test name: ${title}`}
        data-testid="test-title-popover-trigger"
        className={cn(
          'min-h-[44px] max-w-full px-1.5 -mx-1.5 rounded-xl inline-flex items-center gap-1.5 text-left transition-colors active:scale-[0.99] touch-manipulation cursor-pointer overflow-hidden',
          buttonTextClasses
        )}
      >
        <h1 className={cn('truncate leading-tight min-w-0', titleClassName)}>
          {title}
        </h1>
        <Info className={cn('w-3.5 h-3.5 shrink-0', infoIconClasses)} aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          ref={popoverRef}
          id={popoverId}
          {...(supportsNativePopover ? { popover: 'auto' as any } : {})}
          role="dialog"
          aria-label="Full test name"
          data-testid="test-title-popover-panel"
          className={cn(
            'w-[min(calc(100vw-2rem),24rem)] rounded-2xl bg-white dark:bg-slate-900 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 shadow-2xl p-4',
            supportsNativePopover
              ? 'm-auto mt-16 backdrop:bg-black/20'
              : 'fixed top-16 left-4 right-4 mx-auto z-[70]'
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1.5">
              {badge && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                  {badge}
                </span>
              )}
              <p className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug break-words">
                {title}
              </p>
              {subtitle && (
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 leading-relaxed">
                  {subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close test details"
              className="min-w-[44px] min-h-[44px] -mt-2 -mr-2 flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 touch-manipulation cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
