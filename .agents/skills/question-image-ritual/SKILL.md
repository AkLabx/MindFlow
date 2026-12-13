---
name: question-image-ritual
description: >-
  Canonical MindFlow ritual for crafting spoiler-free 1:1 editorial photojournalistic
  images for Mock Test or Question Bank batches, compressing them via Pillow to
  <= 50 KB WebP, bulk-uploading to Cloudinary, and linking public.questions
  (defaulting to explanation_image_url). Use whenever the user asks to generate,
  attach, compress, or bulk-upload theme images for questions or test series.
---

# MindFlow Question & Explanation Image Ritual (`question-image-ritual`)

Generates lightweight (`<= 50 KB`), `1:1` square, spoiler-free editorial photojournalistic images for MindFlow questions, uploads them to Cloudinary, and links them cleanly in Supabase (`public.questions`).

> **Zero Secrets Rule:** Never store, echo, or commit `GEMINI_API_KEY` inside repository files, prompts, or this skill directory. Read it only at runtime from `$env:GEMINI_API_KEY` or gitignored `.env.local`.

---

## Non-Negotiable Visual & UX Invariants

1. **Default DB Target = `explanation_image_url` (Zero Distraction During Solving):**
   - Attach generated visuals to **`public.questions.explanation_image_url`** (`mindflow/gk-questions/explanation`) and keep `question_image_url = NULL` unless the user explicitly asks for in-question images (`--target question` $\rightarrow$ `mindflow/gk-questions/question`).
   - Rationale: Images during active test solving distract examinees and risk leaking answers, whereas `explanation_image_url` enriches learning & solution review (`QuizExplanation`, `InstantAnswerReveal`, `QuestionSolutionCard`, `UnifiedSolutionViewerView`).
2. **Strict Visual Style (`1:1` Photojournalistic Realism):**
   - Ratio: **`1:1` square** (`640×640` target WebP, strictly **`<= 50 KB`**).
   - Style: **Authentic editorial / documentary press photography**, natural lighting — never cartoon, flat vector, or CGI clip-art.
   - Composition: **Primary subject + 2–3 secondary contextual elements** matching the question theme (institution, arena, equipment, monument, habitat, hardware, ceremony).
3. **Zero Spoilers, Zero Text, Zero Pink-Elephant Negatives:**
   - **Zero text/overlays:** Strictly no words, letters, numbers, captions, answer options, prices, logos, or watermarks inside the image.
   - **Never hint at the correct option:** When the answer is a country, state, city, person, agency, species, or trophy, depict the surrounding setting/concept rather than an identifying skyline, flag, crest, or specimen.
   - **Living Public Figures:** When a person is the answer (or a named living politician/athlete), prefer an authentic podium, auditorium, stadium, or institutional chamber scene rather than risking AI facial distortion or safety blocks.
   - **No Pink-Elephant Phrasing:** Never name a forbidden object inside negative clauses (`"no aircraft"`, `"zero Charminar"`). Describe only positive objects that *should* appear, plus the generic anti-text guard.

---

## Workflow Phases

### Phase 1: Fetch Target Questions from Supabase

Query `public.questions` via `supabase_mcp:execute_sql` for the exact test series, `mock_tests` ID list, `examName` / `examYear` / `examDateShift`, or `v1_id` range, and export JSON array `[{ "v1_id", "topic", "subTopic", "question", "correct" }]` into the active conversation `<Artifact Directory>/scratch/questions.json`.

### Phase 2: Craft & Spoiler-Audit Prompts

Write scene briefs (`[{ "v1_id", "prompt" }]`) into `<scratch>/raw_prompts.json`, then run [audit_prompts.mjs](./scripts/audit_prompts.mjs):

```powershell
node ".agents/skills/question-image-ritual/scripts/audit_prompts.mjs" `
  --questions "<scratch>\questions.json" `
  --prompts "<scratch>\raw_prompts.json" `
  --out "<scratch>\audited_prompts.json"
```

- Must pass with **`duplicateIds: []`**, **`missingIds: []`**, **`spoilerWarningsCount: 0`**, and **`pinkWarningsCount: 0`**.

### Phase 3: Choose Generation Engine

- **Workflow B (Recommended — Gemini API Bulk Script):**
  - Uses `@google/genai` (already installed in `package.json`) with active Gemini native image models (`gemini-3.1-flash-lite-image` primary $\rightarrow$ fallback `gemini-3.1-flash-image` $\rightarrow$ `gemini-2.5-flash-image`; never retired `imagen-3.0`/`4.0` endpoints).
  - Automatically crops/resizes via [compress_webp.py](./scripts/compress_webp.py) (`Python 3.12 + Pillow`, binary-searching WebP quality to keep every output `<= 50 KB`), uploads to Cloudinary (`VITE_CLOUDINARY_CLOUD_NAME` / `VITE_CLOUDINARY_UPLOAD_PRESET`, fallback `dfezveq3m` / `mindflow_reels`), saves resume state (`pipeline_manifest.json`), and emits transactional SQL (`update_explanation_images.sql`).
- **Workflow A (No External API Key):**
  - Run built-in `image-generator` subagents in batches of **10–15**, then batch-compress each output with [compress_webp.py](./scripts/compress_webp.py).

### Phase 4: Dry-Run, 3-Image Pilot & Visual QA Gate

1. **Dry-Run Validation:**
   ```powershell
   node ".agents/skills/question-image-ritual/scripts/bulk_question_images.mjs" `
     --prompts "<scratch>\audited_prompts.json" `
     --out-dir "<scratch>\img_run" `
     --target explanation --clear-opposite --dry-run
   ```
2. **3-Image Pilot (`--limit 3`):**
   ```powershell
   $env:GEMINI_API_KEY = "<USER_KEY_IF_PROVIDED_IN_SESSION>"
   node ".agents/skills/question-image-ritual/scripts/bulk_question_images.mjs" `
     --prompts "<scratch>\audited_prompts.json" `
     --out-dir "<scratch>\img_run" `
     --target explanation --clear-opposite --limit 3 --concurrency 1 --delay-ms 800
   ```
3. **Mandatory Pilot Visual Inspection:** Inspect all 3 `.webp` outputs with `read_file` to verify `1:1` photojournalism, `<= 50 KB` sharpness, zero garbled text, and zero answer leaks before scaling.

### Phase 5: Full Batch Run & Outlier QA

Run remaining pending items cleanly (`pipeline_manifest.json` skips completed IDs automatically):

```powershell
node ".agents/skills/question-image-ritual/scripts/bulk_question_images.mjs" `
  --prompts "<scratch>\audited_prompts.json" `
  --out-dir "<scratch>\img_run" `
  --target explanation --clear-opposite --concurrency 3 --delay-ms 500
```

- Set `NotificationTimeoutSeconds: 600` on large batches (100+ images).
- After completion, spot-check the smallest/outlier `.webp` files via `read_file`.

### Phase 6: Link in Supabase & Live Audit

1. Execute `<scratch>\img_run\update_explanation_images.sql` via `supabase_mcp:execute_sql`.
2. Verify live DB state via `supabase_mcp:execute_sql`:
   - `COUNT(*) FILTER (WHERE explanation_image_url IS NOT NULL) = total_questions`
   - `COUNT(DISTINCT explanation_image_url) = total_questions`
   - When `--target explanation`: `COUNT(*) FILTER (WHERE question_image_url IS NOT NULL) = 0`.
3. Never leave generated binaries inside `src/` or commit API keys to git.
