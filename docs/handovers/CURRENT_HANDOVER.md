# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.386.9.7.8.4` (`package.json`: `1.0.386.9.7.8.4`, `android/app/build.gradle`: `versionCode 48`, `versionName "1.48"`)
- **Completed Release:** `v1.0.386.9.7.8.4` — **App-Wide Centralization Sweep (`DEC-0098`, `OLD-077`)**: consolidated all **22** web + Capacitor clipboard call sites onto [`src/utils/clipboard.ts`](../../src/utils/clipboard.ts) (`copyTextToClipboard` / `copyTextWithFeedback`, `0` remaining direct clipboard usages outside SSOT); upgraded [`src/components/ui/ConfirmDialog.tsx`](../../src/components/ui/ConfirmDialog.tsx) with React `useId()` unique DOM IDs + optional `requiredInputText` typed confirmation and eliminated **100%** of remaining `window.alert` / `window.confirm` / `window.prompt` calls across **20** files (`0` remaining app-wide); standardized `<DedicatedPageHeader />` + `overflow-x-clip` + `>=44x44px` controls across `MistakeNotebookPage`, `TodaysPlanPage`, `DailyMissionPage`, and `SubjectsPage` (adding `'/dashboard/subjects'` to `MainLayout.isHeaderHiddenRoute`); and fixed explicit `id`/`name`/`htmlFor` + non-form `<label>` + `hidden sm:flex` hygiene in `AIChatPage.tsx` and `ChatInput.tsx`.
- **Live Edge / Worker Infrastructure:**
  - Supabase `chat-ai`: **`version 36`** (`ACTIVE`, `verify_jwt: false`, self-authenticated, strict CORS verified).
  - Cloudflare `mindflow-live-proxy`: **`version 1.0.386.9.7.8.1`** (`hasSecrets: true`).
- **Verification Proof:**
  - `npx.cmd tsc --noEmit`: `0` errors
  - Vitest (`v10386_9_7_8_4_centralizationSweep.test.tsx` + `v10385_8_5_headerDarkModeAudit.test.tsx` + `v10386_9_7_7_languageExportOnboarding.test.tsx`): `3 / 3` files, `22 / 22` passed (`6` + `5` + `11`)
  - `npx.cmd vite build`: `5,593` modules, `227` PWA precache entries (`6087.68 KiB`)
  - Live Chrome DevTools QA (`#/ai/chat`, `#/mistake-notebook`, `#/todays-plan`, `#/daily-mission`, `#/dashboard/subjects`, `#/profile`): Desktop `1280x800` Light & Dark + Mobile `390x844` Light & Dark (`0px` horizontal overflow, `0` sub-44px header controls, `0` missing `id`/`name` or orphan `<label>` controls, `0` console errors / DevTools issues).
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout (Solo Standard):** Always work in **Local** workspace mode on the repository root (`port 3000`: `npm.cmd run dev` → `http://localhost:3000/`). Never create persistent `worker-*` worktrees.
- **Windows Shell:** PowerShell 5.1 (`;` instead of `&&`, `npx.cmd tsc --noEmit`, `npx.cmd vitest --run --pool=forks --maxWorkers=1`, `npx.cmd vite build`). GitHub CLI at `C:\Program Files\GitHub CLI\gh.exe` (run `gh auth setup-git` before pushing).
- **Android Build Policy:** `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only; never trigger automatically unless explicitly requested.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95` touch targets, `0px` horizontal overflow, zero `window.alert`/`window.confirm`/`window.prompt` (`DEC-0098`), route all clipboard writes through `src/utils/clipboard.ts` (`DEC-0098`), keep `ConfirmDialog` IDs scoped via `useId()`, never combine `thinkingLevel` + `functionDeclarations` on `gemini-4-live` (`DEC-0088`), keep `chat-ai` backwards-compatible with `{ role, content }` callers (`DEC-0096`), keep `/progress` & `/quiz/analytics` unified (`DEC-0097`), and strict Zero-Leak privacy.

---

## 3. Pre-Planned Execution Brief for Next Version (`v1.0.387`)

### Target: Gen 2 `Step 7` (`v1.0.387`) — Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification
*(Next in `docs/blueprint/v2.0_blueprint.md` ahead of `Step 8` `v1.0.388` E2E Suite & `Step 9` `v1.0.389` Mobile WebView Perf/Security Audit.)*

**Deliverables to Audit, Design & Implement (Check Circuit Breakers `#1` `>10` files, `#3` DB RLS/RPC migrations, and `#5` auth/entitlement guards upfront!):**
1. **Admin Course/Pricing & Enrollment Diagnostic Tools (`src/features/admin/test-series/`, `src/features/admin/financials/`):**
   - Audit and upgrade Admin CMS and `AdminFinancialsPage.tsx` with bulk course/demo controls, Admin `MIND-*` Student-ID enrollment diagnostic lookup (`LOOKUP_STUDENT_FOR_ENROLLMENT`), revoke/extend entitlement diagnostics, and `invalidateAdminCmsCatalogCaches()` propagation.
2. **Hardened RLS & Locked Question Verification (`supabase/migrations/*`, `PreparedMockExamPage.tsx`, `examQuestionsAndAttempts.ts`):**
   - Audit live Supabase `user_course_entitlements`, `payments`, `mock_tests`, `questions`, and `mock_test_attempts` RLS/RPC policies (via `supabase_mcp.get_advisors` + targeted SQL verification) so expired or revoked entitlements cleanly reject unauthorized question fetches and attempt starts at both Postgres RLS and client layers.
3. **Idempotent Payment Retry & Receipt Recovery (`CourseCheckoutDialog.tsx`, `PurchasedCoursesPage.tsx`, `entitlementsAndPayments.ts`):**
   - Harden interrupted mobile UPI / Razorpay verification retry UX so flaky reconnects reconcile cleanly without double-charging or duplicating `My Purchase` receipt records, with deterministic Vitest coverage.

---

## 4. Mandatory 7-Step Closeout Checklist (`version-ritual`)

- [ ] Bump `package.json` (`1.0.387`) and `android/app/build.gradle` (`versionCode 49`, `versionName "1.49"`).
- [ ] Run `npx.cmd tsc --noEmit`, targeted Vitest suites, `npx.cmd vite build`, `supabase_mcp.get_advisors` (`0` ERRORs), and live Chrome DevTools QA (Desktop `1280x800` + Mobile `390x844`, Light & Dark, `0` console errors, `0px` overflow).
- [ ] Create `docs/versions/v1.0.387.md`.
- [ ] Append `DEC-0099` (and any `OLD-078`) to `docs/DECISIONS_MASTER.md`.
- [ ] Prepend IST release entry to `docs/APP_JOURNEY_LOG.md`.
- [ ] Update `docs/blueprint/v2.0_blueprint.md` (mark `Step 7` `[x] DONE`, promote `Step 8` `v1.0.388` to High-Def NEXT).
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`), run Zero-Leak scan, commit scoped files, open PR, watch CI checks, squash-merge (`--delete-branch`), watch `deploy.yml` on `main` to `success`, and run local post-merge sync/cleanup.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow v1.0.387 (Gen 2 Step 7) following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> active v2.0_blueprint.md). Audit and execute Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification (checking Circuit Breakers #1, #3, and #5 upfront before editing), verify with tsc, vitest, vite build, Supabase Advisors, and live Chrome DevTools QA (Desktop + Mobile Light/Dark), then complete the full 7-step version-ritual closeout, PR merge, and GitHub Pages deploy check.
```
