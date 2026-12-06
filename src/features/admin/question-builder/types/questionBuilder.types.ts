export const CANONICAL_EXAM_PREFIX = 'canonical:' as const;

export interface QuestionLightweight {
    id: string;
    v1_id: string;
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
    explanation?: any; // Just for warning validation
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
