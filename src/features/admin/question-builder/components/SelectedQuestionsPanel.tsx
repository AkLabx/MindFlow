import React, { useState, useMemo, useEffect } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { QuestionLightweight } from '../types/questionBuilder.types';
import { Trash2, AlertTriangle, ChevronDown, ChevronRight, CheckCircle2, Loader2, RefreshCw, GripVertical, CheckSquare, ListFilter, Undo2, Eye, Layers } from 'lucide-react';
import { MarkdownRenderer } from '@/components/ui/MarkdownRenderer';
import {
    BPSC_TRE_SECTION_TEMPLATES,
    compareNaturalV1Ids,
    type MockTestSectionConfig,
    type TestScoringMode,
} from '@/features/mock-tests/utils/testBlueprint';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';

interface SortableQuestionItemProps {
    question: QuestionLightweight;
    index: number;
    totalCount: number;
    isSelected: boolean;
    partBadge?: string | null;
    onToggleSelect: (id: string, checked: boolean) => void;
    onRemove: (id: string) => void;
    onPreview?: (id: string) => void;
    onMoveToPosition?: (fromIndex: number, targetPosition: number) => void;
}

const SortableQuestionItem = ({
    question,
    index,
    totalCount,
    isSelected,
    partBadge,
    onToggleSelect,
    onRemove,
    onPreview,
    onMoveToPosition,
}: SortableQuestionItemProps) => {
    const [isJumpOpen, setIsJumpOpen] = useState(false);
    const [jumpDraft, setJumpDraft] = useState(String(index + 1));
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging
    } = useSortable({ id: question.id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition: transition || 'transform 200ms cubic-bezier(0.2, 0, 0, 1)',
        zIndex: isDragging ? 50 : 'auto',
    };

    // Check for quality warnings
    const hasExplanation =
        question.schema_version === 4 ||
        Boolean(question.explanation_v4) ||
        !!question.explanation?.summary ||
        !!question.explanation?.analysis_correct ||
        !!question.explanation?.analysis_incorrect ||
        !!question.explanation?.fact;
    const hasOptions = Array.isArray(question.options) && question.options.length > 0;
    const hasCorrect = !!question.correct;

    const warnings = [];
    if (!hasExplanation) warnings.push("No explanation");
    if (!hasOptions && question.questionType !== 'Subjective') warnings.push("No options");
    if (!hasCorrect) warnings.push("No correct answer");

    return (
        <div
            ref={setNodeRef}
            style={style}
            className={`bg-white dark:bg-slate-800 p-3 rounded-xl border ${isSelected ? 'border-indigo-300 dark:border-indigo-600 ring-1 ring-indigo-500/20' : 'border-slate-200 dark:border-slate-700'} shadow-sm flex gap-2 items-start group relative transition-colors ${isDragging ? 'opacity-80 shadow-lg scale-[1.02]' : ''}`}
        >
            <div
                {...attributes}
                {...listeners}
                aria-label={`Reorder question ${index + 1}`}
                className="touch-none min-w-[36px] min-h-[44px] flex items-center justify-center cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg"
            >
                <GripVertical className="w-4 h-4" aria-hidden="true" />
            </div>

            <div className="flex flex-col gap-0.5 items-center">
                <label
                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center cursor-pointer rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700/50 transition-colors"
                    aria-label={`Select question ${index + 1}`}
                >
                    <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={(e) => onToggleSelect(question.id, e.target.checked)}
                        className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600 cursor-pointer dark:border-slate-600 dark:bg-slate-800"
                    />
                </label>
                <div className="relative">
                    <button
                        type="button"
                        onClick={() => {
                            setJumpDraft(String(index + 1));
                            setIsJumpOpen(v => !v);
                        }}
                        title="Move to specific position"
                        aria-label={`Change position of question ${index + 1}`}
                        className="text-[10px] font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-indigo-100 hover:text-indigo-700 dark:hover:bg-indigo-900/50 rounded px-1.5 py-0.5 min-w-[28px] text-center transition-colors"
                    >
                        #{index + 1}
                    </button>
                    {isJumpOpen && onMoveToPosition && (
                        <div className="absolute left-0 top-7 z-30 p-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg flex items-center gap-1">
                            <input
                                type="number"
                                min={1}
                                max={Math.max(1, totalCount)}
                                aria-label="Target position"
                                value={jumpDraft}
                                onChange={e => setJumpDraft(e.target.value)}
                                onKeyDown={e => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        const parsed = Number.parseInt(jumpDraft, 10);
                                        if (Number.isFinite(parsed)) {
                                            onMoveToPosition(index, parsed);
                                        }
                                        setIsJumpOpen(false);
                                    } else if (e.key === 'Escape') {
                                        setIsJumpOpen(false);
                                    }
                                }}
                                className="w-14 min-h-[34px] px-1.5 text-xs font-bold text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white"
                            />
                            <button
                                type="button"
                                onClick={() => {
                                    const parsed = Number.parseInt(jumpDraft, 10);
                                    if (Number.isFinite(parsed)) {
                                        onMoveToPosition(index, parsed);
                                    }
                                    setIsJumpOpen(false);
                                }}
                                className="min-h-[34px] px-2 rounded-lg bg-indigo-600 text-white text-[11px] font-bold hover:bg-indigo-500"
                            >
                                Go
                            </button>
                        </div>
                    )}
                </div>
            </div>

            <div className="flex-1 min-w-0 flex flex-col justify-center py-1">
                <div className="flex items-center gap-2 flex-wrap text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    <span className="font-mono bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-slate-700 dark:text-slate-300">
                        {question.v1_id || 'NO-ID'}
                    </span>
                    {(question.paper_label || question.paper_question_no != null) && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200 tabular-nums">
                            {question.paper_label || `Q.${question.paper_question_no}`}
                        </span>
                    )}
                    {partBadge && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200">
                            {partBadge}
                        </span>
                    )}
                    {question.subject && <span>• {question.subject}</span>}
                    {warnings.length > 0 && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800/50">
                            ⚠ {warnings.length}
                        </span>
                    )}
                </div>
                <div className="text-sm text-slate-700 dark:text-slate-200 line-clamp-2">
                    <MarkdownRenderer content={question.question} className="prose-sm" />
                </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
                {onPreview && (
                    <button
                        type="button"
                        aria-label="Preview selected question"
                        onClick={() => onPreview(question.id)}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-700/60 rounded-xl transition-all active:scale-95 h-fit shrink-0"
                        title="Preview Question"
                    >
                        <Eye className="w-4 h-4" aria-hidden="true" />
                    </button>
                )}
                <button
                    type="button"
                    aria-label="Remove question"
                    onClick={() => onRemove(question.id)}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-all active:scale-95 h-fit shrink-0"
                    title="Remove Question"
                >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
            </div>
        </div>
    );
};

interface Props {
    selectedQuestions: QuestionLightweight[];
    sections?: MockTestSectionConfig[];
    scoringMode?: TestScoringMode;
    onSectionsChange?: (sections: MockTestSectionConfig[]) => void;
    onRemove: (id: string) => void;
    onRemoveMultiple: (ids: string[]) => void;
    onRemoveAll: () => void;
    onReorder: (newOrder: QuestionLightweight[]) => void;
    onBulkSort: (newOrder: QuestionLightweight[]) => void;
    onAdvancedImport: (uuids: string) => Promise<void>;
    isImporting: boolean;
    onUndo: () => void;
    canUndo: boolean;
    onPreview?: (id: string) => void;
}

export const SelectedQuestionsPanel: React.FC<Props> = ({
    selectedQuestions,
    sections = [],
    scoringMode = 'standard',
    onSectionsChange,
    onRemove,
    onRemoveMultiple,
    onRemoveAll,
    onReorder,
    onBulkSort,
    onAdvancedImport,
    isImporting,
    onUndo,
    canUndo,
    onPreview
}) => {
    const [importText, setImportText] = useState('');
    const [showImport, setShowImport] = useState(false);
    const [showPartsOrganizer, setShowPartsOrganizer] = useState(
        () => sections.length > 0 || scoringMode === 'qualifying_plus_merit'
    );
    const [showQuality, setShowQuality] = useState(false);
    const [showStats, setShowStats] = useState(false);
    const [rightSelectedIds, setRightSelectedIds] = useState<Set<string>>(new Set());
    const [showClearConfirm, setShowClearConfirm] = useState(false);

    // Prune stale IDs from rightSelectedIds whenever selectedQuestions changes
    useEffect(() => {
        const validIds = new Set(selectedQuestions.map(q => q.id));
        setRightSelectedIds(prev => {
            if (prev.size === 0) return prev;
            let changed = false;
            const next = new Set<string>();
            prev.forEach(id => {
                if (validIds.has(id)) next.add(id);
                else changed = true;
            });
            return changed ? next : prev;
        });
    }, [selectedQuestions]);

    // Auto-open quality panel if there are issues
    useEffect(() => {
        if (selectedQuestions.length > 0) {
            const hasIssues = selectedQuestions.some(q => {
                const noExpl =
                    q.schema_version !== 4 &&
                    !q.explanation_v4 &&
                    !q.explanation?.summary &&
                    !q.explanation?.analysis_correct &&
                    !q.explanation?.analysis_incorrect &&
                    !q.explanation?.fact;
                const noOpt = (!q.options || q.options.length === 0) && q.questionType !== 'Subjective';
                const noCorr = !q.correct;
                return noExpl || noOpt || noCorr;
            });

            const ids = selectedQuestions.map(q => q.id);
            const hasDups = new Set(ids).size !== ids.length;

            if (hasIssues || hasDups) {
                setShowQuality(true);
            } else {
                setShowQuality(false);
            }
        }
    }, [selectedQuestions]);

    const handleImportSubmit = async () => {
        if (!importText.trim()) return;
        await onAdvancedImport(importText);
        setImportText('');
        setShowImport(false);
    };

    // Multi-select handlers
    const handleToggleRightSelect = (id: string, checked: boolean) => {
        setRightSelectedIds(prev => {
            const newSet = new Set(prev);
            if (checked) newSet.add(id);
            else newSet.delete(id);
            return newSet;
        });
    };

    const handleSelectAll = () => {
        if (rightSelectedIds.size === selectedQuestions.length) {
            setRightSelectedIds(new Set());
        } else {
            setRightSelectedIds(new Set(selectedQuestions.map(q => q.id)));
        }
    };

    const handleRemoveSelected = () => {
        if (rightSelectedIds.size === 0) return;
        onRemoveMultiple(Array.from(rightSelectedIds));
        setRightSelectedIds(new Set());
    };

    // DND handlers
    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: {
                distance: 5, // 5px drag distance before activation
            }
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        })
    );

    const handleDragEnd = (event: DragEndEvent) => {
        const { active, over } = event;

        if (over && active.id !== over.id) {
            const oldIndex = selectedQuestions.findIndex((q) => q.id === active.id);
            const newIndex = selectedQuestions.findIndex((q) => q.id === over.id);

            const newOrder = arrayMove(selectedQuestions, oldIndex, newIndex);
            onReorder(newOrder);
        }
    };

    // Bulk Sort Handlers
    const sortByPaperOrder = () => {
        const idxById = new Map(selectedQuestions.map((q, idx) => [q.id, idx]));
        const sorted = [...selectedQuestions].sort((a, b) => {
            const pA = a.paper_question_no ?? Number.MAX_SAFE_INTEGER;
            const pB = b.paper_question_no ?? Number.MAX_SAFE_INTEGER;
            if (pA !== pB) return pA - pB;
            const v1Cmp = compareNaturalV1Ids(a.v1_id, b.v1_id);
            if (v1Cmp !== 0) return v1Cmp;
            return (idxById.get(a.id) ?? 0) - (idxById.get(b.id) ?? 0);
        });
        onBulkSort(sorted);
    };

    const sortByNaturalV1Id = () => {
        const sorted = [...selectedQuestions].sort((a, b) =>
            compareNaturalV1Ids(a.v1_id, b.v1_id)
        );
        onBulkSort(sorted);
    };

    const reverseCurrentOrder = () => {
        onBulkSort([...selectedQuestions].reverse());
    };

    const sortBySubject = () => {
        const sorted = [...selectedQuestions].sort((a, b) => {
            const subA = a.subject || '';
            const subB = b.subject || '';
            return subA.localeCompare(subB);
        });
        onBulkSort(sorted);
    };

    const sortByDifficulty = () => {
        const diffMap: Record<string, number> = { 'Easy': 1, 'Medium': 2, 'Hard': 3 };
        const sorted = [...selectedQuestions].sort((a, b) => {
            const valA = diffMap[a.difficulty || ''] || 0;
            const valB = diffMap[b.difficulty || ''] || 0;
            return valA - valB;
        });
        onBulkSort(sorted);
    };

    const partBadgeByQId = useMemo(() => {
        const map = new Map<string, string>();
        for (const sec of sections) {
            for (const qId of sec.questionIds) {
                map.set(qId, sec.shortTitle);
            }
            if (sec.languageTracks?.tracks) {
                for (const track of sec.languageTracks.tracks) {
                    for (const qId of track.questionIds) {
                        map.set(qId, `${sec.shortTitle} (${track.id})`);
                    }
                }
            }
        }
        return map;
    }, [sections]);

    const handleAutoMapTreParts = () => {
        if (!onSectionsChange || selectedQuestions.length === 0) return;
        const hasExplicitParts = selectedQuestions.some(
            q => typeof q.paper_part === 'string' && /part/i.test(q.paper_part)
        );

        let part1Ids: string[] = [];
        let part2Ids: string[] = [];
        let part3Ids: string[] = [];

        if (hasExplicitParts) {
            for (const q of selectedQuestions) {
                const p = String(q.paper_part ?? '').toLowerCase();
                if (p.includes('part-i:') || p.includes('part i') || p.includes('part-1')) {
                    part1Ids.push(q.id);
                } else if (p.includes('part-ii:') || p.includes('part ii') || p.includes('part-2')) {
                    part2Ids.push(q.id);
                } else {
                    part3Ids.push(q.id);
                }
            }
        } else {
            part1Ids = selectedQuestions.slice(0, 30).map(q => q.id);
            part2Ids = selectedQuestions.slice(30, 70).map(q => q.id);
            part3Ids = selectedQuestions.slice(70).map(q => q.id);
        }

        const nextSections: MockTestSectionConfig[] = [
            { ...BPSC_TRE_SECTION_TEMPLATES[0], questionIds: part1Ids },
            { ...BPSC_TRE_SECTION_TEMPLATES[1], questionIds: part2Ids },
            { ...BPSC_TRE_SECTION_TEMPLATES[2], questionIds: part3Ids },
        ].filter(sec => sec.questionIds.length > 0);

        onSectionsChange(nextSections);
    };

    const handleAssignCheckedToPart = (targetPartId: string) => {
        if (!onSectionsChange || rightSelectedIds.size === 0 || sections.length === 0) return;
        const selectedSet = rightSelectedIds;
        const orderedChecked = selectedQuestions
            .filter(q => selectedSet.has(q.id))
            .map(q => q.id);

        const nextSections = sections.map(sec => {
            const stripped = sec.questionIds.filter(id => !selectedSet.has(id));
            if (sec.id !== targetPartId) {
                return { ...sec, questionIds: stripped };
            }
            const combined = new Set([...stripped, ...orderedChecked]);
            const reordered = selectedQuestions
                .filter(q => combined.has(q.id))
                .map(q => q.id);
            return { ...sec, questionIds: reordered };
        });

        onSectionsChange(nextSections);
        setRightSelectedIds(new Set());
    };

    // Stats calculation
    const stats = useMemo(() => {
        const subjects: Record<string, number> = {};
        const difficulties: Record<string, number> = {};

        let warningsCount = 0;
        const seenIds = new Set<string>();
        let dupCount = 0;

        selectedQuestions.forEach(q => {
            // Demographics
            if (q.subject) subjects[q.subject] = (subjects[q.subject] || 0) + 1;
            if (q.difficulty) difficulties[q.difficulty] = (difficulties[q.difficulty] || 0) + 1;

            // Warnings
            const noExpl =
                q.schema_version !== 4 &&
                !q.explanation_v4 &&
                !q.explanation?.summary &&
                !q.explanation?.analysis_correct &&
                !q.explanation?.analysis_incorrect &&
                !q.explanation?.fact;
            const noOpt = (!q.options || q.options.length === 0) && q.questionType !== 'Subjective';
            const noCorr = !q.correct;
            if (noExpl || noOpt || noCorr) warningsCount++;

            // Duplicates
            if (seenIds.has(q.id)) dupCount++;
            else seenIds.add(q.id);
        });

        return { subjects, difficulties, warningsCount, dupCount };
    }, [selectedQuestions]);

    return (
        <div className="flex flex-col h-full bg-slate-50 dark:bg-slate-900 border-l border-slate-200 dark:border-slate-700">
            {/* Header Toolbar (Module 1) */}
            <div className="p-3 border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-sm z-20 sticky top-0 flex flex-col gap-3">

                <div className="flex justify-between items-center">
                    <div className="flex items-center gap-3">
                        <h3 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                            Selected
                            <span className="bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300 px-2 py-0.5 rounded-full text-xs font-bold">
                                {selectedQuestions.length}
                            </span>
                        </h3>
                        {canUndo && (
                            <button
                                type="button"
                                onClick={onUndo}
                                className="min-h-[44px] px-3 flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 transition-all active:scale-95 bg-slate-100 dark:bg-slate-800 rounded-lg"
                            >
                                <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
                                Undo
                            </button>
                        )}
                    </div>

                    <div className="flex items-center gap-1.5">
                        {onSectionsChange && (
                            <button
                                type="button"
                                data-testid="toggle-parts-organizer-btn"
                                onClick={() => setShowPartsOrganizer(v => !v)}
                                className={`min-h-[44px] px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-all active:scale-95 ${showPartsOrganizer || sections.length > 0 ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
                                title="Organize Official Exam Parts"
                            >
                                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                                Parts {sections.length > 0 ? `(${sections.length})` : ''}
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setShowStats(!showStats)}
                            className={`min-h-[44px] px-2.5 rounded-lg text-xs font-medium transition-all active:scale-95 ${showStats ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
                            title="Toggle Statistics"
                        >
                            Stats
                        </button>
                        <button
                            type="button"
                            onClick={() => setShowQuality(!showQuality)}
                            className={`min-h-[44px] px-3 rounded-lg text-xs font-medium flex items-center gap-1 transition-all active:scale-95 ${showQuality ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700'}`}
                            title="Toggle Quality Panel"
                        >
                            {(stats.warningsCount > 0 || stats.dupCount > 0) && <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />}
                            Quality
                        </button>
                    </div>
                </div>

                {/* Secondary Action Bar (Module 2 & 7) */}
                {selectedQuestions.length > 0 && (
                    <div className="flex items-center justify-between bg-slate-50 dark:bg-slate-900 p-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
                        <div className="flex items-center gap-2">
                            <label className="min-h-[44px] min-w-[44px] flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer px-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
                                <input
                                    type="checkbox"
                                    checked={rightSelectedIds.size > 0 && rightSelectedIds.size === selectedQuestions.length}
                                    ref={input => {
                                      if (input) {
                                        input.indeterminate = rightSelectedIds.size > 0 && rightSelectedIds.size < selectedQuestions.length;
                                      }
                                    }}
                                    onChange={handleSelectAll}
                                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600 cursor-pointer dark:border-slate-600 dark:bg-slate-800"
                                />
                                {rightSelectedIds.size > 0 ? `${rightSelectedIds.size} Selected` : 'Select All'}
                            </label>
                        </div>

                        <div className="flex items-center gap-2">
                            {rightSelectedIds.size > 0 ? (
                                <button
                                    type="button"
                                    onClick={handleRemoveSelected}
                                    className="min-h-[44px] text-xs font-medium text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 px-3 py-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 transition-all active:scale-95 flex items-center gap-1"
                                >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    Remove
                                </button>
                            ) : (
                                <>
                                    <DropdownMenu.Root>
                                        <DropdownMenu.Trigger asChild>
                                            <button
                                                type="button"
                                                className="min-h-[44px] text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white px-3 py-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-all active:scale-95 flex items-center gap-1"
                                            >
                                                <ListFilter className="w-3.5 h-3.5" aria-hidden="true" />
                                                Sort
                                            </button>
                                        </DropdownMenu.Trigger>
                                        <DropdownMenu.Portal>
                                            <DropdownMenu.Content className="min-w-[190px] bg-white dark:bg-slate-800 rounded-lg p-1 shadow-xl border border-slate-200 dark:border-slate-700 z-50 text-sm">
                                                <DropdownMenu.Item onSelect={sortByPaperOrder} className="px-3 py-2 rounded-md outline-none cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-medium">
                                                    Paper Q# (1 → N)
                                                </DropdownMenu.Item>
                                                <DropdownMenu.Item onSelect={sortByNaturalV1Id} className="px-3 py-2 rounded-md outline-none cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200">
                                                    v1_id (Natural 1→N)
                                                </DropdownMenu.Item>
                                                <DropdownMenu.Item onSelect={reverseCurrentOrder} className="px-3 py-2 rounded-md outline-none cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700 text-indigo-600 dark:text-indigo-300 font-medium">
                                                    Reverse Current Order
                                                </DropdownMenu.Item>
                                                <DropdownMenu.Separator className="my-1 h-px bg-slate-200 dark:bg-slate-700" />
                                                <DropdownMenu.Item onSelect={sortBySubject} className="px-3 py-2 rounded-md outline-none cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200">
                                                    Sort by Subject
                                                </DropdownMenu.Item>
                                                <DropdownMenu.Item onSelect={sortByDifficulty} className="px-3 py-2 rounded-md outline-none cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200">
                                                    Sort by Difficulty
                                                </DropdownMenu.Item>
                                            </DropdownMenu.Content>
                                        </DropdownMenu.Portal>
                                    </DropdownMenu.Root>

                                    <DropdownMenu.Root>
                                        <DropdownMenu.Trigger asChild>
                                            <button
                                                type="button"
                                                className="min-h-[44px] text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white px-3 py-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 transition-all active:scale-95 flex items-center gap-1"
                                            >
                                                More
                                            </button>
                                        </DropdownMenu.Trigger>
                                        <DropdownMenu.Portal>
                                            <DropdownMenu.Content className="min-w-[140px] bg-white dark:bg-slate-800 rounded-lg p-1 shadow-xl border border-slate-200 dark:border-slate-700 z-50 text-sm">
                                                <DropdownMenu.Item
                                                    onSelect={() => setShowClearConfirm(true)}
                                                    className="px-3 py-2 rounded-md outline-none cursor-pointer hover:bg-red-50 dark:hover:bg-red-900/20 text-red-600 dark:text-red-400 font-medium"
                                                >
                                                    Clear All
                                                </DropdownMenu.Item>
                                            </DropdownMenu.Content>
                                        </DropdownMenu.Portal>
                                    </DropdownMenu.Root>
                                </>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* Part & Blueprint Organizer */}
            {showPartsOrganizer && onSectionsChange && (
                <div className="border-b border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/40 dark:bg-indigo-950/20 p-3.5 text-xs space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                            Official Exam Parts ({sections.length})
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                            <button
                                type="button"
                                data-testid="auto-map-tre-parts-btn"
                                disabled={selectedQuestions.length === 0}
                                onClick={handleAutoMapTreParts}
                                className="min-h-[36px] px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold transition-all active:scale-95"
                            >
                                Auto-Map BPSC TRE (30 / 40 / Rest)
                            </button>
                            {sections.length > 0 && (
                                <button
                                    type="button"
                                    onClick={() => onSectionsChange([])}
                                    className="min-h-[36px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 font-semibold"
                                >
                                    Clear Parts
                                </button>
                            )}
                        </div>
                    </div>

                    {sections.length === 0 ? (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            No section blueprint configured yet. Order questions 1→N below and click{' '}
                            <strong>Auto-Map BPSC TRE</strong> to create Part-I (Qualifying), Part-II (GS), and Part-III (Subject).
                        </p>
                    ) : (
                        <div className="space-y-1.5">
                            {sections.map(sec => (
                                <div
                                    key={sec.id}
                                    className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700"
                                >
                                    <div className="min-w-0">
                                        <div className="font-bold text-slate-800 dark:text-slate-100 truncate">
                                            {sec.title}
                                        </div>
                                        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
                                            <span>{sec.questionIds.length} Qs</span>
                                            <span>·</span>
                                            <span className={sec.role === 'qualifying' ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-emerald-600 dark:text-emerald-400 font-semibold'}>
                                                {sec.role === 'qualifying'
                                                    ? `Qualifying (Min ${sec.qualifyingMinMarks ?? `${sec.qualifyingMinPercent ?? 30}%`})`
                                                    : sec.role === 'merit'
                                                      ? 'Merit Counting'
                                                      : 'Standard'}
                                            </span>
                                            {sec.languageTracks && sec.languageTracks.tracks.length > 0 && (
                                                <span>· {sec.languageTracks.tracks.length} Track(s)</span>
                                            )}
                                        </div>
                                    </div>
                                    {rightSelectedIds.size > 0 && (
                                        <button
                                            type="button"
                                            onClick={() => handleAssignCheckedToPart(sec.id)}
                                            className="min-h-[34px] px-2 rounded-md bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-700 font-bold hover:bg-indigo-100"
                                        >
                                            Assign {rightSelectedIds.size} Here
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* Statistics Panel (Module 4) */}
            {showStats && selectedQuestions.length > 0 && (
                <div className="border-b border-slate-200 dark:border-slate-700 bg-blue-50/50 dark:bg-blue-900/10 p-4 text-xs">
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <div className="text-slate-500 font-semibold mb-1 uppercase tracking-wider text-[10px]">Overview</div>
                            <div className="flex justify-between py-0.5"><span className="text-slate-600 dark:text-slate-400">Total Count:</span><span className="font-bold text-slate-900 dark:text-white">{selectedQuestions.length}</span></div>
                            <div className="flex justify-between py-0.5"><span className="text-slate-600 dark:text-slate-400">Est. Marks:</span><span className="font-bold text-slate-900 dark:text-white">{selectedQuestions.length}</span></div>
                        </div>

                        <div>
                            <div className="text-slate-500 font-semibold mb-1 uppercase tracking-wider text-[10px]">Difficulty</div>
                            {Object.keys(stats.difficulties).length === 0 ? <span className="text-slate-400">N/A</span> :
                                Object.entries(stats.difficulties).map(([k, v]) => (
                                    <div key={k} className="flex justify-between py-0.5"><span className="text-slate-600 dark:text-slate-400">{k}:</span><span className="font-medium text-slate-900 dark:text-white">{v}</span></div>
                                ))
                            }
                        </div>
                    </div>

                    <div className="mt-3 space-y-2.5">
                        <div>
                            <div className="text-slate-500 font-semibold mb-1.5 uppercase tracking-wider text-[10px]">
                                Difficulty Mix
                            </div>
                            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex">
                                {Object.entries(stats.difficulties).map(([k, v]) => {
                                    const pct = Math.max(2, Math.round((v / selectedQuestions.length) * 100));
                                    const barColor =
                                        k.toLowerCase() === 'easy'
                                            ? 'bg-emerald-500'
                                            : k.toLowerCase() === 'hard'
                                              ? 'bg-rose-500'
                                              : 'bg-amber-500';
                                    return (
                                        <div
                                            key={k}
                                            title={`${k}: ${v} (${pct}%)`}
                                            style={{ width: `${pct}%` }}
                                            className={barColor}
                                        />
                                    );
                                })}
                            </div>
                        </div>

                        <div>
                            <div className="text-slate-500 font-semibold mb-1 uppercase tracking-wider text-[10px]">Subjects</div>
                            <div className="flex gap-2 flex-wrap">
                                {Object.keys(stats.subjects).length === 0 ? <span className="text-slate-400">N/A</span> :
                                    Object.entries(stats.subjects)
                                        .sort((a, b) => b[1] - a[1])
                                        .map(([k, v]) => {
                                            const pct = Math.round((v / selectedQuestions.length) * 100);
                                            return (
                                                <span key={k} className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-1 rounded-md text-slate-700 dark:text-slate-300 shadow-sm">
                                                    {k}: <strong>{v}</strong> <span className="text-slate-400">({pct}%)</span>
                                                </span>
                                            );
                                        })
                                }
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Quality Panel (Module 5) */}
            {showQuality && selectedQuestions.length > 0 && (
                <div className="border-b border-amber-200 dark:border-amber-900/50 bg-amber-50/50 dark:bg-amber-900/10 p-4 text-xs">
                    <div className="text-amber-800 dark:text-amber-500 font-bold mb-2 flex items-center gap-1.5 uppercase tracking-wider text-[10px]">
                        <AlertTriangle className="w-3.5 h-3.5" /> Quality Report
                    </div>

                    <ul className="space-y-1.5">
                        {stats.dupCount > 0 ? (
                            <li className="flex gap-2 text-red-600 dark:text-red-400 font-medium">
                                <span>❌</span> {stats.dupCount} Duplicate ID{stats.dupCount > 1 ? 's' : ''} detected. Must remove before publishing.
                            </li>
                        ) : (
                            <li className="flex gap-2 text-emerald-600 dark:text-emerald-400 font-medium">
                                <span>✔</span> No duplicate IDs found.
                            </li>
                        )}

                        {stats.warningsCount > 0 ? (
                            <li className="flex gap-2 text-amber-700 dark:text-amber-400">
                                <span>⚠</span> {stats.warningsCount} question{stats.warningsCount > 1 ? 's' : ''} missing explanations, options, or correct answers.
                            </li>
                        ) : (
                            <li className="flex gap-2 text-emerald-600 dark:text-emerald-400 font-medium">
                                <span>✔</span> All questions have basic metadata.
                            </li>
                        )}
                    </ul>
                </div>
            )}

            {/* Advanced Import Accordion */}
            <div className="border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/80">
                <button
                    type="button"
                    onClick={() => setShowImport(!showImport)}
                    className="w-full min-h-[44px] flex items-center justify-between p-3 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-all active:scale-95"
                >
                    <span className="flex items-center gap-2">
                        <RefreshCw className="w-4 h-4 text-slate-400" aria-hidden="true" />
                        Advanced UUID Import
                    </span>
                    {showImport ? <ChevronDown className="w-4 h-4" aria-hidden="true" /> : <ChevronRight className="w-4 h-4" aria-hidden="true" />}
                </button>

                {showImport && (
                    <div className="p-4 pt-0 space-y-3 animate-in slide-in-from-top-2 duration-200">
                        <div className="text-xs text-slate-500 dark:text-slate-400 bg-blue-50 dark:bg-blue-900/20 p-2.5 rounded-lg border border-blue-100 dark:border-blue-800/50">
                            Paste comma-separated UUIDs. They will be validated, fetched, and visually merged below.
                        </div>
                        <textarea
                            rows={3}
                            value={importText}
                            onChange={e => setImportText(e.target.value)}
                            placeholder="e.g. 123e4567-e89b-12d3-a456-426614174000..."
                            className="w-full text-xs font-mono p-3 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:ring-2 focus:ring-indigo-500 outline-none"
                            disabled={isImporting}
                        />
                        <button
                            type="button"
                            onClick={handleImportSubmit}
                            disabled={isImporting || !importText.trim()}
                            className="w-full min-h-[44px] py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition-all active:scale-95 flex justify-center items-center gap-2"
                        >
                            {isImporting ? (
                                <><Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Importing...</>
                            ) : (
                                'Import & Merge'
                            )}
                        </button>
                    </div>
                )}
            </div>

            {/* Selected List with Drag & Drop */}
            <div className="flex-1 overflow-y-auto p-4 min-h-0 relative">
                {selectedQuestions.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-slate-400 space-y-4 p-8 text-center animate-in fade-in">
                        <CheckCircle2 className="w-12 h-12 text-slate-200 dark:text-slate-700" />
                        <p className="text-sm">No questions selected yet.<br/>Search and select questions from the left panel.</p>
                    </div>
                ) : (
                    <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleDragEnd}
                    >
                        <SortableContext
                            items={selectedQuestions.map(q => q.id)}
                            strategy={verticalListSortingStrategy}
                        >
                            <div className="space-y-3 pb-12">
                                {selectedQuestions.map((q, index) => (
                                    <SortableQuestionItem
                                        key={q.id}
                                        question={q}
                                        index={index}
                                        totalCount={selectedQuestions.length}
                                        isSelected={rightSelectedIds.has(q.id)}
                                        partBadge={partBadgeByQId.get(q.id) ?? q.paper_part ?? null}
                                        onToggleSelect={handleToggleRightSelect}
                                        onRemove={onRemove}
                                        onPreview={onPreview}
                                        onMoveToPosition={(fromIdx, targetPos) => {
                                            const boundedTo = Math.max(0, Math.min(selectedQuestions.length - 1, Math.trunc(targetPos) - 1));
                                            if (boundedTo === fromIdx) return;
                                            const nextOrder = arrayMove(selectedQuestions, fromIdx, boundedTo);
                                            onReorder(nextOrder);
                                        }}
                                    />
                                ))}
                            </div>
                        </SortableContext>
                    </DndContext>
                )}
            </div>

            <ConfirmDialog
                isOpen={showClearConfirm}
                onClose={() => setShowClearConfirm(false)}
                onConfirm={() => {
                    setShowClearConfirm(false);
                    onRemoveAll();
                }}
                title="Clear All Questions"
                message="Are you sure you want to remove all selected questions?"
                confirmText="Clear All"
                confirmStyle="danger"
            />
        </div>
    );
};
