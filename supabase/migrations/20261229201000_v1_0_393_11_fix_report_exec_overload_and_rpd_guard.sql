-- v1.0.393.11: Fix PostgREST PGRST203 overload ambiguity on report_execution_result
-- and preserve active OpenRouter UTC-midnight RPD lockouts when last_success IS NULL.

-- 1. Drop redundant legacy 7-arg character varying wrapper overload.
--    Postgres implicitly casts varchar callers to text for the canonical 7-arg text overload,
--    while PostgREST rejects ambiguous identical-name (text vs varchar) overloads with PGRST203.
DROP FUNCTION IF EXISTS public.report_execution_result(
    character varying,
    character varying,
    integer,
    integer,
    character varying,
    character varying,
    integer
);

-- 2. Harden canonical 7-arg text overload so an in-flight 200 arriving while an OpenRouter
--    UTC-midnight RPD lockout is active (even when last_success IS NULL) never clears rpd_exhausted.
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
    v_has_active_openrouter_rpd_lock boolean;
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

    v_has_active_openrouter_rpd_lock := (
        v_record.provider = 'openrouter'
        AND COALESCE(v_record.rpd_exhausted, false)
        AND COALESCE(v_record.available_after, '-infinity'::timestamptz) > now()
    );

    IF p_status_code = 200 THEN
        v_is_new_utc_day := (
            NOT v_has_active_openrouter_rpd_lock
            AND (
                v_record.last_success IS NULL
                OR timezone('UTC', v_record.last_success)::date < timezone('UTC', now())::date
            )
        );
        v_new_daily_requests := CASE
            WHEN v_is_new_utc_day THEN 1
            ELSE COALESCE(v_record.daily_requests, 0) + 1
        END;
        v_openrouter_rpd_hit := (
            v_has_active_openrouter_rpd_lock
            OR v_new_daily_requests >= COALESCE(v_record.rpd_limit, 50)
        );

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
                        WHEN v_has_active_openrouter_rpd_lock THEN true
                        WHEN v_is_new_utc_day THEN v_openrouter_rpd_hit
                        ELSE (COALESCE(rpd_exhausted, false) OR v_openrouter_rpd_hit)
                    END
                WHEN p_model IN ('gemini-4-hydrogen', 'gemini-3.8-flash') AND (COALESCE(daily_requests, 0) + 1) >= 19 THEN true
                WHEN p_model IN ('gemini-3.1-flash-lite', 'gemini-3.5-flash-lite') AND (COALESCE(daily_requests, 0) + 1) >= 490 THEN true
                ELSE rpd_exhausted
            END,
            available_after = CASE
                WHEN v_has_active_openrouter_rpd_lock THEN GREATEST(available_after, v_next_utc_midnight)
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
                WHEN v_has_active_openrouter_rpd_lock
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
                WHEN v_has_active_openrouter_rpd_lock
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
                WHEN v_has_active_openrouter_rpd_lock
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
