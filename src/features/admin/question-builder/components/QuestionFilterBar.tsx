import React, { useState } from 'react';
import { CANONICAL_EXAM_PREFIX, FilterOptions, QuestionFilterParams } from '../types/questionBuilder.types';
import { CANONICAL_EXAMS, getCanonicalExamById } from '@/features/dashboard/constants/examRegistry';
import { ChevronDown, EyeOff, Image as ImageIcon, RefreshCw, SlidersHorizontal, X, AlertTriangle } from 'lucide-react';
import { SearchableFilterCombobox } from './SearchableFilterCombobox';
import { MultiSelectFacetPopover } from './MultiSelectFacetPopover';
import type { CascadingFilterCatalog, FacetOptionWithCount } from '../utils/questionBuilderFilterEngine';

interface Props {
    options: FilterOptions;
    params: QuestionFilterParams;
    onChange: (params: QuestionFilterParams) => void;
    isLoading: boolean;
    catalog?: CascadingFilterCatalog;
    isCollapsed?: boolean;
    onRefreshCatalog?: () => void;
    isSyncingCatalog?: boolean;
}

const SOURCE_OPTIONS: FacetOptionWithCount[] = [
    { value: 'EXPERT', label: 'Expert Curated', count: 0 },
    { value: 'PYQ', label: 'PYQ Archive', count: 0 },
];

const STATUS_OPTIONS: FacetOptionWithCount[] = [
    { value: 'ENRICHED', label: 'ENRICHED (Ready)', count: 0 },
    { value: 'PENDING', label: 'PENDING Enrichment', count: 0 },
    { value: 'REVIEW', label: 'Needs Review', count: 0 },
];

export const QuestionFilterBar: React.FC<Props> = ({
    options,
    params,
    onChange,
    isLoading,
    catalog,
    isCollapsed = false,
    onRefreshCatalog,
    isSyncingCatalog = false,
}) => {
    const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

    const handleChange = (key: keyof QuestionFilterParams, value: any) => {
        onChange({ ...params, [key]: value });
    };

    const removeFilter = (key: keyof QuestionFilterParams) => {
        onChange({ ...params, [key]: undefined });
    };

    const formatExamChipLabel = (examValue: string): string => {
        if (examValue.startsWith(CANONICAL_EXAM_PREFIX)) {
            const canonicalId = examValue.slice(CANONICAL_EXAM_PREFIX.length);
            const exam = getCanonicalExamById(canonicalId);
            return `Exam: ${exam ? `${exam.displayName} (All)` : canonicalId}`;
        }
        return `Exam: ${examValue}`;
    };

    const hasArrayValues = (arr?: string[]) => Array.isArray(arr) && arr.length > 0;

    const hasActiveFilters = Boolean(
        params.subject ||
        params.topic ||
        params.subTopic ||
        params.difficulty ||
        params.examName ||
        params.examYear ||
        params.examDateShift ||
        hasArrayValues(params.tags) ||
        hasArrayValues(params.questionTypes) ||
        hasArrayValues(params.questionSources) ||
        hasArrayValues(params.statuses) ||
        params.hasImage ||
        params.missingQualityOnly ||
        params.excludeSelected
    );

    const hasCatalog = Boolean(catalog && catalog.totalCatalogCount > 0);
    const activeCountMap = (items: FacetOptionWithCount[]): Record<string, number> => {
        const rec: Record<string, number> = {};
        for (const item of items) {
            if (item.count > 0) rec[item.value] = item.count;
        }
        return rec;
    };

    const effectiveSubjects = hasCatalog
        ? catalog!.subjectOptions.filter(o => o.count > 0 || o.value === params.subject).map(o => o.value)
        : options.subjects;
    const effectiveTopics = hasCatalog
        ? catalog!.topicOptions.filter(o => o.count > 0 || o.value === params.topic).map(o => o.value)
        : options.topics;
    const effectiveSubTopics = hasCatalog
        ? catalog!.subTopicOptions.filter(o => o.count > 0 || o.value === params.subTopic).map(o => o.value)
        : options.subTopics;
    const effectiveDifficulties = hasCatalog
        ? catalog!.difficultyOptions.filter(o => o.count > 0 || o.value === params.difficulty).map(o => o.value)
        : options.difficulties;
    const effectiveExams = hasCatalog
        ? catalog!.rawExamOptions.filter(o => o.count > 0 || o.value === params.examName).map(o => o.value)
        : options.examNames;
    const effectiveYears = hasCatalog
        ? catalog!.yearOptions
              .filter(o => o.count > 0 || Number(o.value) === params.examYear)
              .map(o => Number(o.value))
              .filter(Number.isFinite)
        : options.examYears;
    const effectiveDateShifts = hasCatalog
        ? catalog!.dateShiftOptions.filter(o => o.count > 0 || o.value === params.examDateShift).map(o => o.value)
        : options.examDateShifts;

    const subjectCounts = hasCatalog ? activeCountMap(catalog!.subjectOptions) : undefined;
    const topicCounts = hasCatalog ? activeCountMap(catalog!.topicOptions) : undefined;
    const subTopicCounts = hasCatalog ? activeCountMap(catalog!.subTopicOptions) : undefined;
    const difficultyCounts = hasCatalog ? activeCountMap(catalog!.difficultyOptions) : undefined;
    const examCounts = hasCatalog ? activeCountMap(catalog!.rawExamOptions) : undefined;
    const yearCounts = hasCatalog ? activeCountMap(catalog!.yearOptions) : undefined;
    const shiftCounts = hasCatalog ? activeCountMap(catalog!.dateShiftOptions) : undefined;

    return (
        <div className="flex flex-col border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
            {/* Active Filter Chips */}
            {hasActiveFilters && (
                <div className="flex flex-wrap items-center gap-2 px-4 pt-3 pb-1">
                    {params.subject && (
                        <span className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-full text-xs font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                            Subject: {params.subject}
                            <button
                                type="button"
                                aria-label="Remove Subject filter"
                                onClick={() => removeFilter('subject')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center -my-1.5 -mr-2 hover:text-indigo-900 dark:hover:text-indigo-100 rounded-full focus:outline-none focus:ring-2 focus:ring-indigo-500 active:scale-95 transition-transform"
                            >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                        </span>
                    )}
                    {params.topic && (
                        <span className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-full text-xs font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                            Topic: {params.topic}
                            <button
                                type="button"
                                aria-label="Remove Topic filter"
                                onClick={() => removeFilter('topic')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center -my-1.5 -mr-2 hover:text-indigo-900 dark:hover:text-indigo-100 rounded-full focus:outline-none focus:ring-2 focus:ring-indigo-500 active:scale-95 transition-transform"
                            >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                        </span>
                    )}
                    {params.subTopic && (
                        <span className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-full text-xs font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                            Sub-Topic: {params.subTopic}
                            <button
                                type="button"
                                aria-label="Remove Sub-Topic filter"
                                onClick={() => removeFilter('subTopic')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center -my-1.5 -mr-2 hover:text-indigo-900 dark:hover:text-indigo-100 rounded-full focus:outline-none focus:ring-2 focus:ring-indigo-500 active:scale-95 transition-transform"
                            >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                        </span>
                    )}
                    {params.difficulty && (
                        <span className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-full text-xs font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                            Diff: {params.difficulty}
                            <button
                                type="button"
                                aria-label="Remove Difficulty filter"
                                onClick={() => removeFilter('difficulty')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center -my-1.5 -mr-2 hover:text-indigo-900 dark:hover:text-indigo-100 rounded-full focus:outline-none focus:ring-2 focus:ring-indigo-500 active:scale-95 transition-transform"
                            >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                        </span>
                    )}
                    {params.examName && (
                        <span className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-full text-xs font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                            {formatExamChipLabel(params.examName)}
                            <button
                                type="button"
                                aria-label="Remove Exam filter"
                                onClick={() => removeFilter('examName')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center -my-1.5 -mr-2 hover:text-indigo-900 dark:hover:text-indigo-100 rounded-full focus:outline-none focus:ring-2 focus:ring-indigo-500 active:scale-95 transition-transform"
                            >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                        </span>
                    )}
                    {params.examYear && (
                        <span className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-full text-xs font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                            Year: {params.examYear}
                            <button
                                type="button"
                                aria-label="Remove Year filter"
                                onClick={() => removeFilter('examYear')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center -my-1.5 -mr-2 hover:text-indigo-900 dark:hover:text-indigo-100 rounded-full focus:outline-none focus:ring-2 focus:ring-indigo-500 active:scale-95 transition-transform"
                            >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                        </span>
                    )}
                    {params.examDateShift && (
                        <span className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-full text-xs font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                            Shift: {params.examDateShift}
                            <button
                                type="button"
                                aria-label="Remove Exam Date / Shift filter"
                                onClick={() => removeFilter('examDateShift')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center -my-1.5 -mr-2 hover:text-indigo-900 dark:hover:text-indigo-100 rounded-full focus:outline-none focus:ring-2 focus:ring-indigo-500 active:scale-95 transition-transform"
                            >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                        </span>
                    )}
                    {hasArrayValues(params.tags) && (
                        <span className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-full text-xs font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                            Tags: {params.tags!.join(', ')}
                            <button
                                type="button"
                                aria-label="Remove Tags filter"
                                onClick={() => removeFilter('tags')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center -my-1.5 -mr-2 hover:text-indigo-900 dark:hover:text-indigo-100 rounded-full focus:outline-none focus:ring-2 focus:ring-indigo-500 active:scale-95 transition-transform"
                            >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                        </span>
                    )}
                    {hasArrayValues(params.questionSources) && (
                        <span className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-full text-xs font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                            Source: {params.questionSources!.join(', ')}
                            <button
                                type="button"
                                aria-label="Remove Source filter"
                                onClick={() => removeFilter('questionSources')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center -my-1.5 -mr-2 hover:text-indigo-900 dark:hover:text-indigo-100 rounded-full focus:outline-none focus:ring-2 focus:ring-indigo-500 active:scale-95 transition-transform"
                            >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                        </span>
                    )}
                    {hasArrayValues(params.statuses) && (
                        <span className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-full text-xs font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                            Status: {params.statuses!.join(', ')}
                            <button
                                type="button"
                                aria-label="Remove Status filter"
                                onClick={() => removeFilter('statuses')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center -my-1.5 -mr-2 hover:text-indigo-900 dark:hover:text-indigo-100 rounded-full focus:outline-none focus:ring-2 focus:ring-indigo-500 active:scale-95 transition-transform"
                            >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                        </span>
                    )}
                    {hasArrayValues(params.questionTypes) && (
                        <span className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-full text-xs font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                            Type: {params.questionTypes!.join(', ')}
                            <button
                                type="button"
                                aria-label="Remove Question Type filter"
                                onClick={() => removeFilter('questionTypes')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center -my-1.5 -mr-2 hover:text-indigo-900 dark:hover:text-indigo-100 rounded-full focus:outline-none focus:ring-2 focus:ring-indigo-500 active:scale-95 transition-transform"
                            >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                        </span>
                    )}
                    {params.excludeSelected && (
                        <span className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">
                            Hide Added
                            <button
                                type="button"
                                aria-label="Show added questions"
                                onClick={() => removeFilter('excludeSelected')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center -my-1.5 -mr-2 rounded-full"
                            >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                        </span>
                    )}
                    {params.hasImage && (
                        <span className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-full text-xs font-medium bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200">
                            Has Diagram
                            <button
                                type="button"
                                aria-label="Remove Has Diagram filter"
                                onClick={() => removeFilter('hasImage')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center -my-1.5 -mr-2 rounded-full"
                            >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                        </span>
                    )}
                    {params.missingQualityOnly && (
                        <span className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1 rounded-full text-xs font-medium bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
                            Missing Exp/Ans
                            <button
                                type="button"
                                aria-label="Remove quality warning filter"
                                onClick={() => removeFilter('missingQualityOnly')}
                                className="min-w-[44px] min-h-[44px] flex items-center justify-center -my-1.5 -mr-2 rounded-full"
                            >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                        </span>
                    )}
                    <button
                        type="button"
                        onClick={() => onChange({ search: params.search })}
                        className="min-h-[44px] px-3 py-1 text-xs text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 font-medium transition-all active:scale-95 rounded-lg"
                    >
                        Clear All
                    </button>
                </div>
            )}

            {/* Filter Selectors */}
            {!isCollapsed && (
            <div className="space-y-2 p-3 sm:p-4 pt-2">
                <div className="flex flex-wrap gap-2">
                    <select
                        aria-label="Filter by Subject"
                        className="min-h-[44px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                        value={params.subject || ''}
                        onChange={e => handleChange('subject', e.target.value || undefined)}
                        disabled={isLoading}
                    >
                        <option value="">Subject</option>
                        {effectiveSubjects.map(subject => (
                            <option key={subject} value={subject}>
                                {subjectCounts?.[subject] ? `${subject} (${subjectCounts[subject]})` : subject}
                            </option>
                        ))}
                    </select>

                    <select
                        aria-label="Filter by Topic"
                        className="min-h-[44px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50 max-w-[220px]"
                        value={params.topic || ''}
                        onChange={e => handleChange('topic', e.target.value || undefined)}
                        disabled={isLoading}
                    >
                        <option value="">Topic</option>
                        {effectiveTopics.map(topic => (
                            <option key={topic} value={topic}>
                                {topicCounts?.[topic] ? `${topic} (${topicCounts[topic]})` : topic}
                            </option>
                        ))}
                    </select>

                    <SearchableFilterCombobox
                        label="Sub-Topic"
                        ariaLabel="Filter by Sub-Topic"
                        options={effectiveSubTopics}
                        counts={subTopicCounts}
                        value={params.subTopic}
                        onChange={val => handleChange('subTopic', val)}
                        disabled={isLoading}
                        placeholder="Search sub-topics..."
                    />

                    <select
                        aria-label="Filter by Difficulty"
                        className="min-h-[44px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                        value={params.difficulty || ''}
                        onChange={e => handleChange('difficulty', e.target.value || undefined)}
                        disabled={isLoading}
                    >
                        <option value="">Difficulty</option>
                        {effectiveDifficulties.map(diff => (
                            <option key={diff} value={diff}>
                                {difficultyCounts?.[diff] ? `${diff} (${difficultyCounts[diff]})` : diff}
                            </option>
                        ))}
                    </select>

                    <select
                        aria-label="Filter by Exam"
                        className="min-h-[44px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50 max-w-[230px]"
                        value={params.examName || ''}
                        onChange={e => handleChange('examName', e.target.value || undefined)}
                        disabled={isLoading}
                    >
                        <option value="">Exam</option>
                        <optgroup label="Canonical Exam Groups">
                            {CANONICAL_EXAMS.map(exam => {
                                const canonicalCount = catalog?.canonicalExamCounts?.[exam.id];
                                return (
                                    <option key={exam.id} value={`${CANONICAL_EXAM_PREFIX}${exam.id}`}>
                                        All {exam.displayName} (All Aliases){canonicalCount ? ` (${canonicalCount})` : ''}
                                    </option>
                                );
                            })}
                        </optgroup>
                        {effectiveExams.length > 0 && (
                            <optgroup label="Specific Exam Papers">
                                {effectiveExams.map(exam => (
                                    <option key={exam} value={exam}>
                                        {examCounts?.[exam] ? `${exam} (${examCounts[exam]})` : exam}
                                    </option>
                                ))}
                            </optgroup>
                        )}
                    </select>

                    <select
                        aria-label="Filter by Year"
                        className="min-h-[44px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                        value={params.examYear || ''}
                        onChange={e => handleChange('examYear', e.target.value ? parseInt(e.target.value, 10) : undefined)}
                        disabled={isLoading}
                    >
                        <option value="">Year</option>
                        {effectiveYears.map(year => (
                            <option key={year} value={year}>
                                {yearCounts?.[String(year)] ? `${year} (${yearCounts[String(year)]})` : year}
                            </option>
                        ))}
                    </select>

                    <SearchableFilterCombobox
                        label="Date / Shift"
                        ariaLabel="Filter by Exam Date / Shift"
                        options={effectiveDateShifts}
                        counts={shiftCounts}
                        value={params.examDateShift}
                        onChange={val => handleChange('examDateShift', val)}
                        disabled={isLoading}
                        placeholder="Search date or shift..."
                    />
                </div>

                {/* Quick Action Row: Advanced Filters Toggle + Boolean Toggles + Sync */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                        type="button"
                        onClick={() => setShowAdvancedFilters(v => !v)}
                        aria-expanded={showAdvancedFilters}
                        className={`min-h-[44px] px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                            showAdvancedFilters ||
                            hasArrayValues(params.tags) ||
                            hasArrayValues(params.questionTypes) ||
                            hasArrayValues(params.questionSources) ||
                            hasArrayValues(params.statuses)
                                ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-200'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                        }`}
                    >
                        <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Tags / Source / Type / Status</span>
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showAdvancedFilters ? 'rotate-180' : ''}`} aria-hidden="true" />
                    </button>

                    <button
                        type="button"
                        aria-pressed={Boolean(params.excludeSelected)}
                        onClick={() => handleChange('excludeSelected', params.excludeSelected ? undefined : true)}
                        className={`min-h-[44px] px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                            params.excludeSelected
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400 text-emerald-700 dark:text-emerald-200'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                    >
                        <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Hide Added</span>
                    </button>

                    <button
                        type="button"
                        aria-pressed={Boolean(params.hasImage)}
                        onClick={() => handleChange('hasImage', params.hasImage ? undefined : true)}
                        className={`min-h-[44px] px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                            params.hasImage
                                ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-400 text-sky-700 dark:text-sky-200'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                    >
                        <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Has Diagram</span>
                    </button>

                    <button
                        type="button"
                        aria-pressed={Boolean(params.missingQualityOnly)}
                        onClick={() => handleChange('missingQualityOnly', params.missingQualityOnly ? undefined : true)}
                        className={`min-h-[44px] px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                            params.missingQualityOnly
                                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-400 text-amber-800 dark:text-amber-200'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                    >
                        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Missing Exp/Ans</span>
                    </button>

                    {onRefreshCatalog && (
                        <button
                            type="button"
                            onClick={onRefreshCatalog}
                            disabled={isSyncingCatalog}
                            title="Refresh bank counts & metadata cache"
                            className="min-h-[44px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-indigo-600 inline-flex items-center gap-1.5 ml-auto disabled:opacity-50"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCatalog ? 'animate-spin' : ''}`} aria-hidden="true" />
                            <span>{hasCatalog ? `Sync (${catalog!.totalCatalogCount.toLocaleString()})` : 'Sync Bank'}</span>
                        </button>
                    )}
                </div>

                {showAdvancedFilters && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
                        <MultiSelectFacetPopover
                            label="Tags"
                            ariaLabel="Filter by Tags"
                            options={catalog?.tagOptions || []}
                            selectedValues={params.tags || []}
                            onChange={vals => handleChange('tags', vals.length > 0 ? vals : undefined)}
                            disabled={isLoading}
                            placeholder="Search tags..."
                        />
                        <MultiSelectFacetPopover
                            label="Question Types"
                            ariaLabel="Filter by Question Type"
                            options={catalog?.questionTypeOptions || []}
                            selectedValues={params.questionTypes || []}
                            onChange={vals => handleChange('questionTypes', vals.length > 0 ? vals : undefined)}
                            disabled={isLoading}
                            placeholder="Search types..."
                        />
                        <MultiSelectFacetPopover
                            label="Source"
                            ariaLabel="Filter by Source"
                            options={SOURCE_OPTIONS}
                            selectedValues={params.questionSources || []}
                            onChange={vals => handleChange('questionSources', vals.length > 0 ? vals : undefined)}
                            disabled={isLoading}
                            placeholder="Filter source..."
                        />
                        <MultiSelectFacetPopover
                            label="Status"
                            ariaLabel="Filter by Status"
                            options={STATUS_OPTIONS}
                            selectedValues={params.statuses || []}
                            onChange={vals => handleChange('statuses', vals.length > 0 ? vals : undefined)}
                            disabled={isLoading}
                            placeholder="Filter status..."
                        />
                    </div>
                )}
            </div>
            )}
        </div>
    );
};
