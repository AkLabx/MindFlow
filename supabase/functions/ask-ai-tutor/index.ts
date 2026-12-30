import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.38.4";
import {
  buildStrictCorsHeaders,
  checkUserBurstRateLimit,
} from "../_shared/securityGuard.ts";
import {
  classifyOpenRouterError,
  extractJsonObjectFromText,
  fetchOpenRouter,
  isFreeOpenRouterModel,
  isOpenRouterProvider,
  parseOpenRouterNonStreamResponse,
  redactOpenRouterPii,
} from "../_shared/ai/providers/openrouter.ts";

const GROUNDING_TIMEOUT_MS = 4500;
const GENERATION_TIMEOUT_MS = 11000;
const TOTAL_BUDGET_MS = 32000;

async function reportExecution(
  supabaseAdmin: any,
  model: string,
  apiKeyName: string,
  statusCode: number,
  latencyMs: number,
  errorClassification: string | null = null,
  providerMessage: string | null = null,
  retryAfterSeconds = 60
) {
  try {
    const { error } = await supabaseAdmin.rpc('report_execution_result', {
      p_model: model,
      p_api_key_name: apiKeyName,
      p_status_code: statusCode,
      p_latency_ms: latencyMs,
      p_error_classification: errorClassification,
      p_provider_message: providerMessage,
      p_retry_after_seconds: retryAfterSeconds,
    });
    if (error) {
      console.error('[ask-ai-tutor] report_execution_result RPC error:', error.code, error.message);
    }
  } catch (error) {
    console.error('[ask-ai-tutor] Failed to report execution result:', error);
  }
}

async function getExecutionPlan(supabaseAdmin: any, taskName: string) {
  const { data, error } = await supabaseAdmin.rpc('get_execution_plan', { p_task: taskName });
  if (error) throw error;
  return data;
}

function extractJsonObject(rawOutput: string): Record<string, any> | null {
  let clean = rawOutput.trim();
  if (clean.startsWith('```json')) {
    clean = clean.slice(7);
  } else if (clean.startsWith('```')) {
    clean = clean.slice(3);
  }
  if (clean.endsWith('```')) {
    clean = clean.slice(0, -3);
  }
  clean = clean.trim();

  try {
    const parsed = JSON.parse(clean);
    if (parsed && typeof parsed === 'object') return parsed;
  } catch {
    // Attempt resilient brace extraction if prose surrounded the JSON
    const firstBrace = clean.indexOf('{');
    const lastBrace = clean.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        const sliced = clean.slice(firstBrace, lastBrace + 1);
        const parsed = JSON.parse(sliced);
        if (parsed && typeof parsed === 'object') return parsed;
      } catch {
        return null;
      }
    }
  }
  return null;
}

serve(async (req) => {
  const corsHeaders = buildStrictCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const requestStartMs = Date.now();

  try {
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ success: false, error: 'unauthorized', message: 'Authorization header required' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      );
    }
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    const { data: { user } } = await supabaseAdmin.auth.getUser(token);

    if (!user) {
      return new Response(
        JSON.stringify({ success: false, error: 'unauthorized', message: 'Invalid session token' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401 }
      );
    }

    const burstCheck = checkUserBurstRateLimit(user.id, 12, 60_000);
    if (!burstCheck.allowed) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'rate_limit_burst',
          message: `Too many requests. Please retry in ${burstCheck.retryAfterSec}s.`,
        }),
        {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
            'Retry-After': String(burstCheck.retryAfterSec),
          },
          status: 429,
        }
      );
    }

    const body = await req.json().catch(() => ({}));
    const questionId = typeof body?.questionId === 'string' ? body.questionId.trim() : '';
    const rawLocale = typeof body?.locale === 'string' ? body.locale.trim().toLowerCase() : 'en';
    const locale = rawLocale === 'hi' || rawLocale === 'bilingual' ? rawLocale : 'en';

    if (!questionId) {
      return new Response(
        JSON.stringify({ success: false, error: 'invalid_request', message: 'questionId is required' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400 }
      );
    }

    const { data: dbQuestion, error: qError } = await supabaseAdmin
      .from('questions')
      .select('question, question_hi, options, options_hi, correct, ask_ai_explanation')
      .eq('id', questionId)
      .single();

    if (qError || !dbQuestion) {
      return new Response(
        JSON.stringify({ success: false, error: 'question_not_found', message: 'Question not found' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 404 }
      );
    }

    // Serve cached English explanation immediately when locale is English (or default)
    if (locale === 'en' && dbQuestion.ask_ai_explanation) {
      return new Response(JSON.stringify(dbQuestion.ask_ai_explanation), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: 200,
      });
    }

    const questionText = dbQuestion.question;
    const options = dbQuestion.options;
    const correctAnswer = dbQuestion.correct;

    // --- STAGE 1: FAST OPTIONAL GROUNDING LAYER (capped at 4.5s) ---
    let recentNewsContext = 'No recent news available.';
    const groundingApiKey = Deno.env.get('GROUNDING_API_KEY');
    const groundingModel = Deno.env.get('GROUNDING_MODEL');

    if (groundingApiKey && groundingModel) {
      const groundingController = new AbortController();
      const groundingTimer = setTimeout(() => groundingController.abort(), GROUNDING_TIMEOUT_MS);
      try {
        const groundingUrl = `https://generativelanguage.googleapis.com/v1beta/models/${groundingModel}:generateContent?key=${groundingApiKey}`;
        const groundingPrompt = `Provide a very short summary (1-2 sentences) of any recent news related to: "${questionText}". Today is ${new Date().toISOString().split('T')[0]}. If none, reply exactly "No recent news available."`;
        const groundingResponse = await fetch(groundingUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: groundingPrompt }] }],
            tools: [{ googleSearch: {} }],
          }),
          signal: groundingController.signal,
        });
        if (groundingResponse.ok) {
          const groundingData = await groundingResponse.json().catch(() => null);
          const extracted = groundingData?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (extracted) {
            recentNewsContext = extracted;
          }
        }
      } catch {
        // Fast-skip grounding on timeout/network failure so generation never stalls
      } finally {
        clearTimeout(groundingTimer);
      }
    }

    // --- STAGE 2: EXECUTION PLAN + RESILIENT CANDIDATE FALLBACK ---
    let candidates: Array<{ model: string; api_key_name: string; provider?: string }> = [];
    try {
      const executionPlan = await getExecutionPlan(supabaseAdmin, 'ask_ai_tutor');
      if (executionPlan?.models && Array.isArray(executionPlan.models)) {
        candidates = executionPlan.models;
      }
    } catch (e) {
      console.warn('[ask-ai-tutor] get_execution_plan error, falling back to default key:', e);
    }

    // Ensure direct fallback if all DB runtime candidates are cooling down or empty
    if (candidates.length === 0) {
      candidates = [
        { model: 'gemini-3.5-flash-lite', api_key_name: 'GEMINI_API_KEY', provider: 'google' },
        { model: 'gemini-3.1-flash-lite', api_key_name: 'GEMINI_API_KEY', provider: 'google' },
        { model: 'gemma-4-31b-it', api_key_name: 'GEMINI_API_KEY', provider: 'google' },
      ];
    }

    const todayDate = new Date().toISOString().split('T')[0];
    const localeDirective =
      locale === 'hi'
        ? 'Respond primarily in clear, crisp Hindi (Devanagari) with English technical terms in brackets where helpful.'
        : locale === 'bilingual'
          ? 'Respond clearly in English with concise Hindi key explanations where helpful for Indian competitive exam students.'
          : 'Respond clearly in concise English for Indian competitive exam students.';

    const promptInstruction = `
You are an expert, reliable Indian competitive-exam tutor. Analyze this multiple-choice question.
${localeDirective}
CRITICAL RULES:
- Preserve educational correctness over creativity. NEVER fabricate exam facts or recent news.
- If you cannot verify facts for an array, return [].
- Output ONLY a strictly valid, parseable JSON object matching this exact schema (no markdown fences):

Question: "${questionText}"
${dbQuestion.question_hi ? `Hindi Question: "${dbQuestion.question_hi}"` : ''}
Options: ${JSON.stringify(options)}
Correct Answer: "${correctAnswer}"
Recent News Context (${todayDate}): ${recentNewsContext}

JSON Schema:
{
  "correct_answer": "The exact correct answer text",
  "reasoning": "Clear explanation of why the answer is right and why key distractors are wrong (markdown supported).",
  "exam_facts": ["Verified exam fact 1", "Verified exam fact 2"],
  "recent_news": "Short summary from context or empty string",
  "interesting_facts": ["Useful revision point"],
  "fun_fact": "Short memorable fact or empty string"
}`.trim();

    let lastErrorMessage = 'All AI models are currently busy. Please retry shortly.';
    let lastErrorCode = 'provider_error';
    let finalResult: Record<string, any> | null = null;

    // Track models tried so we don't burn budget looping 4 keys of a dead/exhausted model
    const modelFailureCounts = new Map<string, number>();
    const defaultFallbackKey = Deno.env.get('GEMINI_API_KEY') ?? '';

    for (const modelConfig of candidates) {
      if (Date.now() - requestStartMs >= TOTAL_BUDGET_MS) {
        lastErrorCode = 'timeout';
        lastErrorMessage = 'AI Tutor budget reached while switching models. Please try again.';
        break;
      }

      const priorModelFails = modelFailureCounts.get(modelConfig.model) ?? 0;
      if (priorModelFails >= 2) {
        // After 2 failures on the same model across keys, move on quickly to the next model family
        continue;
      }

      const isOpenRouter = isOpenRouterProvider(modelConfig.provider);
      if (isOpenRouter && !isFreeOpenRouterModel(modelConfig.model)) {
        continue;
      }
      if (isOpenRouter && (!modelConfig.api_key_name || /GEMINI|GOOGLE/i.test(String(modelConfig.api_key_name)))) {
        continue;
      }

      const apiKey =
        (modelConfig.api_key_name ? Deno.env.get(modelConfig.api_key_name) : '') ||
        (isOpenRouter ? '' : defaultFallbackKey);
      if (!apiKey) continue;

      const remainingBudget = Math.max(3000, TOTAL_BUDGET_MS - (Date.now() - requestStartMs));
      const perCallTimeout = Math.min(GENERATION_TIMEOUT_MS, remainingBudget);

      const startTime = Date.now();
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), perCallTimeout);

      try {
        if (isOpenRouter) {
          const safePrompt = redactOpenRouterPii(promptInstruction);
          const response = await fetchOpenRouter({
            apiKey,
            model: modelConfig.model,
            messages: [{ role: 'user', content: safePrompt }],
            jsonMode: true,
            freeOnly: true,
            signal: controller.signal,
          });

          const latency = Date.now() - startTime;
          const status = response.status;

          if (!response.ok) {
            modelFailureCounts.set(modelConfig.model, priorModelFails + 1);
            const errText = await response.text().catch(() => '');
            const errInfo = classifyOpenRouterError(status, errText, response.headers);
            await reportExecution(
              supabaseAdmin,
              modelConfig.model,
              modelConfig.api_key_name,
              status,
              latency,
              errInfo.errorClass,
              errInfo.message,
              errInfo.retryAfterSeconds
            );
            if (status === 429) {
              lastErrorCode = 'provider_rate_limited';
              lastErrorMessage = 'AI models are temporarily rate-limited. Please retry in a few seconds.';
            } else {
              lastErrorCode = 'provider_error';
              lastErrorMessage = `AI model error (${status}). Trying fallback...`;
            }
            continue;
          }

          let responseJson: unknown = null;
          try {
            responseJson = await response.json();
          } catch (parseErr: any) {
            if (controller.signal.aborted || parseErr?.name === 'AbortError') {
              throw parseErr;
            }
            responseJson = null;
          }

          const parsedResult = parseOpenRouterNonStreamResponse(responseJson);
          if (!parsedResult.text) {
            modelFailureCounts.set(modelConfig.model, priorModelFails + 1);
            await reportExecution(
              supabaseAdmin,
              modelConfig.model,
              modelConfig.api_key_name,
              502,
              latency,
              'EMPTY_OUTPUT',
              'Empty candidate text'
            );
            continue;
          }

          const extractedJsonText = extractJsonObjectFromText(parsedResult.text);
          const parsed = extractJsonObject(extractedJsonText) ?? extractJsonObject(parsedResult.text);
          if (!parsed || !parsed.correct_answer || !parsed.reasoning) {
            modelFailureCounts.set(modelConfig.model, priorModelFails + 1);
            await reportExecution(
              supabaseAdmin,
              modelConfig.model,
              modelConfig.api_key_name,
              502,
              latency,
              'INVALID_JSON',
              'Model output failed JSON schema check'
            );
            continue;
          }

          await reportExecution(supabaseAdmin, modelConfig.model, modelConfig.api_key_name, 200, latency);
          if (parsedResult.resolvedModel) {
            console.log('[ask-ai-tutor] OpenRouter served by model:', parsedResult.resolvedModel.slice(0, 120));
          }
          finalResult = parsed;
        } else {
          const isGemmaModel = modelConfig.model.toLowerCase().startsWith('gemma');
          const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${modelConfig.model}:generateContent?key=${apiKey}`;
          const requestBody: Record<string, any> = {
            contents: [{ parts: [{ text: promptInstruction }] }],
          };
          if (!isGemmaModel) {
            requestBody.generationConfig = {
              responseMimeType: 'application/json',
            };
          }

          const response = await fetch(geminiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestBody),
            signal: controller.signal,
          });

          const latency = Date.now() - startTime;
          const status = response.status;
          const responseText = await response.text().catch(() => '');
          let responseJson: any = null;
          try {
            responseJson = JSON.parse(responseText);
          } catch {
            responseJson = null;
          }

          if (!response.ok) {
            modelFailureCounts.set(modelConfig.model, priorModelFails + 1);
            const errorMsg = responseJson?.error?.message || responseText || `HTTP ${status}`;
            const errorStatus = status === 429 ? 'RESOURCE_EXHAUSTED' : (responseJson?.error?.status || 'HTTP_ERROR');
            const retryAfterHeader = Number(response.headers.get('retry-after') ?? 60);
            await reportExecution(
              supabaseAdmin,
              modelConfig.model,
              modelConfig.api_key_name,
              status,
              latency,
              errorStatus,
              errorMsg,
              Number.isFinite(retryAfterHeader) && retryAfterHeader > 0 ? Math.round(retryAfterHeader) : 60
            );
            if (status === 429) {
              lastErrorCode = 'provider_rate_limited';
              lastErrorMessage = 'AI models are temporarily rate-limited. Please retry in a few seconds.';
            } else {
              lastErrorCode = 'provider_error';
              lastErrorMessage = `AI model error (${status}). Trying fallback...`;
            }
            continue;
          }

          const rawOutput = responseJson?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (!rawOutput) {
            modelFailureCounts.set(modelConfig.model, priorModelFails + 1);
            await reportExecution(supabaseAdmin, modelConfig.model, modelConfig.api_key_name, 502, latency, 'EMPTY_OUTPUT', 'Empty candidate text');
            continue;
          }

          const parsed = extractJsonObject(rawOutput);
          if (!parsed || !parsed.correct_answer || !parsed.reasoning) {
            modelFailureCounts.set(modelConfig.model, priorModelFails + 1);
            await reportExecution(supabaseAdmin, modelConfig.model, modelConfig.api_key_name, 502, latency, 'INVALID_JSON', 'Model output failed JSON schema check');
            continue;
          }

          await reportExecution(supabaseAdmin, modelConfig.model, modelConfig.api_key_name, 200, latency);
          finalResult = parsed;
        }

        if (locale === 'en') {
          await supabaseAdmin
            .from('questions')
            .update({ ask_ai_explanation: finalResult, ask_ai_generated_at: new Date().toISOString() })
            .eq('id', questionId)
            .catch(() => {});
        }
        break;
      } catch (e: any) {
        modelFailureCounts.set(modelConfig.model, priorModelFails + 1);
        const latency = Date.now() - startTime;
        const isTimeout = e?.name === 'AbortError';
        await reportExecution(
          supabaseAdmin,
          modelConfig.model,
          modelConfig.api_key_name,
          isTimeout ? 504 : 500,
          latency,
          isTimeout ? 'TIMEOUT' : 'EXCEPTION',
          isTimeout ? `Timed out after ${perCallTimeout}ms` : String(e?.message || e)
        );
        lastErrorCode = isTimeout ? 'timeout' : 'provider_error';
        lastErrorMessage = isTimeout ? 'AI Tutor timed out while generating response.' : 'AI Tutor temporarily unavailable.';
      } finally {
        clearTimeout(timeoutId);
      }
    }

    if (!finalResult) {
      return new Response(
        JSON.stringify({ success: false, error: lastErrorCode, message: lastErrorMessage }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 503 }
      );
    }

    return new Response(JSON.stringify(finalResult), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      status: 200,
    });
  } catch (error: any) {
    return new Response(
      JSON.stringify({ success: false, error: 'provider_error', message: String(error?.message || 'Unexpected server error') }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    );
  }
});
