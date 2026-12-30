import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.4";
import {
    classifyOpenRouterError,
    extractJsonObjectFromText,
    fetchOpenRouter,
    isFreeOpenRouterModel,
    isOpenRouterProvider,
    parseOpenRouterNonStreamResponse,
    redactOpenRouterPii,
} from "../_shared/ai/providers/openrouter.ts";

const databaseUrl = Deno.env.get('SUPABASE_DB_POOLER_URL') ?? Deno.env.get('SUPABASE_DB_URL')!;
const GEMINI_TIMEOUT_MS = 25000;

// --- PIPELINE VERSIONING ---
const PIPELINE_VERSION = "3.0.0";
const WORKER_VERSION = "enrich-taxonomy-v5";
// ---------------------------

function getPgClient() {
    return postgres(databaseUrl, {
        prepare: false,
        max: 1,
        idle_timeout: 20,
        connect_timeout: 10
    });
}

function normalizeProviderError(statusCode: number, errorBody: any): { type: string, retryAfter: number } {
    if (statusCode === 429) {
        const msg = errorBody?.error?.message || "";
        
        // 1. Check for specific temporary rate limits (RPM)
        if (msg.includes("generate_content_free_tier_requests") || msg.includes("Please retry in")) {
            // Extract the seconds if possible, e.g. "Please retry in 58.38s."
            const match = msg.match(/retry in ([\d\.]+)s/);
            const retryAfter = match ? Math.ceil(parseFloat(match[1])) : 60;
            return { type: "RPM_EXHAUSTED", retryAfter };
        }
        
        // 2. Check for daily limits (RPD)
        if (msg.includes("Daily") && msg.includes("quota")) {
            return { type: "RPD_EXHAUSTED", retryAfter: 86400 };
        }
        
        // 3. Check for generic billing issues masquerading as 429s
        if (msg.includes("check your plan and billing details")) {
            return { type: "BILLING_ERROR", retryAfter: 86400 };
        }
        
        // Default to safe RPM fallback
        return { type: "RPM_EXHAUSTED", retryAfter: 60 };
    }
    
    if (statusCode >= 500) {
        return { type: "SERVER_ERROR", retryAfter: 60 };
    }
    
    return { type: "CLIENT_ERROR", retryAfter: 0 };
}

async function callSchedulerRpc(sql: postgres.Sql, p_task: string) {
    const result = await sql`SELECT public.get_execution_plan(${p_task}) AS plan`;
    if (result.length > 0 && result[0].plan) {
        return result[0].plan;
    }
    throw new Error("Scheduler returned no data for task: " + p_task);
}

async function reportExecution(sql: postgres.Sql, p_model: string, p_api_key_name: string, p_status_code: number, p_latency_ms: number, p_error_class: string | null, p_provider_message: string | null, p_retry_after: number = 60) {
    await sql`
        SELECT public.report_execution_result(
            ${p_model}, 
            ${p_api_key_name}, 
            ${p_status_code}, 
            ${p_latency_ms}, 
            ${p_error_class}, 
            ${p_provider_message},
            ${p_retry_after}
        )
    `;
}

async function callGeminiWithScheduler(
    sql: postgres.Sql,
    taskName: string,
    systemInstruction: string,
    payload: any,
    schema: any
) {
    const executionPlan = await callSchedulerRpc(sql, taskName);
    
    if (!executionPlan.success || !executionPlan.models || executionPlan.models.length === 0) {
        throw new Error(`MODEL_FAILURE: Scheduler failed for ${taskName}: ` + (executionPlan.error || "No healthy models"));
    }

    const candidates = executionPlan.models;
    let lastError: Error | null = null;

    for (const candidate of candidates) {
        const model = candidate.model;
        const keyName = candidate.api_key_name;
        const isOpenRouter = isOpenRouterProvider(candidate.provider);

        if (isOpenRouter && !isFreeOpenRouterModel(model)) {
            console.warn(`[OpenRouter] Skipping non-free model: ${model}`);
            continue;
        }
        if (isOpenRouter && (!keyName || /GEMINI|GOOGLE/i.test(String(keyName)))) {
            console.warn(`[OpenRouter] Refusing invalid/non-OpenRouter key binding: ${keyName}`);
            continue;
        }
        if (!keyName) continue;

        const apiKey = Deno.env.get(keyName);
        if (!apiKey) continue;

        const reqStart = performance.now();
        let resStatus = 500;
        let providerMessage: string | null = null;
        let errorClass = "SERVER_ERROR";
        let retryAfter = 60;

        try {
            if (isOpenRouter) {
                const messages = [
                    ...(typeof systemInstruction === 'string' && systemInstruction.trim()
                        ? [{ role: "system" as const, content: redactOpenRouterPii(systemInstruction) }]
                        : []),
                    { role: "user" as const, content: redactOpenRouterPii(JSON.stringify(payload)) },
                ];

                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
                let res: Response;
                try {
                    res = await fetchOpenRouter({
                        apiKey,
                        model,
                        messages,
                        jsonMode: Boolean(schema),
                        jsonSchema: schema || undefined,
                        freeOnly: true,
                        signal: controller.signal
                    });
                } catch (fetchErr: any) {
                    if (fetchErr?.name === 'AbortError') {
                        resStatus = 504;
                        errorClass = 'TIMEOUT';
                        retryAfter = 60;
                        providerMessage = `OpenRouter API request timeout after ${GEMINI_TIMEOUT_MS}ms`;
                        throw new Error(`Model ${model} timeout after ${GEMINI_TIMEOUT_MS}ms`);
                    }
                    throw fetchErr;
                } finally {
                    clearTimeout(timeoutId);
                }

                resStatus = res.status;
                if (res.ok) {
                    const aiResponse = await res.json();
                    const parsed = parseOpenRouterNonStreamResponse(aiResponse);
                    const textOutput = parsed.text;

                    if (!textOutput) {
                        resStatus = 502;
                        providerMessage = `Model ${model} returned no output`;
                        throw new Error(`Model ${model} returned no output`);
                    }

                    let parsedData: any;
                    if (schema) {
                        try {
                            parsedData = JSON.parse(extractJsonObjectFromText(textOutput));
                        } catch (e) {
                            resStatus = 502;
                            providerMessage = "Failed to parse JSON.";
                            throw e;
                        }
                    } else {
                        parsedData = textOutput;
                    }

                    await reportExecution(sql, model, keyName, resStatus, Math.round(performance.now() - reqStart), null, null, 0);

                    return {
                        model: parsed.resolvedModel || model,
                        provider: 'openrouter' as const,
                        data: parsedData,
                        inputTokens: parsed.inputTokens,
                        outputTokens: parsed.outputTokens,
                        rawResponse: textOutput,
                        scheduler_version: "v1.0"
                    };
                } else {
                    const errBodyText = await res.text();
                    const classification = classifyOpenRouterError(resStatus, errBodyText, res.headers);
                    providerMessage = classification.message;
                    errorClass = classification.errorClass;
                    retryAfter = classification.retryAfterSeconds;

                    if (resStatus === 429) {
                        console.warn(`[429] OpenRouter rate limit hit on ${keyName} for model ${model}. Class: ${errorClass}`);
                    }

                    throw new Error(`Model ${model} Error: ${providerMessage || 'Unknown'}`);
                }
            } else {
                const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

                const generationConfig: any = {};
                if (schema) {
                    generationConfig.responseMimeType = "application/json";
                    generationConfig.responseSchema = schema;
                } else {
                    generationConfig.responseMimeType = "text/plain";
                }

                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
                let res: Response;
                try {
                    res = await fetch(geminiUrl, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            contents: [{ role: "user", parts: [{ text: JSON.stringify(payload) }] }],
                            systemInstruction: { parts: [{ text: systemInstruction }] },
                            generationConfig
                        }),
                        signal: controller.signal
                    });
                } catch (fetchErr: any) {
                    if (fetchErr?.name === 'AbortError') {
                        resStatus = 504;
                        errorClass = 'TIMEOUT';
                        retryAfter = 60;
                        providerMessage = `Gemini API request timeout after ${GEMINI_TIMEOUT_MS}ms`;
                        throw new Error(`Model ${model} timeout after ${GEMINI_TIMEOUT_MS}ms`);
                    }
                    throw fetchErr;
                } finally {
                    clearTimeout(timeoutId);
                }

                resStatus = res.status;
                if (res.ok) {
                    const aiResponse = await res.json();
                    const textOutput = aiResponse.candidates?.[0]?.content?.parts?.[0]?.text;

                    if (!textOutput) {
                        resStatus = 502;
                        throw new Error(`Model ${model} returned no output`);
                    }

                    let parsedData: any;
                    if (schema) {
                        try { parsedData = JSON.parse(textOutput); } catch (e) { resStatus = 502; throw e; }
                    } else {
                        parsedData = textOutput;
                    }

                    await reportExecution(sql, model, keyName, resStatus, Math.round(performance.now() - reqStart), null, null, 0);

                    return {
                        model,
                        provider: 'google' as const,
                        data: parsedData,
                        inputTokens: aiResponse.usageMetadata?.promptTokenCount || 0,
                        outputTokens: aiResponse.usageMetadata?.candidatesTokenCount || 0,
                        rawResponse: textOutput,
                        scheduler_version: "v1.0"
                    };
                } else {
                    const errBodyText = await res.text();
                    let errBody = null;
                    try { errBody = JSON.parse(errBodyText); } catch (e) {}

                    if (errBody && errBody.error) {
                        providerMessage = errBody.error.message;
                    } else {
                        providerMessage = errBodyText;
                    }

                    const classification = normalizeProviderError(resStatus, errBody);
                    errorClass = classification.type;
                    retryAfter = classification.retryAfter;

                    if (resStatus === 429) {
                        console.warn(`[429] Rate limit hit on ${keyName} for model ${model}. Class: ${errorClass}`);
                    }

                    throw new Error(`Model ${model} Error: ${providerMessage || 'Unknown'}`);
                }
            }
        } catch (err: any) {
            console.error(`Fallback triggered from ${model}. Error: ${err.message}`);
            lastError = err;
            await reportExecution(sql, model, keyName, resStatus, Math.round(performance.now() - reqStart), errorClass, providerMessage, retryAfter);
            continue; 
        }
    }
    
    throw new Error(`MODEL_FAILURE: All scheduled models failed for ${taskName}. Last Error: ${lastError?.message}`);
}

Deno.serve(async (req: Request) => {
    if (req.method !== 'POST') return new Response("Method Not Allowed", { status: 405 });

    const sql = getPgClient();
    let jobsProcessed = 0;
    const workerStartTime = performance.now();
    const WORKER_BUDGET_MS = 90 * 1000; 

    try {
        const prompts = await sql`SELECT task, system_prompt, output_schema, version FROM public.ai_prompts WHERE task = 'question_taxonomy_v1' AND active = true LIMIT 1;`;
        const taxonomyPrompt = prompts[0];

        if (!taxonomyPrompt) throw new Error("PROMPT_FAILURE: Taxonomy prompt missing or inactive in DB.");

        const taxonomyRows = await sql`SELECT subject, topic, sub_topic FROM public.question_taxonomy WHERE is_active = true ORDER BY sort_order ASC, subject ASC, topic ASC, sub_topic ASC;`;
        if (taxonomyRows.length === 0) throw new Error("TAXONOMY_SSOT_FAILURE: public.question_taxonomy has no active rows.");

        const validSubjects = new Set<string>();
        const validTuples = new Set<string>();
        const treeBySubject = new Map<string, Map<string, string[]>>();

        for (const row of taxonomyRows) {
            validSubjects.add(row.subject);
            validTuples.add(`${row.subject}|||${row.topic}|||${row.sub_topic}`);
            let topicsMap = treeBySubject.get(row.subject);
            if (!topicsMap) {
                topicsMap = new Map<string, string[]>();
                treeBySubject.set(row.subject, topicsMap);
            }
            let subs = topicsMap.get(row.topic);
            if (!subs) {
                subs = [];
                topicsMap.set(row.topic, subs);
            }
            subs.push(row.sub_topic);
        }

        const treeLines: string[] = [`Canonical Taxonomy Hierarchy (${treeBySubject.size} Subjects, case-sensitive exact strings only):`];
        for (const [subj, topicsMap] of treeBySubject.entries()) {
            treeLines.push(`subject: ${subj}`);
            for (const [top, subs] of topicsMap.entries()) {
                treeLines.push(` * topic: ${top}`);
                for (const sub of subs) {
                    treeLines.push(`   * subTopic: ${sub}`);
                }
            }
        }
        const taxonomyTreeText = treeLines.join('\n');
        const resolvedSystemPrompt = taxonomyPrompt.system_prompt.includes('{{TAXONOMY_TREE}}')
            ? taxonomyPrompt.system_prompt.replace('{{TAXONOMY_TREE}}', taxonomyTreeText)
            : `${taxonomyPrompt.system_prompt}\n\n${taxonomyTreeText}`;

        const admissionCheck = await callSchedulerRpc(sql, 'question_taxonomy_v1');
        if (!admissionCheck.success || !admissionCheck.models || admissionCheck.models.length === 0) {
            return new Response(JSON.stringify({ success: true, processed: 0, reason: "Admission Control: No capacity" }), { headers: { 'Content-Type': 'application/json' } });
        }
        
        const maxRetries = admissionCheck.max_attempts || 20;
        const queueResult = await sql`SELECT * FROM pgmq.read('taxonomy_jobs', 15, 1);`;
        
        for (const job of queueResult) {
            if (performance.now() - workerStartTime > WORKER_BUDGET_MS) break;

            const msgId = job.msg_id;
            const payload = job.message; 
            const startTime = performance.now();
            let totalInputTokens = 0, totalOutputTokens = 0;
            let dlqCategory = null, success = false, finalModel = '', finalProvider: string | null = null, errorMsg = '';
            
            const readCt = job.read_ct || 1;
            if (readCt > maxRetries) {
                 await sql.begin(async (tx) => {
                     if (payload.question_id) await tx`UPDATE public.questions SET status = 'FAILED' WHERE id=${payload.question_id}`;
                     await tx`SELECT pgmq.archive('taxonomy_jobs', ${Number(msgId)}::bigint);`;
                 });
                 continue;
            }

            try {
                const qRes = await sql`SELECT * FROM public.questions WHERE id = ${payload.question_id} FOR UPDATE`;
                if (qRes.length === 0) { dlqCategory = "INVALID_STATE"; throw new Error("Question not found."); }
                
                const question = qRes[0];
                const sourcePayload = { question: question.question, options: question.options, correct: question.correct };
                const currentProgress = typeof question.enrichment_progress === 'object' ? question.enrichment_progress : {};

                if (!currentProgress?.classification) {
                    const res = await callGeminiWithScheduler(sql, 'question_taxonomy_v1', resolvedSystemPrompt, sourcePayload, taxonomyPrompt.output_schema);
                    finalModel = res.model;
                    finalProvider = res.provider;
                    
                    const requiredFields = ['subject', 'topic', 'subTopic', 'difficulty', 'tags'];
                    
                    for (const field of requiredFields) {
                        if (res.data[field] === undefined || res.data[field] === null) { dlqCategory = 'CLASSIFICATION_SCHEMA_FAILURE'; throw new Error(`Schema validation failed: missing ${field}`); }
                    }

                    const subj = String(res.data.subject).trim();
                    const top = String(res.data.topic).trim();
                    const subTop = String(res.data.subTopic).trim();

                    if (!validSubjects.has(subj)) { dlqCategory = 'INVALID_SUBJECT'; throw new Error(`Invalid subject: ${subj}`); }
                    if (!validTuples.has(`${subj}|||${top}|||${subTop}`)) {
                        dlqCategory = 'INVALID_TAXONOMY_TUPLE';
                        throw new Error(`Invalid taxonomy tuple: (${subj}, ${top}, ${subTop})`);
                    }

                    const aiMetaAddition = {
                        pipeline_version: PIPELINE_VERSION,
                        taxonomy_worker_version: WORKER_VERSION,
                        classification: { model: res.model, prompt_version: `question_taxonomy_v1_${taxonomyPrompt.version}`, generated_at: new Date().toISOString(), input_tokens: res.inputTokens, output_tokens: res.outputTokens },
                        scheduler_version: res.scheduler_version
                    };

                    await sql`
                        UPDATE public.questions 
                        SET subject=${subj}, 
                            topic=${top}, 
                            "subTopic"=${subTop}, 
                            tags=${res.data.tags ?? []}, 
                            difficulty=${res.data.difficulty ?? null}, 
                            enrichment_progress = COALESCE(enrichment_progress, '{}'::jsonb) || '{"classification": true}'::jsonb, 
                            ai_metadata = COALESCE(ai_metadata, '{}'::jsonb) || ${sql.json(aiMetaAddition)}::jsonb 
                        WHERE id=${question.id}
                    `;
                    totalInputTokens += res.inputTokens; totalOutputTokens += res.outputTokens;
                }

                await sql`SELECT pgmq.delete('taxonomy_jobs', ${Number(msgId)}::bigint);`;
                success = true;

            } catch (jobErr: any) {
                success = false; errorMsg = jobErr.message; dlqCategory = dlqCategory || 'MODEL_FAILURE';
                const isInfrastructureError = errorMsg.includes('MODEL_FAILURE') || errorMsg.includes('fetch') || errorMsg.includes('timeout') || errorMsg.includes('503') || errorMsg.includes('429') || errorMsg.includes('Scheduler failed');
                
                if (isInfrastructureError && dlqCategory !== 'INVALID_STATE') {
                    const backoffSeconds = Math.min(Math.pow(2, readCt - 1) * 60, 21600); 
                    const retryMeta = { taxonomy_retries: readCt, last_taxonomy_retry_reason: `${dlqCategory}: ${errorMsg}`, last_taxonomy_retry_at: new Date().toISOString() };
                    if (payload.question_id) await sql`UPDATE public.questions SET ai_metadata = COALESCE(ai_metadata, '{}'::jsonb) || ${sql.json(retryMeta)}::jsonb WHERE id=${payload.question_id}`;
                    await sql`SELECT pgmq.set_vt('taxonomy_jobs', ${Number(msgId)}::bigint, ${backoffSeconds})`;
                    break;
                } else {
                    await sql.begin(async (tx) => {
                        if (payload.question_id) await tx`UPDATE public.questions SET status = 'FAILED' WHERE id=${payload.question_id}`;
                        await tx`SELECT pgmq.archive('taxonomy_jobs', ${Number(msgId)}::bigint);`;
                    });
                }
            } finally {
                if (success || dlqCategory) {
                    const logPromptVersion = `question_taxonomy_v1_${taxonomyPrompt.version}`;
                    await sql`
                        INSERT INTO public.ai_request_logs (feature, provider, model, prompt_version, input_tokens, output_tokens, latency_ms, status_code, error_message) 
                        VALUES ('enrich-taxonomy', ${finalProvider}, ${finalModel || 'cascade_fallback_chain'}, ${logPromptVersion}, ${totalInputTokens}, ${totalOutputTokens}, ${Math.round(performance.now() - startTime)}, ${success ? 200 : 500}, ${success ? null : (dlqCategory + ': ' + errorMsg)});
                    `;
                }
                if (success) jobsProcessed++;
            }
        }
        return new Response(JSON.stringify({ success: true, processed: jobsProcessed }), { headers: { 'Content-Type': 'application/json' } });
    } catch (err: any) {
        return new Response(JSON.stringify({ error: err.message }), { status: 500 });
    } finally {
        await sql.end();
    }
});
