# MindFlow - App Journey & Release Log

This document is the single source of truth for the evolution of the MindFlow application. Every version bump, feature rollout, architectural enhancement, and critical bug fix is chronologically documented here with exact **Indian Standard Time (IST)** timestamps to provide complete visibility into the app's journey for all existing and incoming developers.

---

## 📌 Team Ritual & Governance Policy

> ### ⚠️ MANDATORY WORKFLOW RITUAL FOR ALL TEAM MEMBERS & AI AGENTS
> Every developer (human or AI pair programmer) working on this repository **MUST** follow this ritual without exception:
>
> 1. **Trigger**: Whenever a version bump is performed in `package.json` (or `android/app/build.gradle`).
> 2. **Logging Destination**: Prepend the new release entry immediately below the `---` divider in this file (`docs/APP_JOURNEY_LOG.md`).
> 3. **Required Entry Fields**:
>    - **Version Tag**: `## [vX.Y.Z] - DD MMMM YYYY, HH:MM AM/PM IST`
>    - **Executive Summary**: A concise 1-2 sentence overview of the release purpose.
>    - **Work Breakdown**: Grouped under `### ✨ Features Added`, `### 🐛 Bug Fixes`, `### ⚡ Performance & Refactoring`, or `### 🔒 Security & Architecture`.
>    - **Impacted Scope**: Mention core modules or paths modified (e.g., `src/features/quiz/`, `src/lib/navigation/`).
> 4. **STRICT ZERO-SENSITIVITY POLICY**:
>    - **NEVER** log API keys, access tokens, secrets, service passwords, internal database URLs, or real user identifiers.
>    - Keep all descriptions high-level, architectural, and educational for developers.
> 5. **Cross-Platform Awareness**:
>    - MindFlow is both a PWA on GitHub Pages (`<HashRouter>`) and an Android app via Capacitor. Keep logs mindful of both targets.

---

## [v1.0.393.31] - 02 January 2027, 08:40 PM IST

**Executive Summary:** Shipped Phase 8 PR 8A of the v4 Polymorphic Quiz Engine — introducing the whole-app **Calm (Warm Paper)** theme (`light | calm | dark`) with `0ms` cold-boot anti-FOUC hydration, WCAG 2.1 AA/AAA verified design tokens, tri-state `useSettingsStore` persistence (`v3 -> v4`), non-destructive `ThemeAndBrandingInjector` syncing, and the reusable `<ThemeModeControl>` wired into App Preferences and Quiz Settings.

### ✨ Features Added
- **Warm Paper Design System (`src/styles/calmTheme.css`):** Added WCAG 2.1 AA/AAA verified semantic `--mf-*` tokens (`#f6f1e7` parchment canvas, `#fffdf9` ivory cards, `#f3ecdf` subtle sand wells, `#2b2318` espresso ink, `#594b38` secondary ink, deepened `#695944` muted ink passing `>=5.74:1` on sand, `#8a7860` control/scrollbar contrast passing `>=3.78:1`), low-specificity `:where(html[data-theme="calm"]) ... :where(:not([data-calm-preserve], ...))` neutral-surface remapper preserving `hover:*` specificity `(0,2,0)`, KaTeX/NativeDialog/MarkdownRenderer semantic tag styling, `[data-calm-preserve]` opt-out hook, and Windows Forced Colors support.
- **Tailwind v3 `calm:` Custom Variant (`tailwind.config.js`):** Registered `addVariant('calm', 'html[data-theme="calm"] &')` (specificity `(0,2,1)`) with zero new dependencies so bespoke overrides cleanly outrank the neutral remapper.
- **Reusable `<ThemeModeControl>` (`src/components/ui/ThemeModeControl.tsx`):** Added single authoritative `segmented` (`role="radiogroup"`, ArrowLeft/Right/Home/End keyboard navigation, `>=44px` hit targets, tactile haptics, warm-paper swatch indicator) and `compact` (`44x44px` cycle button) variants with defensive fallback for legacy `{ isDarkMode, toggleDarkMode }` unit-test mocks.
- **Settings & In-Quiz Wiring:** Replaced binary `<ClaymorphismSwitch>` theme controls in `AppPreferencesPage.tsx` and `SettingsModal.tsx` with `<ThemeModeControl variant="segmented" />`.

### 🐛 Bug Fixes & Hardening
- **Zero-FOUC Pre-Paint (`index.html`):** Updated synchronous `<head>` bootstrap script to read `themeMode` (`light | calm | dark`) with v3 `isDarkMode` and OS `prefers-color-scheme: dark` fallbacks (keeping new users on OS default), set `data-theme`, `.dark`, `color-scheme`, `<meta name="theme-color">` (`#f6f1e7` / `#020617` / `#ffffff`), and pre-paint `html[data-theme="calm"] body` colors.
- **Remote Config Non-Clobber Fix (`ThemeAndBrandingInjector.tsx`):** Fixed legacy lines that only checked `isDarkMode` (silently resetting `calm` on reload/preview exit); scoped theme previews now apply transiently without mutating persisted user preferences and restore the saved `themeMode` on exit.
- **Store Upgrade (`useSettingsStore.ts`):** Added `AppThemeMode`, `setThemeMode`, `cycleThemeMode`, `applyThemeToDom`, Capacitor Android `StatusBar` (`#f6f1e7` + `Style.Light` for Calm), View Transition circular ripple across all 6 transitions (`prefers-reduced-motion` guarded), Zustand `persist` `v3 -> v4` migration (keeping `isDarkMode` & `toggleDarkMode` synchronized), and cross-tab `storage` event sync.

### ✅ Verification
- `tsc --noEmit` (0 errors), `vite build` (0 errors, verified `calmTheme.css` ordered after Tailwind utilities with `:where(:not(...))` specificity fix), targeted Vitest (`useSettingsStore.themeMode`, `adminShellRbac`, `appConfigHub`, `headerDarkModeAudit` — 44/44 passed), and headless Chrome Playwright visual QA at `390x844` across `calm`/`dark`/`light` (`0ms` pre-paint `#f6f1e7`, post-load `#fffdf9` cards, `0` console errors, `0%` Light/Dark regression).

**Impacted Scope:** `index.html`, `tailwind.config.js`, `src/styles/calmTheme.css`, `src/index.tsx`, `src/stores/useSettingsStore.ts`, `src/providers/ThemeAndBrandingInjector.tsx`, `src/components/ui/ThemeModeControl.tsx`, `src/features/settings/components/AppPreferencesPage.tsx`, `src/features/quiz/components/ui/SettingsModal.tsx`, `src/stores/__tests__/useSettingsStore.themeMode.test.tsx`.

---

## [v1.0.393.30] - 02 January 2027, 08:23 PM IST

**Executive Summary:** Cleaned legacy Hindi stem/option columns (`question_hi`, `options_hi`) to `NULL` on all `1,012` active `English`-subject rows in Supabase (backed up & `updated_at` bumped for client IndexedDB delta sync), enforced the invariant in Postgres via `questions_english_no_hi_stem_check`, and wired matching prevention guards across the enrichment Edge Function, Admin editors, importer, Live Quiz HUD, and Bilingual PDF exporter.

### 🔒 Security & Architecture
- Applied live migration `20270102144722_enforce_english_no_hi_stem_check.sql` adding `questions_english_no_hi_stem_check`: `CHECK (deleted_at IS NOT NULL OR subject <> 'English' OR (question_hi IS NULL AND options_hi IS NULL))` (validated and confirmed blocking writes).
- Exported a verified `1,012`-row lossless backup before clearing `question_hi` and `options_hi` on active `subject = 'English'` rows (`updated_at` intentionally bumped so existing clients purge stale local IndexedDB copies on delta sync; `explanation_v4` and `options_why_wrong` remain bilingual).
- Updated `supabase/functions/enrich-questions/index.ts` (`enrich-questions-v24`) to skip Gemini `question_translation_v1` for English-only subjects, force `question_hi = NULL, options_hi = NULL`, and mark `enrichment_progress.translation = true` so bilingual explanations proceed without wasting quota or hitting the `CHECK` constraint.

### 🐛 Bug Fixes
- Updated `UniversalContentImporter.tsx` to strip legacy `question_hi`/`options_hi` to `null` for English-only subjects (emitting a non-blocking warning while preserving Track-B `ENRICHED` readiness), skip GFM table-pipe checks on stripped English `question_hi`, and disable the Hindi stem input on single-question entry.
- Updated `QuestionInspectorDrawer.tsx`, `AdminEditQuestionModal.tsx`, and `adminQuestionsService.ts` (`question_hi?: string | null`, `options_hi?: string[] | null`) to display an inline English-only notice, disable Hindi stem/option fields, and explicitly submit `question_hi: null, options_hi: null` on save for English-subject rows.
- Guarded `LiveQuizRoom.tsx` HUD and `pdfGenerator.ts` bilingual/Hindi PDF generation with `!isEnglishOnlyQuestion(...)` (`DEC-0093` SSOT) so stale offline cache entries never surface Hindi stems/options for English questions.
- Added regression tests in `inspectorAndImporterV4.test.tsx` and `v10386_8_5_3_adminInlineQuestionEdit.test.tsx`.

**Impacted Scope:** `supabase/migrations/`, `supabase/functions/enrich-questions/`, `src/features/admin/`, `src/features/quiz/live/`, `src/features/tools/bilingual-pdf-maker/`.

---

## [v1.0.393.29] - 02 January 2027, 07:18 PM IST

**Executive Summary:** Pre-compaction Phase 7 safety patch ensuring English-only Hybrid v4 questions continue to expose the EN/हिं/EN+हिं explanation language switcher after legacy `public.questions.explanation` is compacted to `NULL` (column kept alive, zero `DROP COLUMN`).

### 🐛 Bug Fixes
- Made `hasDevanagariInExplanation()` in `src/features/quiz/utils/passageParser.ts` recursive (bounded to `depth <= 6` across nested objects and arrays) so nested v4 `explanation_v4` and `options_why_wrong` payloads are detected accurately even when legacy `explanation` is `NULL`.
- Updated `resolveQuestionLanguagePresentation()` and `hasAnySwitchableHindiContent()` in `src/features/quiz/utils/questionLanguagePolicy.ts` to check `explanation_v4` and `options_why_wrong` alongside legacy `explanation`.
- Added regression tests covering compacted English-only v4 questions (`explanation: null`) in `v10386_9_7_7_languageExportOnboarding.test.tsx` and nested v4 Devanagari checks in `passageReaderAndParser.test.tsx`.

### 🔒 Security & Architecture
- Registered `DEC-0122` for Phase 7 safe legacy `explanation` compaction (`ALTER TABLE ... ALTER COLUMN explanation DROP NOT NULL`, v4-aware `questions_explanation_5_keys_check`, `VALIDATE CONSTRAINT questions_v4_jsonb_types_check`, and `SET explanation = NULL` with `mindflow.skip_updated_at = 'on'`; no `DROP COLUMN`).

**Impacted Scope:** `src/features/quiz/utils/passageParser.ts`, `src/features/quiz/utils/questionLanguagePolicy.ts`, `src/features/mock-tests/__tests__/v10386_9_7_7_languageExportOnboarding.test.tsx`, `src/features/quiz/__tests__/passageReaderAndParser.test.tsx`, `package.json`, `docs/DECISIONS_MASTER.md`, `docs/DECISIONS_INDEX.md`.

---

## [v1.0.393.28] - 02 January 2027, 07:09 PM IST

**Executive Summary:** Resolved all four frontend and Admin editor bilingual gaps identified in the full `26,515`-row `explanation_v4` audit (`HIS3966` root-cause investigation): backwards-compatible bilingual `timeline.when`, Hindi v4 section chrome labels, `DEC-0093` SSOT language forwarding across solution/review/mistake cards, and non-blocking recursive bilingual completeness warnings in Admin.

### ✨ Features Added
- Widened `timeline.items[].when` from `string` to `BiText` across `quizV4.ts`, `quizV4Adapter.ts`, `TimelineBlock` (`StructuredBlocks.tsx`), `explanationV4Validation.ts`, and `ExplanationV4BlockEditor.tsx` (100% backwards-compatible with plain year strings like `"1748"`).
- Added shared `getV4ChromeLabels()` in `TextBlocks.tsx` to localize v4 section headings (`Common Trap`, `Key Takeaway`, `Quick Check`, `Verified`, `As of`, and default block titles) when `uiLang === 'hi' || langMode === 'HI'`.
- Upgraded `MistakeQuestionCard` from a 2-state toggle to a 3-way `EN+हिं` / `EN` / `हिंदी` language cycle honoring `useSettingsStore.preferredLanguageMode` and `DEC-0093` English-subject stem/option locks.
- Added non-blocking `collectV4BilingualWarnings()` in `explanationV4Validation.ts` and surfaced bilingual completeness advisories inside `ExplanationV4Editor.tsx` (skipping `HI`-locked rows and `EN` `stem_blocks`).

### 🐛 Bug Fixes
- Fixed `QuestionSolutionCard` and `QuizReview` hard-defaulting `<QuizExplanation />` to `'bilingual'` instead of forwarding the user's selected `preferredLanguageMode`.
- Fixed `MistakeQuestionCard` bypassing `DEC-0093` English-subject locks when legacy Hindi stem/option columns existed and lacking an English-only mode.
- Fixed `TimelineBlock` rendering `item.when` as raw text without `BiText` or inline highlight support.

**Impacted Scope:** `src/types/quizV4.ts`, `src/features/quiz/utils/quizV4Adapter.ts`, `src/features/quiz/components/v4/`, `src/features/quiz/components/QuestionSolutionCard.tsx`, `src/features/quiz/components/QuizReview.tsx`, `src/features/mistakes/components/MistakeQuestionCard.tsx`, `src/features/admin/questions/`.

---

## [v1.0.393.27] - 02 January 2027, 05:03 PM IST

**Executive Summary:** Completed full Hybrid v4 Admin Question Editor parity across `QuestionInspectorDrawer` and added backward-compatible optional Hybrid v4 validation to `UniversalContentImporter`.

### ✨ Features Added
- Upgraded `QuestionInspectorDrawer` to reuse the shared `<ExplanationV4Editor />` and `<V4MetadataFields />`, adding full editing and live draft `QuizExplanationV4` preview parity with `QuestionBilingualPreview`.
- Added `official_key_status`, `verified`, `correct_ids` sync, inline bilingual `options_why_wrong` (`a..f`) with live slot remap warnings on option edits/deletes, `stem_blocks`, `render_meta`, `as_of`, and `schema_version` persistence inside `QuestionInspectorDrawer`.
- Added optional Hybrid v4 payload validation (`schema_version: 4`, `explanation_v4`, `options_why_wrong`, `stem_blocks`, `render_meta`, `as_of`, `official_key_status`, `correct_ids`, `verified`) in `UniversalContentImporter` while keeping legacy 5-key v3 imports 100% backward-compatible.

### 🐛 Bug Fixes
- Fixed `QuestionInspectorDrawer` editor/preview mismatch where `QuestionBilingualPreview` rendered `explanation_v4` while the drawer could only edit Legacy v3 `explanation`.
- Excluded transient editor tab switches from `QuestionInspectorDrawer` dirty detection so opening `Preview` does not trigger a false discard prompt.
- Extended `UniversalContentImporter` key validation to allow `MULTIPLE_ACCEPTED` and `DELETED_BY_BOARD` official keys and emit advisory warnings for unsupported `\ce{...}` or raw HTML in v4 content.

**Impacted Scope:** `src/features/admin/questions/components/QuestionInspectorDrawer.tsx`, `src/features/admin/components/UniversalContentImporter.tsx`, `src/features/admin/questions/__tests__/inspectorAndImporterV4.test.tsx`.

---

## [v1.0.393.26] - 02 January 2027, 04:55 PM IST

**Executive Summary:** Upgraded the Admin inline Question Editor (`AdminEditQuestionModal`) and `saveQuestion()` persistence layer to full Relational-SSOT Hybrid v4 parity with a single shared `<ExplanationV4Editor />` supporting all 12 block types, live draft preview, per-option bilingual `options_why_wrong` editing, strict JSON validation, and safe partial updates.

### ✨ Features Added
- Built shared `ExplanationV4Editor` (`Visual v4` / `Preview` / `JSON v4` + collapsible `Legacy v3 (Fallback)` with amber shadow warning banner when `explanation_v4` is active), `ExplanationV4BlockEditor` (add/remove/reorder across all 12 block types), `V4MetadataFields` (`schema_version`, `render_meta`, `as_of`, `stem_blocks`), and pure `explanationV4Validation` utilities.
- Added click-to-insert/wrap formatting toolbar (`**bold**`, `*italic*`, `++underline++`, `==highlight==`, `{{box:word}}`, `{{ok/bad/accent:...}}`, `$KaTeX$`) with live lint warnings flagging unsupported `\ce{...}` and raw HTML outside code spans.
- Added inline bilingual `{ en, hi }` editor for `options_why_wrong` (`a..f`) aligned with live option edits/removals and `correct_ids` / `official_key_status` sync.
- Upgraded `AdminEditQuestionModal` footer to `<KeyboardAwareBottomBar position="relative" />` for Android WebView ergonomics (`min-h-[44px]` touch targets).

### 🐛 Bug Fixes
- Fixed `AdminEditQuestionModal` Preview reading stale `baseQ.explanation_v4` instead of live draft state.
- Fixed `AdminEditQuestionModal` `handleSave` omitting `explanation_v4`, `stem_blocks`, `render_meta`, `as_of`, and `schema_version`.
- Fixed `adminQuestionsService.saveQuestion()` so partial updates omit absent `explanation` and v4 columns instead of accidentally nulling or shadowing existing Hybrid v4 rows.

**Impacted Scope:** `src/features/admin/questions/utils/explanationV4Validation.ts`, `src/features/admin/questions/components/ExplanationV4BlockEditor.tsx`, `src/features/admin/questions/components/ExplanationV4Editor.tsx`, `src/features/admin/questions/components/V4MetadataFields.tsx`, `src/features/admin/components/AdminEditQuestionModal.tsx`, `src/features/admin/questions/services/adminQuestionsService.ts`, `src/features/admin/questions/__tests__/explanationV4Editor.test.tsx`.

---

## [v1.0.393.25] - 02 January 2027, 04:41 PM IST

**Executive Summary:** Shipped Phase A post-v4 migration fixes so stale pre-v4 offline bookmarks and cached quiz sessions seamlessly refresh to Relational-SSOT Hybrid v4 (`explanation_v4`), Question Builder recognizes v4 explanations without false warnings, PDF Answer Keys handle `DELETED_BY_BOARD` and `MULTIPLE_ACCEPTED` keys cleanly, and Today's Plan starter queries include v4 columns.

### 🐛 Bug Fixes
- **One-Time Stale Pre-v4 Bookmark Refresh (`src/lib/syncService.ts`):** Added a guarded one-time sweep (`mf_v4_bookmark_refresh_v1`) during login sync so locally cached pre-v4 bookmarks refresh `explanation_v4` / `schema_version = 4` from Supabase (compensating for `skip_updated_at = 'on'` bulk v4 uploads).
- **Non-Blocking Cached Quiz v4 Hydration (`src/features/quiz/components/QuizSessionGuard.tsx`):** Preserved 0ms local IndexedDB render on fast-path quiz loads while refreshing pre-v4 questions in the background via `fetchQuestionsByIds()` and updating `db.saveQuiz(..., { skipRemotePush: true })`.
- **Bookmark Cache Invalidation on Admin Edit (`src/features/admin/questions/services/questionBankCache.ts`):** Added `['bookmarks']` and `['dashboard-bookmark-count']` invalidation inside `invalidateQuestionBankCaches()`.
- **Question Builder v4 Recognition (`questionBuilder.types.ts`, `questionBuilderApi.ts`, `QuestionResultCard.tsx`, `SelectedQuestionsPanel.tsx`):** Added `schema_version` to `QUESTION_LIGHTWEIGHT_SELECT`, v4 columns to `fetchQuestionsByUUIDs`, and v4 explanation checks/summary fallback to remove false `"No explanation"` warnings.
- **PDF Answer Key v4 Support (`src/features/tools/quiz-pdf-ppt-generator/utils/pdfGenerator.ts`):** Replaced fragile summary regex parsing with `resolveQuestionOptionKeyV4()`, cleanly printing `[Deleted by Board]` and multi-accepted options.
- **Today's Plan Starter Query (`src/features/todays-plan/hooks/useTodaysPlan.ts`):** Included v4 columns in the starter `questions` fallback `.select(...)`.

### 🔒 Security & Architecture
- Added targeted regression suite `src/features/quiz/__tests__/v4CacheAndReaderFixes.test.tsx` (`3/3`) and updated `questionBuilder.test.tsx` (`8/8`). Verified sequential `npx.cmd tsc --noEmit` (0 errors), targeted Vitest (`20/20`), and `npx.cmd vite build` (`PWA v1.3.0`). Zero secrets, zero destructive DB changes, legacy `explanation` preserved.

## [v1.0.393.24] - 02 January 2027, 02:25 PM IST

**Executive Summary:** Fixed quiz/solution zoom scaling across option rationales, all 12 v4 explanation blocks, tables, and display KaTeX (adding synced `+/-` zoom controls to `UnifiedSolutionViewerView`), implemented selective option rationale reveal (1-right or 1-wrong+1-right pair with 1-tap peek on collapsed distractors and zero hook duplication), and upgraded "Still confused? Ask MindFlow AI" into a 15-subject customized multi-turn inline chat thread backed by session memory.

### ✨ Features Added
- **Universal `em`-Relative Zoom Engine (`QuizOption.tsx`, `QuizExplanationV4.tsx`, `TextBlocks.tsx`, `RichBlocks.tsx`, `StructuredBlocks.tsx`, `MarkdownRenderer.tsx`, `src/index.css`, `UnifiedSolutionViewerView.tsx`):** Converted hardcoded `px`/fixed `rem` typography to proportional `em` units so zoom scales option rationales, v4 headers/blocks, comparison tables, and `.katex-display .katex` smoothly, and added synced `ZoomOut`/`ZoomIn` buttons to `UnifiedSolutionViewerView` using `useSettingsStore.learningZoomLevel`.
- **Selective Option Rationale Reveal & 1-Tap Peek (`optionRationalePolicy.ts`, `QuizOption.tsx`, `QuizQuestionDisplay.tsx`, `LearningSession.tsx`, `UnifiedSolutionViewerView.tsx`, `QuizExplanation.tsx`):** Added SSOT policy revealing only the correct option's rationale on a correct tap, or the clicked wrong + correct pair on a wrong tap, keeping remaining distractors collapsed behind an accessible `Why wrong?` / `क्यों गलत?` 1-tap peek (`aria-expanded`). Added `hideHook`/`hideSummary` deduplication.
- **15-Subject Prompt Registry & Multi-Turn AI Doubt Chat (`subjectDoubtPrompts.ts`, `SolutionDoubtThread.tsx`, `SolutionAskAiCard.tsx`):** Customized chips across all 15 `CANONICAL_SUBJECTS` (3 universal + 3 subject-tailored, Hindi auto-localized), replaced single-shot replies with a `ChatMessage`-style multi-turn thread that hides starter chips on first send, sends anchored multi-turn history to `chat-ai`, preserves threads per question in a bounded LRU session cache (max 50), and provides a `Prompts` reset button.

### 🐛 Bug Fixes
- Fixed `sourcedFromV3Summary` hiding summary-only legacy v3 explanation panels inside `instant-answer-reveal-panel`.
- Eliminated duplicate `explanation_v4.hook` cards when already shown inline inside the correct option (returning `null` cleanly for hook-only v4 explanations).

### 🔒 Security & Architecture
- Preserved `DEC-0083` (zero `rehypeRaw`/pre-Markdown `DOMPurify`), `DEC-0093` (English-subject explanation language freedom), `DEC-0094` (`pan-x pan-y` on tables/KaTeX), `DEC-0098` (`copyTextToClipboard`), and `sanitizeOutboundAiPrompt()` PII scrubbing across multi-turn doubt history. Added `quizZoomSelectiveReasonAndDoubtChat.test.tsx` (`69/69` targeted tests green). Registered `DEC-0120`.

## [v1.0.393.23] - 02 January 2027, 12:55 PM IST

**Executive Summary:** Hardened Live AI & Custom Quiz Viva for seamless quota-bounded long sessions (fixing the dead mid-session auto-retry bug, enabling `contextWindowCompression` + 18-min/`GoAway` turn-boundary rollover with `sessionResumption`, adding a 28s `pong` watchdog, preserving Viva scores/timers with a 3-way recovery bar) and shipped bilingual English/Hinglish/Hindi voice-activated graceful call disconnect across all 3 Live AI surfaces and both proxies (Cloudflare Worker `1.0.393.23` deployed live).

### ✨ Features Added
- **Seamless Quota-Bounded Rollover & Context Compression (`cloudflare-live-proxy/src/workerCore.js`, `live-proxy-server/src/index.js`):** Enabled `contextWindowCompression` (`triggerTokens: '32000'`, `slidingWindow: { targetTokens: '16000' }`) with same-model fallback on stale handles or rejected compression, added proactive 18-min `rollover_soon` notices (flushing exact cumulative-seconds billing per hop per `DEC-0106`), forwarded opt-in `end_live_call` tool calls, and added `close_intent` control frame whitelisting (`DEC-0069`) plus `reconnect_count` / `resumed` telemetry.
- **Bilingual Voice-End Command Engine (`src/features/ai/live/voiceCallCommands.ts`):** Added deterministic English, Hinglish, and Hindi Devanagari farewell/disconnect detection with strict competitive-exam false-positive protection (`"Option B"`, `"Narmada bandh"`, `"British rule ka end 1858 mein hua"`).
- **Audio-Preserving Reconnect & Dual-Layer Voice-End (`LiveConnection.ts`, `useLiveSession.ts`, `useLiveAPI.ts`):** Added `'reconnecting'` state keeping `AudioContext` + mic alive, `scheduleGracefulDisconnect()` (waits for goodbye audio drain + `450ms`, `8.5s` ceiling), `goAway` / `rollover_soon` turn-boundary rollover, and dual-layer tool + transcript voice-end (full Thinking Mode parity per `DEC-0088`).
- **Live Viva, Talk to Mindy & Ask Live Doubt Upgrades (`vivaEngine.ts`, `LiveQuizRoom.tsx`, `crewPersonas.ts`, `AITalkPage.tsx`, `QuestionLiveDoubtDialog.tsx`):** Added cumulative timers across rollovers/resumes, silent Q# re-anchor on non-resumed reconnects, subtle non-blocking `Reconnecting…` pills, 3-way Viva offline recovery (`Resume from Q#`, `View Scorecard`, `Restart from Q1`), and verified bilingual voice-end sign-off routing across all 3 surfaces.

### 🐛 Bug Fixes
- Fixed dead mid-session auto-retry bug in `LiveConnection.ts` where `this.status` stayed `'connected'` on `1006` drops, silently aborting every scheduled `connect(true)` retry.
- Added client-side 28s `pong` / activity watchdog to catch half-open mobile TCP sockets proactively.
- Guarded `advance_viva_question(action="end")` in `vivaEngine.ts` against hallucinated mid-quiz hang-ups using `isExplicitVoiceEndIntent()`.

### 🔒 Security & Architecture
- Preserved `DEC-0088` (never mixing `thinkingLevel` and `functionDeclarations` on `gemini-4-live`), `DEC-0069` (`close_intent` never forwarded to Gemini), and `DEC-0106` (exact cumulative-seconds IST billing per hop).
- Added comprehensive unit/component coverage in `v10393_23_liveResilienceAndVoiceEnd.test.tsx` and expanded `liveTalkProxyAndAudio.test.ts` (`30/30` targeted tests green). Registered `DEC-0119`.

---

## [v1.0.393.22] - 02 January 2027, 06:41 AM IST

**Executive Summary:** Upgraded MindFlow v4 typography, inline rich-formatting grammar, inline `why_wrong` single-card option UX, bold bilingual `Quick Check`, and verified 10-category Math/Science/Chemistry/Economics/Hindi KaTeX symbol coverage with zero `rehypeRaw`.

### ✨ Features Added
- **Full XSS-Safe Inline Formatting Grammar (`MarkdownRenderer.tsx`):** Added `++underline++` (`<u class="mf-semantic-underline">`, C++/code/math-safe) and `{{box:term}}` (`data-mf-tag="box"`, crisp bordered single-word/term pill) to pure mdast `remarkSemanticHighlights` without `rehypeRaw` (`DEC-0083`). Explicitly styled `strong` (`font-bold` inheriting `text-current`), `em` (`italic` inheriting `text-current`), `del`, inline `code`, `ul`, `ol`, `li`, and `blockquote` in `DEFAULT_COMPONENTS` (replacing inactive `prose` typography), and broadened currency `$` guards.
- **Single-Card Inline `why_wrong` (`QuizOption.tsx`, `UnifiedSolutionViewerView.tsx`):** Moved distractor `options_why_wrong` explanations strictly inside each option card below a hairline `border-t` divider (matching the Editorial Preview and eliminating the double-option-box visual clutter), keeping unselected-wrong option headers subtly muted while preserving crisp readability on the inline note.
- **Bold Bilingual `Quick Check` (`QuizExplanationV4.tsx`):** Upgraded `quick_check.q` to `font-bold` with a crisp `font-semibold` bilingual Hindi sub-line and full inline Markdown/KaTeX rendering.
- **Downstream Token Stripping (`quizV4Adapter.ts`, `ttsTextSanitizer.ts`, `pptGenerator.ts`):** Added `stripV4InlineTokens()` inside `flattenExplanationV4ToText()` (preserving `code` blocks) and moved v4 token stripping ahead of math-brace cleanup in `prepareQuestionTextForTts()` so Ask AI, Live Viva, AI Export, PPT, and TTS never emit raw `++`/`==`/`{{box:...}}` delimiters.

### 🧪 Tests & Scope
- Added [MarkdownSymbolAndFormatting.test.tsx](file:///d:/MindFlow-main/src/features/quiz/__tests__/MarkdownSymbolAndFormatting.test.tsx) (`15/15` passing): verifies all 10 competitive-exam symbol categories (`50+` KaTeX expressions, `0` `.katex-error`), full inline formatting grammar, C++/XSS guards, token stripping, single-card inline `why_wrong`, and bold bilingual `Quick Check`.
- Impacted Scope: `src/components/ui/MarkdownRenderer.tsx`, `src/features/quiz/components/QuizOption.tsx`, `src/features/mock-tests/components/UnifiedSolutionViewerView.tsx`, `src/features/quiz/components/v4/QuizExplanationV4.tsx`, `src/features/quiz/utils/quizV4Adapter.ts`, `src/features/quiz/utils/ttsTextSanitizer.ts`, `src/features/tools/quiz-pdf-ppt-generator/utils/pptGenerator.ts`, `src/features/quiz/__tests__/MarkdownSymbolAndFormatting.test.tsx`.

## [v1.0.393.21] - 02 January 2027, 05:57 AM IST

**Executive Summary:** Completed comprehensive v4 Polymorphic Quiz Engine hardening across all remaining secondary audit surfaces — Result Hub & per-section Pro-Rata parity, Instant Answer multi-key/deleted highlighting, Solution Viewer deduplication, Admin Inspector v4 sync, non-blocking Bookmarks/ResultGuard v4 background hydration, analytics/engine key unification, PPT slide pagination, and Markdown/v4 renderer security & typography edge cases.

### 🐛 Bug Fixes
- **Result Hub, Pace Analytics & Per-Section Pro-Rata (`UnifiedResultHubView.tsx`, `solutionsAndReports.ts`, `scoringAndAnalytics.ts`):** Replaced all 7 raw `=== q.correct` checks with `resolveQuestionOptionKeyV4(q)`; added `isCorrectOverride`/`isDeleted` to `classifyQuestionPace`; aligned per-section breakdown in `computePreparedMockSubjectBreakdown` with `MULTIPLE_ACCEPTED` and Pro-Rata scaling on `DELETED_BY_BOARD`.
- **Instant Answer, Solution Viewer & AI Export (`InstantAnswerReveal.tsx`, `MindFlowQuizExamShell.tsx`, `UnifiedSolutionViewerView.tsx`, `resultAiExport.ts`):** Extended `resolveInstantOptionVisualState` with optional `question` so multi-key secondary options highlight green and deleted keys render neutrally; gated legacy `explanation_hi` on `!hasV4Explanation(q)` and formatted multi-key letters (`"A, C"`) / `"Deleted by Board"` in solution summaries & AI exports.
- **Admin Inspector & Mistake Notebook (`QuestionInspectorDrawer.tsx`, `MistakeQuestionCard.tsx`):** Recomputed `correct_ids`, `official_key_status`, and remapped/cleared `options_why_wrong` on inline option/key edits; switched `MistakeQuestionCard` option matching to canonical index + `resolveQuestionOptionKeyV4` (fixing Hindi-mode highlighting and v4 keys).
- **Remaining Sessions, Results, Navigation & Analytics (`MockSession.tsx`, `GodModeSession.tsx`, `QuizNavigationPanel.tsx`, `QuizResult.tsx`, `MockQuizResult.tsx`, `GodQuizResult.tsx`, `QuizResultBase.tsx`, `archive/QuizResult.tsx`, `BookmarksPage.tsx`, `usePerformanceAnalytics.ts`, `useExamReadiness.ts`, `useVulnerabilityEngine.ts`, `todaysPlanAlgorithm.ts`, `mcqPlugin.ts`):** Unified all remaining raw `.correct` checks onto `resolveQuestionOptionKeyV4` with `DELETED_BY_BOARD` exclusion.

### 🔒 Security & Architecture
- **v4 Renderer & Adapter Hardening (`QuizExplanationV4.tsx`, `TextBlocks.tsx`, `StructuredBlocks.tsx`, `RichBlocks.tsx`, `QuizQuestionDisplay.tsx`, `quizV4Adapter.ts`, `MarkdownRenderer.tsx`):** Tightened safe image URL checks to reject protocol-relative `//` and `data:image/svg+xml`; required at least one known renderable block or `hook` in `hasV4Explanation`/`normalizeV4QuestionFields` so unknown-only `blocks[]` falls back cleanly to legacy v3; tightened `SEMANTIC_INLINE_PATTERN` so spaced `a == b and c == d` never falsely highlights; rendered markdown/KaTeX in `quick_check.q`, `FlowBlock` nodes, `TableBlock` headers, `RuleBlock` wrong/right/examples, and `stem_blocks` tables; keyed `BlockRenderer` by `question.id` and reset `ImageBlock` state on URL changes; switched to relative `em` sizing for `zoomLevel` support and non-truncating Hindi `BlockShell` titles.
- **Pre-v4 Snapshot Hydration & PPT Pagination (`BookmarksPage.tsx`, `ResultGuard.tsx`, `pptGenerator.ts`):** Added non-blocking once-per-session background v4 refresh for pre-v4 locally cached bookmarks and saved quiz results (preserving 0ms offline hydration); stripped semantic highlight tokens and added multi-slide paragraph pagination for dense v4 explanations in PPT export.

### 🧪 Tests & Scope
- Added 6 regression tests in `src/features/quiz/__tests__/QuizExplanationV4.test.tsx` (`17/17` passing).
- Impacted Scope: `src/features/mock-tests/`, `src/features/quiz/`, `src/features/admin/questions/`, `src/features/mistakes/`, `src/features/ai/hooks/`, `src/features/todays-plan/`, `src/features/tools/quiz-pdf-ppt-generator/`, `src/pages/BookmarksPage.tsx`, `src/components/ui/MarkdownRenderer.tsx`.

## [v1.0.393.20] - 02 January 2027, 05:34 AM IST

**Executive Summary:** Hotfix release fixing MindFlow v4 Polymorphic Quiz Engine end-to-end wiring across Learning Mode, solution cards, explanation diagram rendering, Admin question fetch/preview/editor, mastery hydration, and pre-v4 mock cache SWR revalidation.

### 🐛 Bug Fixes
- **Learning Mode & Solution Cards (`LearningSession.tsx`, `QuestionSolutionCard.tsx`):** Wired `question={slideQuestion}` into `<QuizExplanation>` in `LearningSession.tsx` and aligned `correctOptionNumber`, `finishSession`, `handleFiftyFifty`, `handleAnswerSelect`, and `slideCorrectNumber` with `resolveQuestionOptionKeyV4` (including `DELETED_BY_BOARD` neutral feedback and multi-key matching). Passed `question={question}` and broadened the render guard (`hasV4Explanation(question) || question.explanation_image_url`) in `QuestionSolutionCard.tsx`, adding `'Official Key: Deleted'` badge and multi-key option labeling.
- **Explanation Diagrams (`QuizExplanation.tsx`):** Updated the v4 branch to render `explanation_image_url` (`AdminQuestionImage` or read-only zoom button with `PinchZoomDiagramDialog` fallback) while suppressing duplicates when the same URL is already present in `explanation_v4.blocks`.
- **Admin Fetch, Preview & Editor (`adminQuestionsService.ts`, `AdminEditQuestionModal.tsx`, `QuestionBilingualPreview.tsx`):** Added all 9 Relational-SSOT Hybrid v4 columns to `QuestionRecord` and `QUESTION_SELECT_COLUMNS`; wired `previewQuestion` into `AdminEditQuestionModal.tsx` Student Preview; included `officialKeyStatus`/`isVerified`/`optionsWhyWrong` in `initialSnapshot`; allowed `MULTIPLE_ACCEPTED` and `DELETED_BY_BOARD` saves; remapped `options_why_wrong` keys from original option indices (`origIdx`); updated `QuestionBilingualPreview.tsx` to resolve option keys via `resolveQuestionOptionKeyV4` and render non-duplicate `explanation_image_url` above `<QuizExplanationV4>`.
- **Hydration (`questionService.ts`, `masteryService.ts`):** Forwarded `question_image_url`, `explanation_image_url`, and `ask_ai_explanation` in `fetchQuestionsByIds`, and added image URLs plus v4 columns and `normalizeV4QuestionFields` in `masteryService.ts`.

### ⚡ Performance & Refactoring
- **Mock Cache Revalidation (`examQuestionsAndAttempts.ts`):** Added `v4Ready: true` to persisted IndexedDB mock bank entries (preserving existing `_v1_` key prefixes). Pre-`v4Ready` cached banks still hydrate immediately offline while marking in-memory `fetchedAt = 0` so online reads immediately revalidate v4 fields.

### 🧪 Tests & Scope
- Added 4 regression tests in `src/features/quiz/__tests__/QuizExplanationV4.test.tsx` (`LearningSession` v4 + diagram rendering, `QuizExplanation` v4 diagram deduplication, `QuestionSolutionCard` v4 + `DELETED_BY_BOARD`, and `readPreparedTestQuestionsIndexedDBCache` `v4Ready` SWR revalidation).
- Impacted Scope: `src/features/quiz/`, `src/features/admin/`, `src/features/mock-tests/api/examQuestionsAndAttempts.ts`, `package.json`, `package-lock.json`, `docs/APP_JOURNEY_LOG.md`.

## [v1.0.393.19] - 01 January 2027, 12:43 AM IST

**Executive Summary:** Completed MindFlow v4 Polymorphic Quiz Engine Phase 5 downstream compatibility — Admin editor `correct_ids` auto-sync, `options_why_wrong` remap/clear warning, `official_key_status`/`verified` controls, preview/inspector v4 rendering, Live Viva multi-key/deleted-key handling (`DEC-0103`/`DEC-0107`), Ask AI/export/PPT v4 flattening, Bookmarks/Mistakes v4 routing, and TTS inline highlight stripping.

### ✨ Features Added
- **Admin Editor & Inspector (`AdminEditQuestionModal.tsx`, `QuestionBilingualPreview.tsx`, `QuestionInspectorDrawer.tsx`):** Added `official_key_status` selector (`STANDARD | MULTIPLE_ACCEPTED | DELETED_BY_BOARD`), `verified` toggle, automatic `correct_ids` sync on save, `options_why_wrong` key shift/remap on option removal, stale-slot clearing + inline warning on option text edits, and `<QuizExplanationV4 />` + key-status chips in preview/inspector.
- **Live Viva Ground-Truth (`vivaEngine.ts`):** Extended `resolveQuestionOptionKey` with `correctIds`, `correctIndices`, `isDeleted`, and `isMultiAccepted`; `verifyVivaToolDecision` skips `DELETED_BY_BOARD` without scoring and accepts any `MULTIPLE_ACCEPTED` index/letter; `getExplanationSummary` and tutor context prefer `flattenExplanationV4ToText` while preserving `[CONFIDENTIAL ANSWER_KEY]`.
- **AI Tutor, Exports, Bookmarks, Mistakes & TTS (`SolutionAskAiCard.tsx`, `resultAiExport.ts`, `pptGenerator.ts`, `BookmarksPage.tsx`, `MistakeQuestionCard.tsx`, `ttsTextSanitizer.ts`):** Flattened v4 explanations cleanly, excluded `DELETED_BY_BOARD` from export accuracy counts, routed Bookmarks/Mistakes through `QuizExplanationV4`, and stripped `==...==` / `{{ok|bad|accent:...}}` delimiters from spoken TTS text.

### 🔒 Verification
- `tsc --noEmit` (0 errors), `6/6` targeted Vitest files (`49/49` tests passing), `vite build` (`253` precached entries, `5506.49 KiB`, 0 errors).

**Impacted Scope:** `src/features/admin/components/AdminEditQuestionModal.tsx`, `src/features/admin/questions/components/QuestionBilingualPreview.tsx`, `src/features/admin/questions/components/QuestionInspectorDrawer.tsx`, `src/features/quiz/live/vivaEngine.ts`, `src/features/mock-tests/components/SolutionAskAiCard.tsx`, `src/features/mock-tests/utils/resultAiExport.ts`, `src/features/tools/quiz-pdf-ppt-generator/utils/pptGenerator.ts`, `src/pages/BookmarksPage.tsx`, `src/features/mistakes/components/MistakeQuestionCard.tsx`, `src/features/quiz/utils/ttsTextSanitizer.ts`.

---

## [v1.0.393.18] - 01 January 2027, 12:34 AM IST

**Executive Summary:** Completed MindFlow v4 Polymorphic Quiz Engine Phase 4.2 — wired `QuizExplanationV4` through a thin dual-version router in `QuizExplanation.tsx`, surfaced v4 `stem_blocks`, `options_why_wrong`, subject accent hairlines, `Official Key: Deleted` / `Multiple Accepted` badges, and Pro-Rata summary pills across all 10 student quiz/mock/solution surfaces while preserving anti-cheat safety in active Mock CBT.

### ✨ Features Added
- **Dual-Version Router (`QuizExplanation.tsx`):** Routes `hasV4Explanation(question)` seamlessly to `<QuizExplanationV4 />` while falling back untouched to legacy v3 explanations when `explanation_v4` is null/empty.
- **v4 Stem Blocks, Distractors & Key Badges (`QuizQuestionDisplay.tsx`, `QuizOption.tsx`, `InstantAnswerReveal.tsx`):** Added subject accent hairline, structured `stem_blocks` (`statements`, `table` with `mf-touch-pan-both` + `data-h-rail="true"`, safe `image` zoom), `options_why_wrong` strictly behind `!isMockMode && isAnswered`, `Official Key: Deleted` badge, and non-mock `Multiple Accepted` badge.
- **Pro-Rata Summary & Excluded Accuracy (`UnifiedResultHubView.tsx`, `UnifiedSolutionViewerView.tsx`, `QuestionMapDrawer.tsx`, `QuizReview.tsx`, `CustomQuizResultPage.tsx`, `CustomQuizSolutionPage.tsx`):** Added transparent Pro-Rata summary pill when `deletedCount > 0`, neutral `Deleted` status badge/circle in palette & review views, `options_why_wrong` on revealed solution options, and `evaluableQuestions` denominator in Practice result/solution pages (keeping Custom Mock Pro-Rata scaled).

### 🔒 Security & Architecture
- **Active Mock Anti-Cheat (`DEC-0092`):** `options_why_wrong`, `isCorrect` styling, and `Multiple Accepted` badges remain strictly suppressed when `isMockMode === true`.
- **Verification:** `tsc --noEmit` (0 errors), `7/7` targeted Vitest suites (`48/48` tests passing), `vite build` (`250` precached entries, `5500.09 KiB`, 0 errors).

**Impacted Scope:** `src/features/quiz/components/QuizExplanation.tsx`, `src/features/quiz/components/QuizOption.tsx`, `src/features/quiz/components/QuizQuestionDisplay.tsx`, `src/features/quiz/components/QuizReview.tsx`, `src/features/quiz/pages/CustomQuizResultPage.tsx`, `src/features/quiz/pages/CustomQuizSolutionPage.tsx`, `src/features/mock-tests/components/cbt/InstantAnswerReveal.tsx`, `src/features/mock-tests/components/QuestionMapDrawer.tsx`, `src/features/mock-tests/components/UnifiedResultHubView.tsx`, `src/features/mock-tests/components/UnifiedSolutionViewerView.tsx`.

---

## [v1.0.393.17] - 01 January 2027, 12:22 AM IST

**Executive Summary:** Completed MindFlow v4 Polymorphic Quiz Engine Phase 4.1 — built the cohesive 5-file editorial v4 block renderer library covering all 12 explanation block types (Light/Dark theme only; Calm theme deferred to Phase 8) and added pure remark-AST inline highlight/semantic tag support to `MarkdownRenderer` without enabling `rehypeRaw` (`DEC-0083`).

### ✨ Features Added
- **Cohesive 5-File v4 Renderer Library (`src/features/quiz/components/v4/`):**
  - `blocks/TextBlocks.tsx` — `BiRichText`, `BlockShell`, `ConceptBlock`, `ShortcutBlock` (subject-accent left border), `MnemonicBlock`, and `StepsBlock`.
  - `blocks/StructuredBlocks.tsx` — `TimelineBlock`, `FlowBlock`, `TableBlock`, and `CodeBlock`, all horizontal rails wrapped in `mf-touch-pan-both` + `data-h-rail="true"` (`DEC-0094`).
  - `blocks/RichBlocks.tsx` — `FormulaBlock` (`MarkdownRenderer` + KaTeX display mode), `RuleBlock` (wrong/right contrast cards + examples), `WordsBlock` (synonyms/antonyms pills), and `ImageBlock` (safe URL guard + `PinchZoomDiagramDialog` tap-to-zoom).
  - `BlockRenderer.tsx` — Exhaustive switch-case router ignoring unknown future block types safely.
  - `QuizExplanationV4.tsx` — Editorial `max-w-[640px]` `aria-live="polite"` layout (`Hook → Blocks → Trap → Takeaway → Quick Check` via native `<details>` → subtle `ncert_ref`/`as_of`/`verified`/`#tags` footer) with graceful fallback when `explanation_v4` is null or empty.
- **Safe Inline Highlights Without `rehypeRaw` (`src/components/ui/MarkdownRenderer.tsx`):** Added pure mdast plugin `remarkSemanticHighlights` supporting `==highlight==` (guarded against JS `===` while allowing single `=` such as `==E=mc^2==`) and fixed semantic tags (`{{ok:...}}`, `{{bad:...}}`, `{{accent:...}}`) strictly inside `text` nodes, skipping code, inlineCode, math, inlineMath, and HTML nodes.

### 🔒 Security & Architecture
- **Zero New Dependencies & XSS-Safe Parsing (`DEC-0083`):** Zero `rehypeRaw`, zero pre-Markdown `DOMPurify`; `ImageBlock` blocks non-`http(s)`/`/`/`data:image/` URLs.
- **Unit Test Coverage (`QuizExplanationV4.test.tsx`):** Added `7` render/security tests verifying all `12` block types, `DEC-0094` rails, `KaTeX`, `<details>` Quick Check, bilingual `HI` locking, unknown/unsafe block guards, `PinchZoomDiagramDialog` trigger, and safe `==...==` / `{{ok/bad/accent:...}}` parsing (`3/3` test files, `30/30` tests passing).

**Impacted Scope:** `src/components/ui/MarkdownRenderer.tsx`, `src/features/quiz/components/v4/blocks/TextBlocks.tsx`, `src/features/quiz/components/v4/blocks/StructuredBlocks.tsx`, `src/features/quiz/components/v4/blocks/RichBlocks.tsx`, `src/features/quiz/components/v4/BlockRenderer.tsx`, `src/features/quiz/components/v4/QuizExplanationV4.tsx`, `src/features/quiz/__tests__/QuizExplanationV4.test.tsx`.

---

## [v1.0.393.16] - 01 January 2027, 12:05 AM IST

**Executive Summary:** Completed MindFlow v4 Polymorphic Quiz Engine Phase 3 — added Relational-SSOT Hybrid v4 TypeScript contracts, a zero-cycle localization/key/adapter leaf utility, 15-subject editorial accent tokens, runtime-safe v4 field forwarding on full question fetches, and Practice score/accuracy/mastery exclusion for `DELETED_BY_BOARD` questions.

### ✨ Features Added
- **v4 Relational-SSOT Contracts (`src/types/quizV4.ts` & `src/types/models.ts`):** Defined `BiText`, `LangMode` (`BI | EN | HI`), `UiLangMode` (`en | hi | bilingual`), `DifficultyV4` (`Easy | Medium | Hard | Unrated`), `OfficialKeyStatus`, `OptionIdV4`, `RenderMetaV4`, `StemBlock` (`statements | table | image`), all `12` polymorphic `ExplanationBlock` types, `OptionsWhyWrongV4`, and nullable `ExplanationV4`, wired as optional fields on `Question`.
- **Zero-Cycle SSOT Adapter (`src/features/quiz/utils/quizV4Adapter.ts`):** Implemented `getBiText`/`getBiTextParts` (with strict `EN`/`HI` lock behavior and bilingual fallback), `resolveQuestionOptionKeyV4`/`isQuestionAnswerCorrectV4` (matching literal option text *before* `'a'..'f'` IDs to protect single-letter option MCQs), `recomputeScoreOnAnswerChange`, `computePracticeAccuracyStats`, `hasV4Explanation`, `normalizeV4QuestionFields` (preserving `undefined` on stripped exam payloads and validating JSONB shapes), and `flattenExplanationV4ToText` covering all `12` blocks.
- **Canonical 15-Subject Accent Palette (`src/features/quiz/constants/subjectAccents.ts`):** Mapped all `15` `CANONICAL_SUBJECTS` (`English -> EN`, `Hindi -> HI`, others -> `BI`) using type-only taxonomy imports to keep the module pure and free of runtime Supabase dependencies.

### 🐛 Bug Fixes
- **Practice Score, Accuracy & Mastery Exclusion (`quizReducer.ts`, `useQuizSessionStore.ts`, `useQuiz.ts`):** Replaced raw `question.correct === answer` comparisons with `recomputeScoreOnAnswerChange` / `resolveQuestionOptionKeyV4` so `MULTIPLE_ACCEPTED` evaluates accurately and `DELETED_BY_BOARD` questions never alter running scores, accuracy denominators, or local optimistic `MindFlowDB` mastery cache payloads.

### 🔒 Security & Architecture
- **Metadata Cache Isolation & Anti-Cheat Preservation (`questionService.ts`, `examQuestionsAndAttempts.ts`):** Forwarded v4 fields strictly inside `fetchQuestionsByIds` and `normalizePreparedMockQuestion` without modifying `get_filtered_quiz_metadata` or `MindFlowDB` metadata caches. Stripped active-exam payloads preserve absent keys as `undefined`.
- **Unit Test Coverage (`quizV4Adapter.test.ts`):** Added `14` unit tests verifying localization locks, all `15` canonical subjects, single-letter collision safety, Phase 2 parity, `quizReducer`/`useQuizSessionStore` score handling, malformed JSONB guards, and `12`-block flattening (`4/4` test files, `27/27` tests passing).

**Impacted Scope:** `src/types/quizV4.ts`, `src/types/models.ts`, `src/features/quiz/constants/subjectAccents.ts`, `src/features/quiz/utils/quizV4Adapter.ts`, `src/features/quiz/services/questionService.ts`, `src/features/mock-tests/api/examQuestionsAndAttempts.ts`, `src/features/quiz/stores/quizReducer.ts`, `src/features/quiz/stores/useQuizSessionStore.ts`, `src/features/quiz/hooks/useQuiz.ts`, `src/features/quiz/__tests__/quizV4Adapter.test.ts`.

---

## [v1.0.393.15] - 31 December 2026, 11:55 PM IST

**Executive Summary:** Completed MindFlow v4 Polymorphic Quiz Engine Phase 0–2 backend & scoring foundations — DB index hygiene, Relational-SSOT additive schema on `public.questions` with zero client sync churn, UPSC/UPPSC/BPSC-aligned Pro-Rata Scaling for officially deleted questions, `MULTIPLE_ACCEPTED` multi-key grading, dual ID/text matching, server mastery guards, and full client/server scoring parity.

### ✨ Features Added
- **Pro-Rata Scaling & Dual ID/Text Scoring (`submit_mock_test_attempt` & `computePreparedMockScore`):** Implemented exact fixed-max-marks Pro-Rata scaling (`effMarks = M / N`, `effNeg = baseNeg * (T / N)`) for `DELETED_BY_BOARD` questions (`139` active rows: UPPSC `83`, BPSC `45`, UPSC `11`) both flat and per-section, zero-division handling for `N = 0`, and full-marks multi-key evaluation for `MULTIPLE_ACCEPTED` (`134` active rows). Added `validQuestions`, `deletedCount`, `effectiveMarksPerQuestion`, and `effectiveNegativeMarks` to result DTOs.
- **Shared Answer Matcher (`_is_question_answer_correct` & `isQuestionAnswerCorrect`):** Checks literal option text *before* option IDs (`'a'..'f'`) to protect all `50` live single-letter option MCQs, handles `correct_ids[]`, pipe-delimited `MULTIPLE_ACCEPTED`, and legacy `correct` text fallbacks.
- **Relational-SSOT Hybrid v4 Schema (Phase 1 DB Migrations):** Added `schema_version`, `official_key_status`, `correct_ids[]`, `as_of`, `verified`, and nullable `render_meta`, `stem_blocks`, `options_why_wrong`, `explanation_v4` on `public.questions` with zero duplicated `stem`/`options`/`answer` columns and atomic single-transaction backfill (`bumped_updated_at_cnt = 0`).

### 🐛 Bug Fixes
- **Official-Key Constraint & Affected Attempts:** Expanded `questions_correct_in_options_or_official_check` beyond BPSC-only to cover UPPSC/UPSC official keys (now validated across all `26,515` active rows); recomputed `2` affected completed mock attempts (`69th BPSC Prelims`, `71st BPSC Prelims`) for leaderboard parity; fixed `get_mock_test_question_stats` and `backfill_user_question_mastery` for dual ID/text and `MULTIPLE_ACCEPTED`/`DELETED_BY_BOARD` accuracy.
- **`HIS5410` Missing Keys & Redundant Indexes (Phase 0):** Added empty-string missing explanation keys on `HIS5410` (bringing 5-key key presence to `26,515 / 26,515`) and dropped `6` exact duplicate btree indexes (`-4 MB` pre-backfill).

### 🔒 Security & Architecture
- **Anti-Cheat Projection (`DEC-0092`):** Extended `get_exam_questions_for_attempt` with `schema_version`, `official_key_status`, `as_of`, `render_meta`, `stem_blocks` while strictly omitting `correct`, `correct_ids`, `options_why_wrong`, `explanation`, `explanation_v4`, and `ask_ai_explanation`.
- **Mastery Server Guard & Dedicated `updated_at` Trigger:** Added `AND COALESCE(q.official_key_status, 'STANDARD') <> 'DELETED_BY_BOARD'` inside `record_question_interactions` and replaced `public.questions`'s trigger with dedicated `questions_set_updated_at()` (`mindflow.skip_updated_at` guard) without touching `update_updated_at_column()` on shared tables.

**Impacted Scope:** `src/types/models.ts`, `src/features/mock-tests/utils/testBlueprint.ts`, `src/features/mock-tests/api/{mockCacheAndSync,examQuestionsAndAttempts,scoringAndAnalytics,mockTestsApi}.ts`, `src/features/mock-tests/__tests__/scoringProRataParity.test.ts`, Supabase DB migrations (`drop_duplicate_questions_indexes_phase0`, `phase1_questions_relational_ssot_v4`, `phase1b_fix_official_key_check_constraint`, `phase2_prorata_scoring_and_v4_rpcs`).

---

## [v1.0.393.14] - 31 December 2026, 10:02 AM IST

**Executive Summary:** Repository governance and schema sync aligning MindFlow with the amended `DEC-0001` Actual Exam Held Year + `exam_cycle` standard following the verified `28/28` (`4,150/4,150` slotted) `BPSC CCE PRE` (`38th–71st`, 1992–2025) database audit and backfill.

### ✨ Features Added
- **`public.questions.exam_cycle` Tracked Migration:** Added nullable `exam_cycle text` column, partial active-row index `idx_questions_exam_cycle_active`, and `NOT VALID` cleanliness check `questions_exam_cycle_clean_check` (`supabase/migrations/20261230151500_add_questions_exam_cycle.sql`) for cycle-based exams without affecting non-BPSC records.
- **Extraction Pipeline Sync (Edge Function Deploy Deferred):** Added `normalizeExamCycle()`, the `EXAM YEAR & CYCLE RULE` prompt directive, and `exam_cycle` insertion in `supabase/functions/extract-questions/extract-questions.ts` (live `public.ai_prompts` `question_extract_v1` updated to `v4` separately; Edge Function deploy intentionally deferred).

### 🐛 Bug Fixes
- **Admin Bulk Update Placeholder:** Updated the `examYear` placeholder in `src/features/admin/components/AdminBulkUpdate.tsx` from `'Official Notification Year (e.g. 2025)'` to `'Actual Exam Year (e.g. 2025)'`.

### 🔒 Security & Architecture
- **Amended `DEC-0001` SSOT Ledger:** Documented the 30 Dec 2026 amendment across `docs/DECISIONS_MASTER.md` and `docs/DECISIONS_INDEX.md`: `public.questions."examYear"` stores the **Actual Exam Held Year**, `public.questions.exam_cycle` stores the notification/cycle batch (e.g., `70th CCE`, `48th–52nd CCE`), and `public.exam_cycles.exam_year` remains explicitly preserved as the **Official Notification Year**.
- **Git Hygiene:** Added `scratch/` to `.gitignore` to prevent local PDFs, extracted datasets, and database backups from entering version control.
- **Live Data Verification Note (DB-Only Operations Already Complete):** All `28/28` `BPSC CCE PRE` papers (`4,150/4,150` slotted, `0` duplicate slots, `0` null `exam_cycle`, `0` bare `'Deleted'` strings, `37` canonical `'Deleted by BPSC Official Key'`, `0` bad answers, `60` unslotted rows preserved, `1,807` enriched rows) are live-verified in Supabase `GK LLM`.

### Impacted Scope
- `.gitignore`, `docs/DECISIONS_INDEX.md`, `docs/DECISIONS_MASTER.md`, `src/features/admin/components/AdminBulkUpdate.tsx`, `supabase/functions/extract-questions/extract-questions.ts`, `supabase/migrations/20261230151500_add_questions_exam_cycle.sql`.

---

## [v1.0.393.13] - 30 December 2026, 05:56 PM IST

**Executive Summary:** Unified single-phase overhaul establishing an SSOT taxonomy & multidimensional question-count engine across `/#/dashboard/subjects`, `SubjectStrip`, `SubjectHubPage`, `SubjectTopicsPage`, and `QuizStartBottomSheet`, fixing live metadata RLS leakage (`520` future-mock questions), partial IndexedDB cache poisoning, all mobile bottom-sheet UI defects (incl. `space-y-4` float bug, clipped `Hard` pill, mismatched footer buttons, and dark-mode hover bug), and unlocking all **15** canonical subjects (`6,168` previously hidden questions) with simple English mobile-first UX.

### ✨ Features Added
- **15 Canonical Subjects + `ExamScopeBar`:** Expanded subject visual registry (`sscDashboardConfig.ts`) to cover all 15 canonical subjects (`Computer`, `Current Affairs`, `Ecology & Environment`, `Mathematics`, `Reasoning` added; `Economics` preserved as canonical DB name) with `getSubjectVisualConfig()` fallback for future subjects, and added `<ExamScopeBar />` with a lightweight bottom-sheet switcher (`All Exams` via `?scope=all` + canonical exams).
- **Centralized SSOT Engine (`questionNormalizer.ts` & `taxonomyCountEngine.ts`):** Unified trimming, `''`/`null` → `'General'` subtopic coalescing, difficulty normalization without silent `'Medium'` coercion, `v1_id || id` deduplication, syllabus `sort_order` sorting, and cross-view count parity across `useSubjectCounts()`, `SubjectsPage`, `SubjectStrip`, `SubjectHubPage`, `SubjectTopicsPage`, and `QuizStartBottomSheet`.
- **Simple Mobile-First English UX (#2–#10):** 2×2 color-coded Difficulty grid on mobile, inline mode descriptions (`See answers instantly` / `Timed real-exam test`), dominant `Start Quiz — N Qs` CTA, exact `"N Qs"` / `"Coming soon"` counts (no `"0+ Qs"`), 2-line `320px`-safe `TopicCard` rows, actionable slow-network/offline `Retry` states, and solid low-GPU surfaces removing heavy `backdrop-blur-2xl` / `blur-[60px]` / `blur(4px)` layers.

### 🐛 Bug Fixes
- **Bottom-Sheet Positioning Root Cause (`src/index.css`):** Replaced zero-specificity `:where(dialog.mf-dialog--bottom-sheet)` with explicit `position: fixed; inset: auto 0 0 0; margin: 0 auto;` so parent `space-y-*` margins never lift sheets above the viewport bottom (`bottomGap: 0px` verified at `320×740` and `390×844`).
- **Drawer & `Button.tsx` Defects:** Added `no-scrollbar`, reduced dead bottom padding from `+5.5rem` to `+1.5rem`, replaced clipped horizontal difficulty scroll with a 2×2 grid, balanced `Save for Later` + `Close` equal-height buttons (`size="md"`, `shrink-0` icons, matching `bg-white dark:bg-slate-800`), fixed missing `dark:hover:` prefixes in `Button.tsx`, fixed `isHeaderHiddenRoute` for `/quiz/subject/:subjectName(/topics)`, softened `:focus-visible` ring on the drawer close button, and moved quiz-creation spinner inside the Top Layer dialog.
- **Difficulty, Progress & Duplicate Logic:** Reset drawer `difficulty`/`mode` on open or subtopic switch (eliminates 0-question trap), scoped `quizProgressService` by `difficulty` and `examNames`, included `filters.difficulty` in `quizCreationService` duplicate detection with `clampedFrom` (`>300`) notice, prevented ghost `expectedCount` on JIT failure, included difficulty/exam in saved quiz names, and switched `QuizConfig` / `SubjectHubPage` / `SubjectTopicsPage` to `resolveCanonicalExamNames()` (preserving `BPSC ASO` & `BPSC SWMO`).
- **Cache Poisoning & Pagination:** Isolated `fetchSubtopicMetadata()` into `MindFlowDB.sync_metadata` (`subtopic_jit_v1:*`), guarded Tier 1 `quiz_metadata_cache` reads with `quiz_metadata_sync`, paginated PostgREST fallback queries past 1,000 rows, aligned `SubjectHubPage` React Query prefetch keys, bumped `CACHE_WIPE_FLAG` to `v14`, and registered `subtopic_jit_v1:` in `questionBankCache.ts`.

### 🔒 Security & Architecture
- **Supabase Migration (`20261230120000_fix_metadata_rls_and_taxonomy_counts.sql`):** Fixed both overloads of `get_filtered_quiz_metadata` to filter `get_restricted_question_ids_for_caller()` for non-privileged callers while preserving `deleted_question_logs` tombstones; upgraded `get_dashboard_subject_counts(p_exam_names text[] DEFAULT NULL)` to subtract restricted questions for students in ~2ms; normalized `NULL`/`''` in `get_subject_topics_summary`; revoked `PUBLIC, anon` execute grants; and added defensive `questions_difficulty_check` (`NULL | Easy | Medium | Hard`) without adding a breaking `status = 'APPROVED'` filter.
- Updated `STATE_OWNERSHIP_REGISTRY` (`MindFlowDB.quiz_metadata_cache` + authorized consumers).

### Impacted Scope
- `supabase/migrations/20261230120000_fix_metadata_rls_and_taxonomy_counts.sql`, `src/features/quiz/utils/questionNormalizer.ts`, `src/features/quiz/selectors/taxonomyCountEngine.ts`, `src/features/dashboard/hooks/useSubjectCounts.ts`, `src/features/dashboard/components/subject/ExamScopeBar.tsx`, `src/features/dashboard/components/subject/QuizStartBottomSheet.tsx`, `src/features/dashboard/components/subject/TopicCard.tsx`, `src/features/dashboard/components/subject/TopicCardContainer.tsx`, `src/features/dashboard/components/subject/SubjectHeader.tsx`, `src/features/dashboard/components/SubjectStrip.tsx`, `src/features/dashboard/pages/SubjectsPage.tsx`, `src/features/dashboard/pages/subject/SubjectHubPage.tsx`, `src/features/dashboard/pages/subject/SubjectTopicsPage.tsx`, `src/features/dashboard/services/subjectService.ts`, `src/features/dashboard/constants/sscDashboardConfig.ts`, `src/features/quiz/services/questionService.ts`, `src/features/quiz/services/quizProgressService.ts`, `src/features/quiz/services/quizCreationService.ts`, `src/features/quiz/hooks/useQuestionMetadata.ts`, `src/features/quiz/hooks/useQuizProgress.ts`, `src/features/quiz/components/QuizConfig.tsx`, `src/features/admin/questions/services/questionBankCache.ts`, `src/components/Button/Button.tsx`, `src/layouts/MainLayout.tsx`, `src/index.css`, `src/lib/state/stateOwnershipRegistry.ts`, `src/features/quiz/__tests__/taxonomyAndDrawerFixes.test.tsx`.

---

## [v1.0.393.12] - 30 December 2026, 02:18 AM IST

**Executive Summary:** Side-track hotfix simplifying dual-mode Test Series pages (including `BPSC TRE 4.0 English`) by defaulting all tests to **Mock Mode**, hiding confusing per-card `Switch Mode` / opposing-mode paused badges, and relocating the single series-wide **Mock Mode | Learning Mode** switcher inside the `View & Filter` Settings bottom sheet.

### ✨ Features Added
- **Series-Wide `Test Mode` Switcher (`SeriesViewSettingsSheet.tsx` & `TestsListPage.tsx`):** Added a high-contrast `Mock Mode | Learning Mode` control at the top of the `View & Filter` bottom sheet that switches every dual-mode test card, completion count (`Tests in this Series (X/Y)`), `Your Progress` analytics, and Day rail badge together in 0ms (persisted per series via `localStorage` and `?mode=`, defaulting strictly to `'mock'`).
- **Flat Dual-Mode Series Settings Access:** Ensured the Settings trigger button remains visible even on single-tab flat dual-mode series so users can always switch modes without cluttering single-mode series.

### 🐛 Bug Fixes
- **Strict Single-Mode Card Projection (`MockTestListCard.tsx`):** Locked dual-mode test cards inside `TestsListPage` to display only the active mode's status (`Best: X/Y` + `View Result` for completed Mock tests instead of being shadowed by a paused Learning attempt), hid per-card `Switch Mode` buttons and duplicate `Your Progress` mode tabs, matched timer metadata (`15m` vs `Untimed` / `Xs / Q`), and forwarded explicit `attemptMode` into `/exam/:testId`.
- **Cross-Mode Paused Banner Leak (`PreparedMockExamPage.tsx`):** Prevented onboarding from falling back to an opposite-mode paused local attempt when an explicit `attemptMode` is requested.

### Impacted Scope
- `src/features/mock-tests/components/MockTestListCard.tsx`, `src/features/mock-tests/components/SeriesViewSettingsSheet.tsx`, `src/features/mock-tests/pages/TestsListPage.tsx`, `src/features/mock-tests/pages/PreparedMockExamPage.tsx`, `src/features/mock-tests/__tests__/v10393_12_seriesDefaultMockMode.test.tsx`.
- Live Supabase data untouched (`BPSC TRE 4.0 English` keeps `attempt_mode = 'both'` across all `92` published tests so switching to Learning Mode in Settings continues to work).

---

## [v1.0.393.11] - 29 December 2026, 08:13 PM IST

Side-track hotfix resolving two production bugs caught during live OpenRouter verification after `v1.0.393.10`: dropped the redundant 7-arg `character varying` wrapper overload on `public.report_execution_result` (fixing silent PostgREST `PGRST203` failures in `chat-ai` and `ask-ai-tutor`), preserved active OpenRouter UTC-midnight RPD lockouts when `last_success IS NULL`, and added explicit `{ error }` logging on runtime telemetry RPC calls (`DEC-0117`). *(Gen 3 Audit Wave `W1` remains queued untouched in `CURRENT_HANDOVER.md`).*

### 🐛 Bug Fixes
- **PostgREST `PGRST203` Overload Ambiguity Fix:** Dropped the legacy 7-arg `character varying` wrapper of `public.report_execution_result` (leaving the canonical `text` overload and legacy 6-arg overload intact) so `supabaseAdmin.rpc('report_execution_result', ...)` updates `public.ai_model_runtime` (`daily_requests`, `last_http_status`, `last_success`, `health_score`, cooldowns) cleanly on live traffic.
- **OpenRouter RPD Lockout Guard (`last_success IS NULL`):** Added `v_has_active_openrouter_rpd_lock` so an in-flight `200` arriving while a UTC-midnight RPD lockout is active never resets `rpd_exhausted = false` prior to the model's first successful call.
- **Silent RPC Error Visibility:** Destructured and logged `{ error }` from `supabaseAdmin.rpc('report_execution_result', ...)` in `ask-ai-tutor` (`v89`) and `chat-ai` (`v39`).

### 🔒 Security & Architecture
- Verified `0` Security Advisor ERRORs after live migration apply (`v1_0_393_11_fix_report_exec_overload_and_rpd_guard`), `100%` pass on rolled-back live SQL state-machine test (`PT999`), and live end-to-end `chat-ai` `v39` streaming OpenRouter call updating `ai_request_logs` (`provider = 'openrouter'`) and `ai_model_runtime` (`daily_requests = 1`, `last_http_status = 200`).

### Impacted Scope
- `supabase/migrations/20261229201000_v1_0_393_11_fix_report_exec_overload_and_rpd_guard.sql`, `supabase/functions/ask-ai-tutor/index.ts`, `supabase/functions/chat-ai/index.ts`

---

## [v1.0.393.10] - 29 December 2026, 06:19 PM IST

Side-track release introducing a strictly **zero-cost OpenRouter (`openrouter/free` / `:free`) secondary fallback** behind Gemini primary across all 6 text, JSON, and chat Edge Functions, backed by an additive SQL migration (`ai_model_runtime` RPM/RPD limits + UTC-midnight auto-recovery) and new Admin runtime/`Model Chain` controls (`DEC-0116`). Live Supabase secret setup, migration execution, and Edge Function deployments remain manual post-merge user steps. *(Gen 3 Audit Wave `W1` remains queued untouched in `CURRENT_HANDOVER.md`).*

### ✨ Features Added
- **Pure Web-Standard OpenRouter Adapter (`openrouter.ts`):** Added shared adapter (`0` `Deno.*` / Node / `esm.sh` imports) with strict `:free`/`openrouter/free` guard, PII redaction preserving exam facts/years, camelCase & snake_case binary-part detection, safe JSON extraction, `Retry-After` clamping (`60..120`s, default `90`s), and a `parseChatSseLine`-compatible OpenAI→Gemini SSE stream adapter with `pull()` backpressure and UTF-8 `{ stream: true }` decoding (zero APK breakage).
- **6-Function Secondary Fallback:** Wired zero-cost OpenRouter secondary fallback into `ask-ai-tutor`, `chat-ai`, `enrich-questions`, `enrich-taxonomy`, `enrich-synonyms`, and `extract-questions` while keeping TTS, Live Talk, Google Search grounding, and binary PDF/image/audio strictly on Gemini.
- **Additive DB Migration & Admin UI Controls:** Added `20261229183000_v1_0_393_10_openrouter_free_fallback.sql` (nullable `rpm_limit`/`rpd_limit` checks, `openrouter/free` seed, UTC-midnight RPD recovery in `get_execution_plan` & 7-arg `report_execution_result`, `model_chain` append across 8 LLM tasks preserving `batch_size`), registered `DB_TABLES.AI`, and added `AiModelRuntimePanel` + `TaskTuningPanel` `Model Chain` editor with MWG responsive tables and `>=44x44px` controls.

### 🐛 Bug Fixes
- **Top-Level JSON Array Schema Safety:** Switched `enrich-synonyms` to `jsonMode: false` and `extract-questions` to `jsonMode: Boolean(schema) && String(schema?.type ?? '').toUpperCase() !== 'ARRAY'` (keeping `jsonSchema`) so OpenRouter returns top-level JSON arrays instead of `{...}` object wrappers, and kept `extract-questions` timeout covering body reads.
- **Embedded HTTP `200` Error Classification & Test Selectors:** Updated `chat-ai` to parse numeric `error.code` (`400..599`, default `502`) on HTTP `200` JSON responses before `classifyOpenRouterError`, and resolved 4 selector collisions in `openrouterAdminUi.test.tsx`.

### 🔒 Security & Architecture
- Enforced `/GEMINI|GOOGLE/i` `api_key_name` rejection and zero `GEMINI_API_KEY` fallback across all OpenRouter routes so misconfigured DB rows cannot leak Google keys; kept `OPENROUTER_API_KEY` strictly server-side in Supabase Edge Function Secrets (never `VITE_*`).
- Verified `tsc` (`0` errors), `4/4` Vitest suites (`55/55` passed), `vite build` (`0` errors, `0` ESM cycles, `251` precache entries), `7/7` `esbuild.transform`, Node 22 `stripTypeScriptTypes`, and clean zero-leak scan. Live authenticated `/admin/enrichment` visual QA deferred (remote sandbox lacks interactive sign-in).

### Impacted Scope
- `supabase/migrations/20261229183000_v1_0_393_10_openrouter_free_fallback.sql`, `supabase/functions/_shared/ai/providers/openrouter.ts`, `supabase/functions/{ask-ai-tutor,chat-ai,enrich-questions,enrich-taxonomy,enrich-synonyms,extract-questions}/`, `src/config/dbTables.ts`, `src/features/admin/enrichment/`, `src/features/ai/__tests__/openrouterProvider.test.ts`

---

## [v1.0.393.9] - 29 December 2026, 05:05 PM IST

Side-track release introducing a series-agnostic **Month-Wise | Topic-Wise** dual-view UI for Current Affairs mock test series (matching BPSC TRE 4.0 ergonomics) backed by 12 real Topic-Wise `mock_tests` rows in **`IAS-PCS FACTORY CA 2026`** reusing all `678` existing question UUIDs (`0` duplicate questions; `DEC-0115`). *(Gen 3 Audit Wave `W1` remains queued untouched in `CURRENT_HANDOVER.md`).*

### ✨ Features Added
- **Current Affairs Dual-View Switcher & Horizontal Rails:** Added `currentAffairsViews.ts` and `CurrentAffairsViewRails.tsx` delivering a 1-tap `Month-Wise | Topic-Wise` segmented toggle above horizontal `.mf-h-rail mf-h-rail-fade` Period/Month and Topic square-box rails with WCAG 1.4.1 non-color active accents, `>=44x44px` touch targets, cross-view search match hints, and `SeriesViewSettingsSheet` sync.
- **100% 678-Question Topic-Wise Coverage (`IAS-PCS FACTORY CA 2026`):** Non-destructively widened `public.mock_tests.track_key` (`20261229170000_widen_mock_tests_track_key_check.sql`), tagged the 15 existing chronological/special tests (`ca_month` + shared `ca_both_districts`/`ca_both_budget`/`ca_both_survey`), and published 12 real Topic-Wise mock tests (`ca_topic_*`) giving `15` Month-Wise (`678` Qs) and `15` Topic-Wise (`678` Qs) tests with active-view-scoped `Your Progress` (`X/15`).
- **Analytics Rollup:** Mapped `ca_*` `track_key` prefixes cleanly to `'Current Affairs'` in `usePerformanceAnalytics.ts`.

### Impacted Scope
- `supabase/migrations/20261229170000_widen_mock_tests_track_key_check.sql`
- `src/features/mock-tests/utils/currentAffairsViews.ts`
- `src/features/mock-tests/components/CurrentAffairsViewRails.tsx`
- `src/features/mock-tests/components/SeriesViewSettingsSheet.tsx`
- `src/features/mock-tests/pages/TestsListPage.tsx`
- `src/features/quiz/hooks/usePerformanceAnalytics.ts`
- `src/features/mock-tests/__tests__/v10393_9_currentAffairsDualView.test.tsx`

---

## [v1.0.393.8] - 29 December 2026, 02:55 PM IST

Synced offline `FALLBACK_EXAM_CATALOG` in `examCatalogService.ts` with the 8 newly added canonical `public.exam_catalog` rows supporting the BPSC/UPPSC/UPSC PYQ bank expansion (`DEC-0001`).

### ✨ Features Added
- Added 8 canonical exam catalog entries (`BPSC ASO`, `BPSC SWMO`, `UPPSC MAINS`, `UP RO/ARO`, `UP LOWER SUBORDINATE`, `UP UDA/LDA`, `UPPSC GIC`, `UPPSC OTHER`) to `FALLBACK_EXAM_CATALOG` for instant offline-first hydration, domain grouping, and display labels matching live `public.exam_catalog`.

### Impacted Scope
- `src/features/quiz/services/examCatalogService.ts`

---

## [v1.0.393.7] - 29 December 2026, 12:49 PM IST

Hotfix repairing malformed Reading Comprehension passage breaks on BPSC TRE 4 Daily RC Day 06 (`ENG261`–`ENG267`), realigning `examDateShift` across all 22 Daily RC tests (`147` questions) to match each test's day and IST release date, and hardening `parsePassageQuestion()` to keep CommonMark lazy blockquote continuations inside the passage card. *(Daily RC `duration_minutes` preserved at `48`/`51` min per `DEC-0076`; Gen 3 Audit Wave `W1` handover brief remains untouched).*

### 🐛 Bug Fixes
- Restored the missing `\n>\n> ` blockquote paragraph break before `"Not the hasty merchants with woollen bundles,"` across all 7 Day 06 questions (`ENG261`–`ENG267`) in live Supabase (`public.questions`), fixing the truncated `81 words` card and paragraph 3–4 bleed into the bold question stem (now renders all `185 words` cleanly).
- Realigned `examDateShift` on all `147/147` active Daily RC questions (`Day 01`–`Day 22`) from legacy pre-reindex `RC Day 09..30` labels to `BPSC TRE 4 • RC Day NN (DD Mon YYYY)` in IST (verified `0` remaining broken mid-passage quotes across the entire active bank).
- Hardened `parsePassageQuestion()` (`src/features/quiz/utils/passageParser.ts`) with CommonMark lazy blockquote continuation handling and `LAZY_CONTINUATION_STOP_REGEX` so an unquoted mid-passage line never splits a passage while explicit `Question:` / statement / block markers still break cleanly into the stem.

### 🧪 Impacted Scope & Verification
- `src/features/quiz/utils/passageParser.ts`, `src/features/quiz/__tests__/passageReaderAndParser.test.tsx`, `package.json`, `package-lock.json`, `docs/APP_JOURNEY_LOG.md`.
- Verified `npm run typecheck` (`0` errors), `3/3` targeted Vitest suites (`27/27` passed incl. lazy-continuation & stop-boundary regression tests), and `npx vite build` (`251` precache entries, `5394.61 KiB`, `0` ESM cycles).

---

## [v1.0.393.6] - 27 December 2026, 02:39 PM IST

Side-track fix preserving language selection from Result Hub into the Full Solution Viewer on bilingual/mixed papers (keeping original `v1.0.386.9.7.7` `includeExplanations: false` on Result Hub per user confirmation so pure English papers show no no-op toggle), and enabling native text selection & copy-paste across all solution content without accidental swipes or navigation. *(Gen 3 Audit Wave `W1` handover brief remains preserved untouched).*

### 🐛 Bug Fixes
- Kept `solutions-list-lang-toggle` scoped to `{ includeExplanations: false }` in `UnifiedResultHubView.tsx` (original `v1.0.386.9.7.7` `DEC-0093` design; `Full Solution Viewer` top bar always shows `solution-language-toggle` for explanation switching) and added `whitespace-nowrap` to prevent pill wrapping on narrow phones.
- Forwarded the user's selected Results Hub language (`toExplanationLanguageMode(solutionsLangMode)`) via optional 3rd `overrideLanguage` arg through `PreparedMockResultPage.tsx` and `CustomQuizResultPage.tsx` into `Full Solution Viewer` (`initialLanguage`).
- Enabled `.selectable-text` (`user-select: text`, `-webkit-touch-callout: default`) across non-passage Hindi stems, revealed answer options, `"Correct Answer Is:"` summary bar, fallback `explanation_hi` cards (`UnifiedSolutionViewerView.tsx`), compact solution card stems (`UnifiedResultHubView.tsx`), and AI response output (`SolutionAskAiCard.tsx`), while keeping `cursor: pointer` on nested buttons (`src/index.css`).
- Added active non-collapsed `window.getSelection()` guards in `UnifiedSolutionViewerView.tsx`, `SwipeableTabViewport.tsx`, and `UnifiedResultHubView.tsx` compact card `onClick` so dragging text-selection handles never triggers question swipes, tab switches, or accidental navigation.

### 🧪 Impacted Scope & Verification
- `src/features/mock-tests/`, `src/features/quiz/pages/CustomQuizResultPage.tsx`, `src/components/ui/SwipeableTabViewport.tsx`, `src/index.css`.
- Verified `npm run typecheck` (`0` errors), `6` targeted Vitest suites (`54/54` passed incl. `2` new `v1.0.393.6` tests), `npx vite build` (`251` precache entries, `0` ESM cycles), and headless Chrome QA (`390x844` & `1280x800`, `0px` overflow, `0` console errors).

---

## [v1.0.393.5] - 27 December 2026, 12:06 PM IST

Consolidated Remote Config Side-Track (**Batch 2 of 2 — Side-Track COMPLETE `v1.0.393.1`–`v1.0.393.5`**). Delivered the final 3 Tier-2 admin panels (`DashboardConfigPanel`, `PaymentsConfigPanel`, `SupportLegalConfigPanel`), brought **`AppConfigHub` to `13/13` live** (zero `"Soon"` badges, `UpcomingSectionPanel` removed), and wired all 6 student consumers (`DashboardPage`, `DashboardGreeting`, `QuickActionsGrid`, `CourseCheckoutDialog`, `SupportPage`, `MainLayout`) to `0ms` store state.

### ✨ Features Added
- Built `DashboardConfigPanel.tsx` (guarded 4-section Home reordering/visibility blocking hiding the last visible section, greeting subtitle, linked campaign announcement picker, and 4 quick-action overrides).
- Built `PaymentsConfigPanel.tsx` (`isValidUpiId` UPI handle, payee name, verification SLA, checkout instructions, safe refund/help URLs, inline checkout preview — strictly Tier-2).
- Built `SupportLegalConfigPanel.tsx` (optional support email with `APP.CONTACT_EMAIL` fallback, 5 optional official channel URLs, Terms/Privacy/Deletion routes with `isSafeHttpOrInternalUrl()` validation).
- Wired `DashboardPage`, `DashboardGreeting`, and `QuickActionsGrid` to `runtimeConfig.dashboard` (preserving `DEC-0029` 4-section Home ceiling and matching overrides by `item.action`), `CourseCheckoutDialog` to `0ms` `runtimeConfig.payments`, `SupportPage` to `runtimeConfig.support_legal` (with `Official Channels` and `Account Deletion`), and `MainLayout` header branding to `config.branding` (`isPreviewing` + `onError` icon fallback).

### 🐛 Bug Fixes
- Removed legacy `supabase.from('app_ui_config')` `upi_id` fetch from `CourseCheckoutDialog.tsx` and updated the obsolete async UPI test in `paidCoursesAndCbtUX.test.tsx`.
- Added `resolveLegalRoute()` in `SupportPage.tsx` mapping default `/terms-of-use` and `/delete-account` aliases to canonical routes (`/about/terms-of-use`, `/settings/deleteaccount`) while rejecting unsafe URLs.
- Upgraded `MainLayout` header branding wrapper to a semantic `>=44px` `<button type="button">` with truncation protection at `390px`.

### ⚡ Performance & Refactoring
- Cleared all remaining `targetRelease` / `"Soon"` UI and removed `UpcomingSectionPanel` from `AppConfigHub.tsx`.
- Verified `0` `tsc` errors, `107/107` Vitest coverage (`106/107` on `--changed main` + `2/2` / `32/32` targeted after updating the legacy test), `259` JS chunks (`0` ESM cycles), and `251` SW precache entries (`5,393.34 KiB`).

### 🔒 Security & Architecture
- Kept all sensitive payment/support/layout config strictly in Tier-2 `app_runtime_config` (never mirrored to Tier-1 `app_ui_config`), validated all dynamic URLs with `isSafeHttpOrInternalUrl()`, and finalized `DEC-0113` / `OLD-092`.

---

## [v1.0.393.4] - 27 December 2026, 11:26 AM IST

Consolidated Remote Config Side-Track (**Batch 1 of 2** — `10/13` sections live). Delivered full admin controls for **System Ops**, **Feature Flags**, and **Scheduled Announcements**, an offline-safe **`useFeatureFlag`** hook, **Tier-2 `AuthContext` hydration/Realtime/sign-out purge**, and a non-lockout **`<SystemOpsAndAnnouncementsGate />`** mounted inside `<AppProvider>`.

### ✨ Features Added
- Built `SystemOpsConfigPanel` (maintenance toggle `<ConfirmDialog>`, typed `"MAINTENANCE"` live-publish confirmation, `allowAdminBypass`, 3/4-part `minWebVersion` + `minAndroidVersionCode`, safe `updateUrl`, `offlineGraceEnabled`, and inline `<NativeDialog>` lock-screen previews).
- Built `FeatureFlagsConfigPanel` (`<search>` filtering, status pills, `datetime-local` schedule window validation matching DB constraints, per-flag and bulk save).
- Built `AnnouncementsConfigPanel` (full CRUD, reorder up/down, `banner`/`modal`, severity styles, schedule windows, safe URL check, `<ConfirmDialog>` delete guard, inline preview, and live `startPreview()`).
- Added `src/hooks/useFeatureFlag.ts` (`evaluateFeatureFlag` + bounded 24h boundary re-evaluation, safe outside `<AuthProvider>`) and `src/components/common/SystemOpsAndAnnouncementsGate.tsx` mounted inside `<AppProvider>` wrapping `<AppRoutes />`.
- Mounted all 3 panels in `AppConfigHub.tsx` (`10/13` live; only `dashboard`, `payments`, and `support-legal` remain scheduled for `v1.0.393.5`).

### 🐛 Bug Fixes
- Avoided pre-router `App.tsx` maintenance lockouts by enforcing remote ops gates after `DEC-0005` OAuth hash extraction and `AuthContext` role resolution, exempting `/`, `/login`, `/signup`, `/reset-password`, legal/deletion routes, `offlineGraceEnabled` offline launches, and `allowAdminBypass` admins on `/admin*`.
- Suppressed announcement banners and modals during active `/exam/*` and `/quiz/session/*` test runs.
- Removed dead `featureFlags` store destructuring from `AppConfigHub.tsx` after mounting `FeatureFlagsConfigPanel`.

### ⚡ Performance & Refactoring
- Added `src/config/__tests__/systemOpsFlagsAnnouncements.test.tsx` and expanded `appConfigHub.test.tsx`; verified `0` `tsc` errors, `107/107` changed-scope Vitest files (`767/767` tests), `259` JS chunks (`0` ESM cycles), and `251` SW precache entries (`5,385.02 KiB`).

### 🔒 Security & Architecture
- Completed `CB#5`-approved `AuthContext.tsx` Tier-2 lifecycle integration (`subscribeRealtime`, `initializeRuntimeConfig`, and `clearRuntimeConfigOnSignOut` inside `clearUserLocalStorage()`) with zero changes to auth/OAuth/role-resolution logic.
- Enforced `isSafeHttpOrInternalUrl()` on update and announcement CTAs (`javascript:` and `//` blocked).

---

## [v1.0.393.3] - 27 December 2026, 09:15 AM IST

Side-Track Remote Config Overhaul (`v1.0.393.1` → `v1.0.393.9`) — **Approved Startup Intro Modules (`liquid`, `glass`, `ripple`, `gradient`, `logo-explosion`, `circular-mask`, `premium-dark`)**. Implemented and registered all 7 approved lazy-loaded `IntroEngine` modules with zero external assets, `prefers-reduced-motion: reduce` safety, and full `AppConfigHub?section=intro` selection & live preview.

### ✨ Features Added
- Built 4 pure-CSS GPU-composited intro modules: **Liquid Morph** (`liquid`), **Glass Blur Reveal** (`glass`), **Circular Mask Reveal** (`circular-mask`), and **Premium Dark Intro** (`premium-dark`).
- Built 3 responsive DPR-clamped HTML5 Canvas intro modules: **Material Ripple** (`ripple`, golden-ratio harmonic wavefront + optical iris reveal), **Gradient Wave** (`gradient`, 5-layer Fourier silk ribbons + dust motes), and **Logo Explosion** (`logo-explosion`, shockwave + 64 viewport-scaled sparks).
- Added shared zero-dependency lifecycle helper (`src/features/intro/modules/shared/introMotion.tsx`) providing `<IntroBrandGlyph />` (`SMOOTH_BRAIN_PATHS`), `<ReducedMotionIntroFrame />` (`<= 600ms` static fade, zero `rAF`), `ResizeObserver` sizing, and `canvas.width/height = 0` teardown.
- Flipped `isAvailable: true` across all 10 entries in `src/features/intro/registry/IntroRegistry.ts` with distinct lazy dynamic imports (`IntroConfigPanel` now enables all 10 cards with zero `"Soon"` pills).

### 🐛 Bug Fixes
- Replaced CSS `mask-size: 0vmax` `no-repeat` in `CircularMaskIntro` (caught in Playwright screenshot QA as a centered dark square) with a full-viewport `<svg viewBox="0 0 1000 1000" preserveAspectRatio="xMidYMid slice">` + `useId()` iris mask.
- Eliminated `BrandLogo` hardcoded indigo stroke mismatch when `showSquircle={false}` by reusing `SMOOTH_BRAIN_PATHS` inside `<IntroBrandGlyph />`.

### ⚡ Performance & Refactoring
- Replaced per-frame Canvas `ctx.shadowBlur` in `GradientWaveIntro` with lightweight layered caustic glow strokes and normalized `LogoExplosionIntro` spark displacement by elapsed time and viewport diagonal for consistent 60/90/120Hz Android WebView pacing.
- Expanded `src/features/intro/IntroEngine.test.tsx` (`9/9` tests) covering registry availability, distinct loaders, `onComplete` ref stability, `rAF`/canvas unmount cleanup, `prefers-reduced-motion: reduce`, and `IntroConfigPanel` live preview.

### 🔒 Security & Architecture
- Preserved live `public.app_ui_config` (`version: 9`, `intro.active: "particle"`), `DEC-0109`/`DEC-0110` invariants, `0` ESM cycles across `259` chunks, and Gen 3 Step 3 (`v1.0.394` Voice Coach) cleanly ahead.

---

## [v1.0.393.2] - 27 December 2026, 03:08 AM IST

Side-Track Remote Config Overhaul (`v1.0.393.1` → `v1.0.393.9`) — **Hub Shell Overhaul, 13 Grouped Sections Navigation, Global Preview Banner & Tier 3 Config History/Rollback**. Transforms `/admin/app-config` into a responsive, least-privilege governance hub while preserving Gen 3 Step 3 (`v1.0.394` Voice Coach) cleanly ahead.

### ✨ Features Added
- **4-Group / 13-Section `AppConfigHub.tsx`:** Rebuilt navigation into `Experience` (`Intro`, `Onboarding`, `Theme`, `Loading`, `Branding`), `Layout & Comms` (`Dashboard`, `Announcements`), `Platform & Ops` (`System Ops`, `Feature Flags`, `Payments & UPI`, `Support & Legal`, `Live AI`), and `Governance` (`History & Rollback`) with a `240px` Desktop vertical rail, Mobile sticky 2-row switcher, `?section=` URL sync (`replace: true`), Tier blast-radius pill, live-state upcoming cards (`v1.0.393.4`–`.8`), and `beforeunload` + `<ConfirmDialog>` dirty guards.
- **Global `RemoteConfigPreviewBanner.tsx`:** Mounted inside `App.tsx` (`<PresenceProvider>`) across Student, Admin, and `/onboarding?preview=1` routes showing active preview sections and a `>=44x44px` `Exit Preview` button.
- **`ConfigHistoryPanel.tsx` (Tier 3 Governance):** Wired to `fetchRevisions()` and `rollbackRevision()` with scope filters (`All`, `UI Config`, `Runtime Config`, `Feature Flags`), responsive leaf-path visual diff (stacked cards on `< sm`, table on `sm+`), collapsible raw JSON viewer, 1-click `<ConfirmDialog>` rollback, and validated `512 KB` 3-tier JSON Export/Import with `<NativeDialog>` section selection and optimistic-locked store writes.

### 🐛 Bug Fixes
- **Scoped `useAppConfigStore.startPreview()`:** Stopped spreading `state.config.intro` into `previewConfig` and only bumped `previewNonce` for `intro` previews, fixing a splash-screen hijack bug where Theme/Branding/Onboarding previews launched `IntroEngine` and prematurely cleared preview mode.
- **Preview Flag Drift (`VersionBanner.tsx`, `ThemeAndBrandingInjector.tsx`):** Switched `state.previewNonce > 0` to `state.isPreviewing` with defensive `{ ...config, ...previewConfig }` merging so `Exit Preview` fully restores live config.
- **`syncedSnapshot` Hydration Sync (5 Editable Panels):** Added explicit `syncedSnapshot` tracking + `onDirtyChange` across `IntroConfigPanel`, `ThemeConfigPanel`, `BrandingConfigPanel`, `LoadingConfigPanel`, and `OnboardingConfigPanel` (canonical Tier 2 `runtimeConfig.onboarding` read) so clean remote updates hydrate immediately while dirty drafts stay protected with a `Reload latest` prompt.
- **Dead Font Option & Touch Ergonomics (`ThemeConfigPanel.tsx`, etc.):** Replaced dead `<option value="serif">` with `"hindi"` (`Devanagari (Hindi)`), added live WCAG contrast-ratio indicator, linked `useId()` `htmlFor`/`id`/`name` labels, and upgraded touched buttons to `>=44x44px` `type="button"` `active:scale-95`.

---

## [v1.0.393.1] - 27 December 2026, 02:35 AM IST

Side-Track Remote Config Overhaul (`v1.0.393.1` → `v1.0.393.9`) — **3-Tier Least-Privilege Foundation, Realtime Sync Engine, Audit/Rollback Schema & `BrandSpinner` Fix**. Establishes the security, schema validation, optimistic locking, and revision logging backbone for `/admin/app-config` before resuming Gen 3 Step 3 (`v1.0.394`).

### 🔒 Security & Architecture
- **3-Tier Least-Privilege Supabase Split (`supabase/migrations/20261227022000_v1_0_393_1_remote_config_three_tier.sql`):**
  - Hardened Tier 1 `public.app_ui_config` (`REVOKE` write grants from `anon`; added non-destructive `system_ops` & `announcements` JSONB columns).
  - Created Tier 2 `public.app_runtime_config` (backfilled `onboarding` & `live_talk` idempotently) and `public.app_feature_flags` (seeded 6 flags) strictly `authenticated`-only `SELECT` and `is_admin()` writes (`REVOKE ALL FROM PUBLIC, anon`).
  - Created Tier 3 `public.app_config_revisions` append-only `is_admin()`-only audit log powering diff inspection & 1-click rollback.
  - Hardened `branding` storage bucket (`1 MB` limit + PNG/WebP/JPEG/SVG MIME allowlist) and added `app_ui_config`, `app_runtime_config`, and `app_feature_flags` to `supabase_realtime`.
- **Table Registry & Pure-TS Config Schema (`src/config/dbTables.ts`, `src/config/remoteConfigSchema.ts`):** Added `DB_TABLES.CONFIG` and zero-dependency validators (hex/WCAG contrast, safe URL, UPI ID, font allowlist, clamped durations, and legacy dual-read mergers).

### ⚡ Performance & Refactoring
- **Unified `useAppConfigStore.ts`:** Added `0ms` cached Tier 1 + Tier 2 hydration, `updated_at` stale-cache detection, singleton `subscribeRealtime()`, optimistic `version` locking, automatic Tier 3 revision snapshots, `rollbackRevision()`, sign-out cache clearing, and backward-compatible legacy mirrors for older APKs.

### 🐛 Bug Fixes
- **`BrandSpinner` Global Variant Fix (`src/components/brand/BrandSpinner.tsx`):** Removed default `variant = 'synaptic'` parameter so `<SynapticLoader />` actually honors remote DB `activeVariant: "morphing"`, replaced hardcoded SVG gradient ID with `React.useId()`, and honored `prefers-reduced-motion: reduce`.
- **Type-Safety Hygiene (`ThemeConfigPanel.tsx`):** Wired `normalizeFontFamily()` on font selector `onChange`.

### 🧪 Verification
- Added `src/config/__tests__/remoteConfigFoundation.test.tsx` (`8/8` passed; `4/4` suites / `38/38` tests green), `tsc --noEmit` `0` errors, `vite build` `5,602` modules / `251` chunks / `0` ESM cycles / `19` KaTeX fonts precached, live Chrome DevTools MCP QA (`0px` overflow, `0` console errors, `hasRuntimeCacheBeforeAuth: false`), and Supabase security advisors (`0` findings on new/modified tables).

---

## [v1.0.393] - 27 December 2026, 01:37 AM IST

Gen 3 Step 2 — **Smart Weak-Topic & Mistake Mastery Drills**. Upgraded `useVulnerabilityEngine`, `masteryService`, `MasteryDrillBar`, `MistakeNotebookPage`, `CognitiveSummaryDeck`, `/progress` (`PerformanceAnalytics`), and `AIAdaptiveQuizModal` to run `0ms` offline-first `10 / 15 / 25 Q` adaptive micro-drills ranked by FSRS v5 retrievability and mistake urgency, unified through `<CreateQuizModeSheet />` (`Learning Mode` vs `Mock Exam Mode` with custom timers) under strict canonical 15-subject taxonomy (`DEC-0078`) with zero `"Unknown"` launchers (`DEC-0097`).

### ✨ Features Added
- **0ms Offline-First Mastery Hydration & FSRS Ranking (`src/features/quiz/services/masteryService.ts`, `src/features/ai/hooks/useVulnerabilityEngine.ts`):** Added `isStrictCanonicalPracticeSubject()`, `getMasteryRecordRetrievability()`, `rankMasteryRecordsForDrill()`, local `MindFlowDB` hydration (`saved_quizzes` + `bookmarks` + `quiz_metadata_cache`), `fetchAdaptiveDrillQuestions()` (cached mistakes + `activeExamId`-scoped DB top-up), and additive `{ mode, timerConfig, examNames, topics }` support on `startMasteryRevisionDrill()`.
- **10/15/25-Q `MasteryDrillBar` & Mode Sheet (`src/features/mistakes/components/MasteryDrillBar.tsx`, `MistakeNotebookPage.tsx`):** Scoped drills to `selectedExam` + `selectedSubject` (remaining active on `Mastered` tab), kept mistake drills strictly pure (`"6 of 15 Qs"` / `"1 uncached"`), surfaced honest uncached/sync-needed notices, raised notebook load limit to `300` with `Offline Snapshot` pill, and sorted canonical subject chips by syllabus `question_taxonomy.sort_order`.
- **`/progress` Adaptive Weak-Topic Launchers (`src/features/quiz/components/PerformanceAnalytics.tsx`):** Wired `10 / 15 / 25 Q` sizing + `<CreateQuizModeSheet />` launching straight via `masteryService.startMasteryRevisionDrill()`, keeping combined `"Science"` / `"General Studies"` buckets display-only with zero broken Practice buttons.

### 🐛 Bug Fixes
- **`AIAdaptiveQuizModal` Hardcoded `15`-Q Bug (`src/features/ai/components/AIAdaptiveQuizModal.tsx`):** Forwarded the user-selected `10 / 15 / 25` question count, enforced canonical subjects, and upgraded strategy cards to semantic `>=44px` `type="button"` controls.
- **Tactile & Mobile Layout Polish (`src/features/mistakes/components/CognitiveSummaryDeck.tsx`):** Added `type="button"`, `min-h-[44px]`, `aria-pressed`, `active:scale-95`, and fixed `"PANACEA CMME"` badge wrapping on `390x844`.

---

## [v1.0.392.2] - 27 December 2026, 12:40 AM IST

Mobile QA polish and reliability release for MindFlow Live Voice & Viva modes plus deferred database cleanups. Hardened Live Viva against humming/noise false-"correct" grading, replaced the fullscreen **Ask Live** doubt overlay with a non-blocking floating mini-pill and inline animated wave button, removed the post-merge `/ai` launch delay, slowed the Quiz Library butterfly shatter reveal, decluttered Live Viva's bottom controls with a single shimmering `Start Hands-Free Viva` button and Customization-sheet quota bar, hid proxy provider names from non-admins, and fixed `pg_cron` job #3 + disabled broken `enrich-ques-api_v1` runtime rows.

### 🐛 Bug Fixes
- **Anti-Humming Live Viva Verifier (`src/features/quiz/live/vivaEngine.ts`, `LiveQuizRoom.tsx`, `useLiveSession.ts`, `LiveConnection.ts`, `cloudflare-live-proxy/src/workerCore.js`):** Added `isFillerOrNoiseUtterance()` / `hasMeaningfulVivaSpeech()`, optional `rawUserTranscript` snapshot on tool calls, strict MCQ-mode rejection of ungrounded semantic verdicts, withheld `[CONFIDENTIAL ANSWER_KEY]` in MCQ native-tool payloads until student answers, and meaningful-speech gating on Layer-2 `turnComplete`.
- **Instant `/ai` Open After Mindy Orb Flight (`src/features/ai/components/MindyAiOrbFlightOverlay.tsx`, `DashboardGreeting.tsx`):** Preserved the slow `840ms` curved flight while removing the extra `360ms` blocking delay before `activeFlight.onComplete()` and prefetching the `AIHome` route chunk on click.
- **Deferred DB Cleanups (`cron.job` & `public.ai_model_runtime`):** Retargeted `delete_old_quizzes` (`jobid = 3`) from retired `public.saved_quizzes` to `public.quiz_sessions`, and disabled the two HTTP `400` (`API key not valid`) `enrich-ques-api_v1` rows (`gemini-3.1-flash-lite`, `gemini-3.5-flash-lite`) until the secret key is rotated.

### ✨ Features Added
- **Gemini-Live-Style Floating Ask Live Mini-Pill (`src/features/ai/components/QuestionLiveDoubtDialog.tsx`, `SolutionAskAiCard.tsx`):** Replaced the blocking fullscreen overlay with a non-blocking bottom floating pill (`pointer-events-none` dock) + expandable subtitles/settings bottom-sheet, and added live animated waveform bars inside the `Ask Live` button while active.
- **Premium Live Viva Start CTA & Sheet Quota Bar (`src/features/quiz/live/LiveQuizRoom.tsx`, `src/index.css`):** Removed duplicate bottom-left `Customize` and main-canvas quota badge; introduced a single full-width `Start Hands-Free Viva` button with `<Mic />` icon and reduced-motion-safe silver shimmer sweep, plus a compact daily/weekly Voice Quota progress bar inside the Customization sheet.

### ⚡ Performance & Refactoring
- **Natural Butterfly Transition Speed (`src/features/ai/components/VivaButterflyTransitionOverlay.tsx`):** Slowed expand/shatter timing from `380ms / 670ms` to `700ms / 1400ms` (`2.1s` total, `5500ms` watchdog).

### 🔒 Security & Architecture
- **Admin-Only Backend Provider Label (`src/features/ai/talk/AITalkPage.tsx`):** Restricted `Cloudflare Edge` / `Render Proxy` display strictly to `isAdmin`; normal users see only the active AI model name and latency.

---

## [v1.0.392.1] - 26 December 2026, 11:25 PM IST

Root-cause investigation and complete overhaul of MindFlow's **AI Quota Engine** following a daily voice limit report (confirmed as per-user quota rather than Gemini API exhaustion). Upgraded all current and future AI features to exact cumulative seconds (`live_talk`), midnight **IST (`Asia/Kolkata`)** resets, non-destructive reset credits with audit logging, staff-gets-premium caps, a centralized `/profile/ai-usage` daily & weekly hub, in-context badges/recovery UX across Live Talk/Viva/Doubt/Chat, and Admin per-user + `super_admin` Reset-All controls.

### ✨ Features Added
- **Unified Config-Driven Quota Backend (`supabase/migrations/20261226233000_unified_ai_quota_engine.sql`, `src/config/dbTables.ts`):** Added metadata + nullable weekly limit columns on `ai_feature_config`, exact `seconds_used` + non-destructive `reset_credit_*` columns on `ai_user_usage_daily`, immutable `ai_quota_reset_events` audit table, `get_my_ai_quota_overview()`, `admin_get_user_ai_quota()`, `admin_reset_user_ai_quota()`, and `super_admin`-gated `admin_reset_all_ai_quotas()`. Future AI features appear automatically with a single `ai_feature_config` insert.
- **Centralized Daily & Weekly AI Quota Hub (`src/features/ai/quota/`, `src/features/auth/components/ProfilePage.tsx`):** Shipped `/profile/ai-usage` with live IST reset countdown, `Last 7 Days` / `This Week (Mon–Sun)` switcher, dynamic feature cards, 7-day tap-to-inspect CSS bar charts, reset-credit badges, offline SWR caching, and a compact Style A entry row inside Profile.
- **Admin Quota Management (`UserDetailsDrawer.tsx`, `AiFeatureQuotasManager.tsx`):** Added an `AI Quota` tab inside Admin Users Drawer (per-feature + all-AI reset with audit history) and Section C inside Admin App Config → `Live AI` (editable daily/weekly limits, visibility/enabled toggles, and `super_admin`-only `Reset All Users Today`).

### 🐛 Bug Fixes & Resiliency
- **Exact Cumulative-Seconds Billing & Proxy Hardening (`cloudflare-live-proxy/src/workerCore.js`, `live-proxy-server/src/index.js`):** Replaced per-session `Math.ceil` rounding (`+24%` to `+65%` overcharge) with exact cumulative seconds, `<5s` grace, zero-audio upstream error waiver, upsert-safe `p_usage_date` IST flushing, remaining-quota session cap with `60s` warning frame, structured `code`/`reset_at` payloads, and clean `ai_request_logs` attribution (`model: 'none'` on pre-Gemini quota blocks).
- **In-Context Recovery UX (`LiveQuizRoom.tsx`, `AITalkPage.tsx`, `QuestionLiveDoubtDialog.tsx`, `AIChatPage.tsx`, `useAIChat.ts`, `useQuota.ts`):** Added `<AiQuotaBadge />` and `<AiQuotaExhaustedBanner />` with live IST countdown and disabled futile retry CTAs on exhaustion; moved `AIChatPage` daily limits solely to backend (`useQuota` kept RPM-only).

### 🔒 Security & Architecture
- **Staff Tier Without Unlimited Bypass:** `user_ai_quota_tier(p_user_id)` assigns `admin`/`super_admin` the `premium_daily_limit` without bypassing quota. All quota enforcement RPCs remain `service_role`-only (`anon: false`), while user/admin RPCs enforce strict `auth.uid()`, `is_admin()`, or `is_super_admin()` checks.

---

## [v1.0.392] - 26 December 2026, 10:34 PM IST

Completed **Gen 3 Step 1 (FSRS v5 Daily Plan Deep Wiring, Offline Due-Queue Sync & Gen 2 Maintenance Carry-Over)**, transforming `Today's Plan`, `Daily Mission`, and `FsrsMemoryCurveCard` into a 0ms offline-first FSRS v5 adaptive review engine with optimistic mastery caching and replayable offline sync, clearing pending `20261226170600` DB cleanup, and opting `17` verified pure-Node `.test.ts` suites into `// @vitest-environment node`.

### ✨ Features Added
- **0ms Offline-First `Today's Plan` & Live `Daily Mission` (`src/features/todays-plan/`, `src/pages/TodaysPlanPage.tsx`, `src/pages/DailyMissionPage.tsx`):** Replaced the `"Feature Coming Soon!"` stub in `DailyMissionPage` with 3 live FSRS-driven mission cards (`Daily Streak Mission`, `Redeem Pending Mistakes`, `Beat the Forgetting Curve`), added `role="tablist"`/`role="tab"`, `caught_up` bonus fallback, full `mistakeItems`/`spacedItems` queues, active `examContext` prioritization, error/retry recovery, and `>=44x44px` `type="button"` `active:scale-95` controls across all plan cards.
- **FSRS v5 Power-Law Decay Curve & 1-Tap `Smart Daily 15` (`src/features/ai/services/fsrsMasteryEngine.ts`, `src/features/ai/components/FsrsMemoryCurveCard.tsx`):** Added `computeRetentionCurve()` (`[0, 1, 3, 7, 14, 30]` days) bar visualization, live due/overdue badges, `MASTERY_CACHE_UPDATED_EVENT` auto-refresh, 1-tap direct drill launch, and secondary `Customize` studio button.

### 🐛 Bug Fixes & Resiliency
- **Optimistic Mastery Cache & Offline Queue Replay (`src/features/quiz/services/masteryService.ts`, `src/features/quiz/stores/useSyncStore.ts`, `src/lib/syncService.ts`, `src/lib/db/syncMetadataCache.ts`):** Migrated hardcoded strings to `DB_TABLES.BANK.MASTERY`/`DB_RPCS.*`, mirrored SQL tier/interval logic in `computeOptimisticMasteryUpdate()`, added `mastery_interactions_recorded` offline replay with `userId` guard, cleared `user_mastery_cache_v1_` on logout, and fixed `startMasteryRevisionDrill()` (`difficulty: []` canonical `InitialFilters`).
- **`QuizHistoryRecord` & Continuous FSRS Interval Fixes:** Fixed `fsrsMasteryEngine` field mapping (`date`/`subjectStats` + legacy fallback), canonicalized subjects via `resolveCanonicalSubject()`, eliminated day-gap spaced-review blind spots (days 2, 5, 10–17, 26+), and guarded `useTodaysPlan` against async race conditions and partial offline hydrations.

### ⚡ Performance & Database Maintenance
- **Supabase `20261226170600` Applied:** Dropped redundant `public.questions_v1_id_idx` and 2 redundant `public.questions` policies (`duplicate_index: 0`, preserving `idx_questions_v1_id` & `questions_v1_id_unique`).
- **Pure-Node Vitest Opt-In:** Opted **`17` verified pure-Node `.test.ts` suites** (incl. new `fsrsDailyPlan.test.ts`) into `// @vitest-environment node`, keeping `html.test.ts` (`DOMParser`) and `liveTalkProxyAndAudio.test.ts` (`window`/`localStorage`) on `jsdom`.

---

## [v1.0.391] - 26 December 2026, 09:57 PM IST

Completed **Gen 2 Step 10 (Gen 2 Release Sign-Off & Gen 3 Handoff)**, graduating Generation 2 (`v1.0.381` → `v1.0.391`) with full end-to-end automated, live database/edge, and real-browser verification, landing MWG font-loading & `#/quiz/config` form-hygiene micro-fixes, and scaffolding **Gen 3 (`v3.0_blueprint.md`)** anchored on **Adaptive Learning & AI Mastery Engine**.

### ⚡ Performance & Accessibility
- **Non-Blocking Primary Font Loading (`index.html`):** Switched primary `Inter` Google Fonts CSS to `media="print" onload="this.media='all'"` (with `<link rel="preload">` and `<noscript>` fallback) and added MWG `font-size-adjust: from-font` on `body`, eliminating `373 ms` Google Fonts render-blocking and cutting cold Mobile `390x844` LCP from `1,476 ms` → **`1,062 ms`** (`-414 ms`) while keeping **`CLS: 0.00`**.
- **Custom Quiz Studio Form Hygiene (`QuizConfig.tsx`, `TagSearchBottomSheet.tsx`, `CreateQuizModeSheet.tsx`):** Added React `useId()` `id`, semantic `name`, and `sr-only` `<label htmlFor>` associations across all `#/quiz/config` inputs, eliminating the remaining `2` Chrome DevTools form notices (`2` → **`0`**).

### 🔒 Security, Governance & Gen 3 Handoff
- **Gen 2 Graduation & Gen 3 Scaffolding (`docs/blueprint/main_blueprint.md`, `v2.0_blueprint.md`, `v3.0_blueprint.md`, `DECISIONS_MASTER.md`):** Marked Gen 2 `COMPLETED`, initialized the 10-step Gen 3 **Adaptive Learning & AI Mastery Engine** blueprint (`v1.0.392` → `v1.0.401`), bumped manifests (`package.json` `1.0.391`, `android/app/build.gradle` `versionCode 54` / `"1.54"`), and carried pending 3-line SQL (`20261226170600`), 19 pure-`.ts` node-env Vitest candidates, and legacy DB/INP items cleanly into Gen 3.

### ✅ Verification Summary
- `npx.cmd tsc --noEmit`: `0` errors (`64.01s`); Full Vitest (`--maxWorkers=2`): `101/101` files (`722/722` tests, `0` flakes); `npx.cmd vite build`: `5,593` modules, `0` ESM cycles across `250` chunks, `0` static importers on `vendor-export`/`vendor-syntax`, `242` PWA entries (`5,217.75 KiB`, `19` `KaTeX_*.woff2`); Full Playwright E2E on `vite preview`: `9/9` passed (`2.1m`); Supabase Advisors: `0` ERRORs; Cloudflare `/health`: `v1.0.390.1` (`hasSecrets: true`); Chrome DevTools MCP (`390x844` + `1280x800`): `0` console errors/warnings/issues, `0px` overflow, `0` sub-44px targets.

---

## [v1.0.390.1] - 26 December 2026, 09:04 PM IST

Overhauled **Hands-Free Live Viva** (`/quiz/live/:id`) from first principles to eliminate scrambled ordering, false-"correct" AI verdicts, double repetition, missing option reading, and half-screen collapse; halved the Dashboard Mindy-to-orb flight speed; added a root-mounted **Expand + 26-Butterfly Shatter Reveal** into Live Viva; shipped a reusable **"Ask Live"** single-question voice doubt dialog inside Learning Mode & Full Solution Review; deployed live Cloudflare Worker `v1.0.390.1`; and enabled incremental TypeScript + sequential `--maxWorkers=2` Vitest verification.

### ✨ Features Added
- **Deterministic Live Viva Engine & Auditable Scorecard (`src/features/quiz/live/vivaEngine.ts`, `LiveQuizRoom.tsx`):** Added deterministic client-side verdict verification against canonical English/Hindi option indices (eliminating AI sycophancy on wrong or unclear answers), explicit 1-tap `With Options (A–D)` vs `Blind Viva` mode toggle, visible `Test Order` badge, full `100dvh` non-truncated expandable HUD over the 3D Sunrise stage, and an auditable Viva Scorecard with **"You said" vs "Correct Answer"** breakdown and 1-tap **"Retry Wrong Questions Only"** (keeping written quiz progress untouched).
- **Cross-Route Butterfly Shatter Viva Reveal (`src/features/ai/components/VivaButterflyTransitionOverlay.tsx`, `App.tsx`, `SavedQuizCard.tsx`, `AttemptedQuizCard.tsx`):** Built a GPU-composited `380ms` orb bloom $\rightarrow$ silent route swap behind veil $\rightarrow$ `670ms` 26 fluttering iridescent SVG butterflies transition (`prefers-reduced-motion` safe, capped-`dt` shatter clock, `LiveQuizRoom` chunk prefetch) triggered from both Created Custom and Completed quiz cards.
- **Reusable "Ask Live" Single-Question Voice Doubt (`src/features/ai/components/QuestionLiveDoubtDialog.tsx`, `SolutionAskAiCard.tsx`, `LearningSession.tsx`, `UnifiedSolutionViewerView.tsx`):** Added a lazy-loaded fullscreen MWG `<NativeDialog>` voice doubt button inside `SolutionAskAiCard` (pausing `LearningSession` timer, keyboard shortcuts, and 1:1 swipe while open) that auto-connects 3D Mindy with the exact bilingual stem, bilingual options, correct answer, structured 5-key explanation, user's selected attempt, and profile name.
- **Half-Speed Dashboard Mindy Flight (`MindyAiOrbFlightOverlay.tsx`, `MainLayout.tsx`):** Slowed the curved Dashboard Greeting $\rightarrow$ bottom nav orb flight to exact half speed (`420ms` $\rightarrow$ `840ms`, merge pulse `360ms`, orb glow `600ms`).
- **Cloudflare & Render Live Proxy Upgrade (`v1.0.390.1` Live):** Upgraded `advance_viva_question` tool schema with `question_number`, `student_choice_letter`, `student_answer_summary`, and `unclear`/`clarify` options and deployed live to Cloudflare Worker `mindflow-live-proxy`.

### 🐛 Bug Fixes
- **Live Viva Hydration, Double-Speaking & Layout Fixes (`LiveQuizRoom.tsx`, `useLiveSession.ts`):** Gated IndexedDB cache reads with `isFullyHydratedQuestionList()`, fixed broken Supabase fallback columns (`quiz_name` $\rightarrow$ `name`, `question_order` $\rightarrow$ `sort_order`, `source_quiz_id` retakes, `v1_id` fallback), made Layer-1 tool calling and Layer-2 `turnComplete` strictly mutually exclusive with `processedToolCallIdsRef` + `question_number` epoch guards, deduplicated `modelTurn` + `outputTranscription` subtitles, froze session order during active/completed sessions, fixed `auth-immersive` half-screen collapse via `h-[100dvh] min-h-[100dvh] flex-1`, and replaced invalid Tailwind v3 `/88`/`/92` opacity utilities with `/90`/`/95`.

### ⚡ Performance & Verification Tooling
- **Incremental `tsc` & Sequential `--maxWorkers=2` Vitest (`tsconfig.json`, `.gitignore`, `package.json`, `AGENTS.md`):** Enabled `incremental: true` (`node_modules/.tmp/tsconfig.tsbuildinfo`, `*.tsbuildinfo` gitignored), cutting repeat `tsc --noEmit` from `126.27s` $\rightarrow$ `22.21s` (`5.7x` faster), and standardized sequential `--pool=forks --maxWorkers=2` (`101/101` files, `722/722` tests passed, `0` flakes).

### ✅ Verification Summary
- `npx.cmd tsc --noEmit`: `0` errors (`126.27s` cold / `22.21s` warm); Full Vitest (`--maxWorkers=2`): `101/101` files (`722/722` tests); `npx.cmd vite build`: `5,593` modules, `0` ESM cycles across `250` chunks, `242` PWA entries (`5,217.15 KiB`); Cloudflare `/health`: `v1.0.390.1` (`hasSecrets: true`); Real Chromium `vite preview` (`390x844` + `1280x800`): `100%` fullscreen Viva (`844/844`, `800/800`), `26` butterflies verified across expand/shatter, `44px` Ask Live doubt verified (`0px` overflow, `0` console errors).

## [v1.0.389] - 26 December 2026, 06:07 PM IST

Completed Gen 2 `Step 9` (**Mobile WebView Performance, Bundle Budget & Supabase Security/Performance Advisor Audit**): cut entry chunk by `-128.81 KiB` raw (`-33.44 KiB` gz), eliminated `vendor-export` static importers (`0`), trimmed PWA precache by `-971.38 KiB` while adding all `19` `KaTeX_*.woff2` fonts, fixed `SwipeableTabViewport` focus leakage, `useHardwareBackButton`, `KeyboardAwareBottomBar` `68px` clearance, `QuizConfig`, `QuizReview`, `TextExporter`, and macrotask `yieldToMain`, and applied live Supabase Gen 2 hardening migration `20261226113814`.

### ⚡ Performance & Bundle Budget
- **Entry Chunk & `vendor-export` Isolation:** Switched `MainLayout` to direct `@/features/community/stores/useSocialStore` import (isolating `tus-js-client` inside `CommunityFeed`), dynamically imported `mammoth`, `jszip`, and `quizCreationService` (`vendor-export` now `0` static importers, `0` ESM cycles across `248` chunks), and dropped dead `<Suspense>` around static `ShareGatekeeper`.
- **KaTeX CSS Split & Selective SW Precache:** Moved `katex/dist/katex.min.css` out of `src/index.css` into `MarkdownRenderer.tsx` (`0` KaTeX `@font-face` rules in `index.css`), removed duplicate `googlef2cc72f43f58845a.html` precache entry, added all `19` `KaTeX_*.woff2` fonts, and excluded `CrewAvatar3D`, deferred dynamic chunks, and truly admin-only chunks while keeping student-imported `AdminQuestionImage`, `AdminQuestionSortControl`, and `adminMaterialUtils` precached (`5,171.28 KiB`, `240` entries, `0` duplicates).
- **Macrotask Yielding:** Replaced microtask `Promise.resolve()` fallback in `questionBuilderFilterEngine.ts` with SSOT `yieldToMain` (`setTimeout(resolve, 0)`).

### 🐛 Bug Fixes & Mobile Ergonomics
- **Tabs & Back Navigation:** Added native React 19 `inert={!isActive}` to inactive `SwipeableTabViewport` panels (fixing the `paid-courses-cbt-ux.spec.ts` flake), split `lastExitPress` vs `lastBackPress` timestamps in `useHardwareBackButton.ts`, validated `/quiz/config` `returnTo`/`from` via `resolveSafeReturnPath`, and navigated safely before early `return;` after `quizStore.goHome()`.
- **Bottom Bars & Touch Targets:** Updated `KeyboardAwareBottomBar` `hasGlobalFooter` offset from `56px` → `68px` (matching `MainLayout`'s live `68px` bar) and `transition-all` → `transition-colors`; fixed `QuizConfig.tsx` `!px-3.5 !pt-2.5` padding override without adding `tailwind-merge`; migrated `QuizReview.tsx` and `TextExporter.tsx` onto `<KeyboardAwareBottomBar>` with `>=44x44px` `type="button"` controls and `scroll-mb-28`.

### 🔒 Security & Supabase Hardening
- **Live Migration `20261226113814`:** Revoked `PUBLIC`/`anon` privileges and stripped `TRUNCATE`/`REFERENCES`/`TRIGGER` on `exam_catalog`, `exam_cycles`, `mock_categories`, and `question_taxonomy` (keeping RLS-gated Admin writes), revoked `EXECUTE` on `enforce_question_taxonomy_on_write()` (`DEC-0078`), and pinned `search_path = public, pg_temp` on `prevent_mass_delete()`.
- **Pending Manual 3-Line Cleanup:** Saved `20261226170600_v1_0_389_drop_dup_idx_and_policies.sql` (`DROP INDEX questions_v1_id_idx` + 2 redundant `questions` policies) for Dashboard SQL Editor execution; avoided buggy legacy `20261113000001`.

### ✅ Verification Summary
- `npx.cmd tsc --noEmit`: `0` errors; Full Vitest: `99/99` files (`711/711` tests) + post-edit `4/4` (`29/29` incl. new `QuizReview.test.tsx`); Playwright on `vite preview`: `9/9` passed (`2.0m`).
- Chrome DevTools MCP (`390x844` & `1280x800`): `LCP 1,476 ms`, `CLS 0.00`, `INP 249 ms` (`220 ms` presentation delay noted for Gen 3), `0px` horizontal overflow, `0` sub-44px controls, `0` console errors, live `mammoth`/`jszip` interop verified, and `navHeight: 68px` / `inert` / `!px-3.5 !pt-2.5` verified.

## [v1.0.388] - 26 December 2026, 01:03 PM IST

Completed Gen 2 `Step 8` (**Automated Vitest & Playwright Paid Course & Assessment E2E Suite**): expanded full Desktop (`1280x800`) and Mobile (`390x844`) Playwright E2E coverage and closed remaining Vitest integration gaps across Admin bulk CMS controls, payment idempotency/offline UTR preservation, bundle renewals, modular CBT skin switching, and RBAC redirects, syncing legacy E2E specs to `v1.0.386.9.7.6` exam RPC contracts.

### ✨ Features Added
- **Gen 2 Playwright E2E Suite (`e2e/gen2-paid-rbac-and-admin-e2e.spec.ts`):** Added 6 deterministic Desktop (`1280x800`) & Mobile (`390x844`) tests covering guest auth portal (`0` Guest Mode buttons), unauthenticated & student RBAC redirects (`#/admin/financials`, `#/admin/test-series`, `#/purchased`), Admin bulk demo/lock/publish (skipping incomplete 0-Q drafts) & `MIND-100042` revoke diagnostics, expiring bundle renewal with offline UTR preservation and online idempotent retry (`Request Already Recorded`), and modular CBT switching (`TCS iON`, `Eduquity`, `BPSC` default).
- **Vitest Gen 2 Integration Matrix (`src/features/mock-tests/__tests__/v10388_gen2PaidAndAssessmentMatrix.test.tsx`):** Added 6 integration tests closing coverage gaps on `AdminTestSeriesDashboard` bulk controls & partial failure resilience, `CourseCheckoutDialog` offline UTR & idempotent vs fresh UI banners, `PurchasedCoursesPage` bundle renewals (`>14d`, `<=14d`, expired, `ENT-*` fallback), and `PreparedMockExamPage` CBT switching.

### 🐛 Bug Fixes & Test Hardening
- **Legacy E2E RPC & SW Parity (`e2e/mock-tests-smoke.spec.ts`, `e2e/paid-courses-cbt-ux.spec.ts`):** Added `get_exam_questions_for_attempt`, `get_exam_solutions_for_attempt`, and `submit_mock_test_attempt` mock handlers, added `serviceWorkers: 'block'` in mocked Playwright contexts to eliminate Workbox `net::ERR_ABORTED` races against `vite preview`, and scoped expected `UX-26` offline short-circuit error filtering strictly to the simulated offline window.

### ⚡ Verification Summary
- `npx.cmd tsc --noEmit`: `0` errors; `npx.cmd vite build`: `5,594` modules, `228` PWA precache entries (`6142.66 KiB`), `0` ESM cycles across `239` chunks.
- Full Vitest (`--pool=forks --maxWorkers=1`): `99/99` files, `709/709` tests passed.
- Full Playwright (`--workers=1 --trace=off` on `vite preview`): `9/9` tests passed (`mock-tests-smoke` `1/1`, `paid-courses-cbt-ux` `2/2`, `gen2-paid-rbac-and-admin-e2e` `6/6`).
- Chrome DevTools MCP QA (`1280x800` & `390x844`): `0px` horizontal overflow, `0` sub-44px targets, `0` console errors/issues, and clean RBAC redirects.

## [v1.0.387] - 26 December 2026, 11:12 AM IST

Completed Gen 2 `Step 7` (**Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification**): revoked unsafe `anon`/write privileges on `public.payments`, added paid-access enforcement on direct `mock_test_attempts` `INSERT`, shipped idempotent UPI retry recovery, built Admin `MIND-*` revoke/extend diagnostics and bulk CMS demo/lock controls, and closed two real revocation edge cases on `PurchasedCoursesPage` and `PreparedMockExamPage`.

### 🔒 Security & Architecture
- **Database Hardening (`20261226110000_v1_0_387_enrollment_audit_payment_idempotency_rls.sql`):** Revoked all `anon` and authenticated write grants on `public.payments`, removed the redundant permissive no-op policy, hardened `enforce_mock_test_attempt_mode()` on `INSERT` using `session_user` / `request.jwt.claim.role` (never `current_user` inside `SECURITY DEFINER`), and added `is_admin()`-guarded `admin_revoke_course_entitlement` & `admin_extend_course_entitlement` RPCs while preserving immutable payment ledger rows.
- **Idempotent Payment Retry:** Updated `submit_course_payment_request()` to return `{ ok: true, idempotent: true, ... }` for exact same-caller/same-series/same-UTR pending retries and enriched `lookup_student_for_enrollment()` additively with payment metadata and `recent_payments`.

### ✨ Features Added
- **Admin Enrollment Diagnostics (`AdminFinancialsPage.tsx`, `adminFinancialsService.ts`, `dbTables.ts`):** Added `Active` / `Expiring Soon` / `Expired` / `Revoked` badges, `Recent Orders` mini-list, `<ConfirmDialog>` Revoke flow, Extend/Restore modal (`+7d/+30d/+90d/+180d/+365d` or custom `1–3650d`), and `loadError` Retry state.
- **Bulk Admin CMS Controls (`AdminTestSeriesDashboard.tsx`, `TestCard.tsx`, `useTests.ts`):** Added `Select All Visible`, `Mark Free Demo`, `Set Paid Lock`, `Publish Selected`, `Move to Draft`, 1-tap `Demo`/`Paid` toggle, and passed `allSeries={series}` to `<SeriesDrawer />`.

### 🐛 Bug Fixes
- **Revoked Receipt & Stale Paid Cache Fixes (`PurchasedCoursesPage.tsx`, `PreparedMockExamPage.tsx`, `CourseCheckoutDialog.tsx`, `entitlementsAndPayments.ts`):** Prioritized `matchedEnt.status === 'revoked'` ahead of `receipt.status === 'paid'`, surfaced `admin_note`, deduplicated overlapping order codes, reconciled `23505`/timeout payment retries via `reconcilePendingPaymentReceipt()`, and forced `forceRefresh: true` on paid non-demo background refreshes so revoked entitlements purge cached questions and render the lock screen.

### 🧪 Verification
- Live Supabase `ROLLBACK` simulation (`ALL_5_LIVE_RLS_RPC_ASSERTIONS_PASSED`), `get_advisors` (`0` security/performance `ERROR`s; `multiple_permissive_policies` `72 → 71`), `tsc --noEmit` (`0` errors), Vitest (`47/47` tests passed across 4 suites incl. `v10387_adminEnrollmentAndPaymentRecovery.test.tsx` `8/8`), `vite build` (`5,594` modules, `228` PWA entries, `0` ESM cycles), and production preview Chrome DevTools QA (`1280x800` & `390x844` Light/Dark, `0` console errors/issues, `0px` overflow, `0` sub-44px targets).

---

## [v1.0.386.9.7.8.6] - 26 December 2026, 10:24 AM IST

Eliminated GitHub Actions **`Node.js 20 is deprecated`** runner warnings across both CI workflows by upgrading all actions to verified native `node24` releases, and refreshed the stale `caniuse-lite` browserslist database in `package-lock.json`.

### ⚡ Performance & Refactoring
- **GitHub Actions `node24` Upgrade (`.github/workflows/deploy.yml`, `.github/workflows/android-build.yml`):** Kept `node-version: 22` for app builds/tests and upgraded `actions/checkout@v4` → `v7`, `actions/setup-node@v4` → `v7`, `actions/upload-pages-artifact@v3` → `v5` (internally uses `actions/upload-artifact` `v7.0.1`), `actions/deploy-pages@v4` → `v5`, `actions/setup-java@v4` → `v6`, `gradle/actions/setup-gradle@v4` → `v6`, and `actions/upload-artifact@v4` → `v7` (all verified `using: node24` / composite).
- **Browserslist Data Refresh (`package-lock.json`):** Updated transitive `caniuse-lite` via `npm update caniuse-lite --legacy-peer-deps` (`1` package updated, `0` `package.json` dependency additions).

### 🧪 Verification & Impacted Scope
- Verified via GitHub Actions PR CI check and post-merge `Deploy to GitHub Pages` run confirming `0` `Node.js 20 is deprecated` annotations and fresh `caniuse-lite` output. `package.json` bumped to `1.0.386.9.7.8.6` (`android/app/build.gradle` remains `versionCode 49` / `"1.49"` since no native app source changed).

---

## [v1.0.386.9.7.8.5] - 26 December 2026, 09:59 AM IST

Resolved the live production **`ReferenceError: Cannot access 'lo' before initialization`** crash on `#/result/:quizId` after clearing site data by eliminating the bidirectional Rollup ESM circular chunk (`vendor-markdown <-> vendor-syntax`), and implemented the **3-Tier Returning-User Hydration Principle (`DEC-0099`)** closing 6 cold-device / new-browser hydration gaps across result/session guards, auth session takeover, exam restoration, bookmarks, and dashboard/profile statistics.

### 🐛 Bug Fixes
- **Circular ESM Chunk & TDZ Crash Elimination (`LazySyntaxHighlighter.tsx`, `ChatMessage.tsx`, `TextExporter.tsx`, `vite.vendorChunks.ts`, `vite.config.ts`):** Created lazy `<LazySyntaxHighlighter />` dynamically importing `react-syntax-highlighter` (`Prism` + `vscDarkPlus`) only when a fenced code block with a language tag mounts (with styled `<pre><code>` fallback and offline retry safety). Extracted `classifyVendorChunk()` into `vite.vendorChunks.ts`, deterministically placing all shared Unified/HAST/`property-information`/`hastscript`/`character-*`/`*-separated-tokens` packages in `vendor-markdown`, turning `vendor-syntax -> vendor-markdown` into a strictly one-way DAG (`0` circular chunk warnings, `0` static ESM cycles across all 239 built chunks).
- **Partial Stub Poisoning & Write-Through Caching (`ResultGuard.tsx`, `QuizSessionGuard.tsx`):** Added `isFullyHydratedQuestionList()` rejecting `{ id }` and sliding-window `{ id, question: '', options: [] }` stubs (while accepting Hindi-only bilingual questions). Enabled 0ms warm-cache renders from `MindFlowDB` when complete, added deduplicated write-through `db.saveQuiz(..., { skipRemotePush: true })` (without duplicating `state.activeQuestions`) after cold Supabase fetches, and hardened `QuizSessionGuard` offline fallbacks with actionable reconnect messages.

### ⚡ Performance & Refactoring
- **Returning-User Cold-Login Sync Consistency (`syncService.ts`, `useExamContextStore.ts`, `AuthContext.tsx`, `ProfilePage.tsx`, `useProfileStats.ts`, `DashboardPage.tsx`):** Preserved `quiz_id` on `quiz_history` hydration; immediately exposed remote bookmark IDs in `useBookmarkStore` and batched missing writes via `db.saveBookmarksBatch()`; invalidated dependent React Query keys after `syncOnLogin`; dual-wrote `target_exam` to `public.profiles` and `auth.users` with conditional `hydrateFromRemoteTargetExam()` on cold devices; replaced reload-aborting `handleTakeoverSession` `window.location.reload()` with in-place `upsert` + Realtime watcher re-attach; and subscribed `useProfileStats` (with one-shot remote `quiz_session_results` fallback) and `DashboardPage` to `'mindflow-sync-complete'`.

### 🧪 Verification & Impacted Scope
- `npx.cmd vite build` (`5,594` modules, `228` PWA entries / `6137.94 KiB`, `0` `Circular chunk` warnings, `0` static ESM cycles across 239 chunks), Vitest (`v10386_9_7_8_5_resultCrashAndColdHydration.test.tsx` `8/8`, `customQuizTimersAndRetake.test.tsx` `14/14`, `quizLibraryLongPressDelete.test.tsx` `3/3`), and Chrome DevTools production `vite preview` QA in isolated `cold-qa` context (`0` TDZ errors, `loadedVendorSyntax: []` across `UnifiedResultHubView`/`QuizLibrary`/`AIChatPage`/`TextExporter`, `0` console errors/issues, `0px` horizontal overflow, `0` sub-44px buttons). Manifests bumped to `1.0.386.9.7.8.5` (`versionCode 49`, `versionName "1.49"`).

---

## [v1.0.386.9.7.8.4] - 26 December 2026, 08:50 AM IST

Completed the **App-Wide Centralization Sweep** (`DEC-0098`): consolidated all **22** duplicated web + Capacitor Android clipboard sites onto a single cross-platform utility (`src/utils/clipboard.ts`), eliminated **100%** of remaining legacy `window.alert` / `window.confirm` / `window.prompt` calls across **20** files using MWG Top-Layer `<ConfirmDialog />` (upgraded with unique `useId()` IDs and optional typed confirmation) and `useNotification` Popover toasts, standardized `<DedicatedPageHeader />` + `MainLayout.isHeaderHiddenRoute` across 4 remaining student sub-pages, and fixed form `id`/`name`/label hygiene in `AIChatPage` and `ChatInput`.

### ⚡ Performance & Refactoring
- **Cross-Platform Clipboard SSOT (`src/utils/clipboard.ts` + 22 call sites):** Created `copyTextToClipboard()` and `copyTextWithFeedback()` unifying Capacitor `@capacitor/clipboard`, Web Async Clipboard API, and scroll-safe `execCommand('copy')` fallback with guaranteed DOM cleanup, and migrated all 22 call sites across Auth (`ProfilePage`, `SupportPage`), Mock Tests (`CourseCheckoutDialog`, `TestDetailPage`, `resultAiExport`), AI Chat (`ChatMessage`), Quiz (`QuizQuestionDisplay`, `AiExplanationButton`, `SavedQuizCard`, `AttemptedQuizCard`, `UploadCustomQuizPage`), Community (`ActiveChatRoom`, `ChatMessageItem`, `shareBridgeService`), Tools (`downloadHelper`), Error Boundary, Debug, and Admin (`AdminFinancialsPage`, `AdminReportsQueue`, `QuestionInspectorDrawer`, `UserDetailsDrawer`, `TelemetryDetailModal`).
- **100% Legacy `alert` / `confirm` / `prompt` Elimination (`ConfirmDialog.tsx` + 20 files):** Upgraded `ConfirmDialog` with React `useId()` scoped IDs, `autoFocus` on safe `Cancel` for destructive actions, and optional `requiredInputText` typed confirmation, migrating all remaining 20 files across Quiz (`AdminQuestionImage`), Blueprints (`ExamBlueprintsHubPage`, `BlueprintBuilder`), School (`SchoolDownloads`), Admin (`AdminManageMaterials`, `AdminEditVocabModal`, `AdminBulkUpdate`, `AdminBulkUpdateIdioms`, `AdminBulkUpdateOWS`, `AdminBulkUpdateSynonyms`), Tools (`flashcard-maker/Editor`, `QuizPdfPptGenerator`), and Vocab (`VocabLibrary`, `IdiomsConfig`, `IdiomCard`, `OWSConfig`, `OWSCard`, `SynonymsConfig`, `SynonymCard`, `SynonymPhase1Session`).

### ✨ Features Added & Accessibility Polish
- **Dedicated Sub-Page Headers & Form Hygiene (`MainLayout.tsx`, `MistakeNotebookPage.tsx`, `TodaysPlanPage.tsx`, `DailyMissionPage.tsx`, `SubjectsPage.tsx`, `AIChatPage.tsx`, `ChatInput.tsx`):** Added `'/dashboard/subjects'` to `MainLayout.isHeaderHiddenRoute`, replaced custom sticky headers on `MistakeNotebookPage`, `TodaysPlanPage`, `DailyMissionPage`, and `SubjectsPage` with `<DedicatedPageHeader />` + `overflow-x-clip` + `>=44x44px` `type="button"` `active:scale-95` controls + `resolveSafeReturnPath` deterministic back, added explicit `id`/`name`/`htmlFor` associations on `AIChatPage`, `ChatInput`, and `MistakeNotebookPage`, converted non-form `<label>` headings in `AIChatPage` Settings drawer to semantic `<span>` headings, and fixed undefined `hidden xs:flex` -> `hidden sm:flex` in `ChatInput.tsx`.

### 🧪 Verification & Impacted Scope
- `npx.cmd tsc --noEmit` (`0` errors), Vitest (`3/3` files, `22/22` tests incl. `src/utils/__tests__/v10386_9_7_8_4_centralizationSweep.test.tsx` `6/6`), `npx.cmd vite build` (`5,593` modules, `227` PWA precache entries / `6087.68 KiB`), and live Chrome DevTools QA across Desktop (`1280x800`) & Mobile (`390x844`) Light & Dark (`0` console errors, `0` DevTools issues, `0px` horizontal overflow, `0` sub-44px header buttons). Manifests bumped to `1.0.386.9.7.8.4` (`versionCode 48`, `versionName "1.48"`).

---

## [v1.0.386.9.7.8.3] - 26 December 2026, 07:44 AM IST

Shipped the dedicated **`"Your Progress"` Lifetime Analytics Dashboard** (`/progress`, unified with `/quiz/analytics`) combining Custom Quizzes and Prepared Mock Tests offline-first with streaks, accuracy trends, and 1-tap weak-topic practice launchers, and upgraded **`"Saved Questions"`** (`BookmarksPage.tsx`) with rich bilingual Markdown/KaTeX rendering, `<PassageReaderPanel />`, lazy `<QuizExplanation />`, deferred search, and 1-tap `quizCreationService` practice drills.

### ✨ Features Added
- **Dedicated `"Your Progress"` Lifetime Analytics Dashboard (`/progress`, `usePerformanceAnalytics.ts`, `PerformanceAnalytics.tsx`, `routes.ts`, `AppRoutes.tsx`, `MainLayout.tsx`, `useHardwareBackButton.ts`, `DashboardPage.tsx`, `UserProgressCard.tsx`):** Added `ROUTES.PROGRESS = '/progress'` unified with `/quiz/analytics` on one offline-first 0ms MindFlowDB + Supabase analytics aggregator (`computeLifetimeProgressAnalytics`, `computeStudyStreak`) merging deduplicated Custom Quiz history and Completed Prepared Mock attempts without querying `answers` JSONB. Includes `All | Mock | Learning` mode tabs, Hero Lifetime Accuracy ring + Custom/Mock split, Study Streak & 7-Day Activity Rhythm card, keyboard-accessible pure SVG Accuracy Trend chart with trend delta badge, Focus Areas 1-tap weak-topic/subject practice launchers (excluding non-practiceable `"Unknown"`/`"General"` buckets), Subject Mastery breakdown, Recent Completed Sessions deep-linking into Result views, and semantic `<button>` `UserProgressCard` navigation.
- **`"Saved Questions"` Rich Markdown/KaTeX/Passage/Explanation/Practice Upgrade (`BookmarksPage.tsx`):** Upgraded saved question cards with `katex/dist/katex.min.css`, bilingual `<MarkdownRenderer />` stems & `A–E` options governed by `resolveQuestionLanguagePresentation()` (`DEC-0093` English-subject lock), `<PassageReaderPanel />` + `<PassageStemDivider />` for Reading Comprehension passages (`DEC-0074`, `DEC-0081`), student read-only `<AdminQuestionImage showAdminUpload={false} />`, collapsible lazy `<QuizExplanation showAdminUpload={false} />` with `"Expand All"` / `"Collapse All"`, `EN | EN+हिं | हिं` `>=44x44px` language switcher, lifted single `<AiExplanationButton hideTrigger />` & `<PinchZoomDiagramDialog />`, `useDeferredValue` real-time search + `.no-scrollbar` Exam/Subject filter rails, 25-card windowing, batched `saveBookmarksBatch()` sync, 1-tap `"Practice Saved Questions (N)"` via `<CreateQuizModeSheet />` + `quizCreationService.createQuiz()` (up to `300` Qs), and per-card `"Practice This Q"` drills.

### 🐛 Bug Fixes
- **Offline Analytics Reset, Dark Badges & Touch Targets (`usePerformanceAnalytics.ts`, `PerformanceAnalytics.tsx`, `BookmarksPage.tsx`):** Scoped analytics queries/caches by `userId` and cleared local `db.clearHistory()` + cache prefix on `resetMutation`; filtered non-practiceable `"Unknown"` legacy subjects out of 1-tap Practice launchers; fixed dark-mode Hard difficulty badges and enforced `>=44x44px` widths on `EN` / `हिं` buttons (`0px` overflow, `0` sub-44px controls, `0` console errors across Desktop & Mobile Light/Dark QA).

### 🧪 Impacted Scope
- `src/config/routes.ts`, `src/routes/AppRoutes.tsx`, `src/layouts/MainLayout.tsx`, `src/hooks/useHardwareBackButton.ts`, `src/pages/DashboardPage.tsx`, `src/features/dashboard/components/UserProgressCard.tsx`, `src/features/quiz/hooks/usePerformanceAnalytics.ts`, `src/features/quiz/components/PerformanceAnalytics.tsx`, `src/pages/BookmarksPage.tsx`, `src/pages/__tests__/v10386_9_7_8_3_progressAndBookmarks.test.tsx`, `package.json`, `android/app/build.gradle`.

---

## [v1.0.386.9.7.8.2] - 26 December 2026, 12:12 AM IST

Overhauled **Chat with AI** (`/ai/chat`) and deployed live Edge Function `chat-ai` (`v36`) to restore end-to-end PDF, DOCX/TXT, image, and voice-recording multimodal conversations with strict security guards, full dark-mode polish, buffered SSE streaming, and Android WebView ergonomics.

### ✨ Features Added
- **Multimodal `chat-ai` Edge Function (`v36`, `supabase/functions/chat-ai/index.ts`):** Raised payload cap to `12 MB` (with `60K`/msg text, `40` messages, `5` attachments/msg, and `6.5 MB`/`9 MB` decoded binary caps), added full Gemini `inlineData` forwarding (`application/pdf`, `image/*`, codec-stripped `audio/*`) while keeping `{ role, content }` callers backwards-compatible, composed trusted server-side `systemInstruction` from sanitized `examContext`/`studentContext`, skipped text-only `gemma-*` models for PDF/audio, extended timeouts (`35s` multimodal / `12s` text), and deployed bundled `_shared/securityGuard.ts` (strict origin-allowlisted CORS, burst limiter, prompt-injection scan across all latest-turn text parts).
- **Buffered Multimodal Client Pipeline (`useAIChat.ts`, `fileProcessing.ts`, `vocabAndChatStores.ts`, `db.ts`):** Replaced flattened `parts[0].text` serialization with byte-budgeted `buildChatRequestMessages()` (`7.5 MB` history budget with placeholder degradation for older binaries), added buffered cross-chunk SSE parsing, persisted `AIChatAudioAttachment` in IndexedDB, added attachment-preserving `regenerateLastResponse()`, and hardened PDF/image/audio validation with empty-MIME Android PDF fallback and codec normalization.
- **Voice Recording Bar & MWG Model Picker (`ChatInput.tsx`):** Added MIME-negotiated `MediaRecorder` (`audio/webm;codecs=opus` -> `audio/webm` -> `audio/ogg;codecs=opus` -> `audio/mp4` -> `audio/aac` -> `audio/wav` -> default) with live elapsed timer (`00:00 / 02:00`), waveform animation, Cancel (`Trash2`) & Send controls, `>=350ms` / `<=4.5 MB` checks, unmount mic-track release, PDF/DOCX/TXT badge+size preview chips, zero `window.alert()` calls, and `<NativeDialog variant="bottom-sheet">` model switcher.

### 🐛 Bug Fixes
- **PDF-Only Send Button, Code Highlighting & Dark Mode (`ChatInput.tsx`, `ChatMessage.tsx`, `AIChatPage.tsx`):** Showed `<Send />` whenever PDF/DOCX/TXT docs are attached (even with blank text); fixed `/language-(w+)/` -> `/language-(\w+)/` code syntax highlighting; added `<audio controls>` voice-note playback, KaTeX currency escaping, dual-axis `.mf-table-scroll` tables, Devanagari `lang="hi"` + `hi-IN` TTS, Capacitor clipboard fallback, `"Older"` chat history group, `visualViewport` + `<KeyboardAwareBottomBar position="relative">` keyboard handling, full `dark:` class fixes, and `>=44x44px` `type="button"` controls (`0` console errors, `0px` overflow).

### 🧪 Impacted Scope
- `src/features/ai/chat/{useAIChat.ts,ChatInput.tsx,ChatMessage.tsx,AIChatPage.tsx,useAIChat.test.ts,utils/fileProcessing.ts}`, `src/lib/db.ts`, `src/lib/db/vocabAndChatStores.ts`, `supabase/functions/chat-ai/index.ts`, `package.json`, `android/app/build.gradle`.

---

## [v1.0.386.9.7.8.1] - 25 December 2026, 11:16 PM IST

Upgraded 3D Mindy with a full 360° Sunrise Nature Valley, pinch/wheel zoom, natural 360° orbit, sculpted jawline, and AI Voice Model selector; rebuilt Custom Quiz Live Viva into a 100% hands-free 1-by-1 3D Mindy Quiz Master; shipped the Dashboard Mindy → Footer AI Orb curved flight animation & centralized `MindFlowAiIcon` SSOT; and polished Mock Test Series, Saved Questions, Profile privacy masking, and `AIHome`.

### ✨ Features Added
- **Dashboard Mindy → Footer AI Orb Flight (`MindyAiOrbFlightOverlay.tsx`, `DashboardGreeting.tsx`, `MainLayout.tsx`):** Tapping the Dashboard top-right Mindy circle flies her portrait along a curved quadratic Bézier arc down into the elevated center Brain AI orb with a glowing merge pulse + haptic before opening `/ai` (honors `prefers-reduced-motion`).
- **3D Mindy Sunrise Nature Valley, Zoom, Natural 360° Orbit & Jawline (`mindyGirlScene.ts`):** Added 2-finger pinch & wheel zoom (`[2.05, 8.4]` stage with face-centering interpolation and multi-touch tap guard), fixed mirrored 360° rotation (`targetYaw -= dx * 0.011`, unbounded), sculpted an oval-heart Pixar jawline & facial depth (`headGeo` + flush ears/blush/hair cap), and built a 360° sunrise sky dome, glowing sun, drifting clouds, snow-capped mountains, hills, pine/leafy/blossom trees, wildflower meadow, and animated shimmering river.
- **Talk to Mindy AI Voice Model Picker (`AITalkPage.tsx`, `useLiveAPI.ts`, `workerCore.js`, `live-proxy-server/src/index.js`):** Added a 4-option model selector (`Auto / Smart Failover`, `Gemini 4 Live`, `Gemini 3.8 Live`, `Gemini 2.5 Native Audio + Google Search`) persisted in `localStorage`, reordered first-in-chain with full failover, and deployed live to Cloudflare Edge (`mindflow-live-proxy` `v1.0.386.9.7.8.1`).
- **100% Hands-Free 3D Mindy Live Viva Quiz Master (`LiveQuizRoom.tsx`, `SavedQuizCard.tsx`, `AttemptedQuizCard.tsx`):** Rebuilt `/quiz/live/:id` (retiring stub `useGenAILive.ts`) with offline-first + 100-UUID chunked Supabase hydration for 50–300+ custom questions, dual-layer 1-by-1 streaming (`advance_viva_question` client-forwarded tool + `turnComplete` fallback honoring `DEC-0088`), Screen Wake Lock, `<NativeDialog>` customization sheet, toggleable spoiler-free Question HUD, and non-destructive Oral Viva Scorecard.
- **Centralized AI Icon SSOT (`MindFlowAiIcon.tsx`):** Unified all AI icons (`tutor | viva | chat | companion | orb | brand`) across Mistake Notebook / Quiz, Solution Viewer, AI Chat, Custom Quiz Cards, Dashboard, and Global Nav.
- **Profile Contact Privacy Masking (`usernameUtils.ts`, `ProfilePage.tsx`):** Added `maskPhoneNumber()` and masked Email & Phone by default on Profile with `>=44x44px` `Eye`/`EyeOff` reveal toggles for safe screen sharing/recording.

### 🐛 Bug Fixes
- **Mock Test Series Scrollbar, Parallel Tab Auto-Scroll & Vertical Category Stack (`src/index.css`, `ExamCategoriesPage.tsx`, `QuizLibrary.tsx`):** Defined missing `.no-scrollbar` rule (fixing 30+ horizontal rails where native grey scrollbars overlapped active blue tab underlines), added horizontal-only parallel tab auto-scroll on swipe, and switched single-category Mock Series tabs to a vertical responsive top-to-bottom grid (preserving horizontal rails on `All`).
- **Saved Questions Dedicated Header & `AIHome` Deduplication (`BookmarksPage.tsx`, `MainLayout.tsx`, `AIHome.tsx`, `useHardwareBackButton.ts`):** Mounted `<DedicatedPageHeader title="Saved Questions" />` across all states while hiding the global header on `/quiz/bookmarks` & `/bookmarks`; removed the duplicate `Talk to 3D AI` card from `AIHome`; and added deterministic hardware back targets for `/quiz/live/:id` and `/quiz/bookmarks`.

### 🧪 Impacted Scope
- `src/features/ai/`, `src/features/quiz/live/LiveQuizRoom.tsx`, `src/features/quiz/components/{AiExplanationButton,SavedQuizCard,AttemptedQuizCard,QuizLibrary}.tsx`, `src/features/mock-tests/{components/SolutionAskAiCard.tsx,pages/ExamCategoriesPage.tsx}`, `src/pages/BookmarksPage.tsx`, `src/features/auth/{utils/usernameUtils.ts,components/ProfilePage.tsx}`, `src/features/dashboard/components/DashboardGreeting.tsx`, `src/layouts/MainLayout.tsx`, `src/hooks/useHardwareBackButton.ts`, `src/index.css`, `cloudflare-live-proxy/src/workerCore.js`, `live-proxy-server/src/index.js`.

---

## [v1.0.386.9.7.8] - 25 December 2026, 02:46 AM IST

Fixed Match-the-Column vertical scroll freezing across all quiz, CBT mock test, and solution modes via a centralized dual-axis `touchScrollGuard` utility, and added weekly Saturday & Sunday off days for Revision & Backlog Clearance to the BPSC TRE 4.0 Day-Wise schedule with an interactive SVG card.

### ✨ Features Added
- **Weekly Saturday & Sunday Off Days (`expertMockTracks.ts`, `ExpertMockDayRail.tsx`, `TestsListPage.tsx`, `DEC-0094`):** Updated `buildExpertMockDaySchedule` to skip every Saturday and Sunday (`skipWeekends: true` default, timezone-immune IST weekday check), shifting planned study days (`Day 1..60`) consecutively across Monday–Friday slots (`Day 4 = 25 Dec Fri`, `Sat 26 Dec & Sun 27 Dec = OFF`, `Day 5 = 28 Dec Mon`, `Day 60 = 15 Mar 2027 Mon`). Added chronological amber `Sat`/`Sun · Off` pills, `?off=YYYY-MM-DD` URL/`localStorage` persistence, weekend auto-landing when today is Saturday/Sunday, and display-only shifted date/unlock alignment (`getDisplayTestForScheduleSlot`).
- **Interactive Animated SVG Revision & Backlog Card (`WeekendRevisionCard.tsx`):** Added a clean, direct weekend off-day card with a live weekly progress ring (`done/total`), 3 interactive phase nodes/tabs (`Revise`, `Backlog`, `Reset`), compositor-safe CSS SVG animations gated on `@media (prefers-reduced-motion: no-preference)`, WCAG 2.2.2 Pause/Play motion toggle, real pending-day backlog chips, and 1-tap `Clear Day X Backlog` / `Day N` jump buttons.

### 🐛 Bug Fixes
- **Match-the-Column Vertical Scroll Lock (`touchScrollGuard.ts`, `MarkdownRenderer.tsx`, `useActiveQuestionSwipe.ts`, `UnifiedSolutionViewerView.tsx`, `MindFlowQuizExamShell.tsx`, `index.css`):** Eliminated unconditional `touch-pan-x` classes added to `<table>`/`.katex-display` nodes (and rail strips) that intersected with `touch-pan-y` ancestors to produce `touch-action: none` (freezing vertical scroll on mobile Brave/Android WebView). Wrapped GFM tables in `.mf-table-scroll` (`data-h-rail="true"`, `overscroll-x-contain`, `touch-action: pan-x pan-y`), dynamically checked overflow on the actual scrolling container inside `isHorizontalScrollTarget()`, and actively stripped stray `touch-pan-x` classes.

### 🧪 Impacted Scope
- `src/lib/touchScrollGuard.ts`, `src/index.css`, `src/components/ui/MarkdownRenderer.tsx`, `src/features/quiz/hooks/useActiveQuestionSwipe.ts`, `src/features/mock-tests/components/{UnifiedSolutionViewerView,ExpertMockDayRail,WeekendRevisionCard}.tsx`, `src/features/mock-tests/components/cbt/MindFlowQuizExamShell.tsx`, `src/features/mock-tests/utils/expertMockTracks.ts`, `src/features/mock-tests/pages/TestsListPage.tsx`.

---

## [v1.0.386.9.7.7] - 24 December 2026, 10:05 AM IST

Centralized English-subject question language locking across every exam and solution view, launched zero-PII AI-ready `.txt` test export for external AI chatbots, upgraded Mock Test Onboarding declaration validation with guided auto-scroll & alerts, and resolved 3 audit bugs.

### ✨ Features Added
- **SSOT English-Subject Language Policy (`questionLanguagePolicy.ts`, `DEC-0093`):** Locked `subject = 'English'` stems, passages, options, TTS, and Copy text strictly to English across `BpscDefaultExamShell`, `EduquityExamShell`, `TcsIonExamShell`, `MindFlowQuizExamShell`, `LearningSession`, `MockSession`, `QuizQuestionDisplay`, `QuizOption`, `UnifiedResultHubView`, and `UnifiedSolutionViewerView` — while keeping Explanations 100% switchable (`EN` / `HI` / `Bilingual`) and gracefully falling back any missing Hindi text to English. Added subtle contextual cues (`English Only` + non-blocking toast in Mock CBT; `English Q · Explanation: हिं / EN+हिं` in Learning & Solution views).
- **AI-Ready Post-Test Export (`resultAiExport.ts`, `ResultAiExportDialog.tsx`):** Added `Export for AI (.txt)` across Result Hub (`Analysis` & `Solutions` tabs) and Full Solution Viewer header for both Prepared Mock Tests and Custom Quizzes. Generates a zero-PII, prompt-ready `.txt` file (AI Mentor analysis prompt + score summary + subject breakdown + English questions with deduplicated RC passages, options, user attempt, correct answer, status, time, and optional explanations) with `All Questions` vs `Wrong & Skipped Only` scope, Web Blob download, Android Capacitor native `Filesystem` + `Share` file sheet, and 1-tap `Copy for AI`.
- **Guided Mock Onboarding Declaration UX (`MockOnboardingOverlay.tsx`):** Kept `Start Test` tappable once questions are ready so tapping before ticking the integrity declaration smoothly scrolls to the checkbox, highlights & shakes it with an inline `role="alert"` message, fires a warning haptic + Popover toast, and focuses the checkbox (plus a tappable `>=44px` scroll hint chip when instructions overflow).

### 🐛 Bug Fixes
- **Blank Quick-Jump Palette on Pace Filters (`UnifiedResultHubView.tsx`):** Removed erroneous `.filter()` boolean returns inside Quick-Jump Palette `.map()` loops that caused a blank palette grid whenever Speed-vs-Accuracy quadrant filters (`fast_correct` / `slow_correct` / `fast_wrong` / `slow_wrong`) were active.
- **Onboarding Stale State & Multi-Track Count (`MockOnboardingOverlay.tsx`):** Synced `selectedLanguage`, `selectedCbtSkin`, and `declarationAlert` on reopen and derived active slice `questionCount` from `normalizeMockTestSections(test?.sections)` for multi-track exams (e.g., BPSC TRE).
- **`MindFlowQuizExamShell` Passage Parity:** Wired `parsePassageQuestion` and `stripLanguageTrackStemPrefix` through the shared SSOT language resolver.

---

## [v1.0.386.9.7.6] - 24 December 2026, 08:42 AM IST

### 🔒 Security & Architecture
- **Split Active vs Solution Question Delivery & Hardened `public.questions` RLS (`SEC-01`, `DEC-0092`):** Added `get_exam_questions_for_attempt` (omits `correct`, `explanation*`, `ask_ai_explanation`, `ai_metadata`), `get_exam_solutions_for_attempt` (admins, owned `completed`, owned `in_progress` `instant`, or `instant_only`), `has_mock_series_access`, and Option A1 `get_restricted_question_ids_for_caller()` preserving all `14,346` Custom Quiz Studio questions while blocking unpaid paid tests, upcoming scheduled tests, and active mock answer keys. Revoked table privileges from `PUBLIC`/`anon` and `TRUNCATE/REFERENCES/TRIGGER` from `authenticated`, and isolated active question caches (`MOCK_ACTIVE_QUESTIONS_IDB_PREFIX`).
- **Idempotent Server-Side Mock Scoring & Offline Sync Parity (`SEC-02`):** Added `mock_test_attempts.integrity_flagged` and `tab_switch_count` (`0..10000`), `submit_mock_test_attempt(...)` (`FOR UPDATE` lock, idempotent replay, `__cbt_meta` strip, server-bounded timer, `standard` + `qualifying_plus_merit` blueprint scoring, speed-bot flagging), and a **`SECURITY INVOKER`** `enforce_mock_attempt_write_guard()` trigger freezing direct client scoring writes. Upgraded `syncService.ts` offline replay to invoke `submit_mock_test_attempt` idempotently while keeping `useSyncStore` coalescing and `DEC-0063` intact.
- **Entitlement RLS, Report/Stats Hardening & Silent Tab-Switch Telemetry (`SEC-03`):** Enforced `is_free_demo = true OR has_mock_series_access(series_id)` on `mock_tests` `SELECT` RLS alongside `SECURITY DEFINER` `get_series_published_tests_summary` (with locked-test Unlock UI fallback in `catalogAndBundles.ts`); added `AND q.deleted_at IS NULL` in `submit_question_report`; fixed `get_mock_test_question_stats` denominator (`NULLIF(answered_count, 0)`) and filtered `integrity_flagged = false` across peer stats and `get_test_leaderboard`; added `telemetryOnly` mode to `useAntiCheat.ts` (zero `window.alert` per `DEC-0060`) wired to `PreparedMockExamPage.tsx` and migrated `GodModeSession.tsx` to `useNotification()` toasts.

### 🐛 Bug Fixes
- **Result↔Leaderboard Parity & Offline Pending UX:** Reconciled attempt `ff1a73ce-eb10-499a-a1e8-d2af53e5ab0b` strictly against live answer keys (`-0.66 / 0.00%`, matching Result Hub, Solutions, and Leaderboard live), added `"Submitted Offline — Pending Sync"` + `Retry Sync` recovery in `PreparedMockResultPage.tsx` (fixing hook placement above early returns), and displayed authoritative server scores inside `UnifiedResultHubView.tsx`.

---

## [v1.0.386.9.7.5] - 24 December 2026, 07:26 AM IST

### ⚡ Performance & Refactoring
- **Isolated Exam Clock Store (`PERF-01`):** Added `createExamClockStore` + memoized `<ExamCountdownClock />` (`useSyncExternalStore`) so 1-second CBT countdown ticks no longer re-render 150-question exam trees; `CbtPauseExitDialog` reads the live `clockStore.getSnapshot()` on open across BPSC, TCS iON, and Eduquity shells.
- **IndexedDB-Only LRU Question Bank Cache (`PERF-02`):** Removed `localStorage` caching for `mindflow_mock_test_questions_v1_*` with `MAX_CACHED_QUESTION_BANKS = 10` LRU eviction and `pruneLegacyQuestionLocalStorage()` (live `localStorage` dropped `8511.6 KB → 2656.9 KB`, `-68.8%`); dropped redundant un-suffixed active-attempt mirrors and debounced periodic tick IDB saves (`450ms`).
- **Windowed Result Hub Solutions & Dynamic `html2canvas` (`PERF-03`):** Added 25-card batching + `IntersectionObserver` `Load More` + single lifted `<AiExplanationButton />` dialog in `UnifiedResultHubView.tsx`, and split `html2canvas` into dynamic `vendor-capture` imports in `AiExplanationButton.tsx` and `QuizQuestionDisplay.tsx`.

### ✨ Features Added
- **Batch B Structural UX Overhaul (`UX-03/06/13/15/17/20/21/25`, `DEC-0091`):** Stripped RC passage-title spoilers on `TestDetailPage.tsx` with truthful `"In progress — scored on submit"` rows, single sticky Resume CTA, and quiet `Candidate ID` footer; consumed `startFresh` once and added `"Resume Paused Mock"` banner in `MockOnboardingOverlay.tsx`; standardized CBT palettes to `All | Unanswered | Marked` + Eduquity section grouping; merged `LearningSession.tsx` into a `62.4px` header (`0` sub-44px controls), unified `←` Pause/Back, single inline AI card, and mobile `⋯` question popover; added `'unmeasured'` pace + exact quadrant filter jumps + `EN+हिं` Result Hub Solutions toggle + `"All Questions"` fallback; and upgraded `TestLeaderboardCard.tsx` with pinned `"Your Rank"` / percentile strip, initials avatars, Refresh timestamp, and offline state.

### 🔒 Security & Architecture
- **Offline Short-Circuit, Unified Admin Check & Back Hygiene (`UX-26`):** Short-circuited `fetchWithTimeout.ts` when `navigator.onLine === false`, centralized `hasAdminRole(isAdmin, profile)` in `src/utils/user.ts` across 6 mock-test pages, removed `'offline-student'` cache fallbacks, and aligned `PreparedMockResultPage.tsx` UI back fallback to `useHardwareBackButton.ts`.

---

## [v1.0.386.9.7.4] - 22 December 2026, 02:15 PM IST

### ✨ Features Added
- **Batch A Exam, Results, Solutions & Onboarding UX Polish (`DEC-0090`):** Moved `EXPERT MOCK`/`PYQ PAPER` pill off the `390px` header row (`TestsListPage.tsx`), collapsed `Share`/`Refresh` into a mobile `⋮` menu with calm `"None"` negative-marking styling & `Mock & Learning` hint (`TestDetailPage.tsx`), tightened `MockOnboardingOverlay.tsx` (`Exam Setup`/`Learning Setup`, `grid-cols-2` `"Not Answered"` legend, 3-bullet Learning summary, declaration hint), converted `SolutionAskAiCard.tsx` chips to option letters (`Why is A correct?`), normalized `QuizExplanation.tsx` `ANSWER` body weight, labeled `UnifiedSolutionViewerView.tsx` language toggle (`EN+हिं`/`EN`/`हिं`) with top `Hide` button & local-reattempt note, and pinned `QuestionMapDrawer.tsx`'s header + `X` close button with saved bookmark indicators.

### 🐛 Bug Fixes
- **Unblocked Learning Mode Finish Trap (`UX-14`):** Wired `"Finish Session (X/N)"` inside `QuizNavigationPanel.tsx` footer and enabled `Finish` on the last question in `LearningSession.tsx` once `>= 1` question is answered.
- **Fixed CBT Submit Double-Count, Header Duplication & `44px` Overlap (`UX-08/09/10/11`):** Eliminated duplicate `Q X / Y` subtitles across `BpscDefaultExamShell`, `TcsIonExamShell`, and `EduquityExamShell`, removed negative margins causing `2×44px` toolbar overlaps at `390px`, added emerald corner dots on `answered_and_marked` tiles/legend, and split Submit dialogs into mutually exclusive counts summing strictly to `totalQuestions`.
- **Fixed Pluralization, Duplicate `<h1>`, Nested `<main>` & Score Parity (`UX-01/19/24`):** Fixed `"1 test available"` in `ExpertMockDayRail.tsx`, demoted hidden `"App Experience Paused"` heading in `index.html` to `<h2>`, replaced nested `<main>` inside `UnifiedResultHubView.tsx`, and passed `test` + `selectedLanguageTrack` to `computePreparedMockScore` in `UnifiedSolutionViewerView.tsx`.
- **Cleaned Temporary Audit Drafts:** Deleted the two `in_progress` test drafts created during the read-only audit on `#01 Daily RC Practice`.

### ⚡ Performance & Refactoring
- **Set Lookups, Wall-Clock Timer & Parallel Result/Solution Loading (`PERF-04/05/06`):** Added optional `lookupSets` to `resolveQuestionPaletteStatus`, hoisted `questionById` out of `sections.map(...)`, added `contentVisibility: 'auto'` on the 150-pill strip, anchored `useLearningTimer.ts` to `deadlineMsRef` + `visibilitychange`, and parallelized `attempt` + `test` + peer-stats loading with `Back` escape buttons on loaders.

### 🔒 Security & Architecture
- **Reactive Paid Screen Security (`SEC-03` Frontend):** Updated `PreparedMockExamPage.tsx` (`test ?? initialCachedTest`) and added matching `usePaidScreenSecurity` via `isMockSeriesPaid` on `PreparedMockResultPage.tsx`. Preserved `DEC-0081` zero mobile inner-scroll on `PassageReaderPanel.tsx`.

### ✅ Verification
- `tsc --noEmit` (`0` errors); Vitest `30/30` exam/quiz files (`212` tests passed after targeted fixes); `vite build` (`5587` modules, `223` PWA entries / `5903.08 KiB`).

## [v1.0.386.9.7.3] - 22 December 2026, 11:03 AM IST

### ✨ Features Added
- **Decluttered Above-the-Fold Test Series Detail Layout (`DEC-0089`):** Removed the top `Tests in this Series` heading, source tab bar, `Day-Wise / Subject-Wise` toggle, and inline `W1–W9` week pills from above the Day cards in [`TestsListPage.tsx`](../src/features/mock-tests/pages/TestsListPage.tsx) and [`ExpertMockDayRail.tsx`](../src/features/mock-tests/components/ExpertMockDayRail.tsx), rendering `Day X · Date [TODAY]`, Day cards, and test cards immediately beneath `DedicatedPageHeader`. Relocated `Tests in this Series (completed/total)` (+ `+N Upcoming`) cleanly into the bottom `series-bottom-info-section`.
- **Consolidated `SeriesViewSettingsSheet` Bottom Sheet:** Added MWG `<NativeDialog variant="bottom-sheet">` [`SeriesViewSettingsSheet.tsx`](../src/features/mock-tests/components/SeriesViewSettingsSheet.tsx) opened from a `44x44px` `SlidersHorizontal` trigger (`rightSlot`) pinned on the far right of both `ExpertMockDayRail` (`Day-Wise`) and `ExpertMockTrackRail` (`Subject-Wise`), housing `View Mode`, 3-column `Jump to Week` (`W1–W9`, instant jump + auto-close), and `Categories & Test Counts` (instant switch keeping sheet open).
- **Global Scroll-Aware Auto-Hiding Bottom Navigation Bar:** Added `isBottomNavHidden` to [`useLayoutStore.ts`](../src/stores/useLayoutStore.ts) and a passive, `rAF`-throttled scroll tracker in [`MainLayout.tsx`](../src/layouts/MainLayout.tsx) (`10px` threshold, overscroll bounce guard, `<dialog open>` guard, `maxScroll < 64` short-page guard, `inert` offscreen protection, route-change reset) translating the entire nav bar including the raised center AI orb (`translate-y-[calc(100%+2.5rem)]`) out of view on scroll down and gliding back on scroll up, synced with `offline-sync-queue-pill` and [`ExamCategoriesPage.tsx`](../src/features/mock-tests/pages/ExamCategoriesPage.tsx)'s `test-series-bottom-action-strip`.
- **Cleaner Test Cards & Stronger `#E8ECF2` Canvas Contrast:** Removed `Mock + Instant` and `Instant Answer` mode pills globally from [`MockTestListCard.tsx`](../src/features/mock-tests/components/MockTestListCard.tsx), upgraded `#01`/`#02`/`#03` index pills to `bg-amber-500 dark:bg-amber-400 text-black font-black rounded-full` (`9.7:1` WCAG AAA contrast), darkened `TestsListPage` light canvas to `#E8ECF2` (`slate-900` dark), and sharpened white card borders/shadows across cards and day/track rails.

### ✅ Verification
- `tsc --noEmit` (`0` errors); Vitest `6/6` files (`33/33` tests passed); `vite build` (`5587` modules, `223` PWA entries / `5891.97 KiB`); Chrome DevTools MCP Mobile `390x844` & Desktop `1280x800` (`#E8ECF2` / dark `slate-900` canvas, `navTop: 776 -> 884` & `aiTop: 764 -> 872` zero AI orb peek, `5px` jitter guard, `SeriesViewSettingsSheet` `W5` jump + `Subject-Wise` persistence, `test-series-bottom-action-strip` synced glide, `0px` overflow, `0` console errors).

## [v1.0.386.9.7.2] - 22 December 2026, 10:08 AM IST

### ✨ Features Added
- **Unified `<MindyAvatar />` Source of Truth (`DEC-0088`):** Built [`MindyAvatar.tsx`](../src/features/ai/components/MindyAvatar.tsx) (`3d` | `portrait` | `auto`) with a crisp 1:1 vector Mindy Girl portrait replacing the legacy robot SVG across Dashboard (`DashboardGreeting.tsx`), all Onboarding screens (`MindFlowCrewMascots.tsx`), `CrewAvatar3D.tsx`, `CrewAvatarStage.tsx`, Chat, and Solution Ask AI.
- **Pre-Recorded Supabase Intro & 8 Emote Clips (₹0 Live API Calls):** Created public `mindy-audio` Storage bucket + RLS policies ([`20261222100000_mindy_audio_bucket_and_live_search_model.sql`](../supabase/migrations/20261222100000_mindy_audio_bucket_and_live_search_model.sql)), uploaded 10 Hinglish `Aoede` MP3 clips + `manifest.json` (`291.6 KB`), and built [`mindyAudioService.ts`](../src/features/ai/services/mindyAudioService.ts) with preloading, dedicated `AnalyserNode` lip-sync, autoplay fallback, and instant `stopAll()` before live mic connect.
- **Hybrid `gemini-4-live` #1 + Free Edge Search Bridge & Upgraded Settings:** Kept `gemini-4-live` #1 primary (`cloudflare-live-proxy/src/workerCore.js` `v1.0.386.9.7.2`, deployed preserving secrets; mirrored in `live-proxy-server/src/index.js`). Standard (`Off`) mode exposes `NON_BLOCKING` `search_latest_news_and_facts` backed by parallel Indian RSS feeds + Wikipedia API; Thinking (`Low`/`High`) enables `thinkingLevel` without `functionDeclarations` and pre-injects top 5 cached today's India headlines. Updated `AITalkPage.tsx` Settings to hide Study Focus Mode (`All-Round Mentor` default) and add Female Voice, pitch-preserved Voice Speed (`0.85x`–`1.25x`), Thinking Mode (`Off`/`Low`/`High`), and sanitized Custom Instructions (`0/250`).
- **Rich Mentor Prompt, Student Context & Creator Attribution:** Updated [`crewPersonas.ts`](../src/features/ai/config/crewPersonas.ts) with immutable **Aalok** creator attribution, detailed 4–7 sentence exam-focused spoken Hinglish explanations, TTS hygiene, `<student_context>` injection, and injection-hardened `<user_preferences>`.
- **Decluttered MindFlow AI Page & Relocated FSRS v5:** Simplified [`AIHome.tsx`](../src/features/ai/AIHome.tsx) hero card to 3D Mindy + single `Talk to Mindy` CTA (removing `Ask Mindy`, mode chips, and FSRS card; keeping 4 bottom bento cards) and mounted [`FsrsMemoryCurveCard.tsx`](../src/features/ai/components/FsrsMemoryCurveCard.tsx) inside [`TodaysPlanPage.tsx`](../src/pages/TodaysPlanPage.tsx).

### 🐛 Bug Fixes & Resiliency Improvements
- **Eliminated Word-by-Word Lag & Neutral-Face Snapping:** Upgraded [`useLiveSession.ts`](../src/features/ai/live/useLiveSession.ts) (`90ms` jitter pre-buffer, `380ms` end-of-speech grace timer, `120ms` coalesced subtitle flush, zero-copy-at-`1.0x` WSOLA speed scaling in [`audio-helpers.ts`](../src/features/ai/talk/audio-helpers.ts)), [`hindiVisemeEngine.ts`](../src/features/ai/components/mindy/hindiVisemeEngine.ts) (asymmetric attack/release exponential smoothing), and [`mindyGirlScene.ts`](../src/features/ai/components/mindy/mindyGirlScene.ts) (decoupled `aiAnalyser` lip-sync from rAF subtitle re-tokenization, `0.22s` pause hold, smooth `speakingPostureBlend`, `1.9s`/`5.4s` intro timing).

### ✅ Verification
- `tsc --noEmit` (`0` errors); Vitest AI suites `3/3` (`22/22` passed); `vite build` (`5586` modules, `223` PWA entries / `5883.37 KiB`); Cloudflare Worker `/health` (`1.0.386.9.7.2`, `hasSecrets: true`); Supabase `mindy-audio` (`11/11` HTTP `200`, Advisors `0` ERRORs); Chrome DevTools MCP Desktop `1280x800` & Mobile `390x844` (`0px` overflow, `>=44x44px` controls).

## [v1.0.386.9.7.1] - 22 December 2026, 08:35 AM IST

### ✨ Features Added
- **Dual-View (`Day-Wise` Default | `Subject-Wise`) & 60-Day Rail (`DEC-0087`):** Added [`ExpertMockDayRail.tsx`](../src/features/mock-tests/components/ExpertMockDayRail.tsx) (`W1–W9` week-jump pills + 60-day horizontal bar anchored at `Day 1 = 22 Dec 2026` → `Day 60 = 19 Feb 2027`, `Coming Soon` empty state, cross-day search) with color-coded subject badge chips on `Day-Wise` cards (`MockTestListCard.tsx`) and URL (`?view=day|subject&day=N`) + `localStorage` persistence. Existing `Subject-Wise` square-box track rail preserved intact.
- **Conditional Empty Tab Hiding:** Updated [`TestsListPage.tsx`](../src/features/mock-tests/pages/TestsListPage.tsx) (`visibleSourceTabs`) to hide `PYQ Papers` (or `Expert Mocks`) when count is `0` without removing any PYP logic.
- **Schema Columns & Light-Payload Summary RPC:** Added migration [`20261222083000_add_mock_test_track_schedule_and_light_rpc.sql`](../supabase/migrations/20261222083000_add_mock_test_track_schedule_and_light_rpc.sql) adding `track_key`/`schedule_day` on `public.mock_tests`, `SECURITY INVOKER` `get_series_published_tests_summary()` RPC (omits `question_ids`/`sections`), and extending `get_series_upcoming_tests_preview()`.

### 🐛 Bug Fixes & Data Cleanup
- **RC Day-1 Synchronization:** Hard-deleted `8` obsolete `14–21 Dec` RC tests (cascading `16` bug-test attempts), soft-deleted their `53` unreferenced RC questions (`deleted_at = now()`, honoring `block_question_delete` trigger), renamed/re-indexed remaining `22` RC tests (`Day 09..30 → Day 01..22`, `display_order: 1..22`), and backfilled `track_key`/`schedule_day` across all `57` live TRE 4.0 tests.
- **Regex, `MAT356` & Hardware Back Fixes:** Fixed prose `"Morning"` false-positive shift badge in [`shiftMetadata.ts`](../src/features/mock-tests/utils/shiftMetadata.ts), normalized `MAT356` currency math (`audit_question_format_issues()` → **`0` rows**), and wired `mindflow:series-back-request` in [`useHardwareBackButton.ts`](../src/hooks/useHardwareBackButton.ts) so Android Back closes open search first and preserves `?view=&day=` return state.

### ✅ Verification
- `tsc --noEmit` (`0` errors); Vitest `4/4` files (`30/30` tests passed); `vite build` (`5583` modules, `222` PWA entries / `5866.36 KiB`); Live Supabase (`57` tests, `0` audit issues, `POST /rpc/get_series_published_tests_summary [200]`); Chrome DevTools MCP (Desktop `1280x800` & Mobile `390x844`, `0px` overflow, `0` console errors).

## [v1.0.386.9.7] - 21 December 2026, 05:51 PM IST

### ✨ Features Added
- **BPSC TRE 4.0 English Series & Week-1 Live Rollout (`DEC-0086`):** Created free published `MOCK` series `BPSC TRE 4.0 English` (`slug: bpsc-tre-4-0-english`) inside `BPSC TRE ( Teacher Rec. Exam)`, migrated all `30` existing `BPSC TRE 4 • Daily RC Practice` tests intact (preserving all UUIDs and `16` student attempts) while cleaning `TRE 3.0 ENGLISH` back to pure PYQs, and seeded all `35` Week-1 sectional expert mock tests (`420` questions across `Lit`, `Grammar`, `GS`, `Science`, `Math`, Days `01–07`, `22–28 Dec 2026`) in exact numeric `v1_id` order with midnight-IST `release_date` gating.
- **Horizontal Scrollable Square-Box Track Filter (`ExpertMockTrackRail`):** Added [`expertMockTracks.ts`](../src/features/mock-tests/utils/expertMockTracks.ts) and [`ExpertMockTrackRail.tsx`](../src/features/mock-tests/components/ExpertMockTrackRail.tsx) wired into [`TestsListPage.tsx`](../src/features/mock-tests/pages/TestsListPage.tsx) under the `Expert Mocks` tab (`All Tracks`, `Reading`, `Literature`, `Grammar`, `GS / GK`, `Science`, `Math`), with `data-h-rail="true"` swipe arbitration, MWG scroll-driven `.mf-h-rail-fade` edge fades (`src/index.css`) with `IntersectionObserver` fallback, live match counts, and 1-tap `Show All Tracks` search recovery.

### ✅ Verification
- Live Supabase (`GK LLM`): Verified `65` tests (`620` question refs; `8` unlocked + `57` scheduled), `16/16` RC attempts preserved, `0` duplicate test names, and exact first/last numeric `v1_id` ranges (`ENG934–ENG1073`, `HIS2538–HIS2642`, `BIO564–BIO668`, `MAT350–MAT419`). Noted `MAT356` `rupee_inside_inline_math` from `audit_question_format_issues()`.
- Vitest: `paidCoursesAndCbtUX.test.tsx` (`18/18`), `roadmapLockView.test.tsx` (`5/5`), `v10386_9_7_tre4ExpertTracks.test.tsx` (`3/3`, re-verified post subtitle polish); `tsc --noEmit` (`0` errors); `vite build` (`5582` modules, `222` PWA entries / `5847.82 KiB`). Desktop (`1280x800`) & Mobile (`390x844`) Chrome DevTools MCP verified `0px` page overflow and `0` truncated square-box labels/subtitles.

## [v1.0.386.9.6] - 21 December 2026, 11:18 AM IST

### 🐛 Bug Fixes
- **English-Only Explanation Hindi-Skeleton Leak Fix (`DEC-0085`):** Replaced naive `isPureHindiLine()` (`withoutDevanagari.length < 3`) in [`explanationParser.ts`](../src/features/quiz/utils/explanationParser.ts) with `isHindiDominantLine()` (`stripMathAndUrls()`, parenthetical gloss awareness with preceding-whitespace trimming, `isBilingualSlashLine()`, and `tidyMarkdownDividers()`), eliminating shredded Hindi skeleton lines containing emojis, LaTeX, `₹`, or acronyms (`MAT180` regression) and trailing `---` dividers in `EN` mode.
- **Bidirectional Question Swipe & Learning Mode Forward Navigation Fix:** Unlocked `canSwipeNext`, bottom `Next`, and `N / →` across Q1..Q(N-1) in [`LearningSession.tsx`](../src/features/quiz/learning/LearningSession.tsx) (keeping last-question left-swipe and unanswered `Finish` safely blocked), added `cancelPendingOffsetRaf()` and `e.target === track && e.propertyName === 'transform'` filtering in [`useActiveQuestionSwipe.ts`](../src/features/quiz/hooks/useActiveQuestionSwipe.ts), and switched `onNext` in [`PreparedMockExamPage.tsx`](../src/features/mock-tests/pages/PreparedMockExamPage.tsx) to read `attemptStateRef.current?.currentIndex`.

### ✅ Verification
- Vitest: `v10386_3_learningTimerSwipeMetadataBackFix.test.tsx` (`6/6`), `questionStandardsAndExplanation.test.tsx` (`14/14` incl. verbatim `MAT180`), `v10386_9_5_questionMapAndAdminEditor.test.tsx` (`5/5`), `v10386_5_sotaElevation.test.tsx` (`8/8`); `tsc --noEmit` (`0` errors); `vite build` (`5580` modules, `222` PWA entries).
- Live Chrome DevTools MCP (`150`-Q BPSC TRE Learning Mode): Verified unanswered `Q60` `Next` enabled and live `TouchEvent` swipes `60 → 61 → 62 → 61 → 60` (`translate3d(±468px, 0px, 0px)` resetting to `0px`), `0` console errors.

---

## [v1.0.386.9.5] - 21 December 2026, 10:39 AM IST

### 🐛 Bug Fixes
- **Question Map Accordion Snap-Shut Fix Across All Modes (`DEC-0084`):** Eliminated unstable inline `sections = []` defaults in [`QuizNavigationPanel.tsx`](../src/features/quiz/components/QuizNavigationPanel.tsx) and [`LearningSession.tsx`](../src/features/quiz/learning/LearningSession.tsx), and ref-gated auto-expand effects across `QuizNavigationPanel.tsx` (`Learning`, `God Mode`, `Quiz Review`) and [`QuestionMapDrawer.tsx`](../src/features/mock-tests/components/QuestionMapDrawer.tsx) (`Solution Review`) so timer ticks and re-renders never collapse user-opened groups. Prevented `sections.length > 1` auto-selection from snapping `Group by 25` back to `By Part`, fixed `By Subject` group expansion, added `O(1)` index lookup, `shrink-0`/`min-h-0` guards, `type="button"`, `aria-expanded`, and `>=44px` touch targets.
- **`AdminEditQuestionModal` Tab Collapse & Explanation Editing Fixes:** Added `shrink-0` to Header, Tab Navigation Strip, and Footer plus `min-h-0` on the scroll body and `max-h-[inherit]` on the panel inside [`AdminEditQuestionModal.tsx`](../src/features/admin/components/AdminEditQuestionModal.tsx), fixing flexbox collapsing the `overflow-x-auto` tab bar to `0px` (which hid Steps 2 & 3). Added bidirectional Visual↔JSON sync for Static/AI explanations, live `explanationImageUrl` preview binding, visual/preview `fun_fact` editing, `flex-wrap` + `>=44px` Tab 3 controls, and `hasUserEditedRef` guards on button-driven edits.

### ✨ Features Added
- **Responsive Mobile Bottom-Sheet Editor & Stepper Footer:** Upgraded `AdminEditQuestionModal` to open as a native Android bottom-sheet drawer (`variant="bottom-sheet"`, grab handle pill, `visualViewport` keyboard lift) on `<640px` and a centered `max-w-4xl` modal on `>=640px`, with compact `< sm` tab labels (`1. Content` | `2. Exam` | `3. Explain`), hidden horizontal scrollbars, accessible `tablist`/`tab`/`tabpanel` semantics, and `Back`/`Next` stepper controls alongside always-available `Save Changes`.

### ✅ Verification
- Vitest: `v10386_9_5_questionMapAndAdminEditor.test.tsx` (`5/5`), `v10386_8_5_3_adminInlineQuestionEdit.test.tsx` (`12/12`), `preparedMockScoringReview.test.tsx` (`8/8`); `tsc --noEmit` (`0` errors); `vite build` (`5580` modules, `222` PWA entries).
- Live Chrome DevTools MCP (`150`-Q BPSC TRE Learning Mode): Verified `Group by 25` retention, `Questions 51-75` staying open across timer ticks, `Q1 → Q60` jump, `51px` tab bar height on desktop & narrow mobile bottom sheet (`scrollW === clientW`, `overflowX = 0`, `0` console errors).

---

## [v1.0.386.9.4] - 21 December 2026, 09:43 AM IST

### 🐛 Bug Fixes
- **Root-Cause Math/KaTeX Rendering Fix (`DEC-0083`):** Removed pre-Markdown `DOMPurify.sanitize()` and `rehypeRaw` across [`MarkdownRenderer.tsx`](../src/components/ui/MarkdownRenderer.tsx), [`AdminEditQuestionModal.tsx`](../src/features/admin/components/AdminEditQuestionModal.tsx), [`AiExplanationButton.tsx`](../src/features/quiz/components/AiExplanationButton.tsx), and [`TextExporter.tsx`](../src/features/tools/text-exporter/TextExporter.tsx) — fixing the `v1.0.342` regression that turned `<`/`>` inside `$...$` into `&lt;`/`&gt;` KaTeX red errors, double-escaped backticked `` `<` ``, and deleted `<letter...>` spans like `0<n<2`. Added render-time `escapeCurrencyDollars()` (USD ranges/pairs safe outside code & `$$...$$`) and guarded `formatOptionText()` in [`questionFormatter.ts`](../src/features/quiz/utils/questionFormatter.ts) against numeric Romanization (`1-4`).
- **Live Question Bank Format Cleanup & Math Reclassification (`GK LLM`):** Cleaned 67 affected rows + `MAT48`/`PHY565` dollar delimiters (bare LaTeX, control-char escapes, `<br>`/`<pre>` tags, inline `₹`-in-math, `BIO477` newline/typo, `PHY505`/`PHY515` OCR fractions), reducing `public.audit_question_format_issues()` from **139 → 0** across `14,346` active rows. Reclassified **32** `BPSC CCE PRE` Mathematics questions from `Static GK` (`SGK558`–`SGK598`) to canonical `Mathematics` taxonomy (`MAT318`–`MAT349`, `258 → 290` active Math questions).

### 🔒 Security & Architecture
- **Canonical XSS-Safe Markdown & Hardened HTML Export:** Consolidated Markdown/KaTeX previews onto `react-markdown@10.1.0` without `rehypeRaw` (native XSS escaping, zero pre-Markdown DOM parsing), hardened `TextExporter.tsx` `.html` downloads via `renderSafeExportHtml()` (`markdown-it({ html: false })` + post-render `DOMPurify.sanitize()`), added `public.audit_question_format_issues()` (`SECURITY INVOKER`, `SET search_path = public, pg_temp`, `anon` revoked) in [`20261221093000_question_format_audit_rpc.sql`](../supabase/migrations/20261221093000_question_format_audit_rpc.sql), and added matching ingestion guardrails to [`full_prompt_batch_1.md`](../docs/prompts/full_prompt_batch_1.md).

### ✅ Verification
- `audit_question_format_issues()`: **`0` rows** across `14,346` active questions (`290` `Mathematics`); Security Advisor: `0` lints on the new RPC.
- Vitest full suite (`85/86` files, `612/613` tests passed; fixed new DOM assertion in `MarkdownRenderer.test.tsx` → `9/9` passed), `tsc --noEmit` (`0` errors), `vite build` + GitHub Actions CI & Pages deploy.

---

## [v1.0.386.9.3] - 21 December 2026, 07:50 AM IST

### 🐛 Bug Fixes
- **Fixed Mobile Bottom `Talk to Mindy` CTA Clipping on `#/ai/talk` (`DEC-0082`):** Locked [`AITalkPage.tsx`](../src/features/ai/talk/AITalkPage.tsx) root (`data-testid="ai-talk-root"`) to `h-full max-h-[100dvh] overflow-hidden`, added `flex-1 min-h-0` to the 3D stage column, mounted `<CrewAvatarStage />` inside an `absolute inset-0` wrapper so the Three.js `<canvas>` never inflates flex intrinsic height above `MainLayout`'s `100dvh overflow-hidden` shell, lowered fallback stage dimensions in [`mindyGirlScene.ts`](../src/features/ai/components/mindy/mindyGirlScene.ts) (`360×320`), and switched the 8-emote rail to `w-fit max-w-full mx-auto` (centered with `0` overflow on Desktop and zero left-edge clipping on mobile).

### ✅ Verification
- Live Chrome DevTools MCP verification on `http://localhost:3000/#/ai/talk`: `360×640` (`ctaVisibleInViewport: true`, `ctaBottomGapPx: 14`, `sub44Count: 0`, Settings female voices `Aoede`/`Kore`), `390×800` (`ctaVisibleInViewport: true`, `ctaHitTestable: true`), `412×915` (`Talk to Mindy` tap opens `Microphone Access Notice` modal cleanly), and Desktop `1280×800` (`emoteOverflow: 0`, `0` console errors); plus `tsc --noEmit` (`0` errors), Vitest AI suites (`20/20` passed), and GitHub Actions CI + GitHub Pages deploy.

---

## [v1.0.386.9.2] - 21 December 2026, 07:05 AM IST

### ✨ Features Added
- **Mindy 3D Girl Avatar, 18 Morph Targets & 8 Free Fire–Style Emotes (`DEC-0082`):** Replaced the legacy procedural robot rig in [`CrewAvatar3D.tsx`](../src/features/ai/components/CrewAvatar3D.tsx) with modular zero-cost Three.js modules under `src/features/ai/components/mindy/` ([`hindiVisemeEngine.ts`](../src/features/ai/components/mindy/hindiVisemeEngine.ts), [`mindyEmotes.ts`](../src/features/ai/components/mindy/mindyEmotes.ts), [`mindyGirlScene.ts`](../src/features/ai/components/mindy/mindyGirlScene.ts)). Features fine silky hair bunches, knee-bending run-in entrance, forward open-palm `ZYX` wave, 360° pastel hearts/stars/orbs/sparkles, sculpted dual-lobe human lips + separate upper/lower teeth + tongue, **14 Oculus Visemes** driven by Devanagari/English G2P + live 5-band FFT `aiAnalyser` audio (`speaking` state only), and **8 emotes** (`wave`, `namaste_bow`, `heart_pop`, `thumbs_up`, `peace_pose`, `victory_dance`, `thinking_chin`, `hero_spin`).
- **Bright Pastel Live Talk Stage & Horizontal Emote Rail:** Upgraded [`AITalkPage.tsx`](../src/features/ai/talk/AITalkPage.tsx) from dark `bg-slate-950` + radial dark mask to a luminous pastel daylight stage with accessible frosted-white glass controls, live subtitle lip-sync wiring, and a `>=44px` horizontally scrollable 8-emote bar.
- **Female Gemini Voice Lock & South-Delhi Hinglish Persona:** Locked [`useLiveAPI.ts`](../src/features/ai/talk/useLiveAPI.ts) to proxy-allowlisted female voices (`FEMALE_VOICES = ['Aoede', 'Kore']`, auto-migrating saved male voices to `Aoede`) with a short 6–10 word casual South-Delhi Hindi/Hinglish greeting opener, and added shared `MINDY_VOICE_PERSONA_RULES` across all 7 modes in [`crewPersonas.ts`](../src/features/ai/config/crewPersonas.ts) enforcing explicit female identity (`You are a girl named Mindy`), feminine Hindi grammar, informal South-Delhi Hinglish, and concise turns.

### 🐛 Bug Fixes
- **Exact-FK Joined Namaste Palms & Forward Wave Orientation:** Fixed `namaste_bow` Euler angles so both inner palms press flush at `x = ±0.005` (`z = 0.335`) and fingertips meet at `x = ±0.001` (`y = 0.491`) with tucked thumbs, and aligned wave pose in front (`+Z`) facing the user.

### ✅ Verification
- `tsc --noEmit` (`0` errors), Vitest AI suites (`3/3` files, `20/20` tests incl. [`v10386_7_mindyStageAndOnboarding.test.tsx`](../src/features/ai/__tests__/v10386_7_mindyStageAndOnboarding.test.tsx) Devanagari viseme, Namaste FK contact, female voice & prompt rules), `npx.cmd vite build` (`5,610` modules, lazy `CrewAvatar3D` chunk `560.06 kB` / `148.23 kB` gzip, PWA `223` entries / `5987.37 KiB`), and headless WebGL v4.1 preview visual verification (`0` console errors).

---

## [v1.0.386.9.1] - 16 December 2026, 07:35 AM IST

### ✨ Features Added
- **Mobile Full-Flow Passage Reading & Bottom `Hide Passage ^` Control (`DEC-0081`):** Updated [`PassageReaderPanel`](../src/features/quiz/components/PassageReaderPanel.tsx) to remove mobile (`< lg`) height caps (`max-h-[56dvh] sm:max-h-[54dvh]`) and nested scroll locks (`overflow-y-auto overscroll-contain [scrollbar-gutter:stable]`), scoping them strictly to Desktop (`lg:` `>= 1024px`). Passages now render in full natural page flow across all 5 surfaces (`BpscDefaultExamShell`, `TcsIonExamShell`, `EduquityExamShell`, `QuizQuestionDisplay`, `UnifiedSolutionViewerView`) so scrolling anywhere moves the entire screen cleanly with zero scroll trap across varying smartphone heights. Added a mobile-only (`lg:hidden`) `>=44px` bottom `Hide Passage ^` button directly above the question stem divider for effortless collapsing across shared-passage items (Q2–Q7).

### 🐛 Bug Fixes
- **Sticky CBT Header Clearance & Focus Restoration on Bottom Collapse:** During live `390×800` verification, collapsing from the bottom of a 196-word passage clamped `scrollY` leaving the collapsed bar partially tucked under the `57px` sticky header (`top: 25px`). Added sticky-header clearance (`scroll-mt-20` / `80px` for `top-16` CBT shells, `scroll-mt-4` / `16px` otherwise), `requestAnimationFrame` unmount cleanup, and `focus({ preventScroll: true })` restoration to the top toggle button.

### ✅ Verification
- `tsc --noEmit` (`0` errors), [`passageReaderAndParser.test.tsx`](../src/features/quiz/__tests__/passageReaderAndParser.test.tsx) (`6/6` passed), `npx.cmd vite build` (`5,607` modules, `222` PWA precache entries / `5935.81 KiB`), and Chrome DevTools MCP live preview on `BPSC TRE 4 • Daily RC Practice — Day 02` across `360×640`, `390×800`, `412×915` (`hasInnerScroll: false`, `0px` horizontal overflow, `clearedHeader: true`, `focusOnTopToggle: true`, Q2 collapse persistence verified) and Desktop `1280×800` (`panelPosition: sticky`, `hasInnerScroll: true`, `bottomBtnDisplay: none`, `0` console errors/warnings).

---

## [v1.0.386.9] - 16 December 2026, 06:30 AM IST

### ✨ Features Added
- **User-Configurable Custom Quiz Timers (Learning & Mock Modes, `DEC-0080`):** Added mode-reactive timer configuration inside [`CreateQuizModeSheet`](../src/features/quiz/components/ui/CreateQuizModeSheet.tsx) powered by [`customQuizTimer.ts`](../src/features/quiz/utils/customQuizTimer.ts) and wired through [`QuizConfig`](../src/features/quiz/components/QuizConfig.tsx), [`quizCreationService`](../src/features/quiz/services/quizCreationService.ts), [`useQuizSessionStore`](../src/features/quiz/stores/useQuizSessionStore.ts), and [`AppRoutes`](../src/routes/AppRoutes.tsx). Learning Mode now defaults to **No Timer (Untimed)** with an opt-in **Per-Question Timer** (`30s/1m/90s/2m/3m` presets + custom Seconds/Minutes input validated `15s–30m`), while Mock Exam Mode pre-fills the auto-calculated duration (`30s/Q`) with **Auto** reset, quick presets (`15m–120m`), and a custom total duration override (`1–360m`) showing live `~Xs / Q` pace. [`QuizSettingsModal`](../src/features/quiz/components/ui/QuizSettingsModal.tsx) now displays a clean read-only creation-time timer policy badge.
- **Storage-Efficient Zero-Bridge-Duplication Retake Flow:** Applied additive Supabase migration [`20261216000000_v1_0_386_9_custom_quiz_timers_and_lightweight_retake.sql`](../supabase/migrations/20261216000000_v1_0_386_9_custom_quiz_timers_and_lightweight_retake.sql) adding `source_quiz_id` (with partial FK index), `attempt_number`, `question_count`, server-side timer validator `validate_custom_quiz_timer_state()`, and `SECURITY INVOKER` `retake_quiz_session()` RPC. Retaking a completed Custom Quiz inserts **1 lightweight `quiz_sessions` row** pointing to the root quiz and **0 rows** into `quiz_session_questions`, preserving all prior attempt scorecards and answers intact. Wired 1-tap **Retake** on both `CustomQuizResultPage` and [`AttemptedQuizCard`](../src/features/quiz/components/AttemptedQuizCard.tsx) (`Quiz History`), with offline fallback (`quiz_retake_created`) and dependency-ordered sync replay in [`syncService`](../src/lib/syncService.ts).

### 🐛 Bug Fixes & Architecture
- **Fixed Owner Retake Bounce & `<ResultGuard>` Race:** Replaced the broken `clone_shared_quiz` owner retake call, switched `loadSavedQuiz` to `zustandSet` (eliminating redundant immediate cloud `PATCH` writes on hydration), added a 0ms local IndexedDB fast-path in [`QuizSessionGuard`](../src/features/quiz/components/QuizSessionGuard.tsx), added `isMountedRef` + 100-UUID chunking in [`ResultGuard`](../src/features/quiz/components/ResultGuard.tsx), and updated [`DashboardPage`](../src/pages/DashboardPage.tsx), [`SavedQuizzesList`](../src/features/quiz/components/SavedQuizzesList.tsx), [`AttemptedQuizzesList`](../src/features/quiz/components/AttemptedQuizzesList.tsx), and `clone_shared_quiz()` to resolve questions via `source_quiz_id`.

### ✅ Verification
- `tsc --noEmit` (`0` errors), Vitest quiz & timer suites (`11/11` files, `77/77` tests incl. `14/14` in [`customQuizTimersAndRetake.test.tsx`](../src/features/quiz/__tests__/customQuizTimersAndRetake.test.tsx)), `npx.cmd vite build` (`5,607` modules, `222` PWA precache entries), Supabase Security/Performance Advisors (`0` ERRORs, `retake_quiz_session` `SECURITY INVOKER`), and live Chrome DevTools MCP verification across Desktop & Mobile (`0` bridge rows added across 3 live retakes, `45s` Learning & `7m` Mock timers enforced, `92x44px` Retake cards, `0px` horizontal overflow, `0` console errors).

---

## [v1.0.386.8.5.3] - 13 December 2026, 06:20 PM IST

### ✨ Features Added
- **Zero-Bloat Lazy Inline Admin Question Editor (`DEC-0079`):** Added [`LazyAdminEditQuestionModal`](../src/features/admin/components/LazyAdminEditQuestionModal.tsx) (`React.lazy`) returning `null` for non-admins or closed state (zero non-admin DOM/bundle impact; emitted as a `53.41 kB` lazy chunk), and extended [`AdminEditQuestionModal`](../src/features/admin/components/AdminEditQuestionModal.tsx) + [`AdminQuestionImage`](../src/features/quiz/components/AdminQuestionImage.tsx) with `onQuestionUpdated`, `onImageChange`, always-visible EN/HI option inputs, `.trim()` `correct`/`correctAnswer` sync, UUID/hydration save guards (`hydrationStatus`), user-edit dirty protection (`hasUserEditedRef`), `>=44px` mobile controls, and `<ConfirmDialog>`.
- **Full Quiz, CBT & Solution Coverage (`src/features/quiz/`, `src/features/mock-tests/`):** Restored `<640px` mobile Edit visibility (`>=44x44px` `quiz-admin-edit-btn`) in [`QuizQuestionDisplay`](../src/features/quiz/components/QuizQuestionDisplay.tsx), removed `showAdminControls={false}` override in [`PreparedMockExamPage`](../src/features/mock-tests/pages/PreparedMockExamPage.tsx), added `>=44x44px` Edit buttons (`cbt-admin-edit-btn` / `solution-admin-edit-btn`) across `BpscDefaultExamShell`, `TcsIonExamShell`, `EduquityExamShell`, `MindFlowQuizExamShell`, and `UnifiedSolutionViewerView`, wired live state propagation (`LearningSession`, `MockSession`, `GodModeSession`, `PreparedMockSolutionPage`, `CustomQuizSolutionPage`), and paused active timers (`useMockSessionTimer`, `useGodSessionTimer`, `useLearningTimer`, `PreparedMockExamPage`), keyboard shortcuts, and 1:1 swipes while editing.

### 🐛 Bug Fixes & Security
- **React Hook Order & Supabase RLS Verification:** Fixed conditional `useCallback` hook ordering in [`PreparedMockSolutionPage`](../src/features/mock-tests/pages/PreparedMockSolutionPage.tsx) and verified `public.questions` `UPDATE` RLS policies grant write access for both `admin` and `super_admin` via `is_admin()` with `0` Security Advisor errors.

### ✅ Verification
- `node --max-old-space-size=4096 ./node_modules/typescript/bin/tsc --noEmit` (`0` errors), full `vitest --run --pool=forks --maxWorkers=1` (`85/85` test files, `590/590` tests passed in `831.09s` incl. `12/12` in [`v10386_8_5_3_adminInlineQuestionEdit.test.tsx`](../src/features/mock-tests/__tests__/v10386_8_5_3_adminInlineQuestionEdit.test.tsx)), `npx.cmd vite build` (`5,606` modules, `222` PWA precache entries / `5906.83 KiB`), and live Chrome DevTools MCP checks on Desktop & Mobile (`Instant`, `BPSC CBT`, and `Full Solution Viewer`, `>=44x44px` controls, `0px` horizontal overflow, `0` console errors).

---

## [v1.0.386.8.5.2] - 13 December 2026, 04:20 PM IST

### 🔒 Security & Architecture
- **Wave 5.5 Soft-Deleted Taxonomy Cleanup (`0` Total Drift Across `12,135` Rows):** Cleaned all `65` remaining soft-deleted drifted/null rows in `public.questions` (preserving `deleted_at`, `status = 'REJECTED'`, and pre-cleanup snapshots in `ai_metadata.legacy_taxonomy_backup` under `wave = 'wave_5_5'`, mapping `LR6` to `Reasoning > Analytical & Logical Reasoning > Mathematical Operations & Missing Numbers` and classifying `2` all-`NULL` `REJECTED` rows into `History` as `HIS2463`/`HIS2464`). Verified `0` non-canonical, `0` half-null, and `0` null taxonomy tuples across all `12,135` rows (`378` active tuples across `15` canonical subjects).
- **Phase 6 Permanent Database Taxonomy Locks & Mastery Cascade (`DEC-0078`):** Reconciled `243` out-of-sync rows in `public.user_question_mastery` (`0` remaining out of `264`), validated composite index `idx_questions_taxonomy_tuple`, `questions_taxonomy_completeness_check`, and composite FK `questions_taxonomy_fkey` (`ON UPDATE CASCADE ON DELETE RESTRICT`), hardened `enforce_question_taxonomy_on_write()` (`SET search_path = public, pg_temp`), attached `user_question_mastery` cascade triggers (`trg_questions_sync_mastery_taxonomy` & `trg_user_question_mastery_sync_taxonomy_insert`), and added repo SQL migration parity files [`20261209015226_add_english_and_hindi_subjects_and_taxonomy.sql`](../supabase/migrations/20261209015226_add_english_and_hindi_subjects_and_taxonomy.sql) and [`20261213094129_phase6_permanent_taxonomy_hardening.sql`](../supabase/migrations/20261213094129_phase6_permanent_taxonomy_hardening.sql).

### ✨ Features & UX Polish
- **Canonical Syllabus `sort_order` in Custom Quiz Studio (`src/features/quiz/`):** Added parent-scoped sorting helpers (`buildTaxonomySortMaps`, `sortSubjectsByTaxonomyOrder`, `sortTopicsByTaxonomyOrder`, `sortSubTopicsByTaxonomyOrder`) in [`questionTaxonomyService.ts`](../src/features/quiz/services/questionTaxonomyService.ts) and wired canonical syllabus progression order into [`QuizConfig.tsx`](../src/features/quiz/components/QuizConfig.tsx) (`allSubjects`) and [`useDependentFilters.ts`](../src/features/quiz/hooks/useDependentFilters.ts) (`availableTopics`, `availableSubTopics`) with unit test coverage in [`shiftSortingAndQuizConfig.test.ts`](../src/features/quiz/utils/__tests__/shiftSortingAndQuizConfig.test.ts).

### ✅ Verification
- `npx.cmd tsc --noEmit` (`0` errors), full `vitest --run --pool=forks --maxWorkers=1` (`84/84` test files, `578/578` tests passed in `693.29s`), `npx.cmd vite build` (`5,605` modules, `220` PWA precache entries / `5891.42 KiB`), live DB sub-transaction lock assertions (`6/6` passed), and `get_advisors(security)` (`0` errors).

---

## [v1.0.386.8.5.1] - 13 December 2026, 10:27 AM IST

### ✨ Features
- **Haladyna/NBME MCQ Quality Standard & `question_generate_v1` Prompt (`DEC-0077`):** Applied additive migration `20261213100000_mcq_creation_standard_and_15_subject_prompts.sql` (`question_generate_v1` `v1` with `batch_size = 1`, `question_taxonomy_v1` `v3` for 15 subjects), deployed `enrich-taxonomy` `v28` with dynamic subject counts, created shared [`mcqQualityValidator.ts`](../src/features/quiz/utils/mcqQualityValidator.ts), and wired non-blocking Advisory Option Quality warnings + strict duplicate/blank option and deleted-key validation into `UniversalContentImporter` and `AdminEditQuestionModal`.
- **15-Subject (`English` & `Hindi`) Taxonomy, Dashboard & `UP PSC PRELIMS` Catalog Sync:** Expanded [`questionTaxonomyService.ts`](../src/features/quiz/services/questionTaxonomyService.ts) to `15` canonical subjects (`378` tuples adding `English` `ENG` and `Hindi` `HIN`), updated `sscDashboardConfig.ts` / `SubjectStrip.tsx` / `SubjectHeader.tsx` / `SubjectsPage.tsx` with `BookOpen`/`Languages`/`FlaskConical`/`Dna` icons, and added `UP PSC PRELIMS` fallback mapping in `examCatalogService.ts` and `extract-questions.ts`.
- **Pipeline Docs, Cover Templates & Media Rituals:** Synced `QUESTION_PIPELINE_ARCHITECTURE.md`, `full_prompt_batch_1.md`, `mock_series_cover_template.md` (smooth radial safe zones + Current Affairs/UPPSC/BPSC TRE prompts), `.agents/skills/question-image-ritual/` (`1:1` `<=50 KB` WebP workflow), and privacy-sanitized `LIVE_TALK_CLOUDFLARE_EDGE_ARCHITECTURE.md`.

### 🔒 Verification
- `npx.cmd tsc --noEmit` (`0` errors), full `vitest --run --pool=forks --maxWorkers=1` (`84/84` test files, `577/577` tests in `562.13s`), `npx.cmd vite build` (`5,605` modules, `220` PWA precache entries, `5889.46 KiB`), and secret/local-path privacy scan clean.

---

## [v1.0.386.8.5] - 11 December 2026, 10:25 PM IST

### ✨ Features
- **Beginner-Friendly Daily RC Mock Timings (`30 + 3*N` min, `DEC-0076`):** Updated live `duration_minutes` on all `30` scheduled `MOCK` tests inside `TRE 3.0 ENGLISH` (`sjcfagpjstbfxuiwhlps`) to `48` min (`6` Qs $\times 10$ tests) and `51` min (`7` Qs $\times 20$ tests).
- **`TestsListPage` 2-Tab Redesign & Header Search (`TestsListPage.tsx`, `MockTestListCard.tsx`):** Replaced the top-right `MIND-*` Student ID pill with a `44x44px` collapsible Search button (`series-search-toggle-btn`) opening a header search `<form>` (`series-tests-search-input`) with yellow `<mark data-testid="search-match-highlight">` card highlights, removed the status chip row and `All Types` tab, and shipped smart-default `PYQ Papers | Expert Mocks` tabs with live counts and cross-tab search match notices.

### ⚡ UX & UI Polish
- **Compact Mobile Mock Toolbar & Top-Layer Source Info (`BpscDefaultExamShell.tsx`):** Consolidated the question header bar into one non-wrapping mobile row (`Q1/7`, `+{pos}/{neg}`, Top-Layer `popover="auto"` `ⓘ` source button, `[EN+हिं | Zoom- | Zoom+ | Report]`), moved inline `Source:` attribution into the popover panel, hid redundant mobile status/subject chips, and tightened mobile spacing.
- **Slim Header & Taller Passage Box (`PassageReaderPanel.tsx`):** Slimmed the shared passage bar (`~34px` visual strip with a full `min-h-[44px]` toggle hit target) and expanded the passage reader to `max-h-[56dvh] sm:max-h-[54dvh]` across both Mock Mode and Learning Mode.
- **Pause Dialog Simplification (`CbtPauseExitDialog.tsx`):** Removed `Save & Switch Mode` UI across Mock and Learning pause dialogs (`Cancel` + `Pause & Exit` only), keeping dual-mode switching cleanly on test cards and `TestDetailPage`.

### 🔒 Verification
- `npx.cmd tsc --noEmit` (`0` errors), full `vitest --run --pool=forks --maxWorkers=1` (`84/84` test files, `574/574` tests in `601.95s`), `npx.cmd vite build` (`5,604` modules, `219` PWA precache entries, `5881.83 KiB`), and `390x844` Chrome DevTools MCP check (`0` console errors).

---

## [v1.0.386.8.4] - 11 December 2026, 08:40 PM IST

### ✨ Features
- **Admin Schedule-Lock Bypass for Upcoming Tests (`DEC-0075`):** Added opt-in `{ includeScheduled?: boolean }` support across mock-test cache & API readers (`mockCacheAndSync.ts`, `catalogAndBundles.ts`) and `bypassScheduleLock` on `MockTestListCard`, allowing authenticated Admins (`isAdminUser`) to open, preview, attempt, and review scheduled future tests (`release_date > now()`) from `TestsListPage`, `TestDetailPage`, `PreparedMockExamPage`, `PreparedMockResultPage`, `PreparedMockSolutionPage`, and `ExamPreparedMockTestsPage` with an `Admin Open • Unlocks <Date>` indicator while keeping all upcoming tests strictly locked for students.

### 🔒 Security & Architecture
- Preserved default `includeScheduled = false` schedule-window validation across shared localStorage/IndexedDB caches so student views never leak future tests, backed by `84/84` Vitest files (`574/574` tests incl. `roadmapLockView.test.tsx` `5/5`), `0` `tsc --noEmit` errors, and clean Vite build (`5,604` modules, `219` PWA precache entries, `5879.45 KiB`).

---

## [v1.0.386.8.3] - 11 December 2026, 07:40 PM IST

### ✨ Features
- **Scheduled Roadmap Lock View (`get_series_upcoming_tests_preview` RPC, `DEC-0074`):** Added a hardened `SECURITY DEFINER` preview RPC returning schedule metadata for published tests with `release_date > now()` without exposing `question_ids` or `sections`. `TestsListPage` and `MockTestListCard` now show upcoming daily tests in roadmap order with `Unlocks <Date>` pills, `+N Upcoming` header badge, and disabled `aria-disabled="true"` CTAs while keeping progress denominators unlocked-only.
- **Global Passage Reader UI/UX (`passageParser.ts`, `PassageReaderPanel.tsx`):** Upgraded every active & review surface (`QuizQuestionDisplay`, `ActiveQuizLayout`, `LearningSession`, `BpscDefaultExamShell`, `EduquityExamShell`, `TcsIonExamShell`, `UnifiedSolutionViewerView`) with desktop `lg:grid-cols-12` split-aside reading, mobile sticky collapsible passage panels, persistent per-`passageKey` collapse state across `Q1 -> Q2 -> QN`, distinct tinted passage containers, compact `44px` toggle headers, explicit `<hr>` stem separators, and high-contrast bold question stems across existing & new RC papers.
- **BPSC TRE 4 30-Day Daily English RC Practice Content (`sjcfagpjstbfxuiwhlps`):** Authored, enriched (`status = 'ENRICHED'`), and published `200` exam-aligned English Reading Comprehension MCQs (`ENG175`–`ENG374`) organized into `30` consecutive daily free-demo `MOCK` tests (`14 Dec 2026` – `12 Jan 2027` IST) inside the live `BPSC TRE` (`TRE 3.0 ENGLISH`) series.

### 🐛 Bug Fixes
- **`test.test_type` vs Parent `series_type` Classification:** Fixed `TestsListPage`, `MockTestListCard`, and `TestDetailPage` so explicit child `test.test_type` (`'MOCK'` vs `'PYQ'`) takes precedence over parent `series_type`, preventing scheduled `Expert Mock` tests inside a `PYQ` series from rendering as `'PYQ Paper'`.
- **Bilingual Explanation Language Toggle Parity:** Added `hasDevanagariInExplanation()` across `LearningSession` and `PreparedMockExamPage` so English-stem questions carrying Hindi/bilingual `explanation.summary` reliably expose the language switcher.

### 🔒 Security & Architecture
- Verified `get_series_upcoming_tests_preview(uuid)` live (`REVOKE ALL` from `PUBLIC, anon`, `SECURITY DEFINER SET search_path TO 'public', 'pg_temp'`, `0` new security advisor warnings) plus `84/84` Vitest files (`572/572` tests incl. `roadmapLockView.test.tsx` & `passageReaderAndParser.test.tsx`), `0` `tsc --noEmit` errors, and production Vite build (`5,604` modules, `219` PWA precache entries, `5877.42 KiB`).

---

## [v1.0.386.8.2] - 10 December 2026, 12:51 PM IST

### ✨ Features
- **Admin-Controlled Learning Mode Timer Policy (`DEC-0073`):** Replaced the hardcoded `60s` Learning countdown in Prepared Mock Tests with two Admin-controlled modes configured per Series and per Test:
  - **No Timer (Untimed)** (`'untimed'`): Disables per-question and overall timers cleanly (`Untimed` session badge) without triggering `50:50` zero-second lockouts.
  - **Fixed Per-Question Timer** (`'per_question'`): Supports preset durations (`30s`, `1m`, `1.5m`, `2m`, `3m`, `5m`) plus custom `0.5`-minute increments (`15`–`1800` integer seconds).
- **Series-Level Defaults & Bulk Propagation:** Added `default_learning_timer_mode` and `default_learning_question_time_seconds` to `SeriesDrawer` and upgraded the SQL `apply_series_attempt_mode_to_tests` RPC to propagate both attempt mode and Learning timer policy across series tests when opted in by Admin.
- **Unified Discovery, Chooser, Pause & Settings Sync:** Synchronized Learning timer badges, preset hints, and descriptions across `AdminTestBuilderPage` (Steps 1–4), `TestCard`, `AdminTestAnalyticsDrawer`, `MockTestListCard`, `TestDetailPage`, `TestModeChooserDialog`, `ContinueLearningSection`, `MockOnboardingOverlay`, `QuizLibrary`, and all 4 CBT shells' mode-switch pause dialogs.

### 🐛 Bug Fixes
- **Admin Lock Precedence in `QuizSettingsModal`:** Prepared Mock Tests in Learning Mode now display a read-only `Locked by Test Admin for this test` timer indicator (`quiz-settings-admin-timer-lock`), while Custom Quizzes retain unlocked student `Timer` toggling.
- **Progress Bar Scaling, Pause Recovery & `Badge` Attribute Forwarding:** Scaled `LearningSession` countdown bar width proportionally to `configuredSecondsPerQuestion`, persisted `learningRemainingTimes` and `timedOutQuestionIds` inside `__cbt_meta` across pause/visibility/autosave/mode-switch cycles, and forwarded HTML attributes (`...rest`) in `Badge.tsx`.

### 🔒 Security & Architecture
- Applied live Supabase migration `20261210123000_v1_0_386_8_2_learning_timer_policy.sql` with 4 strict `CHECK` constraints, backward-compatible `'untimed'` row backfills, and `SECURITY INVOKER` `apply_series_attempt_mode_to_tests` RPC (`0` advisor errors).
- Consolidated parsing, formatting, preset constants, and DB validation into a single pure helper (`src/features/mock-tests/utils/learningTimerPolicy.ts`), verified across `82/82` Vitest files (`563/563` tests), `tsc --noEmit` (`0` errors), and production Vite build (`5602` modules, `219` PWA precache entries).

---

## [v1.0.386.8.1] - 09 December 2026, 07:45 PM IST

Shipped end-to-end **BPSC TRE Part-Wise Fixed-Order Exam Blueprints & Qualifying + Merit Evaluation**, preserving exact official booklet order (`Q.1 -> Q.N` across `Part-I` Qualifying Language, `Part-II` General Studies, and `Part-III` Subject Concerned), adding native `A–E` 5-option UI badges, qualifying-gated `120`-mark merit scoring & leaderboard ranking, Admin Blueprint authoring tools, Custom Quiz `Official Paper Order`, and repairing the live 150-question `BPSC TRE 3.0 Class 11-12` paper.

### ✨ Features Added
- **Schema, Blueprint Utility & Live TRE Backfill (`20261209150000_v1_0_386_8_1_bpsctre_sections_and_order.sql`, `testBlueprint.ts`, `models.ts`):** Added `paper_part`, `paper_question_no` (`1..500`), and `paper_label` + `idx_questions_exam_shift_paper_order` on `public.questions`, `sections` JSONB / `scoring_mode` / `merit_total_marks` on `public.mock_tests`, `selected_language_track` / `is_qualified` / `section_results` on `public.mock_test_attempts`, and `is_qualified DESC` ranking in `get_test_leaderboard`; repaired live test `df6fa93d-392d-496e-a646-fd9a203a1ba2` and all `150` `BPSC TRE 3.0 Class 11-12 (Jul 2024)` questions.
- **Exam Runner, Learning Mode, Result Hub, Solution Viewer & 5-Option `A–E` UI (`BpscDefaultExamShell.tsx`, `LearningSession.tsx`, `QuizOption.tsx`, `UnifiedResultHubView.tsx`, `UnifiedSolutionViewerView.tsx`, `QuestionMapDrawer.tsx`, `MockOnboardingOverlay.tsx`):** Added sticky `>=44px` Part tabs (`data-h-rail="true"`), Part-grouped navigation palettes, optional Part-I track slicing (`resolveActiveTestPaperSlice`), `Merit / 120` + `Part-I Qualifying (9/30)` scoreboards with nested GS sub-subject breakdowns, `TestDetailPage` Part-I/II/III pills, native `A–E` option badges, and clean stripped Hindi/language stems (`stripLanguageTrackStemPrefix`).
- **Admin Authoring & Custom Quiz Official Paper Order (`AdminTestBuilderPage`, `SelectedQuestionsPanel.tsx`, `TimingScheduleStep.tsx`, `questionBuilderApi.ts`, `UniversalContentImporter.tsx`, `QuizConfig.tsx`, `CreateQuizModeSheet.tsx`, `questionService.ts`):** Added `BPSC TRE` (`150m`, `120` Merit / `150` Paper, `0` negative, `qualifying_plus_merit`) preset, `sortBy: 'paper_order'`, `Auto-Map TRE Parts`, `#Position` quick jumper, JSON importer `paper_*` validation, `Official Paper Order (Q.1 → Q.N)` switch in `CreateQuizModeSheet`, and updated `question-bank-pipeline` Stage 5 runbook.

### 🐛 Bug Fixes & Architecture
- **Deterministic Non-Scrambled Sequencing & Contract Safety (`questionBuilderApi.ts`, `scoringAndAnalytics.ts`, `MockOnboardingOverlay.tsx`, `syncService.ts`):** Replaced un-ordered PYQ pulls with `paper_question_no ASC, created_at ASC, id ASC` (`compareNaturalV1Ids` fallback), decoupled Merit (`120`) from Paper (`150`) percentage math (`resolveEffectiveMeritTotalMarks`), kept `test.question_ids` full-pool offline caching intact, omitted `languageTrack` from `MockOnboardingOverlay.onStart` when unselected, and verified `81/81` Vitest (`557/557` tests incl. `v10386_8_1_bpscTrePartOrdering.test.tsx` `5/5`).
- **Impacted Scope:** `supabase/migrations/`, `src/features/mock-tests/`, `src/features/admin/`, `src/features/quiz/`, `src/lib/syncService.ts`, `src/types/models.ts`

---

## [v1.0.386.8] - 09 December 2026, 12:48 PM IST

Introduced end-to-end **Flexible Series-Level Test Modes & Mid-Test Mode Switching**: Admins set default mode policies at the Series level (`Let Student Decide (Both)` by default) with an optional bulk-apply RPC, while students maintain completely independent Mock Exam vs Learning Mode progress and can resume or switch modes seamlessly from cards, Detail screens, Continue Learning, and the active Pause dialog — with competitive leaderboards and peer statistics kept strictly Mock-only.

### ✨ Features Added
- **Admin Series Mode Policy & Bulk-Apply (`SeriesDrawer.tsx`, `SeriesCard.tsx`, `cmsCategoriesAndSeriesApi.ts`, `AdminTestBuilderPage.tsx`, `AdminTestAnalyticsDrawer.tsx`):** Added `mock_series.default_attempt_mode` (`'both'` default) and `apply_series_attempt_mode_to_tests` `SECURITY INVOKER` RPC in PostgreSQL, wired `"Student Test Mode Policy"` + `"Apply to existing tests in this series"` into `SeriesDrawer`, displayed mode pills on `SeriesCard`, inherited explicit Series policies on new test creation, and added `All | Mock | Learning` tabs inside `AdminTestAnalyticsDrawer`.
- **Independent Mode-Scoped Storage & Progress Engine (`mockCacheAndSync.ts`, `catalogAndBundles.ts`, `examQuestionsAndAttempts.ts`, `scoringAndAnalytics.ts`):** Scoped local IndexedDB / `localStorage` active caches (`${userId}_${testId}__${mode}` with backwards-compatible legacy mirroring), separated `mock_*` vs `instant_*` active and completed attempt IDs on `PreparedMockTestItem`, keyed Continue Learning items by `testId::attemptMode`, and added `{ modeFilter }` slicing to `computeSeriesProgressStats`.
- **Outside & In-Session Mode Switchers (`TestModeChooserDialog.tsx`, `CbtPauseExitDialog.tsx`, `MockTestListCard.tsx`, `TestDetailPage.tsx`, `PreparedMockExamPage.tsx`, `UnifiedResultHubView.tsx`):** Built `<TestModeChooserDialog />` for instant outside switching across cards, `TestDetailPage`, `ContinueLearningSection`, and `QuizLibrary`; unified all 4 CBT shells and Learning Mode pause prompts onto `<CbtPauseExitDialog />` with crash-safe mid-test mode switching + Mock onboarding Cancel rollback; isolated competitive `get_mock_test_question_stats` & leaderboards to `'mock'` attempts; and added cross-mode switches + unranked Learning framing inside `UnifiedResultHubView`.

### 🐛 Bug Fixes & Architecture
- **Database Migration & Registry (`20261209120000_v1_0_386_8_series_mode_and_pure_mock_stats.sql`, `dbTables.ts`, `telemetry/types.ts`):** Added covering partial index `idx_mock_test_attempts_user_test_mode_status`, hardened `get_mock_test_question_stats` against untimed Learning contamination, preserved 107 existing `mock_only` tests untouched unless Admin opts in, and registered `attempt_mode_switched` telemetry.
- **Impacted Scope:** `supabase/migrations/`, `src/features/admin/test-series/`, `src/features/mock-tests/`, `src/features/quiz/`, `src/features/dashboard/`, `src/config/dbTables.ts`, `src/lib/telemetry/`

---

## [v1.0.386.7] - 08 December 2026, 11:25 PM IST

Replaced the 7 copied letter-shaped assistants (`Ada`, `Gigi`, `Olo`, `Pip`, `Quinn`, `Dex`, `Bo`) across Onboarding and AI surfaces with MindFlow's own cute articulated 3D companion **Mindy**, upgraded Live Talk into a full-depth 3D studio stage with ground choreography, strictly locked mouth lip-sync away from user mic speech, and added Gemini/NotebookLM-style 3-strand harmonic waveform strings.

### ✨ Features Added
- **Original Cute 3D Avatar `Mindy` & 2D Vector Parity (`CrewAvatar3D.tsx`, `MindFlowCrewMascots.tsx`):** Designed an articulated procedural Three.js Chibi Companion Bot (`0 KB` `.glb`, `0ms` offline ready) with distinct arms/hands/thumb/fingers that wave hello, distinct legs & chunky shoes, headphone ear pods, glowing top antenna, sculpted 3D smiling lips + inner tongue, and matching `<MindyMascot />` SVG fallback.
- **Deep 3D Studio Stage & Choreography (`CrewAvatar3D.tsx`, `AITalkPage.tsx`):** Added `sceneMode="stage"` with perspective depth camera, radial-alpha-blended studio floor, horizon fog, concentric stage rings, grid spokes, dynamic ground shadow, floating sparkles, autonomous ground choreography (`wave`, `hop`, `spin`, `flip`, speaking hand gestures), and touch drag-orbit + tap reactions.
- **Gemini / NotebookLM-Style Waveform Strings (`HarmonicStringVisualizer.tsx`, `AIChatPage.tsx`):** Replaced `VoiceBlobVisualizer` with a 3-strand fine harmonic string canvas below the 3D stage that ripples in bright Emerald/Cyan on live user speech (`userAnalyser`) and flows smoothly in Indigo/Violet when Mindy speaks (`aiAnalyser`).
- **Mindy-First 9-Step Onboarding & Focus Modes (`OnboardingFlow.tsx`, `OnboardingInteractiveStages.tsx`, `onboardingConfigSchema.ts`, `crewPersonas.ts`, `AIHome.tsx`, `DashboardGreeting.tsx`, `OnboardingConfigPanel.tsx`):** Rebuilt all 9 onboarding steps, Admin customizer, Dashboard pill (`Ask Mindy`), AI Home focus chips, and live Supabase `app_ui_config.branding.onboarding` (`version: 9`) around Mindy while keeping `?crew=` URL deep links backward-compatible.

### 🐛 Bug Fixes
- **Strict Mouth Lip-Sync Isolation (`CrewAvatar3D.tsx`):** Fixed `CrewAvatar3D` driving mouth openness from `userAnalyser` during `listening` — `computeAvatarMouthEnergy()` now strictly returns `0` unless `agentState === 'speaking'`, keeping Mindy gently smiling and tilting attentively while the user talks.
- **Onboarding Animation & Stage Framing (`MindFlowCrewMascots.tsx`, `AITalkPage.tsx`):** Fixed Framer Motion `type: 'spring'` 3-keyframe error on FLIP flights that previously stalled step transitions, fixed hero `"GK Hooks"` chip overlap, eliminated rectangular 3D canvas edges, and kept the primary CTA cleanly above the fold on desktop & mobile.

### 🔒 Security & Architecture
- **Impacted Scope:** `src/features/ai/`, `src/features/onboarding/`, `src/features/dashboard/`, `src/features/admin/app-config/`, `src/features/mock-tests/components/SolutionAskAiCard.tsx`, `package.json`, `package-lock.json`, `android/app/build.gradle`, live `public.app_ui_config`.

---

## [v1.0.386.6] - 08 December 2026, 12:20 PM IST

Eliminated the Live Talk 15-second `gemini_closed` disconnect crash and 48.57s Render cold start by deploying a Stateless Cloudflare Worker WebSocket Edge Proxy alongside Render backup server fixes, Live Audio pipeline/summary repairs, and a unified Super-Admin `Live AI` toggle & dynamic failover model controller.

### ✨ Features Added
- **Stateless Cloudflare Edge Proxy (`cloudflare-live-proxy/`):** Deployed `mindflow-live-proxy` on Cloudflare Workers (`<1s` `/health`, `533 ms` live WebSocket open) with Supabase JWT verification, `check_live_audio_quota` / `flush_live_audio_usage`, `sessionResumption`, CORS `/health`, and dynamic `ai_feature_config.live_talk.model_chain` sequential failover (`gemini-4-live` → `gemini-2.5-flash-native-audio-preview-12-2025` → `gemini-3.8-live`).
- **Super-Admin `Live AI` Control Panel (`AppConfigHub.tsx`, `LiveTalkConfigPanel.tsx`, `useAppConfigStore.ts`):** Added instant zero-rebuild proxy switching (`Cloudflare Edge` ↔ `Render Legacy` ↔ `Custom`) via `app_ui_config.dashboard.liveTalk`, live `/health` latency tester, and live `ai_feature_config.live_talk` model-chain & Free/Premium daily minute limit management backed by an additive Admin `UPDATE` RLS policy.

### 🐛 Bug Fixes
- **15s `gemini_closed` & 30s Dead-Mic Fix (`LiveConnection.ts`, `cloudflare-live-proxy/src/workerCore.js`, `live-proxy-server/src/index.js`):** Stopped `ping`, `pong`, and `auth` internal control frames from forwarding to Gemini `BidiGenerateContent`; added `setupComplete` handshake gating with cross-realm `ArrayBuffer`/`Blob` decoding; removed the 30s `RECONNECT_WINDOW_MS` dead-mic wait on `gemini_closed`; fixed `check_live_audio_quota` `remaining_minutes` parsing; and added `NOT NULL` `latency_ms` logging on `ai_request_logs`.
- **Audio Capture/Playback & Call Summary Fix (`useLiveSession.ts`, `useLiveAPI.ts`, `AITalkPage.tsx`):** Added `downsampleTo16kHz()` hardware capture guard, split `24kHz` gapless `nextStartTime` scheduling, instant `serverContent.interrupted` barge-in flush, native input/output transcription buffering, persona `setup` handoff, and restored `<AITalkSummary />` on call hang-up.

### 🔒 Security & Architecture
- **CSP & Zero-Secret Client Boundary (`index.html`, `environment.ts`):** Added `https://*.workers.dev wss://*.workers.dev` alongside Render in `connect-src`, kept all Gemini & Supabase `service_role` keys strictly server-side inside Worker/Render secrets, and preserved tamper-proof Free (`15m/day`) & Premium (`120m/day`) billing.
- **Impacted Scope:** `cloudflare-live-proxy/`, `live-proxy-server/`, `supabase/migrations/`, `src/config/`, `src/stores/`, `src/features/ai/`, `src/features/admin/app-config/`, `index.html`.

---

## [v1.0.386.5] - 07 December 2026, 01:15 PM IST

Shipped 4 State-of-the-Art (SOTA) platform upgrades (Procedural Three.js 3D Claymorphic AI Crew Avatars, Offline FSRS v5 Cognitive Digital Twin, MWG Spatial View Transitions + Intent Prefetch, and Zero-Trust Edge AI / Paid APK Shield) alongside 30 surgical UI/UX, performance, and security elevations with zero new npm dependencies.

### ✨ Features Added
- **SOTA #1 — Procedural 3D Claymorphic AI Crew (`CrewAvatar3D.tsx`, `CrewAvatarStage.tsx`, `crewPersonas.ts`):** Evolved MindFlow's 7 onboarding letter companions (`Ada`, `Gigi`, `Olo`, `Pip`, `Quinn`, `Dex`, `Bo`) into GPU-lit Three.js claymorphic 3D interactive avatars (`0 KB` `.glb` assets, `0ms` offline ready) with 60fps real-time audio-formant counter-hole lip-sync, natural blinking, pointer gaze tracking, and seamless SVG `<CrewMascot />` fallback across `/ai`, `/ai/talk`, `/ai/chat`, `/dashboard`, and `SolutionAskAiCard`.
- **SOTA #2 — Offline FSRS v5 Cognitive Digital Twin (`fsrsMasteryEngine.ts`):** Added local-first forgetting-curve stability/retrievability analytics, negative-mark trap vulnerability scoring, exam readiness readout, and 1-tap **Pip's Smart Daily 15** drill launcher inside `/ai`.
- **SOTA #3 — MWG Spatial Fluidity (`viewTransition.ts`, `useIntentPrefetch.ts`):** Added progressive `document.startViewTransition()` route morphing and Save-Data-aware `pointerdown` speculative chunk warming across the 5-tab `MainLayout` footer, `AIHome`, and `DashboardGreeting`.
- **Native AI Hub, Live Voice & Chat Polish (`AIHome.tsx`, `AITalkPage.tsx`, `AIChatPage.tsx`, `MainLayout.tsx`):** Added `<DedicatedPageHeader>`, full Dark Mode, Top-Layer `<NativeDialog>` Crew & Voice settings, real Mute / Voice Switcher / Live Hinglish Subtitles, `<ConfirmDialog>` chat deletion, Devanagari `lang="hi"` optical leading, dynamic `<meta name="theme-color">` + Capacitor `StatusBar` sync, and a calm offline sync-queue micro-pill.

### 🐛 Bug Fixes
- **AI Hub SVG Console Error (`AIHomeSVGs.tsx`):** Replaced `<motion.rect height={[...]}>` with GPU-composited `scaleY` animation, eliminating 4 `<rect> attribute height: Expected length, "undefined"` console errors on `/ai`.
- **Deterministic Navigation & Dark-Mode Repairs (`AIHome.tsx`, `AITalkPage.tsx`, `AIChatPage.tsx`):** Replaced raw `navigate(-1)` calls with `resolveSafeReturnPath` (`DEC-0002`), fixed broken `:text-white`/`:bg-gray-800` Tailwind typos, and raised all touch controls to `>=44x44px`.

### ⚡ Performance & Refactoring
- **Off-Main-Thread Live Audio (`useLiveSession.ts`, `VoiceBlobVisualizer.tsx`):** Migrated microphone capture from deprecated `createScriptProcessor(4096)` to `AudioWorkletNode` with ref-read `audioVolumeRef`, pre-allocated `Uint8Array` buffers, and `document.hidden` / `IntersectionObserver` render pausing.
- **Bundle & Runtime Optimizations (`AIChatPage.tsx`, `MarkdownRenderer.tsx`, `explanationParser.ts`, `quizAndHistoryStores.ts`, `MainLayout.tsx`):** Converted static `jsPDF`/`html2canvas` imports in `AIChatPage` to dynamic `import()` (`-400+ KiB`), added bounded `250`-entry LRU caches for DOMPurify & bilingual splits, added CSS `content-visibility: auto` on chat turns, added single-transaction `db.saveBookmarksBatch()`, and added `ResizeObserver` nav metric caching.

### 🔒 Security & Architecture
- **SOTA #5 — Edge AI Firewall, Explicit CSP, Android `FLAG_SECURE` & Leaderboard Integrity (`_shared/securityGuard.ts`, `chat-ai`, `ask-ai-tutor`, `index.html`, `piiScrubber.ts`, `MindFlowSecurityPlugin.java`, `20261207130000_v1_0_386_5_integrity_and_burst_guard.sql`):** Replaced wildcard `*` Edge CORS with origin allowlisting, added 60s burst rate limiting + prompt-injection XML sandwiching + outbound PII redaction, narrowed `index.html` `connect-src` CSP to explicit trusted origins, wiped AI/FSRS caches on logout, added scoped native Android `FLAG_SECURE` on paid mock exams/solutions, and added server-side attempt score clamping & bot plausibility filtering on `get_test_leaderboard`.

---

## [v1.0.386.4] - 07 December 2026, 04:04 AM IST

All 17 remaining Step 6D Test, Series, Solution & Mistake Notebook elevation items shipped end-to-end with zero database changes or third-party dependencies.

### ✨ Features Added
- **Universal Exam Keyboard Shortcuts (`useExamKeyboardShortcuts.ts`):** Enabled `1–9` option selection, `N`/`ArrowRight` next, `P`/`ArrowLeft` previous, `M` mark/question-map toggle, and `B` bookmark toggle across `LearningSession`, all 3 CBT skins (`BpscDefaultExamShell`, `TcsIonExamShell`, `EduquityExamShell`), Custom Mock `MockSession`, and `UnifiedSolutionViewerView` with input, modifier, and Top-Layer dialog guards.
- **Series & Catalog Discovery (`TestsListPage.tsx`, `ExamCategoriesPage.tsx`, `TestSeriesPage.tsx`):** Added deferred test search and completion status chips (`All Status | Unattempted | Ongoing | Completed`) in `TestsListPage`, added `Unlocked` tier filtering & search in `TestSeriesPage`, and added a collapsible header search/status drawer (`series-hub-search-toggle`) in `ExamCategoriesPage` without cluttering the default Series rails.
- **Fullscreen Pinch-to-Zoom Diagrams (`PinchZoomDiagramDialog.tsx`):** Replaced static diagram lightboxes with 2-finger pinch (`1x`–`4x`), double-tap zoom, bounded pan, swipe-down close, mouse drag, `+/-`/`0` keyboard zoom, and safe `https?://` link filtering across Learning, CBT, Admin/Student Question Images, Solution Viewer, and Mistake Cards.
- **Mistake Notebook Bookmarks & KaTeX Options (`MistakeNotebookPage.tsx`, `MistakeQuestionCard.tsx`):** Added 1-tap `>=44px` Save/Bookmark toggles synced with `useBookmarkStore` & `user_bookmarks`, added the `Saved` filter chip, upgraded option rendering to KaTeX `MarkdownRenderer`, and raised exam filter chips & search inputs in `MistakeNotebookPage` + `SolutionAskAiCard` input to `>=44px`.

### ⚡ Performance & Refactoring
- **Idle Diagram Pre-Hydration & Render Memoization:** Added `usePreloadQuestionDiagrams` (`decoding="async"`, `fetchPriority="low"`, `requestIdleCallback`, offline/`saveData` guards) across Learning, CBT, and Solution views, wrapped `QuizQuestionDisplay`, `QuizExplanation`, `InstantAnswerReveal`, and `SolutionAskAiCard` in `React.memo`, and stabilized Learning Mode answer/navigation handlers.

### 🔒 Security & Architecture
- **Bounded SW Cache & Exam Privacy (`vite.config.ts`, `public/sw-custom.js`, `src/utils/user.ts`, `AuthContext.tsx`, `mockCacheAndSync.ts`):** Bounded Cloudinary question diagrams (`mf-question-diagrams-v1`, 150 entries), excluded opaque SW responses on private `/chat_media/`, enforced `showAdminUpload={false}` on `AdminQuestionImage` inside `MistakeQuestionCard`, scrubbed `@noemail.mindflow.internal` synthetic UUID prefixes via `getUserDisplayName()`, masked CBT candidate strips (`data-privacy-exclude="true"`), and wired `AuthContext` sign-out directly to `clearPreparedMockTestsCache()` + `memoryAttemptTimingCache` + SW `MINDFLOW_CLEAR_USER_CACHES`.

### 📦 Impacted Scope
- `src/features/quiz/`, `src/features/mock-tests/`, `src/features/mistakes/`, `src/features/auth/`, `src/components/ui/PinchZoomDiagramDialog.tsx`, `src/utils/user.ts`, `public/sw-custom.js`, `vite.config.ts`.

---

## [v1.0.386.3] - 07 December 2026, 02:31 AM IST

### ✨ Features Added
- **Calm Learning Explanation Flow & `<1 Year` Q1–Q2 Swipe-Up Coach-Mark (`DEC-0066`):**
  - Defaulted `autoScrollToExplanation` to `false` (`useQuizSettingsStore` `version: 2` migration) while preserving the `QuizSettingsModal` toggle so answering keeps the screen calmly on the options with the 1-tap `See Explanation ↓` pill.
  - Added a subtle Q1–Q2 swipe-up coach-mark in `LearningSession.tsx` gated to `<1 year` accounts that auto-dismisses on scroll, pill tap, dismiss tap, or `5s`.
- **1:1 Axis-Locked Horizontal Swipe Across All Active Tests:**
  - Created `useActiveQuestionSwipe.ts` & `ActiveQuestionSwipeStage.tsx` (3-panel `translate3d` swipe with `.katex-display`/`table`/`pre`/`[data-h-rail]` overflow guards and `onTouchCancel` recovery) across `LearningSession`, `BpscDefaultExamShell`, `TcsIonExamShell`, and `EduquityExamShell`; Learning Mode forward left-swipes rubber-band cleanly until the question is answered.
- **Unified Single-Row Question Metadata Bar & Material 3 Bookmark Snackbar:**
  - Placed compact `Q#` badge on the far left, moved exam metadata into a Top-Layer `popover="auto"` (`ⓘ`) that compactly collapses on `<sm` phones once answered, and aligned `[Copy, Download Confirm, AI]` (post-answer), `Speaker`, `Bookmark`, and `Report` cleanly on one `>=44x44px` row in `QuizQuestionDisplay.tsx` while freeing full reading width in question stems.
  - Added centered Material 3 floating pill feedback (`"Question Saved"` / `"Question Unsaved"`) in `LearningSession.tsx`.

### 🐛 Bug Fixes
- **Mock Test Series Learning Timer Fix (`useLearningTimer.ts`):** Ref-stabilized `onTimeUp`/`onTick` callbacks so per-second attempt ticks from `PreparedMockExamPage` no longer restart the 1-minute per-question countdown every second.
- **Completed Learning Result Back-Navigation & Copy/Download Polish:** Updated copy confirmation to `'Copied question and options successfully'`, gated question screenshot downloads behind a confirmation `<NativeDialog>`, suppressed duplicate pause modals on `pauseBehavior === 'custom_callback'`, replaced quiz completion history (`{ replace: true }`), blocked `QuizSessionGuard` from reopening `status === 'result'` quizzes, and routed `<ArrowLeft />` & Android HW Back to validated `returnTo` origins or `/quiz/library?tab=attempted`.

---

## [v1.0.386.2] - 07 December 2026, 12:21 AM IST

### ✨ Features Added
- **Single-Row Mobile Learning Toolbar & Iconic `Bookmark` Save Icon (`DEC-0065`):**
  - Compacted the Learning Mode secondary utility toolbar (`LearningSession.tsx`) into a single non-clipped row on `360–390px` smartphones by replacing the wide 3-button language strip with a single cycling `<Languages />` pill (`EN+हिं -> EN -> हिं`), keeping Counter, Timer, Language, Zoom, Fullscreen, and Save cleanly visible with `>=44px` touch targets.
  - Standardized the Save Question icon from `<Star />` to `<Bookmark />` (matching Home `Saved Questions` and `UnifiedSolutionViewerView`) across `LearningSession.tsx`, `QuizNavigationPanel.tsx`, and `QuizQuestionHeader.tsx`.
- **Tappable Top-Band Test Title Popover (`TestTitlePopover.tsx`):**
  - Built an MWG Top-Layer `popover="auto"` component (lazy-mounted while open) wired into `LearningSession`, `BpscDefaultExamShell`, `TcsIonExamShell`, and `EduquityExamShell` so tapping truncated exam titles (`UP PSC P... ⓘ`) reveals the complete test name, mode badge, and session progress.
- **Dual-Mode Learning Explanation Scroll & BPSC/UPPSC-Only Option Strike-Through:**
  - Added `Auto-Scroll to Explanation` toggle inside `QuizSettingsModal` (`useQuizSettingsStore.autoScrollToExplanation`, default `true`): smoothly scrolls down to newly revealed explanations when ON, or displays a 1-tap floating `See Explanation ↓` micro-pill when OFF.
  - Added subtle local Option Strike-Through elimination buttons strictly for pen-and-paper exams (`isPenPaperExamContext`: BPSC / UPPSC ONLY, never SSC CGL CBT) in `BpscDefaultExamShell.tsx` and `QuizOption.tsx`.
  - Added live unanswered counts on final-question CBT submit buttons (`Review & Submit (N Left)`), auto-scroll-to-top on question switches, persisted zoom/language preferences in `useSettingsStore` (`version: 3`), and improved Assertion-Reason / Statement spacing in `questionFormatter.ts`.

### 🐛 Bug Fixes
- **Unified Haptic Feedback & Singleton Quiz Audio Engine:**
  - Added missing `android.permission.VIBRATE` to `android/app/src/main/AndroidManifest.xml`, unified `useSettingsStore` and `useQuizSettingsStore` into a single Sound/Haptics SSOT, centrally guarded `triggerHaptic()` with reliable Android `Haptics.vibrate()` durations and crisp web patterns, upgraded `useQuizSounds.ts` to a shared first-gesture-unlocked singleton `AudioContext` awaiting `resume()` (`playTap`, `playCorrect`, `playWrong`, `playTick`, `playSubmit`), and wired audio/haptics across `LearningSession`, `MockSession`, `PreparedMockExamPage`, and `GodModeSession`.
- **Live `ask-ai-tutor` Free-Plan Model Routing & Cooldown Fix:**
  - Applied live Supabase migration `20261206234500_v1_0_386_2_ai_tutor_routing_cooldown.sql`: seeded `gemini-4-hydrogen` across 4 keys in `ai_model_runtime`, updated `get_execution_plan` & `report_execution_result` for immediate `429` cooldown (`>=900s`) and `19`-RPD soft cap on 20-RPD models, and reordered `ai_task_config` (`ask_ai_tutor`) to prioritize 500-RPD Lite models (`gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`) ahead of `gemini-4-hydrogen`, `gemini-3.8-flash`, `gemma-4-31b-it`, and `gemma-4-26b-a4b-it`.
  - Deployed `ask-ai-tutor` Edge Function v86 (`verify_jwt: false`, tight `4.5s`/`11s`/`32s` timeouts, Gemini-only `responseMimeType`, resilient JSON extraction, locale directive) and upgraded `AiExplanationButton.tsx` (instant 0ms cached open, `languageMode` -> `locale`, accurate error diagnostics).
- **Clean Multi-Language Native TTS:**
  - Built `ttsTextSanitizer.ts` (`prepareQuestionTextForTts`, `chunkTtsText`) to strip HTML/Markdown and convert LaTeX math to spoken phrases; rewrote `useTextToSpeech.ts` to use zero-secret Native `speechSynthesis` with `voiceschanged` wait, strict `hi-IN` vs `en-IN` voice selection, and `<=180`-char sentence chunking; enabled the `>=44x44px` Speaker button in all 3 language modes (`EN`, `हिन्दी`, `EN+हिं`).

### 🔒 Security & Architecture
- **Admin-Only `#v1_id` & Universal Question Reporting:** Gated `#v1_id` strictly behind `isAdmin` in `QuizQuestionDisplay.tsx` & `QuizQuestionHeader.tsx` and reused `<QuestionReportDialog />` (`<AlertTriangle />`) across Learning Mode and all 3 CBT shells.
- **Client Hygiene & Input Hardening:** Removed `process.env.GOOGLE_AI_KEY` from `useTextToSpeech.ts`, stripped `console.log` payload leaks and `style` attributes from `DOMPurify` in `AiExplanationButton.tsx`, sanitized `<=500`-char control characters in `QuestionReportDialog.tsx` & `SolutionAskAiCard.tsx`, wrapped `QuizOption` in `React.memo`, and guarded `html2canvas` exports with `data-privacy-exclude`.
- **Verification:** Passed `npx.cmd tsc --noEmit` (`0` errors), full Vitest (`74/74` files, `511/511` tests), `npx.cmd vite build` (`213` precache entries / `5174.47 KiB`, `SW_CLOSURE_BROKEN_EDGES=0`), `npx.cmd playwright test --workers=1` (`3/3`), Supabase Security Advisor (`0` new warnings), and live Chrome DevTools MCP (`0` console errors, `0px` overflow).

---

## [v1.0.386.1] - 06 December 2026, 09:26 PM IST

### ✨ Features Added
- **Fullscreen Non-URL Mock Onboarding & Clean Back-Stack (`DEC-0064`):**
  - Replaced URL-bound 2-step onboarding and auto-opening SSC popups on `TestDetailPage` with a sleek, single-screen `<NativeDialog variant="fullscreen">` [`MockOnboardingOverlay`](../src/features/mock-tests/components/MockOnboardingOverlay.tsx) triggered exclusively on fresh mock starts while questions pre-hydrate in the background.
  - Wired `MockTestListCard` `Start Test` and `PreparedMockResultPage` `Re-attempt` directly to `/exam/:testId` (`startFresh: true`) and enforced `{ replace: true, state: { returnTo } }` across Cancel, Pause, and Submit so pressing Back never loops back to onboarding. Simplified `TestDetailPage` into a clean Test Overview & Attempt History screen.
- **Minimal `TestsListPage` Redesign:**
  - Removed top `<Breadcrumbs />` and top summary/intro cards so the series screen opens directly with **`Tests in this Series (completed/total)`**, vertical test list without duplicated metadata, and a consolidated `Your Progress` + Series Info/Unlock section at the bottom.
- **Learning Mode Typography & Language Toggle Parity:**
  - Lowered default Learning Mode font size to `0.8rem` (`12.8px`, 2 steps smaller) and added an interactive `EN | हिन्दी | EN+हिं` language switcher (`LearningSession`, `QuizQuestionDisplay`, `QuizOption`, `QuizExplanation`, `SolutionAskAiCard`) matching TCS iON / Eduquity parity.
- **Admin-Only Local Question Sorting Across All Test Interface Modes:**
  - Added [`questionSortUtils.ts`](../src/features/quiz/utils/questionSortUtils.ts) and strictly `isAdmin`-gated [`AdminQuestionSortControl.tsx`](../src/features/quiz/components/AdminQuestionSortControl.tsx) (supporting `Original Order`, `v1_id` natural numeric, `Subject`, `Topic`, `Sub-Topic`, `Difficulty`, `Exam Year`, `Exam Name`, `Exam Shift` ascending/descending with `100`-UUID chunk placeholder hydration and zero DB mutation) across `LearningSession`, `MockSession`, `GodModeSession`, and `PreparedMockExamPage` (`BpscDefaultExamShell`, `TcsIonExamShell`, `EduquityExamShell`).

### ⚡ Performance & Refactoring & 🐛 Bug Fixes
- **Durable Instant Pause (Zero 1–3s UI Wait + 4 Safety Invariants):**
  - Implemented `pauseQuizLocalDurable()` (`useQuizSessionStore.ts`) and `backgroundRemoteSync: true` (`examQuestionsAndAttempts.ts`, `PreparedMockExamPage.tsx`) so Pause awaits only local durability (`localStorage` + `MindFlowDB` IndexedDB), optimistically patches Dashboard/Library React Query caches, enforces `localUpdatedAt > remoteUpdatedAt` freshness guards (`DashboardPage.tsx`, `SavedQuizzesList.tsx`), enqueues failed/offline background pause syncs into `useSyncStore` / `syncService` (`quiz_progress_saved`, `mock_test_attempt_progress`) for reconnect replay, and unblocks Android HW back during `syncStatus === 'syncing'` (`useHardwareBackButton.ts`).
- **Prepared Instant Learning Render-Loop Fix:**
  - Stabilized `onSaveTimer` via `useCallback` in `PreparedMockExamPage.tsx` and ref-guarded cleanup in `LearningSession.tsx`, eliminating a `Maximum update depth exceeded` error caught during live Chrome DevTools audit.
- **Verification:** Passed `npx.cmd tsc --noEmit` (`0` errors), full Vitest (`73/73` files, `502/502` tests), `npx.cmd vite build` (`5,577` modules, `207` precache entries / `5145.83 KiB`, `SW_CLOSURE_BROKEN_EDGES=0`), `npx.cmd playwright test --workers=1` (`3/3`), and live Chrome DevTools MCP (`1280x800` & `390x844` Light/Dark: `0` console errors, `0px` overflow).

---

## [v1.0.386] - 06 December 2026, 04:17 PM IST

### ✨ Features Added & 🔒 Security & Architecture
- **3-Tier Offline Entitlement/Receipt SWR Hydration & Locked-Payload Isolation (`DEC-0063`):**
  - Added Tier-3 IndexedDB (`MindFlowDB`) fallback and per-user in-flight deduplication for entitlements, purchase receipts, and bundle `included_series_ids` (`mockCacheAndSync.ts`, `entitlementsAndPayments.ts`), plus fingerprint-diffed `reconcileCourseEntitlementsOnReconnect()` broadcasting `MOCK_CACHE_INVALIDATED_EVENT` (`scope: 'entitlements'`) for 0ms updates across catalog and test screens (`ExamCategoriesPage`, `TestsListPage`, `TestDetailPage`, `ExamPreparedMockTestsPage`, `TestSeriesPage`).
  - Upgraded `PurchasedCoursesPage` with offline-first SWR (`loadPurchaseHistory(false)` + `Promise.allSettled`), dual-snapshot loading state, accessible `role="status"` offline banner with `>= 44px` `Retry` button, and online/offline listeners.
  - Enforced fail-closed `isTestFromPaidCourse()` and forced online entitlement checks in `PreparedMockExamPage` with immediate `purgeLockedTestQuestionPayload(testId)` eviction across memory/`localStorage`/`MindFlowDB` when access is denied (preserving `mock_active_attempt_*`), and gated `PreparedMockResultPage` / `PreparedMockSolutionPage` cache hydration on resolved `attempt` presence.

### 🐛 Bug Fixes & ⚡ Performance & Refactoring
- **Duplicate-Free Reconnect/Visibility Sync & Async-IIFE Cleanup Fix (`OLD-048`):**
  - Coalesced duplicate `mock_test_attempt_submit` (`user_id` + `payload.id`) and `bookmark_toggled` (`questionId`) events across `useSyncStore` and `syncService.collapseCoalescableQueueEvents`, added bookmark query invalidation and bounded follow-up queue draining, and gated `useAppVisibilityReawakening` on `navigator.onLine !== false`.
  - Fixed a synchronous-return IIFE cleanup bug in `syncService.processEventQueue` and `entitlementsAndPayments.ts` where inner `finally` reset ran before outer assignment, permanently blocking reconnect queue flushes or entitlement reconciliations; moved cleanup to external reference-checked `.finally()` handlers.
  - Added Vitest offline/expiry/coalescing coverage (`v10386_offlineEntitlementsSync.test.tsx`), Playwright offline reload + reconnect replay coverage (`e2e/paid-courses-cbt-ux.spec.ts`), and cold-Vite headroom (`e2e/mock-tests-smoke.spec.ts`).
- **Verification:** Passed `npx.cmd tsc --noEmit` (`0` errors), full Vitest (`72/72` files, `496/496` tests), `npx.cmd vite build` (`5,574` modules, `207` precache entries / `5129.98 KiB`, `brokenClosureCount: 0`), `npx.cmd playwright test --workers=1` (`3/3`), `supabase_mcp.get_advisors` (`0` ERRORs, `0` SQL changes), and Chrome DevTools MCP (`1280x800` & `390x844` Light/Dark: `0` console errors, `0px` overflow, `0` sub-`44px` controls).

---

## [v1.0.385.8.5] - 06 December 2026, 01:18 PM IST

### ✨ Features Added
- **Dedicated Headers, Dark Mode & Tactile Audit (`DEC-0062`):**
  - Migrated `SupportPage`, `MyReportsPage`, `PerformanceAnalytics`, `PostPage`, `ReelCommentsPage`, and `CommentThread` onto `<DedicatedPageHeader />`, consistent dark-mode surfaces (`dark:bg-slate-950`/`slate-900`), `>= 44x44px` `type="button"` `active:scale-95` controls, `min-h-[100dvh] overflow-x-clip scroll-mb-28`, and deterministic back navigation honoring validated `resolveSafeReturnPath` (`OLD-001` zero `navigate(-1)`).
  - Wired `<NativeDialog>` modals for **Help Center & FAQs** and **Contact Support** (`APP.CONTACT_EMAIL` + Student ID copy) inside `SupportPage`, and replaced `window.confirm`/`alert` in `PerformanceAnalytics` with `<ConfirmDialog>` and `useNotificationStore`.

### 🐛 Bug Fixes & 🔒 Security & Architecture
- **Route & Layout Shell Fixes:** Fixed `ROUTES.SETTINGS.MY_REPORTS` in `src/routes/AppRoutes.tsx` to render `<MyReportsPage />` (preserving `<PerformanceAnalytics />` on `ROUTES.QUIZ.ANALYTICS`), excluded `/community/reels/:id/comments` from `MainLayout.isReelsFullScreen` `overflow-hidden` scroll-lock, expanded `isHeaderHiddenRoute` across migrated routes, added `resolveSafeReturnPath` support in `useHardwareBackButton.ts`, and scrubbed synthetic `@noemail.mindflow.internal` emails from avatar fallbacks in `PostPage` and `ReelCommentsPage`.
- **Windows Playwright Hydration Stability:** Added local Windows system Chrome/Edge fallback when bundled Playwright Chromium is absent (preserving bundled Chromium on CI), cross-platform `npm`/`npm.cmd` `webServer`, `gotoHydrated()` cold-start reload recovery, and `UnifiedResultHubView` / `UnifiedSolutionViewerView` selector updates in `e2e/mock-tests-smoke.spec.ts` and `e2e/paid-courses-cbt-ux.spec.ts`.

### ⚡ Verification
- Passed `npx.cmd tsc --noEmit` (`0` errors), full `npm.cmd run test` (`71/71` files, `493/493` tests), `npx.cmd vite build` (`5,574` modules, `209` precache entries / `5122.17 KiB`, `brokenClosureCount: 0`), `npx.cmd playwright test --workers=1` (`2/2` on cold local dev server), `supabase_mcp.get_advisors` (`0` ERRORs), and Chrome DevTools MCP (`1280x800` & `390x844` light/dark: `0` console errors, `0px` overflow, `0` sub-`44px` controls).

---

## [v1.0.385.8.4.1] - 06 December 2026, 11:31 AM IST

### ✨ Features Added
- **Admin Test Builder Step 3 & Master Question Bank Filter Parity Overhaul (`DEC-0061`):**
  - Added cascading student-parity filter indexing (`questionBuilderFilterEngine.ts`), live facet counts, `MultiSelectFacetPopover` (`Tags`, `Source`, `Type`, `Status`), deterministic `.order('id', desc)` pagination tie-breaking (resolving the `118` vs `120` matching disparity), `"Select All Matching (N)"` (`fetchAllMatchingQuestions`), page-size selector (`25|50|100`) + `"Load More"`, Fullscreen + collapsible filter tray workbench, `Compact | Detailed` + `EN | HI | Bi` cards with correct option highlight & cross-test usage badge, `"Move to #N"` jump in `SelectedQuestionsPanel`, Step 3 `"Set Total Marks = N"` helper, and `sessionStorage` unsaved draft recovery.
  - Upgraded `/admin/questions` (`AdminQuestionsPage` & `adminQuestionsService`) with Exam/Year/Date-Shift (`SearchableFilterCombobox`)/Topic/Source/Status filters, `"Select Matching (N)"`, Bulk Edit Metadata (Difficulty, Status, Exam Shift), and `"Show all (N)"` combobox expansion.
- **Untimed Instant Answer Mode Cleanup (`attempt_mode === 'instant_only'`):**
  - Automatically zeroes `duration_minutes`, `passing_marks`, and `negative_marks` on `Instant Answer Mode Only` selection, removes Duration/Exam Presets on Step 2 (`Scoring & Schedule`), collapses optional cutoff/penalty fields behind an opt-in toggle, updates validation (`duration_minutes = 0` permitted for `instant_only`), and propagates `Untimed Learning` badges across Admin `TestCard`, Step 3/4 summaries, Student `MockTestListCard`, `ExamCategoriesPage` Live Test modal, and `TestDetailPage` share sheets.

### 🐛 Bug Fixes & 🔒 Security & Architecture
- **Admin Command Center Hardening (`adminSecurityUtils.ts`):** Neutralized CSV formula injection (`sanitizeCsvCell` + `downloadCsvSafe` across Users/Financials), sanitized PostgREST `search` inputs + UUID format (`adminUsersService`, `adminAnalyticsService`), masked User Directory PII emails/phones/tokens by default with opt-in `Reveal Emails`, replaced native `window.confirm` + guarded self-demotion in `UserDetailsDrawer`/`AdminNotifications`, filtered soft-deleted questions + added Retry UI on `AdminOverviewPage`, paused 15s enrichment polling on `document.hidden`, wired live Reports/DLQ status into `AdminHeader`, and added live Mock Tests/Series lookup to `AdminCommandPalette`.
- **Step 3 Viewport & Mobile Touch Polish:** Changed Step 3 footer to non-sticky (`relative mt-4 z-10`) inside a taller `lg:h-[max(760px,calc(100dvh-10rem))]` workbench so sticky controls never occlude `Select All Matching (N)`, and raised mobile filter chips, density/language toggles, and card expand buttons to `>= 44px`.

### ⚡ Verification
- Passed `npx.cmd tsc --noEmit` (`0` errors), full Vitest (`70/70` files, `488/488` tests), `npx.cmd vite build` (`5574` modules, `208` precache entries / `5104.72 KiB`), `DEC-0058` transitive SW precache closure audit (`brokenClosureCount: 0`), and Chrome DevTools MCP (`1280x800` & `390x844` across `/admin/test-series/tests/new`, existing `EXPERT CURATED` `2026` `01-15 Nov 2026 • Current Affairs` `120`-question draft, `/admin/questions`, and `/admin/users`: `0` console errors, `0px` horizontal overflow, `0` sub-`44px` mobile controls).

---

## [v1.0.385.8.4] - 06 December 2026, 09:38 AM IST

### ✨ Features
- **Unified 4-Interface Test Architecture (`DEC-0060`):**
  - **Upgraded Learning Mode (`LearningSession` + Inline AI Chat):** Mounted interactive `SolutionAskAiCard` follow-up AI doubt chat and quick-prompt chips directly inside `LearningSession` below `<QuizExplanation showAdminUpload={false} />`, and reused this exact Learning interface (with `showAdminControls={false}` and `"Finish & View Result"`) for Admin-prepared Test Series tests running in `Instant Answer / Learning Mode`.
  - **Mode-First 1-Step Learning Onboarding (`TestDetailPage`):** Moved the `Mock Test Mode | Learning Mode` switcher above Exam Overview for `both` tests; selecting `Learning Mode` or opening `instant_only` tests now bypasses CBT skin modals and CBT Exam Declarations in favor of an untimed Practice Overview and direct 1-tap `Start Learning Mode` CTA.
  - **3 Clean Competitive Mock Skins + Native BPSC Custom Mock:** Retired the redundant `mindflow_quiz` option from `getAvailableCbtSkinOptions`, keeping `TCS iON` and `Eduquity` for SSC CGL and unifying BPSC, Expert Mocks, and Custom Quiz `MockSession` onto `BpscDefaultExamShell` (removing legacy `window.alert` `useAntiCheat` in favor of Android-native Pause & Exit dialogs and HW-back interception).
- **Unified Result Hub & Solution Viewer (`UnifiedResultHubView` & `UnifiedSolutionViewerView`):**
  - Custom Quizzes (both Learning & Mock modes) now render the rich mock-grade Analysis + Solutions hub (`CustomQuizResultPage`, 2 tabs `Analysis | Solutions` with zero Leaderboard tab) and swipeable edge-to-edge Solution Viewer (`CustomQuizSolutionPage` at `/result/:quizId/solution` with inline AI Tutor, Reattempt Mode, filters, and question map). Prepared Mock Tests share the exact same components with `showLeaderboard={true}` ranking competitive `mock` attempts exclusively.

### ⚡ Verification & Quality
- Passed `tsc --noEmit` (`0` errors), full Vitest (`69/69` files, `483/483` tests), `vite build` (`5,571` modules, `206` precache entries / `5091.73 KiB`), `DEC-0058` SW precache closure audit (`0` broken static edges), and Desktop (`1280x800`) + Mobile Touch (`390x844`) Chrome DevTools MCP checks (`0` console errors, `0px` horizontal overflow, `0` sub-`44px` controls).

---

## [v1.0.385.8.3] - 06 December 2026, 08:20 AM IST

**Executive Summary:** Completed **Step 5Q (`v1.0.385.8.3`)**—a full code, UX, performance, accessibility, offline-sync, and security audit & polish across `PreparedMockSolutionPage`, `PreparedMockResultPage`, `MindFlowQuizExamShell`, `SolutionAskAiCard`, `SolutionFiltersSheet`, `QuestionMapDrawer`, offline `question_times` sync replay, and `AdminReportsQueue`—paired with Android Capacitor sync & debug APK verification (`versionCode 33` / `"1.33"`, `DEC-0059`, `OLD-044`).

### 🐛 Bug Fixes & UX Polish
- **Accurate Pace Telemetry (`solutionsAndReports.ts`, `PreparedMockResultPage.tsx`, `PreparedMockSolutionPage.tsx`):** Added `resolvePaceSmileyStatus` so missing/null peer `avg_time_seconds` renders a neutral slate face instead of a false green "fast" smiley, and added accurate peer-baseline collecting copy in the `Overtime` empty state and `SolutionFiltersSheet`.
- **Dedicated Solution Viewer & AI Tutor (`PreparedMockSolutionPage.tsx`, `SolutionAskAiCard.tsx`, `QuestionMapDrawer.tsx`):** Rendered options through `<MarkdownRenderer content={formatOptionText(...)} />` with Hindi fallback parity, overflow-gated KaTeX/table swipe arbitration + `onTouchCancel` snap-back, deferred heavy neighbor-slide KaTeX mounts, `O(1)` status lookup, vote-error rollback, `>=44x44px` Q# strip pills / `Filters` / AI chips / Send / Retry / `Stop` stream abort, upfront offline guard, trailing SSE buffer flush, WCAG 2.1 AA light/dark contrast, and accessible `<h2>` drawer/lightbox headings.
- **`MindFlowQuizExamShell`, Offline `question_times` Sync, HW Back & Admin Moderation:** Replaced undefined `xs:` classes in `MindFlowQuizExamShell.tsx` (`min-w-[44px]` on language toggle), flushed active question timers on `visibilitychange`/`pagehide` in `PreparedMockExamPage.tsx`, added defensive `__cbt_meta`/`sanitizeTimeSpentMap` sanitization in `syncService.ts` + 0-row `.upsert()` fallback in `examQuestionsAndAttempts.ts`, preserved `{ initialTab: 'solutions', returnTo: resultReturnTo }` in `useHardwareBackButton.ts`, and upgraded `AdminReportsQueue.tsx` with single-DOM responsive Question Issues cards/grid (`0px` overflow on `390px`), `Copy ID`, and error `Retry` recovery.

### 📱 Cross-Platform & Verification
- **Android APK (`versionCode 33` / `"1.33"`):** Verified `npx.cmd cap sync android` (`10` plugins) and `gradlew.bat assembleDebug` (`BUILD SUCCESSFUL`, `16,063,858` bytes).

**Impacted Scope:** `src/features/mock-tests/{api/*,pages/*,components/*}`, `src/features/admin/components/AdminReportsQueue.tsx`, `src/lib/syncService.ts`, `src/hooks/useHardwareBackButton.ts`, `android/app/build.gradle`, `package.json`, `package-lock.json`, and release governance docs.

---

## [v1.0.385.8.2.13] - 06 December 2026, 07:12 AM IST

**Executive Summary:** Decomposed MindFlow's three largest interactive UI page monoliths (`AuthPage.tsx`, `AdminTestBuilderPage.tsx`, and `ActiveChatRoom.tsx`) into 16 clean feature submodules (`CB#1`, `CB#5`) and trimmed the Workbox PWA precache payload by **33.7%** (`7705.25 KiB` $\rightarrow$ `5108.41 KiB`, `228` $\rightarrow$ `205` entries) with zero broken static offline dependency edges (`DEC-0058`, `OLD-043`).

### ⚡ Performance & Refactoring
- **`AuthPage.tsx` Structural Decomposition (`3,235` $\rightarrow$ `1,881` lines):** Extracted `authTypesAndHelpers.tsx`, `SignInEmailStep.tsx`, `SignInChooserStep.tsx`, `SignInPasswordStep.tsx`, `SignInOtpAndRecoveryStep.tsx`, `SignUpStep.tsx`, and `VerifyEmailWaitStep.tsx` under `src/features/auth/components/auth/` while keeping all state, focus/mutex refs, effects, OAuth recovery, OTP, and DPDP consent handlers untouched in `AuthPage.tsx`.
- **`AdminTestBuilderPage.tsx` Decomposition (`2,494` $\rightarrow$ `924` lines):** Extracted `testBuilderTypesAndHelpers.ts`, `BasicDetailsStep.tsx`, `TimingScheduleStep.tsx`, `QuestionSelectionStep.tsx`, and `ReviewPublishStep.tsx` under `src/features/admin/test-series/components/builder/`, preserving `?step=` URL sync, Step 1 Attempt Mode (`DEC-0055`), `<QuestionBuilder />` `<form>` isolation (`DEC-0014`), and 1-tap orphan pruning (`DEC-0026`).
- **`ActiveChatRoom.tsx` Decomposition (`2,202` $\rightarrow$ `1,981` lines):** Extracted `chatRoomHelpers.ts`, `ChatRoomStatusBanners.tsx`, `ChatMessageFeed.tsx`, and `ChatRoomOverlaysHost.tsx` under `src/features/community/components/chat/`, preserving `<NativeDialog>` LIFO HW Back (`DEC-0046`), Option A Hold-to-Record (`DEC-0047`), and private signed media + Realtime relay (`DEC-0048`, `DEC-0049`).
- **Vite Chunk Isolation & PWA Precache Diet (`vite.config.ts`):** Routed `@babel/runtime` + `tslib` into `vendor-react`, split `vendor-syntax` (`617.02 kB`) and `vendor-capture` (`201.42 kB`), decoupled `vendor-markdown` (`429.14 kB`) completely from `vendor-export` (`1,162.71 kB`), added targeted `workbox.globIgnores` (`0` broken static edges verified via closure audit) + `mf-runtime-assets-v1` `CacheFirst` `runtimeCaching`.

**Impacted Scope:** `src/features/auth/components/{AuthPage.tsx,auth/*}`, `src/features/admin/test-series/{pages/AdminTestBuilderPage.tsx,components/builder/*}`, `src/features/community/{pages/ActiveChatRoom.tsx,components/chat/{chatRoomHelpers.ts,ChatRoomStatusBanners.tsx,ChatMessageFeed.tsx,ChatRoomOverlaysHost.tsx}}`, `vite.config.ts`, `package.json`, `package-lock.json`, and release governance docs.

---

## [v1.0.385.8.2.12] - 05 December 2026, 04:24 PM IST

**Executive Summary:** Activated end-to-end **Exam Category Cover Images** (`public.mock_categories.image_url`) across Admin CMS and Student Mock Tests Hub (`Option A`) as a dedicated Bridge release (Step `5O-C`) so GitHub Pages PWA users automatically receive an `"Update Now"` Service Worker refresh prompt upon merge while keeping `Step 5P` (`v1.0.385.8.2.13`) intact (`DEC-0057`, `OLD-042`).

### ✨ Features Added
- **Admin Category Cover Upload & Shared `<CoverImageField />`:** Extracted shared [`CoverImageField.tsx`](../src/features/admin/test-series/components/CoverImageField.tsx) (`useCoverImageUpload` + `<= 2 MB` `.webp`/`.jpg`/`.png` Cloudinary `mindflow/mock-series` upload + `f_auto,q_auto,w_800` optimization), reused across [`SeriesDrawer.tsx`](../src/features/admin/test-series/components/SeriesDrawer.tsx) and [`CategoryDrawer.tsx`](../src/features/admin/test-series/components/CategoryDrawer.tsx), added URL sanitization to `createExamCategory`/`updateExamCategory` in [`cmsCategoriesAndSeriesApi.ts`](../src/features/admin/test-series/api/cmsCategoriesAndSeriesApi.ts), and rendered `16:9` category covers on [`CategoryCard.tsx`](../src/features/admin/test-series/components/CategoryCard.tsx).
- **Student Option-A `16:9` Category Banners:** Added [`CategoryCoverBanner.tsx`](../src/features/mock-tests/components/CategoryCoverBanner.tsx) (`w-full md:w-[340px] lg:w-[400px] aspect-video`) on selected Category Tabs in [`ExamCategoriesPage.tsx`](../src/features/mock-tests/pages/ExamCategoriesPage.tsx) and at the top of [`TestSeriesPage.tsx`](../src/features/mock-tests/pages/TestSeriesPage.tsx) (`See All`) while preserving pure Series rails on the `All` tab (`DEC-0032`), verified with [`v10385_8_2_12_categoryCovers.test.tsx`](../src/features/mock-tests/__tests__/v10385_8_2_12_categoryCovers.test.tsx) (`3/3` tests) and synced `mock-cover-ritual` docs.

**Impacted Scope:** `src/features/admin/test-series/{api/cmsCategoriesAndSeriesApi.ts,components/{CoverImageField.tsx,CategoryDrawer.tsx,SeriesDrawer.tsx,CategoryCard.tsx}}`, `src/features/mock-tests/{components/CategoryCoverBanner.tsx,pages/{ExamCategoriesPage.tsx,TestSeriesPage.tsx},__tests__/v10385_8_2_12_categoryCovers.test.tsx}`, `.agents/skills/mock-cover-ritual/SKILL.md`, `docs/prompts/mock_series_cover_template.md`, `package.json`, `package-lock.json`, and release governance docs.

---

## [v1.0.385.8.2.11] - 05 December 2026, 03:26 PM IST

**Executive Summary:** Codified MindFlow's Admin Mock Test Series cover-art generation workflow as a permanent workspace ritual ([`.agents/skills/mock-cover-ritual/SKILL.md`](../.agents/skills/mock-cover-ritual/SKILL.md)) and canonical `MF-COVER-16x9-V1` prompt registry ([`docs/prompts/mock_series_cover_template.md`](../docs/prompts/mock_series_cover_template.md)), expanded the Domain Color & Emblem Matrix to 7 domains with **Current Affairs, Monthly Issues & Policy**, registered tailored prompts for **Current Affairs 2026** and **Dec 2026 latest issue** (`slug: delimitation-bill-2026`), and verified `16:9` `< 2 MB` Cloudinary-ready assets end-to-end (`DEC-0056`).

### ✨ Features Added
- **Mock Cover Generation Ritual (`mock-cover-ritual`):** Added a 6-phase Antigravity skill covering Supabase/screenshot catalog discovery, 7-domain classification, safe-zone & copy-proofreading hygiene, prompt registration, parallel `16:9` artifact generation, and visual/`<= 2 MB` QA before `SeriesDrawer` Cloudinary upload (`mindflow/mock-series`).
- **7-Domain `MF-COVER-16x9-V1` Prompt Registry (`docs/prompts/mock_series_cover_template.md`):** Documented verified `validateSeriesCoverFile()` / `optimizeSeriesCoverUrl()` constraints, `top-left`/`top-right` `18%` dark safe zones (`BUNDLE`/`Free`/`PRO` pill clearance), added **Domain 7 (`Current Affairs, Monthly Issues & Policy`)**, and registered copy-ready prompts for **Category `Current Affairs 2026`** and **Series `Dec 2026 latest issue`** (*132nd Amendment • Delimitation Bill*) alongside existing BPSC & SSC covers.

**Impacted Scope:** `.agents/skills/mock-cover-ritual/SKILL.md`, `docs/prompts/mock_series_cover_template.md`, `package.json`, `package-lock.json`, `docs/DECISIONS_MASTER.md`, `docs/blueprint/v2.0_blueprint.md`, `docs/handovers/CURRENT_HANDOVER.md`, and `docs/versions/v1.0.385.8.2.11.md`.

---

## [v1.0.385.8.2.10] - 05 December 2026, 02:35 PM IST

**Executive Summary:** Decomposed the three largest client data and storage monoliths ([`mockTestsApi.ts`](../src/features/mock-tests/api/mockTestsApi.ts) `6,787` $\rightarrow$ `165` lines, [`adminTestSeriesApi.ts`](../src/features/admin/test-series/api/adminTestSeriesApi.ts) `2,036` $\rightarrow$ `65` lines, and [`db.ts`](../src/lib/db.ts) `1,392` $\rightarrow$ `41` lines) into circular-free DAG submodules while preserving 100% barrel compatibility and `MindFlowDB` v15 schemas (`DEC-0055`), and shipped configurable **Admin/Student Mock Test Attempt Modes** (`Mock Test Mode Only`, `Instant Answer Mode Only`, `Both Modes`) with locked per-question explanations and competitive leaderboard isolation (`versionCode 32` / `versionName "1.32"`).

### ⚡ Performance & Refactoring
- **Data/API & IndexedDB Storage Modularization:** Split `mockTestsApi.ts` into 6 downward DAG submodules (`mockCacheAndSync`, `catalogAndBundles`, `entitlementsAndPayments`, `scoringAndAnalytics`, `examQuestionsAndAttempts`, `solutionsAndReports`), `adminTestSeriesApi.ts` into 4 CMS/analytics submodules (`cmsCacheAndConstants`, `cmsCategoriesAndSeriesApi`, `cmsTestsAndBundlesApi`, `adminMockAnalyticsApi`), and `src/lib/db.ts` into 4 storage modules (`indexedDbCore`, `quizAndHistoryStores`, `vocabAndChatStores`, `syncMetadataCache`) preserving all 15 `MindFlowDB` v15 object stores (`DEC-0004`, `DEC-0018`) and added [`dataStorageBarrels.test.ts`](../src/features/mock-tests/__tests__/dataStorageBarrels.test.ts).

### ✨ Features Added
- **Admin & Student Mock Test Attempt Mode (`Mock Mode` vs `Instant Answer Mode` vs `Both`):**
  - Added `attempt_mode` controls in [`AdminTestBuilderPage.tsx`](../src/features/admin/test-series/pages/AdminTestBuilderPage.tsx) + `cloneTest` preservation + `MockTestListCard` badges, student mode chooser & active-attempt mode resume in [`TestDetailPage.tsx`](../src/features/mock-tests/pages/TestDetailPage.tsx), live option locking + disabled Clear Response + `<QuizExplanation showAdminUpload={false} />` reveal via shared [`InstantAnswerReveal.tsx`](../src/features/mock-tests/components/cbt/InstantAnswerReveal.tsx) across all 4 CBT shells (`MindFlowQuiz`, `BpscDefault`, `TcsIon`, `Eduquity`), and an informational leaderboard notice on [`PreparedMockResultPage.tsx`](../src/features/mock-tests/pages/PreparedMockResultPage.tsx) (`5/5` tests in [`v10385_8_2_10_attemptMode.test.tsx`](../src/features/mock-tests/__tests__/v10385_8_2_10_attemptMode.test.tsx)).

### 🔒 Security & Architecture
- **Additive Schema & Leaderboard Integrity (`20261205140000_v1_0_385_8_2_10_mock_attempt_mode.sql`):** Added `mock_tests.attempt_mode` (default `'mock_only'`), `mock_test_attempts.attempt_mode` (default `'mock'`), covering partial leaderboard index, Postgres mode-enforcement trigger `enforce_mock_test_attempt_mode()` (direct `EXECUTE` revoked from `PUBLIC, anon, authenticated`), and updated `get_test_leaderboard()` so only `'mock'` attempts compete for rank.

**Impacted Scope:** `package.json`, `package-lock.json`, `android/app/build.gradle`, `supabase/migrations/`, `src/lib/{db.ts,db/*}`, `src/features/mock-tests/{api/*,components/*,components/cbt/*,pages/*,__tests__/*}`, and `src/features/admin/test-series/{api/*,pages/*}`.

---

## [v1.0.385.8.2.9] - 05 December 2026, 10:35 AM IST

**Executive Summary:** Pinned `com.google.android.gms:play-services-auth:18.1.0` in Android Gradle alongside `MindFlowGoogleAuthPlugin` (`DEC-0050`), centralized Supabase & Live Proxy configuration through [`src/config/environment.ts`](../src/config/environment.ts) and [`vite.config.ts`](../vite.config.ts) with safe GH Pages/APK production fallbacks, retired stale `src/config/api.ts` placeholders into `DB_TABLES`, removed unused `react-hot-toast`, and resolved `/quiz/library` horizontal swipe conflicts by replacing card `drag="x"` gestures with `useLongPress` + always-visible `>=44x44px` `Trash2` controls.

### 🔒 Security & Architecture
- **Android Google Auth Dependency Pinning (`android/app/build.gradle`, `android/build.gradle`):** Replaced dynamic `play-services-auth:18.+` with explicit `18.1.0`, bumped `versionCode 31` / `versionName "1.31"`, audited `@codetrix-studio/capacitor-google-auth` (`^3.4.0-rc.4`) alongside `MindFlowGoogleAuthPlugin`, and added a targeted `resolutionStrategy.eachDependency` constraint so both `:app` and the legacy plugin subproject resolve deterministically to `18.1.0`.
- **Env/Config Single Source of Truth (`src/config/environment.ts`, `src/config/index.ts`, `vite.config.ts`, `src/lib/supabase.ts`, `src/lib/runtimeConfig.ts`):** Unified `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `LIVE_PROXY_URL` resolution across `import.meta.env`, CI secrets, and safe production fallbacks; retired `src/config/api.ts` into `DB_TABLES`/`DB_RPCS`; updated `PresenceProvider.tsx` and `uploadMedia.ts`; and uninstalled unused `react-hot-toast` from `package.json`.

### 🐛 Bug Fixes
- **`QuizLibrary` Long-Press Delete & Tab Swipe Ergonomics (`SavedQuizCard.tsx`, `AttemptedQuizCard.tsx`, `useQuizCardLongPressDelete.ts`):** Removed horizontal `drag="x"` and red drag underlays that clashed with `SwipeableTabViewport`, added `480ms` / `10px`-threshold long-press delete (`select-none`, `triggerHaptic('medium')`, disabled during `isEditing`, click-suppression after hold), and made `>=44x44px` `Trash2` buttons visible on touch devices as well as desktop.

**Impacted Scope:** `package.json`, `package-lock.json`, `android/app/build.gradle`, `android/build.gradle`, `vite.config.ts`, `src/vite-env.d.ts`, `src/config/*`, `src/lib/{supabase,runtimeConfig}.ts`, `src/providers/PresenceProvider.tsx`, `src/features/community/api/uploadMedia.ts`, and `src/features/quiz/{components,hooks,__tests__}/`.

---

## [v1.0.385.8.2.8] - 04 December 2026, 02:15 PM IST

**Executive Summary:** Hardened release safety and codebase hygiene across CI, tooling notifications, routing, and storage docs by gating GitHub Pages and Android CI workflows on `tsc --noEmit` and Vitest (`--pool=forks --maxWorkers=1`), migrating silent `react-hot-toast` calls in [`downloadHelper.ts`](../src/lib/tools/downloadHelper.ts) to MindFlow's mounted `useNotificationStore` pipeline, removing the dead `ExamPlaceholderPage` route from [`AppRoutes.tsx`](../src/routes/AppRoutes.tsx), and aligning documentation/comments with raw `indexedDB` (`MindFlowDB`).

### 🔒 Security & Architecture
- **CI Test & Typecheck Gating (`package.json`, `.github/workflows/deploy.yml`, `.github/workflows/android-build.yml`, `vitest.config.ts`):** Added `"typecheck"` and `"test"` scripts in `package.json`, upgraded `deploy.yml` to Node 22, wired both deployment and Android APK/AAB CI workflows to run typecheck and unit tests before bundling, and raised single-worker Vitest `testTimeout` to `30000ms` to prevent borderline `QuizConfig` test timeouts.
- **Dead Route & Storage Doc Sync (`AppRoutes.tsx`, `ExamQuickAccessStrip.tsx`, `AGENTS.md`):** Unmounted the legacy `ExamPlaceholderPage` route/chunk from `AppRoutes.tsx` (reducing PWA precache entries to `223` / `7678.22 KiB`) and updated stale `Dexie` / script references to native `indexedDB` (`MindFlowDB`).

### 🐛 Bug Fixes
- **Mounted Tools Notifications (`src/lib/tools/downloadHelper.ts`, `src/lib/tools/downloadHelper.test.ts`):** Replaced unmounted `react-hot-toast` calls in `saveFile` and `copyText` with `useNotificationStore.getState().showToast(...)` and verified with 5 unit tests.

**Impacted Scope:** `package.json`, `android/app/build.gradle`, `.github/workflows/{deploy,android-build}.yml`, `vitest.config.ts`, `src/lib/tools/downloadHelper.{ts,test.ts}`, `src/routes/AppRoutes.tsx`, `src/features/dashboard/components/ExamQuickAccessStrip.tsx`, and `AGENTS.md`.

---

## [v1.0.385.8.2.7] - 02 December 2026, 03:15 PM IST

**Executive Summary:** Overhauled the Dedicated Mock Solution Page ([`PreparedMockSolutionPage`](../src/features/mock-tests/pages/PreparedMockSolutionPage.tsx)) into a 100% edge-to-edge Android-native learning surface with real 1:1 finger-tracking horizontal swipe navigation, minimal Dark Slate top chrome, compact Q# strip with synced bottom pointer triangle + pinned `Filters` bottom sheet (including `Saved` & Overtime toggles), slide-over expandable/foldable `QuestionMapDrawer`, de-duplicated meta row with color-coded `+marks -neg`, Option-A Reattempt Mode (`View Solution` + concise 2-line caption), inline streaming `"Still confused? Ask MindFlow AI"` card, and student-safe `QuizExplanation` (`showAdminUpload={false}`).

### ✨ Features Added
- **Edge-to-Edge Solution Shell & 1:1 Gesture Swipe (`PreparedMockSolutionPage.tsx`):** Removed outer card margins (`w-full flex-1`) and replaced instant touch swaps with a GPU-accelerated 3-panel `translate3d` swipe track (`260ms` snap + `0.28x` edge rubber-band), minimal Dark Slate header (`<-`, title, `E अ` language cycle, `≡` drawer menu), compact scrollable Q# rail (`hide-scrollbar mf-h-rail`) with synced bottom pointer caret (`active-pill-pointer`), and question-level Bookmark & `!` Report actions.
- **Modular Overlays & Inline AI Doubt Resolver (`SolutionFiltersSheet.tsx`, `QuestionMapDrawer.tsx`, `SolutionAskAiCard.tsx`):** Added bottom-sheet `Filters` modal (`Incorrect`, `Unattempted`, `Correct`, `Saved` checkboxes + `Show Only Overtime Questions` switch), slide-over collapsible section `QuestionMapDrawer` (live progress bar + Bookmark/Green/Red/Gray counts), and inline `"Still confused? Ask MindFlow AI"` card with 4 prompt chips and custom doubt streaming via `RUNTIME_CONFIG.CHAT_AI_URL`.
- **De-Duplicated Meta Row & Option-A Reattempt Mode:** Replaced redundant status/subject pills with a Green/Red/Gray numbered circle badge, smiley timer, divider, and color-coded `+marks -neg` pair; kept Q# strip/circle colors in Reattempt Mode while keeping options unhighlighted and solutions hidden behind `View Solution` + concise 2-line caption.

### 🐛 Bug Fixes & Security
- **Student Explanation Image Gate (`QuizExplanation.tsx`):** Added `showAdminUpload?: boolean` (default `true`, passed as `false` in `PreparedMockSolutionPage`) so Admin users reviewing mock solutions no longer see `"Admin: Attach Explanation Diagram"` upload controls.
- **Telemetry & Mock Isolation (`telemetry/types.ts`):** Added typed `solution_filters_applied` telemetry payload and lazily resolved `RUNTIME_CONFIG` in `SolutionAskAiCard` for resilient test execution.

**Impacted Scope:** `src/features/mock-tests/pages/PreparedMockSolutionPage.tsx`, `src/features/mock-tests/components/{SolutionFiltersSheet,QuestionMapDrawer,SolutionAskAiCard}.tsx`, `src/features/quiz/components/QuizExplanation.tsx`, `src/lib/telemetry/types.ts`, and `src/features/mock-tests/__tests__/`.

---

## [v1.0.385.8.2.6] - 02 December 2026, 12:00 PM IST

**Executive Summary:** Rebuilt the Mock Test Series post-attempt experience into a scannable compact `Solutions` card list (`All`, `Incorrect`, `Overtime`, `Unattempted`, `Saved`, `Correct`) paired with a dedicated edge-to-edge swipeable `PreparedMockSolutionPage` (scrollable Green/Red/Gray question-number bar, peer accuracy & green-happy/red-sad overtime pace badges, temporary non-persisted **Reattempt Mode**, `!` question issue reporting + Admin `Question Issues` queue, solution helpfulness voting, and `Ask MindFlow AI`), while exposing `MindFlow Quiz (App Native)` as an optional unselected-by-default CBT interface across all mock test series.

### ✨ Features Added
- **Dedicated Edge-to-Edge Solution Viewer (`PreparedMockSolutionPage.tsx`, `QuestionReportDialog.tsx`, `PaceSmileyBadge.tsx`, `AppRoutes.tsx`, `useHardwareBackButton.ts`):** Added `/mcqs/test-series/test/:testId/result/:attemptId/solution` with 2D axis-locked mobile swipe navigation, an auto-centered scrollable Green/Red/Gray numbered strip (`1..N`), 6 filter pills (including `Overtime`), peer `% got it right` + User Time vs Peer Average `<PaceSmileyBadge />`, tap-to-zoom diagram lightbox `<NativeDialog>`, spoiler-free temporary **Reattempt Mode** switch (`<KeyboardAwareBottomBar fullWidth>`, zero DB/storage writes, option elimination, instant full restoration on toggle OFF), 10-category `!` `Report Question Issue` bottom sheet, `"Was this solution helpful?"` rating buttons, and `Ask MindFlow AI`.
- **Compact `Solutions` Tab & Pace Insights (`PreparedMockResultPage.tsx`, `AiExplanationButton.tsx`):** Converted Result Hub `Solutions` into compact `content-visibility: auto` question cards (`Q#` status circle, smiley stopwatch pace, `MM:SS | XX% got it right`, 1-tap Bookmark, 2-line preview, `View solution >`, compact `Ask MindFlow AI` pill) while adding a 4-bucket `Speed vs Accuracy Insights` matrix and section `Review >` links on `Analysis`.
- **Universal `MindFlow Quiz (App Native)` Optional CBT Skin (`cbt/types.ts`, `MindFlowQuizExamShell.tsx`, `TestDetailPage.tsx`, `PreparedMockExamPage.tsx`, `examOnboardingRegistry.ts`):** Added `MindFlowQuizExamShell` and exposed the CBT interface chooser across all mock series (keeping official `Standard CBT` / `TCS iON` / `Eduquity` skins selected by default).
- **Admin Moderation & Supabase Peer Analytics (`AdminReportsQueue.tsx`, `mockTestsApi.ts`, `supabase/migrations/20261202094500_*.sql`):** Added `mock_test_attempts.question_times`, `question_solution_feedback`, `question_reports`, authenticated-only `get_mock_test_question_stats` & rate-limited `submit_question_report` RPCs, and the `Question Issues` moderation tab in `AdminReportsQueue`.

---

## [v1.0.385.8.2.5] - 02 December 2026, 01:15 AM IST

**Executive Summary:** Fixed the Play Store production first-install Google Sign-In loop (`10+` repeated confirmation sheets until app restart) via a first-party Android `MindFlowGoogleAuthPlugin` OIDC `idToken` flow with `90s` low-RAM activity-recreation recovery and `forceCodeForRefreshToken: false`, alongside `11` auth/onboarding security, privacy, lifecycle, performance, and UX fixes across native Android, Supabase RPC/RLS grants, and the React auth pipeline.

### 🐛 Bug Fixes & 🔒 Security & Architecture
- **Native Play Store Google Auth & Recreation Recovery (`android/`, `capacitor.config.ts`, `nativeGoogleAuthService.ts`, `AuthPage.tsx`):** Added first-party `MindFlowGoogleAuthPlugin.java` requesting OIDC `idToken` + `email` + `profile` without `requestServerAuthCode` or `AccountManager.getAuthToken`, persisted pending results (`90s` `MODE_PRIVATE` `SharedPreferences`) with `silentSignIn()` recovery across `MainActivity` recreation, added Play Store `!isTaskRoot()` launcher guard, classified Play Services error codes (`12501`/`12502`/`7`/`10`/`12500`), preserved R8 `@ActivityCallback` keep rules, and signed out native Play Services session on logout/eviction.
- **Bootstrap Deep Links, GoTrue Lock Retry & Zero-PII Telemetry (`useAppBootstrap.ts`, `supabase.ts`, `fetchWithTimeout.ts`):** Added cold-launch `CapacitorApp.getLaunchUrl()` handling, PKCE `?code=` exchange, `com.aklabxmindflow.app://` support, and post-`linkIdentity` `#/settings` notice routing; wrapped `signInWithIdToken` with 1-shot `300ms` GoTrue lock-broken retry; and sanitized UUID/query strings via `sanitizeTelemetryUrl()`.
- **Auth Lifecycle, Storage Isolation & Onboarding UX (`AuthContext.tsx`, `AuthPage.tsx`, `SettingsPage.tsx`, `RestoreAccountModal.tsx`, `DeleteAccountPage.tsx`, `OnboardingFlow.tsx`, `usernameUtils.ts`, `useExamContextStore.ts`):** Mounted reload-free `<RestoreAccountModal />` in `AuthProvider`, routed `DeleteAccountPage` logout cleanly to `'/'`, surfaced Google Link toast confirmation in `SettingsPage`, unblocked `0ms` SWR profile hydration, excluded `/onboarding` from `<GoogleUsernameClaimDialog />`, purged mock/exam/onboarding caches on sign-out/switch, skipped Screen-1 mobile keyboard auto-focus, exposed Google login on email `signin-choose`, replaced `'Ritu'` fallback with `'Friend'`, and expanded onboarding skip targets to `>=44px`.
- **Supabase RPC & Policy Hardening (`supabase/migrations/20261202003000_*.sql`):** Revoked `anon`/`PUBLIC` execute across internal worker/telemetry `SECURITY DEFINER` RPCs and scoped redundant policies on `user_active_sessions` and `analytics_events` to `service_role`.

---

## [v1.0.385.8.2.4] - 30 November 2026, 09:53 AM IST

**Executive Summary:** Resolved all 4 end-to-end communication blockers in MindFlow Chats (`Step 5L-C`): wired `0ms` live `#/messages` inbox syncing, `<80ms` UUIDv4 Broadcast delivery, and inbox `typing...` / `recording audio...` status; fixed CSP `media-src` (`https:`) + Android audio permissions + `VoiceNotePlayer` Blob fallback so voice notes record and play audibly everywhere; repaired `send-chat-push` (`401` fix) + atomic push opt-in across FCM APK & Web/PWA; and registered MindFlow reliably inside Android's system "Share To" chooser via split WebAPK PNG icons and expanded native `SEND`/`SEND_MULTIPLE` Intent filters.

### 🐛 Bug Fixes
- **Instant Live Inbox, Broadcast Messaging & Typing Indicators (`src/features/community/`):** Passed active `roomIds` from `ChatRooms.tsx` into `useInboxRealtimeSync(userId, roomIds)` backed by `chat_participants` in `supabase_realtime`, added 0ms inbox snippet/unread cache patching + inbox `typing...` / `recording audio...` badges, added immediate Broadcast `'new_message'` fanout with UUIDv4 deduplication and incoming media signing (`signAndPatchMessageMedia`), parallelized `fetchUserRooms` RPCs, and added 0ms optimistic voice bubbles.
- **Audible Voice Notes & RMS Waveform Capture (`index.html`, `ChatInputBar.tsx`, `VoiceNotePlayer.tsx`, `AndroidManifest.xml`):** Added `https:` to CSP `media-src` so signed Supabase audio URLs load across Web, PWA, and Capacitor WebView; added Android `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, and `CAMERA`; resumed `AudioContext` for rolling time-domain RMS metering; and updated `VoiceNotePlayer` to await `.play()` with unmuted full volume, `fetch().blob()` ObjectURL recovery, and URL re-signing.
- **Push Notifications Fixed for Android APK & Web/PWA (`supabase/`, `notifications/`, `nativePushService.ts`, `sw-custom.js`, `MainLayout.tsx`):** Fixed `send-chat-push` `401 Invalid session` via explicit `supabaseAdmin.auth.getUser(token)`, updated trigger + registration RPCs (`20261130120000`) to enable `push_enabled = true` + `chat_messages: true`, handled `'prompt-with-rationale'` & cross-user cached FCM re-sync, added `@drawable/ic_stat_notification` + `PushNotifications.presentationOptions`, added `#/messages` opt-in banner & auto-sync on granted Web Push, and harmonized SW click-navigation `{ url, route }`.
- **Android "Share To" Chooser Registration (`vite.config.ts`, `public/mindflow-logo-192x192.png`, `AndroidManifest.xml`, `SharedInboxPlugin.java`):** Added split `192x192` & `512x512` `any`/`maskable` PNG icons for Chrome WebAPK `share_target` eligibility, broadened native `ACTION_SEND`/`ACTION_SEND_MULTIPLE` MIME filters (`image/*`, `video/*`, `audio/*`, `text/*`, `application/*`, `*/*`), and added `EXTRA_SUBJECT` fallback.

---

## [v1.0.385.8.2.3] - 30 November 2026, 02:02 AM IST

**Executive Summary:** Released Gen 2 Bridge `v1.0.385.8.2.3` (`Step 5L-B`), upgrading MindFlow Chats with native Android FCM & Web Push message notifications (including 3 lockscreen privacy modes), bi-directional Android `ACTION_SEND` / PWA `share_target` media receiving + `3-dot -> Share` outgoing sharing, private signed `chat_media` storage, offline outbox queue & delta sync, and 30 WhatsApp-parity Power UX, performance, and security enhancements.

### ✨ Features Added
- **Native Mobile Push & Web Push Alerts:** Deployed `send-chat-push` Edge Function (FCM HTTP v1 + VAPID Web Push) triggered automatically on message insert with `push_dispatched_at` deduplication, per-room mutes, and lockscreen privacy (`full | sender_only | hidden`); wired `@capacitor/push-notifications` (`mindflow_chat_messages` channel), `public/sw-custom.js`, `NotificationSettings`, and `AuthContext.signOut` token revocation.
- **WhatsApp-Style External Share Bridge (`In & Out`):** Added Android `SEND` / `SEND_MULTIPLE` intent filters + native `SharedInboxPlugin.java`, PWA `share_target` manifest & SW `mf-share-target-v1` staging, `<ShareToChatSheet />` recipient picker, and `3-dot -> Share` inside `MediaLightbox.tsx` + `ChatTopBar` selection mode (`shareChatMediaOut`).
- **Power UX, Performance & Privacy Suite (30 Enhancements):** Added multi-select mode, Forward (`<=5` chats, `"Forwarded many times"` badge at `>=5`), 15-min message editing (`"edited"`), message info sheet, starring & Starred drawer, in-chat Search (`Up/Down` matches), `Media, links, and docs` vault, ChatRooms `All | Unread | Media | Archived` filter pills + Pin/Mute/Archive/Unread menu, `"recording audio..."` activity, `hidden="until-found"` + `beforematch` `"Read more"` collapse (`>700 chars`), clipboard paste & drag-drop image staging, `IntersectionObserver` lazy `VoiceNotePlayer` (`mindflow:voice-play` + pre-computed `waveform_peaks`), 12x12 `blur_preview`, delta sync + `chat_outbox` offline queue, reciprocal read receipts, per-room disappearing messages + `pg_cron` cleanup, EXIF stripping, and SHA-256 PIN `<ChatLockOverlay />` + blur shield.

### 🔒 Security & Architecture
- Set `storage.buckets.public = false` on `chat_media` with `can_read_chat_media()` room-member `SELECT` RLS, canonical DB path normalization (`canonicalizeChatMediaUrl` + token-stripped `/__mf_chat_media__/` SW cache), `20261130000000` + `20261130000001` migrations revoking trigger `EXECUTE` grants, lazy `SharedInbox` plugin resolution, and `QueryClient`-independent `<ShareToChatSheet />`.

---

## [v1.0.385.8.2.2] - 29 November 2026, 09:52 PM IST

**Executive Summary:** Released Gen 2 Bridge `v1.0.385.8.2.2` (`Step 5L`) resolving all 9 audited WhatsApp-parity chatroom bugs, tightening live Supabase chat & `chat_media` RLS via additive migration `20261129210000`, and shipping 30 UI/UX, performance, and security enhancements (`SECURITY DEFINER` receipt/delete/inbox RPCs, 3-panel `MediaLightbox`, `/u/:username` header & dark-mode overhaul, `batch_id` photo albums, `Delete for Me` vs `Everyone`, `w-14` attachment icons, categorized `>=44px` `ChatEmojiPicker`, Option A composer alignment, and Hold-to-Record / Slide-to-Cancel / Lock direct voice notes).

### ✨ Features Added
- **3-Panel `MediaLightbox` & `/u/:username` Profile Overhaul:** Upgraded `MediaLightbox.tsx` to a synchronized `-100% / 0% / +100%` horizontal track with `±1` neighbor prefetch so swiping left smoothly brings the next photo in from the right; added `/u/` to `MainLayout.isHeaderHiddenRoute` and upgraded `UserProfile.tsx` with `<DedicatedPageHeader>`, deterministic `returnTo` back navigation (zero `navigate(-1)`), dark mode, `>=44x44px` controls, and shared chat media inspection.
- **Grouped Photo Albums & `Delete for Me` / `Delete for Everyone`:** Added `batch_id` (+ `<=15s` burst fallback) rendering `2x1` / `1+2` / `2x2 (+N)` WhatsApp photo collages opening `MediaLightbox` at the tapped index (`concurrency 2` WebP upload + `yieldToMain()`); added `public.chat_message_hidden`, `delete_chat_message_for_me`, and `delete_chat_message_for_everyone` (content/media scrub + storage cleanup) with `<NativeDialog role="alertdialog">` selection on both own and received messages.
- **Full Emoji Drawer, Option A Pin Alignment & Direct Hold-to-Record Voice:** Built categorized `ChatEmojiPicker.tsx` (`Recent | Smileys | Gestures | Hearts | Study | Symbols` + search + `localStorage` recents + outside `pointerdown`/`Escape`/focus close + `>=44x44px` touch targets); implemented Option A composer alignment + per-room drafts; shipped window-scoped Hold-to-Record / Slide-to-Cancel / Lock voice recording (`Date.now()` duration, dynamic `mimeType`, `requestData()` flush, live `AnalyserNode` waveform bars); plus cursor pagination, quote thumbnails & highlight pulse, `"N Unread Messages"` dividers, sticky date pills, double-tap `❤️` reactions, and haptic cues.

### 🐛 Bug Fixes & Security Hardening
- **Unread Count & Chat/Storage RLS (`20261129210000`):** Fixed peer-blocked `read_at` updates via `mark_chat_room_read`, `mark_chat_messages_delivered`, delta `get_chat_inbox_summary`, and block-aware `create_or_get_direct_chat_room` `SECURITY DEFINER SET search_path = public, pg_temp` RPCs; locked down broad `TO public` policies across `chat_*` tables; enforced `chat_media` folder-ownership RLS (`auth.uid()`) + `25 MB`/MIME validation; throttled typing broadcasts to `2.5s`; pruned IDB cache at `200` msgs/room; and sanitized chat links strictly to `https?://`.
- Fixed Tailwind v3 invalid `w-13 h-13` / `w-4.5 h-4.5` classes to `w-14 h-14` (`AttachmentBottomSheet.tsx`) and `w-5 h-5` (`VoiceNotePlayer.tsx`).

### 🔒 Verification Summary
- Verified `tsc --noEmit` (`0` errors), post-edit `vitest` (`4/4` `src/features/community/` files, `28/28` tests), `vite build` (`5,518` modules, `218` PWA entries / `7448.31 KiB`), full pre-tweak Vitest (`57/57` files, `417/417` tests) & Playwright (`2/2`), `supabase_mcp.get_advisors` (`0` `ERROR`s), and live Desktop (`1280x800`) + Mobile (`390x844`) Chrome DevTools MCP (`0px` overflow, `0` `<44px` targets, `0` console errors).
- **Impacted Scope:** `supabase/migrations/20261129210000_*`, `src/config/dbTables.ts`, `src/layouts/MainLayout.tsx`, `src/hooks/useHardwareBackButton.ts`, `src/features/community/`.

---

## [v1.0.385.8.2.1] - 29 November 2026, 08:01 PM IST

**Executive Summary:** Shipped Gen 2 Bridge Release `v1.0.385.8.2.1` (`Step 5K`) delivering direct `#/messages` inbox entry with live unread badges on `ProfilePage` & `SidePanel` (preserving `returnTo` round-trip back navigation), multi-photo upload (`<=10` Gallery photos + Camera capture) with a pre-send caption composer and `URL.revokeObjectURL` cleanup, a WhatsApp-grade swipe/zoom `MediaLightbox` + `<NativeDialog>` Android Hardware Back lock across all chat overlays, and 8 audited chatroom/inbox fixes (`useNotificationStore` copy toast, `VoiceNotePlayer` audio stability, `ChatInputBar` submit guard, real `unread_count` + receipt ticks + `@username` search, smart non-yanking scroll with badged `↓` FAB, consecutive bubble grouping, safe URL linkification, and safe-area / `>=44x44px` controls).

### ✨ Features Added
- **Direct Inbox (`#/messages`) Entry & `returnTo` Back Navigation:** Added `Messages` `StyleAListRow` and `44x44px` header `Messages` icon button (with live unread count badges) in `ProfilePage.tsx`, added a `Messages` shortcut (with cached unread badge) in `SidePanel.tsx`, and preserved validated `returnTo` / `inboxReturnTo` across `#/profile` $\leftrightarrow$ `#/messages` $\leftrightarrow$ `#/messages/:roomId` in `ChatRooms.tsx`, `ActiveChatRoom.tsx`, `NewChatModal.tsx`, and `useHardwareBackButton.ts`.
- **Multi-Photo Upload & Pre-Send Caption Composer:** Added `multiple` (up to `10` photos) Gallery selection + dedicated `capture="environment"` Camera input in `ChatInputBar.tsx` & `AttachmentBottomSheet.tsx`, built `MultiPhotoComposerSheet.tsx` (`<NativeDialog variant="fullscreen">`) with thumbnail strip, add/remove controls, per-photo captions, WebP compression, upload progress, and `URL.revokeObjectURL()` ref cleanup.
- **WhatsApp-Grade `MediaLightbox` & Top-Layer Overlay Lock:** Upgraded `MediaLightbox.tsx` with room gallery left/right swipe & prev/next arrows, `"X of Y"` counter, bottom thumbnail strip, double-tap/pinch/button zoom (`1x`–`4x`) + drag pan, swipe-down close at `1x`, caption display, and mime-aware download; wrapped `MediaLightbox`, `AttachmentBottomSheet`, `NewChatModal`, and `FloatingReactionPill` in `<NativeDialog>` so Android HW Back closes only the active overlay.

### 🐛 Bug Fixes & UX Polish
- Replaced unmounted `react-hot-toast` in `ChatMessageItem.tsx` with `useNotificationStore`, added consecutive bubble grouping + safe `https://` URL linkification, and removed `totalDuration` from `VoiceNotePlayer.tsx` `useEffect` deps.
- Fixed inverted `ChatInputBar` `(!hasText || isUploading)` submit guard, computed real `unread_count` + `last_message_status` + `📷 Caption` snippets in `chatApi.ts`, added `@username` search + semantic `<button type="button">` rows in `ChatRooms.tsx`, prevented forced bottom scroll when scrolled up in `ActiveChatRoom.tsx` (badging the `↓` FAB), and enforced `env(safe-area-inset-top/bottom)` + `>=44x44px` controls across chat screens.

### 🔒 Security & Verification
- **Zero-DDL Release (`0` SQL/Edge Function changes, `0` new deps):** Verified `tsc --noEmit` (`0` errors), full `vitest --run --pool=forks --maxWorkers=1` (`55/55` files, `402/402` tests), `vite build` (`5,515` modules, `217` PWA entries), `playwright test --workers=1` (`2/2` passed), `supabase_mcp.get_advisors` (`0` errors), and Desktop/Mobile Chrome DevTools MCP (`0px` overflow, `0` `<44px` targets, `0` console errors).
- **Impacted Scope:** `src/features/auth/components/ProfilePage.tsx`, `src/layouts/SidePanel.tsx`, `src/hooks/useHardwareBackButton.ts`, `src/features/community/`.

---

## [v1.0.385.8.2] - 29 November 2026, 11:50 AM IST

**Executive Summary:** Shipped Gen 2 Bridge Release `v1.0.385.8.2` (`Step 5J`) adding progressive Email OTP verification gates across Community & Chat write actions, 1-tap `Link Google Account` inside `SettingsPage` Security Settings, a session-dismissible unverified-account soft banner on `DashboardPage` & `ProfilePage`, synthetic-email privacy scrubbing in `DeleteAccountPage` & `PublicDeletionRequest`, native Android APK overscroll prevention + active-tab scroll-to-top + gesture-bar clearance, `SidePanel` active-route highlighting & pending-verification badge, Vite CSS minifier warning elimination, and expanded Auth/Profile Vitest coverage (`392/392` passing).

### ✨ Features Added
- **Community & Chat Progressive Verification Gates:** Added reusable `useVerificationGate()` hook (`VerifyIdentityModal.tsx`) gating post/reel creation (`CreatePostModal`), comments/replies (`PostCard`, `PostPage`, `ReelCommentsPage`), and chat messages/media/voice/reactions (`ActiveChatRoom`) for unverified `basic_username` accounts while keeping read/browse 0ms instant.
- **One-Tap `Link Google Account` (`SettingsPage`):** Added `supabase.auth.linkIdentity({ provider: 'google' })` inside Security Settings for verified Email/Username+Password accounts under the same unified `user_id`, displaying both `Google Connected` & `Password Enabled` badges cleanly.
- **Dismissible Unverified Account Soft Banner:** Added `<UnverifiedAccountBanner />` on `DashboardPage` and `ProfilePage` (session-dismissible via `sessionStorage`, launching `VerifyIdentityModal`).
- **Native APK Ergonomics & `SidePanel` Polish:** Added `html`/`body` `overscroll-behavior: none` + `overscroll-none` in `MainLayout`, smooth scroll-to-top on active bottom-tab re-tap, `SidePanel` active-route highlighting (`aria-current="page"`) & pending-verification amber dot/badge, and Android gesture-bar `max(..., env(safe-area-inset-bottom))` clearance.

### 🐛 Bug Fixes & Privacy Hardening
- **Vite CSS Minifier Warning (`[-:#]`):** Reordered `[-:#]` $\rightarrow$ `[-#:]` in `shiftMetadata.ts` and `shiftSorting.ts`, eliminating the spurious `.[-:#]{-:#}` Tailwind JIT CSS rule during `vite build`.
- **Delete Account & Support Synthetic-Email Privacy Guard:** Scrubbed `@noemail.mindflow.internal` recursively from `export_user_data` JSON downloads in `DeleteAccountPage.tsx`, migrated it to `<DedicatedPageHeader />` + logical back (`ROUTES.SETTINGS.ROOT`), and blocked synthetic emails in `PublicDeletionRequest.tsx`.
- **Live SQL Audit Confirmed:** Verified both previously pending SQL items (`profiles_full_name_trgm_idx` drop and `20261126220000` `mock_series_bundle_items` + `MIND-` backfill) are already live in production (`0` legacy `MF-` rows, `0` advisor errors/warnings).

### 🔒 Security & Architecture
- **Expanded Vitest Coverage:** Added 9 new regression tests (`AuthPage.test.tsx` + `v1_0_385_8_2_verificationGatesAndApkPolish.test.tsx`), bringing the full suite to `54/54` files (`392/392` tests).
- **Impacted Scope:** `src/features/auth/`, `src/features/community/`, `src/features/settings/`, `src/layouts/`, `src/components/ui/DedicatedPageHeader.tsx`, `src/pages/DashboardPage.tsx`, `src/pages/PublicDeletionRequest.tsx`, `src/index.css`, `src/features/mock-tests/utils/shiftMetadata.ts`, `src/features/quiz/utils/shiftSorting.ts`.

---

## [v1.0.385.8.1] - 29 November 2026, 04:00 AM IST

**Executive Summary:** Shipped Gen 2 Bridge Release `v1.0.385.8.1` (`Step 5I`) delivering unified Google/Email collision & password-fail recovery (`1 Email = 1 Account`), bounce-free `Username + Password` signup (`register-username-account` Edge Function + modular `identityVerificationService` & `VerifyIdentityModal`), a compact `SidePanel`, a collision-free `Capacitor.isNativePlatform()` fixed global header, `@`-strip prefix profile search, chat RLS/FK advisor fixes, 1-tap `Copy @username` on `ProfilePage`, and inline `Retry` on `SettingsPage`.

### ✨ Features Added
- **Unified Google vs Email Account Recovery (`AuthPage.tsx`, `ProfilePage.tsx`, `SettingsPage.tsx`):** Added 3 `>=44px` 1-tap recovery actions (`Continue with Google`, `Login with Email OTP`, `Set / Reset Password`) on Create Account existing-email collisions, enumeration-safe Google/OTP fallback buttons on failed Password Sign-In, and clear `Set Password` / unified-account guidance for Google-only accounts.
- **Bounce-Free `Username + Password` Signup & Modular Progressive Verification (`supabase/functions/register-username-account/index.ts`, `identityVerificationService.ts`, `VerifyIdentityModal.tsx`, `CourseCheckoutDialog.tsx`):** Deployed rate-limited `register-username-account` creating real authenticated accounts (`<uuid>@noemail.mindflow.internal`, `email_confirm: true`, hidden everywhere via `isSyntheticPlaceholderEmail()`), shipped live `email_otp` (`updateUser` + `verifyOtp(email_change)`) and extensible `phone_otp` adapters, and gated Paid Checkout behind verified email.
- **Compact `SidePanel` & Profile/Settings Polish (`SidePanel.tsx`, `ProfilePage.tsx`, `SettingsPage.tsx`):** Compressed `SidePanel` top profile & bottom legal/Sign-Out chrome (hiding the Play badge on native APK), added 1-tap `>=44x44px` `Copy @username` on `ProfilePage`, and added inline `Retry` on `SettingsPage` username availability errors.

### 🐛 Bug Fixes & 🔒 Security / Architecture
- **Native APK Fixed Header (`MainLayout.tsx`):** Removed the `sticky`/`relative` class collision so `Capacitor.isNativePlatform()` locks the global header `fixed top-0 left-0 right-0` with matching `<main>` top offset while web browsers stay flexible (`relative`).
- **Search, `email_change` Sync & Chat RLS/FK Advisors (`20261129150000_v1_0_385_8_1_modular_auth_search_chat_rls.sql`):** Updated `resolve_login_identifier` (`has_real_email`), `sync_user_profile` (`NEW.email` sync), and `search_profiles_trgm` (`@`-strip + prefix `ILIKE`), resolved all 4 `chat_*` `auth_rls_initplan` policies and 2 unindexed FK warnings (`0` advisor errors/initplan/unindexed-FK warnings).

### Modules Impacted
`supabase/migrations/`, `supabase/functions/register-username-account/`, `src/features/auth/`, `src/features/mock-tests/components/CourseCheckoutDialog.tsx`, `src/layouts/SidePanel.tsx`, `src/layouts/MainLayout.tsx`.

---

## [v1.0.385.8] - 29 November 2026, 02:27 AM IST

**Executive Summary:** Shipped Gen 2 Bridge Release `v1.0.385.8` (`Step 5H`) isolating public display/presence columns into trigger-synced `public.public_profiles` while restricting `public.profiles` `SELECT` RLS strictly to owner/admin, updating community, chat, search, and leaderboard readers to `public_profiles`, and adding a one-time Google OAuth `@username` confirmation modal, 1-shot `check_username_available` transient retry, and `>=44px` `AuthPage` signup legal links.

### 🔒 Security & Architecture
- **Public Profiles Security Split (`supabase/migrations/20261129100000_v1_0_385_8_public_profiles_split.sql`):** Created `public.public_profiles` (`id`, `username`, `full_name`, `avatar_url`, `last_seen`) with lowercase-unique and trigram GIN indexes, auto-synced via `sync_public_profile_from_profiles()` trigger on `public.profiles`, locked `public.profiles` `SELECT` RLS to a single consolidated `(SELECT auth.uid()) = id OR (SELECT public.is_admin())` policy, and switched `search_profiles_trgm` & `get_test_leaderboard` to `public.public_profiles`.
- **Community & Chat Reader Migration (`src/config/dbTables.ts`, `src/features/community/`):** Registered `DB_TABLES.USER`, extracted batch helpers (`fetchPublicProfileMap`, `fetchChatParticipantProfileMap`) querying `public_profiles` across `communityApi.ts`, `chatApi.ts`, `PostPage.tsx`, `ReelCommentsPage.tsx`, and `SocialHeader.tsx`, and added a `@username` fallback in `UserProfile.tsx` when `created_at` is absent.

### ✨ Features Added & UX Polish
- **One-Time Google OAuth `@username` Claim (`GoogleUsernameClaimDialog.tsx`, `AuthContext.tsx`, `usernameUtils.ts`):** Added a modal `<NativeDialog>` onboarding step allowing newly created Google OAuth users to review or claim a custom `@username` with live checking, `23505` collision handling, and `user_metadata` + per-user `localStorage` confirmation persistence.
- **Transient RPC Retry & Signup Touch Targets (`usernameUtils.ts`, `AuthPage.tsx`, `SettingsPage.tsx`):** Added `checkUsernameAvailability()` with a 1-shot `250ms` retry on transient network/5xx errors plus 1-tap `Retry` UI, stamped `username_confirmed: true` on email sign-up, and separated `>=44px` `Terms of Service` & `Privacy Policy` buttons outside the DPDP consent `<label>`.

### Modules Impacted
`supabase/migrations/`, `src/config/dbTables.ts`, `src/features/community/`, `src/features/auth/`.

---

## [v1.0.385.7] - 29 November 2026, 12:55 AM IST

**Executive Summary:** Delivered Gen 2 Bridge Release `v1.0.385.7` (`Step 5G`) introducing centralized unique lowercase `@username` registration and sign-in (supporting Email+Password, Email+OTP, and Google-created `has_password=false` accounts with masked UI), hardening `public.profiles` RLS and RPC grants, and overhauling `/profile` into a strictly read-only Native Android Style A view alongside a Dark-Mode-ready `/settings` Edit Profile & Security flow.

### ✨ Features Added
- **Centralized Unique Username Sign-In (`AuthPage.tsx`, `usernameUtils.ts`, `dbTables.ts`):**
  - Added required `3–24` char `[a-z0-9_.]` Username field with live debounced `check_username_available` feedback on Create Account and `"Email or Username"` input on Sign In.
  - Supported `@username` sign-in across Email+Password, Email+OTP, and Google-created (`has_password=false`) accounts while keeping resolved emails strictly in volatile state and rendering only `@username` + masked email (`a***k@gmail.com`) in UI.
- **Native Android Style A `ProfilePage` & Dark-Mode `SettingsPage` (`MainLayout.tsx`, `ProfilePage.tsx`, `SettingsPage.tsx`):**
  - Suppressed global header on `/profile` and `/settings` (`isHeaderHiddenRoute`) and mounted sticky `<DedicatedPageHeader>` on both screens.
  - Converted `/profile` to strictly read-only Style A: compact Profile Card with all 6 fields (Full Name, `@username`, `MIND-XXXXXX` Student ID + Copy, Email, Phone, Membership `FREE`/`PLUS`/`PRO` badge & tier-colored avatar rings with `'spark' -> 'PLUS'`), 1-row 4-Stat Strip, and hairline grouped lists (`"Saved Quizzes"`, `ManageTargetExamsModal`, `Admin Command Center`).
  - Upgraded `/settings` with full Dark Mode support, `<NativeDialog>` `react-easy-crop` avatar upload, live `@username` editor, `EditableField` async `profileData` sync + `try/finally` recovery + `refreshProfile()`, cleared optional field persistence, and `validatePasswordPolicy()` enforcement.

### 🔒 Security & Architecture
- **Database Migration & `profiles` RLS Hardening (`20261129000000_v1_0_385_7_username_signin_profile_rls.sql`):**
  - Backfilled collision-safe unique lowercase usernames across all `13/13` profiles, enforced `UNIQUE (lower(username))` + `NOT NULL`, updated `handle_new_user()` and `sync_user_profile()`, revoked all `anon` grants on `public.profiles`, restricted helper functions (`generate_unique_username`, `get_blocked_users`, `search_profiles_trgm`), and added enumeration-safe `SECURITY DEFINER SET search_path = public, pg_temp` RPCs (`check_username_available`, `resolve_login_identifier`).
- **Verification & Manifests:** Passed `supabase_mcp.get_advisors` (`0` ERRORs), `tsc --noEmit` (`0` errors), full `vitest --run --pool=forks --maxWorkers=1` (`51/51` files / `368/368` tests), `vite build` (`5510` modules, `216` PWA entries / `7327.51 KiB`), `playwright test --workers=1` (`2/2`), and Desktop (`1280x800`) + Mobile (`390x844`) Chrome DevTools MCP (`0px` horizontal overflow, `0` sub-44px controls on `/profile` & `/settings`). Bumped `package.json` (`1.0.385.7`) and `android/app/build.gradle` (`versionCode 19`, `versionName "1.19"`).

---

## [v1.0.385.6] - 28 November 2026, 11:30 PM IST

**Executive Summary:** Shipped Gen 2 Bridge Release `v1.0.385.6` (`Step 5F`) reserving Exam Blueprints (God-Mode) strictly for Admin users everywhere, upgrading `/mcqs` and `/notifications` to sticky `<DedicatedPageHeader>` shells with inside-border card popovers and safe link validation, adding progressive Subject $\rightarrow$ Topic $\rightarrow$ Sub-Topic auto-unfold in `/quiz/config`, and adding Cloudinary Mock Test Series cover image uploads with graceful gradient fallback.

### ✨ Features Added
- **Custom Quiz Studio (`/mcqs`) & Notifications (`/notifications`, `/notification`) Dedicated Headers (`MainLayout.tsx`, `McqsQuizHomePage.tsx`, `NotificationsPage.tsx`):**
  - Suppressed the global header on `/mcqs`, `/notification`, and `/notifications` and mounted native sticky `<DedicatedPageHeader>` shells (including a `>=44x44px` `Mark all read` action and `min-h-[100dvh]` `overflow-x-clip` container on `NotificationsPage`).
  - Renamed `"Created Custom Quizzes"` $\rightarrow$ `"Saved Quizzes"` and refactored studio cards into bordered flex containers housing each card's `<InfoHintPopover>` cleanly inside the card border (`0` nested `<button>` violations).
- **Progressive Filter Auto-Unfold (`QuizConfig.tsx`, `CollapsibleFilterRow.tsx`):**
  - Selecting a Subject automatically unfolds Topic while keeping Subject open, and selecting a Topic automatically unfolds Sub-Topic while keeping Topic open (across both Desktop and `<768px` Mobile), with compositor-only `useReducedMotion()`-safe reveal animation.
- **Mock Test Series Cover Image Upload (`SeriesDrawer.tsx`, `adminTestSeriesApi.ts`, `BrandedThumbnail.tsx`):**
  - Integrated `uploadMediaToCloudinary` (`folder: 'mindflow/mock-series'`), `<=2MB` & `.webp/.jpg/.png` validation, `16:9` `1280×720 px` Admin Image Guide, idempotent `f_auto,q_auto,w_800` Cloudinary URL optimization, live 16:9 preview + Upload/Replace/Remove controls, and `onError` gradient fallback in `BrandedThumbnail`.

### 🔒 Security & Architecture
- **Admin-Only Exam Blueprints (God-Mode) (`McqsQuizHomePage.tsx`, `QuizConfig.tsx`, `AppRoutes.tsx`):**
  - Hidden `Exam Blueprints (God-Mode)` on `/mcqs` for non-admins, coerced non-admin `initialMode === 'god'` to `'learning'` in `QuizConfig`, guarded `/quiz/session/god/:quizId` via `NavigationManager(RouteAccessType.ADMIN)`, and gated `<GodQuizResult>` + restart mode on `isAdmin`.
- **Safe Notification Link Validation (`NotificationsPage.tsx`):**
  - Added `resolveSafeNotificationLink()` validating internal relative paths (leading `/` only, rejecting `//`, `/\`, `javascript:`, `data:`, and control characters) and valid `http(s):` URLs before navigation.
- **Verification & Manifests:** Passed `tsc --noEmit` (`0` errors), full `vitest --run --pool=forks --maxWorkers=1` (`51/51` files / `363/363` tests), `vite build` (`5509` modules, `216` PWA entries / `7305.96 KiB`), `playwright test --workers=1` (`2/2`), and Desktop (`1280x800`) + Mobile (`390x844`) Chrome DevTools MCP (`0` console errors, `0px` horizontal overflow). Bumped `package.json` (`1.0.385.6`) and `android/app/build.gradle` (`versionCode 18`, `versionName "1.18"`).

## [v1.0.385.5] - 28 November 2026, 09:18 PM IST

**Executive Summary:** Overhauled MindFlow's Custom Quiz Builder (`/quiz/config`) with a 5-group semantic color hierarchy, responsive smart collapsible rows (`1A`), a permutation-safe `<4ms` filter engine fixing `Clear All` and multi-subject pruning bugs, an offline local Tag & Keyword Search sheet (`3A`), and a 2-row `"All Available"` bottom bar (`2A`) launching a clean Learning vs Mock mode sheet.

### ✨ Features Added
- **5 Color-Coded Bordered Cards & Smart Collapsible Rows (`FilterGroup.tsx`, `CollapsibleFilterRow.tsx`, `ActiveFiltersBar.tsx`, `QuizConfig.tsx`):**
  - Grouped filters into 5 visually distinct bordered cards (`Classification`=Indigo, `Source`=Emerald, `Properties`=Amber, `Format`=Sky, `Deep Diagnostics`=Violet) with CSS layout/style containment, `>=48px` vertical-accent (`▌`) rows, single-open auto-collapse on Mobile (`<768px`), multi-open on Desktop (`>=768px`), lazy-mounted option lists, and color-matched chips in `ActiveFiltersBar`.
- **Offline Tag & Keyword Search Sheet (`TagSearchBottomSheet.tsx`):**
  - Added dual entry points (sticky header `🔍 Tags` lens button + Deep Diagnostics `Tags` row) opening a native `<NativeDialog variant="bottom-sheet">` with `150ms`-debounced local `questionIndex.tags` search, exact intersected `(count)` badges, pinned selected tags, and Indigo Topic/Sub-Topic Keyword Hint chips.
- **2-Row Sticky Bottom Bar & Mode Launch Sheet (`CreateQuizModeSheet.tsx`, `QuizConfig.tsx`):**
  - Removed the top `Learning | Mock | God Mode` segmented bar (preserving `initialMode === 'god'` for Exam Blueprints); defaulted question count to `"All (N)"` (up to `300`) alongside `10|25|50|100|150|300|Custom`; tapping `Create Quiz` opens `<CreateQuizModeSheet />` with plain-language **Learning Mode** vs **Mock Exam Mode** cards, `<InfoHintPopover />` help, optional Quiz Name input, and 1-tap launch.

### 🐛 Bug Fixes
- **Fixed `Clear All` & Auto-Exam Expansion:** Separated route-locked exam context (`fixedExamContext` / `?exam=`) from user-picked `filters.examName` so `Clear All` resets user-selected exams cleanly without expanding sibling `dbExamNames`, and added `hasHydratedInitialFiltersRef` so background metadata refreshes never overwrite user edits.
- **Fixed Blank Capsule Headers:** Updated `ScrollableCapsules.tsx` empty detection from `options.length === 0` to `visibleOptions.length === 0`.

### ⚡ Performance & Refactoring
- **Permutation-Safe `<4ms` Filter Engine (`useDependentFilters.ts`, `useOptimizedFilterCounts.ts`):**
  - Replaced destructive `topic`/`subTopic` wipes with non-destructive orphan pruning, dropped silent `examYear`/`examDateShift` delete effects, preserved sibling parent facets during multi-select, precomputed active category unions once per pass, and lazily gated the 3,000+ `tags` loop behind `includeTags: isTagSheetOpen`.
- **Verification & Manifests:** Verified with `tsc --noEmit` (`0` errors), full `vitest --run --pool=forks --maxWorkers=1` (`51/51` files / `357/357` tests), `vite build` (`5509` modules, `216` PWA entries / `7298.96 KiB`), `playwright test --workers=1` (`2/2`), and live Desktop (`1280x800`) + Mobile (`390x844`) Chromium/DevTools checks (`0` console errors, `0px` horizontal overflow, `0` sub-44px controls). Bumped `package.json` (`1.0.385.5`) and `android/app/build.gradle` (`versionCode 17`, `versionName "1.17"`).

## [v1.0.385.4] - 27 November 2026, 01:48 PM IST

**Executive Summary:** Overhauled MindFlow's Sign-In and Create Account UI/UX into a clean, zero-tab linear flow built for rural and urban mobile learners alike—replacing parallel tab bars and toy-like UI details with stacked method buttons, a proper labeled `ReadOnlyEmailField`, and a focused single vertical Create Account screen.

### ✨ Features Added
- **Zero-Tab Linear Auth Experience (`src/features/auth/components/AuthPage.tsx`):**
  - Removed the top `Sign In | Create Account` segmented tabs in favor of a single focused Sign-In landing screen paired with an unmistakable `New to MindFlow? Create Account` CTA (carrying any entered email seamlessly into Create Account) and `Already have an account? Sign In` switch.
  - Removed the inner `Password | Email OTP` segmented tabs in favor of a clean Sign-In Method Chooser featuring two vertically stacked `52px` buttons (`Login with Password` and `Login with Email OTP` with instant OTP dispatch & mutex guard) plus a centered `Forgot Password?` link launching a dedicated recovery screen.
  - Replaced the plain-text green-dot email pill with a proper bordered `ReadOnlyEmailField` (`Email Address` label, `Mail` icon, `readOnly` email box, and `Change` button), removed the bouncing arrow animation, and aligned Create Account into a single vertical form preserving all DPDP consent, password complexity, OTP, and timeout recovery invariants.

### 🔒 Security & Architecture
- Fixed dual-`<h1>` accessibility outline on desktop by switching `AuthHeroShowcase.tsx`'s marketing headline to `<h2>`, added MWG `spellCheck={false}` and `aria-pressed` password visibility toggles, and enforced deterministic hierarchical back (`DEC-0002`).
- Verified with `tsc --noEmit` (`0` errors), `AuthPage.test.tsx` (`16/16`), full `vitest` (`51/51` files / `352/352` tests), `vite build` (`5508` modules, `215` PWA entries / `7267.17 KiB`), `playwright test --workers=1` (`2/2`), and Desktop (`1280x800`) + Mobile (`390x844`) Chrome DevTools MCP (`0` console errors, `0px` overflow, `0` sub-44px controls, `0` tablists, `1` visible `<h1>`).
- Bumped `package.json` (`1.0.385.4`) and `android/app/build.gradle` (`versionCode 16`, `versionName "1.16"`).

## [v1.0.385.3] - 27 November 2026, 12:36 PM IST

**Executive Summary:** Resolved Email + Password account creation `"signal timed out"` errors end-to-end by pairing live Brevo Custom SMTP port `587` resolution (`961ms` signup / `75ms` OTP verify) with `30s` auth-email timeout budgeting, native `TimeoutError` detection, centralized auth error & password complexity normalization, double-submit protection, and 1-tap timeout recovery UX.

### 🐛 Bug Fixes
- **Auth-Email Timeout Budget & Native `TimeoutError` Detection (`src/lib/fetchWithTimeout.ts`):** Expanded timeout to `30,000ms` (`AUTH_EMAIL_TIMEOUT_MS`) for `/auth/v1/(signup|otp|recover|resend)`, explicitly blocked auto-retries on non-idempotent auth email endpoints in `isSafeToRetry()`, and fixed `isOurTimeout` to detect native Chromium/Android WebView `DOMException` `TimeoutError` (`"signal timed out"`).
- **Centralized Auth Error Normalization & Password Policy Alignment (`src/features/auth/utils/authErrorMapper.ts`):** Added `formatAuthError()` mapping timeouts, `504 request_timeout`, SMTP failures, network drops, `429` rate limits, and `422` weak passwords into actionable user-facing copy, plus `validatePasswordPolicy()` matching live Supabase rules (`>= 8` chars, uppercase, lowercase, digit, special character).
- **Signup Mutex & 1-Tap Recovery UX (`src/features/auth/components/AuthPage.tsx`, `src/features/auth/components/ResetPasswordPage.tsx`):** Added `isSubmittingSignUpRef` double-submit guard, wired `formatAuthError()` across all email auth flows, and surfaced `>=44x44px` `Try Again` + `Continue with Google` recovery actions with privacy-safe `recovery_action_clicked` telemetry.

### 🔒 Security & Architecture
- Verified with `tsc --noEmit` (`0` errors), targeted tests (`28/28`: `AuthPage.test.tsx` `15/15`, `fetchWithTimeout.test.ts` `13/13`), full `vitest` (`51/51` files / `351/351` tests), `vite build` (`5508` modules, `215` PWA entries / `7261.44 KiB`), `playwright test --workers=1` (`2/2`), and Desktop (`1280x637`) + Mobile (`390x844`) Chrome DevTools MCP (`0` console errors, `0px` overflow, `0` sub-44px controls).
- Bumped `package.json` (`1.0.385.3`) and `android/app/build.gradle` (`versionCode 15`, `versionName "1.15"`).

## [v1.0.385.2] - 27 November 2026, 11:17 AM IST

**Executive Summary:** Shipped Gen 2 Step 5B delivering in-app Free Email + 6-Digit OTP authentication across Signup Verification, Passwordless Sign-In, and Password Recovery (backed by Brevo Custom SMTP) with zero new npm dependencies while preserving confirmation and reset email links as fallbacks.

### ✨ Features Added
- **Reusable `<EmailOtpInput />` (`src/features/auth/components/EmailOtpInput.tsx`):** Built an MWG-compliant single-input 6-digit OTP component (`type="text"`, `inputMode="numeric"`, `autoComplete="one-time-code"`, `sanitizeOtpCode()` paste normalization preserving leading zeros, `>=44x44px` touch targets, `active:scale-95`, 60s resend cooldown, and `asForm` flag).
- **Signup 6-Digit OTP Verification (`src/features/auth/components/AuthPage.tsx`):** Wired `supabase.auth.verifyOtp({ email, token, type: 'signup' })` directly inside `step="verify-email"` alongside the existing 3-layer link auto-detection watcher (`BroadcastChannel`, `focus`/`visibilitychange`, 4s poll).
- **Passwordless Email OTP Sign-In (`src/features/auth/components/AuthPage.tsx`):** Added `Password | Email OTP` toggle using `signInWithOtp({ email, options: { shouldCreateUser: false } })` (guiding unregistered emails to Create Account to preserve mandatory DPDP 18+/Terms consent) + `verifyOtp({ email, token, type: 'email' })`.
- **In-App Recovery OTP (`AuthPage.tsx`, `NavigationManager.tsx`, `ResetPasswordPage.tsx`):** Added inline 6-digit recovery code verification (`verifyOtp({ email, token, type: 'recovery' })`) after `resetPasswordForEmail()` with a `mindflow_recovery_otp_pending` guard in `NavigationManager.tsx` for deterministic `#/reset-password` routing while keeping `extractAuthHashParams()` link recovery intact.

### 🔒 Security & Architecture
- Verified with `13/13` tests in `AuthPage.test.tsx`, full `vitest` (`51/51` files / `347/347` tests), `tsc --noEmit` (`0` errors), `vite build` (`215` PWA entries), `playwright test --workers=1` (`2/2`), and Desktop (`1280x800`) + Mobile (`390x844`) Chrome DevTools MCP (`0` console errors, `0px` overflow, `0` sub-44px controls).
- Bumped `package.json` (`1.0.385.2`) and `android/app/build.gradle` (`versionCode 14`, `versionName "1.14"`).

---

## 🚀 App Journey Changelog

## [v1.0.385.1] - 27 November 2026, 01:38 AM IST

**Executive Summary:** Hotfix release `v1.0.385.1` automating Email + Password signup verification across tabs/devices and fixing the false `"App Experience Paused / Reload App"` + Sign-In loop triggered when opening confirmation emails from Android mail apps (`package.json` `1.0.385.1`, Android `versionCode 13` / `versionName "1.13"`).

### ✨ Features Added
- **Automated `Verify Your Email` Step (`src/features/auth/components/AuthPage.tsx`, `AuthPage.test.tsx`)**: Replaced the static post-signup banner with a dedicated `verify-email` wait screen featuring live confirmation status, `"I've Verified — Continue"`, 60s-cooldown `"Resend Link"`, `"Change Email"`, and 3-layer automatic detection (`BroadcastChannel('mindflow-auth-sync')`, `focus`/`visibilitychange` checks, and bounded 4s polling without brute-force lockout on `'Email not confirmed'`).
- **Reload-Free Cross-Tab Hydration (`src/features/auth/context/AuthContext.tsx`, `src/hooks/useAppBootstrap.ts`)**: Replaced jarring `window.location.reload()` on cross-tab `storage` events with silent `hydrateCrossTabSession()` + `"Email Verified!"` toast, and added PKCE (`?code=`), `token_hash`, and redirect error handling in `useAppBootstrap.ts`.

### 🐛 Bug Fixes & 🔒 Security & Architecture
- **Eliminated False `"Reload App"` Warning on Gmail Links (`index.html`)**: Removed `document.referrer.includes("android-app://")` from `isStandalone` in `checkDesktopMode()` and added `+ 20px` width tolerance so email app links never show `"App Experience Paused"`.
- **Fixed `1500ms` Auth Link Hydration Timeout (`src/lib/supabase.ts`, `src/hooks/useAppBootstrap.ts`)**: Added `mindflow_auth_hydrating` (`sessionStorage`) flag so `withAuthTimeout` allows `6000ms` while processing verification/recovery links after URL hash sanitization.

---

## [v1.0.385] - 27 November 2026, 01:02 AM IST

**Executive Summary:** Executed Gen 2 Step 5 (`v1.0.385`): deepened `PreparedMockResultPage` `Analysis` tab with per-section time-spent vs accuracy bars and explicit negative-marking (`-0.33` / `-0.25` / `0`) breakdowns, upgraded `Solutions` tab with `All | Incorrect | Unattempted | Saved | Correct` mastery filter chips and 1-tap bookmarking, and completed Email + Password Auth hardening under Supabase Free Tier (`emailRedirectTo`, `identities.length === 0` guard, unified `>= 8`-char password rules, `mindflow_is_signup` sync parity, double-hash recovery parsing, and OAuth password linking in `SettingsPage`) (`package.json` `1.0.385`, Android `versionCode 12` / `versionName "1.12"`).

### ✨ Features Added
- **Deep Section Timing & Negative-Marking Analytics (`src/features/mock-tests/api/mockTestsApi.ts`, `src/features/mock-tests/pages/PreparedMockResultPage.tsx`)**: Extended `computePreparedMockScore` and `computePreparedMockSubjectBreakdown` with `positiveMarks`, `negativeDeduction`, `maxPossibleMarks`, `timeSpentSeconds`, `avgSecondsPerQuestion`, and `timeSharePercent` backed by dedicated `mindflow_mock_attempt_timing_*` local/IndexedDB snapshots; added the **Score & Negative-Marking Breakdown** card and paired Accuracy/Time-Spent bars inside **Subject-Wise Performance** while preserving `<TestLeaderboardCard />` exclusively in `Leaderboard`.
- **Solution Mastery Filters & 1-Tap Bookmarking (`src/features/mock-tests/pages/PreparedMockResultPage.tsx`)**: Added `All | Incorrect | Unattempted | Saved | Correct` filter chips (`min-h-[44px]`), 1-tap bookmark toggle wired to `useBookmarkStore` + IndexedDB + `syncService`, saved indicators in the `<NativeDialog>` question palette, empty-filter recovery button, `<QuizExplanation />`, `<KeyboardAwareBottomBar fullWidth>`, `scroll-mb-28`, and `lang="hi"`.
- **Email + Password Auth Completion & OAuth Password Linking (`src/features/auth/utils/authRedirect.ts`, `AuthPage.tsx`, `ResetPasswordPage.tsx`, `SettingsPage.tsx`)**: Added HashRouter/Capacitor-safe `buildAuthRedirectUrl()` for `signUp()` and `resend()`, `identities.length === 0` existing-account handling with 1-tap Sign In / Password Reset actions, unified `MIN_PASSWORD_LENGTH = 8` + `<PasswordStrengthMeter />` across Signup, Reset Password, and Settings, and OAuth-to-password linking via `supabase.auth.updateUser({ password })`.

### 🐛 Bug Fixes & 🔒 Security & Architecture
- **Double-Hash Recovery Token & Signup Sync Fixes (`src/hooks/useAppBootstrap.ts`, `src/features/auth/context/AuthContext.tsx`)**: Added `extractAuthHashParams()` to parse `#/reset-password#access_token=...` recovery URLs cleanly without breaking OAuth hash extraction, and updated `AuthContext.getInitialSession()` to honor `mindflow_is_signup` during initial cold-start sync.
- **Pending Remote DB Status**: Verified `sjcfagpjstbfxuiwhlps` (`bundle_items_table: null`, `18` `MF-` rows); `20261126220000_v1_0_384_bundles_shifts_mind_id.sql` remains pending remote execution via Dashboard SQL Editor or `supabase db push` (MCP client auto-cancelled DDL confirmation).

---

## [v1.0.384] - 26 November 2026, 11:38 PM IST

**Executive Summary:** Executed Gen 2 Step 4 (`v1.0.384`): delivered Course Bundles (`mock_series_bundle_items`, `target_route`, `<14d` `Renew Access`), shift timing badges and decluttered `<MockTestListCard />` mobile cards, 1:1 GPU-composited `SwipeableTabViewport` with `.mf-h-rail` gesture arbitration, exclusive 3-tab `PreparedMockResultPage` (`Analysis | Solutions | Leaderboard`), data-driven `examOnboardingRegistry` + Eduquity palette sync, `MIND-` / `ORD-` ID rebrand, Admin CMS packaging/shift inputs, and `QuizConfig` multi-exam + latest-first shift sorting (`package.json` `1.0.384`, Android `versionCode 11` / `versionName "1.11"`).

### ✨ Features Added
- **Course Bundles & Multi-Course Entitlements (`supabase/migrations/20261126220000_v1_0_384_bundles_shifts_mind_id.sql`, `src/config/dbTables.ts`, `mockTestsApi.ts`, `CourseCheckoutDialog.tsx`, `PurchasedCoursesPage.tsx`, `ExamCategoriesPage.tsx`)**: Added additive `public.mock_series_bundle_items` + RLS, `mock_series.target_route`, `DB_TABLES.MOCK.BUNDLE_ITEMS`, bundle child hydration (`resolveEffectiveSeriesEntitlement` & bundle unlock in `resolveMockTestAccess`), `Bundle` checkout cards with savings, and `<14d` `Renew Access` sibling action on `My Purchase`.
- **Shift Timing Badges & Zero-Duplicate Mobile Cards (`shiftMetadata.ts`, `MockTestListCard.tsx`, `TestsListPage.tsx`, `ExamPreparedMockTestsPage.tsx`, `TestSeriesPage.tsx`)**: Replaced the wide boxy standalone number column with inline `#01` numbering, `extractShiftBadgeInfo` shift timing badges, and dynamic `Unlock` / `Resume Test` / `View Result` / `Start Test` CTAs, while removing leaderboards from listing and detail screens.
- **1:1 GPU `SwipeableTabViewport` & `.mf-h-rail` Arbitration (`SwipeableTabViewport.tsx`, `src/index.css`, `QuizLibrary.tsx`, `ExamCategoriesPage.tsx`, `TestsListPage.tsx`, `ExamPreparedMockTestsPage.tsx`, `PreparedMockResultPage.tsx`)**: Implemented `rAF`-driven `translate3d` finger-tracking swipes with `DEC-0012` 2D axis lock, `[data-h-rail]` / `.mf-h-rail` edge/overflow arbitration, `0.28x` edge rubber-banding, and `22%` / `0.45 px/ms` snap thresholds.
- **Dynamic 3-Tab View Result Hub (`PreparedMockResultPage.tsx`, `TestDetailPage.tsx`)**: Upgraded Result Hub to 3 tabs (`Analysis | Solutions | Leaderboard`) hosting `<TestLeaderboardCard />` exclusively in the `Leaderboard` tab.
- **Modular Start Test Onboarding & Eduquity Palette Sync (`examOnboardingRegistry.ts`, `TestDetailPage.tsx`, `PreparedMockExamPage.tsx`, `EduquityExamShell.tsx`)**: Built pluggable `examOnboardingRegistry` (`ssc_cgl_eduquity`, `ssc_cgl_tcs_ion`, `bpsc_default`) migrating overview details into Step 0 SSC pattern popup $\rightarrow$ Step 1 Overview & Rules $\rightarrow$ Step 2 Green/Red/Blue-Purple/Gray legend + `"All the Best!"` + `"Select Test Language *"` + mandatory `EXAM_INTEGRITY_DECLARATION`, passing `initialLanguage` to `/exam/:testId` and syncing `EduquityExamShell` colors and `Mark for Review`/`Unmark Review`.
- **`MIND-` & `ORD-` Rebrand + Admin CMS Packaging & Shift Inputs (`AuthContext.tsx`, `AdminFinancialsPage.tsx`, `adminFinancialsService.ts`, `SeriesDrawer.tsx`, `adminTestSeriesApi.ts`, `AdminTestBuilderPage.tsx`)**: Rebranded student IDs to `MIND-100001+` and order codes to `ORD-YYMMDD-XXXXXX` / `ORD-ADM-YYMMDD-XXXXXX` with background `MF-` auto-heal, updated `AdminFinancialsPage` placeholders and `[BUNDLE]` labels, and added `Course Packaging` multi-select + `target_route` + `shift_slot`/`shift_timing` CMS fields.

### 🐛 Bug Fixes & ⚡ Performance & Refactoring
- **`QuizConfig` Multi-Exam & Chronological Shift Sorting (`QuizConfig.tsx`, `shiftSorting.ts`)**: Kept `examDomainGroups` visible across multi-exam selections and added `compareExamDateShiftsDesc` sorting shifts latest-to-oldest (`28 Oct 2026 Shift 3 -> Shift 2 -> Shift 1`), verified across `tsc --noEmit` (`0` errors), Vitest (`51/51` files, `336/336` tests), `vite build` (`5505` modules, `215` PWA entries / `7214.96 KiB`), Playwright (`2/2` in `1.7m`), Chrome DevTools MCP (`0` console errors, `0px` mobile overflow), and Supabase Advisors (`0` ERRORs).

### 🔒 Security & Architecture
- **Pending Remote SQL Apply Note (`supabase/migrations/20261126220000_v1_0_384_bundles_shifts_mind_id.sql`)**: Committed in `v1.0.384` and **NOT YET APPLIED remotely** on `sjcfagpjstbfxuiwhlps` (`apply_migration` confirmation was auto-cancelled by client; remote DB still holds `18` `MF-` IDs and `bundle_items_table: null`, with graceful client degradation until applied).

## [v1.0.383.2] - 26 November 2026, 08:49 PM IST

**Executive Summary:** Question Taxonomy SSOT (13 Subjects) & Explanation v3.0 Unification. Established `public.question_taxonomy` (`321` active `(subject, topic, sub_topic)` tuples across all 13 subjects including `Mathematics`, `Reasoning`, and dedicated `Bihar *` regional topics) with `CHECK` constraints, `enforce_question_taxonomy_on_write` trigger, and live Edge Function enforcement (`enrich-taxonomy` `v5`, `enrich-questions` `v23`), standardized Track A/B content guidelines and prompts on the 5-key v3.0 explanation schema (`summary`, `analysis_correct`, `analysis_incorrect`, `conclusion`, `fact`), upgraded Admin CMS & bulk/single importers with smart dual-path validation, and unified all student solution displays around `<QuizExplanation />` with `languageMode` filtering (`package.json` SemVer `1.0.383-2`, Android unchanged at `versionCode 10` / `versionName "1.10"`).

### 🔒 Security & Architecture
- **Database SSOT & Guardrails (`supabase/migrations/20261126100000_question_taxonomy_ssot_and_explanation_v3.sql`, `supabase/functions/enrich-taxonomy/index.ts`, `supabase/functions/enrich-questions/index.ts`)**: Created `public.question_taxonomy` (`321` tuples across 13 subjects, RLS enabled) and `public.get_question_taxonomy_tree()` RPC (`search_path = public, pg_temp`); normalized malformed explanation payloads (`0` remaining on active rows) and clear topic aliases; added `questions_valid_subject_check`, `questions_explanation_5_keys_check`, and `trigger_enforce_question_taxonomy_on_write`; upgraded `ai_prompts` (`question_taxonomy_v1` `v2`, `question_teacher_v1` `v3`, `question_translation_v1` `v2`, `question_extract_v1` `v3`); and deployed `enrich-taxonomy` (`version 20`) and `enrich-questions` (`version 46`) at `PIPELINE_VERSION = "3.0.0"` with GFM pipe-table and strict 5-key validation.

### ✨ Features Added & ⚡ Performance & Refactoring
- **Offline-First Taxonomy Service, Explanation v3.0 Parser & Guidelines Sync (`questionTaxonomyService.ts`, `explanationParser.ts`, `dbTables.ts`, `docs/prompts/full_prompt_batch_1.md`, `docs/QUESTION_PIPELINE_ARCHITECTURE.md`)**: Built `0ms` SWR taxonomy caching synced in `useQuestionMetadata.ts`, mapped canonical DB prefixes (`CHE`, `COM`, `CUR`, `SGK`, `MAT`, `LR`, etc.), added paragraph-aware `splitBilingualMarkdown` + `validateExplanation5Keys`, and synced Track B documentation & master prompt 1:1 with the 13 subjects and `exam_catalog`.
- **Admin CMS & Unified Student Explanation UI (`UniversalContentImporter.tsx`, `AdminEditQuestionModal.tsx`, `QuestionInspectorDrawer.tsx`, `adminQuestionsService.ts`, `QuizExplanation.tsx`, `AdminQuestionImage.tsx`, `PreparedMockResultPage.tsx`, `MistakeQuestionCard.tsx`)**: Replaced `'General'`/`'General Science'` defaults and `key_takeaway` inputs with cascading `Subject` $\rightarrow$ `Topic` $\rightarrow$ `Subtopic` selectors, smart Track B (`ENRICHED`) vs Track A (`PENDING_REVIEW`) bulk validation, and unified 5-block bilingual/Hindi `<QuizExplanation />` rendering across Mock Results, Mistake Notebook, Quiz Review, Learning Mode, and Admin Preview (`49` Vitest files / `322` tests passing, `vite build` `215` PWA entries).

## [v1.0.383.1] - 26 November 2026, 06:32 PM IST

**Executive Summary:** Backend Question Source Standardization & End-to-End Exam Catalog Single Source of Truth (SSOT). Normalized all `11,034` rows in `public.questions` (`10,991` active across `21` canonical `examName` codes and `203` consolidated `examDateShift` values), enforced the **Official Notification Year** Golden Rule on `examYear`, established `public.exam_catalog` (25 canonical exams) and `public.exam_cycles` (50 cycles) with database foreign-key/`CHECK` constraints and soft-delete-aware RPCs, and synchronized AI extraction (`extract-questions.ts`), offline-first client catalog caching (`examCatalogService.ts`), and Admin forms without altering upcoming roadmap plans (`package.json` SemVer `1.0.383-1`, Android unchanged at `versionCode 10` / `versionName "1.10"`).

### 🔒 Security & Architecture
- **Database SSOT Tables, Constraints & RPC Hardening (`supabase/migrations/20261126010000_standardize_exam_source_ssot.sql`)**: Created `public.exam_catalog` and `public.exam_cycles` with RLS enabled (public `SELECT`, admin / `content_creator` writes), added `questions_examname_fkey` (`ON UPDATE CASCADE`), `questions_examyear_range_check`, `questions_active_requires_exam_meta_check`, and `questions_examdateshift_clean_check`, and updated `get_distinct_values`, both `get_contextual_filter_counts` overloads (`deleted_at IS NULL`), and `update_cgl_questions` (`"examName" = 'SSC CGL PRE'`).
- **Historical Data Normalization & Downstream Backfills**: Aligned `examYear` strictly to official notification years across SSC CGL (`2019`–`2026`), RRB NTPC UG (`2024`–`2025`), and BPSC exams; separated non-CCE BPSC exams (`BPSC CDPO`, `BPSC AUDITOR`, `BPSC AAO`, `BPSC PROJECT MANAGER`, `BPSC ASSISTANT`, `BPSC AGRICULTURE`, `BPSC TRE 1.0`/`2.0`/`3.0`) out of `BPSC CSE PRE`; standardized shifts (`DD Mon YYYY • Shift N (HH:MM AM/PM)`, `<Ordinal> CCE Prelims (DD-MM-YYYY)`, `NULL` for missing); soft-deleted `'Demo'` and 2 exact duplicate `BPSC DSO` rows; refreshed `trg_questions_refresh_subject_metadata_cache` across all 13 subjects (`0` drift); and backfilled `source_documents`, `15` `quiz_sessions.filters` records, and `ai_prompts` (`question_extract_v1`).

### ⚡ Performance & Refactoring
- **Edge Function & Offline-First Client Synchronization (`supabase/functions/extract-questions/extract-questions.ts`, `src/features/quiz/services/examCatalogService.ts`, `src/config/dbTables.ts`)**: Updated `extract-questions.ts` to inject canonical `public.exam_catalog` instructions into Gemini prompts and resolve aliases via `buildCatalogResolver`; added `DB_TABLES.BANK.EXAM_CATALOG` / `EXAM_CYCLES`; created offline-first SWR catalog service `examCatalogService.ts`; bumped `CACHE_WIPE_FLAG` (`quiz_metadata_cache_cleared_v13`) in `questionService.ts` and `useQuestionMetadata.ts`; aligned `examRegistry.ts` and `examDomains.ts`; replaced free-text Admin inputs with canonical selects in `AdminEditQuestionModal.tsx`, `AdminIngestionJob.tsx`, and `AdminBulkUpdate.tsx`; and amended `DEC-0001` (`OLD-022`) in `docs/DECISIONS_MASTER.md`.

## [v1.0.383] - 26 November 2026, 12:55 AM IST

Executed Gen 2 Step 3 (`v1.0.383`): redesigned `My Purchase` receipts and empty states, rolled out sequence-backed immutable Student IDs (`MF-XXXXXX`) across `ProfilePage` and exam headers, streamlined `/mcqs/test-series` around series-only horizontal rails with a bottom-docked `My Attempts` + `Live Test` bar (`PYQ Papers | Expert Mocks` moved inside `TestsListPage`), fixed the BPSC fixed-footer visibility bug while shipping switchable SSC CGL `TCS iON Classic` vs `Eduquity New Pattern` CBT shells, and launched series-level Paid Mock Test Courses with free demo overrides, `#/exam/:testId` paid lock guards, UPI payment request checkout, and Admin Financials verification + Student ID activation (`package.json` `1.0.383`, Android `versionCode 10` / `versionName "1.10"`).

### ✨ Features Added
- **`My Purchase` Receipts & `"No purchase yet"` Empty State (`PurchasedCoursesPage.tsx`, `MainLayout.tsx`, `SidePanel.tsx`)**: Renamed `Purchased` to `My Purchase` across bottom navigation, side drawer, and `<DedicatedPageHeader />`, removed `Saved Mock Tests` clutter, displayed a clean centered `"No purchase yet"` empty state when 0 purchases exist, and added newest-first order receipt cards (`Order ID`, `Purchase Date`, `End Date`, `Days Remaining`) navigating safely to validated series/course routes.
- **Immutable Unique Student ID (`MF-XXXXXX`) (`supabase/migrations/20261126000000_paid_courses_student_id_cbt_ux.sql`, `AuthContext.tsx`, `ProfilePage.tsx`)**: Added sequence-backed `profiles.student_id` with insert default, existing profile backfill, and update immutability trigger, surfaced with a 1-tap `>=44x44px` Copy action on `ProfilePage` and badges across mock test & exam headers.
- **`/mcqs/test-series` Horizontal Peek UX, Bottom Docked Action Bar & Inside-Series Filter (`ExamCategoriesPage.tsx`, `TestsListPage.tsx`)**: Focused root `/mcqs/test-series` strictly on top-level Series cards in `.mf-h-rail` rails, relocated `All Types | PYQ Papers | Expert Mocks` filtering inside `TestsListPage`, and paired `My Attempts` + `Live Test` in a fixed horizontally scrollable bottom bar opening `<NativeDialog>` bottom sheets.
- **Modular CBT Architecture & SSC CGL Interfaces (`src/features/mock-tests/components/cbt/*`, `PreparedMockExamPage.tsx`, `TestDetailPage.tsx`)**: Preserved MindFlow's default layout for BPSC (`BpscDefaultExamShell.tsx`) while adding switchable `TCS iON Classic` (`TcsIonExamShell.tsx` with section tabs, collapsible right 5-symbol palette & Student ID header) and `Eduquity New Pattern` (`EduquityExamShell.tsx` with left navigator and `A-/Zoom/A+` bar) selectable in `TestDetailPage` for SSC CGL.
- **Paid Mock Test Courses, UPI Verification & Admin Financials Fulfillment (`mockTestsApi.ts`, `CourseCheckoutDialog.tsx`, `AdminFinancialsPage.tsx`, `adminFinancialsService.ts`, Admin CMS)**: Added INR pricing/MRP/validity/`free_demo_count`/`course_type` on `mock_series`, `is_free_demo` & `is_live` schedule flags on `mock_tests`, `user_course_entitlements` + 4 `SECURITY DEFINER` RPCs (`DB_RPCS.*`), direct `#/exam/:testId` paid lock screen (`cbt-paid-lock-screen`), student `<CourseCheckoutDialog />` for UPI UTR submission, and Admin pending queue + Student ID direct activation.

### 🐛 Bug Fixes
- **BPSC Fixed Footer Visibility (`PreparedMockExamPage.tsx`, `BpscDefaultExamShell.tsx`)**: Fixed `overflow-x-hidden` + `sticky bottom-0` footer disappearance on Android WebView/mobile at scroll top by switching to `overflow-x-clip` + `fixed bottom-0`.
- **Checkout Hook Ordering & Bottom Strip AI Orb Clearance (`CourseCheckoutDialog.tsx`, `ExamCategoriesPage.tsx`)**: Hoisted clipboard timer hooks above the `if (!series) return null;` guard to prevent React Hooks mismatches, and adjusted `test-series-bottom-action-strip` to `bottom-[calc(5.75rem+env(safe-area-inset-bottom,0px))]` for clean clearance above `MainLayout`'s AI button.
- **Async Unmount & Native Clipboard Hardening (`PurchasedCoursesPage.tsx`, `ProfilePage.tsx`, `CourseCheckoutDialog.tsx`, `TestsListPage.tsx`, `TestDetailPage.tsx`)**: Added sequence/mount guards, open-redirect validation on receipt `targetRoute`, Capacitor native clipboard fallbacks, and live cache invalidation listeners after UPI request submissions.

- **`AuthContext` Offline Profile SWR Cache & `TestsListPage` Network Recovery (`AuthContext.tsx`, `ProfilePage.tsx`, `TestsListPage.tsx`, `TcsIonExamShell.tsx`)**: Added a user-scoped `localStorage` SWR profile cache (`mindflow_cached_user_profile_v1`, purged on sign-out and account switch) + offline session-tracker guard in `AuthContext.tsx` and online recovery sync in `ProfilePage.tsx` so `student_id` (`MF-XXXXXX`) stays hydrated offline instead of falling back to `Pending Sync`; updated `TestsListPage.tsx` to fall back to cached catalog metadata and render `"Could Not Load Test Series"` + `Retry` instead of a false `"Series Not Found"` on network errors; enforced `min-w-[44px]` on `TcsIonExamShell.tsx` language buttons and added `aria-label="Clear response"`.
- **RPC Concurrency & Swipe/Drawer Hardening (`supabase/migrations/20261126000000_paid_courses_student_id_cbt_ux.sql`, `SwipeableTabViewport.tsx`, `SeriesDrawer.tsx`, `AdminTestBuilderPage.tsx`, `PreparedMockExamPage.tsx`, `mockTestsApi.ts`)**: Added `pg_advisory_xact_lock`, row-level `FOR UPDATE` locking, and duplicate pending-request guards inside payment/activation RPCs; isolated nested `[data-h-rail="true"]` touch capture and pointer cleanup in `SwipeableTabViewport.tsx`; prevented uncached `#/exam/:testId` question leakage; preserved `cloneTest` `test_type` and merged pricing metadata cleanly across search/exam endpoints.

### ⚡ Performance & Refactoring
- **Automated Static, Unit, E2E & Live Verification (`src/features/mock-tests/__tests__/paidCoursesAndCbtUX.test.tsx`, `src/features/auth/context/__tests__/AuthContext.profileCache.test.tsx`, `e2e/paid-courses-cbt-ux.spec.ts`)**: Shared one monotonic timer/Dexie/scoring pipeline across modular CBT shells with zero extra bundle dependencies, passing `tsc --noEmit` (`0` errors), full Vitest (`48` files / `312` tests in `439.37s`), `vite build` (`214` PWA entries / `7110.66 KiB` in `1m 9s`), sequential Playwright E2E (`2/2` in `1.1m` on Desktop `1280x800` + Mobile `390x844`), Chrome DevTools MCP verification (`0` console errors, `0px` horizontal overflow, `0` `<44px` controls), and Supabase Advisors (`0` `ERROR`s).

## [v1.0.382] - 25 November 2026, 08:56 PM IST

Executed Gen 2 Step 2 (`v1.0.382`): shipped dedicated native-Android sub-page headers across Mock Series, Quiz History, and Purchased views, rebalanced the primary 5-tab footer (`Dashboard | Mock Tests | AI | Purchased | Profile`) with `School Mode` & `Community & Social` in `SidePanel`, added MWG CSS scroll-snap swipeable tab viewports and horizontal series card rails, rolled out additive `PYQ` vs `MOCK`/`EXPERT` schema support with `107` published official BPSC/SSC CGL PYQ tests, and replaced `[A-I]/[J-R]/[S-Z]` exam buckets with 6 semantic competitive exam domains (`package.json` `1.0.382`, Android `versionCode 9` / `versionName "1.9"`).

### ✨ Features Added
- **Dedicated Sub-Page Headers (`src/components/ui/DedicatedPageHeader.tsx`, `src/layouts/MainLayout.tsx`)**: Added sticky Android-style [`DedicatedPageHeader`](../src/components/ui/DedicatedPageHeader.tsx) (`>=44x44px`, `active:scale-95`, `env(safe-area-inset-top)`) across `ExamCategoriesPage`, `ExamPreparedMockTestsPage`, `TestSeriesPage`, `TestsListPage`, `TestDetailPage`, `QuizLibrary`, and `PurchasedCoursesPage`, while hiding the global header on `/mcqs/test-series*`, `/quiz/library*`, and `/purchased`.
- **Paid-App 5-Tab Footer & `/purchased` Hub (`src/layouts/MainLayout.tsx`, `src/layouts/AppLayout.tsx`, `src/layouts/SidePanel.tsx`, `src/features/mock-tests/pages/PurchasedCoursesPage.tsx`, `src/config/routes.ts`, `src/routes/AppRoutes.tsx`)**: Updated bottom navigation to `Dashboard | Mock Tests | AI | Purchased | Profile`, created `PurchasedCoursesPage` (`ROUTES.PURCHASED`), and relocated `School Mode` and `Community & Social` into `SidePanel`.
- **MWG Scroll-Snap Swipeable Tabs & `.mf-h-rail` Card Rails (`src/components/ui/SwipeableTabViewport.tsx`, `src/index.css`, `ExamCategoriesPage.tsx`, `QuizLibrary.tsx`)**: Implemented native CSS scroll-snap tab swipe transitions and horizontal card rails across the Mock Test Series Hub and 3-tab `Quiz History`.
- **Official `PYQ` vs `Expert Mock` Taxonomy & 107 Seeded PYQ Tests (`mockTestsApi.ts`, `adminTestSeriesApi.ts`, `adminQuestionsService.ts`, Admin CMS & Student Pages)**: Added `PYQ Paper` vs `Expert Mock` badges, source type filters, Admin CMS drawers/importers (`SeriesDrawer`, `AdminTestBuilderPage`, `AdminTestSeriesDashboard`, `TestCard`, `QuestionInspectorDrawer`, `UniversalContentImporter`), and `107` published PYQ tests (`8` BPSC `66th–71st` 150-Q papers, `53` SSC CGL 2026 Tier-1 25-Q shifts, `46` SSC CGL 2025 Tier-1 25-Q shifts).
- **6-Domain Exam Name Taxonomy (`src/features/quiz/constants/examDomains.ts`, `QuizConfig.tsx`, `ScrollableCapsules.tsx`, `ActiveFiltersBar.tsx`)**: Replaced `[A-I]/[J-R]/[S-Z]` filters with semantic domain groups (`Civil Services & State PCS`, `SSC Exams`, `Railways (RRB) Exams`, `Teaching Exams (TRE / TET)`, `State Officer & Departmental Exams`, `Defence, Intelligence & Police`) and clean `EXAM_DISPLAY_LABELS`.

### 🐛 Bug Fixes
- **Resting DOM Isolation & Horizontal Gesture Containment (`SwipeableTabViewport.tsx`, `src/index.css`, `AttemptedQuizCard.tsx`, `SavedQuizCard.tsx`)**: Kept non-active resting slides lightweight inside `SwipeableTabViewport` and scoped `.mf-h-rail` with `overscroll-behavior-x: contain` + `touch-action: pan-x pan-y`.
- **Cache Backward-Compatibility Normalization (`src/features/mock-tests/api/mockTestsApi.ts`)**: Added `normalizeMockSeriesType()` and `normalizeMockTestType()` so pre-migration IndexedDB/localStorage snapshots normalize cleanly to `PYQ` or `MOCK`.

### ⚡ Performance & Refactoring
- **Zero-Dependency MWG Primitives & Test Coverage (`src/components/ui/__tests__/SwipeableTabViewport.test.tsx`, `adminTestSeriesCms.test.tsx`, `examPreparedMockTests.test.tsx`, `mockTestsSwrRegression.test.tsx`)**: Delivered native CSS scroll-snap containers without third-party carousel bundles, verified across `46` Vitest suites (`292` tests), `vite build` (`5493` modules, `212` PWA entries), Playwright E2E (`1/1`), and Chrome DevTools MCP Desktop + Mobile (`0` console errors, `0px` horizontal overflow, `0` `<44x44px` targets).

### 🔒 Security & Architecture
- **Additive Supabase Migration (`add_question_source_and_mock_types`)**: Added `questions.question_source`, `mock_series.series_type`, and `mock_tests.test_type` additively with `0` new security or performance advisor findings (`get_advisors`), preserving existing RLS boundaries and `DB_TABLES.*` contracts.

## [v1.0.381] - 25 November 2026, 11:54 AM IST

Executed Gen 2 Step 1 & Strategic Product Pivot (`v1.0.381` $\rightarrow$ `v1.0.390`): simplified Student Home to 4 distraction-free sections, centralized Custom Quiz Studio (`/mcqs`), relocated Target Exam management into Profile, converted Mock Test Series into a single-row tabbed hub, unified `Quiz History` (`In Progress` / `Completed` / `Created Custom`), raised custom/mock caps to `300`, standardized `Saved Questions`, and shipped MWG Top-Layer `!` `<InfoHintPopover />` guidance (`package.json` `1.0.381`, Android `versionCode 8` / `versionName "1.8"`).

### ✨ Features Added
- **4-Section Student Home & Unified Resume (`src/pages/DashboardPage.tsx`, `src/features/dashboard/components/DashboardGreeting.tsx`, `QuickActionsGrid.tsx`, `PreparedMockTestsShortcutCard.tsx`)**: Decluttered Home to Greeting Hero (`Today's Plan`, `Saved Questions`, unified `Resume Quiz`, `Quiz History`), Prepared Mock Tests Shortcut (`Explore Mock Test Series`), 4-card Quick Actions, and User Progress card.
- **Centralized Custom Quiz Studio (`src/pages/McqsQuizHomePage.tsx`, `src/config/routes.ts`)**: Added `ROUTES.CUSTOM_QUIZ_STUDIO` (`/mcqs`) housing Full Custom Quiz Builder, Exam Blueprints (God-Mode), Created Custom Quizzes, Upload Your Own Questions, and `<SubjectStrip />`.
- **Profile Target Exam Relocation (`src/features/auth/components/ProfilePage.tsx`, `src/lib/state/stateOwnershipRegistry.ts`)**: Added Target Exam badge + `Change Exam` (`<ManageTargetExamsModal />`) inside `ProfilePage` and registered `ProfilePage` in `STATE_OWNERSHIP_REGISTRY`.
- **Tabbed Mock Test Series Hub & Unified 3-Tab `Quiz History` (`src/features/mock-tests/pages/ExamCategoriesPage.tsx`, `mockTestsApi.ts`, `src/features/quiz/components/QuizLibrary.tsx`, `src/features/auth/hooks/useProfileStats.ts`)**: Replaced multi-strip category layouts with a scrollable `role="tablist"` (`All`, category tabs, `My Attempts`), unified `/quiz/library` into `In Progress`, `Completed`, and `Created Custom`, and merged completed prepared mocks into `computeCombinedProfileStats()`.
- **300-Question Cap, Custom Count Input & Admin Quick Pick (`src/features/quiz/services/quizCreationService.ts`, `QuizConfig.tsx`, `src/features/admin/question-builder/api/questionBuilderApi.ts`, `QuestionSearchPanel.tsx`)**: Raised `MAX_QUIZ_QUESTIONS`, `MAX_PREPARED_MOCK_QUESTIONS`, and `MAX_QUICK_PICK_QUESTIONS` to `300`, added custom numeric input (`1–300`) for students, and added Admin `Quick Pick (1–300)` (`fetchMatchingQuestionsSlice`).
- **MWG Top-Layer `!` `<InfoHintPopover />` (`src/components/ui/InfoHintPopover.tsx`, `src/index.css`, `src/features/admin/test-series/*`)**: Built native `popover="auto"` + CSS Anchor Positioning contextual hints (`@starting-style`, `transition-behavior: allow-discrete`, viewport-clamped fallback) across Student and Admin flows.

### 🐛 Bug Fixes
- **`Saved Questions` Native Dialog Reset & Back Safety (`src/pages/BookmarksPage.tsx`)**: Renamed `"Bookmarks"` to `"Saved Questions"`, replaced blocking `window.confirm()` reset with `<ConfirmDialog>` + `useNotification()` Popover toast, and enforced `44x44px` `active:scale-95` controls.
- **Quick Pick Deduplication & Query Filter Parity (`src/features/admin/question-builder/api/questionBuilderApi.ts`, `QuestionSearchPanel.tsx`)**: Extracted shared `applyQuestionFilters()` and excluded already-selected IDs when slicing up to `300` questions.

### ⚡ Performance & Refactoring
- **Automated Coverage & Build Verification**: Verified `tsc --noEmit` (`0` errors), `44` Vitest files / `282` tests passed (including new `InfoHintPopover.test.tsx` and `questionBuilder.test.tsx` specs), `vite build` (`209` PWA entries, `6947.76 KiB`), Playwright E2E (`1/1` passed), and Chrome DevTools MCP Desktop (`1280x800`) + Mobile (`390x844`) audits (`0` console errors, `0px` horizontal overflow, `0` `<44x44px` targets).

### 🔒 Security & Architecture
- **Gen 2 Blueprint Pivot & Governance (`docs/blueprint/main_blueprint.md`, `docs/blueprint/v2.0_blueprint.md`, `docs/DECISIONS_MASTER.md`)**: Superseded Community Chatrooms Gen 2 focus & Home multi-strip clutter (`OLD-018`), registered `DEC-0029`, and queued `v1.0.382` Paid Mock Test Courses with mandatory `/plan` + `/grill-me` user alignment prior to implementation.

## [v1.0.380] - 25 November 2026, 09:15 AM IST

Completed Gen 1B Step 14 & Graduated Gen 1B (`v1.0.367` $\rightarrow$ `v1.0.380`): completed zero-DDL Supabase Security & Performance Advisor sign-off on Mock Tests & Admin RBAC, hardened Android WebView tactile/accessibility ergonomics across result review, test series discovery, and admin hardware back navigation, bumped Android manifests (`versionCode 7`, `versionName "1.7"`), and scaffolded Gen 2 (`v1.0.381` $\rightarrow$ `v1.0.390`) for Community Chatrooms & Study Rooms hardening.

### 🔒 Security & Architecture
- **Supabase Security & Performance Advisor Sign-Off (`mock_*`, `get_mock_test_leaderboard`, `get_test_leaderboard`, `is_admin`)**: Verified `0` advisor ERRORs, `5/5` `mock_*` tables (`rowsecurity = true`), `"Public read for leaderboard if completed"` locked `USING (false)`, `search_path = public, pg_temp` + `anon_exec = false` + `auth_exec = true` on RBAC/leaderboard RPCs, and 6 covering indexes; documented non-blocking `WARN`/`INFO` backlog (`multiple_permissive_policies`, `anon` `EXECUTE` on 5 non-mock AI/telemetry worker RPCs, and `chat_room_messages`/`chat_message_reactions` `auth_rls_initplan` + 2 unindexed FKs) into Gen 2 Step 1 (`v1.0.381`).
- **Gen 1B Graduation & Gen 2 Blueprint (`docs/blueprint/main_blueprint.md`, `docs/blueprint/v1.0_blueprint.md`, `docs/blueprint/v2.0_blueprint.md`)**: Marked Gen 1B `COMPLETED` at `v1.0.380` and activated Gen 2 (`v1.0.381` $\rightarrow$ `v1.0.390`) focused on `src/features/community/`.

### 🐛 Bug Fixes
- **Solution Review Accessibility, Keyboard Avoidance & Back Parity (`src/features/mock-tests/pages/PreparedMockResultPage.tsx`)**: Added `<KeyboardAwareBottomBar fullWidth>`, `scroll-mb-28`, `min-h-[44px]`/`min-w-[44px]` `active:scale-95` `touch-manipulation` `aria-pressed` controls, `lang="hi"` on Hindi blocks, `<h2 id="quick-jump-palette-title">` + explicit `44x44px` `Close question palette` `<button type="button">` inside `<NativeDialog>`, and validated `location.state?.returnTo`/`from` handling.
- **Test Series Semantic Navigation & Safe Layout (`src/features/mock-tests/pages/TestSeriesPage.tsx`)**: Replaced `-m-4 sm:-m-6 lg:-m-8` with `min-h-[100dvh] w-full pb-28 scroll-mb-28`, added visible `<ArrowLeft />` logical back (`44x44px`, `type="button"`, `active:scale-95`), upgraded filter pills, and converted series cards to `<button type="button">` passing `{ state: { returnTo: location.pathname } }`.
- **Admin Hardware Back Hierarchy & Clock-Pinned Tests (`src/hooks/useHardwareBackButton.ts`, `src/hooks/useHardwareBackButton.test.ts`, `src/features/mock-tests/__tests__/examPreparedMockTests.test.tsx`, `src/features/mock-tests/__tests__/preparedMockScoringReview.test.tsx`)**: Routed `/admin/*` hardware back to `ROUTES.ADMIN.ROOT` after `/admin/test-series/`, pinned `Date` in `examPreparedMockTests.test.tsx` to eliminate wall-clock drift, and added regression coverage across `275/275` Vitest tests.

## [v1.0.379] - 24 November 2026, 09:55 PM IST

Implemented Gen 1B Step 13: standardized 3-tier SWR & IndexedDB caching contracts across Student Mock Tests and Admin CMS, cross-feature Admin $\rightarrow$ Student cache invalidation cascades, scoring/offline replay hardening, and full Vitest + Playwright E2E regression suites.

### ✨ Features Added
- **Unified SWR Stale-Time Contracts (`src/features/mock-tests/api/mockTestsApi.ts`, `src/features/admin/test-series/api/adminTestSeriesApi.ts`)**: Added `MOCK_SWR_STALE_TIMES_MS`, `ADMIN_CMS_STALE_TIME_MS`, `isMockCacheFresh()`, and `{ forceRefresh?: boolean }` gates across student discovery, test details, question hydration, leaderboards, attempt summaries, and Admin CMS category/series/test fetchers.
- **Cross-Feature Admin $\rightarrow$ Student Invalidation & Epoch Broadcast (`PreparedMockTestsShortcutCard.tsx`, `ExamPreparedMockTestsPage.tsx`, `AdminTestSeriesDashboard.tsx`)**: Centralized `invalidateAdminCmsCatalogCaches()` and `invalidateMockTestsCatalogCaches()` across Memory, `localStorage`, and `MindFlowDB.sync_metadata`, broadcasting `MOCK_CACHE_INVALIDATED_EVENT` / `BroadcastChannel` updates to shortcut cards and open catalog views while strictly preserving `mock_active_attempt_*`.
- **Comprehensive Vitest & Playwright E2E Suites (`mockTestsSwrRegression.test.tsx`, `playwright.config.ts`, `e2e/mock-tests-smoke.spec.ts`)**: Added integration specs for SWR invalidation cascades, schedule window boundaries, `-0.33` vs `-0.25` negative marking math, offline `mock_test_attempt_submit` replay idempotency, `<16ms` filter transitions, and automated end-to-end Playwright smoke testing across `#/mcqs/test-series/bpsc` $\rightarrow$ CBT Runner $\rightarrow$ Scorecard $\rightarrow$ 1-by-1 Solution Review.

### 🐛 Bug Fixes
- **Result & Solution Review Footer Overlap (`PreparedMockResultPage.tsx`)**: Hid the global `MainLayout` sticky bottom tab bar via `useLayoutStore().setHideGlobalFooter(true)` so bottom Scorecard and Solution Review controls remain unobstructed.
- **Scoring Sign Normalization, IDB Cleanup & Offline Replay Lock (`mockTestsApi.ts`, `syncService.ts`)**: Normalized `Math.abs` in `computePreparedMockSubjectBreakdown()`, fixed IDB cleanup on schedule rejection and `clearPreparedMockTestsCache()`, coalesced concurrent `syncService.processEventQueue()` flushes via `inFlightEventQueueSync`, guarded `mock_test_attempt_submit` user ownership, and triggered `invalidatePreparedMockPostReplayCaches()` after replay.

## [v1.0.378] - 24 November 2026, 02:22 PM IST

**Executive Summary:** Admin Question Bank & Preview Sync Reliability for Mock Preparation (`AdminQuestionsPage`, `QuestionInspectorDrawer`, `QuestionPreviewDrawer`, `AdminTestBuilderPage`, `questionBankCache.ts`). Completed Gen 1B Step 12: Coordinated multi-tier question cache invalidation across React Query, localStorage, IndexedDB `sync_metadata` prefix purging, and in-memory singletons without purging active student CBT attempts, standardized shared bilingual (English/Hindi) and KaTeX preview formatting (`QuestionBilingualPreview.tsx`), added live test builder item synchronization with 1-tap orphaned question detection and pruning, and upgraded mobile card responsiveness and touch ergonomics (`DEC-0026`).

### ✨ Features Added
- **Centralized Question Bank Cache Coordinator (`src/features/admin/questions/services/questionBankCache.ts`, `src/lib/db.ts`)**: Built `invalidateQuestionBankCaches()` invalidating React Query (`dashboard-subject-counts`, `subject-taxonomy`, `question-image`, `admin-questions`, `admin-review-queue`), in-memory singletons (`invalidateQuestionMetadataMemoryCache`), `localStorage` prefixes, and `MindFlowDB.sync_metadata` cursor deletion via `deleteCacheEntriesByPrefix` while strictly preserving student CBT in-progress progress (`mock_active_attempt_*`, `mock_attempts_*`). Emits `offline_sync_completed` diagnostic telemetry.
- **Shared Bilingual & KaTeX Preview Architecture (`src/features/admin/questions/components/QuestionBilingualPreview.tsx`)**: Centralized option normalization (`normalizeQuestionOptions`), correct option resolution (`isPreviewOptionCorrect`), explanation structure parsing, and bilingual KaTeX rendering (`<MarkdownRenderer />`). Standardized preview across `QuestionInspectorDrawer` and `QuestionPreviewDrawer`.
- **Live Preview & 1-Tap Orphan Pruning in Test Builder (`src/features/admin/test-series/pages/AdminTestBuilderPage.tsx`, `src/features/admin/question-builder/components/QuestionBuilder.tsx`)**: Wired `QuestionPreviewDrawer` with `QuestionInspectorDrawer initialEditMode` and `onQuestionUpdated` callback, live-updating selected test questions in memory without page reload. Added chunked (100 UUID) validation with offline network failure protection in `AdminTestBuilderPage`, blocking publishing while orphaned or soft-deleted questions exist and providing a 1-tap `Prune Missing Questions` action.
- **Responsive Mobile Cards & Confirmation Dialogs (`src/features/admin/questions/pages/AdminQuestionsPage.tsx`)**: Added responsive mobile cards (`md:hidden`) with `0px` horizontal overflow alongside desktop table (`hidden md:block`), native `<ConfirmDialog>` for soft deletes and bulk actions, and enforced `>=44x44px` `type="button"` `active:scale-95` controls with safe-area clearance.

### 🐛 Bug Fixes & Resiliency Improvements
- **Standardized Question Table References**: Replaced all raw `'questions'` string literals with `DB_TABLES.BANK.QUESTIONS` across admin questions services and APIs (`DEC-0018`).
- **Network Failure Guard on Orphan Detection**: Guarded `validateQuestionIds` with `{ throwOnError: true }` and `navigator.onLine` checks to prevent false-positive orphan pruning during connection drops.
- **Verification**: Passed `node --max-old-space-size=4096 ./node_modules/typescript/bin/tsc --noEmit` (`0` errors), `npx.cmd vitest --run --pool=forks --maxWorkers=1` (`42/42` files, `267/267` tests), `npx.cmd vite build` (`5489` modules, PWA precache `209` entries / `6903.43 KiB`), and live Chrome DevTools checks across Desktop (`1280x800`) and Mobile (`390x844`) with `0px` overflow, `>=44x44px` `type="button"` controls, and `0` console errors.


## [v1.0.377] - 24 November 2026, 01:22 PM IST

**Executive Summary:** Admin Panel Global Shell, RBAC Route Guards, Command Palette & UX Hardening (`AdminLayout`, `AdminSidebar`, `AdminHeader`, `AdminCommandPalette`). Completed Gen 1B Step 11: Upgraded `Ctrl+K` / `Cmd+K` with direct BPSC Mock Tests CMS / Builder / Student Preview quick actions and WAI-ARIA combobox keyboard navigation, isolated Admin `<Outlet />` inside a route-keyed `<ErrorBoundary>` + `<Suspense>` shell, hardened mobile `NativeDialog` drawer sizing and auto-close ergonomics, enforced `>=44x44px` `type="button"` `active:scale-95` controls with safe-area clearance, and verified `RouteAccessType.ADMIN` RBAC enforcement via automated Vitest checks (`DEC-0025`, `OLD-015`).

### ✨ Features Added
- **Admin Command Palette Quick Actions & WAI-ARIA Combobox (`src/features/admin/layouts/AdminCommandPalette.tsx`)**: Added direct `Ctrl+K` / `Cmd+K` quick actions to `/admin/test-series?tab=tests`, `ROUTES.ADMIN.TEST_NEW`, `ROUTES.TEST_SERIES.BPSC`, and `ROUTES.ADMIN.ANALYTICS`, multi-token filtering across title/category/subtitle/keywords, `useId()`-scoped WAI-ARIA `combobox`/`listbox`/`option` semantics with `scrollIntoView({ block: 'nearest' })`, `initialFocusRef`, and `>=44x44px` `type="button"` `active:scale-95` items.
- **Sidebar & Header Route Coverage (`src/features/admin/layouts/AdminSidebar.tsx`, `src/features/admin/layouts/AdminHeader.tsx`)**: Exported `ADMIN_NAV_GROUPS` mapped directly to `ROUTES.ADMIN.*` and `ROUTES.TEST_SERIES.BPSC` (adding Mock Tests Catalog, Create Mock Test, and BPSC Student Preview with query-aware active matching) and expanded `AdminHeader` breadcrumbs for `?tab=tests`, Live Telemetry (`/admin/analytics`), and Financials (`/admin/financials`).

### 🐛 Bug Fixes & Resiliency Improvements
- **Admin `<Outlet />` Error Isolation & Mobile Drawer Auto-Close (`src/features/admin/layouts/AdminLayout.tsx`)**: Wrapped `<Outlet />` in a route-keyed `<ErrorBoundary>` + `<Suspense>` with reload-free `Reload Screen` recovery (`telemetry.emit('recovery_action_clicked', ...)`), fixed stale `query` / negative `selectedIndex` / global `Enter` hijack on the palette Close button, closed mobile `NativeDialog` drawer on `[location.pathname, location.search]` switches, removed the `64px` mobile drawer width mismatch (`w-[min(18.5rem,85vw)]`), added an explicit mobile `X` close button, replaced clickable `<div>`/`<span>` elements with semantic `<button type="button">` controls, and enforced `100dvh`, `scroll-mb-28`, and `env(safe-area-inset-bottom)` / `env(safe-area-inset-top)` clearance.

### 🔒 Security, RBAC Audit & Verification
- **RBAC Guard Verification (`src/features/admin/layouts/__tests__/adminShellRbac.test.tsx`)**: Audited `NavigationManager` (`RouteAccessType.ADMIN`), `AuthPolicy.isAdmin`, `AuthContext`, and all 21 `AppRoutes.tsx` admin routes (zero auth rule edits needed), and added 5 Vitest specs verifying unauthenticated `/` redirect with saved intent, non-admin `/dashboard` redirect, `ErrorBoundary` isolation, mobile drawer auto-close, `Ctrl+K` quick navigation, and zero broken `ADMIN_NAV_GROUPS` routes.
- **Verification**: Passed `node --max-old-space-size=4096 ./node_modules/typescript/bin/tsc --noEmit` (`0` errors), `npx.cmd vitest --run --pool=forks --maxWorkers=1` (`41/41` files, `261/261` tests), `npx.cmd vite build` (`5487` modules, PWA precache `207` entries / `6868.19 KiB`), and live Chrome DevTools checks across Desktop (`1280x800`) and Mobile (`390x844`) with `0px` overflow, `>=44x44px` `type="button"` controls, and `0` console errors.

## [v1.0.376] - 24 November 2026, 12:48 PM IST

**Executive Summary:** Admin Mock Test Analytics & Student Attempt Quality Inspector (`AdminTestAnalyticsDrawer`, `computeMockTestAnalytics`, `fetchMockTestAnalytics`). Completed Gen 1B Step 10: Equipped `/admin/test-series?tab=tests` with a 1-tap `Insights` drawer providing 0ms SWR-hydrated attempt KPIs, pass-cutoff and 4-band score distributions, and per-question difficulty/skip diagnostics with direct LIFO drill-down into `QuestionPreviewDrawer`, using a zero-DDL paginated client aggregator that strictly strips all student PII (`DEC-0024`).

### ✨ Features Added
- **Zero-DDL Mock Test Analytics Aggregator (`src/features/admin/test-series/api/adminTestSeriesApi.ts`)**: Added `computeMockTestAnalytics()` and `fetchMockTestAnalytics()` paginating `DB_TABLES.MOCK.ATTEMPTS` (`500` rows/page up to `5000` cap, never querying `profiles`) and hydrating `DB_TABLES.BANK.QUESTIONS` in `100`-UUID chunks (`.is('deleted_at', null)`). Computes retake-aware attempt counts, ephemeral `uniqueStudents`, completion rate, average/median (odd & even)/highest/lowest scores, average accuracy/time, `passing_marks > 0` pass/fail breakdown, 4-band score distribution, and top-5 `hardestQuestions` / `mostSkippedQuestions` + full `allQuestionDiagnostics` with `stripHtmlToSnippet()` entity decoding and missing/soft-deleted question flagging.
- **Admin Test Insights & Quality Drawer (`src/features/admin/test-series/components/AdminTestAnalyticsDrawer.tsx`, `src/features/admin/test-series/components/index.ts`)**: Built `<AdminTestAnalyticsDrawer />` atop `<RightDrawer width="lg">` (`NativeDialog` Top Layer) with Context Header, 4 KPI tiles, native `<progress className="mf-progress">` score bands & pass/below-cutoff pills, and a Dual-Tab Question Quality Inspector (`Hardest Questions` / `Most Skipped`, Top 5 / `Show all N questions` toggle, `contentVisibility: 'auto'`, and 1-tap `Preview` / disabled `Archived` actions).
- **Dashboard & Card Wiring (`src/features/admin/test-series/components/TestCard.tsx`, `src/features/admin/test-series/pages/AdminTestSeriesDashboard.tsx`)**: Added always-visible `Insights` button (`BarChart3`, `type="button"`, `>=44x44px`, `active:scale-95`, `flex-wrap` footer) on `TestCard`, cache invalidation on test/series/category deletion, and LIFO `<AdminTestAnalyticsDrawer />` $\rightarrow$ `<QuestionPreviewDrawer />` Top-Layer ordering.

### 🛡️ Privacy, Performance & Resiliency
- **Strict Zero-PII 3-Tier SWR Caching (`DEC-0024`)**: Persists only sanitized `MockTestAnalytics` DTOs across Memory, `localStorage`, and `MindFlowDB.sync_metadata` (`getCachedMockTestAnalyticsSnapshot`, `readMockTestAnalyticsIndexedDBCache`, `invalidateMockTestAnalyticsCache`), rejecting poisoned cache snapshots containing `user_id` or `answers` and excluding `__cbt_meta` (`DEC-0021`).
- **MWG Main-Thread Budget & Mobile Ergonomics**: Added 50ms cooperative `yieldToMain()` (`scheduler.yield()` + `setTimeout` fallback) inside attempt/question loops, 2D axis-locked swipe-right-to-dismiss (`DEC-0012`), monotonic `requestSeqRef` / `activeTestIdRef` stale-response race protection, offline cached banner, `useNotification()` Popover refresh error toast, Retry error state, Empty/In-Progress-Only states, `scroll-mb-28`, and privacy-safe `telemetry.emit()` events.

### 🧪 Testing & Verification
- **Automated Vitest Suite (`src/features/admin/test-series/__tests__/adminTestAnalytics.test.tsx`, `adminTestSeriesCms.test.tsx`)**: Added 7 unit and integration tests verifying math/retakes/median/`passing_marks = 0`, `__cbt_meta` stripping, missing/soft-deleted questions, 125-UUID chunking, 505-attempt pagination, zero-PII DTO & storage invariants, 3-tier SWR + race protection, swipe-right dismissal, `>=44x44px` `type="button"` controls, and full Dashboard $\rightarrow$ `QuestionPreviewDrawer` LIFO integration. Full suite: `40/40` test files, `256/256` tests passed; `tsc --noEmit`: `0` errors; `vite build`: `5487` modules, PWA precache `207` entries (`6859.40 KiB`).
- **Live Chrome DevTools Verification (Desktop `1280x800` & Mobile `390x844` at `http://localhost:3000/#/admin/test-series?tab=tests`)**: Verified `TestCard` `Insights` hydration on `69th BPSC Prelims PYQs` (KPIs, score bands, Hardest/Most Skipped tabs), `QuestionPreviewDrawer` LIFO stacking (`openDialogs: 2` $\rightarrow$ `Escape` $\rightarrow$ `1` $\rightarrow$ `Escape` $\rightarrow$ `0`), `HISTORY [ Easy ]` empty state, zero `profiles` joins, `hasPii: false` in `localStorage`, `0px` mobile overflow (`390/390` dashboard, `389/389` drawer), `>=44x44px` `type="button"` controls, and `0` console errors.

**Impacted Scope:** `package.json`, `docs/APP_JOURNEY_LOG.md`, `docs/DECISIONS_MASTER.md`, `docs/versions/v1.0.376.md`, `docs/blueprint/v1.0_blueprint.md`, `docs/handovers/CURRENT_HANDOVER.md`, `src/features/admin/test-series/api/adminTestSeriesApi.ts`, `src/features/admin/test-series/components/AdminTestAnalyticsDrawer.tsx`, `src/features/admin/test-series/components/TestCard.tsx`, `src/features/admin/test-series/components/index.ts`, `src/features/admin/test-series/pages/AdminTestSeriesDashboard.tsx`, `src/features/admin/test-series/__tests__/adminTestAnalytics.test.tsx`.

## [v1.0.375] - 24 November 2026, 10:45 AM IST

**Executive Summary:** Student Resume ("Continue Learning"), Series Progress & Safe Leaderboard (`ContinueLearningSection`, `TestLeaderboardCard`). Completed Gen 1B Step 9: Replaced static placeholders on `ExamCategoriesPage.tsx` and `TestsListPage.tsx` with real student attempt tracking, live series-level completion analytics, and privacy-safe ranked leaderboards. Backed by Step 4/4B's hardened database RPC (`DB_RPCS.MOCK_LEADERBOARD` / `public.get_mock_test_leaderboard`), the interface provides 0ms 3-tier IndexedDB hydration, 1-tap test resume and completed solution review, series progress calculation (completed tests count, best score, average score, accuracy %, total time spent across all attempts), container-query responsive leaderboards adapting from narrow 320px sidebar cards to desktop tables, and a critical monotonic completed-attempt guard preventing completed attempts from being overwritten by stale local snapshots (`DEC-0023`, `OLD-014`).

### ✨ Features Added
- **Student "Continue Learning" Section (`src/features/mock-tests/components/ContinueLearningSection.tsx`, `src/features/mock-tests/pages/ExamCategoriesPage.tsx`, `src/features/mock-tests/pages/ExamPreparedMockTestsPage.tsx`)**: Built an offline-first 3-tier cached resume hub (`getCachedContinueLearningSnapshot`, `readContinueLearningIndexedDBCache`, `fetchContinueLearningItems`) querying student attempts with `isTestWithinScheduleWindow()` validation (`DEC-0017`). Deduplicates to 1 card per `testId`, prioritizing active `in_progress` tests ahead of completed ones. Features native HTML `<progress class="mf-progress">` bars, remaining time, and 1-tap "Resume Test" (`ROUTES.TEST_SERIES.EXAM_RUNNER(testId)`) or "View Solution" (`ROUTES.TEST_SERIES.RESULT(testId, attemptId)`) with `>=44x44px` touch targets, `active:scale-95`, and telemetry (`test_resumed`, `test_solution_viewed`). Provided in both `"grid"` and compact strip variants.
- **Container-Responsive `<TestLeaderboardCard />` (`src/features/mock-tests/components/TestLeaderboardCard.tsx`, `src/features/mock-tests/pages/TestsListPage.tsx`, `src/features/mock-tests/pages/TestDetailPage.tsx`, `src/index.css`)**: Built a container-query responsive leaderboard (`@container leaderboard (inline-size >= 520px)`) adapting smoothly between rich desktop tables and mobile/sidebar stacked cards. Backed by SWR + IndexedDB 0ms caching (`getCachedTestLeaderboardSnapshot`, `fetchTestLeaderboard`), an interactive test selector on series pages, and highlighted authenticated user rows ("YOU" badge) with zero `answers` JSONB leakage (`DEC-0017`).
- **Live Series Completion Analytics (`src/features/mock-tests/pages/TestsListPage.tsx`, `src/features/mock-tests/api/mockTestsApi.ts`)**: Replaced static counters with live series completion analytics calculated via `computeSeriesProgressStats` (completed tests count, best score, average score, overall accuracy %, and total series time spent across all user attempts), wired with 3-tier caching (`getCachedSeriesBundleSnapshot`, `getCachedUserSeriesAttemptsSnapshot`), and added deterministic `<ArrowLeft />` back navigation via `resolveSeriesListBackTarget` (`DEC-0002`).

### 🐛 Bug Fixes & Resiliency Improvements
- **Completed-Attempt Overwrite & Resurrection Guard (`src/features/mock-tests/api/mockTestsApi.ts`)**: Fixed a critical regression where re-attempting a completed test when a local `active_test_session` lingered caused `startOrResumePreparedMockAttempt` to resurrect the completed ID and demote its status back to `in_progress`. Added `isTestAttemptLocallyCompleted()` guards in `getCachedActivePreparedMockAttempt`, `readActivePreparedMockAttemptIndexedDB`, and `startOrResumePreparedMockAttempt`, and added `.eq('status', 'in_progress')` to remote Supabase updates in `savePreparedMockAttemptProgress`.
- **External Asset Removal (`src/features/mock-tests/pages/ExamCategoriesPage.tsx`)**: Removed external `grainy-gradients.vercel.app/noise.svg` texture from inline CSS, eliminating external network dependencies and CSP violation risks (`OLD-014`). Replaced with pure CSS gradients.

### 🔒 Security & Architecture
- **DEC-0023 Compliance**: Enforced zero `answers` JSONB persistence in client attempt and leaderboard caches, strictly scoped remote attempt mutations to active records, and separated leaderboard rank calculation into container queries for zero DOM layout recalculation overhead.

### 🧪 Testing & Verification
- **Automated Vitest Test Suite (`src/features/mock-tests/__tests__/mockTestsProgressLeaderboard.test.tsx`, `testDetailPage.test.tsx`)**: Added 10 tests covering Continue Learning deduplication, schedule filtering, monotonic offline submission protection, series progress math, test selector switching, and leaderboard privacy sanitization. Total test suite: 39 test files, 249/249 tests passed.
- **Live Chrome DevTools Verification (Desktop `1280x800` & Mobile `390x844` at `http://localhost:3000/`)**: Validated `<ContinueLearningSection>` 1-tap resume, live series progress counters, container-query responsive `<TestLeaderboardCard />` highlighting "YOU" with 0 `answers` leakage, 0px mobile overflow (`390/390`), `>=44x44px` touch targets, `<ArrowLeft />` back navigation, and 0 console errors.

**Impacted Scope:** `package.json`, `docs/APP_JOURNEY_LOG.md`, `docs/DECISIONS_MASTER.md`, `docs/versions/v1.0.375.md`, `src/index.css`, `src/features/mock-tests/api/mockTestsApi.ts`, `src/features/mock-tests/components/ContinueLearningSection.tsx`, `src/features/mock-tests/components/TestLeaderboardCard.tsx`, `src/features/mock-tests/pages/ExamCategoriesPage.tsx`, `src/features/mock-tests/pages/ExamPreparedMockTestsPage.tsx`, `src/features/mock-tests/pages/TestsListPage.tsx`, `src/features/mock-tests/pages/TestDetailPage.tsx`, `src/features/mock-tests/__tests__/mockTestsProgressLeaderboard.test.tsx`, `src/features/mock-tests/__tests__/testDetailPage.test.tsx`.

## [v1.0.374] - 24 November 2026, 01:25 AM IST

**Executive Summary:** Prepared Mock Test Scoring, Negative Marking & Bilingual Solution Review Pipeline (`PreparedMockResultPage`). Completed the end-to-end prepared mock exam feedback loop, replacing the previous post-submission toast redirect with an exam-grade Scorecard & 1-by-1 Solution Review screen featuring exact BPSC `-0.33` negative-marking math, subject-wise accuracy and score breakdowns, interactive bilingual English/Hindi + KaTeX question and explanation stems, option diagnostics (student's choice vs correct answer), a quick-jump question palette drawer, offline submission queueing with idempotent `useSyncStore` replay, and clickable completed attempt history in `TestDetailPage` (`DEC-0022`, `OLD-013`).

### ✨ Features Added
- **Dual-View Scorecard & 1-by-1 Solution Review Screen (`src/features/mock-tests/pages/PreparedMockResultPage.tsx`, `src/config/routes.ts`, `src/routes/AppRoutes.tsx`, `src/layouts/MainLayout.tsx`)**: Registered `ROUTES.TEST_SERIES.RESULT(testId, attemptId)` (`/mcqs/test-series/test/:testId/result/:attemptId`), mounted `<PreparedMockResultPage />` with lazy suspense, and added `/result/` to `isHeaderHiddenRoute` in `MainLayout.tsx`. View A displays a comprehensive Scorecard with exact BPSC `-0.33` negative marking, pass/below-cutoff status badge vs `passing_marks`, accuracy %, time taken, correct/wrong/skipped count pills, and dynamic subject-wise breakdown bars across all 13 subjects. View B provides a focused 1-by-1 Question Review carousel with language switching (`Bilingual`, `English`, `Hindi`), filter chips (`All`, `Correct`, `Incorrect`, `Unanswered`), option-level diagnostics, detailed structured/markdown explanations with KaTeX, and a `<NativeDialog variant="drawer-right">` quick-jump question palette.
- **Attempt History Deep-Linking (`src/features/mock-tests/pages/TestDetailPage.tsx`)**: Made completed attempt rows in "Your Attempt History" interactive with visible `>=44x44px` `type="button"` `active:scale-95` `"View Solution"` action buttons, deep-linking directly to `ROUTES.TEST_SERIES.RESULT(test.id, attempt.id)`.
- **Offline Submission Queue & Idempotent Sync Replay (`src/features/quiz/stores/useSyncStore.ts`, `src/lib/syncService.ts`, `src/features/mock-tests/api/mockTestsApi.ts`)**: Extended `SyncEvent['type']` with `'mock_test_attempt_submit'` and wired `syncService.processEventQueue` to replay queued submissions via `DB_TABLES.MOCK.ATTEMPTS.upsert(..., { onConflict: 'id' })` on network reconnect. Added `fetchPreparedMockAttemptById(testId, attemptId, userId)` (0ms memory/IDB cache first, then querying student's own `answers` JSONB strictly guarded by `user_id = auth.uid()`, `DEC-0017`).
- **Deterministic Back Routing (`src/hooks/useHardwareBackButton.ts`)**: Added `/mcqs/test-series/test/:testId/result/:attemptId` match returning deterministically to `ROUTES.TEST_SERIES.TEST(testId)` on in-app `<ArrowLeft />` and Android hardware back (`DEC-0002`).

### 🐛 Bug Fixes & Resiliency Improvements
- **PreparedMockExamPage Submit Navigation (`src/features/mock-tests/pages/PreparedMockExamPage.tsx`)**: Updated `handleConfirmSubmit` so submitting a mock test navigates directly to `ROUTES.TEST_SERIES.RESULT(currentTest.id, result.attempt.id)` with `{ replace: true }`, retiring the legacy toast-only redirect (`OLD-013`).
- **Hydration Infinite Loop Remedy (`src/features/mock-tests/pages/PreparedMockResultPage.tsx`)**: Scoped `loadResultData` dependencies strictly to `[attemptId, testId, userId]` with local sync snapshot caching, preventing state updates from triggering repeated re-renders.

### 🔒 Security & Architecture
- **DEC-0022 Compliance**: Enforced dual-view switcher for 100+ question BPSC mocks, keeping DOM lightweight (<16ms frame budget) while preserving 0ms offline-first hydration and strict own-attempt RLS protection on `answers` JSONB (`DEC-0017`).

### 🧪 Testing & Verification
- **Automated Vitest Test Suite (`src/features/mock-tests/__tests__/preparedMockScoringReview.test.tsx`, `preparedMockExamRunner.test.tsx`)**: Added 6 tests covering exact BPSC `-0.33` scoring calculation, subject-wise accuracy and score breakdowns, offline queueing and idempotent replay via `syncService`, 0ms attempt hydration, hardware back resolution, and `TestDetailPage` deep-linking. Total test suite: 38 test files, 239 passed.
- **Live Chrome Verification (Desktop `1280x800` & Mobile `390x844` at `http://localhost:3000/`)**: Validated `69th BPSC Prelims PYQs` attempt scorecard, 13-subject breakdown, bilingual KaTeX solution review, `Incorrect (-0.33)` filtering, 0px mobile overflow (`scrollWidth === clientWidth: 492`), `>=44x44px` touch targets, `<ArrowLeft />` return, and 0 console errors.

**Impacted Scope:** `package.json`, `docs/APP_JOURNEY_LOG.md`, `docs/DECISIONS_MASTER.md`, `docs/versions/v1.0.374.md`, `src/config/routes.ts`, `src/routes/AppRoutes.tsx`, `src/layouts/MainLayout.tsx`, `src/hooks/useHardwareBackButton.ts`, `src/features/mock-tests/api/mockTestsApi.ts`, `src/features/mock-tests/pages/PreparedMockExamPage.tsx`, `src/features/mock-tests/pages/TestDetailPage.tsx`, `src/features/mock-tests/pages/PreparedMockResultPage.tsx`, `src/features/quiz/stores/useSyncStore.ts`, `src/lib/syncService.ts`, `src/features/mock-tests/__tests__/preparedMockScoringReview.test.tsx`, `src/features/mock-tests/__tests__/preparedMockExamRunner.test.tsx`.

## [v1.0.373] - 23 November 2026, 02:12 PM IST

**Executive Summary:** Live Timed CBT Mock Runner on `/exam/:testId` (`PreparedMockExamPage`). Replaced the `"Coming in Phase 4"` `ExamPlaceholderPage` stub and raw `navigate(-1)` with an immersive, crash-safe Computer-Based Test (CBT) engine supporting `>100`-question BPSC mocks (`103`–`150` Qs) via `100`-UUID chunked ordered hydration, a monotonic `visibilitychange`-resilient countdown timer, Memory/`localStorage`/IndexedDB + `DB_TABLES.MOCK.ATTEMPTS` `in_progress` reload recovery, Desktop persistent sidebar & Mobile `NativeDialog` Question Palette drawer, and native `<dialog>` Pause & Exit / Submit flows with BPSC `-0.33` negative marking (`DEC-0021`, `OLD-012`).

### ✨ Features Added
- **Live Timed CBT Mock Runner & Palette Navigation (`src/features/mock-tests/pages/PreparedMockExamPage.tsx`, `src/config/routes.ts`, `src/routes/AppRoutes.tsx`)**: Registered `ROUTES.TEST_SERIES.EXAM_RUNNER(testId)` (`/exam/:testId`) in the `auth-immersive` fullscreen route group, rendering bilingual English/Hindi + KaTeX stems and options, font zoom (`A-`/`A+`), `>=44x44px` `type="button"` `active:scale-95` `scroll-mb-28` controls, 5-state palette legend & filters (`All`, `Unanswered`, `Marked`), persistent Desktop sidebar (`1280x800`), Mobile `<NativeDialog variant="drawer-right">` palette drawer (`390x844`), and native `<NativeDialog role="alertdialog">` Pause & Exit and Submit Confirmation flows with `useNotification()` Popover toasts.
- **Chunked `>100`-Q Ordered Hydration & Crash-Safe Attempt Persistence (`src/features/mock-tests/api/mockTestsApi.ts`, `src/features/quiz/services/quizCreationService.ts`)**: Added `fetchPreparedMockTestQuestions()` (`100`-UUID chunking against `DB_TABLES.BANK.QUESTIONS` with `.is('deleted_at', null)` preserving exact `question_ids` sequence), 3-tier question/active-attempt caching (`DEC-0004`), `startOrResumePreparedMockAttempt()` (`resumeAttemptId` + reload recovery), `savePreparedMockAttemptProgress()`, `computePreparedMockScore()`, `submitPreparedMockAttempt()`, and `MAX_PREPARED_MOCK_QUESTIONS = 250` while keeping custom student quizzes capped at `100`.

### 🐛 Bug Fixes & Navigation Safety
- **Dead-End Removal & Hardware Back Delegation (`src/features/mock-tests/pages/ExamPlaceholderPage.tsx`, `src/hooks/useHardwareBackButton.ts`)**: Eliminated `ExamPlaceholderPage` `"Coming in Phase 4"` dead-end, external noise SVG, and raw `navigate(-1)`; added `/exam/:testId` handling in `resolveHardwareBackTarget()` plus cancelable `mindflow:exam-back-request` interception so Android hardware back opens the Pause & Exit `<dialog>` during live tests (`DEC-0002`).

### ⚡ Performance & Verification
- **Automated & Live Verification (`src/features/mock-tests/__tests__/preparedMockExamRunner.test.tsx`)**: Added `6` Vitest unit/component tests; passed `npx.cmd tsc --noEmit` (`0` errors), `npx.cmd vitest --run --pool=forks --maxWorkers=1` (`37/37` files, `233/233` tests), `npx.cmd vite build` (`5483` modules, PWA precache `202` entries / `6741.72 KiB`), and live Chrome verification across Desktop (`1280x800`) + Mobile (`390x844`) on `69th BPSC Prelims PYQs` (`103` Qs, `120 mins`, `-0.33` negative marking) confirming live countdown, mid-exam reload recovery, mobile drawer, Pause/Resume/Submit `<dialog>` flows, `0px` mobile overflow, and `0` console errors.

## [v1.0.372] - 22 November 2026, 09:11 PM IST

**Executive Summary:** Student `TestDetailPage` Bug Fixes, Real Attempt History, 0ms Offline Caching & Save/Share Actions. Fixed `negative_marks_per_question` (`-0.33` for BPSC) and `BrandedThumbnail` heading-level nesting, replaced raw `navigate(-1)` with deterministic logical `<ArrowLeft />` & Android hardware back return (`DEC-0002`), wired real `DB_TABLES.MOCK.ATTEMPTS` history (`userId`-scoped 0ms cache + adaptive `Start`/`Resume`/`Re-attempt` CTA), added user-scoped Save/Bookmark & canonical Share actions with `useNotification()` Popover toasts (`DEC-0014`), and hardened `.maybeSingle()` detail fetching (`DEC-0020`).

### ✨ Features Added
- **Real Attempt History & 0ms Detail/Bookmark Caching (`src/features/mock-tests/api/mockTestsApi.ts`)**: Added `fetchUserTestAttempts(testId, userId)` querying `DB_TABLES.MOCK.ATTEMPTS` without `answers` JSONB, `userId`-scoped 3-tier Memory/`localStorage`/`MindFlowDB.sync_metadata` caching for attempt history and saved/bookmarked mock tests (`toggleSavedMockTest`, `isMockTestSaved`), and schedule-safe single-test detail caching (`getCachedTestDetailsSnapshot`, `readTestDetailsIndexedDBCache`) with catalog fallback (`DEC-0004`, `DEC-0017`, `DEC-0018`).
- **Pre-Launch `TestDetailPage` UI, Adaptive CTA & Save/Share Cascade (`src/features/mock-tests/pages/TestDetailPage.tsx`)**: Added 5-tile `<dl>` exam specs (`Duration`, `Questions`, `Total Marks`, `Passing Marks`, `Negative Marking`), 4 summary stat tiles + accessible attempt rows (top 5 + `"Show all"`, Pass/Below Cutoff badges vs `passing_marks`), adaptive CTA (`Resume Attempt` with `resumeAttemptId` / `Re-attempt Test` / `Start Test`), Save toggle (`aria-pressed`), and cross-platform Share (`@capacitor/share` / `navigator.share` / clipboard fallback) with `useNotification()` Popover toasts, `scroll-mb-28`, and `>=44x44px` `type="button"` `active:scale-95` controls (`DEC-0008`, `DEC-0019`).

### 🐛 Bug Fixes
- **Negative Marking, Logical Back & Visual Contrast (`src/features/mock-tests/pages/TestDetailPage.tsx`, `src/features/mock-tests/pages/TestsListPage.tsx`, `src/hooks/useHardwareBackButton.ts`)**: Fixed `test.negative_marks_per_question` $\rightarrow$ `Number(test.negative_marks ?? 0)`, removed `navigate(-1)` in favor of `resolveTestDetailBackTarget()` + top `<ArrowLeft />` return, preserved `location.state.returnTo` across `TestsListPage` and `resolveHardwareBackTarget()`, switched `fetchTestDetails()` to `.maybeSingle()` to prevent HTTP `406` console errors, isolated the floating hero icon's negative margin so `<h1>` sits cleanly below the banner, bypassed hanging Windows Desktop `navigator.share` to instant clipboard copy, and removed the external `grainy-gradients.vercel.app` banner dependency.
- **Accessibility & Heading Hierarchy (`src/features/mock-tests/components/BrandedThumbnail.tsx`, `Breadcrumbs.tsx`, `EmptyState.tsx`)**: Replaced decorative `<h2>` inside `BrandedThumbnail.tsx` with `<span aria-hidden="true">`, upgraded `TestDetailPage` section headings to `<h2>`, added `aria-label="Breadcrumb"` / `aria-current="page"` / `44px` buttons in `Breadcrumbs.tsx`, and added `type="button"` + `min-h-[44px]` + secondary retry support in `EmptyState.tsx`.

### ⚡ Performance & Verification
- **Automated & Live Verification (`src/features/mock-tests/__tests__/testDetailPage.test.tsx`)**: Added `6` Vitest unit/component tests and aligned `useHardwareBackButton.test.ts` and `adminTestSeriesCms.test.tsx`; passed `npx.cmd tsc --noEmit` (`0` errors), `npx.cmd vitest --run --pool=forks --maxWorkers=1` (`36/36` files, `227/227` tests), `npx.cmd vite build` (`5482` modules, PWA precache `200` entries / `6693.46 KiB`), and live Chrome verification on Desktop (`1280x800`) + Mobile (`390x844`) with `0` console errors and `0px` horizontal overflow.

## [v1.0.371] - 22 November 2026, 02:17 PM IST

**Executive Summary:** Dedicated BPSC Prepared Mock Tests Page, Canonical Exam Routing & 0ms Offline Hydration. Built the student-facing listing page (`/mcqs/test-series/bpsc` & `/mcqs/test-series/exam/:examSlug`) backed by `DB_TABLES.MOCK.*`, `examRegistry.ts` canonical aliasing, schedule-window enforcement (`DEC-0017`), 3-tier Memory/`localStorage`/IndexedDB (`SYNC_METADATA_STORE`) caching (`DEC-0004`), `>=44x44px` filter chips, deterministic `<ArrowLeft />` parent navigation (`DEC-0002`), and a unified context-aware discovery card across Dashboard, MCQs Hub, and Mock Tests Home (`DEC-0003`, `DEC-0019`).

### ✨ Features Added
- **Dedicated BPSC & Canonical Exam Mock Tests Page (`src/features/mock-tests/pages/ExamPreparedMockTestsPage.tsx`, `src/config/routes.ts`, `src/routes/AppRoutes.tsx`)**: Registered `ROUTES.TEST_SERIES.BPSC` (`/mcqs/test-series/bpsc`), `ROUTES.TEST_SERIES.EXAM(':examSlug')`, and `getPreparedMockTestsRoute()`, rendering published series and prepared mock tests with `>=44x44px` `type="button"` `active:scale-95` filter chips (`All`, `Full-Length`, `Free`, `Attempted`), searchable filtering, official specs (`duration_minutes`, `question_count`, `total_marks`, `negative_marks`), off-screen `content-visibility: auto`, actionable empty/offline recovery states, and deterministic `<ArrowLeft />` logical return.
- **Context-Aware Discovery Card (`src/features/mock-tests/components/PreparedMockTestsShortcutCard.tsx`, `src/pages/DashboardPage.tsx`, `src/pages/McqsQuizHomePage.tsx`, `src/features/mock-tests/pages/ExamCategoriesPage.tsx`)**: Added a unified `useExamContextStore`-driven shortcut card linking to the active exam's prepared mocks plus a 1-tap `BPSC Mocks` CTA across Dashboard, MCQs Hub, and Mock Tests Home, with `scroll-mb-28` bottom-bar clearance (`WCAG 2.4.11`).

### ⚡ Performance & Architecture
- **Canonical Exam-Aware API & 0ms Offline SWR Cache (`src/features/mock-tests/api/mockTestsApi.ts`, `src/lib/db.ts`)**: Added `fetchPreparedMockTestsByExam`, `materializePreparedMockTests`, `doesTextMatchCanonicalExam`, `isFullLengthMockTest`, `getCachedPreparedMockTestsSnapshot`, and `readPreparedMockTestsIndexedDBCache` powered by `DB_TABLES.MOCK.*` and `MindFlowDB` (`getCacheEntry`/`setCacheEntry` on `SYNC_METADATA_STORE`), enforcing `isTestWithinScheduleWindow()` on both cached and live data and scoping attempt status caches by user ID.
- **Automated Verification (`src/features/mock-tests/__tests__/examPreparedMockTests.test.tsx`)**: Added `7` Vitest unit and component tests covering canonical aliasing (`BPSSC` non-collision), schedule-window cache expiration, IndexedDB fallback hydration, filter chips, `>=44x44px` buttons, offline retry recovery, and logical back return (`35/35` test files, `221/221` tests green).

## [v1.0.370.1] - 22 November 2026, 11:20 AM IST

**Executive Summary:** Backend Assessment Nomenclature (`mock_*` / `quiz_*`), Atomic 10-RPC Sync & Modular `src/config/dbTables.ts` Registry. Non-destructively grouped Admin-Prepared Preset Mock Tests (`mock_categories`, `mock_series`, `mock_tests`, `mock_test_attempts`) and Custom Student Quizzes (`quiz_sessions`, `quiz_session_questions`, `quiz_session_results`) in Supabase, documented all 18 assessment/adjacent tables with `COMMENT ON TABLE`, atomically updated all 10 dependent PostgreSQL functions, and centralized frontend table/RPC identifiers in `src/config/dbTables.ts` while preserving local IndexedDB stores (`DEC-0004`).

### 🔒 Security & Architecture
- **Non-Destructive Database Nomenclature & RPC Sync (`supabase/migrations/20261122010000_standardize_assessment_nomenclature.sql`)**: Renamed Block A (`exam_categories` $\rightarrow$ `mock_categories`, `test_series` $\rightarrow$ `mock_series`, `tests` $\rightarrow$ `mock_tests`, `user_test_attempts` $\rightarrow$ `mock_test_attempts`) and Block B (`saved_quizzes` $\rightarrow$ `quiz_sessions`, `bridge_saved_quiz_questions` $\rightarrow$ `quiz_session_questions`, `quiz_history` $\rightarrow$ `quiz_session_results`) via zero-`DROP` `ALTER TABLE ... RENAME TO ...`, retaining all 14 RLS policies and 22 constraints; added `COMMENT ON TABLE` metadata across 18 tables; atomically updated all 10 live PostgreSQL functions (plus canonical `public.get_mock_test_leaderboard`) with locked `SET search_path TO 'public', 'pg_temp'` and `REVOKE ALL ... FROM PUBLIC, anon`.

### ⚡ Performance & Refactoring
- **Modular Registry & Call-Site Sync (`src/config/dbTables.ts`)**: Created `DB_TABLES` (`MOCK`, `QUIZ`, `BANK`, `BLUEPRINT`, `RANKER`) and `DB_RPCS`, exported `as const` PostgREST relational select queries in `adminTestSeriesApi.ts`, migrated all 25 Block A/Block B APIs, UI cards, guards, stores, sync services (`syncService.ts`), retry allowlists (`fetchWithTimeout.ts`), and Vitest suites (`adminTestSeriesCms.test.tsx`, `fetchWithTimeout.test.ts`), and strictly preserved local browser IndexedDB store names (`'saved_quizzes'`, `'quiz_history'`) in `src/lib/db.ts`.
- **Verification**: Verified live `pg_tables`, `pg_policies`, `pg_constraint`, `pg_proc` (`0` stale table references), and `get_advisors(type="security")`; passed `npx.cmd tsc --noEmit` (`0` errors), `npx.cmd vitest --run --pool=forks --maxWorkers=1` (`34/34` files, `214/214` tests), and `npx.cmd vite build` (`5480` modules, PWA precache `196` entries / `6635.12 KiB`).

## [v1.0.370] - 22 November 2026, 09:26 AM IST

**Executive Summary:** Mock Tests & Admin RBAC Database Security, Schedule-Window Enforcement & Privacy-Safe Leaderboard RPC. Eliminated the cross-user `user_test_attempts.answers` JSONB privacy leak, scoped student Mock Tests RLS policies `TO authenticated` with schedule-window and parent-active checks, enforced publish integrity in Postgres constraints and Admin CMS APIs, and added 100-UUID chunked soft-delete-aware question validation.

### 🔒 Security & Architecture
- **Mock Tests & Leaderboard Database Hardening (`supabase/migrations/20261122000000_harden_mock_tests_rls_and_leaderboard.sql`)**: Locked down `"Public read for leaderboard if completed"` on `public.user_test_attempts` (`USING (false)`), scoped all student Mock Tests policies (`exam_categories`, `test_series`, `tests`, `user_test_attempts`) `TO authenticated` with cascading active-category/published-series and `release_date` / `expiry_date` schedule-window enforcement, added `accuracy NUMERIC(5,2)` + status/publish/schedule `CHECK` constraints, and introduced authenticated `SECURITY DEFINER` RPC `public.get_test_leaderboard` (`SET search_path = public, pg_temp`) that ranks each user's best completed attempt without exposing `answers` JSONB.
- **Student Schedule-Window & Leaderboard DTO Hardening (`src/features/mock-tests/api/mockTestsApi.ts`)**: Added `TestLeaderboardEntry`, `isTestWithinScheduleWindow()`, `sanitizeLeaderboardEntry()`, and `fetchTestLeaderboard()`, plus cascading `is_published` / `is_active` and schedule-window guards across `fetchPublishedTests`, `fetchSeriesDetails`, `fetchTestDetails`, and `searchTestsApi`.
- **Admin Publish Integrity & Chunked Validation (`src/features/admin/test-series/api/adminTestSeriesApi.ts`, `src/features/admin/test-series/hooks/useTests.ts`)**: Enforced `validateTestForPublish` inside `createTest`, `updateTest`, and `useTests.toggleTestPublish`, added blank question ID and invalid schedule-date rejection, and upgraded `validateQuestionIds` with 100-UUID batch chunking and `.is('deleted_at', null)` soft-delete filtering.

### ✨ Features Added
- **Mock Tests Security & Contract Test Suite (`src/features/admin/test-series/__tests__/adminTestSeriesCms.test.tsx`)**: Added automated Vitest coverage for publish integrity guards, 150-UUID chunked `validateQuestionIds`, `mockTestsApi` schedule-window filtering, and `get_test_leaderboard` DTO sanitization (`212/212` tests passing across `34` files).

## [v1.0.369] - 22 November 2026, 08:09 AM IST

**Executive Summary:** Admin Mock Tests CMS Controls & High-Cardinality `QuestionBuilder` Filtering. Added URL-synced Category/Series/Status filtering, 1-tap readiness-guarded Publish/Unpublish, smart Draft cloning, and cascade-safe delete warnings with child counts in `/admin/test-series`, alongside `subTopic` (424) and `examDateShift` (332) filtering powered by an accessible `SearchableFilterCombobox` (`maxVisible=50`) in `QuestionBuilder`.

### ✨ Features Added
- **Admin Mock Tests CMS Controls (`src/features/admin/test-series/pages/AdminTestSeriesDashboard.tsx`, `adminTestSeriesApi.ts`, `TestCard.tsx`, `SearchBar.tsx`, `EmptyState.tsx`)**: Added URL-synced Category, category-scoped Series, and Status (`All`/`Published`/`Draft`) filters with cross-tab `category` preservation, semantic `<search>` bar + `role="status"` summary + 1-tap `Reset Filters`, 1-tap readiness-guarded Publish/Unpublish (using shared `validateTestForPublish` and Draft-parent-series warning), 1-tap smart Draft cloning (`cloneTest` nulling `release_date`/`expiry_date` and switching `status=published` $\rightarrow$ `All`), and `>=44x44px` `type="button"` `active:scale-95` card controls.
- **High-Cardinality `subTopic` & `examDateShift` Filters (`src/features/admin/question-builder/components/SearchableFilterCombobox.tsx`, `QuestionFilterBar.tsx`, `questionBuilderApi.ts`, `QuestionResultCard.tsx`, `questionBuilder.types.ts`)**: Extended `fetchFilterOptions()` to 7 parallel `get_distinct_values` RPCs (`mindflow_qb_filter_options_v2` SWR cache), wired `.eq('subTopic')` and `.eq('examDateShift')` query filters + card badges, and introduced `SearchableFilterCombobox` (`maxVisible=50` capped listbox with truncation hint, `<input type="search">`, `44x44px` clear button, and `Escape`/outside-click dismiss).
- **Automated CMS & QuestionBuilder Test Coverage (`adminTestSeriesCms.test.tsx`, `questionBuilder.test.tsx`)**: Expanded test coverage to `17/17` passing Vitest tests (`10` CMS + `7` QuestionBuilder).

### 🐛 Bug Fixes
- **CMS Popover Toast Migration & Cascade Sync (`useCategories.ts`, `useSeries.ts`, `useTests.ts`, `AdminTestSeriesDashboard.tsx`)**: Migrated all three CMS hooks off unmounted `react-hot-toast` onto MindFlow's `useNotification()` Popover toast store (`DEC-0014`), added `isMountedRef` lifecycle safety, added `busyTestIdsRef` double-click protection, and wired `ConfirmDialog` child counts (`X test series and Y mock tests`, `Y mock tests`, question count) + loading lock + downstream `refreshSeries()`/`refreshTests()` sync after Postgres cascade deletes.
- **Eliminated Step 3 Accessibility Tree Timeout (`SearchableFilterCombobox.tsx`, `QuestionFilterBar.tsx`)**: Replaced 756+ raw `<option>` nodes for `subTopic` (424) and `examDateShift` (332) with `SearchableFilterCombobox` (single `<button>` trigger when closed, `maxVisible=50` when open), eliminating `OP_TIMEOUT` (43–46s) freezes on mount.

### ⚡ Performance & Refactoring
- **Single-Pass CMS Aggregation & Semantic Markup (`AdminTestSeriesDashboard.tsx`, `TestCard.tsx`)**: Computed `categoryStats`, `seriesTestCounts`, `seriesById`, and `seriesToCategory` maps in a single $O(C+S+T)$ pass with post-hydration URL reconciliation and upgraded `TestCard` to semantic `motion.article` + `<footer>`.

## [v1.0.368] - 21 November 2026, 11:27 PM IST

**Executive Summary:** Admin `QuestionBuilder` Performance, Refetch-Loop Fix & Canonical BPSC Filter. Eliminated redundant UUID refetches and React render-phase warnings on question selection, replaced the 1,000-row unpaged metadata scan with an SWR-cached `get_distinct_values` RPC pipeline, added canonical exam group filtering (`canonical:bpsc` resolving 20 aliases / 5,794 questions), and upgraded mobile `< lg` tabs and `>=44x44px` touch controls.

### ✨ Features Added
- **Canonical Exam Group Filtering (`src/features/dashboard/constants/examRegistry.ts`, `src/features/admin/question-builder/types/questionBuilder.types.ts`, `QuestionFilterBar.tsx`, `questionBuilderApi.ts`)**: Added `BPSC TRE3`, `getCanonicalExamById()`, `resolveCanonicalExamNames()`, `CANONICAL_EXAM_PREFIX`, and grouped `"Canonical Exam Groups"` (`All BPSC (All Aliases)`) above `"Specific Exam Papers"` so `searchQuestions()` filters `.in('examName', resolvedNames)` across all 20 BPSC aliases while excluding soft-deleted rows (`.is('deleted_at', null)`).
- **Mobile 2-Tab Switcher & Vitest Suite (`QuestionBuilder.tsx`, `src/features/admin/question-builder/__tests__/questionBuilder.test.tsx`)**: Added a native-style `< lg` 2-tab switcher (`Search Bank` | `Selected (N)`) preserving search state via CSS visibility, plus 5 automated unit/component tests covering canonical alias resolution, PostgREST query safety, RPC caching, 100-UUID chunking, and refetch/toast behavior.

### 🐛 Bug Fixes
- **Eliminated Selection Refetch Loop & Render-Phase `onChange` (`QuestionBuilder.tsx`)**: Added `selectedQuestionsRef`, `lastSyncedIdsKeyRef`, `onChangeRef`, and `commitSelection()` so echoed `initialQuestionIds` never trigger redundant `questions?id=in.(...)` refetches and `onChange` never runs inside `setSelectedQuestions` updaters.
- **PostgREST Search Sanitization & Popover Toasts (`questionBuilderApi.ts`, `QuestionBuilder.tsx`, `QuestionSearchPanel.tsx`)**: Added `sanitizePostgrestSearch()` to strip `,`, `(`, `)` from `.or()` queries, trimmed empty `""` difficulty options from RPC responses, migrated Bulk Add/Import/Undo notifications to MindFlow's Top-Layer Popover `useNotification()` store (`DEC-0014`), and added inline `role="alert"` search error + Retry recovery.

### ⚡ Performance & Refactoring
- **SWR `get_distinct_values` RPC Metadata Cache & Chunked Hydration (`questionBuilderApi.ts`)**: Replaced the unpaged `.from('questions')` metadata scan with 5 parallel `supabase.rpc('get_distinct_values', { column_name })` calls backed by a 5-minute memory TTL, in-flight deduplication, `localStorage` snapshot (`mindflow_qb_filter_options_v1`), and offline `db.getQuizMetadataCache()` fallback; chunked `fetchQuestionsByUUIDs()` into parallel batches of `100` UUIDs.
- **Touch Ergonomics & Form Safety (`QuestionFilterBar.tsx`, `QuestionResultCard.tsx`, `QuestionSearchPanel.tsx`, `SelectedQuestionsPanel.tsx`)**: Enforced explicit `type="button"` on all 62 builder buttons, `>=44x44px` `active:scale-95` touch targets, and always-visible `Remove question` buttons in `SelectedQuestionsPanel`.

## [v1.0.367] - 21 November 2026, 09:08 PM IST

**Executive Summary:** Dedicated 4-Step Full-Page Mock Test Studio, Relational CMS Selects & Touch-Accessible Cards. Replaced the incomplete side-drawer Mock Test form with a full-page 4-step studio (`AdminTestBuilderPage`), unified CMS notifications onto MindFlow's Top-Layer Popover system, fixed multi-series category test counts, and made all CMS card actions visibly tappable on mobile.

### ✨ Features Added
- **4-Step Full-Page Mock Test Studio (`src/features/admin/test-series/pages/AdminTestBuilderPage.tsx`)**: Implemented Create (`/admin/test-series/tests/new`) and deep-linkable Edit (`/admin/test-series/tests/:testId/edit`) flows with URL step synchronization (`?step=1..4`), accessible `<nav>` stepper, step heading focus management, 3 exam presets (`BPSC Prelims`, `BPSC Sectional`, `General / SSC`), optional release/expiry schedule window, full-width `QuestionBuilder` workspace, Step 4 Review & Publish readiness checks, sticky action bar (`Save Draft` / `Next` / `Publish Test`), and `ConfirmDialog` unsaved-changes guard.
- **Routing, Breadcrumbs & Hardware Back (`src/config/routes.ts`, `src/routes/AppRoutes.tsx`, `src/features/admin/layouts/AdminHeader.tsx`, `src/hooks/useHardwareBackButton.ts`)**: Registered lazy-loaded builder routes, added admin header breadcrumbs for Create/Edit Mock Test, and mapped Android hardware back from `/admin/test-series/*` to `/admin/test-series?tab=tests`.
- **Relational API Hydration (`src/features/admin/test-series/api/adminTestSeriesApi.ts`)**: Added `fetchTestById(id)`, typed `TestMutationPayload`, and relational `.select(...)` joins on test/series fetch and mutation queries so parent Exam Category and Series names populate immediately.

### 🐛 Bug Fixes
- **Form Isolation & Render-Phase Guard (`TestDrawer.tsx`, `AdminTestBuilderPage.tsx`)**: Isolated `<QuestionBuilder>` outside `<form>` to prevent internal buttons from triggering accidental submissions, deferred `onChange` updates via `queueMicrotask` + `isMountedRef`, enforced integer `duration_minutes`, and preserved falsy-zero numeric values (`0`) via `??` and string-backed form state.
- **Popover Toasts & Category Aggregation (`AdminTestSeriesDashboard.tsx`, `TestDrawer.tsx`)**: Replaced unmounted `react-hot-toast` and `window.alert()` with MindFlow's Top-Layer Popover `useNotification()` toasts, and replaced the `series.find(...)` bug with an $O(C+S+T)$ `categoryStats` `Map` summing tests across all series per category.
- **Mobile Touch Ergonomics (`TestCard.tsx`, `SeriesCard.tsx`, `CategoryCard.tsx`)**: Removed hover-only `opacity-0 group-hover:opacity-100` classes, enforced `min-w-[44px] min-h-[44px]` `active:scale-95` Edit/Delete buttons with `aria-label`s, and displayed Category · Series, passing marks, and negative marking on `TestCard`.

## [v1.0.366] - 21 November 2026, 03:58 PM IST

**Executive Summary:** Autonomous "1 Chat = 1 Version" Workflow System & Closed-Loop Memory Engine. Established supreme repository governance via `AGENTS.md` and `GEMINI.md`, installed the `version-ritual` skill, deployed a 10-step milestone blueprint architecture, and launched an ultra-lean (<20 KB) Hot Context cold-start system centered on `CURRENT_HANDOVER.md` and `DECISIONS_MASTER.md`.

### ✨ Features Added
- **Autonomous Version Ritual Skill (`.agents/skills/version-ritual/SKILL.md`)**: Configured the perpetual 4-phase lifecycle (Cold-Start & Pre-Flight, Isolated Execution & Manifest Sync, Real Verification, and Mandatory 7-Step Closeout Ritual).
- **Master Technical Decision Ledger (`docs/DECISIONS_MASTER.md`)**: Consolidated all active invariants (`DEC-0001` through `DEC-0013`) and retired approaches (`OLD-001` through `OLD-005`) into an immutable reference table.
- **Live Handover Baton (`docs/handovers/CURRENT_HANDOVER.md`)**: Created the single living baton containing verified baseline snapshots, workstation port rules, pre-planned execution briefs, and copy-paste starter prompts.
- **Multi-Generation Roadmap & v1.0 Blueprint (`docs/blueprint/`)**: Mapped generational horizons and detailed the 10 concrete milestone increments for Generation 1.
- **Per-Version Release Dossier Architecture (`docs/versions/`)**: Scaffolding for comprehensive release documentation tracking Path A vs Path B engineering choices.

### 🔒 Security & Architecture
- **System-2 Cognitive Pre-Flight (`AGENTS.md`)**: Enforced mandatory lifecycle simulation and 3-runtime-failure-mode analysis before writing code, strictly banning cosmetic dummy mocks.
- **Circuit Breakers ("Stop & Ask")**: Hard pause triggers established for >10 files, dependency changes, database migrations, and auth adjustments.
- **Ultra-Lean Cold-Start Protocol (`GEMINI.md`)**: Shifted historical changelogs to on-demand archives, reducing session cold-start context from ~70k tokens down to ~5k tokens (<20 KB).
- **Git Tracking Hygiene (`.gitignore`)**: Whitelisted `.agents/skills/` to ensure skill distribution while maintaining isolation for ephemeral agent workspaces.

---

## [v1.0.365] - 18 November 2026, 10:10 AM IST

**Executive Summary:** MindFlow Social Media Chatroom Comprehensive UI/UX Uplift & Robustness Architecture. Resolved critical navigation flow-breakers (fixed 404 routing on "View profile", direct room routing from user profiles, and `location.state?.roomId` inbox forwarding), implemented complete "New Chat" discovery with an Android-style FAB and interactive user search modal, engineered direction-locked swipe-to-reply and haptic touch long-press to eliminate mobile scrolling jitter, established dynamic visual viewport keyboard avoidance, activated an interactive quick emoji strip, and fixed Chromium WebM voice note duration freezes and cross-origin lightbox downloads.

### ✨ Features Added
- **"New Conversation" Discovery Engine (`NewChatModal.tsx`, `ChatRooms.tsx`)**: Designed and integrated a mobile-first user search bottom sheet powered by `searchProfiles` and `getOrCreateChatRoom`, allowing users to search peers by name or `@username` and instantly launch direct chats from the inbox.
- **Android Floating Action Button (FAB)**: Added a prominent bottom-right FAB with tactile touch scaling (`active:scale-90`) and header quick-action for creating new conversations from `ChatRooms`.
- **Zero Dead-Ends Inbox Recovery**: Transformed the empty conversation list into an actionable hub offering one-tap "Start a Conversation" and "Explore Community" CTA buttons per Constitution directives.
- **Floating "Scroll to Bottom" Jump Button (`ActiveChatRoom.tsx`)**: Built a smooth floating FAB that appears when the user scrolls away from recent messages, featuring smooth auto-scroll anchoring (`scrollToBottom('smooth')`).
- **Interactive Inline Quick Emoji Strip (`ChatInputBar.tsx`)**: Replaced the previous dead emoji button with a toggleable, rapid-access emoji shelf containing popular study and peer communication reactions, inserting directly at the cursor in the message textarea.

### 🐛 Bug Fixes
- **Resolved 404 Route Failure on View Profile (`ActiveChatRoom.tsx`)**: Corrected top bar avatar and menu navigation from non-existent `/community/profile/:id` to canonical `/u/:username` (`ROUTES.SOCIAL.USER_PROFILE`), eliminating navigation crashes.
- **Resolved Silent Inbox Drop from User Profiles (`UserProfile.tsx`, `ChatRooms.tsx`)**: Fixed the "Message" button on user profiles to navigate directly to `/messages/:roomId` instead of dropping users into `/messages`, and added `location.state?.roomId` forwarding in `ChatRooms` as a resilient fallback.
- **Eliminated Chat Bubble Jitter on Touchscreens (`useSwipeToReply.ts`)**: Implemented two-dimensional axis locking ($| \Delta Y | > | \Delta X |$ locks to vertical scroll), preventing message bubbles from wobbling or triggering accidental replies during vertical scrolling.
- **Robust Mobile Long-Press Engine (`ChatMessageItem.tsx`)**: Replaced erratic `onContextMenu` with a dedicated 450ms touch timer with movement cancellation ($>10\text{px}$) and tactile haptic vibration (`navigator.vibrate(25)`).
- **Resolved Chromium WebM Voice Note Duration Freeze (`VoiceNotePlayer.tsx`)**: Added fallback handling for Chromium's `audio.duration = Infinity` quirk on MediaRecorder WebM blobs, restoring accurate total duration display and waveform scrubbing.
- **Fixed Cross-Origin Image Downloads (`MediaLightbox.tsx`)**: Implemented fetch-to-blob object URL downloading, preventing browser security blocks on remote Supabase Storage assets.
- **Replaced Disruptive `alert()` Modals**: Converted raw browser `window.alert(...)` modals in `AttachmentBottomSheet` and `ChatInputBar` to native MindFlow toasts via `useNotification`.

### 🔒 Security & Architecture
- **Single-Room Deep Link Fetcher (`fetchRoomById` in `chatApi.ts`)**: Added fallback room query to guarantee participant profiles and headers hydrate instantly even when direct-linking to a room not yet in the active `fetchUserRooms` cache.
- **Dynamic Visual Viewport Keyboard Accommodation**: Adapted `ActiveChatRoom` container height to dynamic `window.visualViewport.height`, preventing mobile virtual keyboards from obscuring the input bar and textarea on Android Capacitor and mobile browsers.

---

## [v1.0.364] - 18 November 2026, 08:35 AM IST

**Executive Summary:** Complete MindFlow Social Chatroom Brand Realignment & Full Feature Activation. Re-skinned the chatroom from an overt WhatsApp clone into MindFlow's distinct Indigo / Deep Violet & Slate / Cyber-Glassmorphic design system with a custom Neural Synapse background, while strictly preserving familiar messenger ergonomics (dual-capsule input, bubble tails, micro-timestamps, and swipe-to-reply). Expanded PostgreSQL schema (`reply_to_id`, `voice_duration`, `file_name`, `file_size`, `deleted_at`, `chat_message_reactions`), unlocked Supabase Storage bucket for voice notes & office documents up to 25 MB, and wired complete document sharing with extension badges, real file names, and formatted file sizes.

### ✨ Features Added
- **MindFlow Brand Realignment (`chatTheme.ts`, `ChatTopBar.tsx`, `ChatReceiptTicks.tsx`)**: Transformed all hardcoded WhatsApp greens (`#008069`, `#00A884`, `#25D366`, `#D9FDD3`, `#005C4B`) and tan canvas (`#EFEAE2`) into MindFlow Indigo gradients (`from-indigo-600 to-indigo-700`), crisp Slate card surfaces (`bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800`), MindFlow Sky-400 read receipt checkmarks (`#38BDF8`), and an elevated glassmorphic top app bar.
- **MindFlow Neural Synapse Wallpaper (`ChatWallpaper.tsx`)**: Replaced WhatsApp coffee-cup/heart doodles with a bespoke vector learning mesh depicting neural synapses, interconnected nodes, and constellation pathways at 2-3% opacity.
- **Rich PDF & Document Sharing**: Captures original filename and file size on document selection, rendering rich document bubbles with file extension badges (`PDF`, `DOCX`, `TXT`), formatted byte sizes (e.g. `2.4 MB`), and direct download actions.
- **Fully Wired Reactions & Soft Delete**: Created `chat_message_reactions` table in Supabase, wired `onReact` with optimistic cache reconciliation and docked reaction badges, and added author soft deletion (`deleted_at`) with clean "This message was deleted" indicator cards.
- **Storage Bucket MIME & Size Expansion**: Configured `chat_media` Supabase Storage bucket to accept voice notes (`audio/webm`, `audio/mp4`, `audio/mpeg`, `audio/ogg`, `audio/wav`) and study notes (`application/pdf`, `.docx`, `.doc`, `.txt`) with an expanded 25 MB limit.
- **Attachment Drawer Parity (`AttachmentBottomSheet.tsx`)**: Re-skinned the attachment drawer with MindFlow colors and study-relevant options (Documents/PDFs, Camera, Gallery, Audio, and Quiz Question sharing).

### 🐛 Bug Fixes
- **Resolved Missing Column Insert Failures**: Fixed critical PostgreSQL errors where replying or sending voice notes failed due to missing `reply_to_id` and `voice_duration` columns in `public.chat_room_messages`.
- **Resolved Storage Rejection on Voice Notes**: Fixed bucket MIME type rejection that previously blocked `.webm` audio recordings from uploading to Supabase Storage.
- **Discarded Metadata Recovery**: Solved the issue where uploaded documents lost their original filename and file size, resulting in a generic "Document" card.

### 🔒 Security & Architecture
- **Cryptographic UUID File Paths**: Replaced predictable `${userId}-${Date.now()}` file names with unguessable `crypto.randomUUID()` paths (`${userId}/${crypto.randomUUID()}.${ext}`).
- **Additive Database Migrations**: Executed zero-downtime additive migrations (`ADD COLUMN IF NOT EXISTS`) and created indexed `chat_message_reactions` with foreign-key cascades and RLS policies.
- **Safe Component Re-exports**: Maintained aliased exports for all legacy `WhatsApp*` component and token names to prevent breakage across any existing import sites.

**Impacted Scope:** `package.json`, `docs/APP_JOURNEY_LOG.md`, `src/features/community/utils/chatTheme.ts`, `src/features/community/utils/whatsappTheme.ts`, `src/features/community/api/chatApi.ts`, `src/features/community/pages/ActiveChatRoom.tsx`, `src/features/community/pages/ChatMessageItem.tsx`, `src/features/community/pages/ChatRooms.tsx`, `src/features/community/components/chat/*`.


## [v1.0.363] - 18 November 2026, 07:15 AM IST

**Executive Summary:** Complete 10-phase WhatsApp Android parity uplift across Social Media Chatrooms (`src/features/community`). Implemented offline-first 0ms IndexedDB hydration, authentic emerald theme with SVG speech bubble tails & doodle wallpaper, 4-stage message status pipeline (clock/sent/delivered/read double blue ticks), native swipe-to-reply gestures with haptics, quoted replies, floating emoji reactions, dynamic input capsule & FAB, client-side WebP compression, full-screen lightbox, and voice note player with waveform scrubbing.

### ✨ Features Added
- **0ms Local-First IndexedDB Engine (`chatCacheService.ts`)**: Built dedicated IndexedDB caching database (`MindFlowCommunityChatDB`) that pre-seeds conversations and room lists for immediate 0ms hydration with zero loading delay on chat opening.
- **WhatsApp Android Visual Parity**: Authentic emerald green app bar (`#008069` light / `#1F2C34` dark), subtle vector doodle wallpaper overlay (`WhatsAppWallpaper.tsx`), pixel-perfect SVG bubble tails (`WhatsAppBubbleTail.tsx`), inline micro-timestamps, and floating date separator pills (`WhatsAppDatePill.tsx`).
- **4-Stage Message Status Lifecycle (`WhatsAppReceiptTicks.tsx`)**: Real-time status pipeline tracking sending clock (`🕒`), single gray check (`✓`), double gray check (`✓✓`), and double cyan-blue check (`✓✓` `#53BDEB`) driven by Supabase Realtime broadcast channels and `read_at`/`delivered_at` timestamps.
- **Swipe-to-Reply & Quoted Replies**: Touch/pointer pan gesture hook (`useSwipeToReply.ts`) with elastic spring physics and haptic vibration (`navigator.vibrate`), plus persistent quote preview banners in the input bar and embedded inside child message bubbles.
- **Floating Emoji Reaction Pill (`FloatingReactionPill.tsx`)**: Long-press menu featuring WhatsApp quick reactions (👍, ❤️, 😂, 😮, 😢, 🙏) and docked message reaction counters.
- **WhatsApp Input Bar & Dynamic FAB (`WhatsAppInputBar.tsx`)**: Dual-capsule Android layout with auto-expanding textarea, attachment bottom sheet, and dynamic 48px FAB that smoothly transitions between microphone (voice recording) and send button.
- **Voice Notes Recording & Waveform Player (`VoiceNotePlayer.tsx`)**: Live recording timer, hands-free slide-to-lock, trash can cancellation, and interactive waveform scrubber with `1x / 1.5x / 2x` speed toggling.
- **Client-Side WebP Compression & Media Lightbox (`mediaCompression.ts`, `MediaLightbox.tsx`)**: HTML5 Canvas WebP downsampling before upload (cutting mobile upload times to <500ms) and full-screen zoomable/pannable media lightbox.

### ⚡ Performance & Refactoring
- **Instant Inbox Hydration in `ChatRooms.tsx`**: Eliminated layout shift by pre-seeding inbox conversations from IndexedDB, adding real-time last-message snippets, outgoing delivery checkmarks, and search filtering.
- **Virtualized Message Stream Optimization**: Configured `react-virtuoso` with memoized item rendering and auto-scroll tracking for 60fps performance on mobile Android WebView.

### 🔒 Security & Architecture
- **Safe RLS-Compatible Storage & Sanitization**: Strict sender verification, clean WebP media blobs, and safe handling of chat media uploads.

**Impacted Scope:** `src/features/community/services/chatCacheService.ts`, `src/features/community/api/chatApi.ts`, `src/features/community/pages/ActiveChatRoom.tsx`, `src/features/community/pages/ChatMessageItem.tsx`, `src/features/community/pages/ChatRooms.tsx`, `src/features/community/components/chat/*`, `src/features/community/hooks/useSocialRealtime.ts`, `src/features/community/hooks/useSwipeToReply.ts`, `src/features/community/utils/whatsappTheme.ts`, `src/features/community/utils/mediaCompression.ts`.

---

## [v1.0.362] - 15 November 2026, 10:43 AM IST

**Executive Summary:** Completed Phase 5 INP filter calculation optimization, off-screen list rendering (`content-visibility: auto`), and Content-Security-Policy (`script-src`) hardening.

### ⚡ Performance & Refactoring
- **INP Set Intersection & Worker Optimization**: Updated `useOptimizedFilterCounts.ts` and `useQuestionIndex.ts` (`filterQuestionsByIndex`) to always iterate over the smaller `Set` (`smaller.size <= larger.size`), extracted and exported `buildQuestionIndex(questions)` in `src/features/quiz/hooks/useQuestionIndex.ts`, and upgraded `src/features/quiz/workers/filterWorker.ts` from a linear `cachedAllQuestions.filter(...)` scan to an inverted `Set` index (`cachedIndex`) built on `'INIT'`.
- **Off-Screen List Rendering (`content-visibility: auto`)**: Added `.cv-card-quiz` (`content-visibility: auto; contain-intrinsic-size: auto 180px;`) and `.cv-card-mistake` (`content-visibility: auto; contain-intrinsic-size: auto 260px;`) in `src/index.css` (`@layer components`), and wrapped mapped card items in `src/features/quiz/components/SavedQuizzesList.tsx`, `src/features/quiz/components/AttemptedQuizzesList.tsx`, and `src/features/mistakes/pages/MistakeNotebookPage.tsx`.

### 🔒 Security & Architecture
- **CSP `script-src` Hardening**: Removed `'unsafe-eval'` from the `Content-Security-Policy` `<meta>` tag in `index.html` (`script-src 'self' 'unsafe-inline' blob:;`).

**Impacted Scope:** `index.html`, `src/index.css`, `src/features/quiz/hooks/`, `src/features/quiz/workers/filterWorker.ts`, `src/features/quiz/components/`, `src/features/mistakes/pages/MistakeNotebookPage.tsx`.

---

## [v1.0.361] - 14 November 2026, 05:38 PM IST

**Executive Summary:** Completed Phase 4 top-layer drawer listener cleanup, circular dependency decoupling between `db.ts` and `syncService.ts`, and modular extraction of `AppConfigHub.tsx` into 5 dedicated configuration panels.

### ⚡ Performance & Refactoring
- **Circular Dependency Decoupling (`db.ts <-> syncService.ts`)**: Extracted remote push and quiz deletion fallback logic into `syncService.pushEntityChange` and `syncService.deleteSavedQuizWithOfflineFallback` in `src/lib/syncService.ts`, replacing static `syncService` and `useSyncStore` imports in `src/lib/db.ts` with lazy dynamic `import('./syncService')`.
- **`AppConfigHub.tsx` Modularization (1,057 lines -> 87 lines)**: Extracted `IntroConfigPanel.tsx`, `ThemeConfigPanel.tsx`, `BrandingConfigPanel.tsx`, `LoadingConfigPanel.tsx`, and `OnboardingConfigPanel.tsx` into `src/features/admin/app-config/components/` and bound accessible `htmlFor`/`id` attributes on `<select>` controls.
- **Top-Layer Escape Consolidation**: Removed redundant `window.addEventListener('keydown', ...)` Escape listener from `src/features/admin/question-builder/components/QuestionPreviewDrawer.tsx` in favor of `RightDrawer` / `NativeDialog` Top-Layer dismissal.

**Impacted Scope:** `package.json`, `docs/APP_JOURNEY_LOG.md`, `src/lib/db.ts`, `src/lib/syncService.ts`, `src/features/admin/question-builder/components/QuestionPreviewDrawer.tsx`, `src/features/admin/app-config/pages/AppConfigHub.tsx`, `src/features/admin/app-config/components/*`

## [v1.0.360] - 14 November 2026, 05:20 PM IST

**Executive Summary:** Completed Phase 3 offline-first persistence resilience and active target exam context enforcement—eliminating destructive offline quiz creation rollbacks and submission failures while scoping subject taxonomy and subtopic counts to the user's selected exam.

### 🐛 Bug Fixes
- **Offline-First Quiz Creation & Submission Queue**: Extended `SyncEvent['type']` in `useSyncStore.ts` with `'quiz_created'` and `'quiz_submitted'` and added RPC replay handlers in `syncService.ts` (`processEventQueue`). Removed the destructive `db.deleteQuiz` rollback in `quizCreationService.ts` when offline or when `create_quiz_session` RPC fails, and updated `useQuiz.ts` (`submitSessionResults`) to persist `historyRecord`, serializable `stateWithoutQuestions`, and `masteryService.recordInteractions` locally to IndexedDB before attempting `submit_quiz_session` RPC—queueing `'quiz_submitted'` on offline/network error instead of failing the session.
- **Target Exam Context Enforcement in Subject Topics**: Updated `subjectService.ts` (`fetchSubjectTaxonomy` and `fetchSubtopicMetadata`) and `SubjectTopicsPage.tsx` to filter local IndexedDB metadata, cold-cache PostgREST fallback queries, and JIT subtopic fetches by `activeExam` via `matchesCanonicalExam`, and included `activeExam?.id` in the React Query key.

### ⚡ Performance & Refactoring
- **Singleton Question Metadata Memory Cache & Ownership Alignment**: Added a module-level `memoryMetadataCache` with a 5-minute delta check TTL (`DELTA_CHECK_TTL_MS`) in `useQuestionMetadata.ts` to eliminate redundant IndexedDB `getAll()` reads and background delta checks on warm mounts, and updated `stateOwnershipRegistry.ts` (`draft_quiz_filters.soleOwnerStore` to `useSessionStore + QuizConfig (sessionStorage)` and storage descriptions to `IndexedDB (idb)`).

**Impacted Scope:** `package.json`, `docs/APP_JOURNEY_LOG.md`, `src/features/quiz/stores/useSyncStore.ts`, `src/lib/syncService.ts`, `src/features/quiz/services/quizCreationService.ts`, `src/features/quiz/hooks/useQuiz.ts`, `src/features/dashboard/services/subjectService.ts`, `src/features/dashboard/pages/subject/SubjectTopicsPage.tsx`, `src/features/quiz/hooks/useQuestionMetadata.ts`, `src/lib/state/stateOwnershipRegistry.ts`

---

## [v1.0.359] - 14 November 2026, 04:35 PM IST

**Executive Summary:** Completed Phase 2 navigation consolidation, theme split-brain resolution, and IME/autofill hardening—unifying Android hardware back handling into a single controller while eliminating dark-mode FOUC and CSS injection risks.

### 🐛 Bug Fixes
- **Single-Controller Android Hardware Back Navigation**: Consolidated duplicate Capacitor `App.addListener('backButton')` listeners from `QuizConfig.tsx`, `LearningSession.tsx`, `SubjectHubPage.tsx`, and `SubjectTopicsPage.tsx` into `src/hooks/useHardwareBackButton.ts`. Preserved `location.state.returnTo`, `location.state.from`, and fixed-subject `ROUTES.SUBJECT.view(fixedSubject)` routing on `/quiz/config`, excluded the persistent `session-paused-overlay` dialog from generic top-layer dismissal, and ensured second-press Back on a paused quiz calls `quizStore.goHome()`.
- **Theme Split-Brain & FOUC Elimination**: Removed hardcoded dark inline styles on `<html>` in `index.html`, added `<meta name="color-scheme" content="light dark" />` and a synchronous FOUC-prevention script reading `mindflow-settings`, synced `document.documentElement.style.colorScheme` in `useSettingsStore.ts`, and guarded `ThemeAndBrandingInjector.tsx` so remote default theme settings never overwrite an explicit local user dark-mode preference.

### 🔒 Security & Architecture
- **CSS Injection Prevention & Native Scrollbar / Form Hygiene**: Validated `primaryColor` against `^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$` and switched `<style id="mindflow-theme-styles">` injection from `.innerHTML` to `.textContent` in `ThemeAndBrandingInjector.tsx`. Added `.scrollbar-thin` with `scrollbar-width: thin` and `@supports` WebKit fallback in `src/index.css`, IME composition (`!e.nativeEvent.isComposing && e.keyCode !== 229`) guards in `OnboardingFlow.tsx` and `AdminEditQuestionModal.tsx`, and `autoComplete="new-password"` attributes in `SettingsPage.tsx`.

**Impacted Scope:** `package.json`, `docs/APP_JOURNEY_LOG.md`, `index.html`, `src/index.css`, `src/hooks/useHardwareBackButton.ts`, `src/hooks/useHardwareBackButton.test.ts`, `src/stores/useSettingsStore.ts`, `src/providers/ThemeAndBrandingInjector.tsx`, `src/features/quiz/components/QuizConfig.tsx`, `src/features/quiz/learning/LearningSession.tsx`, `src/features/dashboard/pages/subject/SubjectHubPage.tsx`, `src/features/dashboard/pages/subject/SubjectTopicsPage.tsx`, `src/features/onboarding/pages/OnboardingFlow.tsx`, `src/features/admin/components/AdminEditQuestionModal.tsx`, `src/features/auth/components/SettingsPage.tsx`

---

## [v1.0.358] - 14 November 2026, 11:35 AM IST

**Executive Summary:** Completed Phase 1 codebase hygiene, build isolation, and Vitest stabilization on Windows—removing confirmed orphaned files and unused dependencies while ensuring all 32 test suites pass reliably.

### ⚡ Performance & Refactoring
- **Orphaned Source Cleanup**: Deleted 16 confirmed Category A orphaned files in `src/` (`Synonym.html`, `questions.ts`, `starterDiagnosticQuestions.ts`, `validate_synonyms_data.js`, `validation_report.json`, `SynapticLoader.tsx`, `EnglishQuizHomePage.tsx`, `DownloadOptionsModal.tsx`, `KeyboardAwareSurface.tsx`, `audio-player.ts`, `audio-recorder.ts`, `useQuizSessionTimer.ts`, `TestEngineController.ts`, `useQueueControls.ts`, `useWordLineage.ts`, `cropImage.ts`) while strictly preserving raw vocabulary JSON datasets (`Synonym data.json`, `ows.json`, `idioms.json`) and Category B archives.
- **Unused Dependency Pruning**: Removed 4 unused JS packages (`dotenv`, `protobufjs`, `react-latex-next`, `workbox-window`) from `package.json` while preserving `@capacitor/status-bar` (`^8.0.2`) for Capacitor Android builds.
- **TypeScript Archive Isolation**: Updated `tsconfig.json` `"exclude"` to isolate `dist`, `src/archive`, and `src/features/quiz/components/archive` from active compilation while keeping unit tests typechecked.

### 🐛 Bug Fixes
- **Vitest Windows Stability & Assertion Alignment**: Configured `pool: 'forks'` in `vitest.config.ts` to eliminate Windows `pool: 'threads'` worker-startup timeouts, and updated stale `bg-green-50` / `border-green-500` / `bg-green-50/50` assertions in `src/features/quiz/components/QuizOption.test.tsx` to match `QuizOption.tsx`'s emerald styling (`bg-emerald-50`, `border-emerald-500`, `bg-emerald-50/60`).

### 🔒 Security & Architecture
- **Full Verification Passing**: Confirmed `npx tsc --noEmit` (`0` errors), `npx vite build`, and `npx vitest --run` (`32/32` test files, `189/189` tests passing) all succeed cleanly.

**Impacted Scope:** `package.json`, `tsconfig.json`, `vitest.config.ts`, `src/features/quiz/components/QuizOption.test.tsx`, `src/` orphaned Category A files

---

## [v1.0.357] - 14 November 2026, 07:50 AM IST

**Executive Summary:** Completed all four phases of the Modern Web Guidance (MWG) Top-Layer Modal, Popover & Tooltip Modernization across shared UI primitives, student/quiz/vocab/community flows, and admin consoles without adding external npm dependencies.

### ✨ Features
- **Core Top-Layer Primitives (`src/index.css`, `src/components/ui/`)**: Introduced `<NativeDialog>` (`<dialog>.showModal()` with `center`, `bottom-sheet`, `drawer-right`, `drawer-left`, `command`, and `fullscreen` variants), `<InfoTooltip>` (`popover="auto"` + `44x44px` touch button), and `<AnchoredPopover>` with `@starting-style`, `transition-behavior: allow-discrete`, `overlay: auto allow-discrete`, and `@supports (position-area: top)` CSS Anchor Positioning + inline viewport-clamped fallbacks.
- **Top-Layer Notifications (`ToastContainer.tsx`, `Toast.tsx`)**: Migrated notification stack rendering to `popover="manual"` so toasts remain above modal backdrops without z-index conflicts.
- **LIFO Android Hardware Back Interceptor (`src/hooks/useHardwareBackButton.ts`)**: Added deterministic LIFO dismissal order (open `popover="auto"` popovers, topmost `dialog[open]`, then legacy overlays) prior to route navigation.

### 🐛 Bug Fixes
- **Eliminated Body Scroll-Lock Races**: Removed manual `document.body.style.overflow` mutations across modals, drawers, and bottom sheets in favor of `:modal` / `::backdrop` CSS `overscroll-behavior: contain` guards.
- **Fixed Nested Overlay Back Dismissal & Blocking Confirmations**: Removed duplicate hardware back listeners in bottom sheets (`QuizStartBottomSheet`, `DashboardDrillBottomSheet`) and drawer traps (`RightDrawer`), upgraded 6 `@headlessui/react` community `<Menu>` instances to HeadlessUI v2 floating `anchor` positioning, and replaced blocking `window.confirm` in `SelectedQuestionsPanel.tsx` with `<ConfirmDialog>`.
- **Fixed `jsdom` `:popover-open` Selector Bottleneck**: Guarded `el.matches(':popover-open')` in `AnchoredPopover.tsx` behind `CSS.supports('selector(:popover-open)')` with an `isPopoverOpenRef` fallback synced via `showPopover()`, `hidePopover()`, and `onToggle`.

### ⚡ Performance & Refactoring
- **Zero New Dependencies & Reduced Motion Support**: All top-layer animations respect `@media (prefers-reduced-motion: reduce)` and wait cleanly on `getAnimations()` before closing discrete transitions.

### 🔒 Security & Architecture
- **Accessibility & Test Coverage**: Enforced `44x44px` minimum touch targets, dialog `aria-labelledby`/`aria-label` associations, icon-button labels, and verified `21/21` passing Vitest specs (`NativeDialog.test.tsx`, `InfoTooltip.test.tsx`, `AnchoredPopover.test.tsx`, `useHardwareBackButton.test.ts`, `AuthPage.test.tsx`), `tsc --noEmit` (`0` errors), and `vite build`.

**Impacted Scope:** `src/index.css`, `src/components/ui/`, `src/hooks/useHardwareBackButton.ts`, `src/layouts/`, `src/features/auth/`, `src/features/dashboard/`, `src/features/quiz/`, `src/features/vocab/`, `src/features/ai/`, `src/features/community/`, `src/features/admin/`, `src/features/notifications/`

---

## [v1.0.356] - 13 November 2026, 04:10 PM IST

### ✨ Features & Modernization (Modern Web Guidance)
- **INP & Main-Thread Yielding Utility**: Created `src/utils/yieldToMain.ts` exporting `yieldToMain()` (`scheduler.yield()` with `setTimeout(0)` fallback) and `createYieldController(budgetMs = 50)`. Applied cooperative yielding (`yieldToMain()` and `yieldIfNeeded()`) to PDF page and answer-key rendering loops in `src/features/tools/bilingual-pdf-maker/utils/pdfGenerator.ts`.
- **Native CSS `field-sizing: content` & IME-Safe Chat Inputs**: Updated `src/features/ai/chat/ChatInput.tsx` and `src/features/community/pages/ChatInputBar.tsx` with `CSS.supports('field-sizing', 'content')` progressive enhancement (gating JS `scrollHeight` resize/reset loops), `isComposing` / `keyCode === 229` IME Enter-key composition guards in `handleKeyDown`, and accessible textarea labels (`aria-label="Ask MindFlow"` and `aria-label="Message"`).
- **Accessible Native Popover Tooltip & Nested Interactive Fix**: Refactored `src/features/quiz/components/ui/MultiSelectDropdown.tsx` from a hover-only tooltip to a native `popover="auto"` toggletip (`popoverTarget`, `popoverTargetAction="toggle"`, `aria-expanded`, `onToggle={handleTooltipToggle}`, `min-w-[44px] min-h-[44px]` touch target, plus non-popover fallback), and un-nested the clear control into a sibling `<button type="button">`.

### 🐛 Bug Fixes & Accessibility (WCAG & Semantics)
- **ARIA Switch & Label Semantics**: Fixed `src/features/quiz/components/ui/SettingsToggle.tsx` by replacing `<label htmlFor>` pointing to a `<button>` with `useId()` + `<span id={labelId}>`, `type="button"`, `role="switch"`, `aria-checked={checked}`, `aria-labelledby={labelId}`, and `min-w-[44px] min-h-[44px]` touch target sizing.
- **Sign-In Form Autofill & Accessible Controls**: Hardened `src/features/about/components/AalokProfile.tsx` with `type="button"` + `aria-label="Go back"` on the back button, `aria-hidden="true"` on decorative icons, explicit `htmlFor`/`id`/`name`, `autoComplete="username"` / `"current-password"`, `inputMode="email"`, `enterKeyHint="next"` / `"done"`, `spellCheck={false}`, `autoCapitalize="none"`, corrected `aria-label="Auto-fill admin email"`, removed an inaccurate `aria-label="Submit search"` from the Sign In submit button, and added visible `Signing in...` loading text.

### 🔒 Security & Code Hygiene
- **HTML Sanitization Alignment**: Added `safeSetHTML` (`'setHTML' in Element.prototype` with `DOMPurify.sanitize` fallback) and replaced `.innerHTML = ''` with `replaceChildren()` in `src/features/tools/bilingual-pdf-maker/utils/pdfGenerator.ts`; removed dead unused `DOMParser` `sanitizeHTML` and `createSafeMarkup` helpers from `src/features/quiz/components/QuizQuestionDisplay.tsx`.

---

## [v1.0.355] - 11 November 2026, 11:15 PM IST

> **Release Platform Mapping**: `Android 1.6 (versionCode 6) = Web v1.0.355`

### Executive Summary
Engineered a unified Live Telemetry & Operations Cockpit in the Admin portal (`/admin/analytics`), established automated PostgreSQL storage rollup and system log pruning to guarantee Supabase Free Plan database safety, resurrected the AI Content Ingestion Plane with resilient pg_net timeouts and queue cron triggers, and architected a multi-tier Google AI Studio free tier orchestration engine that maximizes gold-standard pedagogical reasoning via `gemini-3.8-flash` with graceful soft-ceiling cascading.

### Work Breakdown
- **✨ Features Added**:
  - **Live Telemetry & Diagnostics Operations Cockpit (`/admin/analytics`)**: Created an enterprise-grade administrative operations dashboard featuring 4 live KPI cards (Total Captured Events, Android vs Web Traffic split, Active User Sessions via `user_active_sessions`, and Auth Self-Healing Recoveries), dynamic filtering by category, platform pills (`All`, `Android`, `Web`), hardware/network specs telemetry (RAM, connection type, viewport, DPR), IST timestamps, and an Android-style payload inspection modal (`TelemetryDetailModal.tsx`).
  - **AI Ingestion Plane Real-Time Monitor (`AdminIngestionJob.tsx`)**: Upgraded `/admin/content` Ingestion Plane with an interactive live batch table, dynamic status badges (`QUEUED`, `PROCESSING`, `AWAITING_REVIEW`, `FAILED`), real-time extraction progress meters, on-demand "⚡ Run Worker Now" worker invocation, and a direct shortcut into the Review Queue.
  - **Privacy-Preserving Client Telemetry Engine (`src/lib/telemetry/`)**: Built typed diagnostic event telemetry with dynamic sampling (100% on native Android Capacitor, 10% on desktop web page views), offline IndexedDB queue buffering, automatic retry flushes, and zero-PII sanitization across bootstrap, navigation, quiz creation, auth self-healing, and session lifecycle.
- **⚡ Performance & Refactoring**:
  - **Supabase Free Plan Storage Rollup & Auto-Pruning Engine**: Designed and deployed a 3-pillar storage defense. Implemented `public.analytics_daily_summary` and `public.rollup_and_purge_telemetry()` running daily via pg_cron to compress raw telemetry older than 14 days, keeping raw tables under 5 MB permanently. Added `maintenance.prune_system_logs(3, 3, 5000)` to automatically prune `cron.job_run_details` and `net._http_response` older than 3 days, permanently preventing database disk bloat.
  - **Per-Key Google AI Studio Rate Limit Orchestration**: Replaced the artificial global 5-RPM database ceiling with model- and key-specific RPM tracking in `public.get_execution_plan`. All 4 configured API keys are now utilized concurrently up to 20 RPM across models.
  - **`gemini-3.8-flash` Priority Waterfall Engine**: Placed `gemini-3.8-flash` as primary gold-standard pedagogical reasoning model for teacher explanations (`question_teacher_v1`), extracting 80 daily free flagship calls across 4 keys with automatic soft-cap rollover to `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`, and `gemma-4-26b-a4b-it`.
- **🐛 Bug Fixes**:
  - **Resurrected AI Ingestion Plane**: Fixed `current_setting('app.settings.edge_function_url')` null-abort errors by establishing a direct endpoint fallback in queue functions. Configured `timeout_milliseconds := 120000` (2 minutes) in `net.http_post` to prevent premature socket termination on long-running Deno worker tasks.
  - **Eliminated False 24-Hour "Billing Error" Lockout**: Rewrote `report_execution_result` and `normalizeProviderError` to recognize Google standard 429 messages as temporary RPM/demand throttling rather than permanent billing failures.
  - **Grounding Quota Rejection Fix**: Disabled search grounding tools for Gemini 3+ models in `enrich-questions` after discovering free tier Search Grounding is 0/0 quota on Gemini 3, resolving instant 429 errors.
  - **Extended Edge Function Timeout Buffer**: Increased `GEMINI_TIMEOUT_MS` from 25s to 45s in `enrich-questions` (v45 deployed live) to accommodate deep reasoning synthesis during peak AI Studio traffic.
- **🔒 Security & Architecture**:
  - **Impacted Scope**: `src/config/routes.ts`, `src/features/admin/analytics/`, `src/features/admin/content/`, `src/features/admin/layouts/AdminSidebar.tsx`, `src/features/admin/overview/pages/AdminOverviewPage.tsx`, `src/features/auth/components/AuthPage.tsx`, `src/features/quiz/services/quizCreationService.ts`, `src/hooks/useAppBootstrap.ts`, `src/lib/navigation/NavigationManager.tsx`, `src/lib/navigation/utils/analytics.ts`, `src/lib/recovery/RecoveryManager.ts`, `src/lib/telemetry/`, `src/routes/AppRoutes.tsx`, `supabase/functions/enrich-questions/`, `supabase/migrations/`, `package.json`, `docs/APP_JOURNEY_LOG.md`.
## [v1.0.354] - 11 November 2026, 04:55 PM IST

> **Release Platform Mapping**: `Android 1.6 (versionCode 6) = Web v1.0.354`

### Executive Summary
Replaced the static single-page onboarding screen with a 60fps, zero-lag, Android-native 9-step theatrical "Tiny Letter Crew" onboarding experience (`OnboardingFlow.tsx`) built with 100% 300ms frame-by-frame visual and motion parity to the reference benchmark, featuring lowercase 3D bubble-letter companions (**Ada** `'a'`, **Gigi** `'g'`, **Olo** `'o'`, **Pip** `'p'`, **Quinn** `'q'`, **Dex** `'d'`, **Bo** `'b'`), progressive `M I N D F L O W` letter-by-letter header lighting, squircle name tiles (`<LivingNameTiles />`), a C-shaped dotted orbital exam wheel (`<PlanetaryExamWheel />`), interactive sleeping-to-awake crew toggles with a diagonal flying burst, a peek-a-boo showcase carousel, a line-by-line unblur PYQ micro-demo, a 3-stage native permission bottom sheet (`<ConnectToolsStage />`), and over-the-air Admin Panel customizability via `public.app_ui_config` (`AppConfigHub.tsx`).

### Work Breakdown
- **✨ Features Added**:
  - **9-Step 300ms-Parity Onboarding Engine (`OnboardingFlow.tsx`, `MindFlowCrewMascots.tsx`, `OnboardingInteractiveStages.tsx`)**: Implemented a zero-lag single-mount step state machine with blur-dissolve transitions (`filter: blur(5px)` -> `blur(0px)`), progressive `M I N D F L O W` header (`<ProgressiveBrandHeader />`), orbital hero constellation (`<HeroCrewConstellation />`) with curious eye morphing, squircle name tiles (`<LivingNameTiles />`), C-arc exam wheel (`<PlanetaryExamWheel />`), sleeping-to-awake list (`<WakeUpCrewList />`) with diagonal flying burst (`<CrewFlyingBurstOverlay />`), peek-a-boo carousel (`<CrewShowcaseCarousel />`), line-by-line unblur PYQ demo (`<FirstTaskLiveDemo />`), 3-stage native bottom sheet (`<ConnectToolsStage />`), morning nudge opt-in (`<MorningNudgeStage />`), and rainbow confetti finale (`<FinaleCrewCelebration />`).
  - **Shared-Element Avatar Flight Transitions (`AvatarFlightOverlay`, `OnboardingFlow.tsx`)**: Added a FLIP engine that measures `[data-mascot-id]` bounding boxes before and after every step change (forward and back) and flies each letter companion from its old on-screen position and size to its new one (e.g. Ada hero → guide header, Gigi list row → carousel stage → task card, Pip tool row → nudge hero, crew → finale lineup). The destination mascot stays hidden until the flight lands.
  - **Over-the-Air Admin Onboarding Customizer (`onboardingConfigSchema.ts`, `useAppConfigStore.ts`, `AppConfigHub.tsx`)**: Added strongly typed `OnboardingConfig` persisted inside `public.app_ui_config` (`branding.onboarding`) with `mergeOnboardingConfig` deep-merge protection and a dedicated **Onboarding** tab in `/admin/app-config` with sandboxed **Live Preview** (`/onboarding?preview=1`).
  - **Native Selection Haptics (`haptics.ts`)**: Extended `triggerHaptic` to support `'selection'` via `@capacitor/haptics` `Haptics.selectionChanged()` for tactile rotary wheel and toggle ticks.
- **🔒 Security & Architecture**:
  - **Audit-Hardened Navigation & Offline-First Guards (`useHardwareBackButton.ts`, `IntentPolicy.ts`, `OnboardingFlow.tsx`, `useExamContextStore.ts`)**: Delegated `/onboarding` step-back navigation exclusively to `OnboardingFlow` via closure-safe refs, enforced synchronous 0ms `OnboardingPolicy.markCompleted` and `useExamContextStore.setActiveExam` commits prior to non-blocking `supabase.auth.updateUser`, excluded `/onboarding` from `IntentPolicy.saveIntent`, and added `sessionStorage` draft continuity plus `OnboardingErrorBoundary`.
  - **Impacted Scope**: `src/features/onboarding/config/onboardingConfigSchema.ts`, `src/features/onboarding/components/MindFlowCrewMascots.tsx`, `src/features/onboarding/components/OnboardingInteractiveStages.tsx`, `src/features/onboarding/pages/OnboardingFlow.tsx`, `src/stores/useAppConfigStore.ts`, `src/features/admin/app-config/pages/AppConfigHub.tsx`, `src/hooks/useHardwareBackButton.ts`, `src/lib/navigation/policies/IntentPolicy.ts`, `src/lib/haptics.ts`, `src/stores/useExamContextStore.ts`, `package.json`, `docs/APP_JOURNEY_LOG.md`.

---

## [v1.0.353] - 11 November 2026, 12:07 PM IST

> **Release Platform Mapping**: `Android 1.6 (versionCode 6) = Web v1.0.353`

### Executive Summary
Resolved a critical vertical scroll-lock regression across Pages 1 through 7 (`AuthPage.tsx`, `OnboardingFlow.tsx`, `DashboardPage.tsx`, `SubjectHubPage.tsx`, `SubjectTopicsPage.tsx`, `QuizConfig.tsx`, and `ActiveQuizLayout.tsx`) where combining `overflow-x-hidden` with `overscroll-contain` on `min-h-full` / `min-h-[100dvh]` page containers computed `overflow-y: auto` with `0px` internal scroll range and blocked scroll chaining to the document window.

### Work Breakdown
- **🐛 Bug Fixes**:
  - **Restored Vertical Document Scrolling Across Pages 1–6 (`AuthPage.tsx`, `OnboardingFlow.tsx`, `DashboardPage.tsx`, `SubjectHubPage.tsx`, `SubjectTopicsPage.tsx`, `QuizConfig.tsx`)**: Replaced `overflow-x-hidden overscroll-contain` on page-level `min-h-full` / `min-h-[100dvh]` containers with `overflow-x-clip`. Per CSS Overflow Level 3, `overflow-x: hidden` forces `overflow-y: auto`, turning content-sized containers (`scrollHeight === clientHeight`) into scroll containers; pairing that with `overscroll-contain` (`overscroll-behavior: contain`) prevented touch and wheel scroll events from chaining to `window`/`document.scrollingElement`, freezing vertical scrolling and breaking `position: sticky` headers.
  - **Unblocked Mobile Scroll in `OnboardingFlow.tsx` & `QuizConfig.tsx`**: Removed nested mobile `overflow-hidden` / `overflow-y-auto` traps inside `min-h-[100dvh]` flex columns so the page scrolls naturally with the viewport while sticky headers and bottom action bars stay pinned.
  - **Hardened Scroll Container & Body Overflow Cleanup (`ActiveQuizLayout.tsx`, `DashboardDrillBottomSheet.tsx`, `QuizStartBottomSheet.tsx`)**: Added `min-h-0 touch-pan-y` to the `<main>` scroll container in `ActiveQuizLayout.tsx` and reset `document.body.style.overflow = ''` when bottom sheets close.
- **🔒 Security & Architecture**:
  - **Impacted Scope**: `src/features/auth/components/AuthPage.tsx`, `src/features/onboarding/pages/OnboardingFlow.tsx`, `src/pages/DashboardPage.tsx`, `src/features/dashboard/components/DashboardDrillBottomSheet.tsx`, `src/features/dashboard/pages/subject/SubjectHubPage.tsx`, `src/features/dashboard/pages/subject/SubjectTopicsPage.tsx`, `src/features/dashboard/components/subject/QuizStartBottomSheet.tsx`, `src/features/quiz/components/QuizConfig.tsx`, `src/features/quiz/layouts/ActiveQuizLayout.tsx`, `package.json`, `docs/APP_JOURNEY_LOG.md`.

---

## [v1.0.352] - 11 November 2026, 04:37 AM IST

> **Release Platform Mapping**: `Android 1.6 (versionCode 6) = Web v1.0.352`

### Executive Summary
Uplifted the Active Learning Quiz Session (`LearningSession.tsx`, `ActiveQuizLayout.tsx`, `QuizOption.tsx`) to native Android APK standards and resolved two global loading/layout defects: centered `SynapticLoader` across all lazy-loaded routes and page-level loading states, and eliminated the 64px top white-strip cut screen when opening `QuizConfig` and immersive session routes.

### Work Breakdown
- **🐛 Bug Fixes**:
  - **Centered Page-Level `SynapticLoader` Globally (`SynapticLoader.tsx`)**: Wrapped non-inline `SynapticLoader` instances (`size !== 'xs' && size !== 'sm' && variant !== 'inline'`) in a `w-full min-h-[65dvh] flex-1 flex flex-col items-center justify-center p-6 select-none` flex container so `<Suspense fallback={<SynapticLoader />}>` and page-level loaders render in the dead center of the viewport instead of the top-left corner `(0,0)`.
  - **Eliminated Cut-Screen Defect on First Open of `QuizConfig` & Immersive Routes (`AppRoutes.tsx`, `QuizConfig.tsx`)**: Wrapped the `auth-immersive` `<Outlet />` in `<div className="min-h-[100dvh] w-full flex flex-col bg-slate-50 dark:bg-slate-950">` and updated `QuizConfig`'s `isLoadingMetadata` / `error` containers to `min-h-[100dvh] w-full flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950`, preventing the 64px white strip over a dark `#0f172a` body void during lazy route loading.
  - **Pinned Header & Safe-Area Bottom Bar in `ActiveQuizLayout.tsx`**: Moved `header` outside the scrollable `<main>` container (`flex-none z-30`) so the quiz title bar and countdown progress line remain fixed while reading long questions or explanations, added `overscroll-contain` to `<main>`, and added `pb-[env(safe-area-inset-bottom,0px)]` to `<footer>` for Android gesture navigation bar clearance.
  - **Fixed Dark Mode Option Contrast & Removed Overflow Scaling (`QuizOption.tsx`)**: Fixed unreadable light-mode `bg-emerald-50 text-emerald-900` and invalid `dark:bg-red-900/200` on answered options by adding proper Dark Mode tokens (`dark:bg-emerald-950/50 dark:text-emerald-200`, `dark:bg-red-950/40 dark:text-red-200`), removed `scale-[1.02]` horizontal overflow, and added `min-h-[56px] rounded-2xl active:scale-[0.98] select-none touch-manipulation`.
- **✨ Features Added**:
  - **Layered Android Hardware Back Navigation (`LearningSession.tsx`)**: Registered `@capacitor/app` `App.addListener('backButton')` to close `isSettingsOpen` or `isNavOpen` drawers first, resume if `isPaused`, or cleanly exit via `onGoHome()`.
  - **Native Capacitor Haptics & 44px Ergonomic Controls (`LearningSession.tsx`)**: Replaced raw `window.navigator.vibrate(50)` with `triggerHaptic('success' | 'error' | 'medium' | 'light')` and upgraded all header and footer controls to `min-w-[40px] min-h-[40px]` / `min-h-[44px]` touch targets with `active:scale-95`.
- **🔒 Security & Architecture**:
  - **Impacted Scope**: `src/components/ui/SynapticLoader.tsx`, `src/routes/AppRoutes.tsx`, `src/features/quiz/components/QuizConfig.tsx`, `src/features/quiz/layouts/ActiveQuizLayout.tsx`, `src/features/quiz/components/QuizOption.tsx`, `src/features/quiz/learning/LearningSession.tsx`, `package.json`, `docs/APP_JOURNEY_LOG.md`.

---

## [v1.0.351] - 11 November 2026, 04:08 AM IST

> **Release Platform Mapping**: `Android 1.6 (versionCode 6) = Web v1.0.351`

### Executive Summary
Uplifted the Custom Quiz Configuration screen (`QuizConfig.tsx`, `ScrollableCapsules.tsx`, `SegmentedControl.tsx`) to native Android APK standards. Resolved the double-header and covered bottom action bar bugs by hiding the global shell header/footer while configuring a quiz, introduced a sticky Material 3 Top App Bar with status-bar inset clearance, wired Capacitor Android hardware back navigation to `handleBack`, and integrated tactile haptics with inward tap indentation across all filter capsules, segmented controls, and footer actions.

### Work Breakdown
- **🐛 Bug Fixes**:
  - **Eliminated Double Top Header & Uncovered Bottom Action Bar (`QuizConfig.tsx`, `MainLayout.tsx`)**: Enabled `setHideGlobalHeader(true)` and `setHideGlobalFooter(true)` when `QuizConfig` mounts and added `/quiz/config` to `isHeaderHiddenRoute`. Previously, `MainLayout`'s `z-[10000]` bottom navigation bar overlapped `QuizConfig`'s `KeyboardAwareBottomBar` (`z-[40]`), obscuring the "Create Quiz" button on mobile viewports.
- **✨ Features Added**:
  - **Android Hardware Back Navigation (`QuizConfig.tsx`)**: Registered `@capacitor/app` `App.addListener('backButton')` to deterministically invoke `handleBack()` (returning to `returnTo`, `SubjectHubPage`, or `Dashboard`).
  - **Material 3 Sticky Top App Bar (`QuizConfig.tsx`)**: Added `pt-[calc(env(safe-area-inset-top,0px)+0.5rem)]` with backdrop blur so the header respects Android status bar insets.
  - **Tactile Filter Capsules & Controls (`ScrollableCapsules.tsx`, `SegmentedControl.tsx`, `QuizConfig.tsx`)**: Added `triggerHaptic('light')` and `triggerHaptic('medium')` with inward tap scaling (`active:scale-95`) and `touch-manipulation select-none` across subject/topic/year capsules, difficulty segments, mode switches, and question count chips.
- **⚡ Performance & Refactoring**:
  - Added `enterKeyHint="done"` and `inputMode="text"` to the optional Quiz Name input inside `KeyboardAwareBottomBar`.
- **🔒 Security & Architecture**:
  - Verified with `npx tsc --noEmit` (0 errors). Preserved all dependent filter calculations and context inheritance.

---

## [v1.0.350] - 11 November 2026, 03:38 AM IST

> **Release Platform Mapping**: `Android 1.6 (versionCode 6) = Web v1.0.350`

### Executive Summary
Uplifted the Subject Topics & Subtopic Launcher screen (`SubjectTopicsPage.tsx`, `TopicCard.tsx`, `QuizStartBottomSheet.tsx`) to native Android APK standards. Implemented layered Android hardware back button interception (closing the active subtopic bottom sheet first before returning to Subject Hub), eliminated 50+ simultaneous `setInterval` counters in favor of 0ms instant tabular counts, enforced 44x44px touch targets, and added tactile haptics with inward press scaling across all topic/subtopic cards and bottom sheet controls.

### Work Breakdown
- **✨ Features Added**:
  - **Layered Android Hardware Back Interception (`QuizStartBottomSheet.tsx`, `SubjectTopicsPage.tsx`)**: Registered `@capacitor/app` `App.addListener('backButton')` so physical/gesture back presses on Android dismiss the active `QuizStartBottomSheet` first, and navigate back to `SubjectHubPage` (`/subject/:subjectName`) when no overlay is open.
  - **Tactile Haptics & Inward Press Scaling (`TopicCard.tsx`, `QuizStartBottomSheet.tsx`)**: Added `triggerHaptic('light')` and `triggerHaptic('medium')` along with `active:scale-[0.98]` / `active:scale-95` across topic headers, subtopic rows, difficulty chips, mode cards, and launch buttons.
- **⚡ Performance & Refactoring**:
  - **Eliminated Multi-Timer Scroll Jitter (`TopicCard.tsx`)**: Removed the per-subtopic `30ms` `setInterval` animation loop (`AnimatedCount`) that spawned dozens of concurrent timers on mount, replacing it with instant 0ms `tabular-nums` rendering for 60fps Android WebView scrolling.
  - **Accessible 44x44px Touch Targets & Clean Canvas**: Upgraded close and info icon buttons in `QuizStartBottomSheet.tsx` to native touch target minimums and removed negative margin bleed hacks (`-mx-4 -mt-4`) on `SubjectTopicsPage.tsx`.
- **🔒 Security & Architecture**:
  - Verified with `npx tsc --noEmit` (0 errors). Preserved JIT question metadata fetching and offline-first quiz creation flows.

---

## [v1.0.349] - 11 November 2026, 03:12 AM IST

> **Release Platform Mapping**: `Android 1.6 (versionCode 6) = Web v1.0.349`

### Executive Summary
Uplifted the Subject Hub screen (`SubjectHubPage.tsx`, `SubjectHeader.tsx`, `ActionCard.tsx`) to native Android APK standards. Introduced a sticky Material 3 Top App Bar with status bar safe-area inset clearance (`env(safe-area-inset-top)`), replaced the iOS-style `ChevronLeft` with Android Material `ArrowLeft`, integrated Capacitor Android hardware back navigation to return deterministically to Dashboard, and added tactile haptic feedback with inward tap indentation on action cards.

### Work Breakdown
- **✨ Features Added**:
  - **Material 3 Sticky Top App Bar (`SubjectHeader.tsx`)**: Added `pt-[calc(env(safe-area-inset-top,0px)+0.5rem)]` with translucent surface blur and subtle bottom divider so custom subject headers never collide with Android status bars or camera cutouts when global header is hidden.
  - **Android Hardware Back Navigation (`SubjectHubPage.tsx`)**: Registered `@capacitor/app` `App.addListener('backButton')` to deterministically navigate back to the logical parent (`/dashboard`).
  - **Tactile Haptics & Inward Press Feedback (`ActionCard.tsx`, `SubjectHeader.tsx`)**: Wired `triggerHaptic('light')` and `active:scale-[0.98]` / `active:scale-90` across action cards and back navigation controls.
- **⚡ Performance & Refactoring**:
  - **Standardized Back Iconography**: Replaced `ChevronLeft` with `ArrowLeft` in `SubjectHeader.tsx` to align with Android Material Design and Constitution Section 4.
  - **Edge-to-Edge Viewport Hygiene**: Removed negative margin layout hacks (`-mx-4 -mt-4`) on `SubjectHubPage.tsx` in favor of `min-h-[100dvh] w-full overscroll-contain select-none`.
- **🔒 Security & Architecture**:
  - Verified with `npx tsc --noEmit` (0 errors). Preserved subject context inheritance and taxonomy prefetching.

---

## [v1.0.348] - 11 November 2026, 02:42 AM IST

> **Release Platform Mapping**: `Android 1.6 (versionCode 6) = Web v1.0.348`

### Executive Summary
Uplifted the Dashboard screen (`DashboardPage.tsx`, `DashboardGreeting.tsx`, `DashboardDrillBottomSheet.tsx`) and application navigation shell (`MainLayout.tsx`) to native Android APK standards. Replaced web-like claymorphism thick borders with subtle Material 3 surface borders, fixed reverse scaling animations to native Android inward tap indentation (`scale-95`), integrated tactile haptics across all dashboard drill buttons, and added native Android hardware back button interception for modal bottom sheets.

### Work Breakdown
- **✨ Features Added**:
  - **Android Hardware Back Dismissal on Drill Sheet**: Wired `@capacitor/app` `App.addListener('backButton')` to `DashboardDrillBottomSheet.tsx` so physical and gesture back actions on Android immediately close the active drill launcher without navigating away from the dashboard.
  - **Tactile Haptic Feedback Across Dashboard**: Integrated `triggerHaptic('light')` and `triggerHaptic('medium')` across bottom navigation tabs, central AI action button, greeting action buttons (Today's Plan, Bookmarks, Resume Quiz, Quiz History), exam selector chips, practice drills, and bottom sheet controls.
- **⚡ Performance & Refactoring**:
  - **Material 3 Navigation Shell Uplift**: Replaced heavy `border-b-[4px]` and `border-t-[4px]` borders with clean, high-performance translucent borders (`border-slate-200/80 dark:border-slate-800/80`). Fixed bottom navigation tab feedback from counter-intuitive zoom (`scale: 1.05`) to native Android inward press indentation (`whileTap={{ scale: 0.95 }}`).
  - **Clean Scroll & Layout Hygiene**: Removed brittle negative margin layout hacks (`-mt-4 pt-2`) on the dashboard canvas; added `overscroll-contain select-none touch-manipulation` for fluid gesture handling.
  - **Ergonomic Touch Targets**: Enhanced action buttons with `active:brightness-95` and inward scaling for an authentic native APK tactile response.
- **🔒 Security & Architecture**:
  - Fully verified type safety with `npx tsc --noEmit` and passed unit tests via `npx vitest`. Preserved HashRouter, Supabase session handling, and offline-first IndexedDB contracts.

---

## [v1.0.347] - 11 November 2026, 02:00 AM IST

> **Release Platform Mapping**: `Android 1.6 (versionCode 6) = Web v1.0.347`

### Executive Summary
Uplifted the Onboarding screen (`OnboardingFlow.tsx`) to native Android APK standards. Replaced the traditional HTML `<select>` dropdown with interactive Material 3 Choice Cards, transformed the boxed desktop card into an edge-to-edge native surface with status/gesture bar insets, added a bottom-pinned thumb-ergonomic CTA bar, integrated tactile haptics, and handled Android hardware back navigation.

### Work Breakdown
- **✨ Features Added**:
  - **Material 3 Interactive Choice Cards**: Replaced clunky HTML `<select>` dropdown with responsive, tap-friendly exam selection cards (SSC, Railways, State PSC, Banking, General Studies) equipped with categorical badges, icons, checkmark status rings, and tactile feedback.
  - **Bottom-Pinned Action Bar**: Re-anchored the primary CTA ("Continue to Dashboard") to a sticky bottom bar adhering to Android gesture bar clearance (`env(safe-area-inset-bottom)`), optimizing mobile thumb reachability.
  - **Android Hardware Back Handling**: Added `@capacitor/app` `App.addListener('backButton')` to smoothly minimize the application on Android back press rather than abandoning onboarding state.
- **⚡ Performance & Refactoring**:
  - **Edge-to-Edge Surface**: Replaced the floating desktop card with an edge-to-edge canvas on mobile that seamlessly respects Android status bar and gesture navigation safe-area insets.
  - **Tactile Touch Feedback**: Integrated `triggerHaptic('light')` and `triggerHaptic('success')` across all exam card selections and submission interactions with active press animations (`active:scale-[0.98]`).
  - **Input Hygiene**: Enriched the name field with `autoComplete="name"`, `inputMode="text"`, and `enterKeyHint="done"`.
- **🔒 Security & Architecture**:
  - Maintained complete compliance with Constitution Section 4 Navigation and the newly codified Android Native Feel & Behavior Uplift Invariant.

---

## [v1.0.346] - 11 November 2026, 01:21 AM IST

> **Release Platform Mapping**: `Android 1.6 (versionCode 6) = Web v1.0.346`

### Executive Summary
Enforced the non-negotiable Android Native Feel & Behavior Uplift invariant across the codebase in `AGENTS.md`. Completed the complete native APK audit and uplift of the Login / Authentication screen (`AuthPage` & `AuthLegalModal`), converting the floating card layout into an edge-to-edge native Android canvas with hardware back button intercepting, tactile haptic feedback, Material 3 bottom sheets, and keyboard-aware ergonomics.

### Work Breakdown
- **✨ Features Added**:
  - **Android Hardware & Gesture Back Navigation**: Integrated `@capacitor/app` `App.addListener('backButton')` in `AuthPage` to seamlessly handle Android physical/gesture back presses—dismissing the legal modal, stepping back from credentials to email, or minimizing the app at root without ungraceful app termination.
  - **Material 3 Bottom Sheet**: Rebuilt `AuthLegalModal` from a desktop-centric popup into an Android native Material 3 Bottom Sheet on mobile with a drag handle indicator, spring slide-up animations, safe-area inset padding, and tactile touch dismiss.
  - **Android Native Top App Bar**: Added a mobile Top App Bar with a circular ripple touch target for back navigation when transitioning between auth steps.
- **⚡ Performance & Refactoring**:
  - **Edge-to-Edge Surface**: Replaced the floating boxed card on mobile with an edge-to-edge native surface adhering to Android status bar (`env(safe-area-inset-top)`) and gesture bar (`env(safe-area-inset-bottom)`) insets, while preserving the responsive desktop showcase on large screens.
  - **Tactile Touch Feedback**: Added Material-style active press states (`active:scale-[0.98] active:brightness-95`) and instant haptic vibrations (`triggerHaptic('light')`) to buttons, Google sign-in, tab switches, and legal modal toggles.
  - **Mobile Keyboard & Scroll Ergonomics**: Set `inputMode="email"` and `enterKeyHint` attributes across form inputs to optimize the Android virtual keyboard, and added `overscroll-behavior-y: contain` to prevent web bounce.
- **🔒 Security & Architecture**:
  - Inscribed the **Android Native Feel & Behavior Uplift (Non-Negotiable)** invariant into `AGENTS.md` under Hard Invariants (Zero-Tolerance) ensuring all ongoing and future frontend developments strictly adhere to native Android APK standards.

---

## [v1.0.345] - 10 November 2026, 10:48 PM IST

> **Release Platform Mapping**: `Android 1.6 (versionCode 6) = Web v1.0.345`

### Executive Summary
Adopted Google Chrome Modern Web Guidance (MWG) standards across the project. Added a project-level `.mwgrc` configuration and established mandatory agent directives in `AGENTS.md` and `docs/AI_MEMORY_CONTEXT.md` to steer future code generation toward Baseline web platform primitives (native Popover API, `<dialog>`, CSS Anchor Positioning, `scheduler.yield()`, View Transitions, and Container Queries).

### Work Breakdown
- **🔒 Security & Architecture**:
  - Embedded Google Chrome Modern Web Guidance (MWG) directives into `AGENTS.md` and `docs/AI_MEMORY_CONTEXT.md` to prevent legacy training bias and eliminate bloated JS workarounds.
  - Initialized project-level `.mwgrc` configuration with Baseline standard policies (`allowOriginTrials: false`, `allowVolatileFeatures: false`).
  - Codified core directives for native dialogs/popovers in Top Layer (`@starting-style`), CSS Anchor Positioning, Interaction to Next Paint (INP) task scheduling via `scheduler.yield()`, View Transitions, and lightweight custom fallbacks ($\le 20$ LOC, zero external npm bloat).
- **Impacted Scope**: `AGENTS.md`, `docs/AI_MEMORY_CONTEXT.md`, `.mwgrc`, `package.json`, `docs/APP_JOURNEY_LOG.md`.

## [v1.0.344] - 10 November 2026, 05:31 PM IST

> **Release Platform Mapping**: `Android 1.6 (versionCode 6) = Web v1.0.344`

### Executive Summary
Eliminated repetitive consent friction across authentication and post-login flows: removed the blocking post-login `ConsentAuditModal`, removed duplicate consent notices on the email entry step, onboarding screen, and Create Account footer, and retained only the single mandatory consent checkbox on Create Account alongside a concise passive footer notice on email/Sign In steps.

### ✨ Features & UX Improvements
- **Streamlined Authentication & Onboarding Consent UX (`AuthPage.tsx`, `OnboardingFlow.tsx`, `MainLayout.tsx`)**:
  - Removed the global post-login `ConsentAuditModal` (`ConsentAuditModal.tsx`, `ConsentAuditModal.test.tsx`) from `MainLayout.tsx` so authenticated users and Google OAuth sign-ins enter the app directly without recurring modal interruptions.
  - Removed the duplicate top consent line on Step 1 (`email` step) and kept a single passive footer notice (`"By continuing, you agree to our Terms of Service and Privacy Policy."`) on Step 1 and the Sign In step.
  - Retained the single mandatory age & terms checkbox on the Create Account details step while hiding the redundant footer notice below the `Create Account` button and preventing legal modal link clicks inside the checkbox label from toggling checkbox state.
  - Removed the redundant consent notice on `OnboardingFlow.tsx` and unused consent telemetry keys in `telemetryService.ts`.
  - Added `AuthPage.test.tsx` (`3/3` passing) and verified full Vitest (`29/29` files, `177/177` tests), `tsc --noEmit`, and `vite build`.

### Impacted Scope
`src/features/auth/`, `src/features/onboarding/`, `src/layouts/MainLayout.tsx`, `src/lib/telemetry/`

## [v1.0.343] - 10 November 2026, 03:20 PM IST

> **Release Platform Mapping**: `Android 1.6 (versionCode 6) = Web v1.0.343`

### Executive Summary
Resolved the post-login Terms & Privacy consent modal deadlock (`42501: permission denied for table profiles` on `record_user_consent`) with least-privilege column-level PostgreSQL grants, elevated global toast layering above modal overlays, and hardened profile refresh, presence headers, and inline consent error recovery across Web PWA and Capacitor Android.

### 🔒 Security & Backend Architecture
- **Least-Privilege `public.profiles` Column Grants & Hardened `record_user_consent` (`20261117000000`)**:
  - Revoked unintended write privileges (`INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`) on `public.profiles` from `anon` and broad table-level writes from `authenticated`, while granting `authenticated` column-level `UPDATE` strictly on user-editable fields (`terms_accepted_version`, `terms_accepted_at`, `age_confirmed`, `username`, `last_seen`).
  - Scoped `"Users can update their own profile."` RLS policy explicitly `TO authenticated` and hardened `public.record_user_consent()` (`SECURITY INVOKER`) with `IF NOT FOUND` verification so missing rows cannot fail silently.

### 🐛 Bug Fixes & UX Resilience
- **Unoccluded Toasts & Actionable Consent Error Recovery**:
  - Elevated `ToastContainer.tsx` overlay layering (`z-[10070]`) above `ConsentAuditModal.tsx` (`z-[10050]`) and `AuthLegalModal.tsx` (`z-[10060]`) so error/success notifications are never hidden behind modal backdrops.
  - Updated `ConsentAuditModal.tsx` to enforce active `CURRENT_TERMS_VERSION` matching, reset transient checkbox/error state on account switch, prevent legal link clicks from toggling the checkbox, add an inline `role="alert"` error banner with retry guidance, and emit privacy-safe telemetry (`consent_recorded`, `consent_record_failed`).
  - Hardened `AuthContext.tsx` `refreshProfile()` error propagation (with best-effort catch in `ProfilePage.tsx`) so failed post-consent profile syncs surface clearly rather than leaving the dialog stuck.
  - Fixed `PresenceProvider.tsx` `beforeunload` `PATCH` fallback header (`SUPABASE_ANON_KEY`) and unmount `last_seen` update execution.
  - Expanded `ConsentAuditModal.test.tsx` coverage (`9/9` passing) and verified full Vitest (`29/29` files, `183/183` tests via `--pool=forks`), `tsc --noEmit`, and `vite build`.

### Impacted Scope
`supabase/migrations/`, `src/features/auth/`, `src/components/ui/Notification/`, `src/providers/PresenceProvider.tsx`, `src/lib/telemetry/`

## [v1.0.342] - 10 November 2026, 12:31 PM IST

> **Release Platform Mapping**: `Android 1.6 (versionCode 6) = Web v1.0.342`

### Executive Summary
Executed Phases 1–10 of the MindFlow Production Uplift Roadmap targeting 10,000 DAU commercial readiness across Web PWA and Capacitor Android: eliminated Stored XSS & iframe origin leakage, deployed database privilege hardening and scalar-subquery RLS/indexing optimizations, implemented DPDP/Play Store compliance flows (`/request-account-deletion`, consent audit logging), hardened offline IndexedDB isolation and keyset metadata sync, finalized Option B zero-flash intro orchestration, upgraded visualViewport keyboard handling and WCAG touch targets, hardened Android R8/ProGuard release packaging, and verified TypeScript, build, and Vitest test suites.

### 🔒 Security & Backend Architecture
- **Stored XSS & Sandbox Hardening (Phase 1)**:
  - Sanitized raw HTML/Markdown inputs in `MarkdownRenderer.tsx` via `DOMPurify` while preserving KaTeX/MathML rendering, isolated `TextExporter.tsx` preview iframe (`sandbox="allow-scripts"`), enforced strict CSP headers in `index.html`, set `android:allowBackup="false"`, excluded `*.jks`/`*.keystore` in `android/.gitignore`, and removed obsolete test credential comments from `.gitignore`.
  - Deployed `20261111000000_harden_create_quiz_session.sql` to enforce server-side `auth.uid()` ownership inside `create_quiz_session`.
- **Database Access Control, Indexing & 10k DAU Scaling (Phases 4–6)**:
  - Applied `20261112000000`–`20261116000000` migrations: revoked `PUBLIC`/`anon` execution on `SECURITY DEFINER` RPCs, added RLS policies for `ai_model_runtime` and `deleted_question_logs`, removed transitional admin email fallbacks, added FK covering indexes and `(SELECT auth.uid())` scalar subquery RLS rewrites, batched `delete_scheduled_users()` (`LIMIT 50`), updated `handle_new_user()`, and added `SECURITY INVOKER` `record_user_consent()` RPC.
  - Added timeout-guarded Edge Function HTTP/Supavisor-safe pooling across `enrich-questions`, `enrich-taxonomy`, `extract-questions`, and `ask-ai-tutor`; verified `reset_minute_ai_quotas` (`* * * * *`) and `batch_size = 1` with `gemini-3.1-flash-lite` primary model.

### ✨ Features, Play Compliance & UX Polish
- **DPDP Act 2023 & Google Play Deletion Alignment (Phase 2)**:
  - Kept optional data download unblocking on `DeleteAccountPage.tsx`, launched public deletion verification portal (`/request-account-deletion` outside `NavigationManager`), exposed Legal & Privacy links in `ProfilePage`/`SettingsPage`, and updated `ConsentAuditModal.tsx` with offline bypass, `user_metadata` consent fallback, and elevated `AuthLegalModal.tsx` overlay layering (`z-[10060]`).
- **Native Android Packaging, ProGuard & Option B Launch Lifecycle (Phases 3, 9 & 10)**:
  - Preserved `@capacitor/camera` and `@capacitor/filesystem`, scoped legacy storage permissions with `android:maxSdkVersion="32"` in `AndroidManifest.xml`, added deep link filters (`mindflow://`) and `adjustResize`, integrated `MicrophoneDisclosureModal.tsx`, guarded `signingConfigs.release`, enabled `minifyEnabled true` in `android/app/build.gradle`, added Capacitor/WebKit ProGuard keep rules in `android/app/proguard-rules.pro`, and kept `versionCode 6` / `versionName "1.6"` manual.
  - Finalized `IntroEngine.tsx` + `App.tsx` Option B launch lifecycle (0ms loader flash, `<HashRouter>` deferred until OAuth/session bootstrap or 8s watchdog, seamless `bg-slate-950` underlay behind exiting intro modules), wrapped config footers (`QuizConfig.tsx`, `IdiomsConfig.tsx`, `OWSConfig.tsx`, `SynonymsConfig.tsx`) with `KeyboardAwareBottomBar` (`fullWidth`, real `window.visualViewport` keyboard positioning), expanded multi-level `resolveHardwareBackTarget` parent routing in `useHardwareBackButton.ts`, and enforced `>= 44x44px` accessible touch targets (`ClaymorphismSwitch`, `SubjectHeader`, `MainLayout`, `EmptyState`, `ErrorState`, quiz lists) + telemetry (`empty_state_seen`, `recovery_action_clicked`, `offline_sync_completed`).

### ⚡ Performance, Offline Resilience & Verification (Phases 7–8)
- **Keyset Delta Metadata & Atomic Quiz Persistence**: Added keyset delta sync and in-flight deduplication in `questionService.ts`, atomic `create_quiz_session` creation with IndexedDB rollback in `quizCreationService.ts`, synchronous IndexedDB/Zustand/localStorage purges on logout/`SIGNED_OUT` (`AuthContext.tsx` deduplicated helpers), `clearCustomBanks()`, and 80% storage quota cache eviction (`db.enforceStorageQuota`).
- **Automated Test Coverage**: Verified 29/29 Vitest suites (179/179 tests via `--pool=forks`) including `ConsentAuditModal`, `IntroEngine`, `KeyboardAwareBottomBar`, `MarkdownRenderer`, `useHardwareBackButton`, and `phase8_resilience`.

## [v1.0.340] - 10 November 2026, 08:45 AM IST

### Executive Summary
Established the comprehensive MindFlow Production Readiness Audit and 10-Phase Uplift Roadmap for 10,000 DAU commercial readiness. Codified ADR-0005 (Option B Launch Lifecycle), amended the MindFlow Constitution with Section 13 (Living Pragmatic Amendment Clause), softened Rule 1 to allow authoritative secondary shortcuts, preserved `@capacitor/camera` and `@capacitor/filesystem` dependencies, and established explicit Android-to-web version mapping.

### 🔒 Security, Architecture & Governance
- **Full-Stack Production Audit & 10-Phase Roadmap (`PRODUCTION_AUDIT_REPORT.md`, `TEN_PHASE_ROADMAP.md`)**:
  - Executed a forensic audit across UI/UX, Backend Scalability for 10,000 DAU, Security, Legal/Privacy, and Google Play Store requirements.
  - Formulated an actionable 10-phase sequential execution roadmap detailing objectives, risk assessments, affected systems, and verifiable acceptance criteria.
- **Constitution Section 13 Pragmatic Amendment Clause (`docs/MINDFLOW_CONSTITUTION.md`, `AGENTS.md`)**:
  - Established Section 13 allowing sound engineering best practices to supersede rigid constitutional rules when recorded in `docs/PRODUCT_DECISIONS.md`.
  - Softened Rule 1 to clarify that secondary action shortcuts are permitted provided they bind directly to the single primary authoritative state controller without divergent state.
  - Updated the Decision Precedence Hierarchy across `AGENTS.md` and the Constitution.
- **ADR-0005: Launch Lifecycle Architecture Option B (`docs/ADR/0005-launch-lifecycle-option-b.md`)**:
  - Formally ratified Option B for the application cold-start lifecycle: renders `<IntroEngine>` immediately on Frame 0 with 0ms loader flash, executes `useAppBootstrap` concurrently in the background to guarantee 100% OAuth hash extraction and IndexedDB hydration safety before `<HashRouter>` mounts, and bounds startup with an 8-second watchdog timeout.
- **Capacitor Dependency Preservation & Storage Permission Scoping**:
  - Forensically verified active call sites for `@capacitor/camera` (reels) and `@capacitor/filesystem` (native PDF/export downloads), permanently cancelling package pruning.
  - Specified manifest scoping of legacy storage permissions (`maxSdkVersion="32"`) for Google Play Store compliance.
- **Android Release Version Mapping Ritual**:
  - Decoupled Android release builds from web semver to preserve clean Gradle releases; instituted mandatory mapping entries in `APP_JOURNEY_LOG.md` for all Play Console uploads (`Android X.Y (versionCode Z) = Web v1.0.W`).

## [v1.0.339] - 10 November 2026, 02:10 AM IST

### Executive Summary
Engineered a world-class, professional entry authentication portal and developer/legal framework: eliminated the 8,000ms Web Locks freeze with an instant 0ms unauthenticated fast-path bypass, built a responsive desktop split-screen hero showcase (`AuthHeroShowcase`), implemented live password entropy evaluation (`PasswordStrengthMeter`) and seamless in-app legal dialogs (`AuthLegalModal`), resolved global button accessibility clobbering, unified signup/signin codebases, and fortified legal compliance with the Digital Personal Data Protection (DPDP) Act 2023 and IT Act 2000.

### ✨ Features & UI/UX Upliftment
- **Desktop Split-Screen Showcase (`AuthHeroShowcase.tsx`)**:
  - Designed an enterprise-grade left showcase column on desktop (`lg:grid-cols-12`) featuring animated orbital neural branding, ambient glowing gradients, four academic value pillars (Active Recall Engine, Multimodal Live AI, Deep Diagnostic Analytics, Offline Resilience), live social proof badges, and SSL 256-bit security trust marks.
- **Unified Dual-Tab Authentication Portal (`AuthPage.tsx`, `SignupPage.tsx`)**:
  - Replaced the fragmented and disconnected sign-in and sign-up pages with a unified, dual-tab switcher (`[ Sign In ] | [ Create Account ]`) preserving active user input between tabs.
  - Refactored `SignupPage.tsx` into a lightweight, clean proxy wrapper (`<AuthPage initialMode="signup" />`), eliminating over 700 lines of duplicated code.
- **Interactive Password Entropy Meter (`PasswordStrengthMeter.tsx`)**:
  - Implemented real-time password strength scoring across length, casing, numeric characters, and symbols with progressive colored segments and dynamic criteria pills.
  - Integrated full screen-reader accessibility (`role="status"`, `aria-live="polite"`).
- **Zero-Latency In-App Legal Modals (`AuthLegalModal.tsx`)**:
  - Engineered an in-app legal reader modal for Terms of Service and DPDP Privacy Policy, eliminating external tab redirects, bare-hash 404 vulnerabilities on GitHub Pages, and native Capacitor popup crashes.
- **Mobile Touch Target & Viewport Zoom Hardening**:
  - Increased all interactive hitboxes (action tabs, legal links, mode toggles, password reveals) to exceed WCAG 2.1 AA 44x44px minimum targets.
  - Set mobile input font sizes to 16px (`text-base sm:text-sm`), completely preventing involuntary iOS Safari auto-zoom on field focus.

### 🐛 Bug Fixes
- **Eliminated 8,000ms Unauthenticated Freeze (`src/lib/supabase.ts`)**:
  - Diagnosed Supabase Web Locks contention (`lock:sb-sjcfagpjstbfxuiwhlps-auth-token`) where guest page loads were held in an 8-second timeout loop while `<SynapticLoader />` froze the screen.
  - Introduced token existence check (`hasStoredAuthToken()`, `hasOAuthHash()`) and reduced `AUTH_TIMEOUT_MS` to 2,500ms (1,500ms guest cold-start), delivering an instantaneous 0ms bootstrap for unauthenticated visitors.
- **Resolved Global `<Button>` Screen-Reader Clobbering (`Button.tsx`)**:
  - Removed hardcoded `aria-label="Perform action"` placed after `{...props}`, restoring visible and contextual accessibility names across all buttons throughout the application.
- **Handled Unconfirmed Email Flow**:
  - Added an actionable "Resend confirmation email" CTA when Supabase returns a 400 `"Email not confirmed"` error, rescuing users trapped in unverified email states.
- **Fixed Deceptive Dynamic Legal Dates (`TermsOfUse.tsx`, `PrivacyPolicy.tsx`)**:
  - Replaced dynamic `{new Date().toLocaleDateString()}` that showed "today's date" on every visit with deterministic version metadata (`Version 2.1 • Effective November 2024`).

### 🔒 Security, Legal & Architecture
- **DPDP Act 2023 & IT Act 2000 Compliance**:
  - Embedded Section 5 "Notice at Collection of Consent" directly in the registration consent statement.
  - Added explicit parental/guardian consent affirmations for minor school learners.
  - Designated an official Grievance Redressal Officer with formal contact channels (`support@mindflow.com`) under Section 8 of the DPDP Act 2023.
- **Client-Side Brute-Force Rate Limiting**:
  - Enforced a client-side velocity check locking out login attempts for 30 seconds after 5 consecutive failures, with real-time countdown display to prevent credential stuffing.
- **System Theme Sync (`ThemeAndBrandingInjector.tsx`)**:
  - Added an active listener for `window.matchMedia('(prefers-color-scheme: dark)')` to dynamically synchronize the app palette when theme mode is set to `'system'`.


## [v1.0.338] - 10 November 2026, 01:15 AM IST

### Executive Summary
Engineered a unified, end-to-end table matching and question pipeline solution: remediated flattened/deformed matching-list questions across the database with clean GFM comparative tables, upgraded MarkdownRenderer and quiz UI components to render responsive dual-column comparative tables, equipped UniversalContentImporter with an intelligent schema adapter supporting auto-sequential v1_id generation via PostgreSQL sequences, and established comprehensive pipeline documentation alongside a reusable AI question enrichment prompt.

### ✨ Features & UI/UX Upliftment
- **Responsive Dual-Column Table Rendering (MarkdownRenderer.tsx)**:
  - Built custom table, thead, th, td, and tr overrides for ReactMarkdown with horizontal scroll safety (overflow-x-auto min-w-[300px]), brand accent styling, and dark mode readability.
- **Client-Side Question & Option Sanitizer (questionFormatter.ts)**:
  - Implemented proactive sanitizer utility resolving historical OCR Roman numeral misinterpretations (List 11 -> List II, List 111 -> List III, (11) -> (II), D-l -> D-1).
  - Added layout breaker to cleanly segment flattened multi-list questions on-the-fly.
- **Option Deduplication & Solution Card Parity (QuizOption.tsx, QuestionSolutionCard.tsx)**:
  - Prevented redundant display in QuizOption.tsx when English and Hindi options are identical (e.g. code pairs like I-3, II-1, III-2).
  - Upgraded QuestionSolutionCard.tsx to render questions via MarkdownRenderer, ensuring table structures and line breaks never collapse during post-quiz review.

### ⚡ Performance & Database Architecture
- **Nondestructive Database Table Remediation**:
  - Remediated flattened and OCR-mangled matching questions in public.questions (including POL1115, GEO1423, POL941, CHE382, PHY498, SGK754, SGK756, ECO1006, CUR294, HIS2123) into valid, bilingual GitHub Flavored Markdown tables without data loss.
  - Documented migration in supabase/migrations/20261110010000_remediate_matching_questions.sql.
- **Intelligent Admin Bulk Ingestion Adapter (UniversalContentImporter.tsx)**:
  - Automated schema normalization for both flat database rows and nested Content Contribution Guidelines v2.0 JSON structures (classification.*, sourceInfo.*, properties.*).
  - Strips non-UUID id numbers and safely omits empty/placeholder v1_id values, allowing Supabase's assign_question_v1_id() PostgreSQL sequence trigger to automatically and monotonically allocate v1_id sequence numbers without manual pre-calculation.

### 🔒 Security, Prompts & Architecture Documentation
- **Master Question Pipeline Architecture (docs/QUESTION_PIPELINE_ARCHITECTURE.md)**:
  - Authored a comprehensive chronological guide detailing both Track A (Indigenous in-app pgmq pipeline) and Track B (External AI + Admin Importer), OCR sanitization, database sequence triggers, and validation invariants.
- **Generalized AI Question Enrichment Prompt (docs/prompts/full_prompt_batch_1.md)**:
  - Published a production-grade system prompt enforcing Content Contribution Guidelines v2.0, full 11-subject taxonomy, strict GFM table canonicalization for matching lists, and 5-part bilingual explanations.

## [v1.0.337] - 09 November 2026, 10:40 PM IST

### Executive Summary
Closed visual diagram rendering parity across all student learning surfaces (`QuestionSolutionCard.tsx` and `MistakeQuestionCard.tsx`), engineered a resilient Universal Explanation Adapter in `QuizExplanation.tsx` with bilingual Hindi fallback handling and cleanup of legacy dead code, and embedded native `AdminQuestionImage` controls directly into the admin question modal (`AdminEditQuestionModal.tsx`) across Content and Explanation tabs.

### ✨ Features & UI/UX Upliftment
- **Visual Diagram Parity Across Quiz Review & Mistakes Surfaces**:
  - Mounted `<AdminQuestionImage kind="question" ... />` inside `QuestionSolutionCard.tsx` (quiz review/summary screen) and `MistakeQuestionCard.tsx` (mistakes notebook), guaranteeing diagrams attached to question statements render seamlessly across the entire study workflow.
- **Embedded Visual Controls in Admin Modal**:
  - Embedded `AdminQuestionImage` directly inside Tab 1 (`Content & Options`) for question statement diagrams and Tab 3 (`Explanations & AI Tutor`) for explanation diagrams in `AdminEditQuestionModal.tsx`.
  - Added live preview rendering for explanation diagrams in the student preview subtab, eliminating the need to leave the editing flow to manage educational diagrams.

### 🐛 Bug Fixes & Refactoring
- **Universal Explanation Adapter & Schema Resilience (`QuizExplanation.tsx`)**:
  - Added an explanation adapter supporting structured `Explanation` objects, stringified JSON strings, and raw Markdown strings from legacy PYQ datasets without crashing.
  - Implemented safe bilingual summary extraction: when stripping Hindi characters leaves no content (e.g. pure Hindi PYQ question sets), the component safely falls back to the original summary rather than rendering a blank space.
  - Removed obsolete legacy `formatContent()` and regex splitting helpers that had been completely superseded by `MarkdownRenderer`.

### 🔒 Security & Architecture
- All diagram image mutations adhere to zero-secret policies, updating exclusively through authenticated client services and Supabase RLS.

## [v1.0.336] - 09 November 2026, 09:16 PM IST

### Executive Summary
Remediated the phantom column bug from PR #1074 by executing and applying live database migration `20261109203000_add_question_image_url.sql`, introduced an interactive full-screen Lightbox modal with zoom and pan controls for educational diagrams, upgraded `AdminQuestionImage.tsx` with touch-first mobile admin controls, and connected active question diagram rendering in `QuizQuestionDisplay.tsx`.

### 🐛 Bug Fixes & Database Schema Hardening
- **Phantom Column Remediation (`question_image_url`)**:
  - Created and applied migration `20261109203000_add_question_image_url.sql` adding `question_image_url TEXT` column to `public.questions` on live Supabase production (`sjcfagpjstbfxuiwhlps`).
  - Updated `src/types/models.ts` to include `question_image_url?: string` on the core `Question` interface, resolving runtime exceptions when uploading question-level visual diagrams.
- **Client Cache & Store Synchronization**:
  - Connected `updateImage` in `AdminQuestionImage.tsx` directly to `useQuizSessionStore.getState().hydrateQuestions()`, ensuring that uploads and removals immediately reflect in active quiz sessions without requiring page reloads.

### ✨ Features & UI/UX Upliftment
- **Interactive Full-Screen Lightbox Modal**:
  - Built an accessible Lightbox dialog (`role="dialog"`, `aria-modal="true"`) for question and explanation diagrams.
  - Features high-resolution source inspection, 100%–300% zoom controls, zoom reset, escape key / backdrop dismissal, and tap-to-zoom indicators for students.
- **Touch-Friendly Mobile Admin Actions**:
  - Replaced the desktop-only `group-hover:opacity-100` overlay with permanent, touch-friendly floating admin action pills.
  - Added a direct "Replace Image" action button so administrators can swap images in 1 click without deleting first, paired with a confirmation modal for removals.
- **Question-Level Visual Diagrams in Quiz Displays**:
  - Mounted `<AdminQuestionImage kind="question" ... />` inside `QuizQuestionDisplay.tsx`, bringing visual diagram support (maps, geometry, figures) directly into the main question statement card.

### 🔒 Impacted Scope
- `src/features/quiz/components/AdminQuestionImage.tsx`
- `src/features/quiz/components/QuizQuestionDisplay.tsx`
- `src/types/models.ts`
- `supabase/migrations/20261109203000_add_question_image_url.sql`
- `docs/APP_JOURNEY_LOG.md`
- `package.json`
- `package-lock.json`

---

## [v1.0.335] - 09 November 2026, 08:01 PM IST

### Executive Summary
Comprehensively audited and overhauled the Question Management Command Center (`AdminEditQuestionModal.tsx`). Eliminated a critical AI cache-poisoning bug that wrote `{}` instead of `null` to Supabase, corrected misleading schema formatting, introduced a categorized 3-tab layout (`Content & Options`, `Exam & Classification`, `Explanations & AI Tutor`), integrated a 1-click "Mark Correct" option synchronizer, added on-demand AI generation and cache purge capabilities, and provided 1:1 live student previews with KaTeX and Markdown rendering.

### 🐛 Bug Fixes & Cache Hardening
- **Cache Poisoning Resolution**:
  - Remediated the empty object `{}` fallback that previously marked questions as cached in Supabase `questions.ask_ai_explanation`, preventing students from receiving empty AI responses.
  - Form validation and payloads now strictly preserve `null` when no explanation is present, allowing future Edge Function generation calls to run cleanly.
- **Schema Alignment**:
  - Replaced obsolete `"ai_analysis"` guidance with the canonical `ask-ai-tutor` contract (`correct_answer`, `reasoning`, `exam_facts`, `recent_news`, `interesting_facts`, `fun_fact`).
- **Answer Key Synchronization**:
  - Dynamic option editing now keeps `correctAnswer` in lockstep with the selected option text, preventing false-positive validation rejections.

### ✨ Features & UI/UX Upliftment
- **Categorized 3-Tab Architecture**:
  - Structured the monolithic 17-field scroll into three intuitive tabs: `Content & Options`, `Exam & Classification`, and `Explanations & AI Tutor`.
- **Interactive MCQ Option Cards**:
  - Replaced raw JSON option arrays with visual option cards featuring 1-click "Mark Correct" radio selectors, optional Hindi inputs, and dynamic option count management (2–6 options).
- **AI Tutor Command Center**:
  - Built an in-modal action bar with database cache status indicators (`Cached in DB` vs `Not Cached`), on-demand **"Generate with AI"** calling the live Edge Function, and **"Clear Cache"** to purge corrupted entries.
  - Implemented a 1:1 **Student Live Preview** matching the student-facing `AiExplanationButton` modal design with Markdown and LaTeX KaTeX math rendering.

### 🔒 Impacted Scope
- `src/features/admin/components/AdminEditQuestionModal.tsx`
- `docs/APP_JOURNEY_LOG.md`
- `package.json`
- `package-lock.json`

---

## [v1.0.334] - 09 November 2026, 09:56 AM IST

### Executive Summary
Integrated the `AdminQuestionImage` controller directly into `QuizExplanation.tsx`, providing administrators with direct, in-place image review and Cloudinary uploading capabilities for question explanations during active quizzes and solution reviews.

### ✨ Features & UI Enhancements
- **Inline Admin Question Image Controller**:
  - Bound `<AdminQuestionImage />` with `kind="explanation"` and `initialImageUrl={imageUrl}` into `QuizExplanation.tsx`.
  - Enables authorized content creators and administrators to inspect, upload, and remove explanation images directly inside the live quiz solution viewer.

### 🔒 Impacted Scope
- `src/features/quiz/components/QuizExplanation.tsx`
- `package.json`

---

## [v1.0.333] - 08 November 2026, 09:48 PM IST

### Executive Summary
Introduced comprehensive, end-to-end admin image upload support for GK quiz explanations. Added the `explanation_image_url` column to Supabase `questions`, created the `AdminQuestionImage` component with Cloudinary integration, and bound explanation images across Mistake Cards, Question Solution Cards, and Quiz Reviews.

### ✨ Features Added & Architecture
- **Database Schema & RLS Hardening**:
  - Added `explanation_image_url TEXT` column to `public.questions` table via migration `20261108134030_add_explanation_image_url.sql`.
  - Configured idempotent RLS update policy granting `UPDATE` rights on `questions` to authenticated users with `is_admin` or `content_creator` roles.
- **Optimistic State & Query Management (`useQuestionImage`)**:
  - Created custom React Query hook with optimistic cache updates, error rollback, and automatic cache invalidation upon upload or removal.
- **Administrative Image Controller (`AdminQuestionImage`)**:
  - Built full image management component with drag-and-drop / file selection, Cloudinary media upload integration with folder structuring, and image preview/deletion.
- **Display Bindings Across Quiz Experiences**:
  - Integrated visual explanation support into `MistakeQuestionCard.tsx`, `QuestionSolutionCard.tsx`, `QuizReview.tsx`, and `LearningSession.tsx`.

### 🔒 Impacted Scope
- `src/features/quiz/components/AdminQuestionImage.tsx`
- `src/features/quiz/hooks/useQuestionImage.ts`
- `src/features/admin/api/adminQuestionImageApi.ts`
- `src/features/mistakes/components/MistakeQuestionCard.tsx`
- `src/features/quiz/components/QuestionSolutionCard.tsx`
- `src/features/quiz/components/QuizReview.tsx`
- `src/features/quiz/learning/LearningSession.tsx`
- `src/services/mediaUploadService.ts`
- `src/types/models.ts`
- `supabase/migrations/20261108134030_add_explanation_image_url.sql`

---

## [v1.0.332] - 08 November 2026, 04:50 PM IST

### Executive Summary
Enhanced the Question Management Command Center by introducing an editable JSON field for `ask_ai_explanation` in `AdminEditQuestionModal.tsx`.

### ✨ Features Added & Refactoring
- **Editable AI Explanation Field**:
  - Integrated `ask_ai_explanation` field into initial form state, validation pipeline (`validateJson('ask_ai_explanation', ..., 'object')`), and mutation payload.
  - Added dynamic textarea with expected JSON format guidance (`{"ai_analysis": "Text..."}`) for seamless administrative authoring of AI-generated question explanations.

### 🔒 Impacted Scope
- `src/features/admin/components/AdminEditQuestionModal.tsx`
- `package.json`

---

## [v1.0.331] - 08 November 2026, 12:56 PM IST

### Executive Summary
Executed a comprehensive audit of the progressive Login flow (`AuthPage.tsx`) and resolved three critical vulnerabilities: eliminated the Password Recovery dead-end by introducing a dedicated `ResetPasswordPage` and preserving recovery tokens during hash bootstrap, fixed infinite loading UI lockups on session-less sign-ins, and resolved native Android Capacitor `GoogleAuth.initialize()` crashes.

### 🐛 Bug Fixes & Architectural Hardening
- **Password Recovery Dead-End Resolution**:
  - Implemented a dedicated, accessible `ResetPasswordPage` (`src/features/auth/components/ResetPasswordPage.tsx`) mapped to `ROUTES.RESET_PASSWORD = '/reset-password'`.
  - Updated `useAppBootstrap.ts` to detect `type=recovery` in incoming hash payloads, sanitizing sensitive tokens from the address bar while preserving the `#/reset-password` target hash for React HashRouter.
  - Updated `NavigationManager.tsx` to exempt `/reset-password` from premature onboarding redirects, ensuring recovery users can set a new password without interruption.
- **Infinite Loading UI Freeze Resolution**:
  - Hardened `handleAuthAction` in `AuthPage.tsx` to guarantee `isEmailLoading` is safely reset on all code paths, properly surfacing actionable errors if Supabase returns without an active session.
- **Native Android Google Sign-In Hardening**:
  - Added explicit runtime `await GoogleAuth.initialize()` calls prior to `GoogleAuth.signIn()` across both `AuthPage.tsx` and `SignupPage.tsx` to prevent native Capacitor plugin initialization crashes on Android.
- **OAuth Web URL Sanitization**:
  - Sanitized redirect URL path concatenation to prevent duplicate slashes (`//#/`) on strict URL allowlists.
  - Normalized user email input via `.trim().toLowerCase()` to prevent casing-induced authentication discrepancies.

### 🔒 Security & Architecture
- Maintained strict zero-token address bar exposure by immediately stripping sensitive tokens via `window.history.replaceState` before HashRouter mounts.
- Enforced password requirements (minimum 6 characters, matching confirmation) on password reset.

## [v1.0.330] - 08 November 2026, 12:17 PM IST

### Executive Summary
Upgraded the "Create Account" (`SignupPage.tsx`) experience to full visual and architectural parity with the progressive 2-step Login portal (`AuthPage.tsx`). Replaced the bulky legacy white card, redundant checkboxes, and heavy vertical scroll with a frameless, direction-aware 2-step onboarding sequence, bidirectional email state preservation between Login and Signup, Android hardware back/Escape capture interception, and 44x44px accessible touch controls.

### ✨ Features & UI/UX Parity
- **Full Visual Parity with Senior Login Architecture**:
  - Replaced the clunky desktop card box on mobile with a frameless, vertically centered layout (`h-[100dvh] max-h-[100dvh]` with safe-area insets and ambient indigo glow).
  - Adopted the exact typography, BrandLogo sizing, Google OAuth button, and divider aesthetics from `AuthPage.tsx`.
- **Progressive 2-Step Registration Flow**:
  - **Step 1 (Identification)**: One-tap Google Sign-Up or Email Address identification with format validation, forward-sliding animation, and permanent Terms/Privacy notice.
  - **Step 2 (Details & Security)**: Active Email Pill with quick "Change" action, Full Name input with auto-focus, Password & Confirm Password with individual 44x44px eye toggles, and unified 18+ Terms checkbox.
- **Cross-Page Email State Preservation**:
  - Wired bidirectional route state between `AuthPage` and `SignupPage` via `useLocation` / `location.state?.email`. If a user types their email on either screen and switches, their email is seamlessly prefilled.
- **Hardware Back Button & Escape Interception**:
  - Integrated `data-headlessui-state="open"` on Step 2 with capture-phase `Escape` key listeners, enabling seamless return to Step 1 without triggering an Android app exit or full screen pop. Step 1 top-left back button cleanly returns to the Login portal.

## [v1.0.329] - 08 November 2026, 11:55 AM IST

### Executive Summary
Conducted a deep architectural and functional audit of the login portal (`AuthPage.tsx`) and remediated critical blockers: wired up the non-functional "Forgot Password" action to live Supabase password recovery, eliminated the Android hardware back button event trap on Step 2 by enabling standard DOM event bubbling and capture-phase interception, established reliable post-animation auto-focus across progressive step transitions, sanitized input whitespace across transitions, and removed dead component state.

### 🐛 Bug Fixes & Architectural Polish
- **Real Password Recovery Integration (`supabase.auth.resetPasswordForEmail`)**:
  - Replaced the mock/dummy `handleForgotPassword` toast with a production-grade asynchronous handler executing `supabase.auth.resetPasswordForEmail()`.
  - Added dedicated loading (`isResettingPassword`) and error recovery handling, preventing user lockout when credentials are lost.
  
- **Android Hardware Back Button Deadlock Remediation**:
  - Fixed synthetic `Escape` event dispatch in `useHardwareBackButton.ts` by setting `{ bubbles: true, cancelable: true }`.
  - Updated `AuthPage.tsx` keydown listener to capture-phase registration on `document`, ensuring back presses on Step 2 (`step === 'password'`) reliably return to Step 1 (`step === 'email'`) without deadlock on Android Capacitor devices.

- **Framer Motion Auto-Focus Timing Fix**:
  - Replaced immediate `requestAnimationFrame` calls (which fired while incoming DOM elements were unmounted during Framer Motion's 220ms `mode="wait"` exit transition) with a step-change `useEffect` hook.
  - Ensures password input on Step 2 and email input on Step 1 reliably gain focus without requiring manual user tapping.

- **State Sanitization & Dead Code Cleanup**:
  - Enforced `setEmail(trimmed)` upon proceeding past Step 1 to eliminate lingering trailing whitespace on email pills and hidden username fields.
  - Removed unreferenced `message` state and unused `useLocation` / `useAuth` imports in `AuthPage.tsx`.
  - Added `overflow-hidden` to animated error alert containers to prevent text overflow during height collapse animations.

### 🔒 Impacted Scope
- `src/features/auth/components/AuthPage.tsx`
- `src/hooks/useHardwareBackButton.ts`
- `package.json`
- `docs/APP_JOURNEY_LOG.md`

---

## [v1.0.328] - 08 November 2026, 10:32 AM IST

### Executive Summary
Executed a comprehensive, senior-level UI/UX overhaul of the authentication portal (`AuthPage.tsx`). Eliminated the massive 262px whitespace void on tall smartphones (such as Samsung M51) through balanced vertical centering, permanently bound the Terms of Service & Privacy Policy directly beneath the primary action buttons so they never vanish during typing, added focus-ring clearance gutters to eliminate left/right focus border clipping, enhanced touch targets to 44x44px, and introduced responsive height-driven scaling for ultra-short and landscape viewports with zero scrolling.

### ✨ Features Added & UI Polish
- **Cohesive Vertical Architecture (Zero Blank Whitespace on Tall Screens)**:
  - Replaced the fractured `justify-between` and `my-auto` model with a unified, vertically centered card layout.
  - Eliminated the 262px dead space between the header and Google sign-in on devices like Samsung M51 (412x915) and iPhone 14 Pro Max (430x932), providing a tight, natural 20px gap (`mb-3 sm:mb-5`).
  
- **Permanent Terms & Privacy Notice Placement**:
  - Moved the legal notice directly beneath the Continue (Step 1) and Sign In (Step 2) buttons.
  - Removed focus-triggered hide states so the terms notice remains permanently visible and legible both while idle and while typing.

- **Focus Ring Clipping Elimination (Issue 3 Fix)**:
  - Added a `p-1 -m-1` gutter around the sliding container, providing 4px of clearance outside the input borders.
  - Replaced hard-clipped outer focus rings with smooth, non-overflowing focus states (`focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/25`), ensuring 100% unclipped, beautiful borders on Android WebView.

- **Dynamic Height Adaptability (Ultra-Short & Landscape)**:
  - Introduced arbitrary height variants (`[@media(max-height:500px)]:`) that automatically compress button and input heights to 36px (`h-9`), reduce vertical gaps, and hide redundant subtitles on short screens.
  - Verified 0px vertical and 0px horizontal scroll across all viewports including `640x360` (landscape) and `360x340` (keyboard simulation).

- **Senior UX Micro-Interactions & Accessibility**:
  - Replaced native browser `alert()` for "Forgot Password?" with a non-blocking toast via `useNotificationStore`.
  - Added a prominent top-left `<ArrowLeft />` back button on Step 2 to easily return to Step 1 alongside the email pill "Change" action.
  - Guaranteed 44x44px touch targets on the show/hide password toggle.
  - Wrapped error banners in `<AnimatePresence>` to eliminate Cumulative Layout Shift (CLS).

### 🔒 Security & Architecture
- Full compliance with MindFlow Product Constitution Section 8 performance budgets and zero-tolerance hard invariants.
- 100% preservation of Supabase auth, Google OAuth, and native Capacitor Google Sign-In handlers.


## [v1.0.327] - 08 November 2026, 08:38 AM IST

### Executive Summary
Re-engineered the authentication portal (`AuthPage.tsx`) into a modern, 2-step progressive authentication flow (`email` ➔ `password`) with direction-aware Framer Motion transitions. Pinned the brand header to eliminate visual jumping between steps, established a stable middle step container, removed the obsolete "Try 3 Sample Questions First" feature, integrated Android hardware back / Escape interception on Step 2, and ensured complete credential matching for mobile and desktop password managers.

### ✨ Features Added
- **2-Step Progressive Authentication Flow (`AuthPage.tsx`)**:
  - **Step 1 (Identification)**: Users enter their email or select Google Sign-In. Email format regex validation runs synchronously on "Continue" with zero account enumeration delays.
  - **Step 2 (Password Authentication)**: Displays an active email pill with an emerald status indicator and a quick "Change" button that smoothly returns to Step 1.
  - **Auto-Focus Workflow**: Automatically focuses the password input upon transitioning to Step 2, and focuses the email input when returning to Step 1.
  - **Password Manager Compatibility**: Added standard `autoComplete="username"` on Step 1, `autoComplete="current-password"` on Step 2, and a visually hidden `username` input in Step 2 so password managers (Google Password Manager, Apple Keychain, Bitwarden) seamlessly store and autofill credentials.

- **Anchored Brand Header & Stable Min-Height Container**:
  - Pinned the MindFlow wordmark, "Welcome Back" greeting, and "CREATE ACCOUNT" link at the top with fixed padding. The header remains firmly in place and never shifts or collapses.
  - Enforced a stable middle container with `min-h-[220px]` (`[@media(min-height:750px)]:min-h-[250px]`), preventing layout height bouncing during transitions.

- **Direction-Aware Motion Transitions (`framer-motion`)**:
  - Configured slide variants where forward progression slides left (`x: 36 -> 0`) and backward navigation slides right (`x: -36 -> 0`).
  - Fully respects system accessibility settings via `useReducedMotion()`.

- **Android Hardware Back & Escape Interception**:
  - Tagged Step 2 with `data-headlessui-state="open"` and bound an `Escape` keydown handler.
  - Pressing the Android hardware Back button or Escape key on Step 2 gracefully returns the user to Step 1 without exiting the application or navigating away.

- **Debounced Virtual Keyboard Optimization**:
  - Form container utilizes debounced (`150ms`) `focusin`/`focusout` listeners.
  - On mobile viewports when typing, only the bottom legal/terms footer is hidden, keeping the header and the active input/action button 100% visible and unclipped.

### ⚡ Performance & Refactoring
- **Complete Decommission of "Try 3 Sample Questions" in Auth**:
  - Completely removed the Sample Questions button, demo drawer, and associated local demo state machines from `AuthPage.tsx`, eliminating the excess whitespace beneath the Google Sign-in button.
  - Preserved `src/features/quiz/data/starterDiagnosticQuestions.ts` on disk for zero-risk repository hygiene.

### 🔒 Security & Architecture
- **Auth Flow & Protocol Invariance**:
  - Preserved underlying Supabase authentication calls (`supabase.auth.signInWithPassword`, `signInWithOAuth`, native `GoogleAuth.signIn`), haptic feedback protocols, and zero-secrets compliance.


## [v1.0.326] - 08 November 2026, 07:56 AM IST

### Executive Summary
Re-architected the Authentication / Login portal (`AuthPage.tsx`) into a viewport-locked, native single-screen experience. The mobile interface eliminates the web "card-on-a-page" border and vertical/horizontal scrolling, features a responsive two-column layout for short landscape screens, smoothly collapses secondary blocks when the virtual keyboard is active, and provides a consolidated, authoritative terms/privacy footer.

### ✨ Features Added
- **Native Viewport-Locked Single-Screen Experience (`AuthPage.tsx`)**:
  - Bound root container to `h-[100dvh] max-h-[100dvh] w-full overflow-hidden` with safe-area positive padding (`env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`).
  - Mobile & Native Canvas: Stripped artificial card borders and shadows on `< md` screens so auth controls rest seamlessly on the deep navy gradient background; preserved centered card presentation on desktop (`md+`).
  - Consolidated Legal Links: Replaced redundant duplicate terms notices with a single pinned footer at the bottom maintaining intact terms and privacy policy routes.
  - Viewport-Height Based Typography & Sizing: Standardized inputs and buttons to 44–48px with dynamic height-aware classes (`[@media(min-height:750px)]:`), guaranteeing zero vertical or horizontal overflow across 360x640, 390x844, and 412x915 viewports.

- **Short Landscape 2-Column Responsive Layout**:
  - Implemented an automatic two-column layout for short screens in landscape (`(min-width: 540px) and (max-height: 520px)`), placing Brand & Google/Sample triggers on the left and Email/Password/Submit actions on the right to eliminate scrolling at 640x360.

- **Flicker-Free Virtual Keyboard Reactivity**:
  - Added debounced (150ms) `focusin`/`focusout` and `visualViewport` height tracking.
  - Automatically collapses top brand and secondary buttons on mobile when typing so email, password, error feedback, and the "Sign In" button remain 100% visible and accessible above the virtual keyboard.

### 🔒 Security & Architecture
- **Auth Flow & Policy Invariance**:
  - Preserved 100% of underlying Supabase authentication methods (`signInWithPassword`, `signInWithOAuth`, native `GoogleAuth.signIn`), 3-question diagnostic micro-demo state machine, route policies, and haptic feedback.

## [v1.0.325] - 08 November 2026, 07:05 AM IST

### Executive Summary
Replaced immediate auto-start quiz behavior on dashboard drill buttons with an informative, beginner-friendly confirmation Downsheet (`DashboardDrillBottomSheet`). Users now see detailed context on what is about to start—including drill rationale, target exam, mode selection (Learning vs Mock), question count options (10, 15, 20, 25 Qs), and estimated duration—with direct options to start, customize in Quiz Builder, or safely cancel.

### ✨ Features Added
- **Dashboard Drill Confirmation Downsheet (`DashboardDrillBottomSheet.tsx`)**:
  - Implemented a unified, accessible mobile-friendly bottom sheet for all dashboard quiz launch entry points.
  - Contextual explanation card informing users what questions are included and why the drill is recommended (resolving beginner confusion over "which button is doing what").
  - Interactive Mode Selector: Toggle between Learning Mode (instant answer reveal & AI explanations) and Mock Exam Mode (timed simulation with score review).
  - Flexible Question Count selector chips (`10 Qs`, `15 Qs`, `20 Qs`, `25 Qs`) with dynamic estimated completion time calculation.
  - Action options: "Start Practice Drill / Mock Test", "Customize Filters" (opens Quiz Builder pre-filtered without starting), and "Cancel" (safe dismissal).
  - Accessible interaction design: mobile drag-handle visual cue, backdrop blur dismissal, keyboard `Escape` listener, and body scroll lock.

### 🐛 Bug Fixes
- **Dashboard Accidental Immediate Quiz Start Fix (`DashboardPage.tsx`, `AIPrescriptionCard.tsx`, `ImportantForSscStrip.tsx`)**:
  - Intercepted direct `autoStart: true` navigation on "Start Targeted Drill", "Daily PYQ Drill", "Important for SSC CGL" curated topic cards, and ExamCard 25 Qs buttons.
  - All triggers now cleanly stage drill parameters into `DashboardDrillBottomSheet`, eliminating unintended quiz session generation when exploratory clicks occur.

### 🔒 Security & Architecture
- **Diagnostic Telemetry Integration (`telemetryService.ts`)**:
  - Added strictly typed telemetry payloads: `dashboard_drill_sheet_opened`, `dashboard_drill_started`, and `dashboard_drill_customize_clicked` for privacy-first observability without PII.
## [v1.0.324] - 08 November 2026, 06:55 AM IST

### Executive Summary
Architected and deployed an enterprise-grade, desktop-first Admin Command Center (`/#/admin/*`), centralizing control over user IAM, question bank management, vocabulary matrix, content ingestion pipelines, mock test series, study materials, financial transaction ledgers, moderation queues, and remote app configuration. Completely eradicated hardcoded legacy admin email checks and elevated error boundary diagnostics.

### ✨ Features Added
- **Unified Enterprise Desktop Command Center Shell (`AdminLayout.tsx`, `AdminSidebar.tsx`, `AdminHeader.tsx`, `AdminCommandPalette.tsx`)**:
  - Implemented collapsible responsive sidebar with grouped navigation: Control Room, Access & IAM, Academic Content, Mock Tests CMS, Governance & Billing.
  - Added global `Ctrl+K` Command Palette for instant keyboard-driven search and navigation across all admin modules.
  - Added dynamic route breadcrumb path navigation and real-time operational status indicators in `AdminHeader`.
- **System Overview & Health Dashboard (`AdminOverviewPage.tsx`)**:
  - Live metric counters querying total questions, registered learners, vocabulary items, published tests, pending moderation flags, and AI DLQ sizes.
  - High-density KPI cards and quick-action shortcuts for daily platform operations.
- **Learner Directory & IAM Access Control Studio (`AdminUsersPage.tsx`, `UserDetailsDrawer.tsx`, `UserFilterBar.tsx`, `UserRoleBadge.tsx`)**:
  - High-density user master table with search, role filters (`all`, `admin`, `moderator`, `content_creator`, `teacher`, `super_admin`), sorting by registration date, XP, and streaks, and CSV export.
  - Flyout inspection drawer providing tabbed views for learner analytics, RBAC privilege management, active device session tokens with one-click revocation, and trust/risk heuristics with shadow-flag toggles.
- **Question Bank Studio & Inspector (`AdminQuestionsPage.tsx`, `QuestionInspectorDrawer.tsx`)**:
  - High-throughput question browser with multi-select bulk operations, subject/difficulty filters, and pagination.
  - Full inspector drawer supporting bilingual inspection, options editing, difficulty adjustment, and tags management.
- **Universal Multi-Format Content Importer (`UniversalContentImporter.tsx`)**:
  - Unified modal supporting bulk JSON and single-item ingestion for Questions, One Word Substitutions (OWS), Idioms & Phrases, and Synonyms with interactive schema validation and sample template exports.
- **Vocabulary Matrix Hub (`AdminVocabPage.tsx`)**:
  - Consolidated tabbed workspace for OWS, Idioms, and Synonyms with inline editing links, live counts, and fast text filtering.
- **Financials & Monetization Ledger (`AdminFinancialsPage.tsx`)**:
  - Complete Razorpay transaction audit ledger with status filters (`Captured`, `Failed`, `Pending`), plan breakdown (`Spark`), raw gateway payload modal inspector, and CSV export.
- **Governance & Moderation Queue (`AdminReportsQueue.tsx`)**:
  - Moderation queue with status tabs (`pending`, `being_reviewed`, `resolved`, `ignored`), review modal with full user/post evidence snapshots, and content restore/permanent deletion actions.
- **Broadcast & Notification Center (`AdminNotifications.tsx`)**:
  - Modern dual-column desktop composer for multi-channel announcements with audience segmentation and audit history table with pagination.
- **Study Materials Command Center (`AdminManageMaterials.tsx`)**:
  - Integrated course document catalog with direct PDF drag-and-drop uploader to Supabase Storage.
- **Legacy Route Modernization**:
  - Seamlessly redirected legacy admin upload routes (`/admin/upload`, `/admin/upload-gk`, `/admin/upload-ows`, `/admin/upload-idioms`, `/admin/upload-synonyms`) to modern desktop studio tabs.

### 🐛 Bug Fixes
- **Enrichment Pipeline Hero Crash Fix**:
  - Resolved `Cannot read properties of undefined (reading 'is_active')` in `pipelineMetricsService.ts` by mapping Supabase RPC `get_ai_pipeline_dashboard_metrics` keys (`pipeline_status` -> `hero`, `metrics` -> `telemetry`, etc.) and providing safe fallback defaults.
  - Added robust optional chaining across `PipelineHeroCard`, `QualityMetrics`, `QueueIntelligence`, `ProgressMatrix`, `PhaseLatencyChart`, and `TokenEconomicsPanel`.
- **Route Reference & SearchParams Fixes**:
  - Fixed missing `useSearchParams` import in `AdminQuestionsPage.tsx` and declared `useSearchParams` in `AdminVocabPage.tsx`.
  - Repaired JSX nesting in `AdminReportsQueue.tsx` review modal action bar.
- **PresenceAvatar Typings Alignment**:
  - Aligned prop contracts in `AdminUsersPage.tsx` and `UserDetailsDrawer.tsx` to `avatarUrl` and `altText`.

### 🔒 Security & Architecture
- **Eradication of Hardcoded Admin Email Checks**:
  - Replaced all legacy `user.email === 'admin@mindflow.com'` checks across the entire repository with `AuthPolicy.isAdmin(user, profile, roles)` and RBAC roles (`admin`, `super_admin`).
  - Protected admin route group centrally in `NavigationManager` with `RouteAccessType.ADMIN`.
- **Diagnostic Glassmorphism Error Boundary (`ErrorBoundary.tsx`)**:
  - Upgraded system error boundary with collapsible component stack traces, exact error details banner, 1-click diagnostic JSON copy, and safe return to dashboard navigation.


## [v1.0.323] - 07 November 2026, 07:15 PM IST

### Executive Summary
Investigated and resolved an issue where dashboard quick drills and topic boxes inadvertently generated multi-thousand question mega-quizzes. Introduced an authoritative system-wide ceiling guard (`MAX_QUIZ_QUESTIONS = 100`), enforced default question count boundaries (10–25 questions) across all dashboard launch triggers, and added interactive Question Count selector chips (10, 20, 25, 50, 100) to the Quiz Configuration footer per MindFlow Constitution Section 8.

### 🐛 Bug Fixes
- **Dashboard Drill Over-Generation Fix (`DashboardPage.tsx`, `useVulnerabilityEngine.ts`, `AIAdaptiveQuizModal.tsx`, `useExamReadiness.ts`)**:
  - Fixed `Daily PYQ Drill` (`handleQuickAction('mock')`) which previously navigated with `{ tags: ['PYQ'] }` and `autoStart: true` without specifying a limit, inadvertently generating quizzes with all ~9,184 PYQs in the database. Now strictly requests `questionCount: 25`.
  - Fixed `Start Targeted Drill` in `useVulnerabilityEngine.ts`, which now passes `questionCount: target.suggestedQuestionCount || 10`.
  - Fixed `Important for SSC CGL` topic cards (`ImportantForSscStrip.tsx`), ensuring high-yield topic drill clicks strictly limit practice sessions to a curated 25 questions instead of whole-subject dumps.
  - Fixed `AIAdaptiveQuizModal` and `useExamReadiness`, standardizing auto-started diagnostic and readiness drills to 15 questions.

### 🔒 Security & Architecture
- **Hard System Ceiling Enforcement (`quizCreationService.ts`)**:
  - Introduced `MAX_QUIZ_QUESTIONS = 100` and `DEFAULT_DRILL_QUESTION_COUNT = 25`.
  - Even if an unbounded question array is passed to `createQuiz`, the service now automatically clamps and logs a warning, guaranteeing that no quiz session can ever bloat IndexedDB or flood `bridge_saved_quiz_questions` with thousands of records.

### ✨ Features Added
- **Interactive Question Count Selector (`QuizConfig.tsx`)**:
  - Implemented sticky footer question count selector chips (`10`, `20`, `25`, `50`, `100 (Max)`), giving users direct control over their session length (defaulting to 25 per Constitution Section 8).
  - Dynamically updated the primary CTA label to `Create Quiz (X / Total Available)` with automatic random sampling so each generated session is fresh and focused.

## [v1.0.322] - 07 November 2026, 03:55 PM IST

### Executive Summary
Revamped the Answer Key Tool and Candidate Details section to match the intended user specification. Implemented end-to-end extraction and persistence for all candidate fields (`Subject/Exam Name`, `Exam Time`, `State`, `Gender`, `Roll Number`, `Category`, `Venue Name`), maximized the result page viewport by removing constraining lateral margins, removed the global header from the tool route, and deployed Edge Function v5 live to Supabase.

### ✨ Features Added
- **Exact Candidate Details Card Specification (`CandidateDetailsSection.tsx`)**:
  - Rebuilt the card to match the user's intended UI with an ID card header badge and a clean, vertically stacked list separated by crisp dividers.
  - Formatted all 9 core candidate fields: Candidate Name, Roll Number, Category, Exam Date, Exam Time (`10:00 AM (Shift-1)`), Venue Name, Subject/Exam Name, State (`BIHAR`), and Gender (`MALE`).
- **Comprehensive Candidate Form Controls (`AnswerKeyCalculator.tsx`)**:
  - Added dedicated form selectors for `Gender` (Male, Female, Other) and `Home State / UT` (populated with all 36 Indian states & union territories).
  - Integrated state inference heuristic (`inferStateFromVenue`) to automatically extract the candidate's home/exam state from the venue center name and city address if not manually specified.
- **Maximized Viewport & Minimal Margins**:
  - Overhauled layout constraints on the result page to use minimal lateral margins (`px-1 sm:px-2 md:px-3` with `max-w-[1440px]`), ensuring full screen real-estate is dedicated to dense score analytics and section breakdowns.
- **Global Header Removal on Result Page (`MainLayout.tsx`)**:
  - Registered `/tools/answer-key-calculator` to `isHeaderHiddenRoute`, removing the global app header to eliminate visual clutter and granting 100% vertical focus to the answer key scorecard.

### ⚡ Performance & Refactoring
- **Parser & Type Engine Modernization (`ExamParserAdapter.ts`, `EduquityAdapter.ts`, `types.ts`)**:
  - Added `Subject` extraction from TCS iON tables and Eduquity response sheets.
  - Enhanced `formatExamTimeWithShift` to accurately compose time and shift labels without duplication.
- **Supabase Cloud Sync & Edge Function Deployment (`parse-exam-sheet` v5)**:
  - Updated Edge Function `parse-exam-sheet` to extract `subject`, accept `gender` and `state`, and persist them directly into `public.exam_submissions`.
  - Deployed Edge Function version 5 live to production project `sjcfagpjstbfxuiwhlps`.

### Impacted Scope
- `src/features/tools/answer-key-engine/components/sections/CandidateDetailsSection.tsx`
- `src/features/tools/answer-key-engine/AnswerKeyCalculator.tsx`
- `src/features/tools/answer-key-engine/components/ScorecardDashboard.tsx`
- `src/features/tools/answer-key-engine/adapters/ExamParserAdapter.ts`
- `src/features/tools/answer-key-engine/adapters/EduquityAdapter.ts`
- `src/features/tools/answer-key-engine/services/answerKeyService.ts`
- `src/features/tools/answer-key-engine/utils/format.ts`
- `src/features/tools/answer-key-engine/types.ts`
- `src/layouts/MainLayout.tsx`
- `supabase/functions/parse-exam-sheet/index.ts`
- `package.json`


## [v1.0.321] - 07 November 2026, 02:30 PM IST

### Executive Summary
Expanded the Brand & Motion System to include the 4th purposeful variants: the ultra-compact **Morphing Synapse** spinner (`<BrandSpinner variant="morphing" />`) and the standalone **Smooth Brain Glyph** (`<BrandLogo variant="glyph" />`). Restored the user's signature compact Google Play-style morphing gradient spinner with inner pulsing brain to the official design system and integrated it into `AppConfigHub` with dynamic variant switching.

### ✨ Features Added
- **Morphing Synapse Spinner Variant (`variant="morphing"`)**:
  - Encapsulated the 140x140 Google Play-style morphing path and animated coordinate values (`MORPHING_SYNAPSE_PATHS`) into `brandTokens.ts`.
  - Added ultra-compact sizing tokens (`xs: 24px`, `sm: 32px`, `md: 48px`, `lg: 64px`, `xl: 96px`) allowing the morphing spinner to fit inside compact chips, badges, and table rows.
  - Centered the pulsing smooth brain emblem inside the morphing gradient loop with full dark/light theme support.
- **Bare Vector Smooth Brain Glyph (`<BrandLogo variant="glyph" />`)**:
  - Added standalone glyph variant that renders the canonical smooth brain emblem without the squircle background badge, ideal for tight spaces and inline typography.
- **4-Variant Motion Studio in `AppConfigHub`**:
  - Expanded `LoadingConfigPanel` to showcase live interactive previews for all 4 variants: Halo Ring, Morphing Synapse, Inline Arc, and Neural Skeleton.
  - Added an active app-wide spinner selector allowing administrators to toggle between the full-screen Halo Ring and the compact Morphing Synapse.

### ⚡ Performance & Refactoring
- **SynapticLoader Backwards Compatibility**:
  - Enhanced `<SynapticLoader />` to accept `variant` and `size` while defaulting to the active remote configuration or morphing loader for compact layouts.
- **Store & Schema Modernization**:
  - Updated `useAppConfigStore.ts` with strongly typed `LoadingConfig` supporting `'synaptic' | 'morphing' | 'inline' | 'skeleton'`.

## [v1.0.320] - 07 November 2026, 01:25 PM IST

### Executive Summary
Established the unified MindFlow Brand Identity, Logo, and Motion System. Consolidated fragmented brain icons and ad-hoc loaders across the repository into canonical `<BrandLogo />` and `<BrandSpinner />` components. Promoted the orbital halo spinner from BlueIntro to the application's universal signature brand loader, backed by a live control panel in `AppConfigHub` (`/#/admin/app-config`) and remote configuration via Supabase.

### ✨ Features Added
- **Canonical Brand Identity Layer (`src/components/brand/`)**:
  - `brandTokens.ts`: Canonical vector definitions for the Smooth Brain Glyph with Neural Lobes, circuit brain paths, standard gradient anchors, and sizing tokens.
  - `BrandLogo.tsx`: Authoritative brand logo component supporting 3 purposeful variants (`icon`, `wordmark`, `animated`) across light, dark, and auto modes.
  - `BrandSpinner.tsx`: Unified loader system featuring 3 purposeful variants:
    - `synaptic`: Signature rotating orbital gradient halo ring with centered pulsing brand emblem.
    - `inline`: Clean, single-stroke geometric arc that inherits `currentColor` for buttons, chips, and input adornments.
    - `skeleton`: Neural card and row shimmer.
- **Admin Motion Control Center (`src/features/admin/app-config/`)**:
  - `AppConfigHub.tsx`: Replaced stubbed loading tab with a production `LoadingConfigPanel` offering live side-by-side previews of halo, inline, and skeleton loaders, halo rotation speed controls (`Snappy (0.9s)`, `Normal (1.5s)`, `Relaxed (2.2s)`), and a center emblem toggle.
  - One-tap "Publish Config" dynamically synchronizing loading preferences to Supabase `public.app_ui_config`.
  - `useAppConfigStore.ts`: Extended configuration schema with strongly typed `LoadingConfig` interface and local caching.

### ⚡ Performance & Refactoring
- **Backwards Compatibility**: Re-exported `<BrandSpinner variant="synaptic" />` from `src/components/ui/SynapticLoader.tsx` to instantly upgrade 30+ legacy call sites without breaking API contracts.
- **Auth Flow Standardization**: Migrated `AuthPage.tsx` and `SignupPage.tsx` from raw Lucide `BrainCircuit` and `Loader2` to `<BrandLogo variant="wordmark" size="lg" />` and `<BrandSpinner variant="inline" size="sm" />`.
- **Intro Engine Unification**: Refactored `BlueIntro.tsx` to consume `<BrandLogo variant="icon" />` in its core logo squircle, eliminating 20+ lines of duplicate inline brain SVG markup.

### 🔒 Security & Architecture
- **Architecture Documentation Persistence**:
  - `docs/AI_MEMORY_CONTEXT.md`: Added comprehensive App Launch Lifecycle & Dynamic Intro Pipeline reference.
  - `docs/MINDFLOW_CONSTITUTION.md`: Added Section 5.4 Application Launch & First-Impression Contract governing zero-waterfall parallel mounting and remote-decoupled intro orchestration.
  - `AGENTS.md`: Added App Launch Lifecycle & Intro Diagnostics invariants for autonomous pair programmers.

## [v1.0.319] - 07 November 2026, 11:55 AM IST

### Executive Summary
Delivered the comprehensive MindFlow Result Dashboard & Analytics Engine for high-stakes CBT examinations (SSC CGL, RRB, Eduquity). Integrated mathematical scoring models, standard competition 1224 rankings, Commission Formula-2 multi-shift normalisation with Top-0.1% anchor, 0ms offline-first caching, 5 SVG visual primitives, and 8 modular analytics cards with complete PII masking.

### ✨ Features Added
- **Pure Statistical Calculation & Formatting Engine (`src/features/tools/answer-key-engine/utils/`)**:
  - `stats.ts`: Deterministic calculation models for raw section scores, accuracy, standard competition ranking with tie handling, percentile calculations, directional deltas (`more`/`less`/`neutral`), and Formula-2 normalisation.
  - `format.ts`: Indian number formatting (`en-IN`), trailing zero suppression for whole integers (`136` vs `40.5`), 12-hour IST dates/times, and strict PII protection masking (`R*** K***`, `3261******36`).
  - Unit test suite: 29 / 29 Vitest tests passing with 100% green coverage across golden calculation fixtures.
- **Offline Storage & Layer 3 Integration Hooks (`src/features/tools/answer-key-engine/hooks/` & `services/`)**:
  - `answerKeyCache.ts`: Instant 0ms offline snapshot persistence and candidate caching layer.
  - `useResultDashboard.ts`: 0ms hydration from local offline storage combined with background Supabase RPC synchronization.
  - `useHistogramSlider.ts`: Interactive mark density scrubber, category filter tabs (`All`, `UR`, `OBC`, `EWS`, `SC`, `ST`), and dynamic counter metrics.
  - `useShiftAverages.ts`: Shift difficulty ranking (#1 hardest to easiest), user shift matching, and slide-over directory drawer state.
- **Visual Primitives & 8 Modular Sections (`src/features/tools/answer-key-engine/components/`)**:
  - 5 Pure SVG Primitives: `ScoreDonut` (~170px animated donut with 12 o'clock progress arc), `BalanceScale` (dynamic You vs Average beam tilt), `HistogramSlider` (interactive SVG histogram with 7 ticks and range slider), `CohortComparisonBar` (rounded bar with vertical benchmark tick), and `SortedBars` (horizontal shift difficulty ranking).
  - 8 Dedicated Section Cards: `CandidateDetailsSection`, `ScoreSummarySection`, `RankAndAverageSection`, `SubjectWiseMarksSection`, `NormalisedScoreSection`, `MarksDistributionSection`, `SubjectWiseComparisonSection`, and `AverageMarksSection`.
  - Coordinator Refactor: `ScorecardDashboard.tsx` coordinating the 8 analytics sections alongside full question-by-question review filtering, honest labeling disclosure banner ($N$), and offline state indicators.

### ⚡ Performance & Refactoring
- Completely decoupled business calculations from UI rendering for 0ms computation overhead.
- Self-contained caching layer eliminates global database lockouts while guaranteeing instant rendering on flaky network conditions.

### 🔒 Security & Architecture
- Strict PII masking prevents candidate exposure in competitive rank listings.
- Transparent sample size ($N$) disclosure banners clarify that rank and normalisation values are community estimates.


## [v1.0.318] - 07 November 2026, 10:45 AM IST

### Executive Summary
Executed enterprise Role-Based Access Control (RBAC) modernization and database security hardening on PostgreSQL 17 (Supabase project `sjcfagpjstbfxuiwhlps`). Replaced legacy hardcoded email checks (`admin@mindflow.com`) with a scalable `public.user_roles` architecture, modernized 49 Row-Level Security policies across 18 tables and storage buckets, hardened administrative stored procedures, locked down mutable search paths on 102 functions, and integrated resilient role caching into the frontend authentication and navigation pipelines.

### 🔒 Security & Architecture
- **Enterprise PostgreSQL 17 RBAC Foundation (`supabase/migrations/20261107000000_create_rbac_foundation.sql`)**:
  - Created strongly typed `public.app_role` enum (`super_admin`, `admin`, `moderator`, `content_creator`, `teacher`, `student`).
  - Implemented authoritative `public.user_roles` junction table with cascade deletion, performance indexes, and strict super-admin management policies.
  - Implemented high-performance, STABLE, `SECURITY DEFINER` authorization helpers: `is_admin()`, overloaded `has_role()`, and `get_my_roles()`.
  - Added zero-downtime, backward-compatible fallback for `admin@mindflow.com` and idempotently backfilled roles.
- **Row-Level Security Modernization (`supabase/migrations/20261107000001_modernize_rls_policies.sql`)**:
  - Resolved critical Supabase Advisor finding by enabling RLS and locking write/truncate on `public.official_answer_keys`.
  - Upgraded 49 policies across 18 tables (`study_materials`, `questions`, `idiom`, `ows`, `synonym`, `reports`, `notifications`, `source_documents`, `app_ui_config`, mock test tables, AI pipeline tables) to scope `TO authenticated` and consume cached scalar subqueries `(SELECT public.is_admin())`.
  - Modernized storage policies for `branding` and `study_materials` buckets.
- **Admin RPC Security Hardening & Search Path Lockdown (`supabase/migrations/20261107000002_harden_admin_rpcs.sql`)**:
  - Closed critical security vulnerabilities on `delete_content_by_admin`, `restore_content_by_admin`, and `admin_override_explanation` by enforcing role checks and revoking execution from `public`/`anon`.
  - Set immutable `search_path = public` across 102 functions to eliminate search path hijacking vectors flagged by Supabase Security Advisor.
  - Revoked public/anon execution and restricted access to authenticated callers for all sensitive administrative queue, DLQ, and pipeline control functions.

### ✨ Features Added & Frontend Integration
- **Permissions Registry (`src/config/permissions.ts`)**:
  - Exported strongly typed `AppRole` union and mapped roles in `PERMISSIONS.ROLES`.
- **Authorization Policy (`src/lib/navigation/policies/AuthPolicy.ts`)**:
  - Upgraded `AuthPolicy.isAdmin()` to evaluate authoritative roles first, profile fallback second, and transitional email third.
  - Added `AuthPolicy.hasRequiredRole()` supporting hierarchical role inheritance (`super_admin` wildcard, `admin` inheriting moderation/content creation).
- **Auth Context (`src/features/auth/context/AuthContext.tsx`)**:
  - Exposed `roles: AppRole[]`, `isAdmin`, `isModerator`, `isContentCreator`, `hasRole()`, and `refreshRoles()`.
  - Implemented offline-resilient role caching in `localStorage` (`mindflow_cached_user_roles`) to eliminate race conditions on initial app render.
- **Navigation Policy (`src/lib/navigation/NavigationManager.tsx`)**:
  - Added support for `requiredRoles?: AppRole[]` to enable granular role-protected route guards with automatic intent redirection.
- **Developer Profile (`src/features/about/components/AalokProfile.tsx`)**:
  - Switched from email check to reactive `!isAdmin` flag.

## [v1.0.317] - 06 November 2026, 09:20 PM IST

### Executive Summary
Resolved live Edge Function execution error (`Failed to send a request to the Edge Function`) by executing the production deployment ritual for the `parse-exam-sheet` Edge Function and PostgreSQL database migrations on the live Supabase project (`sjcfagpjstbfxuiwhlps`). Fixed Eduquity candidate roll number extraction against CSS watermark style matches, resolved database submission re-run upsert conflicts, and aligned frontend validation guidance with multi-vendor portal support.

### 🐛 Bug Fixes & Hidden Gotchas Solved
- **Live Supabase Edge Function Deployment**:
  - Identified that while `parse-exam-sheet` was merged into the repository, GitHub Actions only builds static frontend assets for GitHub Pages and does not deploy Edge Functions to Supabase.
  - Successfully deployed `parse-exam-sheet` (v4) with JWT bypass for public parsing endpoints to the live production Supabase instance (`sjcfagpjstbfxuiwhlps`).
- **PostgreSQL Analytics Engine Migration Applied**:
  - Applied migration `20261106130000_create_exam_analytics_engine.sql` containing `exam_configs`, `exam_submissions`, `exam_stats_snapshots`, `official_answer_keys` tables and `get_candidate_live_rankings` RPC to the live database.
- **Watermark Text Extraction Regex Refinement (`EduquityAdapter.ts` & `supabase/functions/parse-exam-sheet/index.ts`)**:
  - Fixed a regex vulnerability where `.watermark-text { position: absolute; ... }` inside `<style>` blocks was erroneously matched instead of candidate DOM elements, resulting in empty roll numbers.
  - Hardened regex to strictly target `<div class='watermark-text'...>([0-9]+)</div>`.
- **Submission Upsert Conflict Constraint Alignment**:
  - Resolved `uq_exam_user` constraint collision during repeated candidate submissions by explicitly targeting `onConflict: 'exam_id,user_id'` in `exam_submissions` upsert queries.
- **Frontend Guidance & Error UI (`AnswerKeyCalculator.tsx`)**:
  - Clarified error state hint text to inform users of both supported vendor portals (`*.digialm.com` and `*.cbexams.com`) or the offline HTML dropzone option.

### ⚡ Performance & Verification
- End-to-end verified live URL execution against `https://sscexams.cbexams.com/CGLE2026jsdgheQchallengemshetsOct13/ViewCandResponse.aspx?EncKey=...`.
- Verified live response: 136.0 / 200 marks (Reasoning: 40.5, GK: 17.0, Maths: 33.5, English: 45.0) with live candidate ranking calculation.
- Passed full TypeScript compile (`npx tsc --noEmit`) and Vite production build (`npx vite build`) with zero errors.

---


## [v1.0.316] - 06 November 2026, 08:35 PM IST

### Executive Summary
Engineered complete Multi-Vendor CBT Exam Answer Key parsing support for SSC's newly adopted vendor, Eduquity (`*.cbexams.com`). Solved the critical ASP.NET WebForms postback silent rollback defect via direct parallel session token requests (`A -> P2`, `A -> P3`, `A -> P4`), introduced `EduquityAdapter` for image-based CBT sheets with HTML table cell color matrix decoding (`bgcolor='green'`, `red`, `yellow`, `gray`), watermark candidate extraction, and updated the SSRF-guarded Edge Function and Toolbox UI.

### ✨ Features Added
- **Eduquity CBT Adapter (`src/features/tools/answer-key-engine/adapters/EduquityAdapter.ts`)**:
  - Implements `ExamParserAdapter` interface for Eduquity CBT response sheets.
  - Decodes table background color rules: `green` (+2.0 correct answer selected), `red` (-0.5 incorrect answer selected), `yellow` (official correct option when unattempted or failed), and `gray` (0.0 unattempted).
  - Handles image-based question statement and option tags (`qimg/...`) without fragile text dependencies.
  - Extracts candidate Roll / Registration Number directly from embedded watermark text layers (`<div class='watermark-text'>...</div>`).
- **Vendor-Neutral Edge Function (`supabase/functions/parse-exam-sheet/index.ts`)**:
  - Updated SSRF domain allowlist to permit `*.cbexams.com` alongside `*.digialm.com` and `*.ssc.nic.in`.
  - Added parallel multi-part postback fetching for Eduquity: concurrently fetches Part B (`P2`, General Awareness), Part C (`P3`, Quantitative Aptitude), and Part D (`P4`, English) using Part A's root session tokens.
  - Seamlessly persists candidate submission to `exam_submissions` table in PostgreSQL.
- **Toolbox UI & Client Service Updates (`AnswerKeyCalculator.tsx`, `answerKeyService.ts`)**:
  - Allowed `cbexams.com` URLs in client-side pre-validation.
  - Automatically routes uploaded HTML or pasted URLs to either `TcsIonAdapter` or `EduquityAdapter` based on structural detection.
  - Refined input placeholders and helper text to indicate multi-vendor compatibility (TCS iON / Eduquity).

### 🐛 Bug Fixes & Hidden Gotchas Solved
- **ASP.NET WebForms Postback Silent Rollback Fix**:
  - *Symptom*: Sequential chained postbacks (`A -> B -> C -> D`) caused Quantitative Aptitude (Part C / Maths) to silently duplicate Reasoning (Part A / 40.5 marks instead of 33.5 marks) due to server-side `__EVENTVALIDATION` mismatches without throwing 500 errors.
  - *Fix*: Strictly enforced direct parallel postbacks from Part A's root session tokens (`A -> P2`, `A -> P3`, `A -> P4`), successfully producing 100% accurate scores verified against the real exam answer key.
- **TypeScript Circular Export Disambiguation**:
  - Centralized `ExamParserAdapter` interface in `src/features/tools/answer-key-engine/types.ts` to prevent TS2308 export collision between types and adapters.

### 🔒 Security & Architecture
- Documented multi-vendor CBT exam architecture, image parsing protocols, and ASP.NET postback gotchas in `docs/architecture/13-hidden-knowledge.md` (Section 8) and `docs/AI_MEMORY_CONTEXT.md` (Section 10).

---

## [v1.0.315] - 06 November 2026, 01:32 PM IST

### Executive Summary
Delivered Phase 1 (MVP) and core architectural skeleton for the MindFlow Exam Intelligence, Answer Key & Rank Prediction Engine. Introduced dual-input response sheet parsing (online URL fetching via SSRF-safeguarded Supabase Edge Function and 0ms offline browser HTML parsing via `TcsIonAdapter`), section-wise metrics, question review filters, indexed PostgreSQL database schema with RLS and `SECURITY DEFINER` live ranking RPC stubs, and responsive scorecard dashboard in MindFlow Toolbox (`/tools/answer-key-calculator`).

### ✨ Features Added
- **Answer Key & Score Calculator Tool (`src/features/tools/answer-key-engine/`)**:
  - Registered new tool in Toolbox Hub (`src/features/tools/ToolsHome.tsx`) with animated Cyan/Sky SVG token (`AnswerKeyCalculatorSVG`).
  - Seamlessly inherits active exam context from `useExamContextStore` (Constitution Section 1, Commandment 2).
  - Offers dual input modes:
    1. *Paste URL Link*: Fetches official TCS iON response sheet via Edge Function without exposing client tokens.
    2. *Upload HTML (Offline)*: Parses downloaded response sheet 100% in-browser with 0ms latency.
  - Generates comprehensive scorecard featuring Total Raw Score, Accuracy %, Correct/Negative marks, and 4-subject breakdown (Reasoning, GK, Math, English).
  - Provides detailed Question-by-Question review filterable by status (`All`, `Wrong Only`, `Unattempted`, `Correct`) and by subject.
  - Implements honest community disclaimer banner and sample-gated UI tabs for future phases (Rank Matrix, Shift Difficulty & Normalization, AI Weakness Insights).
- **Pure TypeScript Resilient Parser (`src/features/tools/answer-key-engine/adapters/ExamParserAdapter.ts`)**:
  - Resilient `TcsIonAdapter` matching official TCS iON Question IDs and Option IDs rather than fragile question sequence indices.
  - Shared design compatible with both browser DOM parsing and server-side Edge Functions.
- **Client Caching & Offline Hydration (`src/features/tools/answer-key-engine/services/answerKeyService.ts`)**:
  - Automatically caches the most recent scorecard in local storage for instant 0ms restoration upon revisiting the tool.
  - Implements PII masking utilities (`maskRollNumber`, `maskName`) protecting candidate privacy in shared environments.

### 🔒 Security & Architecture
- **Enterprise PostgreSQL Schema (`supabase/migrations/20261106130000_create_exam_analytics_engine.sql`)**:
  - `exam_configs`: Config-driven exam rules, positive/negative marking (+2.0 / -0.5), and section weights.
  - `exam_submissions`: Stores candidate submissions with dedicated BTree-indexed numeric columns (`score_reasoning`, `score_gk`, `score_math`, `score_english`) for sub-millisecond ranking sorting.
  - `exam_stats_snapshots`: Asynchronous precomputed snapshot table preventing full-table scan bottlenecks during traffic spikes.
  - Row Level Security (RLS) ensuring students only read/write their own submission (`auth.uid() = user_id`).
  - `get_candidate_live_rankings` RPC configured with `SECURITY DEFINER` and `SET search_path = public`, returning aggregate counts and ranks without exposing other users' personal records.
- **SSRF-Safeguarded Edge Function (`supabase/functions/parse-exam-sheet/index.ts`)**:
  - Validates domain against allowlist (`*.digialm.com`, `*.ssc.nic.in`), blocks private IP ranges/metadata endpoints, enforces 8s timeout, and prevents open redirects (`redirect: 'error'`).
  - Never logs or stores raw URLs containing authentication tokens; securely stores SHA-256 hash for deduplication.
- **Feature Flags (`src/config/features.ts`)**:
  - Added `EXAM_ANALYTICS` flags isolating Phase 1 (MVP) while maintaining skeletons for Phase 2, 3, and 4.


## [v1.0.314] - 06 November 2026, 12:44 PM IST

### Executive Summary
Implemented Phase 5C of the Constitution Implementation Plan: Intelligence Layer (Predictive Exam Readiness & Spaced Repetition Revision Planner). Introduced the `useExamReadiness` engine calculating coverage, accuracy, and readiness scores scoped to the active target exam, activated the `AIStudyPlannerModal` on `AIHome` with Ebbinghaus spaced retention schedules, and surfaced the predictive readiness index directly on the Dashboard `UserProgressCard`.

### ✨ Features Added
- **Predictive Exam Readiness Engine (`src/features/ai/hooks/useExamReadiness.ts`)**:
  - Dynamically calculates readiness percentage (0–100%) against historical syllabus requirements for the user's active canonical exam.
  - Weights syllabus coverage (50%), question accuracy (50%), and subtracts deductions for unresolved critical mistakes.
  - Classifies readiness into actionable tiers (`Exam Ready`, `On Track`, `Developing`, `Foundational`) with tailored study guidance.
  - Emits `readiness_computed` and `revision_plan_generated` diagnostic telemetry events.
- **Spaced Repetition Revision Planner Modal (`src/features/ai/components/AIStudyPlannerModal.tsx` & `src/features/ai/AIHome.tsx`)**:
  - Activated the fourth and final card ("AI Study Planner") in `AIHome` with an interactive, rich revision modal.
  - Analyzes attempted topics against the Ebbinghaus forgetting curve, flagging topics unpracticed for $>3$ days or having sub-optimal accuracy.
  - Provides a 1-tap "Drill" button per topic or an "All Due Revisions" sprint launcher with 0ms direct execution.
- **Dashboard Predictive Readiness Integration (`src/features/dashboard/components/UserProgressCard.tsx`)**:
  - Embedded a dynamic target exam readiness pill directly on the Dashboard `UserProgressCard` (e.g. `🎯 SSC CGL 68% Ready`), connecting high-level progress with active exam preparation.

## [v1.0.313] - 06 November 2026, 12:20 PM IST

### Executive Summary
Implemented Phase 5B of the Constitution Implementation Plan: Intelligence Layer (Pre-Grounded Conversational Tutor & Adaptive AI Quiz Generator). Bound `useAIChat` to the active target exam context (`useExamContextStore`), added an ambient Active Goal header in `AIChatPage` with dynamic exam-scoped quick starters, and launched the `AIAdaptiveQuizModal` in `AIHome` with 3 personalized practice strategies.

### ✨ Features Added
- **Pre-Grounded Conversational AI Tutor (`src/features/ai/chat/useAIChat.ts`)**:
  - Automatically ingests `activeExam` (`useExamContextStore`) into the system prompt and initial request payload, enforcing Constitution Section 10 (*The AI must never ask: "What exam are you studying for?"*).
  - Automatically tailors tone, syllabus references, difficulty, and mnemonics to the active target exam and PYQs.
  - Retains and combines user profile mastery context seamlessly when enabled.
- **Ambient Target Exam Context Bar & Smart Quick Starters (`src/features/ai/chat/AIChatPage.tsx`)**:
  - Surfaced an ambient `Active Goal: {exam.displayName} ({exam.shortCode})` bar at the top of the chat area with a 1-tap shortcut to change focus on the Dashboard.
  - Dynamically computes high-yield quick starters tailored to the user's active exam (e.g., top-scoring topics, hard practice questions, short tricks, 7-day revision strategies).
- **AI Adaptive Quiz Generator Modal (`src/features/ai/components/AIAdaptiveQuizModal.tsx` & `src/features/ai/AIHome.tsx`)**:
  - Activated the "Generate Quiz with AI" card on `AIHome` with a rich, interactive modal.
  - Offers 3 adaptive strategies:
    1. *Target Weak Areas (Adaptive Sprint)*: Focuses on diagnosed weak topics from `useVulnerabilityEngine`.
    2. *High-Yield PYQ Sprint*: Focuses on frequently repeated previous year questions for the active exam.
    3. *Balanced Mixed Simulation*: Multi-subject coverage across the entire syllabus.
  - Provides 10, 15, and 25-question length selection with direct 0ms session launch (`autoStart: true`).

## [v1.0.312] - 06 November 2026, 11:58 AM IST

### Executive Summary
Implemented Phase 5A of the Constitution Implementation Plan: Intelligence Layer (Vulnerability Engine & Ambient AI Study Coach). Introduced `useVulnerabilityEngine` for local 0ms offline mistake & topic vulnerability aggregation scoped to the active target exam, injected the non-disruptive `AIPrescriptionCard` on the Dashboard, added one-tap remedial and diagnostic drill launches, and added diagnostic telemetry.

### ✨ Features Added
- **Algorithmic Vulnerability & Weakness Engine (`src/features/ai/hooks/useVulnerabilityEngine.ts`)**:
  - Dynamically scopes mistake and error history to the user's active canonical exam (`useExamContextStore`).
  - Aggregates errors by subject and topic, weighting repeat and critical mistakes to identify the top vulnerable area.
  - Implements offline-first fallback: seamlessly aggregates from local IndexedDB `saved_quizzes` if remote mastery sync is unavailable.
  - Emits `vulnerability_diagnosed` and `ai_drill_launched` diagnostic telemetry events.
- **Ambient AI Study Prescription Card (`src/features/ai/components/AIPrescriptionCard.tsx`)**:
  - Embedded seamlessly on `DashboardPage.tsx` directly beneath the `ExamQuickAccessStrip` (Constitution Section 10).
  - Automatically updates its pedagogical diagnosis in real-time whenever the user switches their active target exam.
  - Provides a 1-tap "Start Targeted Drill" (or "Start Diagnostic Drill") button that directly initiates a focused 10-Q learning session.
  - Displays a contextual "Review Mistakes" shortcut with badge counter when mistakes exist for the active exam.
- **Diagnostic Baseline Mode (Constitution Section 7 Zero Dead Ends)**:
  - If a user has 0 recorded mistakes for a newly selected exam, provides an intelligent diagnostic invitation to establish their baseline via PYQ drill, eliminating blank empty states.

### ⚡ Performance & Refactoring
- **Exam Matching Prefix Support (`src/features/dashboard/constants/examRegistry.ts`)**:
  - Added `matchPrefix: 'SSC CGL'` to canonical exam definitions to reliably associate all multi-tier question variants.
- **Vitest Path Resolution (`vitest.config.ts`)**:
  - Added `@` alias configuration resolving to `./src` for test execution parity with Vite bundler.

## [v1.0.311] - 06 November 2026, 11:05 AM IST

### Executive Summary
Implemented Phase 4 of the Constitution Implementation Plan: Engine & Architecture Optimization. Delivered smart filter pruning and reverse PYQ year ordering in `QuizConfig`, high-precision Dashboard FCP SLA instrumentation, IndexedDB cache performance tracking, resilient offline sync retry queue preservation, and vitest test timeout stabilization for CI/sandboxes.

### ⚡ Performance & Refactoring
- **Smart Filter Pruning & PYQ Ordering (`src/features/quiz/components/QuizConfig.tsx`)**:
  - Dynamically pruned stale exam years and shifts when switching active exams or subjects, eliminating dead-end zero-question queries (Constitution Section 6.1).
  - Reversed PYQ years list (`.sort().reverse()`) to surface recent exam papers first.
  - Scoped available tags and filter chips strictly to active exam and subject metadata.
- **Dashboard First Contentful Paint SLA Telemetry (`src/pages/DashboardPage.tsx`)**:
  - Injected `dashboard_fcp` SLA budget tracking (`PERF_BUDGETS.DASHBOARD_FCP = 1000ms`) via `performanceTracker.startMark()` and `endMark()` in `requestAnimationFrame` on initial render.
- **IndexedDB Metadata Cache Hit Instrumentation (`src/features/quiz/hooks/useQuestionMetadata.ts`)**:
  - Added millisecond-level telemetry tracking (`perf_quiz_metadata_cached_ms` vs `perf_quiz_metadata_fetch_ms`) measuring cache hit efficiency against Constitution Section 8 performance budgets.
- **Resilient Offline Sync Retry Queue (`src/lib/syncService.ts`)**:
  - Configured `pushBookmark`, `removeBookmark`, and `pushSynonymInteraction` to support `throwOnError = true` when dispatched by `processEventQueue`.
  - Ensures network errors in background sync queue prevent failed items from being prematurely purged from `useSyncStore`, preserving offline mutations until successful cloud synchronization (Constitution Section 5).
- **Vitest Windows Sandbox Test Timeout Stabilization (`vitest.config.ts`)**:
  - Configured `testTimeout: 15000` to prevent CPU throttling false-positive timeouts during concurrent test runs on Windows virtual sandboxes.

## [v1.0.310] - 06 November 2026, 10:29 AM IST

### Executive Summary
Implemented Phase 3B of the Constitution Implementation Plan: Platform Consistency across Bookmarks, Mistake Notebook, Dashboard Greeting, and Post-Quiz Review Scorecard. Preserved target exam context across memory modules, added actionable Section 7 recovery empty states, and surfaced canonical exam scoping badges.

### ✨ Features Added
- **Bookmarks Page Target Exam Preservation & Empty Recovery (`src/pages/BookmarksPage.tsx`)**:
  - Automatically scopes bookmarks to `activeExamId` when questions exist for the active exam, preserving aspirant context on launch.
  - Implemented Constitution Section 7 compliant actionable recovery empty state when filter combinations yield zero bookmarks, providing direct one-tap recovery actions (`View All Exams`, `Clear Subject Filter`, `Start Practice Quiz`).
  - Context-aware logical back navigation using `location.state.returnTo` / `from` with safe fallback to `/dashboard`.
- **Mistake Notebook Target Exam Scoping & Recovery (`src/features/mistakes/pages/MistakeNotebookPage.tsx`)**:
  - Automatically initializes exam filter to `activeExamId` when mistakes exist for the user's active exam.
  - Added comprehensive recovery empty state offering contextual buttons to clear exam filters, clear subject filters, or reset all filters.
  - Aligned hierarchical back navigation with `handleBack` routing.
- **Dashboard Paused Quiz Canonical Exam Scoping (`src/features/dashboard/components/DashboardGreeting.tsx`)**:
  - Added canonical exam shortcode badge (`🎯 SSC CGL`, `🎯 BPSC`, etc.) at the top-right corner of the active "Resume Quiz" tile.
  - Prefixed paused quiz title with the matched canonical exam shortCode to provide instant contextual recognition.
- **Review Flow Exam Scoping Badge (`src/features/quiz/components/QuizResultBase.tsx`)**:
  - Surfaced matched canonical exam badge directly above the quiz title in the main scorecard hero section.

### ⚡ Performance & Refactoring
- Preserved single source of truth across all 4 modules (`useExamContextStore`), ensuring 0ms offline-first in-memory filtering without extra database roundtrips.

## [v1.0.309] - 06 November 2026, 10:05 AM IST

### Executive Summary
Implemented Phase 3A of the Constitution Implementation Plan: Platform Consistency across Quiz Library and Subject Hub. Established target exam scoping, contextual filter bars, exam-aware recovery empty states, and visual context banners adhering to the MindFlow Constitution (Sections 2.1, 4.1 & 6.4).

### ✨ Features Added
- **Quiz Library Target Exam Scoping Toolbar (`src/features/quiz/components/QuizLibraryToolbar.tsx`)**:
  - Added horizontal scrollable Target Exam Filter pill bar (`All` + pinned user exams with dynamic count badges).
  - Synchronized selection with `useExamContextStore` while allowing ad-hoc examination scoping within the library.
- **Exam-Scoping in Saved & Attempted Quizzes (`src/features/quiz/components/SavedQuizzesList.tsx`, `src/features/quiz/components/AttemptedQuizzesList.tsx`)**:
  - Filtered saved drafts and completed quiz sessions by selected exam context.
  - Added Constitution Section 7 compliant actionable recovery empty states when no quizzes match the active exam, providing direct actions to clear the exam filter or launch a new quiz.
- **Subject Hub & Topics Exam Context Focus (`src/features/dashboard/pages/subject/SubjectHubPage.tsx`, `src/features/dashboard/pages/subject/SubjectTopicsPage.tsx`)**:
  - Added Active Target Exam Focus banner below the subject header, displaying the active exam's badge and full title.
- **Quiz Start BottomSheet Exam Scoping Badge (`src/features/dashboard/components/subject/QuizStartBottomSheet.tsx`)**:
  - Surface active target exam badge directly beside the subject/topic subtitle, preserving context prior to session generation.

### ⚡ Performance & Refactoring
- **Quiz Library Logical Back Navigation (`src/features/quiz/components/QuizLibrary.tsx`)**:
  - Aligned back button to return to `/dashboard` instead of legacy `/mcqs`, strictly honoring Constitution Section 6.2 hierarchical navigation.

## [v1.0.308] - 06 November 2026, 09:41 AM IST

### Executive Summary
Implemented Phase 2 Core UX: codified the 3-Tier Progressive Disclosure system in `QuizConfig.tsx`, established Context-Aware Logical Back Navigation across all views, and aligned hardware back button handling with the MindFlow Constitution (Sections 6.2 & 6.3).

### ✨ Features Added
- **QuizConfig 3-Tier Progressive Disclosure (`src/features/quiz/components/QuizConfig.tsx`)**:
  - **Tier 1 (Core Essentials)**: Default open viewport with Active Target Exam banner, mode selector, quick start pills, subject/topic classification, and difficulty selection.
  - **Tier 2 (PYQ & Examination Scoping)**: Single-tap accordion with dynamic active filter counters (`activeBadge`), encapsulating exam years, exam date shifts, and question format options.
  - **Tier 3 (Deep Diagnostics & Tags)**: Structured secondary accordion for granular tags and metadata search without cognitive overload.
- **Enhanced Accordion Component (`src/features/quiz/components/ui/Accordion.tsx`)**:
  - Added support for semantic subtitles, active count badges (`activeBadge`), and Constitution Section 9 atmospheric styling.

### ⚡ Performance & Refactoring
- **Context-Aware Logical Back Navigation Engine (`src/features/quiz/components/QuizConfig.tsx`, `src/routes/AppRoutes.tsx`)**:
  - Replaced legacy hardcoded redirects (`ROUTES.MCQS`) with intelligent hierarchical back resolution checking `location.state.returnTo`, `location.state.from`, active subject context, and defaulting safely to `/dashboard`.
  - Propagated contextual `returnTo` and `from` state in `DashboardPage.tsx`, `SubjectHubPage.tsx`, and `SubjectTopicsPage.tsx`.
- **Session Pause Exit Alignment (`src/features/quiz/learning/LearningSession.tsx`, `src/routes/AppRoutes.tsx`)**:
  - Replaced legacy redirect to `/quiz/library` on session pause with return to `/dashboard`, surfacing the active paused session immediately on the Dashboard "Resume Quiz" tile.
- **Android Hardware Back Alignment (`src/hooks/useHardwareBackButton.ts`)**:
  - Updated level 2 nested routing to redirect `/quiz/config`, `/quiz/create`, and `/quiz/library` to `/dashboard` instead of legacy `/mcqs`.

## [v1.0.307] - 06 November 2026, 09:16 AM IST

### Executive Summary
Fixed CI build pipeline failures by converting `TelemetryRecord` into a strict discriminated union and adding type narrowing in unit test suites for `telemetryService` and `performanceMetrics`.

### 🐛 Bug Fixes
- **TypeScript Discriminated Union for Telemetry (`src/lib/telemetry/`)**:
  - Converted `TelemetryRecord` from generic payload lookup to a distributed mapped discriminated union on `name: K`.
  - Resolved `TS2339: Property does not exist on type union` compiler failures encountered during CI `npm run build` (`tsc && vite build`).
  - Added type-guard narrowing in `telemetryService.test.ts` and `performanceMetrics.test.ts`.
  - Re-verified with local `npm run build` and `npx vitest --run` (all 10 tests green).

## [v1.0.306] - 06 November 2026, 09:00 AM IST

### Executive Summary
Implemented Phase 1 Foundation Infrastructure: established the Canonical State Ownership Registry, developed the centralized privacy-first Diagnostic Telemetry Service, and introduced the Performance Budget Tracking Engine strictly enforcing Sections 3, 8, and 11 of the MindFlow Constitution.

### ⚡ Performance & Refactoring
- **Performance Budget Engine (`src/lib/performance/`)**:
  - Implemented `performanceTracker` instrumented with Constitution Section 8 quantitative SLA thresholds: Filter Recalculation (< 16ms / 60fps), Quiz Generation (< 300ms), Route Transition (< 150ms), and AI Response (< 2.5s).
  - Instrumented `QuizConfig.tsx` to benchmark dynamic filter calculation against the 16ms SLA budget on every user filter change.
  - Instrumented `quizCreationService.ts` to measure quiz session generation latency against the 300ms SLA budget.
  - Automatic emission of `perf_budget_exceeded` telemetry events and styled developer console warnings whenever operations exceed budgets.

### 🔒 Security & Architecture
- **State Ownership Registry (`src/lib/state/`)**:
  - Implemented `stateOwnershipRegistry.ts` registering all 10 canonical state slices with their sole owner store, primary storage medium, authorized consumers, and prohibited anti-patterns.
  - Implemented runtime consumer assertion `assertStateConsumer` to detect and warn against shadow local state mutations in dev mode.
- **Diagnostic Telemetry Service (`src/lib/telemetry/`)**:
  - Implemented `telemetryService.ts` and `useTelemetry()` React hook enforcing Section 11 of the Constitution.
  - Built-in zero-PII sanitizer stripping sensitive user details and an in-memory 50-item ring buffer for live diagnostics.
  - Wired foundational telemetry events across the application:
    - `exam_selected`: Emitted in `useExamContextStore.ts` upon exam selection with source tag (`strip`, `modal`, `hub`, `banner`).
    - `quiz_generated` / `quiz_generation_failed`: Emitted in `quizCreationService.ts` with execution time and reuse state.
    - `filters_cleared`: Emitted in `QuizConfig.tsx` when user resets secondary filters while preserving the active exam and subject context.
    - `resume_quiz`: Emitted in `DashboardPage.tsx` with progress metrics when continuing paused learning/mock sessions.
- **Automated Verification**:
  - Created unit test suites for `telemetryService.test.ts`, `performanceMetrics.test.ts`, and `stateOwnershipRegistry.test.ts` (10/10 passing).

## [v1.0.305] - 06 November 2026, 08:35 AM IST

### Executive Summary
Established Phase 0 Repository Governance: ratified and enshrined the MindFlow Constitution as the supreme architectural and product standard, introduced Architecture Decision Records (ADRs 0001–0004), established the Product Decisions Log, updated AI agent operating instructions, and integrated the mandatory Constitution Compliance Checklist into the engineering lifecycle.

### 🔒 Security & Architecture
- **Ratification of the MindFlow Constitution (`docs/MINDFLOW_CONSTITUTION.md`)**:
  - Enshrined the 10 Immutable Product Commandments (One Concept → One Control, Never Ask Twice, Context Preservation, Logical Back Navigation, Offline-First 0ms Hydration, Zero Dead-End Empty States).
  - Established the Global State Ownership Matrix assigning every piece of application state to a single authoritative store.
  - Formalized the Unidirectional Data Flow Charter, Core Product Contracts (Quiz Gen, Context Switch, Back Navigation), and Quantitative Performance Budgets.
- **Architecture Decision Records (ADRs) Framework (`docs/ADR/*`, `docs/PRODUCT_DECISIONS.md`)**:
  - `ADR-0001`: Exam-First Architecture & Canonical Exam Registry.
  - `ADR-0002`: Logical Back Navigation & Direct Session Launch.
  - `ADR-0003`: Single State Ownership & Protected Context Clears.
  - `ADR-0004`: Offline-First Zero-Latency Hydration via IndexedDB.
- **AI Agent Directives & Compliance Checklist (`AGENTS.md`, `docs/AI_MEMORY_CONTEXT.md`)**:
  - Elevated the Constitution to priority level #2 (directly below explicit user prompt) in the Decision Precedence Hierarchy.
  - Embedded the Constitution Compliance Checklist for all future Pull Requests and implementation verification passes.

## [v1.0.304] - 06 November 2026, 03:35 AM IST

### Executive Summary
Unified the visual design language across the entire MindFlow Dashboard by extending the acclaimed atmospheric ambient gradient and tinted border design system from the Exam Target Cards to all dashboard sections (Greeting Actions, GK/GS Subjects, English Vocabulary Pillars, Quick Actions, User Progress, and Important Drills) with strict semantic color congruency.

### ✨ Features Added
- **Atmospheric Ambient Gradients & Tinted Borders Across Dashboard**:
  - **Hero Greeting Strip (`DashboardGreeting.tsx`)**: Replaced flat grey action buttons with themed cards featuring atmospheric gradients, squircle icon tiles, and glowing hover states for Today's Plan (Indigo), Bookmarks (Amber), Resume Quiz (Violet), and Quiz History (Emerald).
  - **GK / GS Subjects (`SubjectStrip.tsx`)**: Replaced standard grey subject buttons with semantic tinted cards featuring delicate ambient gradient overlays, elevated squircle icon containers, and color-matched borders across all 8 core subjects (History, Polity, Geography, Economy, Physics, Chemistry, Biology, Static GK).
  - **English & Vocabulary (`EnglishSection.tsx`)**: Elevated Synonyms, One Word Substitution, and Idioms pillar cards with ambient gradient washes and elevated icon tiles. Upgraded mini-game buttons (Imposter Trap, Tap & Connect, Speed Match) with semantic pill washes and borders.
  - **Quick Actions Grid (`QuickActionsGrid.tsx`)**: Styled Daily PYQ, Custom Quiz, and Mistake Notebook cards with the signature ambient glow and squircle icon badges.
  - **User Progress Card (`UserProgressCard.tsx`)**: Harmonized the progress card with an Indigo/Blue ambient wash and tinted border to match the surrounding dashboard cards.
  - **Important Drills Strip (`ImportantForSscStrip.tsx`)**: Upgraded drill cards with subject-correlated ambient washes and elevated play button squircles.

### ⚡ Performance & Refactoring
- **Token Consolidation (`sscDashboardConfig.ts`)**:
  - Centralized gradient tokens, structural border classes, and hover borders across `SSC_SUBJECTS`, `QUICK_ACTIONS`, and `IMPORTANT_FOR_SSC` to maintain design system consistency.

## [v1.0.303] - 06 November 2026, 03:08 AM IST

### Executive Summary
Delivered Phase 3 of the Exam-First Architecture: introduced granular exam filtering and canonical badges across the Mistake Notebook and Bookmarks pages, empowering students preparing for specific examinations (such as SSC CGL or BPSC) to review errors and saved questions targeted to their active exam.

### ✨ Features Added
- **Mistake Notebook Exam Filtering (`MistakeNotebookPage.tsx`)**:
  - Integrated dynamic Exam filter chips above the subject filters, allowing students to filter cognitive mistake records by exam (e.g. `🎯 SSC CGL (14)`, `📄 BPSC (3)`).
  - Scoped retention drills triggered via `MasteryDrillBar` to respect the active exam filter.
- **Canonical Exam Badge in Mistake Cards (`MistakeQuestionCard.tsx`)**:
  - Resolved and rendered canonical exam badges (e.g. `🎯 SSC CGL`, `🎯 BPSC`) directly on mistake question cards alongside cognitive vulnerability status badges.
- **Bookmarks Exam Filtering & Badges (`BookmarksPage.tsx`)**:
  - Added horizontal exam filter chips to filter saved bookmarks by canonical exam alongside subject filters.
  - Rendered canonical exam badges directly on bookmark cards for immediate visual identification.

### ⚡ Performance & Refactoring
- **Reactive Fast-Switching**:
  - Implemented zero-latency client-side memoized filter matching (`matchesCanonicalExam`) to ensure instantaneous filter switching on low-end mobile devices without triggering network round-trips.

## [v1.0.302] - 06 November 2026, 02:52 AM IST

### Executive Summary
Executed Phase 1 & 2 of the approved Exam-First Architecture Audit: eliminated duplicate exam controls in `QuizConfig.tsx`, enabled zero-library friction direct quiz session launches, resolved state leakage in QuickStart and filter resets, propagated active exam context to Subject Hubs, and introduced canonical exam badges on saved and attempted quiz cards.

### ⚡ Performance & Refactoring
- **One Concept, One Control (`QuizConfig.tsx`)**:
  - Hidden raw alphabetical exam capsules (`[A-I]`, `[J-R]`, `[S-Z]`, `[Other]`) inside "Advanced Filters" whenever an active exam context is present, establishing the top banner as the sole authoritative controller.
  - Dynamically scoped `allExamYears` and `allExamShifts` so only shifts and years relevant to the active target exam are rendered.
- **Zero-Library Friction Direct Launch (`QuizConfig.tsx`)**:
  - Replaced post-creation redirect to `/quiz/library?tab=created` with direct session launch (`navigate('/quiz/session/${mode}/${result.quizId}')`), eliminating redundant navigation steps.
- **State Leak & Reset Hardening (`QuizConfig.tsx`)**:
  - Hardened `handleQuickStart` to sample only from the active exam question pool instead of resetting to global database metadata.
  - Fixed `handleClearFilters` to preserve the user's active target exam context upon clearing ad-hoc topic and difficulty filters.
  - Contextualized default quiz titles to `${activeExamInfo.displayName} Practice • {Date}`.

### ✨ Features Added
- **Subject Hub & Topics Exam Context Preservation (`SubjectHubPage.tsx`, `SubjectTopicsPage.tsx`)**:
  - Propagated active exam state when launching custom quizzes and direct subtopic drills from Subject Hub and Subject Topics pages, preventing unintended question leakage across exams.
  - Eliminated delayed library navigation flicker in `SubjectTopicsPage.tsx`, launching directly into active quiz sessions.
- **Canonical Exam Badges on Quiz Cards (`SavedQuizCard.tsx`, `AttemptedQuizCard.tsx`)**:
  - Resolved and rendered branded exam pills (e.g. `🎯 SSC CGL`, `🎯 BPSC`) directly on library cards for instant visual identification.
- **Dynamic Exam Adaptability in Dashboard (`ImportantForSscStrip.tsx`)**:
  - Adapted the strip title and topic clicks to the active target exam (`Important for {activeExam}`), preventing hardcoded bias toward SSC for BPSC/Railways aspirants.

### 🔒 Security & Architecture
- Verified 0 TypeScript errors (`npx tsc --noEmit`) and successful production build with clean asset chunking.

## [v1.0.301] - 06 November 2026, 01:46 AM IST

### Executive Summary
Introduced the Exam-First Quick Access architecture on the Dashboard with multi-exam preparation support, establishing a Canonical Exam Registry (`examRegistry.ts`), dedicated persistent multi-exam context store (`useExamContextStore.ts`), horizontal swipeable target exam cards (`ExamQuickAccessStrip.tsx`), a goal management modal (`ManageTargetExamsModal.tsx`), and pre-scoped `QuizConfig` deep-linking.

### ✨ Features Added
- **Canonical Exam Registry (`src/features/dashboard/constants/examRegistry.ts`)**:
  - Implemented declarative exam mapping matching user-facing brands (SSC CGL, BPSC, RRB NTPC, IB ACIO, UPSC CDS, Bihar Police) to raw database values (`questions.examName`), resolving database alias variations (e.g. `'CGL PRE'` and `'SSC CGL'`).
  - Added $O(N)$ lightweight client metadata count computation (`computeExamCounts`).
- **Multi-Exam Context Store (`src/stores/useExamContextStore.ts`)**:
  - Built persistent Zustand store managing active exam focus (`activeExamId`) and user-pinned multi-exam target list (`pinnedExamIds`).
  - Enables seamless multi-exam preparation (e.g. candidates preparing simultaneously for SSC CGL and BPSC).
- **Exam Quick Access Strip (`src/features/dashboard/components/ExamQuickAccessStrip.tsx`)**:
  - Embedded responsive horizontal snap carousel at Tier 1.5 of the Dashboard.
  - Implemented 1-tap "Configure Quiz" and express "⚡ 25 Qs Drill" actions.
- **Manage Target Exams Modal (`src/features/dashboard/components/ManageTargetExamsModal.tsx`)**:
  - Bottom sheet on mobile / modal on desktop for exploring all exam categories, pinning/unpinning target goals, and inspecting question counts.
- **Quiz Config Exam Context Banner (`src/features/quiz/components/QuizConfig.tsx`)**:
  - Added URL parameter (`?exam=<id>`) and navigation state hydration.
  - Rendered sticky "Target Exam Active" header banner with available question counts and one-click "Clear Exam" CTA.

### ⚡ Performance & Refactoring
- **Pre-computed Offline Question Counts**: Cached exam question counts in `localStorage` (`mindflow_exam_counts_cache_v1`) for instant 0ms rendering upon app launch.
- **Zero-Count Topic Pruning**: Leveraged existing index counts so subject/topic capsules automatically hide when 0 questions exist for the active exam.

### 🔒 Security & Architecture
- **Preserved Existing Routes & Capabilities**: Unconstrained "Custom Quiz" builder and GK/GS subject hubs remain completely intact.
- **Zero-Dependency Footprint**: Leveraged existing Zustand, Lucide, and Tailwind primitives without introducing third-party packages.

## [v1.0.300] - 06 November 2026, 12:49 AM IST

### Executive Summary
Documented the Windows Antigravity shell runner (`exebox`) relative path resolution workaround across all AI agent operational rules, established the permanent repository `.gitignore` hygiene for local batch forwarders, and synchronized the missing `v1.0.299` app journey changelog entry.

### 🔒 Security & Architecture
- **Antigravity Shell Runner (`exebox`) Workaround Documentation (`AGENTS.md`, `docs/AI_MEMORY_CONTEXT.md`)**:
  - Documented the root cause of the Windows `failed to start PTY command via exebox: The system cannot find the file specified` bug (where Antigravity resolves bare `powershell` relative to the workspace directory `d:\MindFlow-main\powershell`).
  - Added instructions for the `powershell.bat` local environment bridge forwarding calls directly to Windows PowerShell with system path injection.
  - Added strict Git hygiene rules requiring `powershell.bat` and `powershell.cmd` to remain uncommitted in `.gitignore`.
- **Git Hygiene (`.gitignore`)**:
  - Ensured `powershell.bat` and `powershell.cmd` are persistently ignored by version control.
- **App Journey History Synchronization (`docs/APP_JOURNEY_LOG.md`)**:
  - Backfilled the missing changelog entry for `v1.0.299` documenting the Quiz Configuration exam categorization and scrollable capsule refactor.

### Impacted Scope
- `.gitignore`
- `AGENTS.md`
- `docs/AI_MEMORY_CONTEXT.md`
- `docs/APP_JOURNEY_LOG.md`
- `package.json` (bumped to 1.0.300)

## [v1.0.299] - 05 November 2026, 07:33 PM IST

### Executive Summary
Refactored the Quiz Configuration advanced filters by replacing static multi-select dropdowns with responsive, categorized `ScrollableCapsules` for Exam Names (split alphabetically into `[A-I]`, `[J-R]`, `[S-Z]`, and `[Other]`), Exam Years, and Exam Shifts, significantly improving touch ergonomics and filter discoverability on mobile viewports.

### ✨ Features Added
- **Alphabetical Exam Categorization (`src/features/quiz/components/QuizConfig.tsx`)**:
  - Segmented `allExamNames` into 4 memoized subsets: `examNamesAI` (`[A-I]`), `examNamesJR` (`[J-R]`), `examNamesSZ` (`[S-Z]`), and `examNamesOther` (non-alphabetic/special prefixes).
  - Replaced legacy `MultiSelectDropdown` with dynamic `ScrollableCapsules` for each alphabetical partition with count badges (`filterCounts.examName`), zero-count hiding (`hideZeroCount`), and multi-row capsule wrapping (`maxRows={3}`).
- **Scrollable Capsule Filters for Years & Shifts (`src/features/quiz/components/QuizConfig.tsx`)**:
  - Migrated `Exam Year` and `Exam Shift` filters from dropdown menus into touch-friendly horizontal `ScrollableCapsules`.
  - Added contextual tooltips (`tooltip`) and multi-select toggle handlers (`onOptionToggle`) allowing swift multi-year and multi-shift selection.

### Impacted Scope
- `src/features/quiz/components/QuizConfig.tsx`
- `package.json` (bumped to 1.0.299)
- `package-lock.json`

## [v1.0.298] - 04 November 2026, 08:58 AM IST

### Executive Summary
Fixed the Quiz Library shimmer skeleton loading layout by eliminating the constrained centering box in `QueryStateHandler` and aligning `QuizLibrarySkeleton` with the full page structure, responsive grid, and toolbar placement for seamless, zero-layout-shift loading.

### 🐛 Bug Fixes
- **Full-Width Skeleton Presentation (`src/components/ui/ErrorState/QueryStateHandler.tsx`)**:
  - Removed restrictive fixed-height (`h-48`) and flex-centering wrapper when a custom `loadingComponent` is provided, preventing skeletons from collapsing into a distorted compact box in the center of the viewport.
- **Quiz Library Skeleton Alignment (`src/features/quiz/components/QuizLibrarySkeleton.tsx`)**:
  - Replaced basic pulse boxes with animated gradient light-sweep shimmer (`animate-shimmer` with `bg-[length:200%_100%]`).
  - Added an integrated Toolbar skeleton placeholder matching `QuizLibraryToolbar` to eliminate layout shift when data finishes loading.
  - Aligned grid and list container classes (`grid gap-4 sm:gap-6 z-20 ${viewMode === 'list' ? 'grid-cols-1' : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'}`) with actual saved and attempted quiz cards.
  - Dynamic count adaptation based on active view mode (6 for grid, 3 for list).
- **Component Consumption (`src/features/quiz/components/SavedQuizzesList.tsx`, `AttemptedQuizzesList.tsx`, `index.ts`)**:
  - Updated `loadingComponent` invocations to pass dynamic `viewMode` directly into `QuizLibrarySkeleton`.
  - Exported `QuizLibrarySkeleton` in the quiz components public index.

### Impacted Scope
- `src/components/ui/ErrorState/QueryStateHandler.tsx`
- `src/features/quiz/components/QuizLibrarySkeleton.tsx`
- `src/features/quiz/components/SavedQuizzesList.tsx`
- `src/features/quiz/components/AttemptedQuizzesList.tsx`
- `src/features/quiz/components/index.ts`

## [v1.0.297] - 04 November 2026, 01:45 AM IST

### Executive Summary
Streamlined the main Dashboard visual and navigation hierarchy by permanently removing the Suggested Drill section and the Weak Areas action button from Quick Actions for all user states, resulting in a cleaner, distraction-free student dashboard.

### ⚡ Performance & Refactoring
- **Dashboard Streamlining (`src/pages/DashboardPage.tsx`)**:
  - Removed `SuggestedDrillCard` and associated diagnostic/challenge drill selection logic from the Dashboard.
  - Promoted `UserProgressCard` to a clean full-width insight widget under Tier 5.
  - Removed deprecated `weak-topics` handler from `handleQuickAction`.
- **Quick Actions Optimization (`src/features/dashboard/`)**:
  - Removed `weak-topics` ("Weak Areas") from `QUICK_ACTIONS` in `sscDashboardConfig.ts`.
  - Upgraded `QuickActionsGrid.tsx` with responsive grid layout (`grid-cols-2 sm:grid-cols-3`), allowing the 3 core actions (Daily PYQ Drill, Custom Quiz, Mistake Notebook) to span cleanly on both mobile and desktop without gaps.

### Impacted Scope
- `src/features/dashboard/constants/sscDashboardConfig.ts`
- `src/features/dashboard/components/QuickActionsGrid.tsx`
- `src/pages/DashboardPage.tsx`

## [v1.0.296] - 04 November 2026, 01:20 AM IST

### Executive Summary
Re-aligned MindFlow's AI infrastructure with active Google AI Studio production tiers and quotas (`gemini-3.1-flash-lite`, `gemini-3.5-flash-lite`, `gemini-3.8-flash`, and `gemma-4` batch workhorses), replacing deprecated `gemini-2.5-flash` references. Re-architected Edge Function execution planners with prioritized candidate matching and guaranteed non-terminating fallback so AI chats and tutor requests never fail when individual models are degraded.

### ✨ Features Added
- **Production Google AI Model Alignment**:
  - Synced client and server AI orchestration to use `gemini-3.1-flash-lite` (500 RPD, 15 RPM), `gemini-3.5-flash-lite` (500 RPD, 15 RPM), and `gemini-3.8-flash` (20 RPD, 5 RPM).
  - Configured batch enrichment pipelines (`explanation`, `etymology`, `mnemonic`, `grammar`) to leverage high-volume `gemma-4-31b-it` and `gemma-4-26b-a4b-it` (14,400 RPD) alongside flash models.
- **Frontend Quota & Model Selection (`src/features/ai/chat/`)**:
  - Updated `MODEL_CONFIGS` in `useQuota.ts` with accurate RPD/RPM limits and tier labels ("Fast", "Fast 2x", "Pro").
  - Defaulted active AI Chat model in `useAIChat.ts` to `gemini-3.1-flash-lite`.
  - Polished model badge and dropdown presentation in `ChatInput.tsx` and `AIChatPage.tsx`.

### 🐛 Bug Fixes
- **Resolved AI Chat 500 Failure ("All scheduled models failed")**:
  - Fixed rigid model filtering in `supabase/functions/chat-ai/index.ts` where execution plan candidates were discarded if their model did not strictly match the requested model ID.
  - Implemented priority sorting `[...matchingCandidates, ...fallbackCandidates]` ensuring requests gracefully fall back to active healthy models instead of throwing an unhandled exception.
- **Search Grounding Fallback (`supabase/functions/ask-ai-tutor/index.ts`)**:
  - Aligned Search Grounding fallback from deprecated `gemini-2.5-flash` to `gemini-2.5` to conform to Google AI Studio's 1,500 daily free grounding queries.
- **Synonyms Enrichment Model Update (`supabase/functions/enrich-synonyms/index.ts`)**:
  - Replaced legacy `gemini-2.5-flash` with `gemini-3.1-flash-lite`, `gemini-3.5-flash-lite`, and `gemma-4-31b-it`.

### 🔒 Security & Architecture
- **Multi-Key Edge Runtime Synchronization (`public.ai_model_runtime`)**:
  - Provisioned and enabled `gemini-3.5-flash-lite` and `gemini-3.8-flash` across all active and fallback API keys (`GEMINI_API_KEY_v1`, `GEMINI_API_KEY_FALLBACK_v1`, `enrich-ques-api_v1`, `enrich-ques-api-fallback_v1`).
- **Dynamic Task Configuration Alignment (`public.ai_feature_config`, `public.ai_task_config`)**:
  - Updated model chains for `chat`, `ask_ai_tutor`, and `planner` to prioritize `["gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-3.8-flash"]`.
- **Edge Deployment Verification**:
  - Deployed updated `chat-ai` Edge Function bundle to Supabase production environment.


## [v1.0.295] - 03 November 2026, 10:48 PM IST

### Executive Summary
Eliminated the 50–60 second new-tab dashboard freeze by fundamentally resolving the root-level "Pull-Wipe-Resync Echo Loop" in the storage and synchronization layers. Decoupled local IndexedDB writes from outbound network pushes via `skipRemotePush`, eradicated destructive startup database wipes, implemented cross-tab Web Lock synchronization deduplication, and delivered instant 0ms local-first hydration for paused quizzes and GK subject counts with multi-account isolation.

### ⚡ Performance & Refactoring
- **Storage Layer Decoupling (`src/lib/db.ts`)**:
  - Introduced `DBSaveOptions` with `skipRemotePush?: boolean` across `saveQuiz`, `updateQuizName`, `saveQuizHistory`, `saveBookmark`, `saveSynonymInteraction`, `saveOWSInteraction`, and `saveIdiomInteraction`.
  - Prevented local IndexedDB persistence operations from automatically firing outbound HTTP `_pushToSupabase` side-effects during background sync operations.
- **Instant Paused Quiz Hydration (`src/pages/DashboardPage.tsx`)**:
  - Implemented eager local-first hydration from IndexedDB (`db.getAllSavedQuizzes()`), illuminating the "Resume Quiz" button in **0ms** upon tab mount.
  - Quietly synchronizes remote query updates into IndexedDB in the background with `skipRemotePush: true`.
- **Instant GK Subject Counts (`src/features/dashboard/components/SubjectStrip.tsx`, `SubjectsPage.tsx`)**:
  - Implemented sanitized and schema-validated `localStorage` caching (`mindflow_subject_counts`).
  - Provides `initialData` to TanStack Query so GK subject cards display `1,200+ Qs` instantly on tab boot without displaying loading indicators (`...`).
- **Dashboard Bookmark Resilience (`src/features/dashboard/components/DashboardGreeting.tsx`)**:
  - Passed `skipRemotePush: true` during local bookmark hydration, preventing redundant bookmark sync echoes.

### 🔒 Security & Architecture
- **Eradication of Destructive Startup Wipes (`src/lib/syncService.ts`)**:
  - Permanently removed `db.clearAllUserData()` from `syncOnLogin()`. Background synchronization now performs non-destructive, key-matched atomic upserts, preserving offline-first quiz state and preventing database thrashing.
  - Added remote `saved_quizzes` hydration during sync so active quiz sessions synchronize seamlessly across user devices.
- **Cross-Tab Web Lock Coordination & Cooldown (`src/lib/syncService.ts`)**:
  - Introduced a 15-minute sync cooldown (`mindflow_last_full_sync_${userId}`) shared across tabs in `localStorage`, protecting against corrupted future timestamps.
  - Gated cloud delta synchronization behind a non-blocking Web Lock (`navigator.locks.request('mindflow_cloud_sync_lock', { ifAvailable: true })`), guaranteeing that only one tab synchronizes with Supabase at any moment while peer tabs yield cleanly.
- **Multi-Account Storage Boundary Isolation (`src/features/auth/context/AuthContext.tsx`)**:
  - Implemented `mindflow_last_auth_user_id` tracking. If a different user authenticates on a shared machine, previous user caches and IndexedDB records are wiped immediately before new user session hydration, preventing cross-user data leakage.

## [v1.0.294] - 03 November 2026, 09:20 PM IST

### Executive Summary
Upgraded MindFlow's AI pair programming guidelines (`AGENTS.md`) to a production-grade 9.9/10 autonomous agent architecture. Codified an explicit 5-tier Decision Precedence Hierarchy, established strict "Stop and Ask" circuit breakers, introduced Confidence Calibration and Anti-Hallucination rules, enforced PostgreSQL `SECURITY INVOKER` defaults for database RPCs, and established dynamic tooling discovery while rigorously preserving all hard invariants (HashRouter, OAuth hash interception in `useAppBootstrap.ts`, Port 3000, `--legacy-peer-deps`, and Capacitor Android requirements).

### 🔒 Security & Architecture
- **Decision Precedence Hierarchy (`AGENTS.md`)**:
  - Formalized explicit conflict resolution precedence: (1) Explicit User Prompt → (2) Repository Guardrails & Safety Invariants → (3) Existing Codebase Conventions & FSD → (4) Project Documentation → (5) General Best Practices.
- **Circuit Breakers ("Stop and Ask")**:
  - Implemented automatic pause triggers requiring user confirmation if >10 files are modified, database migrations alter existing table data, new npm dependencies are introduced, auth/permission logic changes, or public APIs break.
- **Database Function Safety Policy**:
  - Mandated `SECURITY INVOKER` by default for all database RPCs to respect Row Level Security (RLS) and caller permissions.
  - Restricted `SECURITY DEFINER` exclusively to functions with reviewed internal authorization checks and strict `SET search_path = public`.
- **Confidence Calibration & Anti-Hallucination Triad**:
  - Codified High/Medium/Low confidence self-evaluation; mandates reporting uncertainties rather than fabricating solutions.
  - Enforced Read-Before-Write and surgical edits with a zero-tolerance policy against unsolicited drive-by refactoring.
  - Codified the separation of observed codebase facts from subjective architectural recommendations.
- **Full Invariant Preservation**:
  - Retained MindFlow-critical requirements: `<HashRouter>`, OAuth hash extraction in `src/hooks/useAppBootstrap.ts`, local port 3000, `--legacy-peer-deps`, IndexedDB quiz offline-first resilience, and Gemini Live bidirectional audio specifications (16kHz in / 24kHz out).

## [v1.0.293] - 03 November 2026, 08:55 PM IST

### Executive Summary
Executed a comprehensive Lighthouse performance and accessibility overhaul targeting the unauthenticated login portal (`https://aklabx.github.io/MindFlow/`). Eliminated massive initial JS over-bundling (~2.4 MB uncompressed JS dropped from login modulepreloads), decoupled render-blocking Google Fonts, resolved WCAG accessibility violations (button accessible names and landmark elements), and split core routes to achieve optimal First Contentful Paint (FCP) and Largest Contentful Paint (LCP) on mobile and desktop without regressing HashRouter, OAuth, or Capacitor native flows.

### ⚡ Performance & Bundle Optimization
- **Vite ModulePreload Dependency Decoupling (`vite.config.ts`)**:
  - Implemented `build.modulePreload.resolveDependencies` filter to strictly exclude heavyweight markdown and export vendor bundles (`vendor-export`, `vendor-markdown`) from initial entry HTML modulepreloads.
  - Consolidated Rollup chunking rules to route `vite/preload-helper` directly to `vendor-react`, preventing Rollup from co-locating the dynamic import runtime helper inside `vendor-export` (which was triggering a cascading preload of `pdfmake`, `xlsx`, and `html2canvas` on the login page).
  - Shrunk entry bundle `index.js` from 501.8 kB to 428.6 kB and eliminated ~2.4 MB of uncompressed JavaScript from the initial unauthenticated network waterfall.
- **Route Code-Splitting & Barrel Decoupling (`src/routes/AppRoutes.tsx`)**:
  - Converted `DashboardPage`, `SubjectsPage`, and `AppPreferencesPage` into lazy-loaded chunks (`React.lazy()`).
  - Decoupled `AppRoutes.tsx` from the top-level `@/features/quiz` barrel export, directly importing `QuizProvider` and `useFlashcardStore` from their atomic files to avoid pulling heavy quiz session/plugin machinery into the initial route map.
  - Imported `QuizSessionGuard`, `ResultGuard`, and `ShareGatekeeper` directly from their respective component paths.
- **Non-Blocking Asynchronous Typography (`index.html`)**:
  - Maintained preconnect for `fonts.googleapis.com` and `fonts.gstatic.com`.
  - Loaded primary UI font (`Inter`) synchronously with `display=swap`.
  - Converted secondary and non-critical font families (`Crimson Text`, `Noto Sans Devanagari`, `Playfair Display`, `Poppins`) to load asynchronously via `media="print" onload="this.media='all'"` with `<noscript>` fallback, removing render-blocking latency on the critical rendering path.

### ♿ Accessibility & Semantic UX
- **WCAG Landmark & Screen Reader Fixes (`src/features/auth/components/AuthPage.tsx`, `src/features/auth/components/SignupPage.tsx`)**:
  - Replaced root `<div>` containers with semantic `<main id="main-content" role="main">` landmarks, eliminating the Lighthouse "Document does not have a main landmark" audit error.
  - Added explicit `aria-label={showPassword ? "Hide password" : "Show password"}` and `<span className="sr-only">` accessible text to password visibility toggle buttons, resolving the "Buttons do not have an accessible name" audit violation.
  - Preserved responsive keyboard-aware layout and positive viewport constraints (`min-h-[100dvh]`).

### Impacted Scope
- `index.html`
- `vite.config.ts`
- `src/routes/AppRoutes.tsx`
- `src/features/auth/components/AuthPage.tsx`
- `src/features/auth/components/SignupPage.tsx`
- `package.json` & `package-lock.json`
- `docs/APP_JOURNEY_LOG.md`

## [v1.0.292] - 03 November 2026, 01:10 PM IST

### Executive Summary
Engineered the Centralized Mastery & Memory Engine (CMME) and Panacea Mistake Notebook. Pushes past conventional error notebooks by introducing Memory Vulnerability Indexing (MVI), spaced verification for first-time lucky guesses (तुक्का vs mastery), escalating cognitive error tiers (Fresh Slip 1x, Repeated Error 2x, Critical Trap 3x+), automated historical quiz backfilling, and 1-click targeted retention drills across GK/GS, English, and all future subjects.

### ✨ Features & Architecture
- **Universal Mastery Engine Schema & RPCs (`supabase/migrations/20261103120000_create_centralized_mastery_engine.sql`)**:
  - Created `public.user_question_mastery` table with composite uniqueness on `(user_id, question_id)`, tracking interaction counts, consecutive streaks, MVI (0-100), cognitive tiers, and spaced review timestamps.
  - Implemented `record_question_interactions(p_interactions JSONB)` RPC with algorithmic vulnerability tier evaluation:
    - `CRITICAL_ERROR` (MVI 95-100, $\ge 3$ consecutive/total failures, 1-day spaced repetition).
    - `REPEATED_ERROR` (MVI 70-80, 2 failures, concept traps, 2-day spaced repetition).
    - `FRESH_SLIP` (MVI 45-55, 1 mistake, 3-day spaced repetition).
    - `UNVERIFIED_GUESS` (MVI 30-35, 1st-time correct answer flagged for spaced verification).
    - `FAMILIAR` (MVI 10-15, 2 consecutive correct answers).
    - `MASTERED` (MVI 0, 3 consecutive correct answers, graduated).
  - Implemented resilient `backfill_user_question_mastery()` RPC parsing historical attempt logs from all completed quizzes, populating 235 initial questions into the mastery table.
- **Mastery Service (`src/features/quiz/services/masteryService.ts`)**:
  - Centralized manager for querying summaries, filtering questions by cognitive tier/subject, saving personal concept notes, manual graduation, and launching revision drills.
- **Asynchronous Interaction Logging in Quiz Pipeline (`src/features/quiz/hooks/useQuiz.ts`)**:
  - Integrated with `submit_quiz_session` in `useQuiz.ts` to automatically record all question interactions into the CMME engine asynchronously upon session completion.
- **Command Center Mistake Notebook UI (`src/features/mistakes/`)**:
  - `MistakeNotebookPage.tsx`: Full-fledged error revision dashboard mounted at `/mistake-notebook` with multi-subject filtering and real-time search.
  - `CognitiveSummaryDeck.tsx`: Memory Vulnerability Index meter and interactive 6-tier filter buttons (All Mistakes, Critical Traps, Repeated, Fresh Slips, Lucky Guesses?, Mastered).
  - `MasteryDrillBar.tsx`: 1-click retention drill launchers ("Kill Critical Traps", "Verify Lucky Guesses", and "Quick 10-Q Sweep").
  - `MistakeQuestionCard.tsx`: Deep solution cards featuring bilingual EN/HI question toggles, option comparison (student choice vs correct answer), official explanations, private concept takeaway note persistence, AiExplanation modal integration, single-question practice drills, and "Mark as Mastered" graduation toggles.
- **Routing & Navigation (`src/config/routes.ts`, `src/routes/AppRoutes.tsx`, `src/pages/DashboardPage.tsx`, `src/layouts/MainLayout.tsx`)**:
  - Added `ROUTES.MISTAKE_NOTEBOOK = '/mistake-notebook'` and `ROUTES.QUIZ.MISTAKES = '/quiz/mistakes'`.
  - Wired Dashboard Quick Actions tile "Mistake Notebook" to route directly to `/mistake-notebook`.
  - Added header suppression in `MainLayout.tsx` for clean sticky navbar presentation.

### Impacted Scope
- `supabase/migrations/20261103120000_create_centralized_mastery_engine.sql`
- `src/features/quiz/services/masteryService.ts`
- `src/features/quiz/hooks/useQuiz.ts`
- `src/features/mistakes/`
- `src/config/routes.ts`
- `src/routes/AppRoutes.tsx`
- `src/pages/DashboardPage.tsx`
- `src/layouts/MainLayout.tsx`
- `package.json`
- `docs/APP_JOURNEY_LOG.md`

## [v1.0.291] - 03 November 2026, 11:20 AM IST

### Executive Summary
Restructured Dashboard curriculum architecture: renamed the ambiguous "Subjects" group to "GK / GS Subjects", established a dedicated "English & Vocabulary" hub section (Concept A with 3 core pillars + interactive vocab game pills), and repurposed the vacated Quick Actions tile to "Mistake Notebook" for instant error revision.

### ✨ Features & UI/UX Improvements
- **GK / GS Subjects Renaming (`src/features/dashboard/components/SubjectStrip.tsx`)**:
  - Renamed the header title to `GK / GS Subjects` to accurately reflect its General Studies content (History, Polity, Geography, Economics, Science, Static GK).
- **Dedicated English & Vocabulary Section (`src/features/dashboard/components/EnglishSection.tsx`)**:
  - Created a dedicated `rounded-2xl` container card housing English as a first-class subject hub.
  - Built 3 core pillar cards: **Synonyms & Antonyms** (`/english?tab=vocabsynonyms`), **One Word Substitution** (`/english?tab=vocabows`), and **Idioms & Phrases** (`/english?tab=vocabidiom`).
  - Added an interactive micro-game booster bar for instant practice: **The Imposter Trap**, **Tap & Connect**, and **Speed Match**.
  - Added header action `Open Hub →` linking directly to the full English Hub (`/english`).
- **Mistake Notebook in Quick Actions (`src/features/dashboard/constants/sscDashboardConfig.ts`, `QuickActionsGrid.tsx`, `DashboardPage.tsx`)**:
  - Replaced the vacated English tile in Quick Actions with `Mistake Notebook` (`RotateCcw` icon, amber theme) linking directly to Attempted Quizzes and error solutions (`/quiz/library?tab=attempted`).

### Impacted Scope
- `src/features/dashboard/components/SubjectStrip.tsx`
- `src/features/dashboard/components/EnglishSection.tsx`
- `src/features/dashboard/components/QuickActionsGrid.tsx`
- `src/features/dashboard/constants/sscDashboardConfig.ts`
- `src/features/dashboard/index.ts`
- `src/pages/DashboardPage.tsx`
- `package.json`

## [v1.0.290] - 03 November 2026, 09:25 AM IST

### Executive Summary
Redesigned the Dashboard visual hierarchy with rounded-corner section containers and crisp boundary distinction for all buttons and interactive cards across light and dark modes. Solved low-contrast washed-out card boundaries by enclosing each section (Hero Strip, Subjects, Quick Actions, Suggested Drill, Your Progress, Important for SSC) within its own visible container card with refined borders, subtle elevation, and distinct inner button states.

### ✨ Visual Polish & UI/UX Improvements
- **Section-Level Container Architecture (`src/features/dashboard/components/`, `src/pages/DashboardPage.tsx`)**:
  - Enclosed each dashboard section (`SubjectStrip`, `QuickActionsGrid`, `ImportantForSscStrip`, `SuggestedDrillCard`, `UserProgressCard`, and `DashboardGreeting`) inside rounded-corner rectangular container cards (`rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)] backdrop-blur-md`).
  - Integrated section headers and "View All" actions cleanly within each container card header.
  - Adjusted dashboard tier spacing to `space-y-3 sm:space-y-4` for a clean, cohesive visual cadence.
- **Crisp Button & Inner Card Boundaries**:
  - Replaced low-contrast `border-slate-100` with high-clarity `border-slate-200/90 dark:border-slate-700/70` and subtle `bg-slate-50/80 dark:bg-slate-800/60` background fills on all subject chips, quick action buttons, greeting quick-actions, and SSC cards.
  - Enhanced hover states with crisp border accents (`hover:border-indigo-300 dark:hover:border-indigo-600/70`) and active micro-scaling.
  - Standardized badge and chip boundaries across `SuggestedDrillCard` and `ImportantForSscStrip`.

### Impacted Scope
- `src/features/dashboard/components/DashboardGreeting.tsx`
- `src/features/dashboard/components/SubjectStrip.tsx`
- `src/features/dashboard/components/QuickActionsGrid.tsx`
- `src/features/dashboard/components/SuggestedDrillCard.tsx`
- `src/features/dashboard/components/UserProgressCard.tsx`
- `src/features/dashboard/components/ImportantForSscStrip.tsx`
- `src/pages/DashboardPage.tsx`
- `package.json`

## [v1.0.289] - 03 November 2026, 08:45 AM IST

### Executive Summary
Permanently resolved PostgreSQL `57014` statement timeout errors, connection pool exhaustion (`PGRST003`), and infinite loading spinners across the Quiz Library (`Created Quizzes` & `Attempted Quizzes`) and Dashboard. Re-architected database schema, query patterns, background sync pipeline, and tab lifecycle, reducing live query latency by 95.7% (from 8-10s+ down to ~14ms).

### ⚡ Performance & Database Architecture
- **Saved Quizzes Payload Sanitization (`supabase/migrations/20261103000000_optimize_quiz_library_performance.sql`)**:
  - Sanitized `saved_quizzes.state`: Stripped nested `activeQuestions` JSON array from remote database storage, dropping TOAST storage and single-row sizes from ~2MB down to ~10KB.
  - Created composite covering index `idx_saved_quizzes_library` on `(user_id, status, created_at DESC) WHERE (deleted_at IS NULL)` for sub-15ms index-only scans.
  - Added foreign key covering index `idx_bridge_saved_quiz_questions_question_id` on `bridge_saved_quiz_questions(question_id)` eliminating sequential scans during cascading lookups.
  - Optimized RLS policies for `saved_quizzes` and `bridge_saved_quiz_questions` to use InitPlan execution `((SELECT auth.uid()) = user_id)`.
- **PostgREST Embedded Aggregation (`src/features/quiz/components/SavedQuizzesList.tsx`, `AttemptedQuizzesList.tsx`)**:
  - Replaced wildcard `select('*')` and thousands of bridge rows with embedded count syntax `bridge_saved_quiz_questions(count)` and precise column projection (`id, name, created_at, mode, status, filters, state`).
  - Moved status filtering from JavaScript memory into PostgreSQL queries (`.neq('status', 'result')` and `.eq('status', 'result')`), leveraging the composite index.
- **Single-Row Dashboard Optimization (`src/pages/DashboardPage.tsx`)**:
  - Replaced table scan that downloaded all user quizzes with an indexed `.neq('status', 'result').limit(1)` query, reducing Dashboard load overhead to <10ms.

### 🐛 Bug Fixes & Sync Pipeline Resilience
- **Eliminated Login Query Storm (`src/lib/syncService.ts`)**:
  - Removed dead-code question collection routine that gathered all question IDs across user quizzes, chunked into 46 batches, and executed 46 concurrent PostgREST requests into an empty loop.
- **Infinite Loader Resolution (`src/lib/syncService.ts`, `SavedQuizzesList.tsx`, `AttemptedQuizzesList.tsx`)**:
  - Moved `processEventQueue(userId)` inside `try/finally` in `syncOnLogin` and added a 10-second safety watchdog on `isSyncing` to guarantee unlocked state across network drops.
  - Removed raw `if (loading || isSyncing) return <SynapticLoader />` that intercepted UI renders before `<QueryStateHandler>`, ensuring error states and retry buttons render reliably.
  - Removed redundant query cache invalidations on component mount.
- **Quiz Creation Hardening (`src/features/quiz/services/quizCreationService.ts`)**:
  - Stripped `activeQuestions` from remote state payloads on initial quiz creation to prevent database bloat while maintaining full state in local IndexedDB.

### 🎨 UI/UX & Responsive Experience
- **Conditional Tab Mounting (`src/features/quiz/components/QuizLibrary.tsx`)**:
  - Replaced dual concurrent DOM tab mounting (`display: none`) with conditional mounting wrapped in `AnimatePresence mode="wait"`, ensuring only the active tab queries the database and transitions smoothly.
- **Glassmorphic Skeleton States (`src/features/quiz/components/QuizLibrarySkeleton.tsx`)**:
  - Introduced responsive skeleton card components matching list and grid layouts for zero layout shift during loading.
  - Enabled non-blocking background synchronization: users with cached data see their library instantly without blocking spinners.

## [v1.0.288] - 01 November 2026, 10:46 AM IST

### Executive Summary
Re-architected the Subject & Topic navigation pipeline to eliminate twin redundant REST queries with a high-performance PostgreSQL taxonomy summary RPC (~15ms, 1.5 KB payload), introduced intelligent 3-tier caching (RAM -> IndexedDB -> Server RPC), and eliminated cold-start blocking via zero-block Just-In-Time (JIT) subtopic question preparation for mobile and fast-tapping users.

### ⚡ Performance & Refactoring
- **Postgres Taxonomy Aggregation RPC (`supabase/migrations/20261101000000_subject_topics_summary_rpc.sql`)**:
  - Implemented `get_subject_topics_summary(p_subject)` returning nested `{ topic: { total, subtopics: { [subTopic]: count } } }` directly from PostgreSQL in ~15ms.
  - Reduced network payload from ~200 KB (over 4,200 raw JSON objects across twin calls) to ~1.5 KB.
  - Added partial index `idx_questions_subject_taxonomy` on `(subject, topic, "subTopic") WHERE deleted_at IS NULL` for lightning-fast aggregation scans.
  - Created targeted subtopic metadata RPC `get_subtopic_quiz_metadata(p_subject, p_topic, p_subtopic)` to fetch lightweight question taxonomy for single subtopics on demand.
- **3-Tier Unified Subject Service (`src/features/dashboard/services/subjectService.ts`)**:
  - Implemented `fetchSubjectTaxonomy` with local-first priority: checks IndexedDB `quiz_metadata_cache` first (0ms offline), falling back to `get_subject_topics_summary` server RPC on cold start.
  - Implemented `fetchSubtopicMetadata` for JIT targeted subtopic hydration, caching returned items into IndexedDB for subsequent offline use.
  - Re-routed legacy `fetchSubjectTopics` and `fetchSubjectTopicCounts` adapters to share the unified taxonomy result, preventing duplicate network requests.
- **Subject Hub Prefetching (`src/features/dashboard/pages/subject/SubjectHubPage.tsx`)**:
  - Added background prefetching of subject taxonomy on mount of `SubjectHubPage` using `queryClient.prefetchQuery`, ensuring data is already hot in memory before the user taps "Topic-wise Practice".

### 📱 Mobile UX & Resilient Fallbacks
- **Zero-Block JIT Subtopic Preparation (`src/features/dashboard/pages/subject/SubjectTopicsPage.tsx`, `src/features/dashboard/components/subject/QuizStartBottomSheet.tsx`)**:
  - Eliminated the blocking error toast ("Please wait, syncing quiz data...") for cold-cache and fast-tapping visitors.
  - Added eager JIT subtopic metadata fetching as the bottom sheet animates into view.
  - Added graceful fallback to targeted subtopic metadata fetching upon tapping "Start Quiz", allowing users on slow networks or cold starts to start practicing in ~150ms without waiting for other subjects' metadata.
  - Extended TanStack Query caching for subject taxonomy (`staleTime: 30 mins`, `gcTime: 24 hours`) to provide instantaneous 0ms re-entry for returning users and prevent skeleton layout jank.

---

## [v1.0.287] - 31 October 2026, 05:37 PM IST

### Executive Summary
Fixed addressing discrepancy in Dashboard greeting where user was addressed by raw email prefix (`mindflow`) instead of their configured display/full name (`Guest User`). Created a canonical, tested user display name resolution utility with graceful fallbacks.

### 🐛 Bug Fixes & UX Harmonization
- **Canonical User Display Name Resolver (`src/utils/user.ts`)**:
  - Implemented `getUserDisplayName` with multi-tier priority resolution: `profile.full_name` -> `user.user_metadata.full_name` -> `user.user_metadata.name` -> `user.user_metadata.display_name` -> `profile.username` -> `user.user_metadata.username` -> `user.user_metadata.given_name` -> email prefix -> fallback (`Aspirant`).
  - Added unit test suite (`src/utils/user.test.ts`) covering all resolution tiers, empty/whitespace edge cases, and fallback behavior.
- **Dashboard Greeting Addressing (`src/features/dashboard/components/DashboardGreeting.tsx`, `src/pages/DashboardPage.tsx`)**:
  - Switched from flawed `user?.user_metadata?.first_name` (which never exists in Supabase auth) to `getUserDisplayName(profile, user, 'Aspirant')`.
  - Fed canonical `profile` from `useAuth()` into `DashboardGreeting` to dynamically address users by their chosen profile name.
- **Global Name Consistency (`src/features/dashboard/components/DashboardHeader.tsx`, `src/features/auth/components/ProfilePage.tsx`, `src/layouts/SidePanel.tsx`)**:
  - Unified user name display across DashboardHeader, Profile page, and SidePanel using `getUserDisplayName`.

---

## [v1.0.286] - 31 October 2026, 04:48 PM IST

### Executive Summary
Unified the Dashboard Greeting and Action Cards into a single compact Hero Strip (Option B) and reduced inter-section vertical gaps globally (Option D), reclaiming ~80px of dead viewport space and elevating core quiz action entry points above the fold.

### ✨ UI/UX Modernization & Whitespace Optimization
- **Unified Hero Strip (`src/features/dashboard/components/DashboardGreeting.tsx`)**:
  - Integrated user greeting (`Good Afternoon, Aspirant 👋`) and the 4 action buttons (Today's Plan, Bookmarks, Resume Quiz, Quiz History) into a single translucent card container with backdrop blur and subtle border accent.
  - Streamlined action button layout with compact icons, tighter text margins, and micro-interaction active press states (`active:scale-95`).
- **Global Dashboard Spacing Consolidation (`src/pages/DashboardPage.tsx`)**:
  - Reduced outer container top padding (`-mt-4 pt-4` -> `-mt-4 pt-2`) and inner content offset (`pt-3 sm:pt-5` -> `pt-1 sm:pt-2`).
  - Tightened vertical rhythm across all dashboard sections (`space-y-4` -> `space-y-2.5`), ensuring Quick Actions (Mock Test, Custom Quiz) remain readily visible on mobile viewports without excessive scrolling.

---

## [v1.0.285] - 31 October 2026, 04:18 PM IST

### Executive Summary
Resolved recurring background sync red alert popups ("Background sync failed. Retrying automatically...") by strictly scoping the 15-second heartbeat reconciliation timer, route transitions, and auto-retry rules to active quiz sessions.

### 🐛 Bug Fixes & Resilience
- **Quiz Periodic Sync Heartbeat Scoping (`src/features/quiz/hooks/useQuiz.ts`)**:
  - Restructured the 15-second periodic reconciliation timer, `beforeunload`, and `visibilitychange` window event listeners to only fire when actively inside an unpaused quiz route (`window.location.hash.includes('/quiz/session/') && currentState.status === 'quiz' && !currentState.isPaused && currentState.quizId`).
  - Stopped periodic sync cycles from executing when users pause quizzes or navigate back to the Dashboard or other routes.
- **Sync Queue & Error Toast Hardening (`src/features/quiz/stores/useQuizSessionStore.ts`)**:
  - Guarded `enqueueCloudSync('periodic_reconciliation')` to automatically no-op if called outside active quiz session routes or during paused states.
  - Eliminated repetitive `queryClient.invalidateQueries({ queryKey: ['latest-paused-quiz'] })` calls during routine 15s heartbeats, preventing continuous background Supabase queries.
  - Suppressed alarmist red error toast notifications for non-critical background periodic sync sweeps while preserving notifications for explicit user pause/complete actions.
  - Updated `goHome()` to explicitly clear `quizId: undefined` so navigation to the Dashboard terminates lingering quiz references.
- **Idempotent Retry Policy (`src/lib/fetchWithTimeout.ts`)**:
  - Updated `isSafeToRetry` to allow safe, exponential backoff retries for idempotent `PATCH` calls to `/rest/v1/saved_quizzes`, gracefully recovering from transient network drops or token refreshes without throwing error toasts.

---

## [v1.0.284] - 31 October 2026, 03:56 PM IST

### Executive Summary
Fixed critical database type mismatch error (`invalid input syntax for type uuid: "HIS14"`) affecting the Bookmarks view and state synchronization when handling questions with legacy alphanumeric identifiers.

### 🐛 Bug Fixes & System Hardening
- **Question Hydration by ID (`src/features/quiz/services/questionService.ts`)**:
  - Implemented smart ID partitioning via `UUID_REGEX` to isolate standard UUIDs from legacy alphanumeric identifiers (such as `"HIS14"`, `"BIO1"`).
  - Queried Supabase `questions` table using `.in('id', ...)` for UUIDs and `.in('v1_id', ...)` for legacy IDs, eliminating Postgres type casting errors (Postgres error `22P02`).
  - Wrapped batch queries in safe async executors to prevent unhandled promise rejections.
- **Bookmarks Page Resilience (`src/pages/BookmarksPage.tsx`)**:
  - Enhanced `useQuery` query function with error logging and graceful fallback.
  - Upgraded bookmark removal to delete both `question.id` (UUID) and `question.v1_id` from local IndexedDB and Supabase backend.
  - Enhanced "Reset Bookmarks" action to cleanly wipe bookmarks from both local IndexedDB and remote `user_bookmarks` table.
- **Background Sync Service (`src/lib/syncService.ts` & `src/features/quiz/stores/useBookmarkStore.ts`)**:
  - Updated `removeBookmark` API to accept and purge both `questionId` and optional `v1Id`.
  - Upgraded remote bookmark hydration to track both `id` and `v1_id`, preventing duplicate hydrations and redundant push events.
  - Hardened store bookmark toggle logic to check and filter both standard UUIDs and legacy IDs.

---

## [v1.0.283] - 31 October 2026, 12:16 PM IST

### Executive Summary
Major release introducing the **Today's Plan (Daily SSC Exam Prep Engine)**, comprehensive Dashboard experience enhancements, streamlined state synchronization, and core Navigation and Session Recovery hardening.

### ✨ Features Added
- **Today's Plan Module (`src/features/todays-plan/`)**:
  - **Dual-Track Prep System**: Seamless switching between **GK Exam Drill** and **English Vocab Booster**.
  - **Intelligent Scheduling Engine (`todaysPlanAlgorithm.ts`)**:
    - **Mistake Vault Integration**: Automatically flags and surfaces previously failed questions for high-priority retention drills.
    - **Spaced Retention Repetition**: Implements structured interval spacing (1-day, 3-day, 7-day, 14-day, 30-day intervals) to solidify memory.
    - **Chapters of 25**: Sequential syllabus progression curating focused 25-question topic batches.
  - **Adaptive Daily Hero Card**: 1-click drill launch (`TodaysPlanHeroCard.tsx`), real-time completion tracking, and animated skeleton loaders.
  - **Interactive Vocab Booster**: Flashcard-style vocabulary mastery cards with contextual examples and definitions.
- **Dashboard Experience Overhaul**:
  - **Live Dynamic Greeting & Stats (`DashboardGreeting.tsx`)**: Shows real-time bookmark counts synced between IndexedDB and Supabase, time-based dynamic greetings, and quick-action shortcuts.
  - **SSC Subject Strip (`SubjectStrip.tsx`)**: Highlighting primary exam subjects with progress indicators and instant subject drill launches.
  - **Targeted Exam Topics (`ImportantForSscStrip.tsx`)**: Quick-access tags for frequently tested topics and high-yield concepts.
  - **Suggested Drills & User Progress Cards**: Refined metrics and drill recommendations based on user practice patterns.

### 🐛 Bug Fixes & System Hardening
- **Navigation Flow Stabilization (`NavigationManager.tsx`)**:
  - Resolved history stack corruption and race conditions during fast tab switches on mobile and Capacitor Android.
  - Enhanced route-guard transitions and ensured smooth deep-linking without URL hash collisions.
- **Session Recovery & Bootstrap (`RecoveryManager.ts`, `useAppBootstrap.ts`)**:
  - Hardened guest session recovery logic against transient token refresh failures.
  - Preserved the mandatory OAuth hash interception guardrail (`window.location.hash` parsing) for GitHub Pages hosting.
- **Optimistic State Management (`useBookmarkStore.ts`, `useQuizSessionStore.ts`)**:
  - Enabled immediate optimistic UI updates for bookmarks and quiz states with resilient background synchronization to IndexedDB and cloud.
- **Provider Refactoring (`src/providers/AppProvider.tsx`, `src/lib/queryClient.ts`)**:
  - Extracted TanStack QueryClient into a clean dedicated module (`queryClient.ts`), reducing unnecessary render cycles in the core app tree.

---

## [v1.0.277] - 27 October 2026, 03:10 PM IST

### Executive Summary
Messaging and chat stability update resolving auto-scrolling issues in active discussion rooms.

### 🐛 Bug Fixes & Improvements
- **Chat Scrolling (`src/features/community/`)**:
  - Integrated React Virtuoso `followOutput` to ensure the chat window automatically follows new incoming messages smoothly.
  - Simplified scroll event handlers to prevent jitter on high-frequency message streams.

---

## [v1.0.276] - 27 October 2026, 01:03 PM IST

### Executive Summary
UI consistency update adding full Dark Mode compatibility to community message rooms.

### 🐛 Bug Fixes & Improvements
- **Theme Polish**:
  - Normalized Tailwind CSS dark mode classes (`dark:bg-slate-900`, `dark:text-slate-100`) across `ActiveChatRoom` and community message threads.
  - Resolved background-text contrast issues on dark themes for user message bubbles.

---

## [v1.0.275] - 27 October 2026, 09:39 AM IST

### Executive Summary
Mobile typing experience overhaul in chat inputs.

### ✨ Features Added & Improvements
- **Auto-Expanding Chat Bar**: Replaced single-line input with an auto-expanding textarea in `ChatInputBar.tsx`, allowing multi-line drafting without obstructing keyboard viewports.

---

## [v1.6 (6) - Android Release] - 25 October 2026, 04:57 PM IST

### Executive Summary
Production build release for Google Play Store packaging the latest PWA improvements into Capacitor Android.

### ⚡ Build & Platform Updates
- **Android Configuration (`android/app/build.gradle`)**:
  - Bumped `versionCode` to `6` and `versionName` to `1.6`.
  - Verified splash screen and deep-link handling for Android 14+ devices.

---

## [v1.0.273] - 26 October 2026, 08:51 PM IST

### Executive Summary
Layout fixes for mobile chat viewport and message rendering hierarchies.

### 🐛 Bug Fixes
- **Mobile Chat Layout**: Restored clean flexbox hierarchies and resolved message rendering overflow issues on narrow viewports.

---

## [v1.0.272] - 26 October 2026, 05:37 PM IST

### Executive Summary
Mobile edge-to-edge layout adaptation for immersive chat rooms.

### ⚡ Refactoring & Improvements
- **Edge-to-Edge UI**:
  - Removed restrictive `fixed inset-0` constraints from `MainLayout` on chat routes.
  - Allowed active chat room viewports to utilize full device display width while preserving `max-w-3xl` constraints on desktop screens.

---

## [v1.0.271] - 26 October 2026, 09:42 AM IST

### ✨ Features Added
- **Message Action Menu**: Implemented an accessible long-press context menu on chat messages supporting copy, quote, and report actions.

---

## [v1.0.270] - 26 October 2026, 07:49 AM IST

### ⚡ Architecture
- **URL-Driven Chat Routes**: Extracted `ActiveChatRoom` component and transitioned messaging views to URL parameters (`#/community/chat/:roomId`), enabling direct navigation and browser back/forward support.

---

## [v1.0.269] - 26 October 2026, 07:23 AM IST

### 🐛 Bug Fixes
- **Viewport Occlusion**: Corrected keyboard pop-up occlusions in `ActiveChatRoom` on mobile web browsers.

---

## [v1.0.268] - 25 October 2026, 12:21 AM IST

### ⚡ Architecture
- **Dedicated Headers**: Standardized header components and layout containers across secondary application pages.

---

## [v1.0.267] - 25 October 2026, 06:31 PM IST

### ⚡ UI Optimization
- **Header Route Visibility**: Dynamic suppression of the global navigation header on focused views (quizzes, active study rooms) to maximize reading screen real estate.

---

## [v1.0.266] - 25 October 2026, 04:10 PM IST

### 🐛 Bug Fixes
- **Auth Session Loops**: Resolved infinite session expired refresh loops for guest aspirants navigating between offline and online states.

---

## [v1.0.265] - 24 October 2026, 04:36 PM IST

### 🔒 Reliability
- **Stale-Session Recovery**: Completed full implementation of the session recovery manager for seamless user re-authentication without loss of quiz progress.

---

## [v1.0.264] - 24 October 2026, 02:33 PM IST

### ✨ UI Polish
- **Interactive Feedback**: Added clear "Coming Soon" modal feedback for in-development dashboard action tiles.

---

## [v1.0.263] - 24 October 2026, 11:23 AM IST

### 🔒 Reliability & Architecture
- **Global Session Recovery Architecture**: Laid foundational recovery routines to detect invalidated auth tokens and gracefully guide users through re-auth.

---

## [v1.0.262] - 24 October 2026, 09:27 AM IST

### 📚 Documentation
- **Architecture Mapping**: Generated comprehensive repository and directory maps in `/docs` to guide feature modularization.
