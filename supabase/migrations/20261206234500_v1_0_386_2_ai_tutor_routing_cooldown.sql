-- v1.0.386.2: Seed gemini-4-hydrogen, add 20-RPD immediate 429 cooldown, and prioritize 500-RPD Lite models for ask_ai_tutor

INSERT INTO public.ai_model_runtime (model, provider, api_key_name, enabled, health_score)
SELECT 'gemini-4-hydrogen', 'google', key_name, true, 100
FROM unnest(ARRAY[
    'GEMINI_API_KEY_v1',
    'GEMINI_API_KEY_FALLBACK_v1',
    'enrich-ques-api_v1',
    'enrich-ques-api-fallback_v1'
]) AS key_name
WHERE NOT EXISTS (
    SELECT 1 FROM public.ai_model_runtime amr
    WHERE amr.model = 'gemini-4-hydrogen' AND amr.api_key_name = key_name
);

CREATE OR REPLACE FUNCTION public.get_execution_plan(p_task text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    task_cfg record;
    models jsonb;
    plan jsonb;
BEGIN
    SELECT * INTO task_cfg FROM public.ai_task_config WHERE task = p_task AND is_enabled = true;

    IF task_cfg IS NULL THEN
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
        JOIN jsonb_array_elements_text(task_cfg.model_chain) WITH ORDINALITY AS mc(model_name, ordinality)
          ON amr.model = mc.model_name
        WHERE amr.enabled = true
          AND amr.available_after <= now()
          AND amr.rpd_exhausted = false
          AND amr.maintenance_mode = false
          AND (amr.disabled_until IS NULL OR amr.disabled_until <= now())
          AND (
              (amr.model IN ('gemini-4-hydrogen', 'gemini-3.8-flash') AND amr.minute_requests < 4) OR
              (amr.model IN ('gemini-3.1-flash-lite', 'gemini-3.5-flash-lite') AND amr.minute_requests < 14) OR
              (amr.model LIKE 'gemma%' AND amr.minute_requests < 28) OR
              (amr.model NOT IN ('gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite') AND NOT amr.model LIKE 'gemma%' AND amr.minute_requests < 4)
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
 SET search_path TO 'public'
AS $function$
DECLARE
    v_record public.ai_model_runtime%ROWTYPE;
BEGIN
    SELECT * INTO v_record FROM public.ai_model_runtime
    WHERE model = p_model AND api_key_name = p_api_key_name;

    IF v_record IS NULL THEN
        RETURN;
    END IF;

    IF p_status_code = 200 THEN
        UPDATE public.ai_model_runtime
        SET
            consecutive_success = consecutive_success + 1,
            consecutive_failures = 0,
            consecutive_429 = 0,
            last_success = now(),
            last_http_status = 200,
            last_error = NULL,
            minute_requests = minute_requests + 1,
            daily_requests = daily_requests + 1,
            average_latency_ms = CASE WHEN average_latency_ms = 0 THEN p_latency_ms ELSE (average_latency_ms * 9 + p_latency_ms) / 10 END,
            health_score = LEAST(100, health_score + 2),
            rpd_exhausted = CASE
                WHEN p_model IN ('gemini-4-hydrogen', 'gemini-3.8-flash') AND (daily_requests + 1) >= 19 THEN true
                WHEN p_model IN ('gemini-3.1-flash-lite', 'gemini-3.5-flash-lite') AND (daily_requests + 1) >= 490 THEN true
                ELSE rpd_exhausted
            END,
            updated_at = now()
        WHERE model = p_model AND api_key_name = p_api_key_name;

    ELSIF p_status_code = 429 OR p_error_classification IN ('RPM_EXHAUSTED', 'RESOURCE_EXHAUSTED') THEN
        UPDATE public.ai_model_runtime
        SET
            consecutive_429 = consecutive_429 + 1,
            consecutive_success = 0,
            last_failure = now(),
            last_error = COALESCE(p_provider_message, 'Rate Limited (429)'),
            last_http_status = 429,
            available_after = now() + (
                CASE
                    WHEN p_model IN ('gemini-4-hydrogen', 'gemini-3.8-flash') THEN GREATEST(COALESCE(p_retry_after_seconds, 60), 900)
                    ELSE COALESCE(p_retry_after_seconds, 60)
                END || ' seconds'
            )::interval,
            rpd_exhausted = CASE
                WHEN p_model IN ('gemini-4-hydrogen', 'gemini-3.8-flash') THEN true
                WHEN p_provider_message ILIKE '%daily%' AND p_provider_message ILIKE '%quota%' THEN true
                ELSE rpd_exhausted
            END,
            disabled_until = NULL,
            health_score = GREATEST(10, health_score - 25),
            updated_at = now()
        WHERE model = p_model AND api_key_name = p_api_key_name;

    ELSIF p_error_classification = 'RPD_EXHAUSTED' THEN
        UPDATE public.ai_model_runtime
        SET
            consecutive_429 = consecutive_429 + 1,
            consecutive_success = 0,
            last_failure = now(),
            last_error = COALESCE(p_provider_message, 'Daily Quota Exhausted (RPD)'),
            last_http_status = 429,
            rpd_exhausted = true,
            available_after = now() + interval '1 hour',
            health_score = GREATEST(0, health_score - 50),
            updated_at = now()
        WHERE model = p_model AND api_key_name = p_api_key_name;

    ELSE
        UPDATE public.ai_model_runtime
        SET
            consecutive_failures = consecutive_failures + 1,
            consecutive_success = 0,
            last_failure = now(),
            last_error = COALESCE(p_provider_message, 'Error (' || p_status_code || ')'),
            last_http_status = p_status_code,
            available_after = now() + interval '45 seconds',
            health_score = GREATEST(20, health_score - 15),
            updated_at = now()
        WHERE model = p_model AND api_key_name = p_api_key_name;
    END IF;
END;
$function$;

UPDATE public.ai_task_config
SET
    model_chain = '["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-4-hydrogen", "gemini-3.8-flash", "gemma-4-31b-it", "gemma-4-26b-a4b-it"]'::jsonb,
    updated_at = now()
WHERE task = 'ask_ai_tutor';
