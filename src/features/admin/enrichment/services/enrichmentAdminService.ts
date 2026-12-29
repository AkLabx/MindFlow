import { supabase } from '@/lib/supabase';
import { DB_TABLES } from '@/config/dbTables';
import { PipelineType } from '../constants/pipelineRegistry';
import type { AiModelRuntimeRow, AiTaskConfig } from '../types/enrichmentAdmin';

export const isFreeOpenRouterModelId = (model: string): boolean => {
    const normalized = (model ?? '').trim().toLowerCase();
    if (!normalized) return false;
    if (normalized === 'openrouter/free') return true;
    if (normalized.endsWith(':free')) {
        const prefix = normalized.slice(0, -':free'.length).trim();
        return prefix.length > 0 && !/\s/.test(prefix);
    }
    return false;
};

export const emergencyFreezePipeline = async (pipeline_type: PipelineType) => {
    const { data, error } = await supabase.rpc('admin_freeze_ai_pipeline', { pipeline_name: pipeline_type });
    if (error) throw error;
    return data;
};

export const emergencyPurgeQueue = async (pipeline_type: PipelineType) => {
    const { data, error } = await supabase.rpc('admin_purge_ai_queue', { pipeline_name: pipeline_type });
    if (error) throw error;
    return data;
};

export const emergencyNuclearReset = async (pipeline_type: PipelineType) => {
    const { data, error } = await supabase.rpc('admin_nuclear_reset', { pipeline_type }); // Retain if nuclear reset is unchanged
    if (error) throw error;
    return data;
};

export const resumePipeline = async (pipeline_type: PipelineType) => {
    const { data, error } = await supabase.rpc('admin_resume_ai_pipeline', { pipeline_name: pipeline_type });
    if (error) throw error;
    return data;
};

export const enqueueManualJob = async (wordId: string, task: string, promptVersion?: string) => {
    const { data, error } = await supabase.rpc('admin_enqueue_manual_job', {
        p_word_id: wordId,
        p_task: task,
        p_prompt_version: promptVersion || null
    });
    if (error) throw error;
    return data;
};

export const getWordLineage = async (wordId: string) => {
    const { data, error } = await supabase.rpc('get_word_lineage', { p_word_id: wordId });
    if (error) throw error;
    return data;
};

export const retryDlqJob = async (dlqId: string) => {
    const { data, error } = await supabase.rpc('retry_dlq_job', { p_dlq_id: dlqId });
    if (error) throw error;
    return data;
};

export const archiveDlqJob = async (dlqId: string) => {
    const { data, error } = await supabase.rpc('archive_dlq_job', { p_dlq_id: dlqId });
    if (error) throw error;
    return data;
};

export const archiveAllDlq = async () => {
    const { data, error } = await supabase.rpc('archive_all_dlq');
    if (error) throw error;
    return data;
};

export const getPipelineTimeline = async () => {
    const { data, error } = await supabase.rpc('get_pipeline_timeline');
    if (error) throw error;
    return data;
};

export const getPromptRegistryMetrics = async () => {
    const { data, error } = await supabase.rpc('get_prompt_registry_metrics');
    if (error) throw error;
    return data;
};

export const getAiTaskConfig = async (): Promise<AiTaskConfig[]> => {
    const { data, error } = await supabase
        .from(DB_TABLES.AI.TASK_CONFIG)
        .select('*')
        .order('priority', { ascending: true });

    if (error) throw error;
    return (data ?? []) as AiTaskConfig[];
};

export const updateAiTaskConfig = async (
    task: string,
    updates: Partial<AiTaskConfig>
): Promise<AiTaskConfig> => {
    const { data, error } = await supabase
        .from(DB_TABLES.AI.TASK_CONFIG)
        .update(updates)
        .eq('task', task)
        .select()
        .single();

    if (error) throw error;
    return data as AiTaskConfig;
};

export const getAiModelRuntime = async (): Promise<AiModelRuntimeRow[]> => {
    const { data, error } = await supabase
        .from(DB_TABLES.AI.MODEL_RUNTIME)
        .select('*')
        .order('priority', { ascending: true })
        .order('provider', { ascending: true })
        .order('model', { ascending: true });

    if (error) throw error;
    return (data ?? []) as AiModelRuntimeRow[];
};

export const upsertAiModelRuntime = async (
    row: Pick<
        AiModelRuntimeRow,
        'model' | 'api_key_name' | 'provider' | 'priority' | 'enabled' | 'rpm_limit' | 'rpd_limit'
    >
): Promise<AiModelRuntimeRow> => {
    const model = row.model.trim();
    const apiKeyName = row.api_key_name.trim();
    const provider = row.provider.trim().toLowerCase();

    if (!model) {
        throw new Error('Model ID is required.');
    }
    if (!apiKeyName) {
        throw new Error('API key environment variable name is required.');
    }
    if (provider === 'openrouter' && !isFreeOpenRouterModelId(model)) {
        throw new Error(
            'Only zero-cost OpenRouter models ("openrouter/free" or "<vendor>/<model>:free") are allowed.'
        );
    }
    if (row.rpm_limit !== null && (!Number.isInteger(row.rpm_limit) || row.rpm_limit <= 0)) {
        throw new Error('RPM limit must be a positive integer or null.');
    }
    if (row.rpd_limit !== null && (!Number.isInteger(row.rpd_limit) || row.rpd_limit <= 0)) {
        throw new Error('RPD limit must be a positive integer or null.');
    }

    const { data, error } = await supabase
        .from(DB_TABLES.AI.MODEL_RUNTIME)
        .upsert(
            {
                model,
                api_key_name: apiKeyName,
                provider,
                priority: row.priority,
                enabled: row.enabled,
                rpm_limit: row.rpm_limit,
                rpd_limit: row.rpd_limit,
            },
            { onConflict: 'model,api_key_name' }
        )
        .select()
        .single();

    if (error) throw error;
    return data as AiModelRuntimeRow;
};

export const updateAiModelRuntime = async (
    model: string,
    apiKeyName: string,
    updates: Partial<
        Pick<
            AiModelRuntimeRow,
            | 'enabled'
            | 'priority'
            | 'rpm_limit'
            | 'rpd_limit'
            | 'rpd_exhausted'
            | 'available_after'
            | 'last_error'
        >
    >
): Promise<AiModelRuntimeRow> => {
    const { data, error } = await supabase
        .from(DB_TABLES.AI.MODEL_RUNTIME)
        .update(updates)
        .eq('model', model)
        .eq('api_key_name', apiKeyName)
        .select()
        .single();

    if (error) throw error;
    return data as AiModelRuntimeRow;
};

