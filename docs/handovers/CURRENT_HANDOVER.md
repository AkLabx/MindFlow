# MindFlow Live Handover (`CURRENT_HANDOVER.md`)

> **READ THIS FIRST (`GEMINI.md` Step 1).** This file is the live single-source baton for the next autonomous session (`DEC-0044`: strictly `< 10 KB`). Do NOT load archived dossiers in `docs/versions/` unless specifically investigating an incident.

---

## 1. Current Verified Baseline
- **Active Released Version:** **`v1.0.386.3`** (`package.json` = `"1.0.386.3"`, `package-lock.json` = `"1.0.386.3"`, `main` synced with `origin/main`).
- **Timestamp:** `07 December 2026, 02:31 AM IST`
- **Active Roadmap Position:**
  - `Step 6B` (`v1.0.386.2`) = `[x] DONE`
  - `Step 6C` (`v1.0.386.3` — Learning Mode Timer Fix, Calm Explanation Reveal + `<1yr` Q1–Q2 Coach-Mark, Single-Row Question Header Bar + Copy/Download Confirm Polish, 1:1 Active Test Horizontal Swipe Across Learning & 3 CBT Shells, Material 3 Bookmark Pill Snackbar, & Completed Result Back-Navigation Hygiene) = **`[x] DONE`**
  - **NEXT Target (`Step 6D` / `v1.0.386.4`):** Remaining **17** Test & Solution Page elevation items (keyboard shortcuts `1–4`/`N`/`P`/`M`, Series Search/Status filter, image pinch-to-zoom, mistake bookmarks, pre-hydrate next diagram, SW/Memo perf & signed exam privacy polish) — OR proceed to **Step 7 (`v1.0.387`)** Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification per user prompt.
- **Verification Status on `v1.0.386.3`:**
  - `npx.cmd tsc --noEmit`: `0` errors
  - `npm.cmd run test`: `75/75` files, `517/517` tests passed (`v10386_3_learningTimerSwipeMetadataBackFix.test.tsx` + full suite)
  - `npx.cmd vite build`: `0` errors (`5581 modules`, `213` PWA entries `5194.15 KiB`, SW closure `0` broken edges)
  - `npx.cmd playwright test --workers=1`: `3/3` passed
  - Chrome DevTools MCP (`http://localhost:3000/`): `0` console errors, `0px` horizontal overflow (`360x780` Mobile Light/Dark & `1280x800` Desktop) across Mock Learning Mode countdown, Custom Quiz Learning Mode, BPSC CBT shell, and Completed Result back-navigation.

---

## 2. Workstation & Safety Guardrails
- **Multi-Slot Architecture:** Slot 1 (`main` host) runs on port `3000`; Worker 1 on `3001`; Worker 2 on `3002`. Never checkout `main` inside worker worktrees.
- **Pre-Existing Untouched User Working-Tree Paths:** `docs/prompts/mock_series_cover_template.md` and `.agents/skills/question-image-ritual/` may exist locally uncommitted — **NEVER run `git add .`**; always stage explicit file paths!
- **Windows Shell:** PowerShell 5.1 only — use `;` (never `&&`), `npm.cmd`/`npx.cmd`, and `Get-ChildItem ... | Select-String` instead of `rg`.
- **Supabase Project:** `GK LLM` (`sjcfagpjstbfxuiwhlps`). Live `ask-ai-tutor` v86 + SQL `20261206234500` active (no DB changes in `v1.0.386.3`).
- **`npm version` Semver Quirk:** `npm version` rewrites 4-part strings like `1.0.386.4` to `1.0.38-6.4`! Set `"version"` cleanly inside `package.json` & `package-lock.json` directly or verify right after bumping.

---

## 3. Critical Active Invariants (DO NOT BREAK)
- **`DEC-0066` (Latest `v1.0.386.3`):**
  - Keep `useLearningTimer` `onTimeUp`/`onTick` stored in refs so its interval depends strictly on `[isPaused, questionId]` (never re-create interval on per-second `PreparedMockExamPage` clock ticks).
  - Keep `autoScrollToExplanation` toggle in `QuizSettingsModal` (`DEC-0065`) defaulting to `false` (`version: 2` migration) alongside `See Explanation ↓` pill + `<1yr` Q1–Q2 coach-mark.
  - Keep `QuizQuestionDisplay` metadata bar single-row (`Q#`, Top-Layer `popover="auto"` Exam Info, post-answer `[Copy, Download confirm <NativeDialog>, AI]`, `Speaker`, `Bookmark`, `Report`, gated cleanly on `isActiveSlide`), copy toast `'Copied question and options successfully'`, no inline stem Speaker, and no toolbar Bookmark.
  - Keep shared `useActiveQuestionSwipe` + `ActiveQuestionSwipeStage` (`translate3d`, overflowing `.katex-display`/`table`/`pre`/`[data-h-rail]` guard, `onTouchCancel` cleanup) across Learning & all 3 CBT shells — Learning Mode left-swipe MUST rubber-band & block until answered.
  - Keep `QuizSessionGuard` blocking `status === 'result'` from reopening interactive test views and keep `{ replace: true }` + `returnTo` / `resultReturnTo` back hygiene across `AppRoutes`, Result/Solution pages, and `useHardwareBackButton`.
- **`DEC-0065` (`v1.0.386.2`):** Keep unified `useSettingsStore` audio/haptics SSOT (`android.permission.VIBRATE`), singleton `AudioContext`, zero-secret sanitized Native TTS, 500-RPD-first `ask_ai_tutor`, admin-only `#v1_id`, and BPSC/UPPSC-only strike-through (`isPenPaperExamContext`).
- **`DEC-0064` (`v1.0.386.1`):** Keep instant local pause durability + non-URL fullscreen `MockOnboardingOverlay`.

---

## 4. Next Session Execution Brief (`v1.0.386.4` or Step 7 `v1.0.387`)
1. Confirm baseline `v1.0.386.3` is synced cleanly on `main`.
2. Ask the user whether to execute **Step 6D (`v1.0.386.4`)** covering the remaining 17 Test & Solution Elevation items (keyboard shortcuts `1–4`/`N`/`P`/`M`, Series Search/Status filter, image pinch-to-zoom, mistake bookmarks, pre-hydrate next diagram, SW/Memo perf & signed exam privacy polish) — or a custom scope — or advance to **Step 7 (`v1.0.387`)**.

---

## 5. Copy-Paste Starter Prompt for Next Chat
```text
Read docs/handovers/CURRENT_HANDOVER.md, docs/DECISIONS_MASTER.md, and docs/blueprint/v2.0_blueprint.md.
Baseline is verified v1.0.386.3 (Step 6C done; 7 Learning timer/scroll/header/swipe/bookmark-pill/result-back fixes live on main).
Let's plan and implement v1.0.386.4 next — confirm you're synced on v1.0.386.3 and ask whether to tackle the remaining 17 test/solution elevation items (Step 6D), a custom scope, or proceed to Step 7 (v1.0.387).
```
