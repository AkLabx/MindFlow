---
name: mock-cover-ritual
description: Canonical MindFlow ritual for crafting, registering, generating, and QA-verifying 16:9 Mock Test Series cover art (MF-COVER-16x9-V1) for Cloudinary upload in Admin SeriesDrawer. Use whenever creating covers or writing cover prompts for new Mock Test Categories, Test Series, or Course Bundles.
---

# MindFlow Mock Cover Generation & Prompt Ritual (`mock-cover-ritual`)

This skill defines the repeatable, zero-drift workflow for designing, registering, generating, and verifying `16:9` cover images (`MF-COVER-16x9-V1`) for MindFlow's Admin Mock Test Series panel (`SeriesDrawer`).

---

## Ritual Lifecycle

```mermaid
flowchart TD
    DISCOVER["1. Discover Catalog & Screenshots<br/>(Query public.mock_* or inspect Admin SS)"] --> CLASSIFY["2. Classify Domain & Sanitize Copy<br/>(7-Domain Matrix + Series-Type Modifier)"]
    CLASSIFY --> REGISTER["3. Draft & Register Prompt<br/>(Update docs/prompts/mock_series_cover_template.md)"]
    REGISTER --> GENERATE["4. Generate 16:9 Assets<br/>(Parallel image-generator subagents into Artifacts)"]
    GENERATE --> QA["5. Visual Safe-Zone & Size QA<br/>(read_file inspection + <= 2 MB check)"]
    QA --> HANDOFF["6. Carousel Gallery & Admin Upload<br/>(SeriesDrawer -> Cloudinary mindflow/mock-series)"]
```

---

## Phase 1: Catalog & Screenshot Discovery (Never Guess Metadata)

1. **Inspect Inputs First:**
   - If the user uploaded Admin Panel screenshots, read all titles, badges (`Published` / `Draft` / `LIVE`, `Free` / `PRO`, `Expert Mock` / `PYQ`), category names, and descriptions directly from the screenshots.
   - Whenever database access is available (`supabase_mcp/execute_sql`), query `public.mock_categories`, `public.mock_series`, and recent `public.mock_tests` to retrieve exact `id`, `slug`, `series_type` (`MOCK` vs `PYQ`), `course_type` (`mock_series` vs `bundle`), `price_inr`, and existing `thumbnail_url` values.
2. **Apply the Target Scope Rule:**
   - **Primary Upload Targets (`mock_series.thumbnail_url` & `mock_categories.image_url`):** Both **Test Series / Course Bundles** (`src/features/admin/test-series/components/SeriesDrawer.tsx`) and **Exam Categories** (`src/features/admin/test-series/components/CategoryDrawer.tsx`) support `16:9` Cloudinary upload (`mindflow/mock-series` + `f_auto,q_auto,w_800`) via shared `<CoverImageField />`. Student UI renders Series covers across all rails/grids and renders Category covers on the selected **Category Tab** (`ExamCategoriesPage.tsx`) and **`See All` page** (`TestSeriesPage.tsx`) while keeping the `All` tab purely Series-focused (`DEC-0032`).
   - **Individual Tests (`mock_tests`):** Never generate separate cover art for individual tests (`mock_tests` has no image column). Instead, extract marquee test titles/specs (e.g., `"The Delimitation Bill 2026 (132nd CAB)"`) to enrich the **parent Series** metadata pill and 3D emblem.

---

## Phase 2: Domain Classification & Copy Hygiene (`MF-COVER-16x9-V1`)

Read `docs/prompts/mock_series_cover_template.md` and lock every field before writing a prompt:

1. **Select Domain Palette (1–7):**
   - `1` Civil Services & State PCS (Indigo/Navy + Gold/Teal)
   - `2` SSC Exams (Emerald-Teal + Cyan/Sky)
   - `3` Railways RRB (Cobalt Sky + Signal Amber)
   - `4` Teaching Exams (Plum-Violet + Warm Gold)
   - `5` State Officer & Dept. (Slate-Indigo + Silver-Gold)
   - `6` Defence, Intel & Police (Olive-Slate + Tactical Emerald/Gold)
   - `7` Current Affairs, Monthly Issues & Policy (Deep Crimson-Garnet $\rightarrow$ Midnight Slate `#4C0519` $\rightarrow$ `#0F172A` $\rightarrow$ `#020617` + Luminous Coral-Rose `#FB7185` + Warm Amber-Gold `#F59E0B`)
2. **Select Series-Type Eyebrow Pill (Tier 1):**
   - `PYQ` $\rightarrow$ `"OFFICIAL PYQ SERIES"`
   - `MOCK` $\rightarrow$ `"EXPERT MOCK SERIES"`
   - `course_type === 'bundle'` $\rightarrow$ `"COMPLETE COURSE BUNDLE"`
   - Optional Category banner $\rightarrow$ `"MINDFLOW • EXAM CATEGORY"`
3. **Craft Mobile-Legible Copy (Sanitized):**
   - **Tier 2 Headline:** 1–2 lines max, **`2–5` words total**, uppercase geometric clarity (e.g., `"CURRENT AFFAIRS"` / `"DEC 2026 ISSUE"`). Must stay legible at `260px–300px` mobile rail card width.
   - **Tier 3 Metadata Pill:** `3–6` factual words summarizing key scope or flagship issue (e.g., `"132nd Amendment • Delimitation Bill"`).
   - **Proofread Rule:** Fix any typos from Admin descriptions (e.g., `"Ammendment"` $\rightarrow$ `"Amendment"`) before putting words in a prompt. Never bake prices (`₹199`), `"Free"`, `"PRO"`, or `"BUNDLE"` text into the image—React renders live status pills over the image.
4. **Lock Overlay Safe Zones:**
   - Top-left `18%` corner and top-right `18%` corner MUST remain clean, deep dark midnight background (`#020617`) so overlaid `BUNDLE` (top-left) and `Free` / `Unlocked` / `PRO` (top-right) pills maintain crisp contrast.

---

## Phase 3: Register Prompt in `docs/prompts/mock_series_cover_template.md`

1. Populate the **Reusable Master Prompt Template** in Section 4 of `docs/prompts/mock_series_cover_template.md`.
2. Append the concrete prompt(s) under **Section 5 (Prompt Registry)** with Domain ID, `series_type`, `slug`, and parent category context so the repository always preserves the exact prompt lineage.

---

## Phase 4: Generate `16:9` Covers via `image-generator`

1. Launch `invoke_subagent` with `TypeName: "image-generator"` (in parallel if generating multiple covers).
2. Explicitly instruct each subagent:
   - Strict **`16:9` widescreen landscape** aspect ratio (`1280×720` target).
   - Output `.jpg` or `.webp` under **`2 MB`** (`350–650 KB` ideal) to satisfy `validateSeriesCoverFile()` (`<= 2 MB`, `.webp`/`.jpg`/`.png`).
   - Save ONLY in the conversation's Artifact Directory (never write cover binaries inside the workspace git repo).

---

## Phase 5: Visual QA & Technical Validation Gate

Before presenting generated covers to the user:

1. **Inspect Every Image (`read_file`):**
   - Verify every rendered word is spelled cleanly with zero AI garbling or typos.
   - Verify top-left `18%` and top-right `18%` corners are dark and uncluttered (safe for `Free`/`PRO`/`BUNDLE` React pills).
   - Verify `58%` left typography vs `42%` right 3D glassmorphic emblem balance and `16:9` aspect framing.
2. **Check File Format & Size:**
   - Verify on disk that every file ends in `.webp`, `.jpg`, `.jpeg`, or `.png` and is strictly `<= 2 MB` (`2,097,152` bytes).
3. **Regenerate Failures:** If text is misspelled, cropped, portrait/square, or clutters top corners, regenerate that cover before finalizing.

---

## Phase 6: Carousel Gallery & Admin Upload Hand-Off

1. Create `generated_covers_gallery.md` inside the Artifact Directory using a ````carousel```` block so the user can swipe through all previews.
2. Reply with:
   - Clickable `file:///` links + file sizes (`KB`) for each generated cover.
   - Copy-paste prompt summary / path to updated `docs/prompts/mock_series_cover_template.md`.
   - Exact upload paths:
     - **Series Cover:** **Admin Panel (`#/admin/test-series`) $\rightarrow$ Test Series tab $\rightarrow$ Edit Series (`SeriesDrawer`) $\rightarrow$ `Upload Cover Image`**
     - **Category Cover:** **Admin Panel (`#/admin/test-series`) $\rightarrow$ Categories tab $\rightarrow$ Edit Category (`CategoryDrawer`) $\rightarrow$ `Upload Cover Image`**
