import React, { useEffect, useId, useRef } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import { cn } from '@/utils/cn';
import type { ParsedPassageQuestion } from '../utils/passageParser';

export const PASSAGE_STEM_MARKDOWN_CLASS =
    '!text-slate-950 dark:!text-white !font-bold leading-relaxed [&_p]:!font-bold [&_p]:!text-slate-950 dark:[&_p]:!text-white [&_strong]:!font-extrabold';

export const PassageStemDivider: React.FC<{
    className?: string;
    testId?: string;
    isActiveSlide?: boolean;
}> = ({ className, testId = 'passage-stem-divider', isActiveSlide = true }) => (
    <hr
        data-testid={isActiveSlide ? testId : undefined}
        className={cn(
            'my-2.5 sm:my-3.5 border-0 border-t-2 border-slate-200 dark:border-slate-700/80',
            className
        )}
    />
);

export interface PassageReaderPanelProps {
    parsed: ParsedPassageQuestion;
    isCollapsed: boolean;
    onToggleCollapse: () => void;
    layoutVariant?: 'split-aside' | 'inline-sticky';
    desktopStickyTopClass?: 'lg:top-20' | 'lg:top-24' | 'lg:top-4';
    collapsedStickyTopClass?: 'top-0' | 'top-16';
    isActiveSlide?: boolean;
    themeTone?: 'indigo' | 'navy' | 'teal';
    className?: string;
}

const TONE_CLASSES: Record<
    NonNullable<PassageReaderPanelProps['themeTone']>,
    {
        container: string;
        header: string;
        badge: string;
        button: string;
    }
> = {
    indigo: {
        container:
            'bg-amber-50/90 dark:bg-slate-800/90 border-amber-200 dark:border-indigo-700/70',
        header:
            'bg-amber-100/85 dark:bg-slate-800/95 border-amber-200/90 dark:border-slate-700',
        badge:
            'bg-amber-200/75 dark:bg-indigo-950/75 text-amber-950 dark:text-indigo-200 border-amber-300/80 dark:border-indigo-700/70',
        button:
            'bg-white/95 dark:bg-slate-900/90 hover:bg-amber-50 dark:hover:bg-slate-700 text-indigo-700 dark:text-indigo-300 border-amber-300/80 dark:border-slate-600',
    },
    navy: {
        container:
            'bg-sky-50/90 dark:bg-slate-800/90 border-sky-200 dark:border-sky-800/70',
        header:
            'bg-sky-100/90 dark:bg-slate-800/95 border-sky-200/90 dark:border-slate-700',
        badge:
            'bg-sky-200/75 dark:bg-sky-950/75 text-[#1e3a5f] dark:text-sky-200 border-sky-300/80 dark:border-sky-700/70',
        button:
            'bg-white/95 dark:bg-slate-900/90 hover:bg-sky-50 dark:hover:bg-slate-700 text-[#1e3a5f] dark:text-sky-300 border-sky-300/80 dark:border-slate-600',
    },
    teal: {
        container:
            'bg-teal-50/80 dark:bg-slate-800/90 border-teal-200 dark:border-teal-800/70',
        header:
            'bg-teal-100/85 dark:bg-slate-800/95 border-teal-200/90 dark:border-slate-700',
        badge:
            'bg-teal-200/70 dark:bg-teal-950/75 text-teal-950 dark:text-teal-200 border-teal-300/80 dark:border-teal-700/70',
        button:
            'bg-white/95 dark:bg-slate-900/90 hover:bg-teal-50 dark:hover:bg-slate-700 text-teal-800 dark:text-teal-300 border-teal-300/80 dark:border-slate-600',
    },
};

export const PassageReaderPanel: React.FC<PassageReaderPanelProps> = ({
    parsed,
    isCollapsed,
    onToggleCollapse,
    layoutVariant = 'inline-sticky',
    desktopStickyTopClass = 'lg:top-20',
    collapsedStickyTopClass = 'top-0',
    isActiveSlide = true,
    themeTone = 'indigo',
    className,
}) => {
    const bodyId = useId();
    const sectionRef = useRef<HTMLElement | null>(null);
    const topToggleBtnRef = useRef<HTMLButtonElement | null>(null);
    const rafIdRef = useRef<number | null>(null);
    const tone = TONE_CLASSES[themeTone];
    const isSplitAside = layoutVariant === 'split-aside' && !isCollapsed;

    useEffect(() => {
        return () => {
            if (rafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
                cancelAnimationFrame(rafIdRef.current);
            }
        };
    }, []);

    const handleBottomCollapse = () => {
        onToggleCollapse();
        if (typeof requestAnimationFrame === 'function') {
            if (rafIdRef.current !== null && typeof cancelAnimationFrame === 'function') {
                cancelAnimationFrame(rafIdRef.current);
            }
            rafIdRef.current = requestAnimationFrame(() => {
                rafIdRef.current = null;
                const section = sectionRef.current;
                if (section && typeof section.getBoundingClientRect === 'function') {
                    const rect = section.getBoundingClientRect();
                    const headerClearancePx = collapsedStickyTopClass === 'top-16' ? 80 : 16;
                    if (rect.top < headerClearancePx && typeof section.scrollIntoView === 'function') {
                        section.scrollIntoView({ block: 'start', behavior: 'auto' });
                    }
                }
                topToggleBtnRef.current?.focus({ preventScroll: true });
            });
        } else {
            topToggleBtnRef.current?.focus({ preventScroll: true });
        }
    };

    return (
        <section
            ref={sectionRef}
            aria-label="Reading Passage"
            data-testid={isActiveSlide ? 'passage-reader-panel' : undefined}
            data-passage-key={parsed.passageKey}
            data-collapsed={isCollapsed ? 'true' : 'false'}
            className={cn(
                'min-w-0 rounded-2xl border-2 shadow-2xs overflow-clip transition-colors',
                collapsedStickyTopClass === 'top-16' ? 'scroll-mt-20' : 'scroll-mt-4',
                tone.container,
                isCollapsed && cn('sticky z-10', collapsedStickyTopClass),
                isSplitAside &&
                    cn(
                        'flex flex-col',
                        'lg:sticky lg:max-h-[calc(100dvh-13.5rem)]',
                        desktopStickyTopClass
                    ),
                !isSplitAside &&
                    !isCollapsed &&
                    'flex flex-col lg:max-h-[calc(100dvh-15rem)]',
                className
            )}
        >
            {/* Ultra-Slim Compact Header Bar — remains visible when scrolling passage body */}
            <div
                className={cn(
                    'flex items-center justify-between gap-2 px-3 py-1 border-b shrink-0',
                    isCollapsed && 'border-b-0',
                    tone.header
                )}
            >
                <div className="flex items-center gap-1.5 min-w-0">
                    <span
                        className={cn(
                            'inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase tracking-wider shrink-0 leading-none',
                            tone.badge
                        )}
                    >
                        <BookOpen className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>Passage</span>
                    </span>
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 truncate leading-none">
                        {isCollapsed
                            ? `Collapsed • ${parsed.passageWordCount}w`
                            : `${parsed.passageWordCount} words`}
                    </span>
                </div>

                <button
                    ref={topToggleBtnRef}
                    type="button"
                    tabIndex={isActiveSlide ? 0 : -1}
                    aria-expanded={!isCollapsed}
                    aria-controls={!isCollapsed ? bodyId : undefined}
                    data-testid={isActiveSlide ? 'passage-collapse-toggle-btn' : undefined}
                    onClick={onToggleCollapse}
                    className="min-h-[44px] min-w-[44px] -my-2 -mr-1.5 px-1.5 inline-flex items-center justify-end active:scale-95 transition-all touch-manipulation cursor-pointer shrink-0 group"
                >
                    <span
                        className={cn(
                            'px-2.5 py-0.5 rounded-lg border text-[11px] font-extrabold inline-flex items-center justify-center gap-1 leading-tight shadow-2xs',
                            tone.button
                        )}
                    >
                        <span>{isCollapsed ? 'Show Passage' : 'Hide Passage'}</span>
                        {isCollapsed ? (
                            <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                            <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                    </span>
                </button>
            </div>

            {!isCollapsed && (
                <>
                    <div
                        id={bodyId}
                        data-testid={isActiveSlide ? 'passage-reader-body' : undefined}
                        className="lg:flex-1 lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-gutter:stable] px-3.5 py-2.5 sm:px-4 sm:py-3.5 space-y-2 text-slate-800 dark:text-slate-100 selectable-text"
                    >
                        {parsed.directionText && (
                            <p className="text-xs font-bold uppercase tracking-wide text-amber-900/80 dark:text-amber-300/90">
                                {parsed.directionText}
                            </p>
                        )}
                        <div className="leading-relaxed text-[0.95em] text-slate-800 dark:text-slate-100 font-normal">
                            <MarkdownRenderer
                                content={parsed.passageText}
                                className="!text-slate-800 dark:!text-slate-100 [&_p]:leading-[1.72]"
                            />
                        </div>
                    </div>

                    {/* Mobile-only bottom collapse control — right above the question stem */}
                    <div
                        className={cn(
                            'lg:hidden border-t px-2',
                            tone.header
                        )}
                    >
                        <button
                            type="button"
                            tabIndex={isActiveSlide ? 0 : -1}
                            aria-expanded={true}
                            aria-controls={bodyId}
                            data-testid={isActiveSlide ? 'passage-collapse-bottom-btn' : undefined}
                            onClick={handleBottomCollapse}
                            className="w-full min-h-[44px] inline-flex items-center justify-center active:scale-95 transition-all touch-manipulation cursor-pointer"
                        >
                            <span
                                className={cn(
                                    'px-3 py-1 rounded-lg border text-[11px] font-extrabold inline-flex items-center justify-center gap-1 leading-tight shadow-2xs',
                                    tone.button
                                )}
                            >
                                <span>Hide Passage</span>
                                <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            </span>
                        </button>
                    </div>
                </>
            )}
        </section>
    );
};
