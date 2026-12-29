import React, { useId, useMemo, useState } from 'react';
import {
    AlertCircle,
    ArrowDown,
    ArrowUp,
    Plus,
    RefreshCw,
    Save,
    Settings,
    X,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNotification } from '@/stores/useNotificationStore';
import {
    getAiTaskConfig,
    isFreeOpenRouterModelId,
    updateAiTaskConfig,
} from '../services/enrichmentAdminService';
import type { AiTaskConfig } from '../types/enrichmentAdmin';

type ModelBadgeInfo = {
    label: string;
    className: string;
};

const GEMINI_MODEL_RE = /^(gemini|gemma)-[\w.-]+$/i;

const getModelBadge = (model: string): ModelBadgeInfo => {
    const trimmed = model.trim();
    if (isFreeOpenRouterModelId(trimmed)) {
        return {
            label: 'OpenRouter Free',
            className:
                'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
        };
    }
    if (GEMINI_MODEL_RE.test(trimmed)) {
        return {
            label: 'Gemini',
            className:
                'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/70',
        };
    }
    if (trimmed.includes('/')) {
        return {
            label: 'Non-Free OpenRouter',
            className:
                'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70',
        };
    }
    return {
        label: 'Model',
        className:
            'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    };
};

const validateChainModelInput = (raw: string, existingChain: string[]): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) {
        return 'Enter a Gemini model ID or a zero-cost OpenRouter ID (openrouter/free or <vendor>/<model>:free).';
    }
    const lower = trimmed.toLowerCase();
    if (existingChain.some((m) => m.trim().toLowerCase() === lower)) {
        return 'This model is already in the task chain.';
    }
    if (isFreeOpenRouterModelId(trimmed) || GEMINI_MODEL_RE.test(trimmed)) {
        return null;
    }
    return 'Only Gemini/Gemma IDs or zero-cost OpenRouter slugs ("openrouter/free" or "<vendor>/<model>:free") are allowed.';
};

interface TaskEditDraft {
    task: string;
    batch_size: string;
    priority: string;
    max_attempts: string;
    model_chain: string[];
}

export const TaskTuningPanel: React.FC = () => {
    const queryClient = useQueryClient();
    const { showToast } = useNotification();
    const rawId = useId();
    const sanitizedId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
    const captionId = `task-tuning-caption-${sanitizedId}`;
    const addModelInputId = `task-add-model-${sanitizedId}`;
    const addModelHintId = `task-add-model-hint-${sanitizedId}`;
    const addModelErrorId = `task-add-model-error-${sanitizedId}`;

    const {
        data: configs,
        isLoading,
        isError,
        error,
        refetch,
    } = useQuery({
        queryKey: ['aiTaskConfig'],
        queryFn: getAiTaskConfig,
    });

    const [editingTask, setEditingTask] = useState<string | null>(null);
    const [editDraft, setEditDraft] = useState<TaskEditDraft | null>(null);
    const [newModelInput, setNewModelInput] = useState('');
    const [modelInputTouched, setModelInputTouched] = useState(false);
    const [modelInputError, setModelInputError] = useState<string | null>(null);
    const [saveValidationError, setSaveValidationError] = useState<string | null>(null);
    const [liveAnnouncement, setLiveAnnouncement] = useState('');

    const updateMutation = useMutation({
        mutationFn: ({
            task,
            updates,
        }: {
            task: string;
            updates: Partial<AiTaskConfig>;
        }) => updateAiTaskConfig(task, updates),
        onSuccess: (updated, variables) => {
            queryClient.invalidateQueries({ queryKey: ['aiTaskConfig'] });
            setEditingTask(null);
            setEditDraft(null);
            setNewModelInput('');
            setModelInputTouched(false);
            setModelInputError(null);
            setSaveValidationError(null);
            showToast({
                variant: 'success',
                title: 'Task Updated',
                message: `Saved configuration and model chain for ${updated?.task ?? variables.task}.`,
            });
        },
        onError: (err: unknown) => {
            const msg = err instanceof Error ? err.message : 'Unable to save task configuration.';
            showToast({
                variant: 'error',
                title: 'Save Failed',
                message: msg,
            });
        },
    });

    const orderedConfigs = useMemo(() => configs ?? [], [configs]);

    const handleEdit = (config: AiTaskConfig) => {
        setEditingTask(config.task);
        setEditDraft({
            task: config.task,
            batch_size: String(config.batch_size ?? 1),
            priority: String(config.priority ?? 10),
            max_attempts: String(config.max_attempts ?? 3),
            model_chain: Array.isArray(config.model_chain) ? [...config.model_chain] : [],
        });
        setNewModelInput('');
        setModelInputTouched(false);
        setModelInputError(null);
        setSaveValidationError(null);
        setLiveAnnouncement('');
    };

    const handleCancel = () => {
        setEditingTask(null);
        setEditDraft(null);
        setNewModelInput('');
        setModelInputTouched(false);
        setModelInputError(null);
        setSaveValidationError(null);
        setLiveAnnouncement('');
    };

    const handleMoveModel = (index: number, direction: -1 | 1) => {
        if (!editDraft) return;
        const target = index + direction;
        if (target < 0 || target >= editDraft.model_chain.length) return;
        const nextChain = [...editDraft.model_chain];
        const [moved] = nextChain.splice(index, 1);
        nextChain.splice(target, 0, moved);
        setEditDraft({ ...editDraft, model_chain: nextChain });
        setSaveValidationError(null);
    };

    const handleRemoveModel = (index: number) => {
        if (!editDraft) return;
        const nextChain = editDraft.model_chain.filter((_, i) => i !== index);
        setEditDraft({ ...editDraft, model_chain: nextChain });
        if (nextChain.length === 0) {
            setSaveValidationError('Model chain must contain at least one model.');
        }
    };

    const handleAddModel = () => {
        if (!editDraft) return;
        setModelInputTouched(true);
        const validationError = validateChainModelInput(newModelInput, editDraft.model_chain);
        if (validationError) {
            setModelInputError(validationError);
            setLiveAnnouncement(`Error: ${validationError}`);
            return;
        }
        const normalized = newModelInput.trim();
        setEditDraft({
            ...editDraft,
            model_chain: [...editDraft.model_chain, normalized],
        });
        setNewModelInput('');
        setModelInputTouched(false);
        setModelInputError(null);
        setSaveValidationError(null);
        setLiveAnnouncement(`Added ${normalized} to ${editDraft.task} model chain.`);
    };

    const handleSave = () => {
        if (!editDraft) return;

        const batchSize = Number.parseInt(editDraft.batch_size, 10);
        const priority = Number.parseInt(editDraft.priority, 10);
        const maxAttempts = Number.parseInt(editDraft.max_attempts, 10);

        if (!Number.isInteger(batchSize) || batchSize < 1) {
            const msg = 'Batch size must be a positive integer.';
            setSaveValidationError(msg);
            showToast({ variant: 'error', title: 'Invalid Input', message: msg });
            return;
        }
        if (!Number.isInteger(priority) || priority < 0) {
            const msg = 'Priority must be 0 or a positive integer.';
            setSaveValidationError(msg);
            showToast({ variant: 'error', title: 'Invalid Input', message: msg });
            return;
        }
        if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
            const msg = 'Max attempts must be a positive integer.';
            setSaveValidationError(msg);
            showToast({ variant: 'error', title: 'Invalid Input', message: msg });
            return;
        }
        if (editDraft.model_chain.length === 0) {
            const msg = 'Model chain must contain at least one model.';
            setSaveValidationError(msg);
            showToast({ variant: 'error', title: 'Invalid Model Chain', message: msg });
            return;
        }
        const invalidModel = editDraft.model_chain.find(
            (m) => !isFreeOpenRouterModelId(m) && !GEMINI_MODEL_RE.test(m.trim())
        );
        if (invalidModel) {
            const msg = `Remove non-free model "${invalidModel}" before saving.`;
            setSaveValidationError(msg);
            showToast({ variant: 'error', title: 'Paid Model Blocked', message: msg });
            return;
        }

        setSaveValidationError(null);
        updateMutation.mutate({
            task: editDraft.task,
            updates: {
                batch_size: batchSize,
                priority,
                max_attempts: maxAttempts,
                model_chain: editDraft.model_chain,
            },
        });
    };

    return (
        <section className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-sm mb-8">
            <style>{`
                .mf-task-tuning-wrapper {
                    overflow: auto;
                    max-inline-size: 100%;
                    container-type: inline-size;
                }
                .mf-task-tuning-table {
                    border-collapse: separate;
                    border-spacing: 0;
                    width: 100%;
                    --label-2: "Batch Size";
                    --label-3: "Priority";
                    --label-4: "Max Attempts";
                    --label-5: "Model Chain";
                    --label-6: "Actions";
                }
                .mf-task-tuning-table thead {
                    position: sticky;
                    inset-block-start: 0;
                    z-index: 1;
                }
                .mf-task-tuning-table tbody th {
                    position: sticky;
                    inset-inline-start: 0;
                    z-index: 1;
                }
                @container (width < 600px) {
                    .mf-task-tuning-table,
                    .mf-task-tuning-table thead,
                    .mf-task-tuning-table tbody,
                    .mf-task-tuning-table tr,
                    .mf-task-tuning-table th,
                    .mf-task-tuning-table td {
                        display: block;
                    }
                    .mf-task-tuning-table thead {
                        display: none;
                    }
                    .mf-task-tuning-table tbody tr {
                        margin-block-end: 1rem;
                        border: 1px solid rgb(226 232 240);
                        border-radius: 0.75rem;
                        overflow: hidden;
                    }
                    .dark .mf-task-tuning-table tbody tr {
                        border-color: rgb(30 41 59);
                    }
                    .mf-task-tuning-table tbody th {
                        position: sticky;
                        inset-block-start: 0;
                        z-index: 2;
                    }
                    .mf-task-tuning-table td {
                        padding-block: 0.625rem;
                        border-top: 1px solid rgb(241 245 249);
                    }
                    .dark .mf-task-tuning-table td {
                        border-top-color: rgb(30 41 59 / 0.7);
                    }
                    .mf-task-tuning-table td:nth-child(2)::before {
                        content: var(--label-2) ": ";
                        font-weight: 600;
                    }
                    .mf-task-tuning-table td:nth-child(3)::before {
                        content: var(--label-3) ": ";
                        font-weight: 600;
                    }
                    .mf-task-tuning-table td:nth-child(4)::before {
                        content: var(--label-4) ": ";
                        font-weight: 600;
                    }
                    .mf-task-tuning-table td:nth-child(5)::before {
                        content: var(--label-5) ": ";
                        display: block;
                        font-weight: 600;
                        margin-block-end: 0.375rem;
                    }
                    .mf-task-tuning-table td:nth-child(6)::before {
                        content: var(--label-6) ": ";
                        font-weight: 600;
                        display: inline-block;
                        margin-inline-end: 0.5rem;
                    }
                    .mf-task-tuning-table td:nth-child(6) {
                        text-align: left;
                    }
                }
            `}</style>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
                <div>
                    <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                        <Settings className="w-5 h-5 text-indigo-500 shrink-0" />
                        Platform Configuration
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Tune per-task queue limits and ordered model fallback chains (Gemini primary, zero-cost OpenRouter <code className="font-mono">openrouter/free</code> or <code className="font-mono">*:free</code> secondary).
                    </p>
                </div>
            </div>

            <div aria-live="polite" className="sr-only">
                {liveAnnouncement}
            </div>

            {isLoading && (
                <div className="p-8 text-center text-slate-500 dark:text-slate-400">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2" />
                    Loading task configuration...
                </div>
            )}

            {isError && !isLoading && (
                <div className="p-6 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="flex items-start gap-2.5 text-sm text-rose-700 dark:text-rose-300">
                        <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" role="img" aria-label="Error" />
                        <span>
                            Failed to load AI task configuration:{' '}
                            {error instanceof Error ? error.message : 'Unexpected error.'}
                        </span>
                    </div>
                    <button
                        type="button"
                        onClick={() => refetch()}
                        className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold active:scale-95 transition-transform"
                    >
                        Retry
                    </button>
                </div>
            )}

            {!isLoading && !isError && orderedConfigs.length === 0 && (
                <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 text-sm">
                    No AI task configurations found in <code className="font-mono">ai_task_config</code>.
                </div>
            )}

            {!isLoading && !isError && orderedConfigs.length > 0 && (
                <div
                    tabIndex={0}
                    role="region"
                    aria-labelledby={captionId}
                    className="mf-task-tuning-wrapper rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                    <table className="mf-task-tuning-table text-sm text-left">
                        <caption id={captionId} className="sr-only">
                            AI task queue settings and ordered fallback model chains
                        </caption>
                        <thead className="text-xs text-slate-600 dark:text-slate-300 uppercase bg-slate-50 dark:bg-slate-800/90">
                            <tr>
                                <th scope="col" className="px-4 py-3 font-semibold rounded-tl-lg">
                                    Task
                                </th>
                                <th scope="col" className="px-4 py-3 font-semibold">
                                    Batch Size
                                </th>
                                <th scope="col" className="px-4 py-3 font-semibold">
                                    Priority
                                </th>
                                <th scope="col" className="px-4 py-3 font-semibold">
                                    Max Attempts
                                </th>
                                <th scope="col" className="px-4 py-3 font-semibold">
                                    Model Chain
                                </th>
                                <th scope="col" className="px-4 py-3 font-semibold text-right rounded-tr-lg">
                                    Actions
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                            {orderedConfigs.map((config) => {
                                const isEditing = editingTask === config.task && editDraft !== null;
                                const chain = isEditing
                                    ? editDraft.model_chain
                                    : Array.isArray(config.model_chain)
                                      ? config.model_chain
                                      : [];

                                return (
                                    <tr
                                        key={config.task}
                                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors align-top"
                                    >
                                        <th
                                            scope="row"
                                            className="px-4 py-3 font-semibold font-mono text-xs text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 whitespace-nowrap"
                                        >
                                            {config.task}
                                        </th>
                                        <td className="px-4 py-3 text-slate-700 dark:text-slate-200">
                                            {isEditing ? (
                                                <input
                                                    type="number"
                                                    min={1}
                                                    step={1}
                                                    aria-label={`${config.task} batch size`}
                                                    value={editDraft.batch_size}
                                                    onChange={(e) =>
                                                        setEditDraft({
                                                            ...editDraft,
                                                            batch_size: e.target.value,
                                                        })
                                                    }
                                                    className="w-20 min-h-[44px] px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                                                />
                                            ) : (
                                                config.batch_size
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-slate-700 dark:text-slate-200">
                                            {isEditing ? (
                                                <input
                                                    type="number"
                                                    min={0}
                                                    step={1}
                                                    aria-label={`${config.task} priority`}
                                                    value={editDraft.priority}
                                                    onChange={(e) =>
                                                        setEditDraft({
                                                            ...editDraft,
                                                            priority: e.target.value,
                                                        })
                                                    }
                                                    className="w-20 min-h-[44px] px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                                                />
                                            ) : (
                                                config.priority
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-slate-700 dark:text-slate-200">
                                            {isEditing ? (
                                                <input
                                                    type="number"
                                                    min={1}
                                                    step={1}
                                                    aria-label={`${config.task} max attempts`}
                                                    value={editDraft.max_attempts}
                                                    onChange={(e) =>
                                                        setEditDraft({
                                                            ...editDraft,
                                                            max_attempts: e.target.value,
                                                        })
                                                    }
                                                    className="w-20 min-h-[44px] px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                                                />
                                            ) : (
                                                config.max_attempts
                                            )}
                                        </td>
                                        <td className="px-4 py-3">
                                            <div className="flex flex-col gap-2">
                                                {chain.length === 0 ? (
                                                    <span className="text-xs text-rose-600 dark:text-rose-400">
                                                        No models configured.
                                                    </span>
                                                ) : (
                                                    <ol
                                                        className="flex flex-wrap gap-2"
                                                        aria-label={`${config.task} ordered model chain`}
                                                    >
                                                        {chain.map((model, idx) => {
                                                            const badge = getModelBadge(model);
                                                            return (
                                                                <li
                                                                    key={`${config.task}-${model}-${idx}`}
                                                                    className="inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60"
                                                                >
                                                                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                                                        {idx + 1}.
                                                                    </span>
                                                                    <span className="font-mono text-xs text-slate-800 dark:text-slate-100 break-all">
                                                                        {model}
                                                                    </span>
                                                                    <span
                                                                        className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold whitespace-nowrap ${badge.className}`}
                                                                    >
                                                                        {badge.label}
                                                                    </span>
                                                                    {isEditing && (
                                                                        <div className="inline-flex items-center gap-1 ml-1">
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleMoveModel(idx, -1)}
                                                                                disabled={idx === 0}
                                                                                aria-label={`Move ${model} up`}
                                                                                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 disabled:opacity-40 active:scale-95 transition-transform"
                                                                            >
                                                                                <ArrowUp className="w-3.5 h-3.5" />
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleMoveModel(idx, 1)}
                                                                                disabled={idx === chain.length - 1}
                                                                                aria-label={`Move ${model} down`}
                                                                                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 disabled:opacity-40 active:scale-95 transition-transform"
                                                                            >
                                                                                <ArrowDown className="w-3.5 h-3.5" />
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleRemoveModel(idx)}
                                                                                aria-label={`Remove ${model}`}
                                                                                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 active:scale-95 transition-transform"
                                                                            >
                                                                                <X className="w-3.5 h-3.5" />
                                                                            </button>
                                                                        </div>
                                                                    )}
                                                                </li>
                                                            );
                                                        })}
                                                    </ol>
                                                )}

                                                {isEditing && (
                                                    <div className="mt-1 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30">
                                                        <label
                                                            htmlFor={addModelInputId}
                                                            className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                                                        >
                                                            Append fallback model
                                                        </label>
                                                        <span
                                                            id={addModelHintId}
                                                            className="block text-[11px] text-slate-500 dark:text-slate-400 mb-2"
                                                        >
                                                            Accepts <code className="font-mono">openrouter/free</code>, <code className="font-mono">&lt;vendor&gt;/&lt;model&gt;:free</code>, or Gemini/Gemma IDs.
                                                        </span>
                                                        <div className="flex flex-col sm:flex-row gap-2">
                                                            <input
                                                                id={addModelInputId}
                                                                type="text"
                                                                value={newModelInput}
                                                                placeholder="qwen/qwen3-coder:free"
                                                                aria-invalid={modelInputError ? 'true' : 'false'}
                                                                aria-describedby={
                                                                    modelInputError
                                                                        ? `${addModelHintId} ${addModelErrorId}`
                                                                        : addModelHintId
                                                                }
                                                                onChange={(e) => {
                                                                    const val = e.target.value;
                                                                    setNewModelInput(val);
                                                                    if (modelInputTouched) {
                                                                        setModelInputError(
                                                                            val.trim()
                                                                                ? validateChainModelInput(val, editDraft.model_chain)
                                                                                : null
                                                                        );
                                                                    }
                                                                }}
                                                                onBlur={() => {
                                                                    if (newModelInput.trim()) {
                                                                        setModelInputTouched(true);
                                                                        const err = validateChainModelInput(
                                                                            newModelInput,
                                                                            editDraft.model_chain
                                                                        );
                                                                        setModelInputError(err);
                                                                        if (err) {
                                                                            setLiveAnnouncement(`Error: ${err}`);
                                                                        }
                                                                    }
                                                                }}
                                                                onKeyDown={(e) => {
                                                                    if (e.key === 'Enter') {
                                                                        e.preventDefault();
                                                                        handleAddModel();
                                                                    }
                                                                }}
                                                                className={`flex-1 min-h-[44px] px-3 py-2 rounded-lg border bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 ${
                                                                    modelInputError
                                                                        ? 'border-rose-500 bg-rose-50/40 dark:bg-rose-950/20'
                                                                        : 'border-slate-300 dark:border-slate-700'
                                                                }`}
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={handleAddModel}
                                                                className="min-h-[44px] min-w-[44px] px-4 py-2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold active:scale-95 transition-transform"
                                                            >
                                                                <Plus className="w-4 h-4" />
                                                                Add Model
                                                            </button>
                                                        </div>
                                                        {modelInputError && (
                                                            <div
                                                                id={addModelErrorId}
                                                                className="mt-2 flex items-start gap-1.5 text-xs text-rose-600 dark:text-rose-400"
                                                            >
                                                                <AlertCircle
                                                                    className="w-4 h-4 shrink-0 mt-0.5"
                                                                    role="img"
                                                                    aria-label="Error"
                                                                />
                                                                <span>{modelInputError}</span>
                                                            </div>
                                                        )}
                                                        {saveValidationError && (
                                                            <div className="mt-2 flex items-start gap-1.5 text-xs text-rose-600 dark:text-rose-400">
                                                                <AlertCircle
                                                                    className="w-4 h-4 shrink-0 mt-0.5"
                                                                    role="img"
                                                                    aria-label="Error"
                                                                />
                                                                <span>{saveValidationError}</span>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 text-right">
                                            {isEditing ? (
                                                <div className="inline-flex justify-end gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={handleSave}
                                                        disabled={updateMutation.isPending}
                                                        aria-label={`Save ${config.task}`}
                                                        className="min-h-[44px] min-w-[44px] px-3 py-2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 active:scale-95 transition-transform"
                                                    >
                                                        <Save className="w-4 h-4" />
                                                        Save
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={handleCancel}
                                                        disabled={updateMutation.isPending}
                                                        className="min-h-[44px] min-w-[44px] px-3 py-2 inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold active:scale-95 transition-transform"
                                                    >
                                                        Cancel
                                                    </button>
                                                </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => handleEdit(config)}
                                                    aria-label={`Edit ${config.task}`}
                                                    className="min-h-[44px] min-w-[44px] px-3.5 py-2 inline-flex items-center justify-center rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 font-semibold text-xs active:scale-95 transition-transform"
                                                >
                                                    Edit
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
};
