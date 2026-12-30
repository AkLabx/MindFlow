-- v1.0.393.10: Add OpenRouter free-tier fallback model (openrouter/free) with configurable
-- per-model RPM/RPD limits, UTC-midnight auto-recovery, and RPD vs RPM 429 separation.
-- Additive, idempotent, and non-destructive.

-- 1. Add nullable per-row RPM/RPD override columns to public.ai_model_runtime
ALTER TABLE public.ai_model_runtime
    ADD COLUMN IF NOT EXISTS rpm_limit integer NULL,
    ADD COLUMN IF NOT EXISTS rpd_limit integer NULL;

-- 2. Add idempotent CHECK constraints (PostgreSQL does not support ADD CONSTRAINT IF NOT EXISTS)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'ai_model_runtime_rpm_limit_positive_check'
          AND conrelid = 'public.ai_model_runtime'::regclass
    ) THEN
        ALTER TABLE public.ai_model_runtime
            ADD CONSTRAINT ai_model_runtime_rpm_limit_positive_check
            CHECK (rpm_limit IS NULL OR rpm_limit > 0);
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'ai_model_runtime_rpd_limit_positive_check'
          AND conrelid = 'public.ai_model_runtime'::regclass
    ) THEN
        ALTER TABLE public.ai_model_runtime
            ADD CONSTRAINT ai_model_runtime_rpd_limit_positive_check
            CHECK (rpd_limit IS NULL OR rpd_limit > 0);
    END IF;
END;
$$;

-- 3. Seed openrouter/free fallback runtime row idempotently
INSERT INTO public.ai_model_runtime (
    model,
    api_key_name,
    provider,
    priority,
    enabled,
    health_score,
    rpm_limit,
    rpd_limit
)
VALUES (
    'openrouter/free',
    'OPENROUTER_API_KEY',
    'openrouter',
    90,
    true,
    100,
    20,
    50
)
ON CONFLICT (model, api_key_name) DO NOTHING;

-- 4. Update get_execution_plan(text): dynamic rpm_limit fallback + OpenRouter UTC-midnight auto-recovery
CREATE OR REPLACE FUNCTION public.get_execution_plan(p_task text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
    task_cfg record;
    models jsonb;
    plan jsonb;
BEGIN
    SELECT * INTO task_cfg
    FROM public.ai_task_config
    WHERE task = p_task
      AND is_enabled = true;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'Task not found or disabled');
    END IF;

    WITH ranked_models AS (
        SELECT
            amr.model,
            amr.api_key_name,
            amr.provider,
            amr.health_score,
            mc.ordinality AS priority_index
        FROM public.ai_model_runtime amr
        JOIN jsonb_array_elements_text(COALESCE(task_cfg.model_chain, '[]'::jsonb)) WITH ORDINALITY AS mc(model_name, ordinality)
          ON amr.model = mc.model_name
        WHERE amr.enabled = true
          AND amr.available_after <= now()
          AND (
              COALESCE(amr.rpd_exhausted, false) = false
              OR (amr.provider = 'openrouter' AND amr.available_after <= now())
          )
          AND COALESCE(amr.maintenance_mode, false) = false
          AND (amr.disabled_until IS NULL OR amr.disabled_until <= now())
          AND COALESCE(amr.minute_requests, 0) < COALESCE(
              amr.rpm_limit,
              CASE
                  WHEN amr.provider = 'openrouter' THEN 20
                  WHEN amr.model IN ('gemini-4-hydrogen', 'gemini-3.8-flash') THEN 4
                  WHEN amr.model IN ('gemini-3.1-flash-lite', 'gemini-3.5-flash-lite') THEN 14
                  WHEN amr.model LIKE 'gemma%' THEN 28
                  ELSE 4
              END
          )
    )
    SELECT jsonb_agg(
        jsonb_build_object(
            'model', model,
            'api_key_name', api_key_name,
            'provider', provider
        ) ORDER BY priority_index ASC, health_score DESC, provider ASC, model ASC, api_key_name ASC
    ) INTO models
    FROM ranked_models;

    IF models IS NULL OR jsonb_array_length(models) = 0 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'No healthy models currently available (RPM/RPD throttled or cooling down)',
            'task_cfg', jsonb_build_object(
                'batch_size', task_cfg.batch_size,
                'visibility_timeout', task_cfg.visibility_timeout
            )
        );
    END IF;

    plan := jsonb_build_object(
        'success', true,
        'task', task_cfg.task,
        'batch_size', task_cfg.batch_size,
        'visibility_timeout', task_cfg.visibility_timeout,
        'max_attempts', task_cfg.max_attempts,
        'models', models
    );

    RETURN plan;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_execution_plan(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_execution_plan(text) TO service_role;

-- 5. Update 7-arg report_execution_result overload only (6-arg text overload & varchar wrapper left untouched)
CREATE OR REPLACE FUNCTION public.report_execution_result(
    p_model text,
    p_api_key_name text,
    p_status_code integer,
    p_latency_ms integer,
    p_error_classification text,
    p_provider_message text,
    p_retry_after_seconds integer DEFAULT 60
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
    v_record public.ai_model_runtime%ROWTYPE;
    v_next_utc_midnight timestamptz := (date_trunc('day', now() AT TIME ZONE 'UTC') + interval '1 day') AT TIME ZONE 'UTC';
    v_is_new_utc_day boolean;
    v_new_daily_requests integer;
    v_openrouter_rpd_hit boolean;
    v_cooldown_seconds integer;
BEGIN
    SELECT * INTO v_record
    FROM public.ai_model_runtime
    WHERE model = p_model
      AND api_key_name = p_api_key_name
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    IF p_status_code = 200 THEN
        v_is_new_utc_day := (
            v_record.last_success IS NULL
            OR timezone('UTC', v_record.last_success)::date < timezone('UTC', now())::date
        );
        v_new_daily_requests := CASE
            WHEN v_is_new_utc_day THEN 1
            ELSE COALESCE(v_record.daily_requests, 0) + 1
        END;
        v_openrouter_rpd_hit := (v_new_daily_requests >= COALESCE(v_record.rpd_limit, 50));

        UPDATE public.ai_model_runtime
        SET
            consecutive_success = COALESCE(consecutive_success, 0) + 1,
            consecutive_failures = 0,
            consecutive_429 = 0,
            last_success = now(),
            last_http_status = 200,
            last_error = NULL,
            minute_requests = COALESCE(minute_requests, 0) + 1,
            daily_requests = CASE
                WHEN v_record.provider = 'openrouter' THEN v_new_daily_requests
                ELSE COALESCE(daily_requests, 0) + 1
            END,
            average_latency_ms = CASE
                WHEN COALESCE(average_latency_ms, 0) = 0 THEN p_latency_ms
                ELSE (average_latency_ms * 9 + p_latency_ms) / 10
            END,
            health_score = LEAST(100, COALESCE(health_score, 100) + 2),
            rpd_exhausted = CASE
                WHEN v_record.provider = 'openrouter' THEN
                    CASE
                        WHEN v_is_new_utc_day THEN v_openrouter_rpd_hit
                        ELSE (COALESCE(rpd_exhausted, false) OR v_openrouter_rpd_hit)
                    END
                WHEN p_model IN ('gemini-4-hydrogen', 'gemini-3.8-flash') AND (COALESCE(daily_requests, 0) + 1) >= 19 THEN true
                WHEN p_model IN ('gemini-3.1-flash-lite', 'gemini-3.5-flash-lite') AND (COALESCE(daily_requests, 0) + 1) >= 490 THEN true
                ELSE rpd_exhausted
            END,
            available_after = CASE
                WHEN v_record.provider = 'openrouter' AND v_openrouter_rpd_hit THEN v_next_utc_midnight
                ELSE available_after
            END,
            updated_at = now()
        WHERE model = p_model
          AND api_key_name = p_api_key_name;

    -- Check RPD exhaustion BEFORE general 429 so status-429 RPD errors never fall into RPM cooldown
    ELSIF p_error_classification = 'RPD_EXHAUSTED'
       OR (
           v_record.provider = 'openrouter'
           AND p_status_code = 429
           AND (
               COALESCE(p_provider_message, '') ILIKE '%free-models-per-day%'
               OR COALESCE(p_provider_message, '') ILIKE '%per day%'
               OR (
                   COALESCE(p_provider_message, '') ILIKE '%daily%'
                   AND COALESCE(p_provider_message, '') ILIKE '%quota%'
               )
           )
       ) THEN
        UPDATE public.ai_model_runtime
        SET
            consecutive_429 = COALESCE(consecutive_429, 0) + 1,
            consecutive_success = 0,
            last_failure = now(),
            last_error = COALESCE(p_provider_message, 'Daily Quota Exhausted (RPD)'),
            last_http_status = 429,
            rpd_exhausted = true,
            available_after = CASE
                WHEN v_record.provider = 'openrouter' THEN v_next_utc_midnight
                ELSE now() + interval '1 hour'
            END,
            health_score = CASE
                WHEN v_record.provider = 'openrouter' THEN GREATEST(0, COALESCE(health_score, 100) - 30)
                ELSE GREATEST(0, COALESCE(health_score, 100) - 50)
            END,
            updated_at = now()
        WHERE model = p_model
          AND api_key_name = p_api_key_name;

    ELSIF p_status_code = 429 OR p_error_classification IN ('RPM_EXHAUSTED', 'RESOURCE_EXHAUSTED') THEN
        v_cooldown_seconds := CASE
            WHEN v_record.provider = 'openrouter' THEN GREATEST(60, LEAST(COALESCE(p_retry_after_seconds, 90), 120))
            WHEN p_model IN ('gemini-4-hydrogen', 'gemini-3.8-flash') THEN GREATEST(COALESCE(p_retry_after_seconds, 60), 900)
            ELSE GREATEST(0, COALESCE(p_retry_after_seconds, 60))
        END;

        UPDATE public.ai_model_runtime
        SET
            consecutive_429 = COALESCE(consecutive_429, 0) + 1,
            consecutive_success = 0,
            last_failure = now(),
            last_error = COALESCE(p_provider_message, 'Rate Limited (429)'),
            last_http_status = 429,
            available_after = CASE
                -- Avoid truncating an active OpenRouter UTC-midnight RPD lockout on an in-flight RPM 429
                WHEN v_record.provider = 'openrouter'
                     AND COALESCE(rpd_exhausted, false)
                     AND COALESCE(available_after, '-infinity'::timestamptz) > now()
                THEN GREATEST(available_after, now() + make_interval(secs => v_cooldown_seconds))
                ELSE now() + make_interval(secs => v_cooldown_seconds)
            END,
            rpd_exhausted = CASE
                WHEN v_record.provider = 'openrouter' THEN rpd_exhausted
                WHEN p_model IN ('gemini-4-hydrogen', 'gemini-3.8-flash') THEN true
                WHEN COALESCE(p_provider_message, '') ILIKE '%daily%' AND COALESCE(p_provider_message, '') ILIKE '%quota%' THEN true
                ELSE rpd_exhausted
            END,
            disabled_until = NULL,
            health_score = GREATEST(10, COALESCE(health_score, 100) - 25),
            updated_at = now()
        WHERE model = p_model
          AND api_key_name = p_api_key_name;

    ELSIF p_error_classification IN ('AUTH_ERROR', 'PAYMENT_REQUIRED') THEN
        UPDATE public.ai_model_runtime
        SET
            consecutive_failures = COALESCE(consecutive_failures, 0) + 1,
            consecutive_success = 0,
            last_failure = now(),
            last_error = COALESCE(p_provider_message, p_error_classification || ' (' || COALESCE(p_status_code::text, 'unknown') || ')'),
            last_http_status = p_status_code,
            available_after = CASE
                WHEN v_record.provider = 'openrouter'
                     AND COALESCE(rpd_exhausted, false)
                     AND COALESCE(available_after, '-infinity'::timestamptz) > now()
                THEN GREATEST(available_after, now() + interval '1 hour')
                ELSE now() + interval '1 hour'
            END,
            health_score = GREATEST(10, COALESCE(health_score, 100) - 25),
            updated_at = now()
        WHERE model = p_model
          AND api_key_name = p_api_key_name;

    ELSE
        UPDATE public.ai_model_runtime
        SET
            consecutive_failures = COALESCE(consecutive_failures, 0) + 1,
            consecutive_success = 0,
            last_failure = now(),
            last_error = COALESCE(p_provider_message, 'Error (' || COALESCE(p_status_code::text, 'unknown') || ')'),
            last_http_status = p_status_code,
            available_after = CASE
                WHEN v_record.provider = 'openrouter'
                     AND COALESCE(rpd_exhausted, false)
                     AND COALESCE(available_after, '-infinity'::timestamptz) > now()
                THEN GREATEST(available_after, now() + interval '45 seconds')
                ELSE now() + interval '45 seconds'
            END,
            health_score = GREATEST(20, COALESCE(health_score, 100) - 15),
            updated_at = now()
        WHERE model = p_model
          AND api_key_name = p_api_key_name;
    END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.report_execution_result(text, text, integer, integer, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.report_execution_result(text, text, integer, integer, text, text, integer) TO service_role;

-- 6. Idempotently append openrouter/free to the END of model_chain for the 8 LLM tasks (batch_size untouched)
UPDATE public.ai_task_config
SET
    model_chain = COALESCE(model_chain, '[]'::jsonb) || '["openrouter/free"]'::jsonb,
    updated_at = now()
WHERE task IN (
    'ask_ai_tutor',
    'chat',
    'question_extract_v1',
    'question_research_v1',
    'question_taxonomy_v1',
    'question_teacher_v1',
    'question_translation_v1',
    'question_generate_v1'
)
  AND NOT (COALESCE(model_chain, '[]'::jsonb) ? 'openrouter/free');
