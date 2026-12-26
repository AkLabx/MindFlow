import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search, X, Tag, Layers, Check } from 'lucide-react';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { triggerHaptic } from '@/lib/haptics';
import { cn } from '../../../../utils/cn';

const MAX_VISIBLE_TAGS = 60;
const MAX_KEYWORD_HINTS = 8;
const SEARCH_DEBOUNCE_MS = 150;

export interface TagSearchBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  allTags: string[];
  selectedTags: string[];
  onToggleTag: (tag: string) => void;
  onClearTags: () => void;
  tagCounts: Record<string, number>;
  allTopics: string[];
  selectedTopics: string[];
  topicCounts: Record<string, number>;
  onToggleTopic: (topic: string) => void;
  allSubTopics: string[];
  selectedSubTopics: string[];
  subTopicCounts: Record<string, number>;
  onToggleSubTopic: (subTopic: string) => void;
}

/**
 * Offline-first local Tag & Keyword Search Bottom Sheet (Decision 3A).
 * - Built on `<NativeDialog variant="bottom-sheet">` (Top Layer, keyboard-aware, Escape/backdrop dismiss).
 * - Searches local `questionIndex.tags` with 150ms debounce and exact intersected `(count)` badges.
 * - Pins selected tags at the top and surfaces Topic / Sub-Topic Keyword Hint chips above matching tags.
 */
export const TagSearchBottomSheet: React.FC<TagSearchBottomSheetProps> = ({
  isOpen,
  onClose,
  allTags,
  selectedTags,
  onToggleTag,
  onClearTags,
  tagCounts,
  allTopics,
  selectedTopics,
  topicCounts,
  onToggleTopic,
  allSubTopics,
  selectedSubTopics,
  subTopicCounts,
  onToggleSubTopic,
}) => {
  const titleId = useId();
  const searchInputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  // Reset search when closed so each open starts cleanly
  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setDebouncedQuery('');
    }
  }, [isOpen]);

  // 150ms debounce (instant reset on clear)
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setDebouncedQuery('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query]);

  const normalizedQuery = debouncedQuery.toLowerCase();

  // Topic & Sub-Topic Keyword Hints when user types >= 2 characters
  const matchingTopicHints = useMemo(() => {
    if (normalizedQuery.length < 2) return [];
    const results: Array<{ name: string; count: number; isSelected: boolean }> = [];
    for (let i = 0; i < allTopics.length; i++) {
      const topic = allTopics[i];
      if (!topic.toLowerCase().includes(normalizedQuery)) continue;
      const isSelected = selectedTopics.includes(topic);
      const count = topicCounts[topic] || 0;
      if (!isSelected && count === 0) continue;
      results.push({ name: topic, count, isSelected });
    }
    results.sort((a, b) => Number(b.isSelected) - Number(a.isSelected) || b.count - a.count || a.name.localeCompare(b.name));
    return results.slice(0, MAX_KEYWORD_HINTS);
  }, [normalizedQuery, allTopics, selectedTopics, topicCounts]);

  const matchingSubTopicHints = useMemo(() => {
    if (normalizedQuery.length < 2) return [];
    const results: Array<{ name: string; count: number; isSelected: boolean }> = [];
    for (let i = 0; i < allSubTopics.length; i++) {
      const subTopic = allSubTopics[i];
      if (!subTopic.toLowerCase().includes(normalizedQuery)) continue;
      const isSelected = selectedSubTopics.includes(subTopic);
      const count = subTopicCounts[subTopic] || 0;
      if (!isSelected && count === 0) continue;
      results.push({ name: subTopic, count, isSelected });
    }
    results.sort((a, b) => Number(b.isSelected) - Number(a.isSelected) || b.count - a.count || a.name.localeCompare(b.name));
    return results.slice(0, MAX_KEYWORD_HINTS);
  }, [normalizedQuery, allSubTopics, selectedSubTopics, subTopicCounts]);

  const { visibleTags, totalMatchingTags } = useMemo(() => {
    if (!isOpen) return { visibleTags: [] as Array<{ tag: string; count: number; isSelected: boolean }>, totalMatchingTags: 0 };

    const selectedSet = new Set(selectedTags);
    const matches: Array<{ tag: string; count: number; isSelected: boolean }> = [];

    for (let i = 0; i < allTags.length; i++) {
      const tag = allTags[i];
      const isSelected = selectedSet.has(tag);
      const count = tagCounts[tag] || 0;
      if (!isSelected && count === 0) continue;
      if (normalizedQuery && !tag.toLowerCase().includes(normalizedQuery)) continue;
      matches.push({ tag, count, isSelected });
    }

    matches.sort(
      (a, b) =>
        Number(b.isSelected) - Number(a.isSelected) ||
        b.count - a.count ||
        a.tag.localeCompare(b.tag)
    );

    return {
      visibleTags: matches.slice(0, MAX_VISIBLE_TAGS),
      totalMatchingTags: matches.length,
    };
  }, [isOpen, allTags, selectedTags, tagCounts, normalizedQuery]);

  const hasKeywordHints = matchingTopicHints.length > 0 || matchingSubTopicHints.length > 0;

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={onClose}
      variant="bottom-sheet"
      ariaLabelledBy={titleId}
      initialFocusRef={inputRef}
      dataTestId="tag-search-bottom-sheet"
      panelClassName="w-full max-w-2xl mx-auto bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col max-h-[85dvh] overflow-hidden"
    >
      {/* Drag Handle Pill */}
      <div className="flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
        <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
      </div>

      {/* Header */}
      <div className="px-4 sm:px-5 pt-1 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-violet-100 dark:bg-violet-900/50 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
            <Tag className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-tight truncate"
            >
              Search Tags & Keywords
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Instant local search across PYQ tags, topics & sub-topics
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onClose();
          }}
          aria-label="Close tag search"
          className="min-w-[44px] min-h-[44px] -mr-1.5 inline-flex items-center justify-center rounded-full text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 touch-manipulation cursor-pointer transition-colors"
        >
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {/* Search Box */}
      <div className="px-4 sm:px-5 py-3 border-b border-slate-100 dark:border-slate-800 shrink-0 bg-slate-50/70 dark:bg-slate-950/40">
        <div className="relative flex items-center">
          <Search
            className="w-4 h-4 text-violet-500 dark:text-violet-400 absolute left-3.5 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor={searchInputId} className="sr-only">
            Search tags and keywords
          </label>
          <input
            ref={inputRef}
            id={searchInputId}
            name="tagSearchQuery"
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type tag or keyword (e.g. Article 21, Maurya, GDP)..."
            aria-label="Search tags and keywords"
            className="w-full min-h-[44px] pl-10 pr-12 py-2 rounded-xl border border-violet-200 dark:border-violet-800/80 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setDebouncedQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search text"
              className="absolute right-0.5 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 active:scale-95 touch-manipulation cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Results Area */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 py-3.5 space-y-4">
        {/* Pinned Selected Tags */}
        {selectedTags.length > 0 && (
          <section aria-label="Selected tags">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-violet-700 dark:text-violet-300">
                Selected Tags ({selectedTags.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onClearTags();
                }}
                className="min-h-[44px] min-w-[44px] px-2.5 text-xs font-bold text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 active:scale-95 touch-manipulation cursor-pointer rounded-lg"
              >
                Clear Tags
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {selectedTags.map((tag) => (
                <button
                  key={`pinned-${tag}`}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onToggleTag(tag);
                  }}
                  aria-pressed="true"
                  className="min-h-[44px] px-3 py-1.5 rounded-full text-xs font-bold bg-violet-600 text-white border border-violet-600 shadow-xs inline-flex items-center gap-1.5 active:scale-95 touch-manipulation cursor-pointer"
                >
                  <span>{tag}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-violet-500/50 tabular-nums">
                    {tagCounts[tag] || 0}
                  </span>
                  <X className="w-3.5 h-3.5 opacity-85" aria-hidden="true" />
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Topic & Sub-Topic Keyword Hints */}
        {hasKeywordHints && (
          <section
            aria-label="Topic and sub-topic keyword hints"
            className="p-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/35 border border-indigo-200/80 dark:border-indigo-800/60 space-y-2.5"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Matching Topics & Sub-Topics</span>
            </div>

            <div className="flex flex-wrap gap-2">
              {matchingTopicHints.map((hint) => (
                <button
                  key={`hint-topic-${hint.name}`}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onToggleTopic(hint.name);
                  }}
                  aria-pressed={hint.isSelected}
                  className={cn(
                    'min-h-[44px] px-3 py-1.5 rounded-full text-xs font-bold border inline-flex items-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer',
                    hint.isSelected
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white dark:bg-slate-900 text-indigo-800 dark:text-indigo-200 border-indigo-200 dark:border-indigo-700 hover:bg-indigo-100/60 dark:hover:bg-indigo-900/40'
                  )}
                >
                  <span className="text-[10px] uppercase opacity-75">Topic</span>
                  <span>{hint.name}</span>
                  <span
                    className={cn(
                      'text-[10px] px-1.5 py-0.5 rounded-full tabular-nums',
                      hint.isSelected
                        ? 'bg-indigo-500/40 text-white'
                        : 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300'
                    )}
                  >
                    {hint.count}
                  </span>
                </button>
              ))}

              {matchingSubTopicHints.map((hint) => (
                <button
                  key={`hint-subtopic-${hint.name}`}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onToggleSubTopic(hint.name);
                  }}
                  aria-pressed={hint.isSelected}
                  className={cn(
                    'min-h-[44px] px-3 py-1.5 rounded-full text-xs font-bold border inline-flex items-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer',
                    hint.isSelected
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white dark:bg-slate-900 text-indigo-800 dark:text-indigo-200 border-indigo-200 dark:border-indigo-700 hover:bg-indigo-100/60 dark:hover:bg-indigo-900/40'
                  )}
                >
                  <span className="text-[10px] uppercase opacity-75">Sub-Topic</span>
                  <span>{hint.name}</span>
                  <span
                    className={cn(
                      'text-[10px] px-1.5 py-0.5 rounded-full tabular-nums',
                      hint.isSelected
                        ? 'bg-indigo-500/40 text-white'
                        : 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300'
                    )}
                  >
                    {hint.count}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Matching Tags List */}
        <section aria-label="Available tags">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {normalizedQuery ? `Matching Tags (${totalMatchingTags})` : `Top Tags (${totalMatchingTags})`}
            </span>
            {totalMatchingTags > MAX_VISIBLE_TAGS && (
              <span className="text-[11px] text-slate-400 dark:text-slate-500">
                Showing {MAX_VISIBLE_TAGS} — type to narrow
              </span>
            )}
          </div>

          {visibleTags.length === 0 ? (
            <div className="py-8 px-4 text-center rounded-2xl border border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40">
              <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                No matching tags found
              </p>
              <p className="text-xs text-slate-400 mt-1">
                {normalizedQuery
                  ? `Try a shorter keyword or clear other active filters.`
                  : `No tags match the currently active filters.`}
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {visibleTags.map(({ tag, count, isSelected }) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onToggleTag(tag);
                  }}
                  aria-pressed={isSelected}
                  className={cn(
                    'min-h-[44px] px-3 py-1.5 rounded-full text-xs sm:text-sm font-semibold border inline-flex items-center gap-1.5 transition-all active:scale-95 touch-manipulation cursor-pointer',
                    isSelected
                      ? 'bg-violet-600 text-white border-violet-600 shadow-xs'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-violet-300 dark:hover:border-violet-600 hover:bg-violet-50/60 dark:hover:bg-violet-950/30'
                  )}
                >
                  {isSelected && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                  <span>{tag}</span>
                  <span
                    className={cn(
                      'text-[10px] px-1.5 py-0.5 rounded-full font-bold tabular-nums',
                      isSelected
                        ? 'bg-violet-500/40 text-white'
                        : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    )}
                  >
                    {count}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Footer */}
      <div className="px-4 sm:px-5 py-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onClose();
          }}
          className="w-full min-h-[48px] rounded-xl bg-violet-600 hover:bg-violet-700 active:scale-[0.98] text-white font-bold text-sm shadow-md shadow-violet-500/20 touch-manipulation cursor-pointer transition-all"
        >
          Done{selectedTags.length > 0 ? ` (${selectedTags.length} Tags Selected)` : ''}
        </button>
      </div>
    </NativeDialog>
  );
};
