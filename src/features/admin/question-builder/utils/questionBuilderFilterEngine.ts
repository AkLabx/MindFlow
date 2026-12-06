import { resolveCanonicalExamNames } from '@/features/dashboard/constants/examRegistry';
import type { Question } from '@/types/models';
import { db } from '@/lib/db';
import { fetchQuestionMetadata } from '@/features/quiz/services/questionService';
import type { FilterOptions, QuestionFilterParams } from '../types/questionBuilder.types';

export interface FacetOptionWithCount {
    value: string;
    label?: string;
    count: number;
    disabled?: boolean;
}

export interface CascadingFilterCatalog {
    totalCatalogCount: number;
    instantFilteredCount: number;
    canonicalExamCounts: Record<string, number>;
    rawExamOptions: FacetOptionWithCount[];
    yearOptions: FacetOptionWithCount[];
    dateShiftOptions: FacetOptionWithCount[];
    subjectOptions: FacetOptionWithCount[];
    topicOptions: FacetOptionWithCount[];
    subTopicOptions: FacetOptionWithCount[];
    difficultyOptions: FacetOptionWithCount[];
    tagOptions: FacetOptionWithCount[];
    questionTypeOptions: FacetOptionWithCount[];
}

export const yieldToMainThread = async (): Promise<void> => {
    const navScheduler = (globalThis as any)?.scheduler;
    if (navScheduler && typeof navScheduler.yield === 'function') {
        await navScheduler.yield();
        return;
    }
    await Promise.resolve();
};

export const stripHtmlPlainText = (raw: unknown, maxLength?: number): string => {
    if (typeof raw !== 'string') return '';
    const text = raw
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/\s+/g, ' ')
        .trim();

    if (!maxLength || text.length <= maxLength) return text;
    return `${text.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
};

export const extractOptionLabelText = (opt: unknown): string => {
    if (typeof opt === 'string') return stripHtmlPlainText(opt);
    if (opt && typeof opt === 'object') {
        const obj = opt as Record<string, unknown>;
        return stripHtmlPlainText(obj.text ?? obj.label ?? obj.value ?? obj.option ?? '');
    }
    return '';
};

export const resolveCorrectOptionIndex = (options: unknown, correct: unknown): number => {
    if (!Array.isArray(options) || options.length === 0) return -1;
    const rawCorrect = String(correct ?? '').trim();
    if (!rawCorrect) return -1;

    const upper = rawCorrect.toUpperCase();
    const letterIdx = ['A', 'B', 'C', 'D', 'E'].indexOf(upper);
    if (letterIdx >= 0 && letterIdx < options.length) return letterIdx;

    if (/^\d+$/.test(rawCorrect)) {
        const num = Number(rawCorrect);
        if (num >= 0 && num < options.length) return num;
        if (num >= 1 && num <= options.length) return num - 1;
    }

    const normalizedCorrect = stripHtmlPlainText(rawCorrect).toLowerCase();
    return options.findIndex(
        opt => extractOptionLabelText(opt).toLowerCase() === normalizedCorrect
    );
};

interface NormalizedCatalogQuestion {
    id: string;
    examName: string;
    examYear: string;
    examDateShift: string;
    subject: string;
    topic: string;
    subTopic: string;
    difficulty: string;
    questionType: string;
    tags: string[];
}

const normalizeCatalogQuestion = (q: Question): NormalizedCatalogQuestion => ({
    id: String(q.id),
    examName: String(q.examName ?? q.sourceInfo?.examName ?? '').trim(),
    examYear: (() => {
        const raw = q.examYear ?? q.sourceInfo?.examYear;
        const num = Number(raw);
        return Number.isFinite(num) && num > 0 ? String(Math.trunc(num)) : '';
    })(),
    examDateShift: String(q.examDateShift ?? q.sourceInfo?.examDateShift ?? '').trim(),
    subject: String(q.subject ?? q.classification?.subject ?? '').trim(),
    topic: String(q.topic ?? q.classification?.topic ?? '').trim(),
    subTopic: String(q.subTopic ?? q.classification?.subTopic ?? '').trim(),
    difficulty: String((q as any).difficulty ?? q.properties?.difficulty ?? '').trim(),
    questionType: String((q as any).questionType ?? q.properties?.questionType ?? '').trim(),
    tags: Array.isArray(q.tags)
        ? q.tags.map(t => String(t ?? '').trim()).filter(Boolean)
        : [],
});

const mergeSingleAndArray = (single?: string, arr?: string[]): string[] => {
    const out: string[] = [];
    if (Array.isArray(arr)) {
        for (const item of arr) {
            const trimmed = String(item ?? '').trim();
            if (trimmed && !out.includes(trimmed)) out.push(trimmed);
        }
    }
    if (single && single.trim()) {
        const trimmed = single.trim();
        if (!out.includes(trimmed)) out.push(trimmed);
    }
    return out;
};

const mergeYearFilters = (single?: number, arr?: number[]): string[] => {
    const out: string[] = [];
    if (Array.isArray(arr)) {
        for (const y of arr) {
            if (Number.isFinite(y) && y > 0) {
                const s = String(Math.trunc(y));
                if (!out.includes(s)) out.push(s);
            }
        }
    }
    if (typeof single === 'number' && Number.isFinite(single) && single > 0) {
        const s = String(Math.trunc(single));
        if (!out.includes(s)) out.push(s);
    }
    return out;
};

type FacetKey =
    | 'exam'
    | 'year'
    | 'shift'
    | 'subject'
    | 'topic'
    | 'subTopic'
    | 'difficulty'
    | 'tags'
    | 'questionType';

const expandSelectedExamNames = (
    selectedExams: string[],
    allRawExams: string[]
): Set<string> => {
    const resolved = new Set<string>();
    for (const exam of selectedExams) {
        if (exam.startsWith('canonical:')) {
            const canonicalId = exam.slice('canonical:'.length);
            for (const match of resolveCanonicalExamNames(canonicalId, allRawExams)) {
                resolved.add(match);
            }
        } else {
            resolved.add(exam);
        }
    }
    return resolved;
};

const matchesCatalogQuestion = (
    item: NormalizedCatalogQuestion,
    selected: {
        examResolvedSet: Set<string>;
        hasExamFilter: boolean;
        years: Set<string>;
        shifts: Set<string>;
        subjects: Set<string>;
        topics: Set<string>;
        subTopics: Set<string>;
        difficulties: Set<string>;
        tags: Set<string>;
        questionTypes: Set<string>;
    },
    omitFacet?: FacetKey
): boolean => {
    if (omitFacet !== 'exam' && selected.hasExamFilter) {
        if (!item.examName || !selected.examResolvedSet.has(item.examName)) return false;
    }
    if (omitFacet !== 'year' && selected.years.size > 0) {
        if (!item.examYear || !selected.years.has(item.examYear)) return false;
    }
    if (omitFacet !== 'shift' && selected.shifts.size > 0) {
        if (!item.examDateShift || !selected.shifts.has(item.examDateShift)) return false;
    }
    if (omitFacet !== 'subject' && selected.subjects.size > 0) {
        if (!item.subject || !selected.subjects.has(item.subject)) return false;
    }
    if (omitFacet !== 'topic' && selected.topics.size > 0) {
        if (!item.topic || !selected.topics.has(item.topic)) return false;
    }
    if (omitFacet !== 'subTopic' && selected.subTopics.size > 0) {
        if (!item.subTopic || !selected.subTopics.has(item.subTopic)) return false;
    }
    if (omitFacet !== 'difficulty' && selected.difficulties.size > 0) {
        if (!item.difficulty || !selected.difficulties.has(item.difficulty)) return false;
    }
    if (omitFacet !== 'questionType' && selected.questionTypes.size > 0) {
        if (!item.questionType || !selected.questionTypes.has(item.questionType)) return false;
    }
    if (omitFacet !== 'tags' && selected.tags.size > 0) {
        if (!item.tags.some(t => selected.tags.has(t))) return false;
    }
    return true;
};

export const CANONICAL_EXAM_IDS = ['bpsc', 'ssc', 'upsc', 'railway', 'banking', 'state_psc', 'teaching'];

export const buildCascadingFilterCatalog = (
    catalogQuestions: Question[],
    params: QuestionFilterParams,
    fallbackOptions: FilterOptions,
    excludedIds?: Set<string>
): CascadingFilterCatalog => {
    const excludeAdded = Boolean(params.excludeSelected && excludedIds && excludedIds.size > 0);
    const normalized = (catalogQuestions || [])
        .map(normalizeCatalogQuestion)
        .filter(q => !excludeAdded || !excludedIds!.has(q.id));

    const allRawExamsSet = new Set<string>(fallbackOptions.examNames || []);
    for (const q of normalized) {
        if (q.examName) allRawExamsSet.add(q.examName);
    }
    const allRawExams = Array.from(allRawExamsSet).sort((a, b) => a.localeCompare(b));

    const examSelections = mergeSingleAndArray(params.examName, params.examNames);
    const yearSelections = mergeYearFilters(params.examYear, params.examYears);
    const shiftSelections = mergeSingleAndArray(params.examDateShift, params.examDateShifts);
    const subjectSelections = mergeSingleAndArray(params.subject, params.subjects);
    const topicSelections = mergeSingleAndArray(params.topic, params.topics);
    const subTopicSelections = mergeSingleAndArray(params.subTopic, params.subTopics);
    const difficultySelections = mergeSingleAndArray(params.difficulty, params.difficulties);
    const tagSelections = mergeSingleAndArray(undefined, params.tags);
    const qTypeSelections = mergeSingleAndArray(params.questionType, params.questionTypes);

    const selected = {
        examResolvedSet: expandSelectedExamNames(examSelections, allRawExams),
        hasExamFilter: examSelections.length > 0,
        years: new Set(yearSelections),
        shifts: new Set(shiftSelections),
        subjects: new Set(subjectSelections),
        topics: new Set(topicSelections),
        subTopics: new Set(subTopicSelections),
        difficulties: new Set(difficultySelections),
        tags: new Set(tagSelections),
        questionTypes: new Set(qTypeSelections),
    };

    if (normalized.length === 0) {
        const mapSimple = (vals: string[]): FacetOptionWithCount[] =>
            vals.map(v => ({ value: v, count: 0 }));
        return {
            totalCatalogCount: 0,
            instantFilteredCount: 0,
            canonicalExamCounts: {},
            rawExamOptions: mapSimple(fallbackOptions.examNames),
            yearOptions: (fallbackOptions.examYears || []).map(y => ({
                value: String(y),
                count: 0,
            })),
            dateShiftOptions: mapSimple(fallbackOptions.examDateShifts),
            subjectOptions: mapSimple(fallbackOptions.subjects),
            topicOptions: mapSimple(fallbackOptions.topics),
            subTopicOptions: mapSimple(fallbackOptions.subTopics),
            difficultyOptions: mapSimple(fallbackOptions.difficulties),
            tagOptions: mapSimple(fallbackOptions.tags || []),
            questionTypeOptions: mapSimple(fallbackOptions.questionTypes || []),
        };
    }

    const examCounts = new Map<string, number>();
    const yearCounts = new Map<string, number>();
    const shiftCounts = new Map<string, number>();
    const subjectCounts = new Map<string, number>();
    const topicCounts = new Map<string, number>();
    const subTopicCounts = new Map<string, number>();
    const difficultyCounts = new Map<string, number>();
    const tagCounts = new Map<string, number>();
    const qTypeCounts = new Map<string, number>();

    let instantFilteredCount = 0;

    for (const item of normalized) {
        if (matchesCatalogQuestion(item, selected)) {
            instantFilteredCount += 1;
        }
        if (item.examName && matchesCatalogQuestion(item, selected, 'exam')) {
            examCounts.set(item.examName, (examCounts.get(item.examName) || 0) + 1);
        }
        if (item.examYear && matchesCatalogQuestion(item, selected, 'year')) {
            yearCounts.set(item.examYear, (yearCounts.get(item.examYear) || 0) + 1);
        }
        if (item.examDateShift && matchesCatalogQuestion(item, selected, 'shift')) {
            shiftCounts.set(item.examDateShift, (shiftCounts.get(item.examDateShift) || 0) + 1);
        }
        if (item.subject && matchesCatalogQuestion(item, selected, 'subject')) {
            subjectCounts.set(item.subject, (subjectCounts.get(item.subject) || 0) + 1);
        }
        if (item.topic && matchesCatalogQuestion(item, selected, 'topic')) {
            topicCounts.set(item.topic, (topicCounts.get(item.topic) || 0) + 1);
        }
        if (item.subTopic && matchesCatalogQuestion(item, selected, 'subTopic')) {
            subTopicCounts.set(item.subTopic, (subTopicCounts.get(item.subTopic) || 0) + 1);
        }
        if (item.difficulty && matchesCatalogQuestion(item, selected, 'difficulty')) {
            difficultyCounts.set(item.difficulty, (difficultyCounts.get(item.difficulty) || 0) + 1);
        }
        if (item.questionType && matchesCatalogQuestion(item, selected, 'questionType')) {
            qTypeCounts.set(item.questionType, (qTypeCounts.get(item.questionType) || 0) + 1);
        }
        if (item.tags.length > 0 && matchesCatalogQuestion(item, selected, 'tags')) {
            for (const tag of item.tags) {
                tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
            }
        }
    }

    const toFacetOptions = (
        counts: Map<string, number>,
        selectedSet: Set<string>,
        fallbackList: string[] = [],
        sortNumericDesc = false
    ): FacetOptionWithCount[] => {
        const allKeys = new Set<string>([...counts.keys(), ...selectedSet]);
        if (allKeys.size === 0) {
            for (const v of fallbackList) allKeys.add(v);
        }
        const rows = Array.from(allKeys).map(value => ({
            value,
            count: counts.get(value) || 0,
            disabled: (counts.get(value) || 0) === 0 && !selectedSet.has(value),
        }));
        rows.sort((a, b) => {
            const aSel = selectedSet.has(a.value) ? 1 : 0;
            const bSel = selectedSet.has(b.value) ? 1 : 0;
            if (aSel !== bSel) return bSel - aSel;
            if (sortNumericDesc) {
                return Number(b.value) - Number(a.value);
            }
            return a.value.localeCompare(b.value);
        });
        return rows;
    };

    const canonicalExamCounts: Record<string, number> = {};
    for (const canonicalId of ['bpsc', 'ssc', 'upsc', 'railway']) {
        const names = resolveCanonicalExamNames(canonicalId, allRawExams);
        let sum = 0;
        for (const n of names) {
            sum += examCounts.get(n) || 0;
        }
        canonicalExamCounts[canonicalId] = sum;
    }

    return {
        totalCatalogCount: normalized.length,
        instantFilteredCount,
        canonicalExamCounts,
        rawExamOptions: toFacetOptions(examCounts, new Set(examSelections), fallbackOptions.examNames),
        yearOptions: toFacetOptions(
            yearCounts,
            selected.years,
            (fallbackOptions.examYears || []).map(String),
            true
        ),
        dateShiftOptions: toFacetOptions(shiftCounts, selected.shifts, fallbackOptions.examDateShifts),
        subjectOptions: toFacetOptions(subjectCounts, selected.subjects, fallbackOptions.subjects),
        topicOptions: toFacetOptions(topicCounts, selected.topics, fallbackOptions.topics),
        subTopicOptions: toFacetOptions(subTopicCounts, selected.subTopics, fallbackOptions.subTopics),
        difficultyOptions: toFacetOptions(difficultyCounts, selected.difficulties, fallbackOptions.difficulties),
        tagOptions: toFacetOptions(tagCounts, selected.tags, fallbackOptions.tags || []),
        questionTypeOptions: toFacetOptions(qTypeCounts, selected.questionTypes, fallbackOptions.questionTypes || []),
    };
};

export const loadCatalogMetadataSafe = async (forceRefresh = false): Promise<Question[]> => {
    try {
        const hasFullDb = typeof (db as any)?.saveQuizMetadataCache === 'function';
        if (!forceRefresh) {
            const cached = (await db.getQuizMetadataCache?.()) || [];
            if (Array.isArray(cached) && cached.length > 0) {
                return cached;
            }
        }
        if (!hasFullDb) {
            return [];
        }
        const synced = await fetchQuestionMetadata();
        return Array.isArray(synced) ? synced : [];
    } catch {
        try {
            const offline = (await db.getQuizMetadataCache?.()) || [];
            return Array.isArray(offline) ? offline : [];
        } catch {
            return [];
        }
    }
};
