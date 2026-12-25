# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.386.9.7.8.2` (`package.json`: `1.0.386.9.7.8.2`, `android/app/build.gradle`: `versionCode 46`, `versionName "1.46"`)
- **Completed Release:** `v1.0.386.9.7.8.2` — **Chat with AI PDF, DOCX/TXT, Image & Voice Recording Multimodal Overhaul** (`DEC-0096`, `OLD-075`): deployed live Supabase Edge Function `chat-ai` `v36` (`12 MB` cap, Gemini `inlineData` forwarding, strict CORS/burst/prompt-injection via `_shared/securityGuard.ts`, trusted server-side `systemInstruction` with `examContext`/`studentContext`, `35s` multimodal timeout, Gemini-first routing), rewrote `useAIChat.ts` (`buildChatRequestMessages()` byte-budgeted history, buffered cross-chunk SSE, `AIChatAudioAttachment` IndexedDB persistence, attachment-preserving `regenerateLastResponse()`), hardened `fileProcessing.ts`, overhauled `ChatInput.tsx` (MIME-negotiated codec-stripped `MediaRecorder` + live timer + Cancel/Send bar + unmount mic release, PDF-only `<Send />` button, zero `window.alert()`, MWG `<NativeDialog>` model picker), and fixed `ChatMessage.tsx` (`/language-(\w+)/`, KaTeX currency guard, `<audio>` playback, dual-axis tables, `hi-IN` TTS) + `AIChatPage.tsx` (`visualViewport`, `<KeyboardAwareBottomBar position="relative">`, `"Older"` bucket, full `dark:` fixes).
- **Live Edge / Worker Infrastructure:**
  - Supabase `chat-ai`: **`version 36`** (`ACTIVE`, `verify_jwt: false`, self-authenticated, strict CORS verified).
  - Cloudflare `mindflow-live-proxy`: **`version 1.0.386.9.7.8.1`** (`hasSecrets: true`).
- **Verification Proof:**
  - `npx.cmd tsc --noEmit`: `0` errors
  - Vitest (`useAIChat.test.ts` + `v10386_9_7_8_1_mindyVivaAndCentralUi.test.tsx`): `22 / 22` passed (`14` + `8`)
  - `npx.cmd vite build`: `5592` modules, `224` PWA precache entries (`6029.06 KiB`)
  - Live Chrome DevTools QA (`#/ai/chat`): Real end-to-end PDF upload (`mindflow_verify.pdf`) parsed live by Gemini 3.1 Flash Lite (`VERIFY-42 Patna`, `SSC CGL` context, auto-titled, cleaned up via `<ConfirmDialog>`); Mobile `390x844` Dark Mode + Desktop `1280x800` Light Mode (`0px` horizontal overflow, `0` sub-44px controls, `0` console errors).
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout (Solo Standard):** Always work in **Local** workspace mode on the repository root (`port 3000`: `npm.cmd run dev` → `http://localhost:3000/`). Never create persistent `worker-*` worktrees.
- **Windows Shell:** PowerShell 5.1 (`;` instead of `&&`, `npx.cmd tsc --noEmit`, `npx.cmd vitest --run --pool=forks --maxWorkers=1`, `npx.cmd vite build`). GitHub CLI at `C:\Program Files\GitHub CLI\gh.exe` (run `gh auth setup-git` before pushing).
- **Android Build Policy:** `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only; never trigger automatically unless explicitly requested.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95` touch targets, `0px` horizontal overflow, zero `window.alert`/`window.confirm`, never combine `thinkingLevel` + `functionDeclarations` on `gemini-4-live` (`DEC-0088`), keep `chat-ai` backwards-compatible with `{ role, content }` callers (`DEC-0096`), and strict Zero-Leak privacy.

---

## 3. Pre-Planned Execution Brief for Next Version (`v1.0.386.9.7.8.3`)

### Target: `v1.0.386.9.7.8.3` — Dedicated `"Your Progress"` Lifetime Analytics (`/progress`) + `"Saved Questions"` Rich Upgrade
*(Followed by `v1.0.386.9.7.8.4`: App-wide centralization sweep for raw clipboard/legacy dialogs/headers; then Gen 2 `Step 7` `v1.0.387`.)*

**Deliverables to Design & Implement:**
1. **Dedicated `"Your Progress"` Lifetime Analytics Page (`/progress`):**
   - Inspect `src/pages/DashboardPage.tsx` (current `"Your Progress"` card), `src/features/auth/hooks/useProfileStats.ts`, `src/pages/PerformanceAnalytics.tsx` (reuse or unify rather than duplicate!), `src/config/routes.ts`, `src/routes/AppRoutes.tsx`, `src/layouts/MainLayout.tsx` (`isHeaderHiddenRoute`), and `src/hooks/useHardwareBackButton.ts`.
   - Build a clean offline-first lifetime analytics surface with `<DedicatedPageHeader />` showing total questions attempted, accuracy trends, subject-wise mastery breakdown, streak & study time, weak-topic 1-tap practice launchers, and prepared-mock + custom-quiz unification (`0` fake placeholder data).
2. **`"Saved Questions"` Rich Markdown/KaTeX/Explanation/Practice Upgrade (`src/pages/BookmarksPage.tsx`):**
   - Inspect `src/pages/BookmarksPage.tsx` and upgrade saved cards to render rich bilingual `<MarkdownRenderer />` stems/options, collapsible unified `<QuizExplanation />`, `<PassageReaderPanel />` where applicable, subject/search filtering, and 1-tap `"Practice Saved Questions"` quiz launch via `quizCreationService.ts`.
   - Ensure full dark mode, `>=44x44px` `type="button"` controls, `0px` horizontal overflow, and deterministic hardware back (`DEC-0002`, `DEC-0095`).
3. **Minor Carry-Over Cleanup (Optional if touched):**
   - Check console `id`/`name` form-field issue in `AIChatPage.tsx` / `ChatInput.tsx` if needed.

---

## 4. Mandatory 7-Step Closeout Checklist (`version-ritual`)

- [ ] Bump `package.json` (`1.0.386.9.7.8.3`) and `android/app/build.gradle` (`versionCode 47`, `versionName "1.47"`).
- [ ] Run `npx.cmd tsc --noEmit`, targeted Vitest suites, `npx.cmd vite build`, and live Chrome DevTools QA (Desktop `1280x800` + Mobile `390x844`, Light & Dark, `0` console errors, `0px` overflow).
- [ ] Create `docs/versions/v1.0.386.9.7.8.3.md`.
- [ ] Append `DEC-0097` (and any `OLD-076`) to `docs/DECISIONS_MASTER.md`.
- [ ] Prepend IST release entry to `docs/APP_JOURNEY_LOG.md`.
- [ ] Update `docs/blueprint/v2.0_blueprint.md`.
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`), run Zero-Leak scan, commit scoped files, open PR, watch CI checks, squash-merge (`--delete-branch`), watch `deploy.yml` on `main` to `success`, and run local post-merge sync/cleanup.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow v1.0.386.9.7.8.3 following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> active v2.0_blueprint.md). Implement the dedicated "Your Progress" lifetime analytics dashboard (/progress) and the "Saved Questions" rich Markdown/KaTeX/Explanation/Practice upgrade (BookmarksPage.tsx), verify with tsc, vitest, vite build, and Chrome DevTools QA (Desktop + Mobile Light/Dark), then complete the full 7-step version-ritual closeout, PR merge, and GitHub Pages deploy check.
```
