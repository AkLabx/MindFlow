-- Unified Modular AI Quota Engine (v1.0.392.1)
-- Strictly additive & non-destructive migration:
-- 1. Metadata + optional weekly limits on public.ai_feature_config (scalable for any future AI feature)
-- 2. Exact seconds_used + non-destructive reset_credit_* columns on public.ai_user_usage_daily
-- 3. Immutable public.ai_quota_reset_events audit table
-- 4. Asia/Kolkata (IST) midnight reset helpers + staff-gets-premium helper (no bypass)
-- 5. Upgraded check_live_audio_quota, flush_live_audio_usage (upsert-safe), check_and_increment_ai_quota
-- 6. Student get_my_ai_quota_overview() + Admin get/reset-user/reset-all (super_admin) RPCs

BEGIN;

-- =========================================================================
-- 1. Additive Schema: public.ai_feature_config
-- =========================================================================
ALTER TABLE public.ai_feature_config
  ADD COLUMN IF NOT EXISTS display_name text,
  ADD COLUMN IF NOT EXISTS description text,
  ADD COLUMN IF NOT EXISTS icon_key text NOT NULL DEFAULT 'sparkles',
  ADD COLUMN IF NOT EXISTS quota_unit text NOT NULL DEFAULT 'requests',
  ADD COLUMN IF NOT EXISTS free_weekly_limit integer NULL,
  ADD COLUMN IF NOT EXISTS premium_weekly_limit integer NULL,
  ADD COLUMN IF NOT EXISTS is_visible_to_user boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 100;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.ai_feature_config'::regclass
      AND conname = 'ai_feature_config_quota_unit_check'
  ) THEN
    ALTER TABLE public.ai_feature_config
      ADD CONSTRAINT ai_feature_config_quota_unit_check
      CHECK (quota_unit IN ('seconds', 'requests', 'tokens'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.ai_feature_config'::regclass
      AND conname = 'ai_feature_config_weekly_limits_check'
  ) THEN
    ALTER TABLE public.ai_feature_config
      ADD CONSTRAINT ai_feature_config_weekly_limits_check
      CHECK (
        (free_weekly_limit IS NULL OR free_weekly_limit >= 0)
        AND (premium_weekly_limit IS NULL OR premium_weekly_limit >= 0)
      );
  END IF;
END $$;

-- Seed human-readable metadata for existing features (future features only need 1 INSERT)
UPDATE public.ai_feature_config
SET
  display_name = CASE feature_name
    WHEN 'live_talk' THEN 'Live AI Talk & Viva'
    WHEN 'chat' THEN 'AI Doubt Chat'
    WHEN 'ask_ai_tutor' THEN 'AI Tutor Explanations'
    WHEN 'tts' THEN 'Voice Read-Aloud (TTS)'
    WHEN 'planner' THEN 'AI Study Planner'
    ELSE COALESCE(display_name, initcap(replace(feature_name, '_', ' ')))
  END,
  description = CASE feature_name
    WHEN 'live_talk' THEN 'Hands-free voice coaching, Live Viva quizzes & live question doubts (exact cumulative seconds).'
    WHEN 'chat' THEN 'Interactive bilingual chat turns with MindFlow AI assistant.'
    WHEN 'ask_ai_tutor' THEN 'Instant step-by-step AI explanations inside quizzes and solutions.'
    WHEN 'tts' THEN 'Natural spoken audio synthesis for questions and explanations.'
    WHEN 'planner' THEN 'Personalized AI-generated exam schedules and revision plans.'
    ELSE COALESCE(description, 'MindFlow AI-powered study capability.')
  END,
  icon_key = CASE feature_name
    WHEN 'live_talk' THEN 'radio'
    WHEN 'chat' THEN 'message'
    WHEN 'ask_ai_tutor' THEN 'graduation'
    WHEN 'tts' THEN 'volume'
    WHEN 'planner' THEN 'calendar'
    ELSE 'sparkles'
  END,
  quota_unit = CASE feature_name
    WHEN 'live_talk' THEN 'seconds'
    ELSE COALESCE(NULLIF(quota_unit, ''), 'requests')
  END,
  sort_order = CASE feature_name
    WHEN 'live_talk' THEN 10
    WHEN 'chat' THEN 20
    WHEN 'ask_ai_tutor' THEN 30
    WHEN 'tts' THEN 40
    WHEN 'planner' THEN 50
    ELSE 100
  END
WHERE feature_name IN ('live_talk', 'chat', 'ask_ai_tutor', 'tts', 'planner');

-- =========================================================================
-- 2. Additive Schema: public.ai_user_usage_daily
-- =========================================================================
ALTER TABLE public.ai_user_usage_daily
  ADD COLUMN IF NOT EXISTS seconds_used integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reset_credit_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS reset_credit_seconds integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.ai_user_usage_daily'::regclass
      AND conname = 'ai_user_usage_daily_non_negative_check'
  ) THEN
    ALTER TABLE public.ai_user_usage_daily
      ADD CONSTRAINT ai_user_usage_daily_non_negative_check
      CHECK (
        seconds_used >= 0
        AND reset_credit_count >= 0
        AND reset_credit_seconds >= 0
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_ai_user_usage_daily_date_feature
  ON public.ai_user_usage_daily (usage_date, feature);

-- Backfill exact cumulative seconds for historical live_talk rows from ai_request_logs
-- Matches the original UTC usage_date bucket so zero double-counting occurs across rows.
WITH exact_live_logs AS (
  SELECT
    user_id,
    (created_at AT TIME ZONE 'UTC')::date AS log_date,
    SUM(ROUND(session_duration_ms / 1000.0))::integer AS exact_sec
  FROM public.ai_request_logs
  WHERE feature = 'live_talk'
    AND session_success = true
    AND COALESCE(session_duration_ms, 0) >= 5000
    AND NOT (
      COALESCE(audio_output_bytes, 0) = 0
      AND COALESCE(disconnect_reason, '') IN ('gemini_error', 'gemini_closed', 'gemini_handshake_failed')
    )
  GROUP BY user_id, (created_at AT TIME ZONE 'UTC')::date
)
UPDATE public.ai_user_usage_daily u
SET
  seconds_used = COALESCE(el.exact_sec, GREATEST(0, u.request_count) * 60),
  updated_at = now()
FROM exact_live_logs el
WHERE u.feature = 'live_talk'
  AND u.user_id = el.user_id
  AND u.usage_date = el.log_date
  AND u.seconds_used = 0;

-- Fallback for any live_talk rows without matching ai_request_logs
UPDATE public.ai_user_usage_daily
SET
  seconds_used = GREATEST(0, request_count) * 60,
  updated_at = now()
WHERE feature = 'live_talk'
  AND seconds_used = 0
  AND request_count > 0;

-- =========================================================================
-- 3. Immutable Audit Table: public.ai_quota_reset_events
-- =========================================================================
CREATE TABLE IF NOT EXISTS public.ai_quota_reset_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usage_date date NOT NULL,
  scope text NOT NULL CHECK (scope IN ('user', 'all')),
  target_user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  feature_name text NULL REFERENCES public.ai_feature_config(feature_name) ON DELETE SET NULL,
  users_affected integer NOT NULL DEFAULT 0 CHECK (users_affected >= 0),
  credit_applied_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  reason text NULL,
  reset_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_quota_reset_events_target_created
  ON public.ai_quota_reset_events (target_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_quota_reset_events_date_created
  ON public.ai_quota_reset_events (usage_date DESC, created_at DESC);

ALTER TABLE public.ai_quota_reset_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.ai_quota_reset_events FROM PUBLIC, anon;
GRANT SELECT ON public.ai_quota_reset_events TO authenticated;
GRANT ALL ON public.ai_quota_reset_events TO service_role;

DROP POLICY IF EXISTS "admin_select_ai_quota_reset_events" ON public.ai_quota_reset_events;
CREATE POLICY "admin_select_ai_quota_reset_events"
  ON public.ai_quota_reset_events
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_admin()));

-- =========================================================================
-- 4. Timezone (IST) & Role Helper Functions
-- =========================================================================
CREATE OR REPLACE FUNCTION public.mindflow_ist_date(p_ts timestamptz DEFAULT now())
RETURNS date
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT (p_ts AT TIME ZONE 'Asia/Kolkata')::date;
$$;

CREATE OR REPLACE FUNCTION public.mindflow_next_ist_midnight(p_ts timestamptz DEFAULT now())
RETURNS timestamptz
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT (((p_ts AT TIME ZONE 'Asia/Kolkata')::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata');
$$;

CREATE OR REPLACE FUNCTION public.mindflow_week_start_ist(p_date date)
RETURNS date
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT date_trunc('week', p_date::timestamp)::date;
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = (SELECT auth.uid())
      AND role = 'super_admin'::public.app_role
  );
$$;

-- Helper callable by service_role RPCs where auth.uid() is NULL.
-- Returns true for paid ('premium', 'pro') OR staff ('admin', 'super_admin').
-- Staff still respect premium_daily_limit (NO unlimited bypass).
CREATE OR REPLACE FUNCTION public.user_ai_quota_tier(p_user_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH prof AS (
    SELECT lower(COALESCE(subscription_status, 'free')) AS sub_status
    FROM public.profiles
    WHERE id = p_user_id
  ),
  staff AS (
    SELECT EXISTS (
      SELECT 1
      FROM public.user_roles
      WHERE user_id = p_user_id
        AND role IN ('super_admin'::public.app_role, 'admin'::public.app_role)
    ) AS is_staff
  )
  SELECT jsonb_build_object(
    'subscription_status', COALESCE((SELECT sub_status FROM prof), 'free'),
    'is_staff_tier', COALESCE((SELECT is_staff FROM staff), false),
    'is_premium', (
      COALESCE((SELECT sub_status FROM prof), 'free') IN ('premium', 'pro')
      OR COALESCE((SELECT is_staff FROM staff), false)
    ),
    'tier', CASE
      WHEN COALESCE((SELECT is_staff FROM staff), false) THEN 'staff_premium'
      WHEN COALESCE((SELECT sub_status FROM prof), 'free') IN ('premium', 'pro') THEN 'premium'
      ELSE COALESCE((SELECT sub_status FROM prof), 'free')
    END
  );
$$;

REVOKE ALL ON FUNCTION public.mindflow_ist_date(timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mindflow_next_ist_midnight(timestamptz) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mindflow_week_start_ist(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mindflow_ist_date(timestamptz) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mindflow_next_ist_midnight(timestamptz) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mindflow_week_start_ist(date) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_super_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.user_ai_quota_tier(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_ai_quota_tier(uuid) TO service_role;

-- =========================================================================
-- 5. Upgraded Enforcement RPCs (service_role only)
--    NOTE: For quota_unit = 'seconds', ai_feature_config.*_limit stays stored
--    in MINUTES for backward-compat with existing Admin UI and is converted * 60.
-- =========================================================================
CREATE OR REPLACE FUNCTION public.check_live_audio_quota(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_config public.ai_feature_config;
  v_usage public.ai_user_usage_daily;
  v_tier_info jsonb;
  v_is_premium boolean;
  v_is_staff boolean;
  v_tier text;
  v_daily_limit_sec integer;
  v_weekly_limit_sec integer;
  v_today_ist date := public.mindflow_ist_date();
  v_week_start date := public.mindflow_week_start_ist(v_today_ist);
  v_reset_at timestamptz := public.mindflow_next_ist_midnight();
  v_effective_used_sec integer;
  v_weekly_used_sec integer;
  v_remaining_sec integer;
  v_weekly_remaining_sec integer;
BEGIN
  SELECT * INTO v_config
  FROM public.ai_feature_config
  WHERE feature_name = 'live_talk';

  IF NOT FOUND OR NOT v_config.is_enabled THEN
    RAISE EXCEPTION 'kill_switch_active';
  END IF;

  v_tier_info := public.user_ai_quota_tier(p_user_id);
  v_is_premium := COALESCE((v_tier_info->>'is_premium')::boolean, false);
  v_is_staff := COALESCE((v_tier_info->>'is_staff_tier')::boolean, false);
  v_tier := COALESCE(v_tier_info->>'tier', 'free');

  v_daily_limit_sec := GREATEST(0, CASE WHEN v_is_premium THEN v_config.premium_daily_limit ELSE v_config.free_daily_limit END)
    * CASE WHEN v_config.quota_unit = 'seconds' THEN 60 ELSE 1 END;

  v_weekly_limit_sec := CASE
    WHEN v_is_premium THEN v_config.premium_weekly_limit
    ELSE v_config.free_weekly_limit
  END;
  IF v_weekly_limit_sec IS NOT NULL THEN
    v_weekly_limit_sec := GREATEST(0, v_weekly_limit_sec)
      * CASE WHEN v_config.quota_unit = 'seconds' THEN 60 ELSE 1 END;
  END IF;

  -- Upsert-safe 0 usage row for today IST and lock it
  INSERT INTO public.ai_user_usage_daily (
    user_id, usage_date, feature, request_count, seconds_used,
    reset_credit_count, reset_credit_seconds, input_tokens, output_tokens, updated_at
  )
  VALUES (p_user_id, v_today_ist, 'live_talk', 0, 0, 0, 0, 0, 0, now())
  ON CONFLICT (user_id, usage_date, feature) DO NOTHING;

  SELECT * INTO v_usage
  FROM public.ai_user_usage_daily
  WHERE user_id = p_user_id AND usage_date = v_today_ist AND feature = 'live_talk'
  FOR UPDATE;

  v_effective_used_sec := GREATEST(0, v_usage.seconds_used - v_usage.reset_credit_seconds);

  SELECT COALESCE(SUM(GREATEST(0, seconds_used - reset_credit_seconds)), 0)::integer
  INTO v_weekly_used_sec
  FROM public.ai_user_usage_daily
  WHERE user_id = p_user_id
    AND feature = 'live_talk'
    AND usage_date >= v_week_start
    AND usage_date <= v_today_ist;

  IF v_effective_used_sec >= v_daily_limit_sec THEN
    RAISE EXCEPTION 'quota_exceeded';
  END IF;

  IF v_weekly_limit_sec IS NOT NULL AND v_weekly_used_sec >= v_weekly_limit_sec THEN
    RAISE EXCEPTION 'weekly_quota_exceeded';
  END IF;

  v_remaining_sec := GREATEST(0, v_daily_limit_sec - v_effective_used_sec);
  IF v_weekly_limit_sec IS NOT NULL THEN
    v_weekly_remaining_sec := GREATEST(0, v_weekly_limit_sec - v_weekly_used_sec);
    v_remaining_sec := LEAST(v_remaining_sec, v_weekly_remaining_sec);
  ELSE
    v_weekly_remaining_sec := NULL;
  END IF;

  RETURN jsonb_build_object(
    'remaining_seconds', v_remaining_sec,
    'remaining_minutes', CEIL(v_remaining_sec / 60.0)::integer,
    'daily_limit_seconds', v_daily_limit_sec,
    'used_seconds', v_effective_used_sec,
    'actual_seconds_used', v_usage.seconds_used,
    'reset_credit_seconds', v_usage.reset_credit_seconds,
    'weekly_used_seconds', v_weekly_used_sec,
    'weekly_limit_seconds', v_weekly_limit_sec,
    'weekly_remaining_seconds', v_weekly_remaining_sec,
    'usage_date_ist', v_today_ist,
    'reset_at', v_reset_at,
    'tier', v_tier,
    'is_premium', v_is_premium,
    'is_staff_tier', v_is_staff
  );
END;
$$;

-- Replace 4-arg flush_live_audio_usage cleanly with 6-arg defaulted version (no ambiguous overload)
DROP FUNCTION IF EXISTS public.flush_live_audio_usage(uuid, integer, integer, integer);

CREATE OR REPLACE FUNCTION public.flush_live_audio_usage(
  p_user_id uuid,
  p_minutes_used integer,
  p_input_tokens integer,
  p_output_tokens integer,
  p_seconds_used integer DEFAULT NULL,
  p_usage_date date DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_target_date date := COALESCE(p_usage_date, public.mindflow_ist_date());
  v_sec integer := GREATEST(0, COALESCE(p_seconds_used, GREATEST(0, COALESCE(p_minutes_used, 0)) * 60));
  v_in integer := GREATEST(0, COALESCE(p_input_tokens, 0));
  v_out integer := GREATEST(0, COALESCE(p_output_tokens, 0));
BEGIN
  IF p_user_id IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.ai_user_usage_daily (
    user_id, usage_date, feature, request_count, seconds_used,
    reset_credit_count, reset_credit_seconds, input_tokens, output_tokens, updated_at
  )
  VALUES (
    p_user_id, v_target_date, 'live_talk',
    CASE WHEN v_sec > 0 THEN GREATEST(1, CEIL(v_sec / 60.0)::integer) ELSE 0 END,
    v_sec,
    0, 0, v_in, v_out, now()
  )
  ON CONFLICT (user_id, usage_date, feature) DO UPDATE SET
    seconds_used = public.ai_user_usage_daily.seconds_used + v_sec,
    request_count = CEIL((public.ai_user_usage_daily.seconds_used + v_sec) / 60.0)::integer,
    input_tokens = public.ai_user_usage_daily.input_tokens + v_in,
    output_tokens = public.ai_user_usage_daily.output_tokens + v_out,
    updated_at = now();
END;
$$;

CREATE OR REPLACE FUNCTION public.check_and_increment_ai_quota(p_user_id uuid, p_feature text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_config public.ai_feature_config;
  v_usage public.ai_user_usage_daily;
  v_tier_info jsonb;
  v_is_premium boolean;
  v_is_staff boolean;
  v_tier text;
  v_daily_limit integer;
  v_weekly_limit integer;
  v_today_ist date := public.mindflow_ist_date();
  v_week_start date := public.mindflow_week_start_ist(v_today_ist);
  v_reset_at timestamptz := public.mindflow_next_ist_midnight();
  v_effective_used integer;
  v_weekly_used integer;
BEGIN
  SELECT * INTO v_config
  FROM public.ai_feature_config
  WHERE feature_name = p_feature;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Feature not found';
  END IF;

  IF NOT v_config.is_enabled THEN
    RAISE EXCEPTION 'kill_switch_active';
  END IF;

  v_tier_info := public.user_ai_quota_tier(p_user_id);
  v_is_premium := COALESCE((v_tier_info->>'is_premium')::boolean, false);
  v_is_staff := COALESCE((v_tier_info->>'is_staff_tier')::boolean, false);
  v_tier := COALESCE(v_tier_info->>'tier', 'free');

  v_daily_limit := GREATEST(0, CASE WHEN v_is_premium THEN v_config.premium_daily_limit ELSE v_config.free_daily_limit END);
  v_weekly_limit := CASE WHEN v_is_premium THEN v_config.premium_weekly_limit ELSE v_config.free_weekly_limit END;

  INSERT INTO public.ai_user_usage_daily (
    user_id, usage_date, feature, request_count, seconds_used,
    reset_credit_count, reset_credit_seconds, input_tokens, output_tokens, updated_at
  )
  VALUES (p_user_id, v_today_ist, p_feature, 0, 0, 0, 0, 0, 0, now())
  ON CONFLICT (user_id, usage_date, feature) DO NOTHING;

  SELECT * INTO v_usage
  FROM public.ai_user_usage_daily
  WHERE user_id = p_user_id AND usage_date = v_today_ist AND feature = p_feature
  FOR UPDATE;

  v_effective_used := GREATEST(0, v_usage.request_count - v_usage.reset_credit_count);

  SELECT COALESCE(SUM(GREATEST(0, request_count - reset_credit_count)), 0)::integer
  INTO v_weekly_used
  FROM public.ai_user_usage_daily
  WHERE user_id = p_user_id
    AND feature = p_feature
    AND usage_date >= v_week_start
    AND usage_date <= v_today_ist;

  IF v_effective_used >= v_daily_limit THEN
    RAISE EXCEPTION 'quota_exceeded';
  END IF;

  IF v_weekly_limit IS NOT NULL AND v_weekly_used >= v_weekly_limit THEN
    RAISE EXCEPTION 'weekly_quota_exceeded';
  END IF;

  UPDATE public.ai_user_usage_daily
  SET
    request_count = request_count + 1,
    updated_at = now()
  WHERE user_id = p_user_id AND usage_date = v_today_ist AND feature = p_feature;

  RETURN jsonb_build_object(
    'config', jsonb_build_object(
      'is_enabled', v_config.is_enabled,
      'free_daily_limit', v_config.free_daily_limit,
      'premium_daily_limit', v_config.premium_daily_limit,
      'free_weekly_limit', v_config.free_weekly_limit,
      'premium_weekly_limit', v_config.premium_weekly_limit,
      'model_chain', v_config.model_chain,
      'cache_enabled', v_config.cache_enabled
    ),
    'isPremium', v_is_premium,
    'isStaffTier', v_is_staff,
    'tier', v_tier,
    'used', v_effective_used + 1,
    'dailyLimit', v_daily_limit,
    'remaining', GREATEST(0, v_daily_limit - (v_effective_used + 1)),
    'weeklyUsed', v_weekly_used + 1,
    'weeklyLimit', v_weekly_limit,
    'weeklyRemaining', CASE WHEN v_weekly_limit IS NULL THEN NULL ELSE GREATEST(0, v_weekly_limit - (v_weekly_used + 1)) END,
    'resetAt', v_reset_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_live_audio_quota(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_live_audio_quota(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.flush_live_audio_usage(uuid, integer, integer, integer, integer, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.flush_live_audio_usage(uuid, integer, integer, integer, integer, date) TO service_role;

REVOKE ALL ON FUNCTION public.check_and_increment_ai_quota(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_and_increment_ai_quota(uuid, text) TO service_role;

-- =========================================================================
-- 6. Shared Internal Payload Builder for Overview RPCs
-- =========================================================================
CREATE OR REPLACE FUNCTION public._build_user_ai_quota_overview(p_user_id uuid, p_include_hidden boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_today_ist date := public.mindflow_ist_date();
  v_week_start date := public.mindflow_week_start_ist(v_today_ist);
  v_rolling_start date := v_today_ist - 6;
  v_reset_at timestamptz := public.mindflow_next_ist_midnight();
  v_tier_info jsonb;
  v_is_premium boolean;
  v_features jsonb;
BEGIN
  v_tier_info := public.user_ai_quota_tier(p_user_id);
  v_is_premium := COALESCE((v_tier_info->>'is_premium')::boolean, false);

  SELECT COALESCE(jsonb_agg(feature_obj ORDER BY sort_order, feature_name), '[]'::jsonb)
  INTO v_features
  FROM (
    SELECT
      fc.sort_order,
      fc.feature_name,
      jsonb_build_object(
        'feature_name', fc.feature_name,
        'display_name', COALESCE(NULLIF(fc.display_name, ''), initcap(replace(fc.feature_name, '_', ' '))),
        'description', COALESCE(fc.description, ''),
        'icon_key', COALESCE(fc.icon_key, 'sparkles'),
        'quota_unit', fc.quota_unit,
        'is_enabled', fc.is_enabled,
        'is_visible_to_user', fc.is_visible_to_user,
        'sort_order', fc.sort_order,
        'daily_limit', GREATEST(0, CASE WHEN v_is_premium THEN fc.premium_daily_limit ELSE fc.free_daily_limit END)
          * CASE WHEN fc.quota_unit = 'seconds' THEN 60 ELSE 1 END,
        'daily_limit_raw', CASE WHEN v_is_premium THEN fc.premium_daily_limit ELSE fc.free_daily_limit END,
        'weekly_limit', CASE
          WHEN (CASE WHEN v_is_premium THEN fc.premium_weekly_limit ELSE fc.free_weekly_limit END) IS NULL THEN NULL
          ELSE GREATEST(0, CASE WHEN v_is_premium THEN fc.premium_weekly_limit ELSE fc.free_weekly_limit END)
            * CASE WHEN fc.quota_unit = 'seconds' THEN 60 ELSE 1 END
        END,
        'daily_used', COALESCE((
          SELECT GREATEST(0, CASE WHEN fc.quota_unit = 'seconds' THEN u.seconds_used - u.reset_credit_seconds ELSE u.request_count - u.reset_credit_count END)
          FROM public.ai_user_usage_daily u
          WHERE u.user_id = p_user_id AND u.feature = fc.feature_name AND u.usage_date = v_today_ist
        ), 0),
        'daily_actual_used', COALESCE((
          SELECT CASE WHEN fc.quota_unit = 'seconds' THEN u.seconds_used ELSE u.request_count END
          FROM public.ai_user_usage_daily u
          WHERE u.user_id = p_user_id AND u.feature = fc.feature_name AND u.usage_date = v_today_ist
        ), 0),
        'daily_reset_credit', COALESCE((
          SELECT CASE WHEN fc.quota_unit = 'seconds' THEN u.reset_credit_seconds ELSE u.reset_credit_count END
          FROM public.ai_user_usage_daily u
          WHERE u.user_id = p_user_id AND u.feature = fc.feature_name AND u.usage_date = v_today_ist
        ), 0),
        'daily_remaining', GREATEST(
          0,
          (GREATEST(0, CASE WHEN v_is_premium THEN fc.premium_daily_limit ELSE fc.free_daily_limit END)
            * CASE WHEN fc.quota_unit = 'seconds' THEN 60 ELSE 1 END)
          - COALESCE((
            SELECT GREATEST(0, CASE WHEN fc.quota_unit = 'seconds' THEN u.seconds_used - u.reset_credit_seconds ELSE u.request_count - u.reset_credit_count END)
            FROM public.ai_user_usage_daily u
            WHERE u.user_id = p_user_id AND u.feature = fc.feature_name AND u.usage_date = v_today_ist
          ), 0)
        ),
        'rolling_7d_used', COALESCE((
          SELECT SUM(GREATEST(0, CASE WHEN fc.quota_unit = 'seconds' THEN u.seconds_used - u.reset_credit_seconds ELSE u.request_count - u.reset_credit_count END))::integer
          FROM public.ai_user_usage_daily u
          WHERE u.user_id = p_user_id AND u.feature = fc.feature_name
            AND u.usage_date >= v_rolling_start AND u.usage_date <= v_today_ist
        ), 0),
        'rolling_7d_actual_used', COALESCE((
          SELECT SUM(CASE WHEN fc.quota_unit = 'seconds' THEN u.seconds_used ELSE u.request_count END)::integer
          FROM public.ai_user_usage_daily u
          WHERE u.user_id = p_user_id AND u.feature = fc.feature_name
            AND u.usage_date >= v_rolling_start AND u.usage_date <= v_today_ist
        ), 0),
        'calendar_week_used', COALESCE((
          SELECT SUM(GREATEST(0, CASE WHEN fc.quota_unit = 'seconds' THEN u.seconds_used - u.reset_credit_seconds ELSE u.request_count - u.reset_credit_count END))::integer
          FROM public.ai_user_usage_daily u
          WHERE u.user_id = p_user_id AND u.feature = fc.feature_name
            AND u.usage_date >= v_week_start AND u.usage_date <= v_today_ist
        ), 0),
        'calendar_week_actual_used', COALESCE((
          SELECT SUM(CASE WHEN fc.quota_unit = 'seconds' THEN u.seconds_used ELSE u.request_count END)::integer
          FROM public.ai_user_usage_daily u
          WHERE u.user_id = p_user_id AND u.feature = fc.feature_name
            AND u.usage_date >= v_week_start AND u.usage_date <= v_today_ist
        ), 0),
        'weekly_remaining', CASE
          WHEN (CASE WHEN v_is_premium THEN fc.premium_weekly_limit ELSE fc.free_weekly_limit END) IS NULL THEN NULL
          ELSE GREATEST(
            0,
            (GREATEST(0, CASE WHEN v_is_premium THEN fc.premium_weekly_limit ELSE fc.free_weekly_limit END)
              * CASE WHEN fc.quota_unit = 'seconds' THEN 60 ELSE 1 END)
            - COALESCE((
              SELECT SUM(GREATEST(0, CASE WHEN fc.quota_unit = 'seconds' THEN u.seconds_used - u.reset_credit_seconds ELSE u.request_count - u.reset_credit_count END))::integer
              FROM public.ai_user_usage_daily u
              WHERE u.user_id = p_user_id AND u.feature = fc.feature_name
                AND u.usage_date >= v_week_start AND u.usage_date <= v_today_ist
            ), 0)
          )
        END,
        'input_tokens_7d', COALESCE((
          SELECT SUM(u.input_tokens)::bigint
          FROM public.ai_user_usage_daily u
          WHERE u.user_id = p_user_id AND u.feature = fc.feature_name
            AND u.usage_date >= v_rolling_start AND u.usage_date <= v_today_ist
        ), 0),
        'output_tokens_7d', COALESCE((
          SELECT SUM(u.output_tokens)::bigint
          FROM public.ai_user_usage_daily u
          WHERE u.user_id = p_user_id AND u.feature = fc.feature_name
            AND u.usage_date >= v_rolling_start AND u.usage_date <= v_today_ist
        ), 0),
        'daily_series', (
          SELECT COALESCE(jsonb_agg(
            jsonb_build_object(
              'usage_date', d.dt::date,
              'used', COALESCE(
                GREATEST(0, CASE WHEN fc.quota_unit = 'seconds' THEN u.seconds_used - u.reset_credit_seconds ELSE u.request_count - u.reset_credit_count END),
                0
              ),
              'actual_used', COALESCE(
                CASE WHEN fc.quota_unit = 'seconds' THEN u.seconds_used ELSE u.request_count END,
                0
              ),
              'reset_credit', COALESCE(
                CASE WHEN fc.quota_unit = 'seconds' THEN u.reset_credit_seconds ELSE u.reset_credit_count END,
                0
              ),
              'input_tokens', COALESCE(u.input_tokens, 0),
              'output_tokens', COALESCE(u.output_tokens, 0),
              'in_calendar_week', (d.dt::date >= v_week_start)
            )
            ORDER BY d.dt::date ASC
          ), '[]'::jsonb)
          FROM generate_series(LEAST(v_rolling_start, v_week_start), v_today_ist, interval '1 day') AS d(dt)
          LEFT JOIN public.ai_user_usage_daily u
            ON u.user_id = p_user_id AND u.feature = fc.feature_name AND u.usage_date = d.dt::date
        )
      ) AS feature_obj
    FROM public.ai_feature_config fc
    WHERE p_include_hidden OR fc.is_visible_to_user = true
  ) t;

  RETURN jsonb_build_object(
    'generated_at', now(),
    'usage_date_ist', v_today_ist,
    'week_start_ist', v_week_start,
    'rolling_start_ist', v_rolling_start,
    'reset_at', v_reset_at,
    'tier', COALESCE(v_tier_info->>'tier', 'free'),
    'subscription_status', COALESCE(v_tier_info->>'subscription_status', 'free'),
    'is_premium', v_is_premium,
    'is_staff_tier', COALESCE((v_tier_info->>'is_staff_tier')::boolean, false),
    'features', v_features
  );
END;
$$;

REVOKE ALL ON FUNCTION public._build_user_ai_quota_overview(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._build_user_ai_quota_overview(uuid, boolean) TO service_role;

-- =========================================================================
-- 7. Student & Admin Public RPCs (authenticated only)
-- =========================================================================
CREATE OR REPLACE FUNCTION public.get_my_ai_quota_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := (SELECT auth.uid());
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  RETURN public._build_user_ai_quota_overview(v_uid, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_user_ai_quota(p_target_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_overview jsonb;
  v_resets jsonb;
BEGIN
  IF NOT (SELECT public.is_admin()) THEN
    RAISE EXCEPTION 'forbidden: admin access required';
  END IF;

  IF p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'target_user_id is required';
  END IF;

  v_overview := public._build_user_ai_quota_overview(p_target_user_id, true);

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', e.id,
      'usage_date', e.usage_date,
      'scope', e.scope,
      'feature_name', e.feature_name,
      'users_affected', e.users_affected,
      'credit_applied_json', e.credit_applied_json,
      'reason', e.reason,
      'reset_by', e.reset_by,
      'created_at', e.created_at
    ) ORDER BY e.created_at DESC
  ), '[]'::jsonb)
  INTO v_resets
  FROM (
    SELECT *
    FROM public.ai_quota_reset_events
    WHERE target_user_id = p_target_user_id OR scope = 'all'
    ORDER BY created_at DESC
    LIMIT 15
  ) e;

  RETURN v_overview || jsonb_build_object('recent_resets', v_resets);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reset_user_ai_quota(
  p_target_user_id uuid,
  p_feature_name text DEFAULT NULL,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id uuid := (SELECT auth.uid());
  v_today_ist date := public.mindflow_ist_date();
  v_clean_feature text := NULLIF(trim(COALESCE(p_feature_name, '')), '');
  v_clean_reason text := NULLIF(trim(left(COALESCE(p_reason, ''), 240)), '');
  v_credits jsonb := '{}'::jsonb;
  v_rows_updated integer := 0;
BEGIN
  IF v_admin_id IS NULL OR NOT (SELECT public.is_admin()) THEN
    RAISE EXCEPTION 'forbidden: admin access required';
  END IF;

  IF p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'target_user_id is required';
  END IF;

  IF v_clean_feature IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.ai_feature_config WHERE feature_name = v_clean_feature
  ) THEN
    RAISE EXCEPTION 'feature_not_found';
  END IF;

  SELECT COALESCE(jsonb_object_agg(
    feature,
    jsonb_build_object('seconds_credited', delta_sec, 'requests_credited', delta_cnt)
  ), '{}'::jsonb)
  INTO v_credits
  FROM (
    SELECT
      feature,
      GREATEST(0, seconds_used - reset_credit_seconds) AS delta_sec,
      GREATEST(0, request_count - reset_credit_count) AS delta_cnt
    FROM public.ai_user_usage_daily
    WHERE user_id = p_target_user_id
      AND usage_date = v_today_ist
      AND (v_clean_feature IS NULL OR feature = v_clean_feature)
      AND (seconds_used > reset_credit_seconds OR request_count > reset_credit_count)
    FOR UPDATE
  ) locked_rows;

  UPDATE public.ai_user_usage_daily u
  SET
    reset_credit_seconds = GREATEST(u.reset_credit_seconds, u.seconds_used),
    reset_credit_count = GREATEST(u.reset_credit_count, u.request_count),
    updated_at = now()
  WHERE u.user_id = p_target_user_id
    AND u.usage_date = v_today_ist
    AND (v_clean_feature IS NULL OR u.feature = v_clean_feature)
    AND (u.seconds_used > u.reset_credit_seconds OR u.request_count > u.reset_credit_count);

  GET DIAGNOSTICS v_rows_updated = ROW_COUNT;

  INSERT INTO public.ai_quota_reset_events (
    usage_date, scope, target_user_id, feature_name,
    users_affected, credit_applied_json, reason, reset_by
  )
  VALUES (
    v_today_ist, 'user', p_target_user_id, v_clean_feature,
    CASE WHEN v_rows_updated > 0 THEN 1 ELSE 0 END,
    v_credits, v_clean_reason, v_admin_id
  );

  RETURN jsonb_build_object(
    'ok', true,
    'usage_date_ist', v_today_ist,
    'target_user_id', p_target_user_id,
    'feature_name', v_clean_feature,
    'rows_updated', v_rows_updated,
    'credits_applied', v_credits
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reset_all_ai_quotas(
  p_feature_name text DEFAULT NULL,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id uuid := (SELECT auth.uid());
  v_today_ist date := public.mindflow_ist_date();
  v_clean_feature text := NULLIF(trim(COALESCE(p_feature_name, '')), '');
  v_clean_reason text := NULLIF(trim(left(COALESCE(p_reason, ''), 240)), '');
  v_users_affected integer := 0;
  v_rows_updated integer := 0;
  v_summary jsonb := '{}'::jsonb;
BEGIN
  IF v_admin_id IS NULL OR NOT (SELECT public.is_super_admin()) THEN
    RAISE EXCEPTION 'forbidden: super_admin access required';
  END IF;

  IF v_clean_feature IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.ai_feature_config WHERE feature_name = v_clean_feature
  ) THEN
    RAISE EXCEPTION 'feature_not_found';
  END IF;

  SELECT
    COALESCE(jsonb_object_agg(
      feature,
      jsonb_build_object('users', user_count, 'seconds_credited', total_sec, 'requests_credited', total_cnt)
    ), '{}'::jsonb),
    COALESCE((
      SELECT COUNT(DISTINCT user_id)::integer
      FROM public.ai_user_usage_daily
      WHERE usage_date = v_today_ist
        AND (v_clean_feature IS NULL OR feature = v_clean_feature)
        AND (seconds_used > reset_credit_seconds OR request_count > reset_credit_count)
    ), 0)
  INTO v_summary, v_users_affected
  FROM (
    SELECT
      feature,
      COUNT(DISTINCT user_id)::integer AS user_count,
      COALESCE(SUM(GREATEST(0, seconds_used - reset_credit_seconds)), 0)::integer AS total_sec,
      COALESCE(SUM(GREATEST(0, request_count - reset_credit_count)), 0)::integer AS total_cnt
    FROM public.ai_user_usage_daily
    WHERE usage_date = v_today_ist
      AND (v_clean_feature IS NULL OR feature = v_clean_feature)
      AND (seconds_used > reset_credit_seconds OR request_count > reset_credit_count)
    GROUP BY feature
  ) agg;

  UPDATE public.ai_user_usage_daily u
  SET
    reset_credit_seconds = GREATEST(u.reset_credit_seconds, u.seconds_used),
    reset_credit_count = GREATEST(u.reset_credit_count, u.request_count),
    updated_at = now()
  WHERE u.usage_date = v_today_ist
    AND (v_clean_feature IS NULL OR u.feature = v_clean_feature)
    AND (u.seconds_used > u.reset_credit_seconds OR u.request_count > u.reset_credit_count);

  GET DIAGNOSTICS v_rows_updated = ROW_COUNT;

  INSERT INTO public.ai_quota_reset_events (
    usage_date, scope, target_user_id, feature_name,
    users_affected, credit_applied_json, reason, reset_by
  )
  VALUES (
    v_today_ist, 'all', NULL, v_clean_feature,
    v_users_affected, v_summary, v_clean_reason, v_admin_id
  );

  RETURN jsonb_build_object(
    'ok', true,
    'usage_date_ist', v_today_ist,
    'feature_name', v_clean_feature,
    'users_affected', v_users_affected,
    'rows_updated', v_rows_updated,
    'summary', v_summary
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_ai_quota_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_ai_quota_overview() TO authenticated;

REVOKE ALL ON FUNCTION public.admin_get_user_ai_quota(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_user_ai_quota(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_reset_user_ai_quota(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_user_ai_quota(uuid, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_reset_all_ai_quotas(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_all_ai_quotas(text, text) TO authenticated;

COMMIT;
