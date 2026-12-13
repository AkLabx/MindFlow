# MindFlow Mock Categories & Test Series Cover Art Standard (`MF-COVER-16x9-V1`)

> **Purpose:** Canonical AI cover-art design system, safe-zone contract, and prompt registry for all MindFlow Mock Exam Categories (`public.mock_categories.image_url`) and Test Series / Course Bundles (`public.mock_series.thumbnail_url`) uploaded to Cloudinary (`mindflow/mock-series`).
>
> **Companion Ritual:** Executed end-to-end via the [`mock-cover-ritual`](../../.agents/skills/mock-cover-ritual/SKILL.md) skill whenever new Mock Test Series or Categories are created in the Admin Panel (`/admin/test-series`).
>
> **Strict Rule:** Every present and future Test Series or Category cover MUST follow `MF-COVER-16x9-V1` so horizontal student rails (`/mcqs/test-series`), category grids (`/mcqs/test-series/category/:categoryId`), exam hubs (`/mcqs/test-series/exam/:examSlug`), and Admin previews (`SeriesDrawer`) maintain 100% brand and layout consistency.

---

## 1. Technical, Upload & Codebase Reality Constraints

| Parameter | Required Value | Verified Codebase / Delivery Truth |
| :--- | :--- | :--- |
| **Aspect Ratio** | **`16:9` Widescreen Landscape** | Matches `aspect-video` containers in `ExamCategoriesPage.tsx`, `TestSeriesPage.tsx`, `ExamPreparedMockTestsPage.tsx`, and `SeriesDrawer.tsx`. |
| **Target Resolution** | **`1280 × 720 px`** *(min `800 × 450 px`)* | Crisp on 2x/3x mobile DPR screens without bloated payloads. |
| **Allowed Extensions** | **`.webp`** *(preferred)*, **`.jpg` / `.jpeg`**, **`.png`** | Enforced client-side by `validateSeriesCoverFile()` in `src/features/admin/test-series/api/cmsCategoriesAndSeriesApi.ts`. |
| **Max Upload File Size** | **`<= 2 MB`** *(ideal: `350–650 KB`)* | Enforced client-side (`SERIES_COVER_MAX_BYTES`); Cloudinary URLs automatically receive `f_auto,q_auto,w_800` via `optimizeSeriesCoverUrl()`. |
| **Cloudinary Folder** | `mindflow/mock-series` | Public non-sensitive marketing thumbnails (`SERIES_COVER_CLOUDINARY_FOLDER`); keeps Supabase Storage reserved for private assets. |
| **Fallback Behavior** | Auto gradient + initials | `BrandedThumbnail.tsx` gracefully falls back on offline/network error via `onError` (`DEC-0041`). |

### Active Upload Target Matrix (`Category` vs `Series` vs `Test`)
1. **Test Series / Course Bundle (`public.mock_series.thumbnail_url`) — PRIMARY UPLOAD TARGET:**
   - Directly uploadable in **Admin Panel $\rightarrow$ Test Series $\rightarrow$ Edit / New Series (`SeriesDrawer.tsx`) $\rightarrow$ `Upload Cover Image`**.
   - Rendered across all student Series rails and grids (`ExamCategoriesPage`, `TestSeriesPage`, `ExamPreparedMockTestsPage`).
2. **Exam Category (`public.mock_categories.image_url`) — ACTIVE CATEGORY BANNER TARGET:**
   - Directly uploadable in **Admin Panel $\rightarrow$ Categories $\rightarrow$ Edit / New Category (`CategoryDrawer.tsx`) $\rightarrow$ `Upload Cover Image`** (shared `<CoverImageField />` uploading to Cloudinary `mindflow/mock-series` with `f_auto,q_auto,w_800`).
   - Rendered in Admin `CategoryCard.tsx` and on the Student UI via `<CategoryCoverBanner />` at the top of any **selected Category Tab** (`ExamCategoriesPage.tsx`) and **`See All` Category page** (`TestSeriesPage.tsx`), while keeping the `All` tab purely Series-focused (`DEC-0032`).
3. **Individual Mock Tests (`public.mock_tests`) — NO COVER IMAGE:**
   - Individual test cards (`TestCard.tsx`, `MockTestListCard.tsx`, `TestDetailPage.tsx`) have **no `thumbnail_url`/`image_url` column**. Use details from newly added tests (e.g., `"The Delimitation Bill 2026 (132nd CAB)"`) to craft accurate metadata pills and 3D emblems for the **parent Series cover**.

---

## 2. Fixed Layout Grid & UI Overlay Safe Zones (`MF-COVER-16x9-V1`)

MindFlow's student Series cards overlay live status pills directly on top of the `16:9` image (`ExamCategoriesPage.tsx`, `TestSeriesPage.tsx`, `ExamPreparedMockTestsPage.tsx`):
- **Top-Left (`top-2.5 left-2.5` / `top-3 left-3`):** Live `BUNDLE` pill (`bg-amber-500 text-slate-950`) when `course_type === 'bundle'`.
- **Top-Right (`top-2.5 right-2.5` / `top-3 right-3`):** Live `Free` (`bg-emerald-500`), `Unlocked` (`bg-emerald-600`), or `PRO` (`bg-slate-900/90 text-amber-300`) pill.
- **Below Image (`p-4` card body):** Already renders `PYQ Paper` / `Expert Mock`, `Includes N Series`, Category Name, Test Count (`N Tests`), full Series Title, Description, and INR pricing (`₹...` / `N Free Demo`).

### Mandatory Composition Geometry
1. **Top Corner Clear Zones (Top `18%` Left & Right):** Must remain **100% unobstructed deep dark background (`#020617` / `#0B1120`)** — zero baked-in corner ribbons, logos, stars, bright glares, or text so overlaid `Free`, `Unlocked`, `PRO`, and `BUNDLE` pills maintain maximum contrast.
2. **Center `80%` Safe Zone (`10%` inset on all 4 edges), split `58% / 42%`:**
   - **Left `58%` — Clean 3-Tier Typography Stack (Left-Aligned):**
     1. **Tier 1 (Eyebrow Pill):** Short uppercase pill matching `series_type`/`course_type`:
        - `OFFICIAL PYQ SERIES` (`series_type: 'PYQ'`)
        - `EXPERT MOCK SERIES` (`series_type: 'MOCK'`)
        - `COMPLETE COURSE BUNDLE` (`course_type: 'bundle'`)
        - `MINDFLOW • EXAM CATEGORY` *(optional category banner)*
     2. **Tier 2 (Primary Headline):** Bold geometric white sans-serif, **1 to 2 lines max (`2–5` words total)** so it stays crisp on `260px–300px`-wide mobile rail cards (`w-[78vw] max-w-[300px]`).
     3. **Tier 3 (Compact Metadata Pill):** Short factual scope tag (`3–6` words max, e.g., `"8 Full Papers • 150 Qs Each"`, `"132nd Amendment • Delimitation Bill"`, `"20 Full-Length Mocks • Bilingual"`).
   - **Right `42%` — 3D Frosted Glassmorphic Domain Emblem:**
     - One cohesive isometric **3D frosted-glass + brushed-metallic emblem** floating over a soft radial glow and subtle dark dot-grid mesh.
3. **Copy Hygiene & Typo-Sanitization Rule:**
   - Always normalize casing and proofread raw Admin descriptions before embedding text into an image prompt (e.g., fix `"Ammendment"` $\rightarrow$ `"Amendment"`, `"Constituion"` $\rightarrow$ `"Constitution"`). Never duplicate `"Free"`, `"₹199"`, or `"10 Tests"` inside the artwork because live React badges already render those dynamically.
4. **Strict Bans:** Zero human faces/stock photos, zero tiny unreadable paragraphs, zero fake buttons (`Start Now`, `Enroll`), zero watermarks, zero bright white backgrounds that clash with Dark Mode.

---

## 3. Canonical 7-Domain Color & Emblem Matrix (`DEC-0030` + Current Affairs)

| Exam / Content Domain | Background Gradient (`Left -> Right`, Dark Top Corners) | Primary Glow & Pill Accents | Signature 3D Frosted-Glass Emblem Motifs |
| :--- | :--- | :--- | :--- |
| **1. Civil Services & State PCS** (`BPSC`, `UPSC`, `UPPSC`) | Royal Indigo $\rightarrow$ Midnight Navy (`#1E1B4B` $\rightarrow$ `#0F172A` $\rightarrow$ `#020617`) | Imperial Gold (`#F59E0B`) + Archival Teal (`#14B8A6`) | Classical administrative pillar crest, constitutional book, fountain nib, verified gold seal, `150-Q` ring. |
| **2. SSC Exams** (`SSC CGL`, `CHSL`, `MTS`, `CPO`, `GD`) | Deep Emerald-Teal $\rightarrow$ Midnight Slate (`#064E3B` $\rightarrow$ `#0F172A` $\rightarrow$ `#020617`) *(Year variant: `#0F2942` Teal-Sky)* | Luminous Emerald (`#10B981`) + Electric Cyan (`#06B6D4`) / Sky (`#38BDF8`) | CBT monitor screen, precision stopwatch, shift calendar/archive stack, rising analytics bars, star crest. |
| **3. Railways (RRB)** (`RRB NTPC`, `ALP`, `Group D`) | Deep Cobalt Sky $\rightarrow$ Midnight Slate (`#082F49` $\rightarrow$ `#0F172A` $\rightarrow$ `#020617`) | Electric Sky (`#0EA5E9`) + Signal Amber (`#F59E0B`) | Aerodynamic high-speed locomotive silhouette, precision speedometer arc, CBT check seal. |
| **4. Teaching Exams** (`BPSC TRE`, `CTET`, `STET`) | Deep Plum-Violet $\rightarrow$ Midnight (`#2E1065` $\rightarrow$ `#0F172A` $\rightarrow$ `#020617`) | Soft Violet (`#8B5CF6`) + Warm Gold (`#FBBF24`) | Luminous open book, academic mortarboard crest, knowledge beacon & verified badge. |
| **5. State Officer & Dept.** (`BPSC AEDO`, `Auditor`, `CDPO`) | Deep Slate-Indigo $\rightarrow$ Obsidian (`#1E293B` $\rightarrow$ `#090D16` $\rightarrow$ `#020617`) | Royal Indigo (`#6366F1`) + Brushed Silver-Gold (`#E2E8F0` / `#F59E0B`) | Executive ledger/briefcase glass crest, balance scale or precision analytics dial, official seal. |
| **6. Defence, Intel & Police** (`IB ACIO`, `CDS`, `NDA`, `SI`) | Tactical Olive-Slate $\rightarrow$ Midnight (`#052E16` $\rightarrow$ `#0F172A` $\rightarrow$ `#020617`) | Tactical Emerald (`#22C55E`) + Brushed Gold (`#EAB308`) | Shield crest, radar/compass rings, stars of rank, precision target emblem. |
| **7. Current Affairs, Monthly Issues & Policy** (`Current Affairs`, `Monthly Issues`, `Bills & Amendments`, `Budget / Economic Survey`) | Deep Crimson-Garnet center-right glow $\rightarrow$ Midnight Slate (`#4C0519` $\rightarrow$ `#0F172A` $\rightarrow$ `#020617`) with deep `#020617` top corners | Luminous Coral-Rose (`#FB7185`) + Warm Amber-Gold (`#F59E0B`) | Frosted-glass global affairs orb/compass, parliamentary dome & constitutional bill dossier, glowing edition/month seal (`DEC 2026`), editorial pulse ring. |

### Series-Type Visual Modifiers
- **`PYQ` (`Previous Year Paper`):** Eyebrow = `"OFFICIAL PYQ SERIES"`; include stacked archival dossier + glowing verified checkmark seal + year/edition badge.
- **`MOCK` (`Expert Curated Mock`):** Eyebrow = `"EXPERT MOCK SERIES"`; include live CBT/editorial screen or topical focal object + precision gauge/stopwatch + bullseye or beacon ring.
- **`BUNDLE` (`Multi-Series Course`):** Eyebrow = `"COMPLETE COURSE BUNDLE"`; include multi-layered 3D glass card stack + warm gold rim glow.

---

## 4. Reusable Master Prompt Template (For All Future Series)

Copy the block below and replace only the `{BRACKETED_VARIABLES}` using Section 3 tokens:

```text
Generate a single 16:9 widescreen landscape (1280x720 aspect ratio) EdTech cover banner following the locked MindFlow Cover Template (MF-COVER-16x9-V1):
- Aspect ratio: strict 16:9 landscape banner.
- Background: {DOMAIN_BACKGROUND_GRADIENT} with a subtle dark geometric dot-grid mesh and {DOMAIN_ACCENT_GLOW} ambient glow on the right side.
- CRITICAL SAFE ZONE: Keep the top-left 18% corner and top-right 18% corner completely clean deep dark midnight background (#020617) blended via a smooth seamless radial vignette (zero hard corner borders, zero square cutouts, zero text, zero icons, zero badges, and zero bright glares) so app UI pills (Free / PRO / BUNDLE) stay high-contrast on top.
- Left-center (inside center 80% safe zone, left-aligned):
  1. Small clean pill badge in {ACCENT_COLOR_NAMES}: "{EYEBROW_TAG}"
  2. Large bold ultra-clean white geometric sans-serif 2-line headline:
     "{HEADLINE_LINE_1}"
     "{HEADLINE_LINE_2}"
  3. Clean compact metadata pill below: "{METADATA_SUBTITLE}"
- Right-center (inside center 80% safe zone): a sleek 3D frosted glassmorphic and brushed metallic emblem featuring {EMBLEM_MOTIF_DESCRIPTION} floating over a subtle radial halo.
- Style: flagship modern Indian EdTech dark-glass aesthetic (Apple / Stripe / premium LMS product art), razor-sharp vector-clean spelling and typography, zero clutter, zero watermarks, zero human faces, zero fake buttons, zero tiny unreadable paragraphs.
```

---

## 5. Prompt Registry (Live Published Catalog + Active Releases)

### 5.1 Category 1 *(Optional Banner)*: `BPSC PRELIMS`
- **Domain:** `1. Civil Services & State PCS` | **DB Target:** `mock_categories` (`30d0531a-9dd2-4b38-b90e-a8498aee1938`)
```text
Generate a single 16:9 widescreen landscape (1280x720 aspect ratio) EdTech course category cover banner following the locked MindFlow Cover Template (MF-COVER-16x9-V1):
- Aspect ratio: strict 16:9 landscape banner.
- Background: deep royal indigo to midnight navy gradient (#1E1B4B to #0F172A) with a subtle dark geometric dot-grid mesh and a soft warm imperial gold (#F59E0B) + teal (#14B8A6) ambient glow on the right side.
- CRITICAL SAFE ZONE: Keep the top-left 18% corner and top-right 18% corner completely clean dark background (zero text, zero icons, zero badges in top corners) so app UI pills can sit cleanly on top.
- Left-center (inside center 80% safe zone, left-aligned):
  1. Small clean pill badge in gold/indigo: "MINDFLOW • EXAM CATEGORY"
  2. Large bold ultra-clean white geometric sans-serif headline: "BPSC PRELIMS"
  3. Clean subtitle below in soft slate-white: "Civil Services • PYQs & Full Mocks"
- Right-center (inside center 80% safe zone): a sleek 3D frosted glassmorphic and brushed gold emblem featuring an abstract classical Indian administrative pillar crest, open constitutional book, and glowing precision target rings floating over a subtle radial halo.
- Style: flagship modern Indian EdTech dark-glass aesthetic (Apple / Stripe / premium LMS product art), razor-sharp vector-clean typography, zero clutter, zero watermarks, zero human faces, zero tiny unreadable paragraphs.
```

### 5.2 Category 2 *(Optional Banner)*: `SSC CGL`
- **Domain:** `2. SSC Exams` | **DB Target:** `mock_categories` (`db823be8-9ce6-4a50-8dd4-93a0f689799d`)
```text
Generate a single 16:9 widescreen landscape (1280x720 aspect ratio) EdTech course category cover banner following the locked MindFlow Cover Template (MF-COVER-16x9-V1):
- Aspect ratio: strict 16:9 landscape banner.
- Background: deep emerald-teal to midnight slate gradient (#064E3B via #0F172A to #020617) with a subtle dark geometric dot-grid mesh and a luminous emerald (#10B981) + cyan (#06B6D4) ambient glow on the right side.
- CRITICAL SAFE ZONE: Keep the top-left 18% corner and top-right 18% corner completely clean dark background (zero text, zero icons, zero badges in top corners) so app UI pills can sit cleanly on top.
- Left-center (inside center 80% safe zone, left-aligned):
  1. Small clean pill badge in emerald/cyan: "MINDFLOW • EXAM CATEGORY"
  2. Large bold ultra-clean white geometric sans-serif headline: "SSC CGL"
  3. Clean subtitle below in soft slate-white: "Tier-1 & Tier-2 • Shift PYQs & Mocks"
- Right-center (inside center 80% safe zone): a sleek 3D frosted glassmorphic and brushed silver-gold emblem featuring a modern CBT computer test screen, glowing precision stopwatch, rising analytics bars, and a crisp star crest floating over a subtle radial halo.
- Style: flagship modern Indian EdTech dark-glass aesthetic (Apple / Stripe / premium LMS product art), razor-sharp vector-clean typography, zero clutter, zero watermarks, zero human faces, zero tiny unreadable paragraphs.
```

### 5.3 Series 1: `BPSC Prelims Official PYQ Papers (66th–71st)`
- **Domain:** `1. Civil Services & State PCS` | **Type:** `PYQ` | **Slug:** `bpsc-pyqs-prelims`
```text
Generate a single 16:9 widescreen landscape (1280x720 aspect ratio) EdTech test series cover banner following the locked MindFlow Cover Template (MF-COVER-16x9-V1):
- Aspect ratio: strict 16:9 landscape banner.
- Background: deep royal indigo to midnight navy gradient (#1E1B4B to #0F172A) with a subtle dark geometric dot-grid mesh and warm gold (#F59E0B) + archival teal (#14B8A6) ambient glow on the right side.
- CRITICAL SAFE ZONE: Keep the top-left 18% corner and top-right 18% corner completely clean dark background (zero text, zero icons, zero badges in top corners) so app UI pills can sit cleanly on top.
- Left-center (inside center 80% safe zone, left-aligned):
  1. Small clean teal-gold pill badge: "OFFICIAL PYQ SERIES"
  2. Large bold ultra-clean white geometric sans-serif 2-line headline:
     "BPSC PRELIMS"
     "66th – 71st PYQs"
  3. Clean compact metadata pill below: "8 Full Papers • 150 Qs Each"
- Right-center (inside center 80% safe zone): a sleek 3D frosted glassmorphic stacked exam-paper dossier with a glowing gold verified checkmark seal, fountain nib, and subtle 150-Q circular progress ring floating over a radial indigo-gold halo.
- Style: flagship modern Indian EdTech dark-glass aesthetic (Apple / Stripe / premium LMS product art), razor-sharp vector-clean typography, zero clutter, zero watermarks, zero human faces, zero tiny unreadable paragraphs.
```

### 5.4 Series 2: `SSC CGL 2026 Tier-1 GK/GS Official PYQs`
- **Domain:** `2. SSC Exams` | **Type:** `PYQ` | **Slug:** `ssc-cgl-2026-tier1-gk-pyqs`
```text
Generate a single 16:9 widescreen landscape (1280x720 aspect ratio) EdTech test series cover banner following the locked MindFlow Cover Template (MF-COVER-16x9-V1):
- Aspect ratio: strict 16:9 landscape banner.
- Background: deep emerald-teal to midnight slate gradient (#064E3B via #0F172A to #020617) with a subtle dark geometric dot-grid mesh and vibrant emerald (#10B981) + electric cyan (#06B6D4) ambient glow on the right side.
- CRITICAL SAFE ZONE: Keep the top-left 18% corner and top-right 18% corner completely clean dark background (zero text, zero icons, zero badges in top corners) so app UI pills can sit cleanly on top.
- Left-center (inside center 80% safe zone, left-aligned):
  1. Small clean emerald-cyan pill badge: "OFFICIAL PYQ SERIES"
  2. Large bold ultra-clean white geometric sans-serif 2-line headline:
     "SSC CGL 2026"
     "Tier-1 GK/GS PYQs"
  3. Clean compact metadata pill below: "All 53 Shifts • Latest Pattern"
- Right-center (inside center 80% safe zone): a sleek 3D frosted glassmorphic multi-shift calendar & CBT paper stack with a glowing cyan "2026" emblem, verified checkmark badge, and globe/knowledge icon floating over an emerald-cyan radial halo.
- Style: flagship modern Indian EdTech dark-glass aesthetic (Apple / Stripe / premium LMS product art), razor-sharp vector-clean typography, zero clutter, zero watermarks, zero human faces, zero tiny unreadable paragraphs.
```

### 5.5 Series 3: `SSC CGL 2025 Tier-1 GK/GS Official PYQs`
- **Domain:** `2. SSC Exams` | **Type:** `PYQ` | **Slug:** `ssc-cgl-2025-gk`
```text
Generate a single 16:9 widescreen landscape (1280x720 aspect ratio) EdTech test series cover banner following the locked MindFlow Cover Template (MF-COVER-16x9-V1):
- Aspect ratio: strict 16:9 landscape banner.
- Background: deep teal-indigo to midnight slate gradient (#0F2942 via #0F172A to #020617) with a subtle dark geometric dot-grid mesh and crisp teal (#14B8A6) + sky-blue (#38BDF8) ambient glow on the right side.
- CRITICAL SAFE ZONE: Keep the top-left 18% corner and top-right 18% corner completely clean dark background (zero text, zero icons, zero badges in top corners) so app UI pills can sit cleanly on top.
- Left-center (inside center 80% safe zone, left-aligned):
  1. Small clean teal-sky pill badge: "OFFICIAL PYQ SERIES"
  2. Large bold ultra-clean white geometric sans-serif 2-line headline:
     "SSC CGL 2025"
     "Tier-1 GK/GS PYQs"
  3. Clean compact metadata pill below: "All 46 Shifts • Solved Papers"
- Right-center (inside center 80% safe zone): a sleek 3D frosted glassmorphic shift-wise archive stack with a glowing sky-teal "2025" badge, precision stopwatch, and verified seal floating over a subtle radial halo.
- Style: flagship modern Indian EdTech dark-glass aesthetic (Apple / Stripe / premium LMS product art), razor-sharp vector-clean typography, zero clutter, zero watermarks, zero human faces, zero tiny unreadable paragraphs.
```

### 5.6 Category 3 *(Active Category Banner)*: `Current Affairs 2026`
- **Domain:** `7. Current Affairs, Monthly Issues & Policy` | **DB Target:** `mock_categories.image_url` (`d2f7e502-9d1f-46be-a95b-362c33794cb4`)
- **Admin Upload Path:** **Admin Panel (`#/admin/test-series`) $\rightarrow$ Categories tab $\rightarrow$ Edit `Current Affairs 2026` (`CategoryDrawer`) $\rightarrow$ `Upload Cover Image`**; renders on the `Current Affairs 2026` Category Tab and `See All` page.
```text
Generate a single 16:9 widescreen landscape (1280x720 aspect ratio) EdTech course category cover banner following the locked MindFlow Cover Template (MF-COVER-16x9-V1):
- Aspect ratio: strict 16:9 landscape banner.
- Background: deep crimson-garnet fading cleanly into midnight slate and obsidian (#4C0519 via #0F172A to #020617) with a subtle dark geometric dot-grid mesh and a soft luminous coral-rose (#FB7185) + warm amber-gold (#F59E0B) ambient glow on the right side.
- CRITICAL SAFE ZONE: Keep the top-left 18% corner and top-right 18% corner completely clean deep dark midnight background (#020617) blended via a smooth seamless radial vignette (zero hard corner borders, zero square cutouts, zero text, zero icons, zero badges, and zero bright glares) so app UI pills can sit cleanly on top.
- Left-center (inside center 80% safe zone, left-aligned):
  1. Small clean coral-amber pill badge: "MINDFLOW • EXAM CATEGORY"
  2. Large bold ultra-clean white geometric sans-serif 2-line headline:
     "CURRENT"
     "AFFAIRS 2026"
  3. Clean compact metadata pill below: "Issue-Wise Briefings • Expert Mocks"
- Right-center (inside center 80% safe zone): a sleek 3D frosted glassmorphic and brushed amber-gold emblem featuring a luminous editorial global affairs sphere, abstract parliamentary pillar crest, and concentric policy-pulse rings floating over a subtle crimson-amber radial halo.
- Style: flagship modern Indian EdTech dark-glass aesthetic (Apple / Stripe / premium LMS product art), razor-sharp vector-clean typography, zero clutter, zero watermarks, zero human faces, zero fake buttons, zero tiny unreadable paragraphs.
```

### 5.7 Series 4 *(Active Upload Target)*: `Dec 2026 latest issue`
- **Domain:** `7. Current Affairs, Monthly Issues & Policy` | **Type:** `MOCK` (`Expert Mock`) | **Slug:** `delimitation-bill-2026`
- **Parent Category:** `Current Affairs 2026` | **Flagship Live Test Context:** `The Delimitation Bill 2026 (132nd CAB)` (`60 min • 100 Marks • -0.25 neg`)
- **DB Target:** `public.mock_series.thumbnail_url` (`b3669b33-3fd4-49ed-b87e-8b5b2ca65fb3`) — upload via `SeriesDrawer` $\rightarrow$ `Upload Cover Image`.
```text
Generate a single 16:9 widescreen landscape (1280x720 aspect ratio) EdTech test series cover banner following the locked MindFlow Cover Template (MF-COVER-16x9-V1):
- Aspect ratio: strict 16:9 landscape banner.
- Background: deep crimson-garnet fading cleanly into midnight slate and obsidian (#4C0519 via #0F172A to #020617) with a subtle dark geometric dot-grid mesh and luminous coral-rose (#FB7185) + warm amber-gold (#F59E0B) ambient glow on the right side.
- CRITICAL SAFE ZONE: Keep the top-left 18% corner and top-right 18% corner completely clean deep dark midnight background (#020617) blended via a smooth seamless radial vignette (zero hard corner borders, zero square cutouts, zero text, zero icons, zero badges, and zero bright glares) so app UI pills (Free / PRO / BUNDLE) stay high-contrast on top.
- Left-center (inside center 80% safe zone, left-aligned):
  1. Small clean coral-amber pill badge: "EXPERT MOCK SERIES"
  2. Large bold ultra-clean white geometric sans-serif 2-line headline:
     "CURRENT AFFAIRS"
     "DEC 2026 ISSUE"
  3. Clean compact metadata pill below: "132nd Amendment • Delimitation Bill"
- Right-center (inside center 80% safe zone): a sleek 3D frosted glassmorphic legislative bill dossier and Indian parliamentary dome silhouette paired with a glowing amber-gold "DEC 2026" edition seal and concentric live policy-pulse rings floating over a subtle radial halo.
- Style: flagship modern Indian EdTech dark-glass aesthetic (Apple / Stripe / premium LMS product art), razor-sharp vector-clean spelling and typography, zero clutter, zero watermarks, zero human faces, zero fake buttons, zero tiny unreadable paragraphs.
```

### 5.8 Series 5 *(Active Upload Target)*: `01-15 Nov 2026 • Current Affairs` (`EXPERT CURATED`)
- **Domain:** `7. Current Affairs, Monthly Issues & Policy` | **Type:** `MOCK` (`Expert Mock`) | **Suggested Slug:** `current-affairs-01-15-nov-2026`
- **Parent Category:** `Current Affairs 2026` (`d2f7e502-9d1f-46be-a95b-362c33794cb4`) | **Question Bank Context:** `EXPERT CURATED` • `2026` • `01-15 Nov 2026 • Current Affairs` (`120` verified `EXPERT` questions across National Affairs, International Affairs, Environment, Defence & Security, Sports, Sci-Tech, Economy, Persons, Awards, and Bihar Current Affairs)
- **DB Target:** New Series in `public.mock_series.thumbnail_url` — upload via `SeriesDrawer` $\rightarrow$ `Upload Cover Image`.
```text
Generate a single 16:9 widescreen landscape (1280x720 aspect ratio) EdTech test series cover banner following the locked MindFlow Cover Template (MF-COVER-16x9-V1):
- Aspect ratio: strict 16:9 landscape banner.
- Background: deep crimson-garnet fading cleanly into midnight slate and obsidian (#4C0519 via #0F172A to #020617) with a subtle dark geometric dot-grid mesh and luminous coral-rose (#FB7185) + warm amber-gold (#F59E0B) ambient glow on the right side.
- CRITICAL SAFE ZONE: Keep the top-left 18% corner and top-right 18% corner completely clean deep dark midnight background (#020617) blended via a smooth seamless radial vignette (zero hard corner borders, zero square cutouts, zero text, zero icons, zero badges, and zero bright glares) so app UI pills (Free / PRO / BUNDLE) stay high-contrast on top.
- Left-center (inside center 80% safe zone, left-aligned):
  1. Small clean coral-amber pill badge: "EXPERT MOCK SERIES"
  2. Large bold ultra-clean white geometric sans-serif 2-line headline:
     "CURRENT AFFAIRS"
     "01-15 NOV 2026"
  3. Clean compact metadata pill below: "120 Curated Qs • National & Global"
- Right-center (inside center 80% safe zone): a sleek 3D frosted glassmorphic global affairs meridian globe and layered fortnightly briefing dossier paired with a glowing brushed amber-gold "NOV 2026" edition seal, precision stopwatch ring, and concentric editorial pulse rings floating over a subtle crimson-amber radial halo.
- Style: flagship modern Indian EdTech dark-glass aesthetic (Apple / Stripe / premium LMS product art), razor-sharp vector-clean spelling and typography, zero clutter, zero watermarks, zero human faces, zero fake buttons, zero tiny unreadable paragraphs.
```

### 5.9 Category 4 *(Companion Category Banner)*: `UPPSC PRELIMS`
- **Domain:** `1. Civil Services & State PCS` | **Exam Catalog:** `UP PSC PRELIMS` (`canonical_group_id: uppsc`, `domain_id: civil_pcs`)
- **DB Target:** New Category in `public.mock_categories.image_url` — upload via `CategoryDrawer` $\rightarrow$ `Upload Cover Image`.
```text
Generate a single 16:9 widescreen landscape (1280x720 aspect ratio) EdTech course category cover banner following the locked MindFlow Cover Template (MF-COVER-16x9-V1):
- Aspect ratio: strict 16:9 landscape banner.
- Background: deep royal indigo fading cleanly into midnight navy and obsidian (#1E1B4B via #0F172A to #020617) with a subtle dark geometric dot-grid mesh and warm imperial gold (#F59E0B) + archival teal (#14B8A6) ambient glow on the right side.
- CRITICAL SAFE ZONE: Keep the top-left 18% corner and top-right 18% corner completely clean deep dark midnight background (#020617) blended via a smooth seamless radial vignette (zero hard corner borders, zero square cutouts, zero text, zero icons, zero badges, and zero bright glares) so app UI pills can sit cleanly on top.
- Left-center (inside center 80% safe zone, left-aligned):
  1. Small clean gold-indigo pill badge: "MINDFLOW • EXAM CATEGORY"
  2. Large bold ultra-clean white geometric sans-serif 2-line headline:
     "UPPSC"
     "PRELIMS"
  3. Clean compact metadata pill below: "Civil Services • PYQs & Full Mocks"
- Right-center (inside center 80% safe zone): a sleek 3D frosted glassmorphic and brushed imperial gold emblem featuring an abstract classical Indian administrative pillar crest, open constitutional book, fountain nib, and glowing concentric precision target rings floating over a subtle indigo-teal radial halo.
- Style: flagship modern Indian EdTech dark-glass aesthetic (Apple / Stripe / premium LMS product art), razor-sharp vector-clean spelling and typography, zero clutter, zero watermarks, zero human faces, zero fake buttons, zero tiny unreadable paragraphs.
```

### 5.10 Series 6 *(Active Upload Target)*: `UPPSC Prelims 2026 GS Paper-1`
- **Domain:** `1. Civil Services & State PCS` | **Type:** `PYQ` (`Official PYQ`) | **Suggested Slug:** `uppsc-prelims-2026-gs-paper-1`
- **Exam Cycle & Question Bank Context:** `UP PSC PRELIMS` • `2026` • `06 Dec 2026 (GS Paper I)` (`150` verified `PYQ` bilingual 4-option questions across 10 GS subjects: Current Affairs, Geography, History, Polity, Ecology & Environment, Economics, Chemistry, Physics, Biology, Static GK)
- **DB Target:** New Series in `public.mock_series.thumbnail_url` — upload via `SeriesDrawer` $\rightarrow$ `Upload Cover Image`.
```text
Generate a single 16:9 widescreen landscape (1280x720 aspect ratio) EdTech test series cover banner following the locked MindFlow Cover Template (MF-COVER-16x9-V1):
- Aspect ratio: strict 16:9 landscape banner.
- Background: deep royal indigo fading cleanly into midnight navy and obsidian (#1E1B4B via #0F172A to #020617) with a subtle dark geometric dot-grid mesh and warm imperial gold (#F59E0B) + archival teal (#14B8A6) ambient glow on the right side.
- CRITICAL SAFE ZONE: Keep the top-left 18% corner and top-right 18% corner completely clean deep dark midnight background (#020617) blended via a smooth seamless radial vignette (zero hard corner borders, zero square cutouts, zero text, zero icons, zero badges, and zero bright glares) so app UI pills (Free / PRO / BUNDLE) stay high-contrast on top.
- Left-center (inside center 80% safe zone, left-aligned):
  1. Small clean teal-gold pill badge: "OFFICIAL PYQ SERIES"
  2. Large bold ultra-clean white geometric sans-serif 2-line headline:
     "UPPSC PRELIMS"
     "2026 GS PAPER-1"
  3. Clean compact metadata pill below: "150 Official Qs • 06 Dec 2026"
- Right-center (inside center 80% safe zone): a sleek 3D frosted glassmorphic stacked archival exam-paper dossier and classical Indian administrative pillar crest paired with a glowing brushed imperial gold "2026" edition seal, verified checkmark badge, fountain nib, and concentric circular progress ring floating over a subtle indigo-gold radial halo.
- Style: flagship modern Indian EdTech dark-glass aesthetic (Apple / Stripe / premium LMS product art), razor-sharp vector-clean spelling and typography, zero clutter, zero watermarks, zero human faces, zero fake buttons, zero tiny unreadable paragraphs.
```

### 5.11 Category 5 *(Active Category Banner)*: `BPSC TRE`
- **Domain:** `4. Teaching Exams` | **DB Target:** `public.mock_categories.image_url` (`fb7e177d-c49a-4e57-8d62-bec85bc69196`)
- **Admin Upload Path:** **Admin Panel (`#/admin/test-series`) $\rightarrow$ Categories tab $\rightarrow$ Edit `BPSC TRE` (`CategoryDrawer`) $\rightarrow$ `Upload Cover Image`**; renders on the `BPSC TRE` Category Tab and `See All` page.
```text
Generate a single 16:9 widescreen landscape (1280x720 aspect ratio) EdTech course category cover banner following the locked MindFlow Cover Template (MF-COVER-16x9-V1):
- Aspect ratio: strict 16:9 landscape banner.
- Background: deep plum-violet fading cleanly into midnight slate and obsidian (#2E1065 via #0F172A to #020617) with a subtle dark geometric dot-grid mesh and soft violet (#8B5CF6) + warm gold (#FBBF24) ambient glow on the right side.
- CRITICAL SAFE ZONE: Keep the top-left 18% corner and top-right 18% corner completely clean deep dark midnight background (#020617) blended via a smooth seamless radial vignette (zero hard corner borders, zero square cutouts, zero text, zero icons, zero badges, and zero bright glares) so app UI pills can sit cleanly on top.
- Left-center (inside center 80% safe zone, left-aligned):
  1. Small clean violet-gold pill badge: "MINDFLOW • EXAM CATEGORY"
  2. Large bold ultra-clean white geometric sans-serif single-line headline: "BPSC TRE"
  3. Clean compact metadata pill below: "Bihar Teacher • PYQs & Mocks"
- Right-center (inside center 80% safe zone): a sleek 3D frosted glassmorphic and brushed warm gold emblem featuring a luminous open academic book, sculpted mortarboard graduation crest, glowing knowledge beacon, and verified seal floating over a subtle violet-gold radial halo.
- Style: flagship modern Indian EdTech dark-glass aesthetic (Apple / Stripe / premium LMS product art), razor-sharp vector-clean spelling and typography, zero clutter, zero watermarks, zero human faces, zero fake buttons, zero tiny unreadable paragraphs.
```

### 5.12 Series 7 *(Active Upload Target)*: `TRE 3.0 ENGLISH`
- **Domain:** `4. Teaching Exams` | **Type:** `PYQ` (`Official PYQ`) | **Slug:** `tre-3-0-english`
- **Parent Category:** `BPSC TRE` (`fb7e177d-c49a-4e57-8d62-bec85bc69196`) | **Admin Description:** `BPSC TRE 3.0 (Advt. No. 22/2024)` | **Flagship Test Context:** `Language, GS and English-Class 11-12 (Jul 2024)` (`150` Qs • `150` Marks • `150` min • `-0.25` neg)
- **DB Target:** `public.mock_series.thumbnail_url` (`dfbbf021-bb66-42a6-8f17-e8aad13982a7`) — upload via `SeriesDrawer` $\rightarrow$ `Upload Cover Image`.
```text
Generate a single 16:9 widescreen landscape (1280x720 aspect ratio) EdTech test series cover banner following the locked MindFlow Cover Template (MF-COVER-16x9-V1):
- Aspect ratio: strict 16:9 landscape banner.
- Background: deep plum-violet fading cleanly into midnight slate and obsidian (#2E1065 via #0F172A to #020617) with a subtle dark geometric dot-grid mesh and soft violet (#8B5CF6) + warm gold (#FBBF24) ambient glow on the right side.
- CRITICAL SAFE ZONE: Keep the top-left 18% corner and top-right 18% corner completely clean deep dark midnight background (#020617) blended via a smooth seamless radial vignette (zero hard corner borders, zero square cutouts, zero text, zero icons, zero badges, and zero bright glares) so app UI pills (Free / PRO / BUNDLE) stay high-contrast on top.
- Left-center (inside center 80% safe zone, left-aligned):
  1. Small clean violet-gold pill badge: "OFFICIAL PYQ SERIES"
  2. Large bold ultra-clean white geometric sans-serif 2-line headline:
     "BPSC TRE 3.0"
     "ENGLISH PYQs"
  3. Clean compact metadata pill below: "Advt. 22/2024 • Class 11–12"
- Right-center (inside center 80% safe zone): a sleek 3D frosted glassmorphic stacked archival exam-paper dossier and luminous open English literature volume paired with a classic fountain nib, glowing brushed warm gold "TRE 3.0" edition seal, and verified checkmark badge floating over a subtle violet-gold radial halo.
- Style: flagship modern Indian EdTech dark-glass aesthetic (Apple / Stripe / premium LMS product art), razor-sharp vector-clean spelling and typography, zero clutter, zero watermarks, zero human faces, zero fake buttons, zero tiny unreadable paragraphs.
```

---

## 6. Quick Admin Upload Checklist

1. Open **Admin Panel $\rightarrow$ Test Series (`#/admin/test-series`)**.
2. **For a Series Cover:** Open the **Test Series** tab $\rightarrow$ Edit the Series (e.g., `Dec 2026 latest issue`) $\rightarrow$ `Upload Cover Image` $\rightarrow$ **Save Series**.
3. **For a Category Cover:** Open the **Categories** tab $\rightarrow$ Edit the Category (e.g., `Current Affairs 2026`) $\rightarrow$ `Upload Cover Image` $\rightarrow$ **Save Category**.
4. Verify the live `<BrandedThumbnail />` preview updates (`<= 2 MB` `.webp`/`.jpg`/`.png`, auto-optimized via Cloudinary `f_auto,q_auto,w_800`).
5. Spot-check **`#/mcqs/test-series`** (selected Category Tab & `See All` page for Category Banner; Series rails for Series Cards) to confirm live `Free` / `PRO` / `BUNDLE` pills sit cleanly over dark corner safe zones.
