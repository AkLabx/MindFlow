import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { QuestionLightweight, QuestionFilterParams, FilterOptions, QuestionSortMode } from '../types/questionBuilder.types';
import {
    searchQuestions,
    fetchMatchingQuestionsSlice,
    fetchAllMatchingQuestions,
    fetchQuestionBilingualDetails,
    MAX_QUICK_PICK_QUESTIONS,
    type QuestionBilingualExtra,
    type QuestionTestUsageRef,
} from '../api/questionBuilderApi';
import { QuestionFilterBar } from './QuestionFilterBar';
import { QuestionResultCard } from './QuestionResultCard';
import {
    Search,
    Loader2,
    CheckSquare,
    AlertCircle,
    RotateCw,
    Sparkles,
    SlidersHorizontal,
    Maximize2,
    Minimize2,
    ListPlus,
} from 'lucide-react';
import { useInView } from 'react-intersection-observer';
import { InfoHintPopover } from '@/components/ui/InfoHintPopover';
import { useNotificationStore } from '@/stores/useNotificationStore';
import type { Question } from '@/types/models';
import { buildCascadingFilterCatalog } from '../utils/questionBuilderFilterEngine';

const DEFAULT_PAGE_LIMIT = 25;

interface Props {
    filterOptions: FilterOptions;
    selectedIds: string[];
    onSelectObj: (question: QuestionLightweight, checked: boolean) => void;
    onPreview: (id: string) => void;
    onAddMultiple: (questions: QuestionLightweight[]) => void;
    refreshKey?: number;
    catalogQuestions?: Question[];
    usageMap?: Record<string, QuestionTestUsageRef[]>;
    onRefreshCatalog?: () => void;
    isSyncingCatalog?: boolean;
    isFullscreen?: boolean;
    onToggleFullscreen?: () => void;
}

export const QuestionSearchPanel: React.FC<Props> = ({
    filterOptions,
    selectedIds,
    onSelectObj,
    onPreview,
    onAddMultiple,
    refreshKey = 0,
    catalogQuestions,
    usageMap,
    onRefreshCatalog,
    isSyncingCatalog = false,
    isFullscreen = false,
    onToggleFullscreen,
}) => {
    const [params, setParams] = useState<QuestionFilterParams>({ search: '' });
    const [questions, setQuestions] = useState<QuestionLightweight[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(0);
    const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_LIMIT);
    const [loading, setLoading] = useState(false);
    const [hasMore, setHasMore] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [quickPickDraft, setQuickPickDraft] = useState<string>('25');
    const [isQuickPicking, setIsQuickPicking] = useState(false);
    const [isSelectingAllMatching, setIsSelectingAllMatching] = useState(false);
    const [filtersCollapsed, setFiltersCollapsed] = useState(false);
    const [density, setDensity] = useState<'compact' | 'detailed'>('compact');
    const [languageView, setLanguageView] = useState<'en' | 'hi' | 'bilingual'>('en');
    const [bilingualMap, setBilingualMap] = useState<Record<string, QuestionBilingualExtra>>({});
    const [focusedIndex, setFocusedIndex] = useState<number>(-1);

    const requestSeqRef = useRef(0);
    const hasLoadedInitialRef = useRef(false);
    const isFetchingPageRef = useRef(false);

    // Left-panel specific multi-selection
    const [leftSelectedIds, setLeftSelectedIds] = useState<Set<string>>(new Set());

    // O(1) lookup set for selected question IDs
    const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds]);

    const effectiveParams = useMemo<QuestionFilterParams>(() => {
        if (params.excludeSelected && selectedIds.length > 0) {
            return { ...params, excludeIds: selectedIds };
        }
        return params;
    }, [params, selectedIds]);

    const cascadingCatalog = useMemo(
        () => buildCascadingFilterCatalog(catalogQuestions || [], params, filterOptions, selectedIdSet),
        [catalogQuestions, params, filterOptions, selectedIdSet]
    );

    const activeFilterCount = useMemo(() => {
        let c = 0;
        if (params.subject) c += 1;
        if (params.topic) c += 1;
        if (params.subTopic) c += 1;
        if (params.difficulty) c += 1;
        if (params.examName) c += 1;
        if (params.examYear) c += 1;
        if (params.examDateShift) c += 1;
        if (params.tags?.length) c += 1;
        if (params.questionTypes?.length) c += 1;
        if (params.questionSources?.length) c += 1;
        if (params.statuses?.length) c += 1;
        if (params.hasImage) c += 1;
        if (params.missingQualityOnly) c += 1;
        if (params.excludeSelected) c += 1;
        return c;
    }, [params]);

    // Intersection observer for infinite scroll
    const { ref, inView } = useInView({
        threshold: 0,
        rootMargin: '400px 0px',
    });

    const loadQuestions = useCallback(async (currentPage: number, currentParams: QuestionFilterParams, append: boolean = false) => {
        const seq = ++requestSeqRef.current;
        isFetchingPageRef.current = true;
        if (!append) {
            hasLoadedInitialRef.current = false;
        }
        setLoading(true);
        setError(null);
        try {
            const res = await searchQuestions(currentParams, currentPage, pageSize);
            if (seq !== requestSeqRef.current) return;

            if (append) {
                setQuestions(prev => {
                    const existingIds = new Set(prev.map(q => q.id));
                    const newQs = res.data.filter(q => !existingIds.has(q.id));
                    return [...prev, ...newQs];
                });
            } else {
                setQuestions(res.data);
                setFocusedIndex(-1);
            }
            hasLoadedInitialRef.current = true;
            setTotal(res.total);
            setHasMore((currentPage + 1) * pageSize < res.total);
        } catch (err: any) {
            if (seq !== requestSeqRef.current) return;
            console.error('Failed to load questions', err);
            setError(err?.message || 'Failed to load questions. Please check your connection and try again.');
        } finally {
            if (seq === requestSeqRef.current) {
                isFetchingPageRef.current = false;
                setLoading(false);
            }
        }
    }, [pageSize]);

    // Keyboard shortcuts: Ctrl/Cmd+F -> search, J/K -> move focus, Space -> toggle select, V -> preview
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            const activeElement = document.activeElement;
            const tag = activeElement?.tagName;
            const isInputFocused =
                tag === 'INPUT' ||
                tag === 'TEXTAREA' ||
                tag === 'SELECT' ||
                (activeElement as HTMLElement | null)?.isContentEditable === true;

            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
                if (!isInputFocused) {
                    e.preventDefault();
                    document.getElementById('question-search-input')?.focus();
                }
                return;
            }

            if (isInputFocused || questions.length === 0) return;

            const lowerKey = e.key.toLowerCase();
            if (lowerKey === 'j' || e.key === 'ArrowDown') {
                e.preventDefault();
                setFocusedIndex(prev => (prev < 0 ? 0 : Math.min(questions.length - 1, prev + 1)));
            } else if (lowerKey === 'k' || e.key === 'ArrowUp') {
                e.preventDefault();
                setFocusedIndex(prev => (prev <= 0 ? 0 : prev - 1));
            } else if ((e.key === ' ' || lowerKey === 'x') && focusedIndex >= 0 && questions[focusedIndex]) {
                e.preventDefault();
                const q = questions[focusedIndex];
                onSelectObj(q, !selectedIdSet.has(q.id));
            } else if (lowerKey === 'v' && focusedIndex >= 0 && questions[focusedIndex]) {
                e.preventDefault();
                onPreview(questions[focusedIndex].id);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [questions, focusedIndex, selectedIdSet, onSelectObj, onPreview]);

    // Debounced search (no-op when unchanged to prevent initial double-fetch)
    useEffect(() => {
        const timer = setTimeout(() => {
            setParams(prev => ((prev.search ?? '') === searchTerm ? prev : { ...prev, search: searchTerm }));
        }, 300);
        return () => clearTimeout(timer);
    }, [searchTerm]);

    // Reload when effectiveParams or refreshKey or pageSize change
    useEffect(() => {
        setPage(0);
        loadQuestions(0, effectiveParams, false);
    }, [effectiveParams, loadQuestions, refreshKey]);

    // Load more when scrolling safely after initial page-0 resolution
    useEffect(() => {
        if (
            hasLoadedInitialRef.current &&
            !isFetchingPageRef.current &&
            inView &&
            hasMore &&
            !loading &&
            !error
        ) {
            const nextPage = page + 1;
            setPage(nextPage);
            loadQuestions(nextPage, effectiveParams, true);
        }
    }, [inView, hasMore, loading, error, page, effectiveParams, loadQuestions]);

    // Lazy bilingual details hydration only when Admin switches to Hindi/Bilingual view
    useEffect(() => {
        if (languageView === 'en' || questions.length === 0) return;
        const missingIds = questions
            .map(q => q.id)
            .filter(id => !bilingualMap[id]);
        if (missingIds.length === 0) return;

        let cancelled = false;
        fetchQuestionBilingualDetails(missingIds)
            .then(extras => {
                if (!cancelled && Object.keys(extras).length > 0) {
                    setBilingualMap(prev => ({ ...prev, ...extras }));
                }
            })
            .catch(() => {
                // Non-fatal fallback to English stems
            });
        return () => {
            cancelled = true;
        };
    }, [languageView, questions, bilingualMap]);

    const handleLoadMoreClick = useCallback(() => {
        if (loading || !hasMore || isFetchingPageRef.current) return;
        const nextPage = page + 1;
        setPage(nextPage);
        loadQuestions(nextPage, effectiveParams, true);
    }, [loading, hasMore, page, effectiveParams, loadQuestions]);

    const handleSelectAllMatching = useCallback(async () => {
        if (isSelectingAllMatching || total === 0) return;
        const remainingCapacity = MAX_QUICK_PICK_QUESTIONS - selectedIdSet.size;
        if (remainingCapacity <= 0) {
            useNotificationStore.getState().showToast({
                variant: 'info',
                title: 'Selection Limit Reached',
                message: `This test already has the maximum ${MAX_QUICK_PICK_QUESTIONS} questions.`,
            });
            return;
        }

        setIsSelectingAllMatching(true);
        try {
            const cap = Math.min(total, MAX_QUICK_PICK_QUESTIONS);
            const res = await fetchAllMatchingQuestions(effectiveParams, cap);
            const candidates = res.data.filter(q => !selectedIdSet.has(q.id));
            const toAdd = candidates.slice(0, remainingCapacity);

            if (toAdd.length === 0) {
                useNotificationStore.getState().showToast({
                    variant: 'info',
                    title: 'All Matching Questions Already Added',
                    message: 'Every question matching the active filters is already in your Selected list.',
                });
                return;
            }

            onAddMultiple(toAdd);
            const truncatedNote =
                candidates.length > toAdd.length || res.truncated
                    ? ` (capped at ${MAX_QUICK_PICK_QUESTIONS} max per test)`
                    : '';
            useNotificationStore.getState().showToast({
                variant: 'success',
                title: 'All Matching Questions Added',
                message: `Added ${toAdd.length} matching question(s)${truncatedNote}.`,
            });
        } catch (err: any) {
            console.error('Select all matching failed', err);
            useNotificationStore.getState().showToast({
                variant: 'error',
                title: 'Bulk Fetch Failed',
                message: err?.message || 'Could not fetch all matching questions.',
            });
        } finally {
            setIsSelectingAllMatching(false);
        }
    }, [isSelectingAllMatching, total, selectedIdSet, effectiveParams, onAddMultiple]);

    const handleToggleLeftSelect = useCallback((id: string, checked: boolean) => {
        setLeftSelectedIds(prev => {
            const newSet = new Set(prev);
            if (checked) {
                newSet.add(id);
            } else {
                newSet.delete(id);
            }
            return newSet;
        });
    }, []);

    const handleSelectAllVisible = useCallback(() => {
        setLeftSelectedIds(prev => {
            const newSet = new Set(prev);
            questions.forEach(q => {
                if (!selectedIdSet.has(q.id)) {
                    newSet.add(q.id);
                }
            });
            return newSet;
        });
    }, [questions, selectedIdSet]);

    const handleClearLeftSelection = useCallback(() => {
        setLeftSelectedIds(new Set());
    }, []);

    const handleAddSelected = useCallback(() => {
        const questionsToAdd = questions.filter(q => leftSelectedIds.has(q.id));
        if (questionsToAdd.length > 0) {
            onAddMultiple(questionsToAdd);
            setLeftSelectedIds(new Set());
        }
    }, [questions, leftSelectedIds, onAddMultiple]);

    const parsedQuickPickCount = useMemo(() => {
        const parsed = Number.parseInt(quickPickDraft, 10);
        if (!Number.isFinite(parsed) || parsed < 1) return 25;
        return Math.min(MAX_QUICK_PICK_QUESTIONS, parsed);
    }, [quickPickDraft]);

    const handleQuickPick = useCallback(async () => {
        if (isQuickPicking) return;
        const targetCount = parsedQuickPickCount;
        setQuickPickDraft(String(targetCount));
        setIsQuickPicking(true);
        try {
            const fetchLimit = Math.min(
                MAX_QUICK_PICK_QUESTIONS,
                targetCount + selectedIdSet.size
            );
            const candidates = await fetchMatchingQuestionsSlice(effectiveParams, fetchLimit);
            const picked = candidates
                .filter(q => !selectedIdSet.has(q.id))
                .slice(0, targetCount);

            if (picked.length === 0) {
                useNotificationStore.getState().showToast({
                    variant: 'info',
                    title: 'No Additional Questions',
                    message: 'All matching questions are already selected or none matched your current filters.',
                });
                return;
            }

            onAddMultiple(picked);
        } catch (err: any) {
            console.error('Quick pick failed', err);
            useNotificationStore.getState().showToast({
                variant: 'error',
                title: 'Quick Pick Failed',
                message: err?.message || 'Could not pick matching questions. Please try again.',
            });
        } finally {
            setIsQuickPicking(false);
        }
    }, [isQuickPicking, parsedQuickPickCount, effectiveParams, selectedIdSet, onAddMultiple]);

    return (
        <div className="flex flex-col h-full bg-white dark:bg-slate-900">
            {/* Search & Workbench Command Header */}
            <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-700 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden="true" />
                        <input
                            id="question-search-input"
                            type="text"
                            aria-label="Search questions by text, ID, subject, or topic"
                            placeholder="Search by text, ID (e.g. HIS1042, CUR1338)..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full min-h-[44px] pl-9 pr-14 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm text-slate-900 dark:text-white transition-all"
                        />
                        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 hidden xl:flex gap-1">
                            <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded text-slate-400">Ctrl</kbd>
                            <kbd className="px-1.5 py-0.5 text-[10px] font-mono bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded text-slate-400">F</kbd>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => setFiltersCollapsed(v => !v)}
                            aria-expanded={!filtersCollapsed}
                            data-testid="toggle-builder-filters-btn"
                            className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-95 ${
                                !filtersCollapsed || activeFilterCount > 0
                                    ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-200'
                                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                            }`}
                        >
                            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{filtersCollapsed ? 'Filters' : 'Hide Filters'}</span>
                            {activeFilterCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-indigo-600 text-white font-bold">
                                    {activeFilterCount}
                                </span>
                            )}
                        </button>

                        <div role="group" aria-label="Card view density" className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800 p-0.5">
                            <button
                                type="button"
                                aria-pressed={density === 'compact'}
                                onClick={() => setDensity('compact')}
                                className={`min-h-[44px] px-2.5 rounded-lg text-[11px] font-bold transition-colors ${
                                    density === 'compact'
                                        ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-300 shadow-xs'
                                        : 'text-slate-500 dark:text-slate-400'
                                }`}
                            >
                                Compact
                            </button>
                            <button
                                type="button"
                                aria-pressed={density === 'detailed'}
                                onClick={() => setDensity('detailed')}
                                className={`min-h-[44px] px-2.5 rounded-lg text-[11px] font-bold transition-colors ${
                                    density === 'detailed'
                                        ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-300 shadow-xs'
                                        : 'text-slate-500 dark:text-slate-400'
                                }`}
                            >
                                Detailed
                            </button>
                        </div>

                        <div role="group" aria-label="Question language preview" className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800 p-0.5">
                            {(['en', 'hi', 'bilingual'] as const).map(lang => (
                                <button
                                    key={lang}
                                    type="button"
                                    aria-pressed={languageView === lang}
                                    onClick={() => setLanguageView(lang)}
                                    className={`min-h-[44px] min-w-[44px] sm:min-w-[36px] px-2 rounded-lg text-[11px] font-bold uppercase transition-colors ${
                                        languageView === lang
                                            ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-300 shadow-xs'
                                            : 'text-slate-500 dark:text-slate-400'
                                    }`}
                                >
                                    {lang === 'bilingual' ? 'Bi' : lang.toUpperCase()}
                                </button>
                            ))}
                        </div>

                        {onToggleFullscreen && (
                            <button
                                type="button"
                                onClick={onToggleFullscreen}
                                aria-pressed={isFullscreen}
                                aria-label={isFullscreen ? 'Exit Fullscreen' : 'Expand Fullscreen'}
                                title={isFullscreen ? 'Exit Fullscreen (Esc)' : 'Expand Fullscreen Workbench'}
                                data-testid="toggle-builder-fullscreen-btn"
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600 transition-all active:scale-95"
                            >
                                {isFullscreen ? (
                                    <Minimize2 className="w-4 h-4" aria-hidden="true" />
                                ) : (
                                    <Maximize2 className="w-4 h-4" aria-hidden="true" />
                                )}
                            </button>
                        )}
                    </div>
                </div>
            </div>

            <QuestionFilterBar
                options={filterOptions}
                params={params}
                onChange={setParams}
                isLoading={loading && page === 0}
                catalog={cascadingCatalog}
                isCollapsed={filtersCollapsed}
                onRefreshCatalog={onRefreshCatalog}
                isSyncingCatalog={isSyncingCatalog}
            />

            {/* Quick Pick (1-300) Row */}
            <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-700 bg-indigo-50/50 dark:bg-indigo-950/20 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
                    <span>Quick Pick (1–{MAX_QUICK_PICK_QUESTIONS})</span>
                    <InfoHintPopover
                        title="Quick Pick (1–300)"
                        purpose="Automatically selects up to N unselected questions from your current search and filter criteria and adds them to this mock test."
                        example="Filter by Subject or Exam Name, type 67 or 150, then tap Pick 67."
                        align="start"
                    />
                </div>
                <div className="flex items-center gap-2">
                    <input
                        type="number"
                        min={1}
                        max={MAX_QUICK_PICK_QUESTIONS}
                        inputMode="numeric"
                        aria-label="Quick pick question count"
                        value={quickPickDraft}
                        onChange={(e) => setQuickPickDraft(e.target.value)}
                        onBlur={() => setQuickPickDraft(String(parsedQuickPickCount))}
                        className="w-20 min-h-[44px] px-2.5 py-1.5 text-xs font-bold text-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 tabular-nums"
                    />
                    <button
                        type="button"
                        onClick={handleQuickPick}
                        disabled={isQuickPicking || total === 0}
                        className="min-h-[44px] px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-all active:scale-95 touch-manipulation scroll-mb-28"
                    >
                        {isQuickPicking ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>Pick {parsedQuickPickCount}</span>
                    </button>
                </div>
            </div>

            <div className="flex-1 overflow-y-auto min-h-0 relative">
                <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/90 flex flex-wrap justify-between items-center gap-2 px-3 sm:px-4 sticky top-0 z-10 backdrop-blur-md">
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={handleSelectAllVisible}
                            className="min-h-[44px] px-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 uppercase tracking-wider flex items-center gap-1.5 transition-all active:scale-95 touch-manipulation scroll-mb-28 rounded-lg"
                        >
                            <CheckSquare className="w-3.5 h-3.5" aria-hidden="true" />
                            Select Visible
                        </button>
                        {total > 0 && (
                            <>
                                <span className="text-slate-300 dark:text-slate-600">|</span>
                                <button
                                    type="button"
                                    disabled={isSelectingAllMatching || loading}
                                    onClick={handleSelectAllMatching}
                                    data-testid="select-all-matching-btn"
                                    className="min-h-[44px] px-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 inline-flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-50"
                                >
                                    {isSelectingAllMatching ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                    ) : (
                                        <ListPlus className="w-3.5 h-3.5" aria-hidden="true" />
                                    )}
                                    <span>Select All Matching ({total})</span>
                                </button>
                            </>
                        )}
                        <span className="text-slate-300 dark:text-slate-600">|</span>
                        <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                            Results ({total})
                        </span>
                    </div>
                    <div className="flex items-center gap-2">
                        <select
                            aria-label="Sort question bank results"
                            data-testid="search-sort-mode-select"
                            value={params.sortBy ?? 'newest'}
                            onChange={e =>
                                setParams(prev => ({
                                    ...prev,
                                    sortBy: (e.target.value as QuestionSortMode) || 'newest',
                                }))
                            }
                            className="min-h-[44px] px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                        >
                            <option value="newest">Sort: Newest</option>
                            <option value="paper_order">Sort: Paper Q# (1→N)</option>
                            <option value="oldest">Sort: Upload Order</option>
                            <option value="v1_id">Sort: v1_id (Natural)</option>
                        </select>
                        <select
                            aria-label="Results per page"
                            value={pageSize}
                            onChange={e => setPageSize(Number(e.target.value) || 25)}
                            className="min-h-[44px] px-2 py-1 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                        >
                            <option value={25}>25 / page</option>
                            <option value={50}>50 / page</option>
                            <option value={100}>100 / page</option>
                        </select>
                        {loading && page === 0 && (
                            <Loader2 className="w-4 h-4 animate-spin text-slate-400" aria-label="Loading questions" />
                        )}
                    </div>
                </div>

                {error && (
                    <div
                        role="alert"
                        className="m-4 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800/60 flex items-center justify-between gap-3 text-sm text-red-700 dark:text-red-300"
                    >
                        <div className="flex items-center gap-2 min-w-0">
                            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span className="truncate">{error}</span>
                        </div>
                        <button
                            type="button"
                            onClick={() => loadQuestions(page, effectiveParams, page > 0)}
                            className="min-h-[44px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-red-200 dark:border-red-700 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40 flex items-center gap-1.5 shrink-0 transition-all active:scale-95 touch-manipulation scroll-mb-28"
                        >
                            <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                            Retry
                        </button>
                    </div>
                )}

                <div className="flex flex-col pb-16">
                    {questions.map((q, idx) => (
                        <QuestionResultCard
                            key={q.id}
                            question={q}
                            isSelected={selectedIdSet.has(q.id)}
                            isLeftSelected={leftSelectedIds.has(q.id)}
                            onToggleSelect={(_id, checked) => {
                                // Direct add for the right panel check
                                onSelectObj(q, checked);
                            }}
                            onToggleLeftSelect={handleToggleLeftSelect}
                            onPreview={onPreview}
                            density={density}
                            languageView={languageView}
                            usageRefs={usageMap?.[q.id]}
                            bilingualExtra={bilingualMap[q.id]}
                            isKeyboardFocused={idx === focusedIndex}
                        />
                    ))}

                    {/* Intersection Observer Target + Manual Load More */}
                    <div ref={ref} className="flex flex-col items-center justify-center py-4 gap-2">
                        {loading && page > 0 && <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />}
                        {!loading && hasMore && (
                            <button
                                type="button"
                                onClick={handleLoadMoreClick}
                                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold text-indigo-600 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition-all active:scale-95"
                            >
                                Load More ({questions.length} / {total})
                            </button>
                        )}
                    </div>

                    {!loading && !error && questions.length === 0 && (
                        <div className="p-12 text-center text-slate-500">
                            <p className="text-sm">No questions found matching your criteria.</p>
                        </div>
                    )}
                </div>
            </div>

            {/* Sticky Action Bar for Left Panel Multi-Selection */}
            {leftSelectedIds.size > 0 && (
                <div className="absolute bottom-0 left-0 w-full bg-indigo-600 text-white px-4 py-2 flex justify-between items-center shadow-lg animate-in slide-in-from-bottom-2">
                    <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">{leftSelectedIds.size} selected</span>
                        <button
                            type="button"
                            onClick={handleClearLeftSelection}
                            className="min-h-[44px] px-3 text-xs text-indigo-100 hover:text-white transition-all active:scale-95 touch-manipulation scroll-mb-28 rounded-lg"
                        >
                            Clear
                        </button>
                    </div>
                    <button
                        type="button"
                        onClick={handleAddSelected}
                        className="min-h-[44px] bg-white text-indigo-600 px-4 py-1.5 rounded-lg text-sm font-bold shadow-sm hover:bg-indigo-50 transition-all active:scale-95 touch-manipulation scroll-mb-28"
                    >
                        Add Selected
                    </button>
                </div>
            )}
        </div>
    );
};
