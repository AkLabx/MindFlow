import React, { useId, useMemo, useState } from 'react';
import {
    AlertCircle,
    KeyRound,
    Plus,
    Power,
    RefreshCw,
    RotateCcw,
    ShieldCheck,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNotification } from '@/stores/useNotificationStore';
import {
    getAiModelRuntime,
    isFreeOpenRouterModelId,
    updateAiModelRuntime,
    upsertAiModelRuntime,
} from '../services/enrichmentAdminService';
import type { AiModelRuntimeRow } from '../types/enrichmentAdmin';

const OPENROUTER_DEFAULT_RPM = 20;
const OPENROUTER_DEFAULT_RPD = 50;
const ENV_NAME_RE = /^[A-Z][A-Z0-9_]{2,63}$/;

type RuntimeStatus = {
    label: 'Ready' | 'Disabled' | 'Cooldown' | 'RPD Exhausted';
    className: string;
    detail?: string;
};

const getRuntimeStatus = (row: AiModelRuntimeRow): RuntimeStatus => {
    if (!row.enabled) {
        return {
            label: 'Disabled',
            className:
                'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        };
    }

    const availableAtMs = row.available_after ? Date.parse(row.available_after) : NaN;
    const isCoolingDown = Number.isFinite(availableAtMs) && availableAtMs > Date.now();

    if (row.rpd_exhausted) {
        return {
            label: 'RPD Exhausted',
            className:
                'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70',
            detail:
                row.provider === 'openrouter' && !isCoolingDown && row.available_after
                    ? 'Auto-resets on next run'
                    : isCoolingDown
                      ? `Until ${new Date(availableAtMs).toISOString().slice(11, 16)} UTC`
                      : undefined,
        };
    }

    if (isCoolingDown) {
        return {
            label: 'Cooldown',
            className:
                'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
            detail: `Until ${new Date(availableAtMs).toISOString().slice(11, 16)} UTC`,
        };
    }

    return {
        label: 'Ready',
        className:
            'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
    };
};

interface AddModelFormValues {
    model: string;
    apiKeyName: string;
    priority: string;
    rpmLimit: string;
    rpdLimit: string;
}

type FieldKey = keyof AddModelFormValues;

const INITIAL_FORM: AddModelFormValues = {
    model: '',
    apiKeyName: 'OPENROUTER_API_KEY',
    priority: '90',
    rpmLimit: String(OPENROUTER_DEFAULT_RPM),
    rpdLimit: String(OPENROUTER_DEFAULT_RPD),
};

const validateField = (field: FieldKey, value: string): string | null => {
    const trimmed = value.trim();
    switch (field) {
        case 'model':
            if (!trimmed) {
                return 'Enter an OpenRouter free model slug such as openrouter/free or qwen/qwen3-coder:free.';
            }
            if (!isFreeOpenRouterModelId(trimmed)) {
                return 'Only zero-cost OpenRouter slugs ("openrouter/free" or "<vendor>/<model>:free") are allowed.';
            }
            return null;
        case 'apiKeyName':
            if (!trimmed) {
                return 'Enter the Supabase Edge Function Secret name (for example OPENROUTER_API_KEY).';
            }
            if (/^(sk-|AIza)/i.test(trimmed) || trimmed.length > 64 || !ENV_NAME_RE.test(trimmed)) {
                return 'Enter a logical uppercase env-var name only (e.g. OPENROUTER_API_KEY), never a secret API key value.';
            }
            return null;
        case 'priority': {
            if (!/^\d+$/.test(trimmed)) {
                return 'Enter a positive whole number (e.g. 90).';
            }
            const parsed = Number.parseInt(trimmed, 10);
            if (!Number.isInteger(parsed) || parsed <= 0) {
                return 'Priority must be a positive integer (1 or greater).';
            }
            return null;
        }
        case 'rpmLimit': {
            if (!/^\d+$/.test(trimmed)) {
                return 'Enter a positive whole number for requests per minute (default 20).';
            }
            const parsed = Number.parseInt(trimmed, 10);
            if (!Number.isInteger(parsed) || parsed <= 0) {
                return 'RPM limit must be a positive integer (1 or greater).';
            }
            return null;
        }
        case 'rpdLimit': {
            if (!/^\d+$/.test(trimmed)) {
                return 'Enter a positive whole number for requests per day (default 50).';
            }
            const parsed = Number.parseInt(trimmed, 10);
            if (!Number.isInteger(parsed) || parsed <= 0) {
                return 'RPD limit must be a positive integer (1 or greater).';
            }
            return null;
        }
    }
};

const getHealthTone = (score: number): string => {
    if (score >= 80) return 'text-emerald-600 dark:text-emerald-400';
    if (score >= 50) return 'text-amber-600 dark:text-amber-400';
    return 'text-rose-600 dark:text-rose-400';
};

export const AiModelRuntimePanel: React.FC = () => {
    const queryClient = useQueryClient();
    const { showToast } = useNotification();
    const rawId = useId();
    const sanitizedId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

    const captionId = `ai-runtime-caption-${sanitizedId}`;
    const formPanelId = `ai-runtime-add-form-${sanitizedId}`;
    const fieldIds: Record<FieldKey, { input: string; hint: string; error: string }> = {
        model: {
            input: `or-model-${sanitizedId}`,
            hint: `or-model-hint-${sanitizedId}`,
            error: `or-model-error-${sanitizedId}`,
        },
        apiKeyName: {
            input: `or-key-name-${sanitizedId}`,
            hint: `or-key-name-hint-${sanitizedId}`,
            error: `or-key-name-error-${sanitizedId}`,
        },
        priority: {
            input: `or-priority-${sanitizedId}`,
            hint: `or-priority-hint-${sanitizedId}`,
            error: `or-priority-error-${sanitizedId}`,
        },
        rpmLimit: {
            input: `or-rpm-${sanitizedId}`,
            hint: `or-rpm-hint-${sanitizedId}`,
            error: `or-rpm-error-${sanitizedId}`,
        },
        rpdLimit: {
            input: `or-rpd-${sanitizedId}`,
            hint: `or-rpd-hint-${sanitizedId}`,
            error: `or-rpd-error-${sanitizedId}`,
        },
    };

    const {
        data: rows,
        isLoading,
        isError,
        error,
        refetch,
    } = useQuery({
        queryKey: ['aiModelRuntime'],
        queryFn: getAiModelRuntime,
    });

    const [isFormOpen, setIsFormOpen] = useState(false);
    const [formValues, setFormValues] = useState<AddModelFormValues>(INITIAL_FORM);
    const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
    const [errors, setErrors] = useState<Partial<Record<FieldKey, string | null>>>({});
    const [pendingRowKey, setPendingRowKey] = useState<string | null>(null);
    const [liveAnnouncement, setLiveAnnouncement] = useState('');

    const runtimeRows = useMemo(() => rows ?? [], [rows]);

    const upsertMutation = useMutation({
        mutationFn: (payload: Parameters<typeof upsertAiModelRuntime>[0]) =>
            upsertAiModelRuntime(payload),
        onSuccess: (saved) => {
            queryClient.invalidateQueries({ queryKey: ['aiModelRuntime'] });
            setFormValues(INITIAL_FORM);
            setTouched({});
            setErrors({});
            setIsFormOpen(false);
            setLiveAnnouncement(`Added OpenRouter free model ${saved?.model ?? ''}.`);
            showToast({
                variant: 'success',
                title: 'Fallback Model Saved',
                message: `${saved?.model ?? 'OpenRouter model'} is registered with ${saved?.api_key_name ?? 'OPENROUTER_API_KEY'}.`,
            });
        },
        onError: (err: unknown) => {
            const msg = err instanceof Error ? err.message : 'Unable to save OpenRouter model.';
            showToast({
                variant: 'error',
                title: 'Save Failed',
                message: msg,
            });
        },
    });

    const updateRowMutation = useMutation({
        mutationFn: ({
            model,
            apiKeyName,
            updates,
            rowKey,
        }: {
            model: string;
            apiKeyName: string;
            updates: Parameters<typeof updateAiModelRuntime>[2];
            rowKey: string;
            actionLabel: string;
        }) => {
            setPendingRowKey(rowKey);
            return updateAiModelRuntime(model, apiKeyName, updates);
        },
        onSuccess: (_data, variables) => {
            queryClient.invalidateQueries({ queryKey: ['aiModelRuntime'] });
            showToast({
                variant: 'success',
                title: 'Runtime Updated',
                message: `${variables.actionLabel} for ${variables.model}.`,
            });
        },
        onError: (err: unknown) => {
            const msg = err instanceof Error ? err.message : 'Unable to update model runtime row.';
            showToast({
                variant: 'error',
                title: 'Update Failed',
                message: msg,
            });
        },
        onSettled: () => {
            setPendingRowKey(null);
        },
    });

    const handleFieldChange = (field: FieldKey, value: string) => {
        setFormValues((prev) => ({ ...prev, [field]: value }));
        if (touched[field]) {
            setErrors((prev) => ({ ...prev, [field]: validateField(field, value) }));
        }
    };

    const handleFieldBlur = (field: FieldKey) => {
        setTouched((prev) => ({ ...prev, [field]: true }));
        const err = validateField(field, formValues[field]);
        setErrors((prev) => ({ ...prev, [field]: err }));
        if (err) {
            setLiveAnnouncement(`Error: ${err}`);
        }
    };

    const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const keys: FieldKey[] = ['model', 'apiKeyName', 'priority', 'rpmLimit', 'rpdLimit'];
        const nextTouched: Partial<Record<FieldKey, boolean>> = {};
        const nextErrors: Partial<Record<FieldKey, string | null>> = {};
        let firstInvalidField: FieldKey | null = null;

        for (const key of keys) {
            nextTouched[key] = true;
            const err = validateField(key, formValues[key]);
            nextErrors[key] = err;
            if (err && !firstInvalidField) {
                firstInvalidField = key;
            }
        }

        setTouched(nextTouched);
        setErrors(nextErrors);

        if (firstInvalidField) {
            setLiveAnnouncement(`Error: ${nextErrors[firstInvalidField]}`);
            const el = document.getElementById(fieldIds[firstInvalidField].input);
            el?.focus();
            return;
        }

        upsertMutation.mutate({
            model: formValues.model.trim(),
            api_key_name: formValues.apiKeyName.trim(),
            provider: 'openrouter',
            priority: Number.parseInt(formValues.priority.trim(), 10),
            enabled: true,
            rpm_limit: Number.parseInt(formValues.rpmLimit.trim(), 10),
            rpd_limit: Number.parseInt(formValues.rpdLimit.trim(), 10),
        });
    };

    const handleToggleEnabled = (row: AiModelRuntimeRow) => {
        const nextEnabled = !row.enabled;
        updateRowMutation.mutate({
            model: row.model,
            apiKeyName: row.api_key_name,
            updates: { enabled: nextEnabled },
            rowKey: `${row.model}::${row.api_key_name}`,
            actionLabel: nextEnabled ? 'Enabled' : 'Disabled',
        });
    };

    const handleResetCooldown = (row: AiModelRuntimeRow) => {
        updateRowMutation.mutate({
            model: row.model,
            apiKeyName: row.api_key_name,
            updates: {
                rpd_exhausted: false,
                available_after: new Date().toISOString(),
                last_error: null,
            },
            rowKey: `${row.model}::${row.api_key_name}`,
            actionLabel: 'Cooldown reset',
        });
    };

    const fieldErrorClass = (field: FieldKey) =>
        errors[field]
            ? 'user-invalid-fallback border-rose-500 bg-rose-50/40 dark:bg-rose-950/20'
            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950';

    return (
        <section className="bg-white dark:bg-slate-900 rounded-2xl p-4 sm:p-6 border border-slate-200 dark:border-slate-800 shadow-sm mb-8">
            <style>{`
                .mf-runtime-table-wrapper {
                    overflow: auto;
                    max-inline-size: 100%;
                    container-type: inline-size;
                }
                .mf-runtime-table {
                    border-collapse: separate;
                    border-spacing: 0;
                    width: 100%;
                    --label-2: "Key Env Name";
                    --label-3: "Limits (RPM / RPD)";
                    --label-4: "Usage & Health";
                    --label-5: "Status";
                    --label-6: "Actions";
                }
                .mf-runtime-table thead {
                    position: sticky;
                    inset-block-start: 0;
                    z-index: 1;
                }
                .mf-runtime-table tbody th {
                    position: sticky;
                    inset-inline-start: 0;
                    z-index: 1;
                }
                .mf-runtime-input:is(:user-invalid, .user-invalid-fallback) {
                    border-color: rgb(225 29 72);
                }
                @container (width < 600px) {
                    .mf-runtime-table,
                    .mf-runtime-table thead,
                    .mf-runtime-table tbody,
                    .mf-runtime-table tr,
                    .mf-runtime-table th,
                    .mf-runtime-table td {
                        display: block;
                    }
                    .mf-runtime-table thead {
                        display: none;
                    }
                    .mf-runtime-table tbody tr {
                        margin-block-end: 1rem;
                        border: 1px solid rgb(226 232 240);
                        border-radius: 0.75rem;
                        overflow: hidden;
                    }
                    .dark .mf-runtime-table tbody tr {
                        border-color: rgb(30 41 59);
                    }
                    .mf-runtime-table tbody th {
                        position: sticky;
                        inset-block-start: 0;
                        z-index: 2;
                    }
                    .mf-runtime-table td {
                        padding-block: 0.625rem;
                        border-top: 1px solid rgb(241 245 249);
                    }
                    .dark .mf-runtime-table td {
                        border-top-color: rgb(30 41 59 / 0.7);
                    }
                    .mf-runtime-table td:nth-child(2)::before {
                        content: var(--label-2) ": ";
                        font-weight: 600;
                    }
                    .mf-runtime-table td:nth-child(3)::before {
                        content: var(--label-3) ": ";
                        font-weight: 600;
                    }
                    .mf-runtime-table td:nth-child(4)::before {
                        content: var(--label-4) ": ";
                        font-weight: 600;
                    }
                    .mf-runtime-table td:nth-child(5)::before {
                        content: var(--label-5) ": ";
                        font-weight: 600;
                    }
                    .mf-runtime-table td:nth-child(6)::before {
                        content: var(--label-6) ": ";
                        display: block;
                        font-weight: 600;
                        margin-block-end: 0.375rem;
                    }
                    .mf-runtime-table td:nth-child(6) {
                        text-align: left;
                    }
                }
            `}</style>

            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 mb-5">
                <div className="space-y-1.5">
                    <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                        <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0" />
                        AI Model Runtime &amp; Free Fallbacks
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                        Google Gemini stays primary. OpenRouter entries are strictly zero-cost (<code className="font-mono">openrouter/free</code> or <code className="font-mono">*:free</code>) secondary fallbacks. Free-tier quota is <strong>50 RPD default</strong> (or <strong>1,000 RPD</strong> after a $10 credit top-up).
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                        <span>
                            Secret key values are never shown or stored here — configure <code className="font-mono">OPENROUTER_API_KEY</code> only in Supabase Edge Function Secrets.
                        </span>
                    </p>
                </div>
                <button
                    type="button"
                    aria-expanded={isFormOpen}
                    aria-controls={formPanelId}
                    onClick={() => setIsFormOpen((open) => !open)}
                    className="min-h-[44px] min-w-[44px] px-4 py-2 inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shrink-0 active:scale-95 transition-transform"
                >
                    <Plus className="w-4 h-4" />
                    Add OpenRouter Free Model
                </button>
            </div>

            <div aria-live="polite" className="sr-only">
                {liveAnnouncement}
            </div>

            {isFormOpen && (
                <form
                    id={formPanelId}
                    noValidate
                    onSubmit={handleFormSubmit}
                    className="mb-6 p-4 sm:p-5 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-4"
                >
                    <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                        Register Zero-Cost OpenRouter Fallback
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        <div className="md:col-span-2 lg:col-span-2">
                            <label
                                htmlFor={fieldIds.model.input}
                                className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                            >
                                OpenRouter Free Model ID
                            </label>
                            <span
                                id={fieldIds.model.hint}
                                className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1.5"
                            >
                                Must be <code className="font-mono">openrouter/free</code> or end with <code className="font-mono">:free</code> (paid slugs are blocked).
                            </span>
                            <input
                                id={fieldIds.model.input}
                                name="model"
                                type="text"
                                required
                                placeholder="qwen/qwen3-coder:free"
                                value={formValues.model}
                                onChange={(e) => handleFieldChange('model', e.target.value)}
                                onBlur={() => handleFieldBlur('model')}
                                aria-invalid={errors.model ? 'true' : 'false'}
                                aria-describedby={
                                    errors.model
                                        ? `${fieldIds.model.hint} ${fieldIds.model.error}`
                                        : fieldIds.model.hint
                                }
                                data-error={fieldIds.model.error}
                                className={`mf-runtime-input w-full min-h-[44px] px-3 py-2 rounded-lg border text-sm font-mono text-slate-900 dark:text-slate-100 ${fieldErrorClass('model')}`}
                            />
                            {errors.model && (
                                <div
                                    id={fieldIds.model.error}
                                    className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-600 dark:text-rose-400"
                                >
                                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" role="img" aria-label="Error" />
                                    <span>{errors.model}</span>
                                </div>
                            )}
                        </div>

                        <div>
                            <label
                                htmlFor={fieldIds.apiKeyName.input}
                                className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                            >
                                Key Env Name
                            </label>
                            <span
                                id={fieldIds.apiKeyName.hint}
                                className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1.5"
                            >
                                Logical Supabase secret name only (never paste a key).
                            </span>
                            <input
                                id={fieldIds.apiKeyName.input}
                                name="api_key_name"
                                type="text"
                                required
                                pattern="[A-Z][A-Z0-9_]{2,63}"
                                value={formValues.apiKeyName}
                                onChange={(e) => handleFieldChange('apiKeyName', e.target.value)}
                                onBlur={() => handleFieldBlur('apiKeyName')}
                                aria-invalid={errors.apiKeyName ? 'true' : 'false'}
                                aria-describedby={
                                    errors.apiKeyName
                                        ? `${fieldIds.apiKeyName.hint} ${fieldIds.apiKeyName.error}`
                                        : fieldIds.apiKeyName.hint
                                }
                                data-error={fieldIds.apiKeyName.error}
                                className={`mf-runtime-input w-full min-h-[44px] px-3 py-2 rounded-lg border text-sm font-mono text-slate-900 dark:text-slate-100 ${fieldErrorClass('apiKeyName')}`}
                            />
                            {errors.apiKeyName && (
                                <div
                                    id={fieldIds.apiKeyName.error}
                                    className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-600 dark:text-rose-400"
                                >
                                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" role="img" aria-label="Error" />
                                    <span>{errors.apiKeyName}</span>
                                </div>
                            )}
                        </div>

                        <div>
                            <label
                                htmlFor={fieldIds.priority.input}
                                className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                            >
                                Priority
                            </label>
                            <span
                                id={fieldIds.priority.hint}
                                className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1.5"
                            >
                                Lower runs earlier; keep secondary models high (e.g. 90).
                            </span>
                            <input
                                id={fieldIds.priority.input}
                                name="priority"
                                type="number"
                                min={1}
                                step={1}
                                required
                                value={formValues.priority}
                                onChange={(e) => handleFieldChange('priority', e.target.value)}
                                onBlur={() => handleFieldBlur('priority')}
                                aria-invalid={errors.priority ? 'true' : 'false'}
                                aria-describedby={
                                    errors.priority
                                        ? `${fieldIds.priority.hint} ${fieldIds.priority.error}`
                                        : fieldIds.priority.hint
                                }
                                data-error={fieldIds.priority.error}
                                className={`mf-runtime-input w-full min-h-[44px] px-3 py-2 rounded-lg border text-sm text-slate-900 dark:text-slate-100 ${fieldErrorClass('priority')}`}
                            />
                            {errors.priority && (
                                <div
                                    id={fieldIds.priority.error}
                                    className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-600 dark:text-rose-400"
                                >
                                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" role="img" aria-label="Error" />
                                    <span>{errors.priority}</span>
                                </div>
                            )}
                        </div>

                        <div>
                            <label
                                htmlFor={fieldIds.rpmLimit.input}
                                className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                            >
                                RPM Limit
                            </label>
                            <span
                                id={fieldIds.rpmLimit.hint}
                                className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1.5"
                            >
                                Positive integer; OpenRouter free default is 20 RPM.
                            </span>
                            <input
                                id={fieldIds.rpmLimit.input}
                                name="rpm_limit"
                                type="number"
                                min={1}
                                step={1}
                                required
                                value={formValues.rpmLimit}
                                onChange={(e) => handleFieldChange('rpmLimit', e.target.value)}
                                onBlur={() => handleFieldBlur('rpmLimit')}
                                aria-invalid={errors.rpmLimit ? 'true' : 'false'}
                                aria-describedby={
                                    errors.rpmLimit
                                        ? `${fieldIds.rpmLimit.hint} ${fieldIds.rpmLimit.error}`
                                        : fieldIds.rpmLimit.hint
                                }
                                data-error={fieldIds.rpmLimit.error}
                                className={`mf-runtime-input w-full min-h-[44px] px-3 py-2 rounded-lg border text-sm text-slate-900 dark:text-slate-100 ${fieldErrorClass('rpmLimit')}`}
                            />
                            {errors.rpmLimit && (
                                <div
                                    id={fieldIds.rpmLimit.error}
                                    className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-600 dark:text-rose-400"
                                >
                                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" role="img" aria-label="Error" />
                                    <span>{errors.rpmLimit}</span>
                                </div>
                            )}
                        </div>

                        <div>
                            <label
                                htmlFor={fieldIds.rpdLimit.input}
                                className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
                            >
                                RPD Limit
                            </label>
                            <span
                                id={fieldIds.rpdLimit.hint}
                                className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1.5"
                            >
                                50/day default on free tier; 1,000/day after $10 credit.
                            </span>
                            <input
                                id={fieldIds.rpdLimit.input}
                                name="rpd_limit"
                                type="number"
                                min={1}
                                step={1}
                                required
                                value={formValues.rpdLimit}
                                onChange={(e) => handleFieldChange('rpdLimit', e.target.value)}
                                onBlur={() => handleFieldBlur('rpdLimit')}
                                aria-invalid={errors.rpdLimit ? 'true' : 'false'}
                                aria-describedby={
                                    errors.rpdLimit
                                        ? `${fieldIds.rpdLimit.hint} ${fieldIds.rpdLimit.error}`
                                        : fieldIds.rpdLimit.hint
                                }
                                data-error={fieldIds.rpdLimit.error}
                                className={`mf-runtime-input w-full min-h-[44px] px-3 py-2 rounded-lg border text-sm text-slate-900 dark:text-slate-100 ${fieldErrorClass('rpdLimit')}`}
                            />
                            {errors.rpdLimit && (
                                <div
                                    id={fieldIds.rpdLimit.error}
                                    className="mt-1.5 flex items-start gap-1.5 text-xs text-rose-600 dark:text-rose-400"
                                >
                                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" role="img" aria-label="Error" />
                                    <span>{errors.rpdLimit}</span>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                        <button
                            type="button"
                            onClick={() => {
                                setIsFormOpen(false);
                                setErrors({});
                                setTouched({});
                            }}
                            className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold active:scale-95 transition-transform"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={upsertMutation.isPending}
                            className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50 active:scale-95 transition-transform"
                        >
                            {upsertMutation.isPending ? 'Saving...' : 'Save Free Model'}
                        </button>
                    </div>
                </form>
            )}

            {isLoading && (
                <div className="p-8 text-center text-slate-500 dark:text-slate-400">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2" />
                    Loading model runtime status...
                </div>
            )}

            {isError && !isLoading && (
                <div className="p-6 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/30 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="flex items-start gap-2.5 text-sm text-rose-700 dark:text-rose-300">
                        <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" role="img" aria-label="Error" />
                        <span>
                            Failed to load AI model runtime:{' '}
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

            {!isLoading && !isError && runtimeRows.length === 0 && (
                <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-slate-700 space-y-3">
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                        No AI model runtime rows found yet.
                    </p>
                    <button
                        type="button"
                        onClick={() => setIsFormOpen(true)}
                        className="min-h-[44px] min-w-[44px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold active:scale-95 transition-transform"
                    >
                        Add OpenRouter Free Model
                    </button>
                </div>
            )}

            {!isLoading && !isError && runtimeRows.length > 0 && (
                <div
                    tabIndex={0}
                    role="region"
                    aria-labelledby={captionId}
                    className="mf-runtime-table-wrapper rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                    <table className="mf-runtime-table text-sm text-left">
                        <caption id={captionId} className="sr-only">
                            AI model runtime limits, usage, health, and cooldown controls
                        </caption>
                        <thead className="text-xs text-slate-600 dark:text-slate-300 uppercase bg-slate-50 dark:bg-slate-800/90">
                            <tr>
                                <th scope="col" className="px-4 py-3 font-semibold rounded-tl-lg">
                                    Model &amp; Provider
                                </th>
                                <th scope="col" className="px-4 py-3 font-semibold">
                                    Key Env Name
                                </th>
                                <th scope="col" className="px-4 py-3 font-semibold">
                                    Limits (RPM / RPD)
                                </th>
                                <th scope="col" className="px-4 py-3 font-semibold">
                                    Usage &amp; Health
                                </th>
                                <th scope="col" className="px-4 py-3 font-semibold">
                                    Status
                                </th>
                                <th scope="col" className="px-4 py-3 font-semibold text-right rounded-tr-lg">
                                    Actions
                                </th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                            {runtimeRows.map((row) => {
                                const rowKey = `${row.model}::${row.api_key_name}`;
                                const isOpenRouter = row.provider.trim().toLowerCase() === 'openrouter';
                                const isBusy = pendingRowKey === rowKey && updateRowMutation.isPending;
                                const status = getRuntimeStatus(row);
                                const rpmDisplay =
                                    row.rpm_limit !== null
                                        ? String(row.rpm_limit)
                                        : isOpenRouter
                                          ? `${OPENROUTER_DEFAULT_RPM} (def)`
                                          : 'Default';
                                const rpdDisplay =
                                    row.rpd_limit !== null
                                        ? String(row.rpd_limit)
                                        : isOpenRouter
                                          ? `${OPENROUTER_DEFAULT_RPD} (def)`
                                          : 'Default';

                                return (
                                    <tr
                                        key={rowKey}
                                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors align-top"
                                    >
                                        <th
                                            scope="row"
                                            className="px-4 py-3 bg-white dark:bg-slate-900 font-normal"
                                        >
                                            <div className="flex flex-col gap-1">
                                                <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 break-all">
                                                    {row.model}
                                                </span>
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span
                                                        className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold ${
                                                            isOpenRouter
                                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70'
                                                                : 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/70'
                                                        }`}
                                                    >
                                                        {isOpenRouter ? 'OpenRouter' : 'Google'}
                                                    </span>
                                                    {isOpenRouter && isFreeOpenRouterModelId(row.model) && (
                                                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-full border border-teal-200 dark:border-teal-800/70 bg-teal-50 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 text-[10px] font-semibold">
                                                            Free
                                                        </span>
                                                    )}
                                                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                                        P{row.priority}
                                                    </span>
                                                </div>
                                            </div>
                                        </th>
                                        <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-200 break-all">
                                            {row.api_key_name}
                                        </td>
                                        <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-200">
                                            <div className="font-semibold">
                                                {rpmDisplay} / {rpdDisplay}
                                            </div>
                                            {isOpenRouter && (
                                                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                                                    50 free · 1,000 w/ $10 credit
                                                </div>
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-200">
                                            <div>
                                                Today: <strong>{row.daily_requests}</strong> · Min: {row.minute_requests}
                                            </div>
                                            <div className={`font-semibold mt-0.5 ${getHealthTone(row.health_score)}`}>
                                                Health {row.health_score}%
                                            </div>
                                        </td>
                                        <td className="px-4 py-3">
                                            <div className="flex flex-col items-start gap-1">
                                                <span
                                                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-xs font-semibold whitespace-nowrap ${status.className}`}
                                                >
                                                    {status.label}
                                                </span>
                                                {status.detail && (
                                                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                                        {status.detail}
                                                    </span>
                                                )}
                                                {(row.last_http_status || row.last_error) && (
                                                    <span
                                                        className="text-[11px] text-slate-500 dark:text-slate-400 max-w-[200px] truncate"
                                                        title={row.last_error ?? undefined}
                                                    >
                                                        {row.last_http_status ? `HTTP ${row.last_http_status}` : ''}
                                                        {row.last_http_status && row.last_error ? ' · ' : ''}
                                                        {row.last_error ?? ''}
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3 text-right">
                                            <div className="inline-flex flex-wrap justify-end gap-2">
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => handleToggleEnabled(row)}
                                                    aria-label={`${row.enabled ? 'Disable' : 'Enable'} ${row.model} (${row.api_key_name})`}
                                                    className={`min-h-[44px] min-w-[44px] px-3 py-2 inline-flex items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold disabled:opacity-50 active:scale-95 transition-transform ${
                                                        row.enabled
                                                            ? 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                                                            : 'border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                                    }`}
                                                >
                                                    <Power className="w-3.5 h-3.5" />
                                                    {row.enabled ? 'Disable' : 'Enable'}
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={isBusy}
                                                    onClick={() => handleResetCooldown(row)}
                                                    aria-label={`Reset cooldown for ${row.model} (${row.api_key_name})`}
                                                    className="min-h-[44px] min-w-[44px] px-3 py-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 text-xs font-semibold disabled:opacity-50 active:scale-95 transition-transform"
                                                >
                                                    <RotateCcw className="w-3.5 h-3.5" />
                                                    Reset Cooldown
                                                </button>
                                            </div>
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
