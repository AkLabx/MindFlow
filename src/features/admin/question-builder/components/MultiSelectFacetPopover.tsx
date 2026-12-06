import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import type { FacetOptionWithCount } from '../utils/questionBuilderFilterEngine';

export interface MultiSelectFacetPopoverProps {
    label: string;
    ariaLabel: string;
    options: FacetOptionWithCount[];
    selectedValues: string[];
    onChange: (nextValues: string[]) => void;
    disabled?: boolean;
    placeholder?: string;
    defaultMaxVisible?: number;
}

export const MultiSelectFacetPopover: React.FC<MultiSelectFacetPopoverProps> = ({
    label,
    ariaLabel,
    options,
    selectedValues,
    onChange,
    disabled = false,
    placeholder = 'Search...',
    defaultMaxVisible = 60,
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [showAll, setShowAll] = useState(false);

    const listboxId = useId();
    const containerRef = useRef<HTMLDivElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const searchInputRef = useRef<HTMLInputElement>(null);

    const closePanel = (restoreFocus = false) => {
        setIsOpen(false);
        setQuery('');
        setShowAll(false);
        if (restoreFocus) {
            triggerRef.current?.focus();
        }
    };

    useEffect(() => {
        if (!isOpen) return;
        const raf = requestAnimationFrame(() => searchInputRef.current?.focus());

        const handleOutside = (e: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                closePanel(false);
            }
        };
        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                closePanel(true);
            }
        };

        document.addEventListener('mousedown', handleOutside);
        document.addEventListener('keydown', handleEsc);
        return () => {
            cancelAnimationFrame(raf);
            document.removeEventListener('mousedown', handleOutside);
            document.removeEventListener('keydown', handleEsc);
        };
    }, [isOpen]);

    const filtered = useMemo(() => {
        const norm = query.trim().toLowerCase();
        if (!norm) return options;
        return options.filter(opt =>
            (opt.label || opt.value).toLowerCase().includes(norm)
        );
    }, [options, query]);

    const visibleOptions = useMemo(() => {
        if (showAll || query.trim()) return filtered;
        return filtered.slice(0, defaultMaxVisible);
    }, [filtered, showAll, query, defaultMaxVisible]);

    const selectedSet = useMemo(() => new Set(selectedValues), [selectedValues]);

    const toggleValue = (val: string) => {
        if (selectedSet.has(val)) {
            onChange(selectedValues.filter(v => v !== val));
        } else {
            onChange([...selectedValues, val]);
        }
    };

    const buttonSummary =
        selectedValues.length === 0
            ? `All ${label}`
            : selectedValues.length === 1
              ? selectedValues[0]
              : `${label} (${selectedValues.length})`;

    return (
        <div ref={containerRef} className="relative">
            <button
                ref={triggerRef}
                type="button"
                aria-label={ariaLabel}
                aria-expanded={isOpen}
                aria-haspopup="listbox"
                aria-controls={isOpen ? listboxId : undefined}
                disabled={disabled}
                onClick={() => (isOpen ? closePanel(false) : setIsOpen(true))}
                className={`w-full min-h-[44px] px-3 py-1.5 text-sm rounded-xl border text-left inline-flex items-center justify-between gap-2 transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50 ${
                    selectedValues.length > 0
                        ? 'border-indigo-400 dark:border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/35 text-indigo-800 dark:text-indigo-200 font-semibold'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                }`}
            >
                <span className="truncate">{buttonSummary}</span>
                <span className="flex items-center gap-1 shrink-0">
                    {selectedValues.length > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-600 text-white">
                            {selectedValues.length}
                        </span>
                    )}
                    <ChevronDown
                        className={`w-4 h-4 text-slate-400 transition-transform ${
                            isOpen ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                    />
                </span>
            </button>

            {isOpen && (
                <div className="absolute left-0 mt-1.5 w-[280px] sm:w-[320px] max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl z-50 overflow-hidden">
                    <div className="p-2 border-b border-slate-100 dark:border-slate-800 space-y-1.5">
                        <div className="relative">
                            <Search
                                className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                                aria-hidden="true"
                            />
                            <input
                                ref={searchInputRef}
                                type="text"
                                aria-label={`Search ${label}`}
                                placeholder={placeholder}
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                                className="w-full min-h-[38px] pl-8 pr-8 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                            {query && (
                                <button
                                    type="button"
                                    aria-label={`Clear ${label} search`}
                                    onClick={() => setQuery('')}
                                    className="absolute right-1 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
                                >
                                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                            )}
                        </div>
                        <div className="flex items-center justify-between text-[11px] px-0.5">
                            <span className="text-slate-500 dark:text-slate-400">
                                {filtered.length} options
                            </span>
                            {selectedValues.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => onChange([])}
                                    className="font-semibold text-rose-600 dark:text-rose-400 hover:underline px-1.5 py-0.5 rounded"
                                >
                                    Clear ({selectedValues.length})
                                </button>
                            )}
                        </div>
                    </div>

                    <div
                        id={listboxId}
                        role="listbox"
                        aria-label={label}
                        aria-multiselectable="true"
                        className="max-h-64 overflow-y-auto divide-y divide-slate-50 dark:divide-slate-800/70"
                    >
                        {visibleOptions.length === 0 ? (
                            <div className="px-3 py-4 text-xs text-center text-slate-400">
                                No matching {label.toLowerCase()}
                            </div>
                        ) : (
                            visibleOptions.map(opt => {
                                const isChecked = selectedSet.has(opt.value);
                                return (
                                    <button
                                        key={opt.value}
                                        type="button"
                                        role="option"
                                        aria-selected={isChecked}
                                        onClick={() => toggleValue(opt.value)}
                                        className={`w-full min-h-[40px] px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                                            isChecked
                                                ? 'bg-indigo-50/90 dark:bg-indigo-950/50 text-indigo-800 dark:text-indigo-200 font-semibold'
                                                : opt.disabled
                                                  ? 'text-slate-400 dark:text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                                                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                                        }`}
                                    >
                                        <span className="flex items-center gap-2 min-w-0">
                                            <span
                                                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                                    isChecked
                                                        ? 'bg-indigo-600 border-indigo-600 text-white'
                                                        : 'border-slate-300 dark:border-slate-600'
                                                }`}
                                            >
                                                {isChecked && (
                                                    <Check className="w-3 h-3" aria-hidden="true" />
                                                )}
                                            </span>
                                            <span className="truncate">{opt.label || opt.value}</span>
                                        </span>
                                        {opt.count > 0 && (
                                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0">
                                                {opt.count}
                                            </span>
                                        )}
                                    </button>
                                );
                            })
                        )}
                    </div>

                    {!showAll && filtered.length > defaultMaxVisible && !query.trim() && (
                        <div className="px-3 py-2 bg-slate-50 dark:bg-slate-800/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                Showing {defaultMaxVisible} of {filtered.length}
                            </span>
                            <button
                                type="button"
                                onClick={() => setShowAll(true)}
                                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold hover:bg-indigo-500 transition-colors"
                            >
                                Show All ({filtered.length})
                            </button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};
