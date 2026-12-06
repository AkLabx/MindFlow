# MindFlow — Active Session Handover Baton (`CURRENT_HANDOVER.md`)

> **Hot-Context Rule:** Keep this file under **10 KB**. Overwrite completely at the end of every versioned session (`version-ritual`).

---

## 1. Current Verified Baseline
- **Version:** `v1.0.386.2` (`package.json` = `"1.0.386.2"`)
- **Latest Shipped Step:** Gen 2 Bridge Step `6B` — Quiz Mobile Single-Row Toolbar, `Bookmark` Save Icon, Unified Audio/Haptics + Android `VIBRATE`, Clean Multi-Lang Native TTS, Live `ask-ai-tutor` Free-Plan Model Routing & Cooldown, `<TestTitlePopover />`, Admin-Only `#v1_id` + Reusable `<QuestionReportDialog />`, Dual-Mode Explanation Scroll & BPSC/UPPSC-Only Option Strike-Through ([`docs/versions/v1.0.386.2.md`](../versions/v1.0.386.2.md))
- **Active Branch / Slot:** Merged to `main` via PR; Slot 1 (`D:\MindFlow-main`) synced to `origin/main` (Dev Port `3000`).
- **Verification Proof (`v1.0.386.2`):**
  - `npx.cmd tsc --noEmit`: **0 errors**
  - `npm.cmd run test`: **74/74 files, 511/511 tests passed** (incl. 8 new `v10386_2` tests, 3 rewritten `useTextToSpeech` Native TTS tests, 16 `haptics` tests)
  - `npx.cmd vite build`: **0 errors** (`213` PWA precache entries / `5174.47 KiB`, `Precached JS: 199`, `Broken closure edges: 0`)
  - `npx.cmd playwright test --workers=1`: **3/3 passed**
  - Chrome DevTools MCP (`http://localhost:3000/`, Desktop `1280x800` & Mobile Light/Dark): **0 console errors**, **0px overflow**
- **Database & Edge Function State (`GK LLM` / `sjcfagpjstbfxuiwhlps`):**
  - Live migration `20261206234500_v1_0_386_2_ai_tutor_routing_cooldown.sql` applied (`gemini-4-hydrogen` seeded across 4 keys in `ai_model_runtime`, `get_execution_plan` & `report_execution_result` updated with `19`-RPD soft cap & instant `>=900s` `429` cooldown on 20-RPD models, `ai_task_config` `ask_ai_tutor` chain set to `["gemini-3.5-flash-lite","gemini-3.1-flash-lite","gemini-4-hydrogen","gemini-3.8-flash","gemma-4-31b-it","gemma-4-26b-a4b-it"]`).
  - Live Edge Function `ask-ai-tutor` **v86** deployed (`ACTIVE`, `verify_jwt: false`).
  - Supabase Security Advisor: `0` new findings on modified RPCs/tables.
- **Pre-Existing Uncommitted User Files (DO NOT STAGE OR REVERT):**
  - `docs/prompts/mock_series_cover_template.md`
  - `.agents/skills/question-image-ritual/`

---

## 2. Workstation & Shell Rules
- **Slot 1 (`D:\MindFlow-main`):** Sole owner of local `main`, Dev Port `3000` (`http://localhost:3000/`).
- **Slot 2 (Worker 1):** Dev Port `3001`; **Slot 3 (Worker 2):** Dev Port `3002`.
- **Windows PowerShell 5.1:** Use `;` (never `&&`), `npx.cmd` / `npm.cmd`, and `& "C:\Program Files\GitHub CLI\gh.exe" auth setup-git` before pushing.
- **Git Staging Safety:** Always stage explicit paths (`git add <files>`) — NEVER `git add .` while the 2 pre-existing user files above remain in the working tree.

---

## 3. Critical Do-Not-Break Invariants Added in `v1.0.386.2` (`DEC-0065`)
1. **Single-Row Compact Mobile Learning Toolbar (`LearningSession.tsx`):**
   - Keep the secondary utility toolbar single-row using the compact cycling language button (`data-testid="learning-lang-cycle-btn"`) + `<Bookmark />` icon (`data-testid="learning-bookmark-btn"`, replacing `<Star />`) with `>=44px` touch targets so Fullscreen & Save never clip on `360–390px` phones.
2. **Unified Audio & Haptics SSOT:**
   - Keep `<uses-permission android:name="android.permission.VIBRATE" />` in `android/app/src/main/AndroidManifest.xml`.
   - `useSettingsStore` (`version: 3`, also persisting `learningZoomLevel`, `cbtZoomScale`, `preferredLanguageMode`) is the SSOT for Sound & Haptics (mirrored by `useQuizSettingsStore`). Never call Zustand setters inside React `setState(prev => ...)` updaters.
   - `triggerHaptic()` is guarded centrally on `useSettingsStore.getState().isHapticEnabled` and uses `Haptics.vibrate({ duration })` on Android; `useQuizSounds()` uses a shared first-gesture-unlocked singleton `AudioContext` awaiting `resume()`.
3. **Zero-Secret Sanitized Multi-Language Native TTS:**
   - Never revive direct client `process.env.GOOGLE_AI_KEY` calls in `useTextToSpeech.ts`. Always sanitize via `prepareQuestionTextForTts()` + chunk `<=180` chars (`chunkTtsText`), strictly select `hi-*` for `hi-IN` (never `en-IN`), and keep the `>=44x44px` Speaker button visible in all 3 language modes (`EN`, `हिन्दी`, `EN+हिं`).
4. **`ask-ai-tutor` Free-Plan Routing & Client Safety:**
   - Keep 500-RPD Lite models (`gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`) ahead of 20-RPD models (`gemini-4-hydrogen`, `gemini-3.8-flash`) in `ai_task_config`, keep instant `429` cooldown in `report_execution_result`, keep 0ms cached opens and style-stripped `DOMPurify` in `AiExplanationButton.tsx` (zero `console.log` payload leaks).
5. **Test Title Popover, Admin-Only `#v1_id`, Report Dialog, Dual-Mode Explanation & Pen-Paper Strike-Through:**
   - Lazy-mount `<TestTitlePopover />` panel DOM only while open so closed popovers never duplicate heading text.
   - Gate `#v1_id` strictly behind `isAdmin` (`QuizQuestionDisplay.tsx`, `QuizQuestionHeader.tsx`); preserve `<QuestionReportDialog />` (`<AlertTriangle />`) across Learning & all 3 CBT shells.
   - Preserve `autoScrollToExplanation` dual-mode toggle in `QuizSettingsModal` (smooth auto-scroll ON vs 1-tap floating `See Explanation ↓` pill OFF).
   - Restrict Option Strike-Through strictly to `isPenPaperExamContext()` (**BPSC / UPPSC ONLY** — NEVER SSC CGL CBT).

---

## 4. Next Session Execution Brief (`v1.0.386.3` Bridge Release)
- **Active Track:** Gen 2 Step 7 (`v1.0.387`) remains parked while shipping targeted `v1.0.386.x` bridge upgrades.
- **Parked Elevation Backlog (`v1.0.386.3`–`v1.0.386.4`, 18 remaining items from the 30-item test/solution polish list):**
  - *UI/UX:* Horizontal swipe Prev/Next on Learning & CBT (axis-locked), Desktop keyboard shortcuts (`1–4`, `N`, `P`, `M`, `C`), Test Series search + status filter (`All | Unattempted | In Progress | Completed`), Solution/Question diagram pinch-to-zoom lightbox, Bookmarked-only quick drill, Timer warning subtle banner (last 5m / 1m), Solution page jump-to-next-incorrect pill, Question palette compact legend drawer polish.
  - *Performance:* Preload `n+1` question diagram image (`new Image()`), memoized palette tiles & section tabs, IndexedDB write batching for rapid palette jumps, virtualized large `150+` question list cards.
  - *Security/Privacy:* Screen-capture privacy toggle hint on paid courses, strict CSP check on external diagrams, rate-limit cooldown feedback on rapid report/AI taps.
- **Or:** User's next custom `v1.0.386.3` concern, or resume Step 7 `v1.0.387`.

---

## 5. Starter Prompt for Next Chat (`v1.0.386.3`)
```text
Read docs/handovers/CURRENT_HANDOVER.md, docs/DECISIONS_MASTER.md, and docs/blueprint/v2.0_blueprint.md.
Baseline is verified v1.0.386.2 (Step 6B done; SQL 20261206234500 & ask-ai-tutor v86 live; Step 7 v1.0.387 remains parked for v1.0.386.x bridge polish).
Let's plan and implement v1.0.386.3 next — confirm you're synced on v1.0.386.2 and ask for my v1.0.386.3 requirements (or whether to pick from the remaining 18 test/solution elevation items or proceed to Step 7 v1.0.387).
```
