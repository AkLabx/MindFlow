export const CANONICAL_EXAM_PREFIX = 'canonical:' as const;

export type QuestionSortMode = 'newest' | 'oldest' | 'paper_order' | 'v1_id';

export interface QuestionLightweight {
    id: string;
    v1_id: string;
    paper_part?: string | null;
    paper_question_no?: number | null;
    paper_label?: string | null;
    question: string;
    subject: string | null;
    topic?: string | null;
    subTopic?: string | null;
    difficulty: string | null;
    examName: string | null;
    examYear: number | null;
    examDateShift?: string | null;
    questionType: string | null;
    tags: string[];
    schema_version?: 1 | 4 | null;
    explanation?: any; // Just for warning validation
    explanation_v4?: any; // Just for warning validation / preview summary
    options?: any; // Just for warning validation
    correct?: string; // Just for warning validation
    question_hi?: string | null;
    options_hi?: any;
    question_image_url?: string | null;
    question_source?: string | null;
    status?: string | null;
}

export interface QuestionFilterParams {
    search?: string;
    subject?: string;
    subjects?: string[];
    difficulty?: string;
    difficulties?: string[];
    /** Accepts `'canonical:<examId>'` (e.g., `'canonical:bpsc'`) or a raw DB `examName`. */
    examName?: string;
    examNames?: string[];
    examYear?: number;
    examYears?: number[];
    topic?: string;
    topics?: string[];
    subTopic?: string;
    subTopics?: string[];
    examDateShift?: string;
    examDateShifts?: string[];
    tags?: string[];
    questionType?: string;
    questionTypes?: string[];
    questionSources?: string[];
    statuses?: string[];
    hasImage?: boolean;
    missingQualityOnly?: boolean;
    excludeSelected?: boolean;
    excludeIds?: string[];
    sortBy?: QuestionSortMode;
}

export interface FilterOptions {
    subjects: string[];
    difficulties: string[];
    examNames: string[];
    examYears: number[];
    topics: string[];
    subTopics: string[];
    examDateShifts: string[];
    tags?: string[];
    questionTypes?: string[];
}
