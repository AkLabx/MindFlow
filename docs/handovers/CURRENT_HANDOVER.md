# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.388` (`package.json`: `1.0.388`, `android/app/build.gradle`: `versionCode 51`, `versionName "1.51"`)
- **Completed Release:** `v1.0.388` — **Gen 2 `Step 8`: Automated Vitest & Playwright Paid Course & Assessment E2E Suite** (`DEC-0101`, `OLD-080`). Added `e2e/gen2-paid-rbac-and-admin-e2e.spec.ts` (`6/6` Desktop `1280x800` & Mobile `390x844`: guest auth portal, RBAC redirects, Admin bulk demo/lock/publish + `MIND-100042` revoke diagnostics, expiring bundle renewal + offline UTR preservation + online idempotent retry, modular CBT switching), added `src/features/mock-tests/__tests__/v10388_gen2PaidAndAssessmentMatrix.test.tsx` (`6/6`), and synced `e2e/mock-tests-smoke.spec.ts` (`1/1`) & `e2e/paid-courses-cbt-ux.spec.ts` (`2/2`) with `v1.0.386.9.7.6` exam RPC mocks, `serviceWorkers: 'block'`, and strictly scoped `UX-26` offline short-circuit error filtering.
- **Live Edge / Worker Infrastructure:**
  - Supabase `chat-ai`: **`version 36`** (`ACTIVE`, `verify_jwt: false`, self-authenticated, strict CORS verified).
  - Cloudflare `mindflow-live-proxy`: **`version 1.0.386.9.7.8.1`** (`hasSecrets: true`).
  - Supabase SQL baseline: `20261226110000_v1_0_387_enrollment_audit_payment_idempotency_rls.sql` live on `sjcfagpjstbfxuiwhlps`.
- **Verification Proof:**
  - `npx.cmd tsc --noEmit`: **`0` errors**.
  - Full Vitest (`--run --pool=forks --maxWorkers=1`): **`99/99` files, `709/709` tests passed**.
  - Full Playwright (`--workers=1 --trace=off` against production `vite preview`): **`9/9` passed** (`mock-tests-smoke` `1/1`, `paid-courses-cbt-ux` `2/2`, `gen2-paid-rbac-and-admin-e2e` `6/6`).
  - `npx.cmd vite build`: `5,594` modules, `228` PWA precache entries (`6142.66 KiB`), **`0` `Circular chunk` warnings**, **`0` ESM cycles** across `239` chunks.
  - Chrome DevTools MCP QA (`http://127.0.0.1:3000/#/`): Desktop `1280x800` & Mobile `390x844` — `0px` horizontal overflow, `0` sub-44px targets, `0` console errors/issues, and clean RBAC redirects for `#/admin/financials`, `#/admin/test-series`, and `#/purchased`.
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout (Solo Standard):** Work in **Local** workspace mode on repository root (`port 3000`: `npm.cmd run dev` → `http://localhost:3000/`). Never create persistent `worker-*` worktrees.
- **Windows Shell:** PowerShell 5.1 (`;` instead of `&&`, `npx.cmd tsc --noEmit`, `npx.cmd vitest --run --pool=forks --maxWorkers=1`, `npx.cmd vite build`, `npx.cmd playwright test --workers=1 --trace=off`). Run Playwright against `vite preview` (`dist/`) on port `3000` with `serviceWorkers: 'block'` in mocked contexts for fast, deterministic results. GitHub CLI at `C:\Program Files\GitHub CLI\gh.exe` (run `gh auth setup-git` before pushing).
- **Android Build Policy:** `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only; never trigger automatically unless explicitly requested.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95` touch targets, `0px` horizontal overflow, zero `window.alert`/`window.confirm`/`window.prompt` & shared `src/utils/clipboard.ts` (`DEC-0098`), one-way `vite.vendorChunks.ts` (`0` ESM cycles), dynamic `<LazySyntaxHighlighter />`, `isFullyHydratedQuestionList()`, no `window.location.reload()` in `handleTakeoverSession` (`DEC-0099`), no `anon`/write grants on `public.payments`, no `current_user` inside `SECURITY DEFINER` triggers, `matchedEnt.status === 'revoked'` ahead of `receipt.status === 'paid'`, paid non-demo `forceRefresh: true` fail-closed checks (`DEC-0100`), RPC-synced Playwright exam mocks with `serviceWorkers: 'block'` (`DEC-0101`), and strict Zero-Leak privacy.

---

## 3. Pre-Planned Execution Brief for Next Version (`v1.0.389`)

### Target: Gen 2 `Step 9` (`v1.0.389`) — Mobile WebView Performance, Bundle Budget & Security Advisor Audit
*(Next in `docs/blueprint/v2.0_blueprint.md` ahead of `Step 10` `v1.0.390` Gen 2 Release Sign-Off & Gen 3 Handoff.)*

**Deliverables:**
1. **Supabase Advisors & RPC Security Audit (`sjcfagpjstbfxuiwhlps`):** Run `get_advisors` (`security` + `performance`) across all Gen 2 tables (`mock_series_bundle_items`, `user_course_entitlements`, `payments`, `question_taxonomy`, `exam_catalog`), verify `SECURITY DEFINER SET search_path = public, pg_temp` guards & `payments` privilege revokes, and fix/triage any actionable advisor warnings (zero unapproved destructive DDL).
2. **Bundle Budget, Chunk Graph & Precache Audit (`dist/`, `vite.vendorChunks.ts`):** Measure top chunk sizes (`vendor-syntax`, `vendor-export`, `index`, `CrewAvatar3D`, `ActiveChatRoom`, `AdminTestBuilderPage`), confirm `0` ESM cycles, and trim any unnecessary eager imports or precache bloat while keeping `<LazySyntaxHighlighter />` isolated.
3. **Mobile WebView Perf & Ergonomics Audit (`390x844` Chrome DevTools Traces + Back/Keyboard):** Profile filtering, swipe gestures (`SwipeableTabViewport`), and cold hydration traces against `<16ms` INP targets (`scheduler.yield()`), and verify Android hardware back (`useHardwareBackButton.ts`) & `<KeyboardAwareBottomBar>` across Gen 2 routes.

---

## 4. Mandatory 7-Step Closeout Checklist (`version-ritual`)

- [ ] Bump `package.json` (`1.0.389`) and `android/app/build.gradle` (`versionCode 52`, `versionName "1.52"`).
- [ ] Run `npx.cmd tsc --noEmit`, `npx.cmd vitest --run --pool=forks --maxWorkers=1`, `npx.cmd playwright test --workers=1 --trace=off` (on `vite preview`), `npx.cmd vite build` (`0` ESM cycles), Supabase `get_advisors`, and Mobile `390x844` Chrome DevTools perf/UX trace.
- [ ] Create `docs/versions/v1.0.389.md`.
- [ ] Append `DEC-0102` (and any `OLD-081`) to `docs/DECISIONS_MASTER.md`.
- [ ] Prepend IST release entry to `docs/APP_JOURNEY_LOG.md`.
- [ ] Update `docs/blueprint/v2.0_blueprint.md` (mark `Step 9` `[x] DONE`, promote `Step 10` `v1.0.390` to High-Def NEXT).
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`), run Zero-Leak scan, commit scoped files, open PR, watch CI checks, squash-merge (`--delete-branch`), watch `deploy.yml` on `main` to `success`, and run local post-merge sync/cleanup.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow v1.0.389 (Gen 2 Step 9) following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> active v2.0_blueprint.md). Execute the Mobile WebView Performance, Bundle Budget & Supabase Security/Performance Advisor Audit across all Gen 2 tables/RPCs, chunk sizes/0 ESM cycles, <16ms INP/swipe/hydration traces, and Android HW-back/KeyboardAwareBottomBar ergonomics on 390x844, verify tsc/vitest/playwright/vite build, and complete the full 7-step version-ritual closeout, PR merge, and GitHub Pages deploy check.
```
