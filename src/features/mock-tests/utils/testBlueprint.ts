import type { Question } from '../../../types/models';

export type TestScoringMode = 'standard' | 'qualifying_plus_merit';
export type MockTestSectionRole = 'qualifying' | 'merit' | 'standard';

export interface MockTestLanguageTrack {
  id: string;
  label: string;
  questionIds: string[];
}

export interface MockTestSectionLanguageTracks {
  defaultTrackId: string;
  tracks: MockTestLanguageTrack[];
}

export interface MockTestSectionConfig {
  id: string;
  title: string;
  shortTitle: string;
  role: MockTestSectionRole;
  qualifyingMinPercent?: number;
  qualifyingMinMarks?: number;
  marksPerQuestion?: number;
  negativeMarks?: number;
  questionIds: string[];
  languageTracks?: MockTestSectionLanguageTracks;
}

export interface ResolvedExamSection {
  id: string;
  title: string;
  shortTitle: string;
  role: MockTestSectionRole;
  qualifyingMinPercent?: number;
  qualifyingMinMarks?: number;
  marksPerQuestion?: number;
  negativeMarks?: number;
  indices: number[];
  startIndex: number;
  endIndex: number;
  questionIds: string[];
  compulsoryCount: number;
  trackId?: string | null;
  trackLabel?: string | null;
}

export interface SectionScoreResult {
  sectionId: string;
  title: string;
  shortTitle: string;
  role: MockTestSectionRole;
  score: number;
  maxMarks: number;
  totalQuestions: number;
  validQuestions?: number;
  deletedCount?: number;
  effectiveMarksPerQuestion?: number;
  effectiveNegativeMarks?: number;
  correctCount: number;
  wrongCount: number;
  unansweredCount: number;
  accuracy: number;
  timeSpentSeconds: number;
  qualified: boolean;
  qualifyingMinMarks?: number | null;
}

export interface ResolvedActiveExamPaper {
  activeQuestions: Question[];
  activeQuestionIds: string[];
  sections: ResolvedExamSection[];
  paperLabelByQId: Record<string, string>;
  sectionByQId: Record<string, ResolvedExamSection>;
  hasLanguageTrackChoice: boolean;
  availableTracks: Array<{ id: string; label: string; questionCount: number }>;
  selectedTrackId: string | null;
}

export interface TestBlueprintPreset {
  id: string;
  label: string;
  durationMinutes: number;
  totalMarks: number;
  meritTotalMarks: number | null;
  passingMarks: number;
  negativeMarks: number;
  scoringMode: TestScoringMode;
  sections: MockTestSectionConfig[];
}

export const BPSC_TRE_SECTION_TEMPLATES: MockTestSectionConfig[] = [
  {
    id: 'part-1',
    title: 'Part-I: Language (Qualifying)',
    shortTitle: 'Part I · Lang',
    role: 'qualifying',
    qualifyingMinPercent: 30,
    qualifyingMinMarks: 9,
    marksPerQuestion: 1,
    negativeMarks: 0,
    questionIds: [],
  },
  {
    id: 'part-2',
    title: 'Part-II: General Studies',
    shortTitle: 'Part II · GS',
    role: 'merit',
    marksPerQuestion: 1,
    negativeMarks: 0,
    questionIds: [],
  },
  {
    id: 'part-3',
    title: 'Part-III: Subject Concerned',
    shortTitle: 'Part III · Subject',
    role: 'merit',
    marksPerQuestion: 1,
    negativeMarks: 0,
    questionIds: [],
  },
];

export const BPSC_TRE_BLUEPRINT_PRESET: TestBlueprintPreset = {
  id: 'bpsc_tre',
  label: 'BPSC TRE',
  durationMinutes: 150,
  totalMarks: 150,
  meritTotalMarks: 120,
  passingMarks: 9,
  negativeMarks: 0,
  scoringMode: 'qualifying_plus_merit',
  sections: BPSC_TRE_SECTION_TEMPLATES.map((sec) => ({ ...sec, questionIds: [] })),
};

export const BPSC_PRELIMS_BLUEPRINT_PRESET: TestBlueprintPreset = {
  id: 'bpsc_prelims',
  label: 'BPSC Prelims',
  durationMinutes: 120,
  totalMarks: 150,
  meritTotalMarks: null,
  passingMarks: 90,
  negativeMarks: 0.33,
  scoringMode: 'standard',
  sections: [],
};

function sanitizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

function normalizeSectionRole(rawRole: unknown): MockTestSectionRole {
  if (rawRole === 'qualifying' || rawRole === 'merit' || rawRole === 'standard') {
    return rawRole;
  }
  return 'standard';
}

export function normalizeMockTestSections(rawSections: unknown): MockTestSectionConfig[] {
  if (!Array.isArray(rawSections)) return [];

  const normalized: MockTestSectionConfig[] = [];
  const seenIds = new Set<string>();

  rawSections.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return;
    const obj = raw as Record<string, unknown>;
    const rawId = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `part-${idx + 1}`;
    if (seenIds.has(rawId)) return;
    seenIds.add(rawId);

    const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : `Part ${idx + 1}`;
    const shortTitle =
      typeof obj.shortTitle === 'string' && obj.shortTitle.trim()
        ? obj.shortTitle.trim()
        : title.split(':')[0].trim() || `Part ${idx + 1}`;
    const role = normalizeSectionRole(obj.role);
    const questionIds = sanitizeStringArray(obj.questionIds);

    const qualifyingMinPercent =
      typeof obj.qualifyingMinPercent === 'number' && Number.isFinite(obj.qualifyingMinPercent)
        ? obj.qualifyingMinPercent
        : undefined;
    const qualifyingMinMarks =
      typeof obj.qualifyingMinMarks === 'number' && Number.isFinite(obj.qualifyingMinMarks)
        ? obj.qualifyingMinMarks
        : undefined;
    const marksPerQuestion =
      typeof obj.marksPerQuestion === 'number' && Number.isFinite(obj.marksPerQuestion) && obj.marksPerQuestion > 0
        ? obj.marksPerQuestion
        : undefined;
    const negativeMarks =
      typeof obj.negativeMarks === 'number' && Number.isFinite(obj.negativeMarks) && obj.negativeMarks >= 0
        ? obj.negativeMarks
        : undefined;

    let languageTracks: MockTestSectionLanguageTracks | undefined;
    if (obj.languageTracks && typeof obj.languageTracks === 'object') {
      const ltObj = obj.languageTracks as Record<string, unknown>;
      const rawTracks = Array.isArray(ltObj.tracks) ? ltObj.tracks : [];
      const tracks: MockTestLanguageTrack[] = [];
      const trackIds = new Set<string>();

      for (const rawTrack of rawTracks) {
        if (!rawTrack || typeof rawTrack !== 'object') continue;
        const t = rawTrack as Record<string, unknown>;
        const tid = typeof t.id === 'string' ? t.id.trim().toLowerCase() : '';
        if (!tid || trackIds.has(tid)) continue;
        trackIds.add(tid);
        const tLabel = typeof t.label === 'string' && t.label.trim() ? t.label.trim() : tid;
        const tQuestionIds = sanitizeStringArray(t.questionIds);
        tracks.push({ id: tid, label: tLabel, questionIds: tQuestionIds });
      }

      if (tracks.length > 0) {
        const defaultTrackIdRaw =
          typeof ltObj.defaultTrackId === 'string' ? ltObj.defaultTrackId.trim().toLowerCase() : '';
        const defaultTrackId = trackIds.has(defaultTrackIdRaw) ? defaultTrackIdRaw : tracks[0].id;
        languageTracks = { defaultTrackId, tracks };
      }
    }

    normalized.push({
      id: rawId,
      title,
      shortTitle,
      role,
      qualifyingMinPercent,
      qualifyingMinMarks,
      marksPerQuestion,
      negativeMarks,
      questionIds,
      languageTracks,
    });
  });

  return normalized;
}

/**
 * Flattens all question UUIDs referenced by a structured blueprint (compulsory + all tracks)
 * in canonical order while deduplicating IDs.
 */
export function collectAllBlueprintQuestionIds(sections: MockTestSectionConfig[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const sec of sections) {
    for (const qId of sec.questionIds) {
      if (qId && !seen.has(qId)) {
        seen.add(qId);
        out.push(qId);
      }
    }
    if (sec.languageTracks?.tracks) {
      for (const track of sec.languageTracks.tracks) {
        for (const qId of track.questionIds) {
          if (qId && !seen.has(qId)) {
            seen.add(qId);
            out.push(qId);
          }
        }
      }
    }
  }
  return out;
}

export function resolveEffectiveMeritTotalMarks(
  test?: {
    scoring_mode?: TestScoringMode | string | null;
    merit_total_marks?: number | null;
    total_marks?: number | null;
  } | null
): number {
  if (!test) return 0;
  if (
    test.scoring_mode === 'qualifying_plus_merit' &&
    typeof test.merit_total_marks === 'number' &&
    Number.isFinite(test.merit_total_marks) &&
    test.merit_total_marks > 0
  ) {
    return Number(test.merit_total_marks);
  }
  return Number(test.total_marks ?? 0);
}

/**
 * Resolves the active ordered exam paper from a `MockTest` blueprint + hydrated question rows
 * + optional Part-I language track (`hindi`, `urdu`, `bengali`).
 * Always guarantees deterministic fixed official ordering for section-structured papers,
 * and falls back cleanly to exact `test.question_ids` order for legacy flat tests.
 */
export function resolveActiveTestPaperSlice(
  test:
    | {
        question_ids?: string[] | null;
        sections?: unknown;
      }
    | null
    | undefined,
  allHydratedQuestions: Question[],
  selectedTrackId?: string | null
): ResolvedActiveExamPaper {
  const questionById = new Map<string, Question>();
  for (const q of allHydratedQuestions) {
    if (q?.id && !questionById.has(q.id)) {
      questionById.set(q.id, q);
    }
  }

  const normalizedSections = normalizeMockTestSections(test?.sections);
  const availableTracksMap = new Map<string, { id: string; label: string; questionCount: number }>();

  for (const sec of normalizedSections) {
    if (!sec.languageTracks) continue;
    for (const track of sec.languageTracks.tracks) {
      const presentCount = track.questionIds.filter((qId) => questionById.has(qId)).length;
      if (presentCount > 0 || questionById.size === 0) {
        availableTracksMap.set(track.id, {
          id: track.id,
          label: track.label,
          questionCount: presentCount > 0 ? presentCount : track.questionIds.length,
        });
      }
    }
  }

  const availableTracks = Array.from(availableTracksMap.values());
  const requestedTrack = typeof selectedTrackId === 'string' ? selectedTrackId.trim().toLowerCase() : '';
  const hasLanguageTrackChoice = availableTracks.length > 1;

  if (normalizedSections.length > 0 && allHydratedQuestions.length > 0) {
    const activeQuestions: Question[] = [];
    const activeQuestionIds: string[] = [];
    const seenQIds = new Set<string>();
    const resolvedSections: ResolvedExamSection[] = [];
    const paperLabelByQId: Record<string, string> = {};
    const sectionByQId: Record<string, ResolvedExamSection> = {};
    let chosenTrackId: string | null = null;

    for (const sec of normalizedSections) {
      let activeTrack: MockTestLanguageTrack | undefined;
      if (sec.languageTracks && sec.languageTracks.tracks.length > 0) {
        const candidates = sec.languageTracks.tracks;
        activeTrack =
          (requestedTrack ? candidates.find((t) => t.id === requestedTrack) : undefined) ||
          candidates.find((t) => t.id === sec.languageTracks?.defaultTrackId && (t.questionIds.some((id) => questionById.has(id)))) ||
          candidates.find((t) => t.questionIds.some((id) => questionById.has(id))) ||
          candidates[0];
        if (activeTrack && !chosenTrackId) {
          chosenTrackId = activeTrack.id;
        }
      }

      const rawSecIds = [
        ...sec.questionIds,
        ...(activeTrack ? activeTrack.questionIds : []),
      ];

      const indices: number[] = [];
      const secQuestionIds: string[] = [];
      let compulsoryPresent = 0;
      const compulsorySet = new Set(sec.questionIds);

      for (const qId of rawSecIds) {
        if (!qId || seenQIds.has(qId)) continue;
        const q = questionById.get(qId);
        if (!q) continue;
        seenQIds.add(qId);
        const idx = activeQuestions.length;
        activeQuestions.push(q);
        activeQuestionIds.push(qId);
        indices.push(idx);
        secQuestionIds.push(qId);
        if (compulsorySet.has(qId)) {
          compulsoryPresent += 1;
        }
        if (q.paper_label?.trim()) {
          paperLabelByQId[qId] = q.paper_label.trim();
        } else if (activeTrack) {
          const prefix = compulsorySet.has(qId) ? 'E' : activeTrack.id.charAt(0).toUpperCase();
          paperLabelByQId[qId] = `${prefix}-${idx + 1}`;
        } else {
          paperLabelByQId[qId] = `Q.${idx + 1}`;
        }
      }

      if (indices.length > 0) {
        const resolvedSec: ResolvedExamSection = {
          id: sec.id,
          title: sec.title,
          shortTitle: sec.shortTitle,
          role: sec.role,
          qualifyingMinPercent: sec.qualifyingMinPercent,
          qualifyingMinMarks: sec.qualifyingMinMarks,
          marksPerQuestion: sec.marksPerQuestion,
          negativeMarks: sec.negativeMarks,
          indices,
          startIndex: indices[0],
          endIndex: indices[indices.length - 1],
          questionIds: secQuestionIds,
          compulsoryCount: compulsoryPresent,
          trackId: activeTrack?.id ?? null,
          trackLabel: activeTrack?.label ?? null,
        };
        resolvedSections.push(resolvedSec);
        for (const qId of secQuestionIds) {
          sectionByQId[qId] = resolvedSec;
        }
      }
    }

    if (activeQuestions.length > 0) {
      return {
        activeQuestions,
        activeQuestionIds,
        sections: resolvedSections,
        paperLabelByQId,
        sectionByQId,
        hasLanguageTrackChoice,
        availableTracks,
        selectedTrackId: chosenTrackId,
      };
    }
  }

  // Fallback for legacy flat tests (or tests without sections)
  const orderedFallback: Question[] = [];
  const seenFallback = new Set<string>();
  const flatOrder = Array.isArray(test?.question_ids) ? test.question_ids : [];
  for (const qId of flatOrder) {
    if (typeof qId !== 'string' || seenFallback.has(qId)) continue;
    const q = questionById.get(qId);
    if (q) {
      seenFallback.add(qId);
      orderedFallback.push(q);
    }
  }
  if (orderedFallback.length === 0) {
    for (const q of allHydratedQuestions) {
      if (q?.id && !seenFallback.has(q.id)) {
        seenFallback.add(q.id);
        orderedFallback.push(q);
      }
    }
  }

  const paperLabelByQId: Record<string, string> = {};
  orderedFallback.forEach((q, idx) => {
    paperLabelByQId[q.id] = q.paper_label?.trim() || `Q.${idx + 1}`;
  });

  return {
    activeQuestions: orderedFallback,
    activeQuestionIds: orderedFallback.map((q) => q.id),
    sections: [],
    paperLabelByQId,
    sectionByQId: {},
    hasLanguageTrackChoice: false,
    availableTracks: [],
    selectedTrackId: null,
  };
}

export function isLanguageTrackSubject(subject?: string | null): boolean {
  const s = String(subject ?? '').trim().toLowerCase();
  return s === 'hindi' || s === 'urdu' || s === 'bengali';
}

/**
 * Removes synthetic import prefixes such as `[Hindi Language Question]` so bilingual/Hindi
 * stems render cleanly in Part-I Language sections.
 */
export function stripLanguageTrackStemPrefix(text?: string | null): string {
  const raw = String(text ?? '');
  if (!raw) return '';
  return raw
    .replace(/^\s*\[(?:Hindi|Urdu|Bengali|English)\s+Language\s+Question\]\s*/i, '')
    .trimStart();
}

const V1_ID_CHUNK_RE = /^([A-Za-z_-]*?)(\d+)(.*)$/;

export function compareNaturalV1Ids(a?: string | null, b?: string | null): number {
  const sa = String(a ?? '').trim();
  const sb = String(b ?? '').trim();
  if (sa === sb) return 0;
  if (!sa) return 1;
  if (!sb) return -1;

  const ma = V1_ID_CHUNK_RE.exec(sa);
  const mb = V1_ID_CHUNK_RE.exec(sb);
  if (ma && mb) {
    const prefixCmp = ma[1].localeCompare(mb[1], undefined, { sensitivity: 'base' });
    if (prefixCmp !== 0) return prefixCmp;
    const numA = parseInt(ma[2], 10);
    const numB = parseInt(mb[2], 10);
    if (numA !== numB) return numA - numB;
    return ma[3].localeCompare(mb[3], undefined, { numeric: true, sensitivity: 'base' });
  }
  return sa.localeCompare(sb, undefined, { numeric: true, sensitivity: 'base' });
}
