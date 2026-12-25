# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.386.9.7.8.1` (`package.json`: `1.0.386.9.7.8.1`, `android/app/build.gradle`: `versionCode 45`, `versionName "1.45"`)
- **Completed Release:** `v1.0.386.9.7.8.1` — Dashboard Mindy → Footer AI Orb curved flight & merge animation, 3D Mindy Sunrise Nature Valley + pinch/wheel zoom + natural 360° orbit + sculpted oval-heart jawline + 4-option AI Voice Model selector, 100% Hands-Free 3D Mindy Live Viva Quiz Master (`/quiz/live/:id` with 1-by-1 streaming + `advance_viva_question` client tool relay + Wake Lock + Non-Destructive Viva Scorecard), centralized `<MindFlowAiIcon />` SSOT, Mock Test Series `.no-scrollbar` + parallel tab auto-scroll + vertical single-category grid, Saved Questions `<DedicatedPageHeader>`, Profile default Email/Phone masking with Eye toggles, and `AIHome` deduplication (`DEC-0095`, `OLD-074`).
- **Cloudflare Live Proxy:** `mindflow-live-proxy` deployed live (`version: "1.0.386.9.7.8.1"`, `hasSecrets: true`).
- **Verification Proof:**
  - `npx.cmd tsc --noEmit`: `0` errors
  - Vitest (`v10386_9_7_8_1_mindyVivaAndCentralUi`, `liveTalkProxyAndAudio`, `v10386_7_mindyStageAndOnboarding`): `22 / 22` passed
  - `npx.cmd vite build`: Built cleanly (`225` PWA precache entries)
  - Live Chrome DevTools QA (Mobile `390x844`): Verified across Dashboard Mindy flight, `#/ai`, `#/ai/talk`, `#/mcqs/test-series`, `#/quiz/bookmarks`, `#/profile`, `#/quiz/library?tab=created`, and `#/quiz/live/:id` (`0px` horizontal overflow).
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout (Solo Standard):** Always work in **Local** workspace mode on the repository root (`port 3000`: `npm run dev` → `http://localhost:3000/`). Never create persistent `worker-*` worktrees.
- **Windows Shell:** PowerShell 5.1 (`;` instead of `&&`, `npx.cmd tsc --noEmit`, `npx.cmd vitest --run --pool=forks --maxWorkers=1`, `npx.cmd vite build`). GitHub CLI at `C:\Program Files\GitHub CLI\gh.exe` (run `gh auth setup-git` before pushing).
- **Android Build Policy:** `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only; never trigger it automatically unless explicitly requested.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95` touch targets, `0px` horizontal overflow, zero `window.alert`/`window.confirm`, never combine `thinkingLevel` + `functionDeclarations` on `gemini-4-live` (`DEC-0088`), and strict Zero-Leak privacy (no secrets, personal emails, or local workstation paths).

---

## 3. Pre-Planned Execution Brief for Next Version (`v1.0.386.9.7.8.2`)

### Target: `v1.0.386.9.7.8.2` — `Chat with AI` PDF Attachment, Voice Recording & Multimodal Overhaul
*(Followed by `v1.0.386.9.7.8.3`: Dedicated `"Your Progress"` lifetime analytics page + `"Saved Questions"` rich Markdown/KaTeX/Explanation/Practice upgrade; and `v1.0.386.9.7.8.4`: App-wide centralization sweep for raw clipboard/legacy dialogs/headers).*

**Root Causes Already Identified (Inspect Before Editing):**
1. **PDF Uploads Fail Silently / Rejected:**
   - `src/features/ai/chat/useAIChat.ts` drops binary `inlineData` attachments when serializing payloads to the `chat-ai` Edge Function.
   - `supabase/functions/chat-ai/index.ts` enforces a tight `100 KB` payload cap and maps history/parts as text-only instead of forwarding multimodal `inlineData` (PDF `application/pdf` & images `image/*`) to Gemini.
   - `src/features/ai/chat/ChatInput.tsx` disables the `<Send />` button unless text/image is present (missing `attachedDocs.length > 0`), so PDF-only messages cannot even be submitted!
   - `src/features/ai/chat/utils/fileProcessing.ts`: verify PDF base64 extraction, page/size validation (e.g., safe multi-MB cap or client text-extraction fallback + clear toast feedback), and clean attachment preview chips.
2. **Voice Recording Broken in `ChatInput.tsx`:**
   - Audit `MediaRecorder` / `SpeechRecognition` voice input flow in `src/features/ai/chat/ChatInput.tsx` (microphone permission handling, Android Capacitor WebView `audio/webm` vs `audio/mp4` MIME fallback, real audio waveform/timer feedback, transcription or multimodal audio `inlineData` send to `chat-ai`, and clean cancel/retry states).
3. **Additional Chat Polish:**
   - Audit `AIChatPage.tsx` & `ChatMessage.tsx` for any mobile overflow, dark-mode contrast glitches (e.g., hard-coded `text-gray-900` / `bg-white` on dark backgrounds), keyboard avoidance (`<KeyboardAwareBottomBar>`), attachment rendering in sent bubbles, and error recovery toasts.
4. **Edge Function Deployment:**
   - Update & deploy `supabase/functions/chat-ai/index.ts` via `supabase_mcp.deploy_edge_function` and verify end-to-end PDF + image + voice recording live in Chrome DevTools MCP.

---

## 4. Mandatory 7-Step Closeout Checklist (`version-ritual`)

- [ ] Bump `package.json` (`1.0.386.9.7.8.2`) and `android/app/build.gradle` (`versionCode 46`, `versionName "1.46"`).
- [ ] Run `npx.cmd tsc --noEmit`, targeted Vitest suites, `npx.cmd vite build`, and live Chrome DevTools QA (Desktop + Mobile, `0` console errors, `0px` overflow).
- [ ] Create `docs/versions/v1.0.386.9.7.8.2.md`.
- [ ] Append `DEC-0096` (and any `OLD-075`) to `docs/DECISIONS_MASTER.md`.
- [ ] Prepend IST release entry to `docs/APP_JOURNEY_LOG.md`.
- [ ] Update `docs/blueprint/v2.0_blueprint.md`.
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`), run Zero-Leak scan, commit scoped files, open PR, watch CI checks, squash-merge (`--delete-branch`), watch `deploy.yml` on `main` to `success`, and run local post-merge sync/cleanup.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow v1.0.386.9.7.8.2 following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> active v2.0_blueprint.md). Implement the pre-planned Chat with AI PDF attachment, Voice Recording & Multimodal overhaul (useAIChat.ts, ChatInput.tsx, fileProcessing.ts, AIChatPage.tsx, ChatMessage.tsx, and supabase/functions/chat-ai/index.ts), verify with tsc, vitest, vite build, live Edge Function deploy, and Chrome DevTools QA, then complete the full 7-step version-ritual closeout, PR merge, and GitHub Pages deploy check.
```
