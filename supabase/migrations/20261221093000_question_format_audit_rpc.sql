-- Read-only QA audit RPC for detecting formatting/LaTeX/HTML/control-char regressions in public.questions.
-- Strictly non-destructive and SECURITY INVOKER (respects RLS; restricted to authenticated/service_role).

CREATE OR REPLACE FUNCTION public.audit_question_format_issues()
RETURNS TABLE (
  v1_id text,
  "examName" text,
  subject text,
  field_name text,
  issue_type text,
  snippet text
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
  WITH fields AS (
    SELECT
      q.v1_id,
      q."examName",
      q.subject,
      fld.field_name,
      fld.val,
      regexp_replace(
        regexp_replace(fld.val, '\$\$[^$]*\$\$', ' ', 'g'),
        '\$[^$\n]*\$', ' ', 'g'
      ) AS outside_math
    FROM public.questions q
    CROSS JOIN LATERAL (
      VALUES
        ('question', COALESCE(q.question, '')),
        ('question_hi', COALESCE(q.question_hi, '')),
        ('options', COALESCE(array_to_string(q.options, E'\n'), '')),
        ('options_hi', COALESCE(array_to_string(q.options_hi, E'\n'), '')),
        ('correct', COALESCE(q.correct, '')),
        ('summary', COALESCE(q.explanation->>'summary', '')),
        ('analysis_correct', COALESCE(q.explanation->>'analysis_correct', '')),
        ('analysis_incorrect', COALESCE(q.explanation->>'analysis_incorrect', '')),
        ('conclusion', COALESCE(q.explanation->>'conclusion', '')),
        ('fact', COALESCE(q.explanation->>'fact', ''))
    ) AS fld(field_name, val)
    WHERE q.deleted_at IS NULL
      AND fld.val <> ''
  )
  -- 1. Raw HTML tags (e.g. <br>, <pre>, <b>, <span>)
  SELECT v1_id, "examName", subject, field_name, 'raw_html_tag'::text AS issue_type,
    substring(val from '</?[a-zA-Z][a-zA-Z0-9]*[^>\n]{0,40}>') AS snippet
  FROM fields
  WHERE val ~* '<(br|pre|div|span|b|i|em|strong|p|table|tr|td|th|script|img|iframe|ul|ol|li|h[1-6])[ >/]'
     OR val ~* '</(pre|div|span|b|i|em|strong|p|table|tr|td|th|script|ul|ol|li|h[1-6])>'

  UNION ALL

  -- 2. Encoded HTML entities (&lt;, &gt;, &amp;, &nbsp;, &quot;, numeric)
  SELECT v1_id, "examName", subject, field_name, 'html_entity'::text,
    substring(val from '(&lt;|&gt;|&amp;|&nbsp;|&quot;|&#[0-9]+;)')
  FROM fields
  WHERE val ~ '(&lt;|&gt;|&amp;|&nbsp;|&quot;|&#[0-9]+;)'

  UNION ALL

  -- 3. JSON-unescaped ASCII control chars corrupting LaTeX (\text, \times, \frac, \right, \rho, \begin)
  SELECT v1_id, "examName", subject, field_name, 'control_char_latex'::text,
    replace(replace(replace(replace(
      substring(val from E'.{0,10}[\\x08\\x09\\x0c\\x0d][a-zA-Z]{2,15}'),
      E'\x08', '[BS]'), E'\x09', '[TAB]'), E'\x0c', '[FF]'), E'\x0d', '[CR]')
  FROM fields
  WHERE val ~ E'(\\x08(egin|eta|inom|ar|old|ullet|ox)|\\x09(ext\\{|imes\\y|heta\\y|an\\y|riangle\\y|herefore\\y|au\\y|ilde\\y)|\\x0c(rac\\{|orall\\y|lat\\y)|\\x0d(ight\\y|ightarrow\\y|ightleftharpoons\\y|ho\\y|angle\\y|ceil\\y|floor\\y))'

  UNION ALL

  -- 4. Bare LaTeX commands outside $...$ / $$...$$
  SELECT v1_id, "examName", subject, field_name, 'bare_latex_outside_math'::text,
    substring(outside_math from E'.{0,15}\\\\(frac|sqrt|times|div|log|sin|cos|tan|pi|theta|alpha|beta|leq|geq|neq|approx|implies|cdot|left|right|begin|end)\\y.{0,15}')
  FROM fields
  WHERE outside_math ~ E'\\\\(frac|sqrt|times|div|log|sin|cos|tan|pi|theta|alpha|beta|leq|geq|neq|approx|implies|cdot|left|right|begin|end)\\y'

  UNION ALL

  -- 5. Inline rupee symbol ₹ inside single-dollar math mode
  SELECT v1_id, "examName", subject, field_name, 'rupee_inside_inline_math'::text,
    substring(val from E'\\$[^$\\n]*₹[^$\\n]*\\$')
  FROM fields
  WHERE regexp_replace(val, '\$\$[^$]*\$\$', ' ', 'g') ~ E'\\$[^$\\n]*₹[^$\\n]*\\$'
    AND (
      -- Verify match is a genuine math span (not prose bridging between two math spans)
      EXISTS (
        SELECT 1
        FROM regexp_matches(regexp_replace(val, '\$\$[^$]*\$\$', ' ', 'g'), E'(?<!\\\\)\\$([^$\\n]+)(?<!\\\\)\\$', 'g') AS m
        WHERE m[1] ~ E'₹'
          AND m[1] !~ E'^[\\s,.;:a-zA-Z\u0900-\u097F]+₹'
          AND m[1] !~ E'₹\\s*$'
      )
    )

  UNION ALL

  -- 6. Newline inside inline $...$ (broken unclosed/multiline math)
  SELECT v1_id, "examName", subject, field_name, 'newline_inside_inline_math'::text,
    substring(val from E'\\(\\$\\n\\\\[a-zA-Z]+[^$\\n]*\\$\\)')
  FROM fields
  WHERE val ~ E'\\(\\$\\n\\\\[a-zA-Z]+[^$\\n]*\\$\\)'

  ORDER BY issue_type, subject, v1_id, field_name;
$$;

REVOKE ALL ON FUNCTION public.audit_question_format_issues() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.audit_question_format_issues() TO authenticated, service_role;
