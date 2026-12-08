-- Non-destructive additive Admin UPDATE policy for public.ai_feature_config
-- and updated Gemini Live API failover model_chain for live_talk (v1.0.386.6)
DROP POLICY IF EXISTS "Admin update access for ai_feature_config" ON public.ai_feature_config;

CREATE POLICY "Admin update access for ai_feature_config"
ON public.ai_feature_config FOR UPDATE
TO authenticated
USING ((SELECT public.is_admin()))
WITH CHECK ((SELECT public.is_admin()));

UPDATE public.ai_feature_config
SET model_chain = '["gemini-4-live", "gemini-2.5-flash-native-audio-preview-12-2025", "gemini-3.8-live"]'::jsonb,
    updated_at = NOW()
WHERE feature_name = 'live_talk';
