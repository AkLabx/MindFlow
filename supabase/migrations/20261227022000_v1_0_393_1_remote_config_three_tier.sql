-- v1.0.393.1: Remote App Configuration 3-Tier Least-Privilege Foundation
-- Strictly non-destructive: zero dropped columns/tables, preserves legacy keys in app_ui_config for dual-read backward compatibility.

-- ============================================================================
-- 1. Tier 1 Hardening: public.app_ui_config (Public-safe Shell UI only)
--    SELECT remains readable by anon + authenticated for Frame 0 Intro,
--    AuthPage Branding/Theme, and pre-auth Maintenance / Force Update screens.
--    Write grants explicitly revoked from anon (defense-in-depth alongside RLS).
-- ============================================================================
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.app_ui_config FROM anon;

ALTER TABLE public.app_ui_config
  ADD COLUMN IF NOT EXISTS system_ops jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS announcements jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON TABLE public.app_ui_config IS
  'Tier 1 public-safe shell UI config (intro, theme, loading, public branding, system_ops, public announcements). Readable by anon + authenticated; writes restricted to is_admin().';

-- ============================================================================
-- 2. Tier 2: public.app_runtime_config (Authenticated-only operational config)
--    Holds dashboard layout, onboarding copy/steps, Live AI proxy config,
--    payments (UPI ID, payee info), and support/legal/social metadata.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.app_runtime_config (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  version integer NOT NULL DEFAULT 1,
  dashboard jsonb NOT NULL DEFAULT '{}'::jsonb,
  onboarding jsonb NOT NULL DEFAULT '{}'::jsonb,
  live_talk jsonb NOT NULL DEFAULT '{}'::jsonb,
  payments jsonb NOT NULL DEFAULT '{}'::jsonb,
  support_legal jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);

COMMENT ON TABLE public.app_runtime_config IS
  'Tier 2 authenticated-only runtime config (dashboard layout, onboarding, live_talk proxy, payments/UPI, support & legal). Never readable by anon; writes restricted to is_admin().';

CREATE OR REPLACE FUNCTION public.handle_app_runtime_config_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $function$
BEGIN
  NEW.version = OLD.version + 1;
  NEW.updated_at = now();
  NEW.updated_by = (SELECT auth.uid());
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS on_app_runtime_config_update ON public.app_runtime_config;
CREATE TRIGGER on_app_runtime_config_update
  BEFORE UPDATE ON public.app_runtime_config
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_app_runtime_config_update();

ALTER TABLE public.app_runtime_config ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.app_runtime_config FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_runtime_config TO authenticated;

DROP POLICY IF EXISTS "app_runtime_config_auth_read" ON public.app_runtime_config;
CREATE POLICY "app_runtime_config_auth_read"
  ON public.app_runtime_config
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "app_runtime_config_admin_insert" ON public.app_runtime_config;
CREATE POLICY "app_runtime_config_admin_insert"
  ON public.app_runtime_config
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "app_runtime_config_admin_update" ON public.app_runtime_config;
CREATE POLICY "app_runtime_config_admin_update"
  ON public.app_runtime_config
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "app_runtime_config_admin_delete" ON public.app_runtime_config;
CREATE POLICY "app_runtime_config_admin_delete"
  ON public.app_runtime_config
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_admin()));

-- Idempotently ensure singleton row exists and backfill legacy values from app_ui_config
INSERT INTO public.app_runtime_config (id, version, dashboard, onboarding, live_talk, payments, support_legal)
VALUES (1, 1, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb)
ON CONFLICT (id) DO NOTHING;

UPDATE public.app_runtime_config rc
SET
  onboarding = CASE
    WHEN rc.onboarding = '{}'::jsonb AND jsonb_typeof(ui.branding->'onboarding') = 'object'
      THEN ui.branding->'onboarding'
    ELSE rc.onboarding
  END,
  live_talk = CASE
    WHEN rc.live_talk = '{}'::jsonb AND jsonb_typeof(ui.dashboard->'liveTalk') = 'object'
      THEN ui.dashboard->'liveTalk'
    ELSE rc.live_talk
  END,
  payments = CASE
    WHEN rc.payments = '{}'::jsonb AND coalesce(nullif(btrim(ui.branding->>'upi_id'), ''), '') <> ''
      THEN jsonb_build_object('upiId', btrim(ui.branding->>'upi_id'))
    ELSE rc.payments
  END
FROM public.app_ui_config ui
WHERE rc.id = 1 AND ui.id = 1
  AND (
    (rc.onboarding = '{}'::jsonb AND jsonb_typeof(ui.branding->'onboarding') = 'object')
    OR (rc.live_talk = '{}'::jsonb AND jsonb_typeof(ui.dashboard->'liveTalk') = 'object')
    OR (rc.payments = '{}'::jsonb AND coalesce(nullif(btrim(ui.branding->>'upi_id'), ''), '') <> '')
  );

-- ============================================================================
-- 3. Tier 2: public.app_feature_flags (Authenticated-only feature toggles)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.app_feature_flags (
  flag_key text PRIMARY KEY CHECK (flag_key ~ '^[a-z][a-z0-9_]{1,63}$'),
  display_name text NOT NULL,
  description text NOT NULL DEFAULT '',
  is_enabled boolean NOT NULL DEFAULT true,
  admin_only_beta boolean NOT NULL DEFAULT false,
  starts_at timestamptz,
  ends_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  CONSTRAINT app_feature_flags_window_check CHECK (
    starts_at IS NULL OR ends_at IS NULL OR ends_at > starts_at
  )
);

COMMENT ON TABLE public.app_feature_flags IS
  'Tier 2 authenticated-only remote feature flags with optional schedule window and admin-only beta gating. Writes restricted to is_admin().';

CREATE OR REPLACE FUNCTION public.handle_app_feature_flags_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $function$
BEGIN
  NEW.updated_at = now();
  NEW.updated_by = (SELECT auth.uid());
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS on_app_feature_flags_update ON public.app_feature_flags;
CREATE TRIGGER on_app_feature_flags_update
  BEFORE UPDATE ON public.app_feature_flags
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_app_feature_flags_update();

ALTER TABLE public.app_feature_flags ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.app_feature_flags FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_feature_flags TO authenticated;

DROP POLICY IF EXISTS "app_feature_flags_auth_read" ON public.app_feature_flags;
CREATE POLICY "app_feature_flags_auth_read"
  ON public.app_feature_flags
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "app_feature_flags_admin_insert" ON public.app_feature_flags;
CREATE POLICY "app_feature_flags_admin_insert"
  ON public.app_feature_flags
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "app_feature_flags_admin_update" ON public.app_feature_flags;
CREATE POLICY "app_feature_flags_admin_update"
  ON public.app_feature_flags
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "app_feature_flags_admin_delete" ON public.app_feature_flags;
CREATE POLICY "app_feature_flags_admin_delete"
  ON public.app_feature_flags
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_admin()));

INSERT INTO public.app_feature_flags (flag_key, display_name, description, is_enabled, admin_only_beta)
VALUES
  ('live_ai_talk', 'Live AI Talk & Viva', 'Enables Mindy real-time voice coaching and Viva sessions.', true, false),
  ('community_chat', 'Community Chatrooms', 'Enables public study rooms and direct messaging.', true, false),
  ('paid_checkout', 'Paid Course Checkout', 'Enables UPI checkout and manual payment requests for paid mock series.', true, false),
  ('exam_blueprints', 'Exam Blueprints (God-Mode)', 'Controls blueprint creation tools (always requires admin RBAC when restricted).', true, true),
  ('hindi_first_ui', 'Hindi-First Default UI', 'Defaults newly created sessions to Hindi explanations where available.', false, true),
  ('new_intro_beta', 'New Intro Animations Beta', 'Gates newly built startup intro animations for admin preview before public launch.', true, true)
ON CONFLICT (flag_key) DO NOTHING;

-- ============================================================================
-- 4. Tier 3: public.app_config_revisions (Admin-only immutable audit log)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.app_config_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL CHECK (scope IN ('ui_config', 'runtime_config', 'feature_flags')),
  section text NOT NULL,
  config_version integer,
  previous_payload jsonb,
  next_payload jsonb NOT NULL,
  summary text,
  changed_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.app_config_revisions IS
  'Tier 3 admin-only append-only configuration revision & rollback history. Zero anon or student access; no UPDATE/DELETE policies.';

CREATE INDEX IF NOT EXISTS idx_app_config_revisions_scope_section_created
  ON public.app_config_revisions (scope, section, created_at DESC);

ALTER TABLE public.app_config_revisions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.app_config_revisions FROM PUBLIC, anon;
GRANT SELECT, INSERT ON public.app_config_revisions TO authenticated;

DROP POLICY IF EXISTS "app_config_revisions_admin_read" ON public.app_config_revisions;
CREATE POLICY "app_config_revisions_admin_read"
  ON public.app_config_revisions
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_admin()));

DROP POLICY IF EXISTS "app_config_revisions_admin_insert" ON public.app_config_revisions;
CREATE POLICY "app_config_revisions_admin_insert"
  ON public.app_config_revisions
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_admin()));

-- ============================================================================
-- 5. Storage Bucket Hardening (branding) & Realtime Publication
-- ============================================================================
UPDATE storage.buckets
SET
  file_size_limit = 1048576,
  allowed_mime_types = ARRAY['image/png', 'image/webp', 'image/jpeg', 'image/svg+xml']
WHERE id = 'branding';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'app_ui_config'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.app_ui_config;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'app_runtime_config'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.app_runtime_config;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'app_feature_flags'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.app_feature_flags;
  END IF;
END $$;
