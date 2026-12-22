-- Non-destructive migration for v1.0.386.9.7.2:
-- 1. Create public `mindy-audio` Storage bucket for zero-API-call pre-recorded Mindy intro & emote clips.
-- 2. Add public SELECT + admin-only INSERT/UPDATE/DELETE RLS policies on `storage.objects`.
-- 3. Keep `gemini-4-live` strictly as #1 primary live voice model in `public.ai_feature_config`,
--    followed by `gemini-3.8-live` and `gemini-2.5-flash-native-audio-preview-12-2025` as quota fallbacks.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'mindy-audio',
  'mindy-audio',
  true,
  5242880,
  ARRAY['audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/webm', 'application/json']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public Read Access for mindy_audio" ON storage.objects;
DROP POLICY IF EXISTS "Admin Insert Access for mindy_audio" ON storage.objects;
DROP POLICY IF EXISTS "Admin Update Access for mindy_audio" ON storage.objects;
DROP POLICY IF EXISTS "Admin Delete Access for mindy_audio" ON storage.objects;

CREATE POLICY "Public Read Access for mindy_audio"
ON storage.objects FOR SELECT
TO public
USING (bucket_id = 'mindy-audio'::text);

CREATE POLICY "Admin Insert Access for mindy_audio"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK ((bucket_id = 'mindy-audio'::text) AND (SELECT public.is_admin()));

CREATE POLICY "Admin Update Access for mindy_audio"
ON storage.objects FOR UPDATE
TO authenticated
USING ((bucket_id = 'mindy-audio'::text) AND (SELECT public.is_admin()))
WITH CHECK ((bucket_id = 'mindy-audio'::text) AND (SELECT public.is_admin()));

CREATE POLICY "Admin Delete Access for mindy_audio"
ON storage.objects FOR DELETE
TO authenticated
USING ((bucket_id = 'mindy-audio'::text) AND (SELECT public.is_admin()));

UPDATE public.ai_feature_config
SET model_chain = '["gemini-4-live", "gemini-3.8-live", "gemini-2.5-flash-native-audio-preview-12-2025"]'::jsonb,
    updated_at = NOW()
WHERE feature_name = 'live_talk';
