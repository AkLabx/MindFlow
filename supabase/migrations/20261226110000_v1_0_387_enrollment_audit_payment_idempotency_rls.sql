-- MindFlow v1.0.387 (Gen 2 Step 7):
-- Admin Enrollment Lifecycle RPCs, Idempotent Payment Retry, and Hardened RLS/Grants.
--
-- Scope (approved via Circuit Breakers #1, #3, #5):
--   1. Revoke unsafe anon/write table privileges on public.payments (reads go through RLS,
--      writes go exclusively through SECURITY DEFINER RPCs) and drop permissive no-op policy.
--   2. Harden public.enforce_mock_test_attempt_mode() on INSERT so expired/revoked users
--      cannot directly insert in_progress attempts for locked paid or out-of-window tests.
--   3. Make public.submit_course_payment_request() idempotent when the caller retries the
--      exact same (auth.uid(), series_id, upi_reference) while pending_verification.
--   4. Add additive admin-only RPCs:
--        - public.admin_revoke_course_entitlement(p_entitlement_id, p_admin_note)
--        - public.admin_extend_course_entitlement(p_entitlement_id, p_extend_days, p_admin_note)
--      leaving public.payments revenue rows untouched (optional audit note appended only
--      when a linked payment_id exists).
--   5. Enrich public.lookup_student_for_enrollment() JSON output additively with payment
--      reference metadata and computed is_currently_active flag (unchanged signature).

-- ---------------------------------------------------------------------------
-- 1. Hardened privileges & RLS on public.payments
-- ---------------------------------------------------------------------------
REVOKE ALL ON TABLE public.payments FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.payments FROM authenticated;
GRANT SELECT ON TABLE public.payments TO authenticated;

DROP POLICY IF EXISTS "Block all client-side mutations on payments." ON public.payments;

-- ---------------------------------------------------------------------------
-- 2. Enforce paid entitlement & schedule window on direct mock_test_attempts INSERT
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_mock_test_attempt_mode()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_test record;
  v_trusted boolean := (
    COALESCE((SELECT current_setting('mindflow.server_scoring', true)), '') = 'on'
    OR COALESCE((SELECT current_setting('request.jwt.claim.role', true)), '') = 'service_role'
    OR ((SELECT auth.uid()) IS NULL AND (SELECT session_user) IN ('postgres', 'supabase_admin'))
    OR COALESCE((SELECT public.is_admin()), false)
  );
BEGIN
  IF NEW.attempt_mode IS NULL OR NEW.attempt_mode NOT IN ('mock', 'instant') THEN
    RAISE EXCEPTION 'Invalid mock test attempt_mode: %', NEW.attempt_mode;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.attempt_mode IS DISTINCT FROM OLD.attempt_mode AND NOT v_trusted THEN
      RAISE EXCEPTION 'Attempt mode cannot be changed once an attempt has started';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' AND NEW.test_id IS NOT NULL THEN
    SELECT
      t.id,
      t.series_id,
      COALESCE(t.attempt_mode, 'mock_only') AS attempt_mode,
      COALESCE(t.is_published, false) AS is_published,
      COALESCE(t.is_free_demo, false) AS is_free_demo,
      t.release_date,
      t.expiry_date,
      COALESCE(ms.is_published, false) AS series_published,
      COALESCE(ec.is_active, false) AS category_active
    INTO v_test
    FROM public.mock_tests t
    LEFT JOIN public.mock_series ms ON ms.id = t.series_id
    LEFT JOIN public.mock_categories ec ON ec.id = ms.category_id
    WHERE t.id = NEW.test_id;

    IF NOT FOUND THEN
      IF NOT v_trusted THEN
        RAISE EXCEPTION 'Mock test not found.' USING ERRCODE = 'P0002';
      END IF;
      RETURN NEW;
    END IF;

    IF NOT v_trusted THEN
      IF NOT (
        v_test.is_published = true
        AND v_test.series_published = true
        AND v_test.category_active = true
        AND (v_test.release_date IS NULL OR v_test.release_date <= now())
        AND (v_test.expiry_date IS NULL OR v_test.expiry_date > now())
      ) THEN
        RAISE EXCEPTION 'This mock test is not currently available outside its scheduled window'
          USING ERRCODE = '42501';
      END IF;

      IF NOT v_test.is_free_demo
         AND NOT COALESCE(public.has_mock_series_access(v_test.series_id), false) THEN
        RAISE EXCEPTION 'Course purchase required to access this mock test'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    IF v_test.attempt_mode = 'mock_only' AND NEW.attempt_mode <> 'mock' THEN
      RAISE EXCEPTION 'This test only permits standard Mock Test Mode attempts';
    END IF;

    IF v_test.attempt_mode = 'instant_only' AND NEW.attempt_mode <> 'instant' THEN
      RAISE EXCEPTION 'This test only permits Instant Answer Mode attempts';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.enforce_mock_test_attempt_mode() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Idempotent retry support in submit_course_payment_request()
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_course_payment_request(
  p_series_id uuid,
  p_upi_reference text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_upi_clean text;
  v_student_id text;
  v_series record;
  v_existing_same record;
  v_existing_pending record;
  v_order_code text;
  v_validity_days integer;
  v_clean_route text;
  v_target_route text;
  v_payment_id uuid;
  v_created_at timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to submit a payment request.' USING ERRCODE = '42501';
  END IF;

  v_upi_clean := UPPER(REGEXP_REPLACE(BTRIM(COALESCE(p_upi_reference, '')), '\s+', '', 'g'));
  IF LENGTH(v_upi_clean) < 6 OR LENGTH(v_upi_clean) > 64 OR v_upi_clean !~ '^[A-Z0-9._/-]+$' THEN
    RAISE EXCEPTION 'Enter a valid UPI Transaction Reference / UTR (6 to 64 characters).' USING ERRCODE = '22023';
  END IF;

  SELECT s.id, s.name, s.price_inr, s.is_premium, s.validity_days, s.course_type, s.is_published, s.target_route
  INTO v_series
  FROM public.mock_series s
  WHERE s.id = p_series_id;

  IF NOT FOUND OR COALESCE(v_series.is_published, false) = false THEN
    RAISE EXCEPTION 'Selected course is not available for purchase.' USING ERRCODE = 'P0002';
  END IF;

  IF COALESCE(v_series.price_inr, 0) <= 0 AND COALESCE(v_series.is_premium, false) = false THEN
    RAISE EXCEPTION 'This course is already free and does not require purchase.' USING ERRCODE = '22023';
  END IF;

  SELECT p.student_id
  INTO v_student_id
  FROM public.profiles p
  WHERE p.id = v_uid;

  IF v_student_id IS NULL THEN
    RAISE EXCEPTION 'Student profile could not be verified.' USING ERRCODE = 'P0002';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('upi_ref:' || v_upi_clean));
  PERFORM pg_advisory_xact_lock(hashtext('pay_req:' || v_uid::text || ':' || p_series_id::text));

  -- Idempotent retry: if this exact caller already submitted this exact UTR for this series
  -- and it is still pending verification, return the existing receipt cleanly.
  SELECT
    pay.id,
    pay.order_code,
    pay.status,
    pay.amount,
    pay.target_route,
    pay.validity_days,
    pay.upi_reference,
    pay.student_id_snapshot,
    pay.created_at
  INTO v_existing_same
  FROM public.payments pay
  WHERE pay.user_id = v_uid
    AND pay.series_id = p_series_id
    AND pay.status = 'pending_verification'
    AND pay.upi_reference IS NOT NULL
    AND UPPER(REGEXP_REPLACE(BTRIM(pay.upi_reference), '\s+', '', 'g')) = v_upi_clean
  ORDER BY pay.created_at DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'idempotent', true,
      'payment_id', v_existing_same.id,
      'order_code', COALESCE(v_existing_same.order_code, ''),
      'status', 'pending_verification',
      'student_id', COALESCE(v_existing_same.student_id_snapshot, v_student_id),
      'amount_inr', GREATEST(0, COALESCE(v_existing_same.amount, v_series.price_inr, 0)),
      'series_id', v_series.id,
      'series_name', v_series.name,
      'target_route', COALESCE(NULLIF(BTRIM(v_existing_same.target_route), ''), '/mcqs/test-series/series/' || v_series.id::text),
      'validity_days', GREATEST(1, LEAST(3650, COALESCE(v_existing_same.validity_days, v_series.validity_days, 365))),
      'upi_reference', v_upi_clean,
      'created_at', v_existing_same.created_at
    );
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.payments pay
    WHERE pay.upi_reference IS NOT NULL
      AND UPPER(REGEXP_REPLACE(BTRIM(pay.upi_reference), '\s+', '', 'g')) = v_upi_clean
      AND pay.status IN ('pending_verification', 'paid')
  ) THEN
    RAISE EXCEPTION 'This UPI Reference / UTR has already been submitted.' USING ERRCODE = '23505';
  END IF;

  SELECT pay.id, pay.order_code
  INTO v_existing_pending
  FROM public.payments pay
  WHERE pay.user_id = v_uid
    AND pay.series_id = p_series_id
    AND pay.status = 'pending_verification'
  ORDER BY pay.created_at DESC
  LIMIT 1;

  IF FOUND THEN
    RAISE EXCEPTION 'A payment verification request is already pending for this course (Order %).',
      COALESCE(v_existing_pending.order_code, v_existing_pending.id::text)
      USING ERRCODE = '23505';
  END IF;

  v_validity_days := GREATEST(1, LEAST(3650, COALESCE(v_series.validity_days, 365)));
  v_clean_route := NULLIF(BTRIM(COALESCE(v_series.target_route, '')), '');
  IF v_clean_route IS NOT NULL AND v_clean_route LIKE '/%' AND v_clean_route NOT LIKE '//%' THEN
    v_target_route := v_clean_route;
  ELSE
    v_target_route := '/mcqs/test-series/series/' || v_series.id::text;
  END IF;
  v_order_code := 'ORD-' || to_char(timezone('UTC', now()), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO public.payments (
    user_id,
    razorpay_payment_id,
    razorpay_order_id,
    order_code,
    amount,
    currency,
    status,
    plan_purchased,
    series_id,
    course_type,
    target_route,
    validity_days,
    payment_method,
    upi_reference,
    student_id_snapshot
  )
  VALUES (
    v_uid,
    NULL,
    v_order_code,
    v_order_code,
    GREATEST(0, COALESCE(v_series.price_inr, 0)),
    'INR',
    'pending_verification',
    v_series.name,
    v_series.id,
    COALESCE(v_series.course_type, 'mock_series'),
    v_target_route,
    v_validity_days,
    'upi_manual',
    v_upi_clean,
    v_student_id
  )
  RETURNING id, created_at INTO v_payment_id, v_created_at;

  RETURN jsonb_build_object(
    'ok', true,
    'idempotent', false,
    'payment_id', v_payment_id,
    'order_code', v_order_code,
    'status', 'pending_verification',
    'student_id', v_student_id,
    'amount_inr', GREATEST(0, COALESCE(v_series.price_inr, 0)),
    'series_id', v_series.id,
    'series_name', v_series.name,
    'target_route', v_target_route,
    'validity_days', v_validity_days,
    'upi_reference', v_upi_clean,
    'created_at', v_created_at
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.submit_course_payment_request(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_course_payment_request(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Additive Admin Entitlement Diagnostic RPCs (payments ledger untouched)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_revoke_course_entitlement(
  p_entitlement_id uuid,
  p_admin_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_admin_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_clean_note text := NULLIF(LEFT(BTRIM(COALESCE(p_admin_note, '')), 240), '');
  v_ent record;
  v_prev_status text;
  v_audit_line text;
BEGIN
  IF v_admin_uid IS NULL OR NOT (SELECT public.is_admin()) THEN
    RAISE EXCEPTION 'Only administrators can revoke course entitlements.' USING ERRCODE = '42501';
  END IF;

  IF p_entitlement_id IS NULL THEN
    RAISE EXCEPTION 'Entitlement ID is required.' USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_ent
  FROM public.user_course_entitlements uce
  WHERE uce.id = p_entitlement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Course entitlement not found.' USING ERRCODE = 'P0002';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('entitlement:' || v_ent.user_id::text || ':' || v_ent.series_id::text));

  v_prev_status := v_ent.status;

  UPDATE public.user_course_entitlements
  SET
    status = 'revoked',
    granted_by = v_admin_uid,
    updated_at = v_now
  WHERE id = v_ent.id;

  IF v_ent.payment_id IS NOT NULL AND v_clean_note IS NOT NULL THEN
    v_audit_line := '[REVOKED ' || to_char(timezone('UTC', v_now), 'YYYY-MM-DD') || ']: ' || v_clean_note;
    UPDATE public.payments
    SET admin_note = CASE
      WHEN NULLIF(BTRIM(COALESCE(admin_note, '')), '') IS NULL THEN v_audit_line
      ELSE LEFT(admin_note || ' | ' || v_audit_line, 1000)
    END
    WHERE id = v_ent.payment_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'entitlement_id', v_ent.id,
    'user_id', v_ent.user_id,
    'student_id', v_ent.student_id_snapshot,
    'series_id', v_ent.series_id,
    'previous_status', v_prev_status,
    'status', 'revoked',
    'valid_until', v_ent.valid_until,
    'updated_at', v_now
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_revoke_course_entitlement(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_revoke_course_entitlement(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_extend_course_entitlement(
  p_entitlement_id uuid,
  p_extend_days integer,
  p_admin_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_admin_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_days integer;
  v_clean_note text := NULLIF(LEFT(BTRIM(COALESCE(p_admin_note, '')), 240), '');
  v_ent record;
  v_base timestamptz;
  v_new_valid_until timestamptz;
  v_audit_line text;
BEGIN
  IF v_admin_uid IS NULL OR NOT (SELECT public.is_admin()) THEN
    RAISE EXCEPTION 'Only administrators can extend course entitlements.' USING ERRCODE = '42501';
  END IF;

  IF p_entitlement_id IS NULL THEN
    RAISE EXCEPTION 'Entitlement ID is required.' USING ERRCODE = '22023';
  END IF;

  IF p_extend_days IS NULL OR p_extend_days < 1 OR p_extend_days > 3650 THEN
    RAISE EXCEPTION 'Extension days must be between 1 and 3650.' USING ERRCODE = '22023';
  END IF;

  v_days := p_extend_days;

  SELECT *
  INTO v_ent
  FROM public.user_course_entitlements uce
  WHERE uce.id = p_entitlement_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Course entitlement not found.' USING ERRCODE = 'P0002';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('entitlement:' || v_ent.user_id::text || ':' || v_ent.series_id::text));

  v_base := CASE
    WHEN v_ent.status = 'active' AND v_ent.valid_until > v_now THEN v_ent.valid_until
    ELSE v_now
  END;
  v_new_valid_until := v_base + make_interval(days => v_days);

  UPDATE public.user_course_entitlements
  SET
    status = 'active',
    starts_at = LEAST(starts_at, v_now),
    valid_until = v_new_valid_until,
    granted_by = v_admin_uid,
    updated_at = v_now
  WHERE id = v_ent.id;

  IF v_ent.payment_id IS NOT NULL AND v_clean_note IS NOT NULL THEN
    v_audit_line := '[EXTENDED +' || v_days::text || 'd ' || to_char(timezone('UTC', v_now), 'YYYY-MM-DD') || ']: ' || v_clean_note;
    UPDATE public.payments
    SET admin_note = CASE
      WHEN NULLIF(BTRIM(COALESCE(admin_note, '')), '') IS NULL THEN v_audit_line
      ELSE LEFT(admin_note || ' | ' || v_audit_line, 1000)
    END
    WHERE id = v_ent.payment_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'entitlement_id', v_ent.id,
    'user_id', v_ent.user_id,
    'student_id', v_ent.student_id_snapshot,
    'series_id', v_ent.series_id,
    'previous_status', v_ent.status,
    'previous_valid_until', v_ent.valid_until,
    'status', 'active',
    'valid_until', v_new_valid_until,
    'extended_days', v_days,
    'updated_at', v_now
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.admin_extend_course_entitlement(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_extend_course_entitlement(uuid, integer, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Enrich lookup_student_for_enrollment() JSON additively (same signature)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.lookup_student_for_enrollment(p_student_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_clean_id text;
  v_profile record;
  v_entitlements jsonb;
  v_payments jsonb;
BEGIN
  IF NOT (SELECT public.is_admin()) THEN
    RAISE EXCEPTION 'Only administrators can look up student enrollment accounts.' USING ERRCODE = '42501';
  END IF;

  v_clean_id := UPPER(BTRIM(COALESCE(p_student_id, '')));
  IF v_clean_id = '' THEN
    RETURN jsonb_build_object('found', false, 'profile', NULL, 'entitlements', '[]'::jsonb, 'recent_payments', '[]'::jsonb);
  END IF;

  SELECT p.id, p.student_id, p.full_name, p.email, p.target_exam, p.created_at
  INTO v_profile
  FROM public.profiles p
  WHERE UPPER(p.student_id) = v_clean_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('found', false, 'profile', NULL, 'entitlements', '[]'::jsonb, 'recent_payments', '[]'::jsonb);
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', uce.id,
        'series_id', uce.series_id,
        'series_name', ms.name,
        'course_type', uce.course_type,
        'status', uce.status,
        'starts_at', uce.starts_at,
        'valid_until', uce.valid_until,
        'updated_at', uce.updated_at,
        'payment_id', uce.payment_id,
        'order_code', pay.order_code,
        'payment_status', pay.status,
        'payment_method', pay.payment_method,
        'admin_note', pay.admin_note,
        'is_currently_active', (uce.status = 'active' AND uce.valid_until > now())
      )
      ORDER BY uce.valid_until DESC
    ),
    '[]'::jsonb
  )
  INTO v_entitlements
  FROM public.user_course_entitlements uce
  LEFT JOIN public.mock_series ms ON ms.id = uce.series_id
  LEFT JOIN public.payments pay ON pay.id = uce.payment_id
  WHERE uce.user_id = v_profile.id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', p_row.id,
        'order_code', p_row.order_code,
        'series_id', p_row.series_id,
        'plan_purchased', p_row.plan_purchased,
        'amount', p_row.amount,
        'status', p_row.status,
        'payment_method', p_row.payment_method,
        'upi_reference', p_row.upi_reference,
        'created_at', p_row.created_at
      )
      ORDER BY p_row.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_payments
  FROM (
    SELECT id, order_code, series_id, plan_purchased, amount, status, payment_method, upi_reference, created_at
    FROM public.payments
    WHERE user_id = v_profile.id
    ORDER BY created_at DESC
    LIMIT 10
  ) p_row;

  RETURN jsonb_build_object(
    'found', true,
    'profile', jsonb_build_object(
      'id', v_profile.id,
      'student_id', v_profile.student_id,
      'full_name', v_profile.full_name,
      'email', v_profile.email,
      'target_exam', v_profile.target_exam,
      'created_at', v_profile.created_at
    ),
    'entitlements', v_entitlements,
    'recent_payments', v_payments
  );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.lookup_student_for_enrollment(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lookup_student_for_enrollment(text) TO authenticated;
