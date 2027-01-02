import { supabase } from '@/lib/supabase';
import { DB_TABLES } from '@/config/dbTables';
import { CANONICAL_SUBJECTS } from '@/features/quiz/services/questionTaxonomyService';
import { invalidateQuestionBankCaches } from './questionBankCache';
import {
  sanitizeAsOf,
  sanitizeExplanationV4ForSave,
  sanitizeOptionsWhyWrong,
  sanitizeRenderMeta,
  sanitizeStemBlocks,
} from '../utils/explanationV4Validation';
import type {
  ExplanationV4,
  OfficialKeyStatus,
  OptionsWhyWrongV4,
  RenderMetaV4,
  StemBlock,
} from '@/types/quizV4';

export { invalidateQuestionBankCaches };

export interface QuestionRecord {
  id: string;
  created_at?: string;
  updated_at?: string;
  v1_id?: string;
  subject: string;
  topic?: string;
  subTopic?: string;
  examName?: string;
  examYear?: number;
  examDateShift?: string;
  difficulty?: string;
  questionType?: string;
  question: string;
  question_hi?: string | null;
  options: string[];
  options_hi?: string[] | null;
  correct: string;
  tags: string[];
  explanation: {
    fact?: string;
    summary?: string;
    conclusion?: string;
    analysis_correct?: string;
    analysis_incorrect?: string;
    [key: string]: any;
  } | string;
  question_image_url?: string;
  explanation_image_url?: string;
  question_source?: 'PYQ' | 'EXPERT';
  status?: string;
  deleted_at?: string | null;
  schema_version?: number;
  correct_ids?: string[];
  official_key_status?: OfficialKeyStatus;
  as_of?: string | null;
  verified?: boolean;
  render_meta?: RenderMetaV4 | null;
  stem_blocks?: StemBlock[] | null;
  options_why_wrong?: OptionsWhyWrongV4 | null;
  explanation_v4?: ExplanationV4 | null;
}

export interface FetchQuestionsParams {
  search?: string;
  subject?: string;
  topic?: string;
  difficulty?: string;
  sourceFilter?: 'all' | 'PYQ' | 'EXPERT';
  examName?: string;
  examYear?: number;
  examDateShift?: string;
  status?: string;
  tag?: string;
  page?: number;
  pageSize?: number;
  sortBy?: 'created_at' | 'id' | 'difficulty' | 'subject';
  sortOrder?: 'asc' | 'desc';
}

const DEFAULT_FALLBACK_SUBJECTS = [...CANONICAL_SUBJECTS];

const CHUNK_SIZE = 100;

const QUESTION_SELECT_COLUMNS =
  'id, created_at, updated_at, v1_id, subject, topic, subTopic, examName, examYear, examDateShift, difficulty, questionType, question, question_hi, options, options_hi, correct, tags, explanation, question_image_url, explanation_image_url, question_source, status, deleted_at, schema_version, correct_ids, official_key_status, as_of, verified, render_meta, stem_blocks, options_why_wrong, explanation_v4';

const applyAdminQuestionFilters = (
  baseQuery: any,
  {
    search = '',
    subject = 'all',
    topic = 'all',
    difficulty = 'all',
    sourceFilter = 'all',
    examName = 'all',
    examYear,
    examDateShift = '',
    status = 'all',
    tag = '',
  }: FetchQuestionsParams
) => {
  let query = baseQuery;

  if (subject && subject !== 'all') {
    query = query.eq('subject', subject);
  }
  if (topic && topic !== 'all') {
    query = query.eq('topic', topic);
  }
  if (difficulty && difficulty !== 'all') {
    query = query.eq('difficulty', difficulty);
  }
  if (sourceFilter === 'PYQ' || sourceFilter === 'EXPERT') {
    query = query.eq('question_source', sourceFilter);
  }
  if (examName && examName !== 'all') {
    query = query.eq('examName', examName);
  }
  if (typeof examYear === 'number' && Number.isFinite(examYear) && examYear > 0) {
    query = query.eq('examYear', examYear);
  }
  if (examDateShift && examDateShift.trim()) {
    query = query.eq('examDateShift', examDateShift.trim());
  }
  if (status && status !== 'all') {
    query = query.eq('status', status);
  }
  if (tag && tag.trim() && typeof query.contains === 'function') {
    query = query.contains('tags', [tag.trim()]);
  }

  if (search.trim()) {
    const cleanTerm = search.trim().replace(/[(),]/g, ' ').replace(/\s+/g, ' ').trim();
    if (cleanTerm) {
      const term = `%${cleanTerm}%`;
      query = query.or(`question.ilike.${term},question_hi.ilike.${term},v1_id.ilike.${term}`);
    }
  }

  return query;
};

/**
 * Fetch paginated questions with flexible filtering and deterministic ID tie-breaking.
 */
export const fetchQuestions = async (params: FetchQuestionsParams) => {
  const {
    page = 1,
    pageSize = 25,
    sortBy = 'created_at',
    sortOrder = 'desc',
  } = params;

  const baseQuery = supabase
    .from(DB_TABLES.BANK.QUESTIONS)
    .select(QUESTION_SELECT_COLUMNS, { count: 'exact' })
    .is('deleted_at', null);

  let query = applyAdminQuestionFilters(baseQuery, params);

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  query = query.order(sortBy, { ascending: sortOrder === 'asc' });
  if (sortBy !== 'id' && typeof query?.order === 'function') {
    query = query.order('id', { ascending: false });
  }
  query = query.range(from, to);

  const { data, count, error } = await query;
  if (error) throw error;

  return {
    questions: (data || []) as QuestionRecord[],
    total: count || 0,
    page,
    pageSize,
    totalPages: Math.ceil((count || 0) / pageSize),
  };
};

/**
 * Fetch all active question UUIDs matching current admin filters deterministically.
 */
export const fetchAllMatchingQuestionIds = async (
  params: FetchQuestionsParams,
  maxLimit: number = 1000
): Promise<string[]> => {
  const safeCap = Math.max(1, Math.min(2000, Math.trunc(maxLimit || 1000)));
  const seen = new Set<string>();
  const collected: string[] = [];
  let offset = 0;
  const chunkSize = 250;

  while (collected.length < safeCap) {
    const fetchLen = Math.min(chunkSize, safeCap - collected.length);
    const baseQuery = supabase
      .from(DB_TABLES.BANK.QUESTIONS)
      .select('id')
      .is('deleted_at', null);

    let query = applyAdminQuestionFilters(baseQuery, params);
    query = query
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + fetchLen - 1);

    const { data, error } = await query;
    if (error) throw error;

    const rows = data || [];
    for (const row of rows as Array<{ id?: string }>) {
      if (row?.id && !seen.has(row.id)) {
        seen.add(row.id);
        collected.push(row.id);
      }
    }

    if (rows.length < fetchLen) break;
    offset += rows.length;
  }

  return collected;
};

/**
 * Fetch a single question by UUID
 */
export const fetchQuestionById = async (id: string): Promise<QuestionRecord | null> => {
  const { data, error } = await supabase
    .from(DB_TABLES.BANK.QUESTIONS)
    .select(QUESTION_SELECT_COLUMNS)
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  return (data as QuestionRecord) ?? null;
};

/**
 * Save (Insert or Update) a Question and invalidate cross-feature caches.
 * Safely omits absent v4 and legacy explanation keys on partial updates so existing
 * Hybrid v4 rows (`explanation_v4`, `options_why_wrong`, `stem_blocks`, `render_meta`,
 * `as_of`, `schema_version`) are never accidentally nulled or shadowed.
 */
export const saveQuestion = async (payload: Partial<QuestionRecord>): Promise<QuestionRecord> => {
  const isUpdate = Boolean(payload.id);

  // Build normalized payload without leaking `undefined` or immutable keys
  const {
    created_at: _omitCreatedAt,
    deleted_at: _omitDeletedAt,
    explanation: rawExplanation,
    explanation_v4: rawExplanationV4,
    options_why_wrong: rawOptionsWhyWrong,
    stem_blocks: rawStemBlocks,
    render_meta: rawRenderMeta,
    as_of: rawAsOf,
    schema_version: rawSchemaVersion,
    ...restPayload
  } = payload;

  const cleanPayload: Record<string, any> = {};
  for (const [key, value] of Object.entries(restPayload)) {
    if (value !== undefined) {
      cleanPayload[key] = value;
    }
  }

  // Normalize legacy `explanation` only when provided (or default `{}` on INSERT only)
  if (rawExplanation !== undefined) {
    let explanationObj: any = rawExplanation;
    if (typeof explanationObj === 'string') {
      const rawStr = explanationObj;
      try {
        explanationObj = JSON.parse(rawStr);
      } catch {
        explanationObj = { summary: rawStr };
      }
    }
    if (explanationObj && typeof explanationObj === 'object' && !Array.isArray(explanationObj)) {
      const cleaned = { ...explanationObj };
      if (cleaned.key_takeaway && !cleaned.conclusion) {
        cleaned.conclusion = cleaned.key_takeaway;
      }
      delete cleaned.key_takeaway;
      explanationObj = cleaned;
    }
    cleanPayload.explanation = explanationObj || {};
  } else if (!isUpdate) {
    cleanPayload.explanation = {};
  }

  // Validate and persist optional v4 fields strictly when explicitly present (`!== undefined`)
  if (rawExplanationV4 !== undefined) {
    if (rawExplanationV4 === null) {
      cleanPayload.explanation_v4 = null;
    } else {
      const expRes = sanitizeExplanationV4ForSave(rawExplanationV4);
      if (expRes.errors.length > 0) {
        throw new Error(`Invalid explanation_v4 payload: ${expRes.errors.join(' ')}`);
      }
      cleanPayload.explanation_v4 = expRes.value;
    }
  }

  if (rawOptionsWhyWrong !== undefined) {
    const whyRes = sanitizeOptionsWhyWrong(rawOptionsWhyWrong);
    if (whyRes.errors.length > 0) {
      throw new Error(`Invalid options_why_wrong payload: ${whyRes.errors.join(' ')}`);
    }
    cleanPayload.options_why_wrong = whyRes.value;
  }

  if (rawStemBlocks !== undefined) {
    const stemRes = sanitizeStemBlocks(rawStemBlocks);
    if (stemRes.errors.length > 0) {
      throw new Error(`Invalid stem_blocks payload: ${stemRes.errors.join(' ')}`);
    }
    cleanPayload.stem_blocks = stemRes.value;
  }

  if (rawRenderMeta !== undefined) {
    const rmRes = sanitizeRenderMeta(rawRenderMeta);
    if (rmRes.errors.length > 0) {
      throw new Error(`Invalid render_meta payload: ${rmRes.errors.join(' ')}`);
    }
    cleanPayload.render_meta = rmRes.value;
  }

  if (rawAsOf !== undefined) {
    const asOfRes = sanitizeAsOf(rawAsOf);
    if (asOfRes.errors.length > 0) {
      throw new Error(`Invalid as_of value: ${asOfRes.errors.join(' ')}`);
    }
    cleanPayload.as_of = asOfRes.value;
  }

  if (rawSchemaVersion !== undefined) {
    if (rawSchemaVersion !== 1 && rawSchemaVersion !== 4) {
      throw new Error(`Invalid schema_version "${String(rawSchemaVersion)}" (allowed: 1 or 4).`);
    }
    cleanPayload.schema_version = rawSchemaVersion;
  }

  cleanPayload.updated_at = new Date().toISOString();

  if (isUpdate) {
    const { id, ...updateFields } = cleanPayload;
    const { data, error } = await supabase
      .from(DB_TABLES.BANK.QUESTIONS)
      .update(updateFields)
      .eq('id', id as string)
      .select()
      .single();

    if (error) throw error;
    const savedRecord = data as QuestionRecord;
    await invalidateQuestionBankCaches({
      questionIds: savedRecord?.id ? [savedRecord.id] : id ? [id] : [],
      action: 'save',
    });
    return savedRecord;
  } else {
    const { data, error } = await supabase
      .from(DB_TABLES.BANK.QUESTIONS)
      .insert(cleanPayload)
      .select()
      .single();

    if (error) throw error;
    const savedRecord = data as QuestionRecord;
    await invalidateQuestionBankCaches({
      questionIds: savedRecord?.id ? [savedRecord.id] : [],
      action: 'save',
    });
    return savedRecord;
  }
};

/**
 * Soft delete a single question and purge stale caches.
 */
export const softDeleteQuestion = async (id: string) => {
  const nowIso = new Date().toISOString();
  const { error } = await supabase
    .from(DB_TABLES.BANK.QUESTIONS)
    .update({ deleted_at: nowIso, updated_at: nowIso })
    .eq('id', id);

  if (error) throw error;
  await invalidateQuestionBankCaches({ deletedIds: [id], action: 'soft_delete' });
  return true;
};

/**
 * Bulk soft delete multiple questions (100-UUID chunked) and purge stale caches.
 */
export const bulkSoftDeleteQuestions = async (ids: string[]) => {
  const cleanIds = Array.from(new Set(ids.map((id) => String(id ?? '').trim()).filter(Boolean)));
  if (cleanIds.length === 0) return true;

  const nowIso = new Date().toISOString();
  for (let i = 0; i < cleanIds.length; i += CHUNK_SIZE) {
    const chunk = cleanIds.slice(i, i + CHUNK_SIZE);
    const { error } = await supabase
      .from(DB_TABLES.BANK.QUESTIONS)
      .update({ deleted_at: nowIso, updated_at: nowIso })
      .in('id', chunk);

    if (error) throw error;
  }

  await invalidateQuestionBankCaches({ deletedIds: cleanIds, action: 'bulk_soft_delete' });
  return true;
};

/**
 * Bulk update metadata fields (difficulty, status, examDateShift) on selected question UUIDs.
 */
export const bulkUpdateQuestionsMetadata = async (
  ids: string[],
  patch: {
    difficulty?: string;
    status?: string;
    examDateShift?: string;
  }
) => {
  const cleanIds = Array.from(new Set(ids.map((id) => String(id ?? '').trim()).filter(Boolean)));
  if (cleanIds.length === 0) return true;

  const updateFields: Record<string, any> = {
    updated_at: new Date().toISOString(),
  };
  if (patch.difficulty !== undefined) updateFields.difficulty = patch.difficulty;
  if (patch.status !== undefined) updateFields.status = patch.status;
  if (patch.examDateShift !== undefined) updateFields.examDateShift = patch.examDateShift;

  for (let i = 0; i < cleanIds.length; i += CHUNK_SIZE) {
    const chunk = cleanIds.slice(i, i + CHUNK_SIZE);
    const { error } = await supabase
      .from(DB_TABLES.BANK.QUESTIONS)
      .update(updateFields)
      .in('id', chunk);

    if (error) throw error;
  }

  await invalidateQuestionBankCaches({ questionIds: cleanIds, action: 'save' });
  return true;
};

/**
 * Fetch list of distinct subjects via RPC (`DEC-0015`, avoids unpaged table scans).
 */
export const fetchDistinctSubjects = async (): Promise<string[]> => {
  try {
    const { data, error } = await supabase.rpc('get_distinct_values', { column_name: 'subject' });
    if (error || !Array.isArray(data)) {
      return DEFAULT_FALLBACK_SUBJECTS;
    }

    const set = new Set<string>();
    for (const row of data) {
      const raw = typeof row === 'string' ? row : (row as { value?: unknown })?.value;
      if (raw === null || raw === undefined) continue;
      const trimmed = String(raw).trim();
      if (trimmed) set.add(trimmed);
    }

    const subjects = Array.from(set).sort((a, b) => a.localeCompare(b));
    return subjects.length > 0 ? subjects : DEFAULT_FALLBACK_SUBJECTS;
  } catch {
    return DEFAULT_FALLBACK_SUBJECTS;
  }
};
