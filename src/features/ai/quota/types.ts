export type AiQuotaUnit = 'seconds' | 'requests' | 'tokens';

export type AiQuotaTier = 'free' | 'plus' | 'spark' | 'premium' | 'pro' | 'staff_premium' | string;

export interface AiQuotaDailyPoint {
  usage_date: string; // YYYY-MM-DD (IST)
  used: number; // Effective billable usage (actual - reset_credit, >= 0)
  actual_used: number; // Raw usage recorded for cost analytics
  reset_credit: number; // Admin reset credit applied on that date
  input_tokens: number;
  output_tokens: number;
  in_calendar_week: boolean;
}

export interface AiQuotaFeatureOverview {
  feature_name: string;
  display_name: string;
  description: string;
  icon_key: string;
  quota_unit: AiQuotaUnit;
  is_enabled: boolean;
  is_visible_to_user: boolean;
  sort_order: number;
  /** Daily limit in base units (`seconds` for live_talk, `requests` otherwise). */
  daily_limit: number;
  /** Raw limit stored in `ai_feature_config` (minutes for live_talk, requests otherwise). */
  daily_limit_raw: number;
  /** Optional weekly cap in base units (`null` = informational analytics only). */
  weekly_limit: number | null;
  daily_used: number;
  daily_actual_used: number;
  daily_reset_credit: number;
  daily_remaining: number;
  rolling_7d_used: number;
  rolling_7d_actual_used: number;
  calendar_week_used: number;
  calendar_week_actual_used: number;
  weekly_remaining: number | null;
  input_tokens_7d: number;
  output_tokens_7d: number;
  daily_series: AiQuotaDailyPoint[];
}

export interface AiQuotaOverview {
  generated_at: string;
  usage_date_ist: string;
  week_start_ist: string;
  rolling_start_ist: string;
  reset_at: string;
  tier: AiQuotaTier;
  subscription_status: string;
  is_premium: boolean;
  is_staff_tier: boolean;
  features: AiQuotaFeatureOverview[];
}

export interface AiQuotaResetEvent {
  id: string;
  usage_date: string;
  scope: 'user' | 'all';
  feature_name: string | null;
  users_affected: number;
  credit_applied_json: Record<string, unknown>;
  reason: string | null;
  reset_by: string;
  created_at: string;
}

export interface AdminUserAiQuotaOverview extends AiQuotaOverview {
  recent_resets: AiQuotaResetEvent[];
}

export interface AiFeatureConfigRow {
  feature_name: string;
  display_name: string | null;
  description: string | null;
  icon_key: string;
  quota_unit: AiQuotaUnit;
  is_enabled: boolean;
  is_visible_to_user: boolean;
  sort_order: number;
  free_daily_limit: number;
  premium_daily_limit: number;
  free_weekly_limit: number | null;
  premium_weekly_limit: number | null;
  model_chain: string[];
  cache_enabled: boolean;
  updated_at?: string;
}

export interface AiQuotaResetResult {
  ok: boolean;
  usage_date_ist: string;
  target_user_id?: string;
  feature_name: string | null;
  users_affected?: number;
  rows_updated: number;
}
