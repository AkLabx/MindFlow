import { DB_RPCS, DB_TABLES } from '@/config/dbTables';
import { supabase } from '@/lib/supabase';
import type {
  AdminUserAiQuotaOverview,
  AiFeatureConfigRow,
  AiQuotaOverview,
  AiQuotaResetResult,
} from './types';

const CACHE_PREFIX = 'mindflow_ai_quota_overview_v1_';

export function getAiQuotaCacheKey(userId: string): string {
  return `${CACHE_PREFIX}${userId}`;
}

export function readCachedAiQuotaOverview(userId?: string | null): AiQuotaOverview | null {
  if (!userId || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getAiQuotaCacheKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AiQuotaOverview;
    if (!parsed || !Array.isArray(parsed.features)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeCachedAiQuotaOverview(userId: string, payload: AiQuotaOverview): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getAiQuotaCacheKey(userId), JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function clearAiQuotaCache(userId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (userId) {
      window.localStorage.removeItem(getAiQuotaCacheKey(userId));
      return;
    }
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(CACHE_PREFIX)) toRemove.push(key);
    }
    toRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}

export async function fetchMyAiQuotaOverview(userId?: string | null): Promise<AiQuotaOverview> {
  const { data, error } = await supabase.rpc(DB_RPCS.GET_MY_AI_QUOTA_OVERVIEW);
  if (error) {
    throw error;
  }
  const overview = data as AiQuotaOverview;
  if (!overview || !Array.isArray(overview.features)) {
    throw new Error('Malformed AI quota overview payload.');
  }
  if (userId) {
    writeCachedAiQuotaOverview(userId, overview);
  }
  return overview;
}

export async function fetchAdminUserAiQuota(userId: string): Promise<AdminUserAiQuotaOverview> {
  const { data, error } = await supabase.rpc(DB_RPCS.ADMIN_GET_USER_AI_QUOTA, {
    p_target_user_id: userId,
  });
  if (error) throw error;
  return data as AdminUserAiQuotaOverview;
}

export async function resetAdminUserAiQuota(
  targetUserId: string,
  featureName?: string | null,
  reason?: string | null
): Promise<AiQuotaResetResult> {
  const { data, error } = await supabase.rpc(DB_RPCS.ADMIN_RESET_USER_AI_QUOTA, {
    p_target_user_id: targetUserId,
    p_feature_name: featureName || null,
    p_reason: reason?.trim() || null,
  });
  if (error) throw error;
  return data as AiQuotaResetResult;
}

export async function resetAdminAllAiQuotas(
  featureName?: string | null,
  reason?: string | null
): Promise<AiQuotaResetResult> {
  const { data, error } = await supabase.rpc(DB_RPCS.ADMIN_RESET_ALL_AI_QUOTAS, {
    p_feature_name: featureName || null,
    p_reason: reason?.trim() || null,
  });
  if (error) throw error;
  return data as AiQuotaResetResult;
}

export async function fetchAllAiFeatureConfigs(): Promise<AiFeatureConfigRow[]> {
  const { data, error } = await supabase
    .from(DB_TABLES.AI.FEATURE_CONFIG)
    .select(
      'feature_name, display_name, description, icon_key, quota_unit, is_enabled, is_visible_to_user, sort_order, free_daily_limit, premium_daily_limit, free_weekly_limit, premium_weekly_limit, model_chain, cache_enabled, updated_at'
    )
    .order('sort_order', { ascending: true })
    .order('feature_name', { ascending: true });

  if (error) throw error;
  return (data || []) as AiFeatureConfigRow[];
}

export async function updateAiFeatureConfig(
  featureName: string,
  patch: Partial<
    Pick<
      AiFeatureConfigRow,
      | 'is_enabled'
      | 'is_visible_to_user'
      | 'free_daily_limit'
      | 'premium_daily_limit'
      | 'free_weekly_limit'
      | 'premium_weekly_limit'
    >
  >
): Promise<AiFeatureConfigRow> {
  const { data, error } = await supabase
    .from(DB_TABLES.AI.FEATURE_CONFIG)
    .update({
      ...patch,
      updated_at: new Date().toISOString(),
    })
    .eq('feature_name', featureName)
    .select(
      'feature_name, display_name, description, icon_key, quota_unit, is_enabled, is_visible_to_user, sort_order, free_daily_limit, premium_daily_limit, free_weekly_limit, premium_weekly_limit, model_chain, cache_enabled, updated_at'
    )
    .single();

  if (error) throw error;
  return data as AiFeatureConfigRow;
}
