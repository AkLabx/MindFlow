import type React from 'react';
import type { Question } from '@/types/models';
import type {
    PreparedMockActiveAttemptState,
    PreparedMockPaletteStatus,
} from '../../api/mockTestsApi';
import type { ResolvedExamSection } from '../../utils/testBlueprint';
import type { ExamClockStore } from './ExamCountdownClock';

export type CbtInterfaceSkin =
    | 'bpsc_default'
    | 'ssc_cgl_tcs_ion'
    | 'ssc_cgl_eduquity'
    | 'mindflow_quiz';
export type SscCglCbtSkin = 'ssc_cgl_tcs_ion' | 'ssc_cgl_eduquity';
export interface CbtSkinOptionItem {
    id: CbtInterfaceSkin;
    title: string;
    shortTitle: string;
    desc: string;
    badge?: string;
}
export type LanguageViewMode = 'bilingual' | 'en' | 'hi';
export type PaletteFilterMode = 'all' | 'unanswered' | 'marked';

export interface PaletteCountsSummary {
    answered: number;
    notAnswered: number;
    markedForReview: number;
    answeredAndMarked: number;
    notVisited: number;
}

export interface PaletteFilterItem {
    question: Question;
    index: number;
    status: PreparedMockPaletteStatus;
}

export interface CbtSectionSummary {
    id: string;
    name: string;
    shortName?: string;
    role?: 'qualifying' | 'merit' | 'standard';
    startIndex: number;
    indices: number[];
    totalCount: number;
    answeredCount: number;
    markedCount: number;
    answeredAndMarkedCount: number;
    notAnsweredCount: number;
    notVisitedCount: number;
}

export interface ExamRunnerSkinProps {
    test: any;
    questions: Question[];
    attemptState: PreparedMockActiveAttemptState;
    currentIndex: number;
    activeQuestion: Question;
    selectedAnswer: string | undefined;
    isCurrentMarked: boolean;
    isInstantAnswerMode?: boolean;
    isAnswerChecked?: boolean;
    activePaletteStatus: PreparedMockPaletteStatus;
    paletteCounts: PaletteCountsSummary;
    filteredPaletteItems: PaletteFilterItem[];
    paletteFilter: PaletteFilterMode;
    setPaletteFilter: (filter: PaletteFilterMode) => void;
    sections: CbtSectionSummary[];
    paperLabelByQId?: Record<string, string>;
    languageMode: LanguageViewMode;
    onCycleLanguage: () => void;
    setLanguageMode: (mode: LanguageViewMode) => void;
    hasHindiContent: boolean;
    zoomScale: number;
    setZoomScale: (updater: number | ((prev: number) => number)) => void;
    studentName: string;
    studentId: string | null;
    isOfflineMode: boolean;
    isSubmitting: boolean;
    isPaletteDrawerOpen: boolean;
    setIsPaletteDrawerOpen: (open: boolean) => void;
    isExitDialogOpen: boolean;
    setIsExitDialogOpen: (open: boolean) => void;
    isSubmitDialogOpen: boolean;
    setIsSubmitDialogOpen: (open: boolean) => void;
    formatCountdown: (totalSeconds: number) => string;
    clockStore?: ExamClockStore | null;
    onSelectOption: (optionValue: string) => void;
    onToggleMarkForReview: () => void;
    onClearResponse: () => void;
    onSaveAndNext: () => void;
    onPrevious: () => void;
    onJumpToIndex: (index: number) => void;
    onConfirmPauseAndExit: () => void;
    onConfirmSubmit: (autoSubmitted?: boolean) => void;
    adminSortSlot?: React.ReactNode;
    isAdminControlsEnabled?: boolean;
    onQuestionUpdated?: (updatedQuestion: Question) => void;
    onEditModalOpenChange?: (isOpen: boolean) => void;
}

export const SSC_CGL_CBT_SKIN_STORAGE_KEY = 'mindflow_ssc_cgl_cbt_skin_v1';

export const isSscCglContext = (test: any): boolean => {
    if (!test || typeof test !== 'object') return false;
    const seriesObj = test.mock_series ?? test.test_series ?? {};
    const catObj = seriesObj.mock_categories ?? seriesObj.exam_categories ?? {};
    const haystack = [
        test.name,
        test.series_name,
        test.category_name,
        seriesObj.name,
        seriesObj.slug,
        catObj.name,
    ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

    return /\bssc\b[\s_-]*cgl\b/.test(haystack) || haystack.includes('ssc cgl');
};

/**
 * Returns true ONLY for pen-and-paper state PCS exams (BPSC / UPPSC) where
 * students physically cross out eliminated options on question booklets.
 * Strictly returns false for SSC CGL CBT and other pure-CBT exams.
 */
export const isPenPaperExamContext = (context: any): boolean => {
    if (!context || typeof context !== 'object') return false;
    if (isSscCglContext(context)) return false;

    const seriesObj = context.mock_series ?? context.test_series ?? {};
    const catObj = seriesObj.mock_categories ?? seriesObj.exam_categories ?? {};
    const haystack = [
        context.name,
        context.quizName,
        context.examName,
        context.series_name,
        context.category_name,
        seriesObj.name,
        seriesObj.slug,
        catObj.name,
    ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

    return /\bbpsc\b|\bup\s*psc\b|\buppcs\b|\bup\s*pcs\b/.test(haystack);
};

export const getPreferredSscCglSkin = (): SscCglCbtSkin => {
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            const raw = window.localStorage.getItem(SSC_CGL_CBT_SKIN_STORAGE_KEY);
            if (raw === 'ssc_cgl_eduquity') return 'ssc_cgl_eduquity';
        }
    } catch {
        // Ignore storage errors
    }
    return 'ssc_cgl_tcs_ion';
};

export const setPreferredSscCglSkin = (skin: SscCglCbtSkin): void => {
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(SSC_CGL_CBT_SKIN_STORAGE_KEY, skin);
        }
    } catch {
        // Ignore storage errors
    }
};

export const resolveDefaultExamCbtSkin = (test: any): Exclude<CbtInterfaceSkin, 'mindflow_quiz'> => {
    if (!isSscCglContext(test)) {
        return 'bpsc_default';
    }
    return getPreferredSscCglSkin();
};

export const getAvailableCbtSkinOptions = (test: any): CbtSkinOptionItem[] => {
    if (isSscCglContext(test)) {
        return [
            {
                id: 'ssc_cgl_eduquity',
                title: 'New Pattern (Eduquity)',
                shortTitle: 'New Pattern (Eduquity)',
                desc: 'Left-docked navigator, live verified shield, Green/Red/Blue palette & A-/A+ zoom bar',
            },
            {
                id: 'ssc_cgl_tcs_ion',
                title: 'Old Pattern (TCS iON)',
                shortTitle: 'Old Pattern (TCS iON)',
                desc: 'Classic navy header, collapsible right 5-symbol palette & top section tabs',
            },
        ];
    }

    return [
        {
            id: 'bpsc_default',
            title: 'Standard Exam CBT',
            shortTitle: 'Standard CBT',
            desc: 'Official exam-style bilingual CBT workspace with right-side 5-symbol Question Palette & crash-safe sync',
            badge: 'Default',
        },
    ];
};

export const resolveExamCbtSkin = (params: {
    test: any;
    requestedSkin?: unknown;
}): CbtInterfaceSkin => {
    if (!isSscCglContext(params.test)) {
        return 'bpsc_default';
    }
    if (params.requestedSkin === 'ssc_cgl_eduquity' || params.requestedSkin === 'ssc_cgl_tcs_ion') {
        return params.requestedSkin;
    }
    return getPreferredSscCglSkin();
};

export const getPaletteStatusBadgeLabel = (status: PreparedMockPaletteStatus): string => {
    switch (status) {
        case 'answered':
            return 'Answered';
        case 'answered_and_marked':
            return 'Answered & Marked';
        case 'marked_for_review':
            return 'Marked for Review';
        case 'not_answered':
            return 'Not Answered';
        default:
            return 'Not Visited';
    }
};

export const buildCbtSections = (
    questions: Question[],
    attemptState: PreparedMockActiveAttemptState,
    resolveStatus: (questionId: string, state: PreparedMockActiveAttemptState) => PreparedMockPaletteStatus,
    resolvedPaperSections?: ResolvedExamSection[] | null
): CbtSectionSummary[] => {
    const computeSectionCounts = (indices: number[]) => {
        let answeredCount = 0;
        let markedCount = 0;
        let answeredAndMarkedCount = 0;
        let notAnsweredCount = 0;
        let notVisitedCount = 0;

        for (const qIdx of indices) {
            const q = questions[qIdx];
            if (!q) continue;
            const st = resolveStatus(q.id, attemptState);
            if (st === 'answered') answeredCount += 1;
            else if (st === 'marked_for_review') markedCount += 1;
            else if (st === 'answered_and_marked') answeredAndMarkedCount += 1;
            else if (st === 'not_answered') notAnsweredCount += 1;
            else notVisitedCount += 1;
        }
        return {
            totalCount: indices.length,
            answeredCount,
            markedCount,
            answeredAndMarkedCount,
            notAnsweredCount,
            notVisitedCount,
        };
    };

    if (Array.isArray(resolvedPaperSections) && resolvedPaperSections.length > 0) {
        const mapped = resolvedPaperSections
            .filter((sec) => sec.indices.length > 0)
            .map((sec) => ({
                id: sec.id,
                name: sec.title,
                shortName: sec.shortTitle,
                role: sec.role,
                startIndex: sec.indices[0] ?? 0,
                indices: sec.indices,
                ...computeSectionCounts(sec.indices),
            }));
        if (mapped.length > 0) {
            return mapped;
        }
    }

    const order: string[] = [];
    const byName = new Map<string, number[]>();

    questions.forEach((q, idx) => {
        const rawLabel =
            String(
                (q as any)?.subject ??
                    (q as any)?.subjectName ??
                    (q as any)?.section ??
                    ''
            ).trim() || 'General Assessment';
        if (!byName.has(rawLabel)) {
            order.push(rawLabel);
            byName.set(rawLabel, []);
        }
        byName.get(rawLabel)!.push(idx);
    });

    return order.map((name, sIdx) => {
        const indices = byName.get(name) || [];
        return {
            id: `section-${sIdx}`,
            name,
            startIndex: indices[0] ?? 0,
            indices,
            ...computeSectionCounts(indices),
        };
    });
};
