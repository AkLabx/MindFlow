import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bookmark, ChevronDown, ChevronUp, X } from 'lucide-react';
import { NativeDialog } from '@/components/ui/NativeDialog';
import { triggerHaptic } from '@/lib/haptics';
import {
    stripLanguageTrackStemPrefix,
    type ResolvedExamSection,
} from '../utils/testBlueprint';
import type { Question } from '@/types/models';
import { resolveQuestionOptionKeyV4 } from '@/features/quiz/utils/quizV4Adapter';

export interface QuestionMapDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    questions: Question[];
    filteredQuestionIds: Set<string>;
    activeQuestionId: string | null;
    userAnswers: Record<string, string>;
    isQuestionSaved: (q: Question) => boolean;
    globalIndexById: Map<string, number>;
    sections?: ResolvedExamSection[];
    paperLabelByQId?: Record<string, string>;
    onSelectQuestion: (questionId: string) => void;
}

const stripMarkupForPreview = (raw: string): string => {
    if (!raw) return '';
    return raw
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/\$\$[\s\S]*?\$\$/g, ' ')
        .replace(/\$[^$]*\$/g, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/[*_`>#~]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
};

interface QuestionSectionGroup {
    key: string;
    title: string;
    items: Question[];
    savedCount: number;
    correctCount: number;
    incorrectCount: number;
    unansweredCount: number;
    progressPct: number;
}

/**
 * Right-side slide-over Question Map Drawer (`SS 4` expanded & `SS 5` folded accordion states)
 * triggered from the top header hamburger menu.
 */
export const QuestionMapDrawer: React.FC<QuestionMapDrawerProps> = ({
    isOpen,
    onClose,
    questions,
    filteredQuestionIds,
    activeQuestionId,
    userAnswers,
    isQuestionSaved,
    globalIndexById,
    sections: blueprintSections,
    paperLabelByQId,
    onSelectQuestion,
}) => {
    const sections = useMemo<QuestionSectionGroup[]>(() => {
        const groupedEntries: Array<{ key: string; title: string; items: Question[] }> = [];

        if (Array.isArray(blueprintSections) && blueprintSections.length > 0) {
            const qById = new Map(questions.map((q) => [q.id, q]));
            for (const sec of blueprintSections) {
                const items = sec.questionIds
                    .map((id) => qById.get(id))
                    .filter((q): q is Question => Boolean(q && filteredQuestionIds.has(q.id)));
                if (items.length > 0) {
                    groupedEntries.push({
                        key: sec.id,
                        title: sec.title,
                        items,
                    });
                }
            }
        } else {
            const subjectCounts = new Map<string, number>();
            for (const q of questions) {
                const label = (q.subject || q.classification?.subject || 'Test').trim() || 'Test';
                subjectCounts.set(label, (subjectCounts.get(label) ?? 0) + 1);
            }

            const hasMultipleSubjects = subjectCounts.size > 1;
            const groupedMap = new Map<string, Question[]>();

            for (const q of questions) {
                if (!filteredQuestionIds.has(q.id)) continue;
                const title = hasMultipleSubjects
                    ? (q.subject || q.classification?.subject || 'General').trim() || 'General'
                    : 'Test';
                const list = groupedMap.get(title) ?? [];
                list.push(q);
                groupedMap.set(title, list);
            }

            for (const [title, items] of groupedMap.entries()) {
                groupedEntries.push({ key: title, title, items });
            }
        }

        const result: QuestionSectionGroup[] = [];
        for (const { key, title, items } of groupedEntries) {
            let savedCount = 0;
            let correctCount = 0;
            let incorrectCount = 0;
            let unansweredCount = 0;

            for (const q of items) {
                if (isQuestionSaved(q)) savedCount += 1;
                const key = resolveQuestionOptionKeyV4(q);
                if (key.isDeleted) continue;
                const ans = userAnswers[q.id];
                const hasAns = Boolean(ans && String(ans).trim() !== '');
                if (!hasAns) {
                    unansweredCount += 1;
                } else if (key.isAnswerCorrect(ans)) {
                    correctCount += 1;
                } else {
                    incorrectCount += 1;
                }
            }

            const attempted = correctCount + incorrectCount;
            const evaluableTotal = correctCount + incorrectCount + unansweredCount;
            const progressPct = evaluableTotal > 0 ? Math.round((attempted / evaluableTotal) * 100) : 0;

            result.push({
                key,
                title,
                items,
                savedCount,
                correctCount,
                incorrectCount,
                unansweredCount,
                progressPct,
            });
        }
        return result;
    }, [blueprintSections, filteredQuestionIds, isQuestionSaved, questions, userAnswers]);

    const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
    const sectionKeysSignature = useMemo(() => sections.map((s) => s.key).join('|'), [sections]);
    const prevOpenRef = useRef(false);
    const prevActiveQuestionIdRef = useRef<string | null>(activeQuestionId);
    const prevSectionKeysRef = useRef<string>(sectionKeysSignature);

    // Default expand section containing active question only when drawer opens, active question changes, or section set changes
    useEffect(() => {
        const wasOpen = prevOpenRef.current;
        prevOpenRef.current = isOpen;
        if (!isOpen || sections.length === 0) return;

        const justOpened = !wasOpen;
        const activeChanged = prevActiveQuestionIdRef.current !== activeQuestionId;
        const keysChanged = prevSectionKeysRef.current !== sectionKeysSignature;

        prevActiveQuestionIdRef.current = activeQuestionId;
        prevSectionKeysRef.current = sectionKeysSignature;

        if (!justOpened && !activeChanged && !keysChanged) return;

        const next: Record<string, boolean> = {};
        let matchedAny = false;
        for (const sec of sections) {
            const hasActive = Boolean(
                activeQuestionId && sec.items.some((q) => q.id === activeQuestionId)
            );
            next[sec.key] = hasActive;
            if (hasActive) matchedAny = true;
        }
        if (!matchedAny) {
            next[sections[0].key] = true;
        }
        setExpandedKeys(next);
    }, [activeQuestionId, isOpen, sections, sectionKeysSignature]);

    const toggleSection = (key: string) => {
        triggerHaptic('light');
        setExpandedKeys((prev) => ({
            ...prev,
            [key]: !prev[key],
        }));
    };

    return (
        <NativeDialog
            isOpen={isOpen}
            onClose={onClose}
            variant="drawer-right"
            ariaLabelledBy="question-map-drawer-title"
            dataTestId="question-map-drawer"
            className="w-[86vw] max-w-[360px]"
            panelClassName="h-full w-full bg-white dark:bg-slate-900 flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-2xl"
        >
            {/* Persistent Top Drawer Header — Close button stays reachable on multi-section papers */}
            <div className="shrink-0 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2">
                <div className="min-w-0">
                    <h2
                        id="question-map-drawer-title"
                        className="text-sm font-black text-slate-900 dark:text-white truncate"
                    >
                        Question Map Navigation
                    </h2>
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                        {questions.length} {questions.length === 1 ? 'question' : 'questions'}
                        {sections.length > 1 ? ` • ${sections.length} sections` : ''}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close question map"
                    data-testid="drawer-close-btn"
                    className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center active:scale-95 touch-manipulation cursor-pointer shrink-0"
                >
                    <X className="w-5 h-5" aria-hidden="true" />
                </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
                {sections.length === 0 ? (
                    <div className="p-6 text-center space-y-3">
                        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                            No questions match the selected filters.
                        </p>
                        <button
                            type="button"
                            onClick={onClose}
                            className="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 active:scale-95 touch-manipulation cursor-pointer"
                        >
                            Close
                        </button>
                    </div>
                ) : (
                    sections.map((section, idx) => {
                        const isExpanded = Boolean(expandedKeys[section.key]);
                        return (
                            <div key={section.key} className="bg-white dark:bg-slate-900">
                                {/* Sticky Accordion Header (SS 4 Expanded / SS 5 Folded) */}
                                <div className="px-4 pt-3.5 pb-3 border-b border-slate-100 dark:border-slate-800 space-y-2.5 sticky top-0 z-10 bg-white dark:bg-slate-900">
                                    <div className="flex items-center justify-between gap-2">
                                        <button
                                            type="button"
                                            aria-expanded={isExpanded}
                                            data-testid={`drawer-section-toggle-${idx}`}
                                            onClick={() => toggleSection(section.key)}
                                            className="flex-1 min-h-[44px] flex items-center justify-between gap-2 text-left active:scale-[0.99] touch-manipulation cursor-pointer"
                                        >
                                            <span className="text-[15px] font-semibold text-slate-900 dark:text-white truncate">
                                                {section.title}
                                            </span>
                                            {isExpanded ? (
                                                <ChevronUp
                                                    className="w-4 h-4 text-slate-500 shrink-0"
                                                    aria-hidden="true"
                                                />
                                            ) : (
                                                <ChevronDown
                                                    className="w-4 h-4 text-slate-500 shrink-0"
                                                    aria-hidden="true"
                                                />
                                            )}
                                        </button>
                                    </div>

                                    {/* Attempt Progress Bar */}
                                    <div
                                        aria-hidden="true"
                                        className="w-full h-[3px] rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden"
                                    >
                                        <div
                                            className="h-full bg-indigo-600 dark:bg-indigo-500 transition-all duration-300"
                                            style={{ width: `${section.progressPct}%` }}
                                        />
                                    </div>

                                    {/* Inline Counts: Bookmark | Green | Red | Gray */}
                                    <div
                                        data-testid={`drawer-section-counts-${idx}`}
                                        className="flex items-center gap-4 text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums"
                                    >
                                        <span className="inline-flex items-center gap-1.5">
                                            <Bookmark
                                                className="w-3.5 h-3.5 fill-indigo-500 text-indigo-500"
                                                aria-hidden="true"
                                            />
                                            <span>{section.savedCount}</span>
                                        </span>
                                        <span className="inline-flex items-center gap-1.5">
                                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                                            <span>{section.correctCount}</span>
                                        </span>
                                        <span className="inline-flex items-center gap-1.5">
                                            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" />
                                            <span>{section.incorrectCount}</span>
                                        </span>
                                        <span className="inline-flex items-center gap-1.5">
                                            <span className="w-2.5 h-2.5 rounded-full bg-slate-400 dark:bg-slate-600 inline-block" />
                                            <span>{section.unansweredCount}</span>
                                        </span>
                                    </div>
                                </div>

                                {/* Hairline-Divided Question List */}
                                {isExpanded && (
                                    <div
                                        data-testid={`drawer-section-list-${idx}`}
                                        className="divide-y divide-slate-100 dark:divide-slate-800"
                                    >
                                        {section.items.map((q) => {
                                            const gNum = (globalIndexById.get(q.id) ?? 0) + 1;
                                            const key = resolveQuestionOptionKeyV4(q);
                                            const ans = userAnswers[q.id];
                                            const hasAns = Boolean(ans && String(ans).trim() !== '');
                                            const isCorrect = !key.isDeleted && hasAns && key.isAnswerCorrect(ans);
                                            const circleCls = key.isDeleted
                                                ? 'bg-slate-300 dark:bg-slate-600 text-slate-800 dark:text-slate-100 ring-1 ring-slate-400/60'
                                                : !hasAns
                                                  ? 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                                                  : isCorrect
                                                    ? 'bg-emerald-500 text-white'
                                                    : 'bg-rose-500 text-white';

                                            const isActive = activeQuestionId === q.id;
                                            const rawStem = stripLanguageTrackStemPrefix(q.question || '') || q.question_hi || '';
                                            const preview = stripMarkupForPreview(rawStem);
                                            const pLabel = paperLabelByQId?.[q.id] || q.paper_label;

                                            return (
                                                <button
                                                    key={q.id}
                                                    type="button"
                                                    data-testid={`drawer-question-row-${gNum}`}
                                                    onClick={() => {
                                                        triggerHaptic('light');
                                                        onSelectQuestion(q.id);
                                                        onClose();
                                                    }}
                                                    className={`w-full px-4 py-3.5 flex items-start gap-3 text-left transition-colors active:bg-slate-100 dark:active:bg-slate-800 touch-manipulation cursor-pointer ${
                                                        isActive
                                                            ? 'bg-indigo-50/70 dark:bg-indigo-950/30 border-l-2 border-l-indigo-600'
                                                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                                                    }`}
                                                >
                                                    <span
                                                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 tabular-nums mt-0.5 ${circleCls}`}
                                                    >
                                                        {gNum}
                                                    </span>
                                                    <div className="min-w-0 flex-1 space-y-0.5">
                                                        {((pLabel && pLabel !== `Q.${gNum}`) || isQuestionSaved(q) || key.isDeleted) && (
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                {pLabel && pLabel !== `Q.${gNum}` && (
                                                                    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                                                                        {pLabel}
                                                                    </span>
                                                                )}
                                                                {key.isDeleted && (
                                                                    <span
                                                                        data-testid={`drawer-deleted-badge-${gNum}`}
                                                                        className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 text-[10px] font-bold"
                                                                    >
                                                                        Deleted
                                                                    </span>
                                                                )}
                                                                {isQuestionSaved(q) && (
                                                                    <Bookmark
                                                                        aria-label="Saved"
                                                                        className="w-3.5 h-3.5 fill-amber-500 text-amber-500 shrink-0"
                                                                    />
                                                                )}
                                                            </div>
                                                        )}
                                                        <span className="block text-[13px] leading-relaxed text-slate-600 dark:text-slate-300 line-clamp-3">
                                                            {preview || `Question ${gNum}`}
                                                        </span>
                                                    </div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    })
                )}
            </div>
        </NativeDialog>
    );
};
