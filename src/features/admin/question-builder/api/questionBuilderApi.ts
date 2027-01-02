import { supabase } from '@/lib/supabase';
import { DB_TABLES } from '@/config/dbTables';
import { db } from '@/lib/db';
import {
    QuestionLightweight,
    QuestionFilterParams,
    FilterOptions,
    CANONICAL_EXAM_PREFIX
} from '../types/questionBuilder.types';
import { compareNaturalV1Ids } from '@/features/mock-tests/utils/testBlueprint';
import { Question } from '@/types/models';
import {
    CANONICAL_EXAMS,
    getCanonicalExamById,
    resolveCanonicalExamNames
} from '@/features/dashboard/constants/examRegistry';

const FILTER_OPTIONS_TTL_MS = 5 * 60 * 1000;
const FILTER_OPTIONS_STORAGE_KEY = 'mindflow_qb_filter_options_v2';
const UUID_CHUNK_SIZE = 100;
export const MAX_QUICK_PICK_QUESTIONS = 300;

interface CachedFilterSnapshot {
    data: FilterOptions;
    fetchedAt: number;
}

let memoryFilterCache: CachedFilterSnapshot | null = null;
let inFlightFilterOptionsPromise: Promise<FilterOptions> | null = null;

const readStorageSnapshot = (): CachedFilterSnapshot | null => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return null;
        const raw = window.localStorage.getItem(FILTER_OPTIONS_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as CachedFilterSnapshot;
        if (
            parsed &&
            typeof parsed.fetchedAt === 'number' &&
            parsed.data &&
            Array.isArray(parsed.data.subjects) &&
            Array.isArray(parsed.data.difficulties) &&
            Array.isArray(parsed.data.examNames) &&
            Array.isArray(parsed.data.examYears) &&
            Array.isArray(parsed.data.topics) &&
            Array.isArray(parsed.data.subTopics) &&
            Array.isArray(parsed.data.examDateShifts)
        ) {
            return parsed;
        }
    } catch {
        // Ignore storage read/parse failures
    }
    return null;
};

const writeStorageSnapshot = (snapshot: CachedFilterSnapshot): void => {
    try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        window.localStorage.setItem(FILTER_OPTIONS_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
        // Ignore storage quota/access failures
    }
};

export const getCachedFilterOptions = (): FilterOptions | null => {
    if (memoryFilterCache) return memoryFilterCache.data;
    const stored = readStorageSnapshot();
    if (stored) {
        memoryFilterCache = stored;
        return stored.data;
    }
    return null;
};

export const clearFilterOptionsCache = (): void => {
    memoryFilterCache = null;
    inFlightFilterOptionsPromise = null;
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.removeItem(FILTER_OPTIONS_STORAGE_KEY);
        }
    } catch {
        // Ignore storage errors
    }
};

const extractDistinctStrings = (rows: unknown): string[] => {
    if (!Array.isArray(rows)) return [];
    const set = new Set<string>();
    for (const row of rows) {
        const raw = typeof row === 'string' ? row : (row as { value?: unknown })?.value;
        if (raw === null || raw === undefined) continue;
        const trimmed = String(raw).trim();
        if (trimmed) set.add(trimmed);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
};

const extractDistinctYears = (rows: unknown): number[] => {
    if (!Array.isArray(rows)) return [];
    const set = new Set<number>();
    for (const row of rows) {
        const raw = typeof row === 'string' || typeof row === 'number'
            ? row
            : (row as { value?: unknown })?.value;
        if (raw === null || raw === undefined) continue;
        const trimmed = String(raw).trim();
        if (!trimmed) continue;
        const parsed = Number.parseInt(trimmed, 10);
        if (Number.isFinite(parsed)) {
            set.add(parsed);
        }
    }
    return Array.from(set).sort((a, b) => b - a);
};

const buildFilterOptionsFromMetadataCache = async (): Promise<FilterOptions | null> => {
    const rows = await db.getQuizMetadataCache();
    if (!Array.isArray(rows) || rows.length === 0) return null;

    const subjects = new Set<string>();
    const difficulties = new Set<string>();
    const examNames = new Set<string>();
    const examYears = new Set<number>();
    const topics = new Set<string>();
    const subTopics = new Set<string>();
    const examDateShifts = new Set<string>();

    const addStr = (target: Set<string>, val: unknown) => {
        if (val === null || val === undefined) return;
        const trimmed = String(val).trim();
        if (trimmed) target.add(trimmed);
    };

    for (const row of rows) {
        addStr(subjects, row.classification?.subject || row.subject);
        addStr(topics, row.classification?.topic || row.topic);
        addStr(subTopics, row.classification?.subTopic || row.subTopic);
        addStr(difficulties, row.properties?.difficulty || row.difficulty);
        addStr(examNames, row.sourceInfo?.examName || row.examName);
        addStr(examDateShifts, row.sourceInfo?.examDateShift || row.examDateShift);

        const rawYear = row.sourceInfo?.examYear || row.examYear;
        if (rawYear !== null && rawYear !== undefined && String(rawYear).trim() !== '') {
            const parsed = Number.parseInt(String(rawYear).trim(), 10);
            if (Number.isFinite(parsed)) examYears.add(parsed);
        }
    }

    return {
        subjects: Array.from(subjects).sort((a, b) => a.localeCompare(b)),
        difficulties: Array.from(difficulties).sort((a, b) => a.localeCompare(b)),
        examNames: Array.from(examNames).sort((a, b) => a.localeCompare(b)),
        examYears: Array.from(examYears).sort((a, b) => b - a),
        topics: Array.from(topics).sort((a, b) => a.localeCompare(b)),
        subTopics: Array.from(subTopics).sort((a, b) => a.localeCompare(b)),
        examDateShifts: Array.from(examDateShifts).sort((a, b) => a.localeCompare(b)),
    };
};

export const fetchFilterOptions = async (): Promise<FilterOptions> => {
    const now = Date.now();
    if (memoryFilterCache && now - memoryFilterCache.fetchedAt < FILTER_OPTIONS_TTL_MS) {
        return memoryFilterCache.data;
    }

    const stored = !memoryFilterCache ? readStorageSnapshot() : null;
    if (stored && now - stored.fetchedAt < FILTER_OPTIONS_TTL_MS) {
        memoryFilterCache = stored;
        return stored.data;
    }

    if (inFlightFilterOptionsPromise) {
        return inFlightFilterOptionsPromise;
    }

    inFlightFilterOptionsPromise = (async (): Promise<FilterOptions> => {
        try {
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
                throw new Error('Offline: cannot fetch distinct filter options');
            }

            const [
                subjectRes,
                difficultyRes,
                examNameRes,
                examYearRes,
                topicRes,
                subTopicRes,
                examDateShiftRes,
            ] = await Promise.all([
                supabase.rpc('get_distinct_values', { column_name: 'subject' }),
                supabase.rpc('get_distinct_values', { column_name: 'difficulty' }),
                supabase.rpc('get_distinct_values', { column_name: 'examName' }),
                supabase.rpc('get_distinct_values', { column_name: 'examYear' }),
                supabase.rpc('get_distinct_values', { column_name: 'topic' }),
                supabase.rpc('get_distinct_values', { column_name: 'subTopic' }),
                supabase.rpc('get_distinct_values', { column_name: 'examDateShift' }),
            ]);

            const rpcError =
                subjectRes.error ||
                difficultyRes.error ||
                examNameRes.error ||
                examYearRes.error ||
                topicRes.error ||
                subTopicRes.error ||
                examDateShiftRes.error;

            if (rpcError) throw rpcError;

            const options: FilterOptions = {
                subjects: extractDistinctStrings(subjectRes.data),
                difficulties: extractDistinctStrings(difficultyRes.data),
                examNames: extractDistinctStrings(examNameRes.data),
                examYears: extractDistinctYears(examYearRes.data),
                topics: extractDistinctStrings(topicRes.data),
                subTopics: extractDistinctStrings(subTopicRes.data),
                examDateShifts: extractDistinctStrings(examDateShiftRes.data),
            };

            const snapshot: CachedFilterSnapshot = {
                data: options,
                fetchedAt: Date.now(),
            };
            memoryFilterCache = snapshot;
            writeStorageSnapshot(snapshot);
            return options;
        } catch (err) {
            const staleCache = memoryFilterCache?.data ?? readStorageSnapshot()?.data;
            if (staleCache) {
                return staleCache;
            }

            try {
                const offlineFallback = await buildFilterOptionsFromMetadataCache();
                if (offlineFallback) {
                    return offlineFallback;
                }
            } catch {
                // Fall through and throw original error
            }

            throw err;
        }
    })().finally(() => {
        inFlightFilterOptionsPromise = null;
    });

    return inFlightFilterOptionsPromise;
};

const sanitizePostgrestSearch = (raw: string | undefined): string => {
    if (!raw) return '';
    return raw.trim().replace(/[(),]/g, ' ').replace(/\s+/g, ' ').trim();
};

const QUESTION_LIGHTWEIGHT_SELECT =
    'id, v1_id, paper_part, paper_question_no, paper_label, question, subject, topic, subTopic, difficulty, examName, examYear, examDateShift, questionType, tags, schema_version, explanation, options, correct';

const applyQuestionFilters = <T extends Record<string, any>>(
    initialQuery: T,
    params: QuestionFilterParams
): { query: T; empty: boolean } => {
    let query: any = initialQuery;

    const sanitizedSearch = sanitizePostgrestSearch(params.search);
    if (sanitizedSearch) {
        // Broadened search to include subject and topic
        query = query.or(
            `question.ilike.%${sanitizedSearch}%,v1_id.ilike.%${sanitizedSearch}%,subject.ilike.%${sanitizedSearch}%,topic.ilike.%${sanitizedSearch}%`
        );
    }

    const dedupSingleAndList = (single?: string, list?: string[]): string[] => {
        const out: string[] = [];
        if (Array.isArray(list)) {
            for (const val of list) {
                const t = String(val ?? '').trim();
                if (t && !out.includes(t)) out.push(t);
            }
        }
        if (single && single.trim()) {
            const t = single.trim();
            if (!out.includes(t)) out.push(t);
        }
        return out;
    };

    const applyStringOrList = (col: string, single?: string, list?: string[]) => {
        const values = dedupSingleAndList(single, list);
        if (values.length === 1) {
            query = query.eq(col, values[0]);
        } else if (values.length > 1) {
            query = query.in(col, values);
        }
    };

    applyStringOrList('subject', params.subject, params.subjects);
    applyStringOrList('topic', params.topic, params.topics);
    applyStringOrList('subTopic', params.subTopic, params.subTopics);
    applyStringOrList('difficulty', params.difficulty, params.difficulties);
    applyStringOrList('questionType', params.questionType, params.questionTypes);
    applyStringOrList('examDateShift', params.examDateShift, params.examDateShifts);
    applyStringOrList('status', undefined, params.statuses);
    applyStringOrList('question_source', undefined, params.questionSources);

    const examEntries = dedupSingleAndList(params.examName, params.examNames);
    if (examEntries.length > 0) {
        const knownExamNames = getCachedFilterOptions()?.examNames;
        const resolvedSet = new Set<string>();
        let usedCanonical = false;

        for (const rawExam of examEntries) {
            const trimmedExam = rawExam.trim();
            if (trimmedExam.startsWith(CANONICAL_EXAM_PREFIX)) {
                usedCanonical = true;
                const canonicalId = trimmedExam.slice(CANONICAL_EXAM_PREFIX.length);
                const exam = getCanonicalExamById(canonicalId);
                for (const name of resolveCanonicalExamNames(exam ?? canonicalId, knownExamNames)) {
                    resolvedSet.add(name);
                }
            } else {
                const lowerExam = trimmedExam.toLowerCase();
                const matchedCanonical = CANONICAL_EXAMS.find(
                    e => e.id.toLowerCase() === lowerExam || e.displayName.toLowerCase() === lowerExam
                );
                if (matchedCanonical) {
                    usedCanonical = true;
                    for (const name of resolveCanonicalExamNames(matchedCanonical, knownExamNames)) {
                        resolvedSet.add(name);
                    }
                } else {
                    resolvedSet.add(trimmedExam);
                }
            }
        }

        const resolvedNames = Array.from(resolvedSet);
        if (resolvedNames.length === 0) {
            return { query, empty: true };
        }
        if (resolvedNames.length === 1 && !usedCanonical && examEntries.length === 1) {
            query = query.eq('examName', resolvedNames[0]);
        } else {
            query = query.in('examName', resolvedNames);
        }
    }

    const years: number[] = [];
    if (Array.isArray(params.examYears)) {
        for (const y of params.examYears) {
            if (typeof y === 'number' && Number.isFinite(y) && y > 0 && !years.includes(y)) {
                years.push(y);
            }
        }
    }
    if (typeof params.examYear === 'number' && Number.isFinite(params.examYear) && params.examYear > 0 && !years.includes(params.examYear)) {
        years.push(params.examYear);
    }
    if (years.length === 1) {
        query = query.eq('examYear', years[0]);
    } else if (years.length > 1) {
        query = query.in('examYear', years);
    }

    if (Array.isArray(params.tags) && params.tags.length > 0 && typeof query.overlaps === 'function') {
        query = query.overlaps('tags', params.tags);
    }

    if (params.hasImage && typeof query.not === 'function') {
        query = query.not('question_image_url', 'is', null).neq('question_image_url', '');
    }

    if (params.missingQualityOnly) {
        query = query.or('correct.is.null,correct.eq.,explanation.is.null');
    }

    if (params.excludeSelected && Array.isArray(params.excludeIds) && params.excludeIds.length > 0 && params.excludeIds.length <= 350 && typeof query.not === 'function') {
        const safeUuids = params.excludeIds.filter(id => /^[0-9a-f-]{36}$/i.test(id));
        if (safeUuids.length > 0) {
            query = query.not('id', 'in', `(${safeUuids.join(',')})`);
        }
    }

    if (params.sortBy === 'paper_order') {
        query = query
            .order('paper_question_no', { ascending: true, nullsFirst: false })
            .order('created_at', { ascending: true })
            .order('id', { ascending: true });
    } else if (params.sortBy === 'oldest') {
        query = query
            .order('created_at', { ascending: true })
            .order('id', { ascending: true });
    } else if (params.sortBy === 'v1_id') {
        query = query
            .order('v1_id', { ascending: true, nullsFirst: false })
            .order('id', { ascending: true });
    } else {
        // Deterministic sorting prevents pagination boundary drift across batch-inserted timestamps
        query = query
            .order('created_at', { ascending: false })
            .order('id', { ascending: false });
    }

    return { query, empty: false };
};

export const searchQuestions = async (
    params: QuestionFilterParams,
    page: number = 0,
    limit: number = 25
): Promise<{ data: QuestionLightweight[]; total: number }> => {
    const baseQuery = supabase
        .from(DB_TABLES.BANK.QUESTIONS)
        .select(QUESTION_LIGHTWEIGHT_SELECT, { count: 'exact' })
        .is('deleted_at', null);

    const { query: filteredQuery, empty } = applyQuestionFilters(baseQuery, params);
    if (empty) {
        return { data: [], total: 0 };
    }

    // Pagination
    const from = page * limit;
    const to = from + limit - 1;
    const query = filteredQuery.range(from, to);

    const { data, error, count } = await query;

    if (error) throw error;

    return {
        data: (data || []) as unknown as QuestionLightweight[],
        total: count || 0
    };
};

export const fetchAllMatchingQuestions = async (
    params: QuestionFilterParams,
    maxLimit: number = MAX_QUICK_PICK_QUESTIONS
): Promise<{ data: QuestionLightweight[]; total: number; truncated: boolean }> => {
    const safeCap = Math.max(1, Math.min(2000, Math.trunc(maxLimit || MAX_QUICK_PICK_QUESTIONS)));
    const chunkSize = 100;
    const seen = new Set<string>();
    const collected: QuestionLightweight[] = [];
    let totalCount = 0;
    let offset = 0;

    while (collected.length < safeCap) {
        const remaining = safeCap - collected.length;
        const fetchLen = Math.min(chunkSize, remaining);
        const baseQuery = supabase
            .from(DB_TABLES.BANK.QUESTIONS)
            .select(QUESTION_LIGHTWEIGHT_SELECT, offset === 0 ? { count: 'exact' } : undefined)
            .is('deleted_at', null);

        const { query: filteredQuery, empty } = applyQuestionFilters(baseQuery, params);
        if (empty) {
            return { data: [], total: 0, truncated: false };
        }

        const { data, error, count } = await filteredQuery.range(offset, offset + fetchLen - 1);
        if (error) throw error;

        if (offset === 0 && typeof count === 'number') {
            totalCount = count;
        }

        const rows = (data || []) as unknown as QuestionLightweight[];
        for (const row of rows) {
            if (row?.id && !seen.has(row.id)) {
                seen.add(row.id);
                collected.push(row);
            }
        }

        if (rows.length < fetchLen) {
            break;
        }
        offset += rows.length;
        const schedulerRef = (globalThis as any)?.scheduler;
        if (schedulerRef && typeof schedulerRef.yield === 'function') {
            await schedulerRef.yield();
        }
    }

    const finalCollected =
        params.sortBy === 'v1_id'
            ? [...collected].sort((a, b) => compareNaturalV1Ids(a.v1_id, b.v1_id))
            : collected;

    const effectiveTotal = Math.max(totalCount, finalCollected.length);
    return {
        data: finalCollected,
        total: effectiveTotal,
        truncated: effectiveTotal > finalCollected.length,
    };
};

export interface QuestionBilingualExtra {
    question_hi?: string | null;
    options_hi?: any;
    question_image_url?: string | null;
    question_source?: string | null;
    status?: string | null;
}

export const fetchQuestionBilingualDetails = async (
    ids: string[]
): Promise<Record<string, QuestionBilingualExtra>> => {
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (uniqueIds.length === 0) return {};

    const out: Record<string, QuestionBilingualExtra> = {};
    for (let i = 0; i < uniqueIds.length; i += UUID_CHUNK_SIZE) {
        const chunk = uniqueIds.slice(i, i + UUID_CHUNK_SIZE);
        const { data, error } = await supabase
            .from(DB_TABLES.BANK.QUESTIONS)
            .select('id, question_hi, options_hi, question_image_url, question_source, status')
            .is('deleted_at', null)
            .in('id', chunk);

        if (error) throw error;
        for (const row of (data || []) as any[]) {
            if (row?.id) {
                out[String(row.id)] = {
                    question_hi: row.question_hi ?? null,
                    options_hi: row.options_hi ?? null,
                    question_image_url: row.question_image_url ?? null,
                    question_source: row.question_source ?? null,
                    status: row.status ?? null,
                };
            }
        }
    }
    return out;
};

export interface QuestionTestUsageRef {
    testId: string;
    testName: string;
}

let cachedUsageMap: { fetchedAt: number; rows: Array<{ id: string; name: string; question_ids: string[] }> } | null = null;

export const fetchQuestionTestUsageMap = async (
    excludeTestId?: string
): Promise<Record<string, QuestionTestUsageRef[]>> => {
    try {
        let rows = cachedUsageMap && Date.now() - cachedUsageMap.fetchedAt < 60_000 ? cachedUsageMap.rows : null;
        if (!rows) {
            const res = await supabase
                .from(DB_TABLES.MOCK.TESTS)
                .select('id, name, question_ids');
            if (!res || res.error || !Array.isArray(res.data)) {
                return {};
            }
            rows = (res.data as any[]).map(r => ({
                id: String(r.id ?? ''),
                name: String(r.name ?? 'Untitled Test'),
                question_ids: Array.isArray(r.question_ids) ? r.question_ids.map(String) : [],
            }));
            cachedUsageMap = { fetchedAt: Date.now(), rows };
        }

        const usageMap: Record<string, QuestionTestUsageRef[]> = {};
        for (const test of rows) {
            if (excludeTestId && test.id === excludeTestId) continue;
            for (const qId of test.question_ids) {
                if (!usageMap[qId]) usageMap[qId] = [];
                usageMap[qId].push({ testId: test.id, testName: test.name });
            }
        }
        return usageMap;
    } catch {
        return {};
    }
};

export const fetchMatchingQuestionsSlice = async (
    params: QuestionFilterParams,
    limit: number
): Promise<QuestionLightweight[]> => {
    const numericLimit = Number.isFinite(limit) ? Math.trunc(limit) : 1;
    const clampedLimit = Math.max(1, Math.min(MAX_QUICK_PICK_QUESTIONS, numericLimit));

    const baseQuery = supabase
        .from(DB_TABLES.BANK.QUESTIONS)
        .select(QUESTION_LIGHTWEIGHT_SELECT)
        .is('deleted_at', null);

    const { query: filteredQuery, empty } = applyQuestionFilters(baseQuery, params);
    if (empty) {
        return [];
    }

    const { data, error } = await filteredQuery.range(0, clampedLimit - 1);

    if (error) throw error;

    return ((data || []) as unknown as QuestionLightweight[]).sort((a, b) =>
        params.sortBy === 'v1_id' ? compareNaturalV1Ids(a.v1_id, b.v1_id) : 0
    );
};

export const fetchQuestionsByUUIDs = async (ids: string[]): Promise<QuestionLightweight[]> => {
    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (!uniqueIds.length) return [];

    const chunks: string[][] = [];
    for (let i = 0; i < uniqueIds.length; i += UUID_CHUNK_SIZE) {
        chunks.push(uniqueIds.slice(i, i + UUID_CHUNK_SIZE));
    }

    const responses = await Promise.all(
        chunks.map(chunk =>
            supabase
                .from(DB_TABLES.BANK.QUESTIONS)
                .select('id, v1_id, paper_part, paper_question_no, paper_label, question, subject, topic, subTopic, difficulty, examName, examYear, examDateShift, questionType, tags, schema_version, explanation, explanation_v4, options_why_wrong, correct_ids, official_key_status, render_meta, stem_blocks, as_of, verified, options, correct')
                .is('deleted_at', null)
                .in('id', chunk)
        )
    );

    const results: QuestionLightweight[] = [];
    for (const res of responses) {
        if (res.error) throw res.error;
        if (res.data) {
            results.push(...(res.data as unknown as QuestionLightweight[]));
        }
    }

    return results;
};

export type QuestionPreviewRecord = Question & {
    deleted_at?: string | null;
    status?: string | null;
};

export const fetchQuestionPreview = async (id: string): Promise<QuestionPreviewRecord | null> => {
    const query = supabase
        .from(DB_TABLES.BANK.QUESTIONS)
        .select('*')
        .eq('id', id);

    const { data, error } = typeof (query as any).maybeSingle === 'function'
        ? await (query as any).maybeSingle()
        : await query.single();

    if (error) throw error;

    return (data as QuestionPreviewRecord) ?? null;
};
