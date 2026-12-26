# MindFlow Live Handover Baton (`CURRENT_HANDOVER.md`)

> **Cold-Start Budget:** Strictly `< 10 KB`. Overwritten at the close of every version chat per `version-ritual`.

---

## 1. Current Verified Baseline Snapshot

- **Live Version:** `v1.0.387` (`package.json`: `1.0.387`, `android/app/build.gradle`: `versionCode 50`, `versionName "1.50"`)
- **Completed Release:** `v1.0.387` — **Gen 2 `Step 7`: Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification** (`DEC-0100`, `OLD-079`). Applied live Supabase migration `20261226110000_v1_0_387_enrollment_audit_payment_idempotency_rls.sql` revoking `anon`/write grants on `public.payments`, hardening `enforce_mock_test_attempt_mode()` on `INSERT` (`session_user` + `request.jwt.claim.role`), enabling idempotent `submit_course_payment_request()` retries, adding `admin_revoke_course_entitlement` & `admin_extend_course_entitlement` RPCs (immutable `payments` revenue rows), and enriching `lookup_student_for_enrollment()`. Shipped Admin `MIND-*` entitlement diagnostics, bulk CMS demo/lock/publish controls, `CourseCheckoutDialog` retry reconciliation, `PurchasedCoursesPage` `revoked` precedence + order-code dedupe, and `PreparedMockExamPage` paid non-demo `forceRefresh: true` fail-closed lock recovery.
- **Live Edge / Worker Infrastructure:**
  - Supabase `chat-ai`: **`version 36`** (`ACTIVE`, `verify_jwt: false`, self-authenticated, strict CORS verified).
  - Cloudflare `mindflow-live-proxy`: **`version 1.0.386.9.7.8.1`** (`hasSecrets: true`).
- **Verification Proof:**
  - Live SQL `ROLLBACK` simulation (`sjcfagpjstbfxuiwhlps`): `ALL_5_LIVE_RLS_RPC_ASSERTIONS_PASSED`.
  - Supabase Advisors: `security` **`0` `ERROR`s**, `performance` **`0` `ERROR`s** (`multiple_permissive_policies` `72 → 71`).
  - `npx.cmd tsc --noEmit`: **`0` errors**.
  - Vitest: `adminTestSeriesCms` (`18/18`), `paidCoursesAndCbtUX` (`18/18`), `v10386_offlineEntitlementsSync` (`3/3`), `v10387_adminEnrollmentAndPaymentRecovery` (`8/8`) — **`47/47` passed**.
  - `npx.cmd vite build`: `5,594` modules, `228` PWA precache entries (`6142.66 KiB`), **`0` `Circular chunk` warnings**, **`0` ESM cycles** across 239 chunks (`vendor-syntax` referenced solely by `LazySyntaxHighlighter-DW4oeQ_S.js`).
  - Production `vite preview` Chrome DevTools QA: Desktop `1280x800` & Mobile `390x844` (Light & Dark), `0` console errors/issues, `0px` overflow, `0` sub-44px targets, RBAC redirects verified for `#/admin/financials`, `#/admin/test-series`, and `#/purchased`.
- **Pre-existing Local Dirty Files (NEVER stage or discard):** `docs/prompts/mock_series_cover_template.md`, `powershell.bat`, `supabase/.temp/`.

---

## 2. Workstation & Runtime Testing Rules

- **Single Local Checkout (Solo Standard):** Work in **Local** workspace mode on repository root (`port 3000`: `npm.cmd run dev` → `http://localhost:3000/`). Never create persistent `worker-*` worktrees.
- **Windows Shell:** PowerShell 5.1 (`;` instead of `&&`, `npx.cmd tsc --noEmit`, `npx.cmd vitest --run --pool=forks --maxWorkers=1`, `npx.cmd vite build`). GitHub CLI at `C:\Program Files\GitHub CLI\gh.exe` (run `gh auth setup-git` before pushing).
- **Android Build Policy:** `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only; never trigger automatically unless explicitly requested.
- **Hard Invariants:** Preserve `<HashRouter>` & OAuth hash interception (`DEC-0005`), no Guest Mode (`DEC-0006`), `>=44x44px` `type="button"` `active:scale-95` touch targets, `0px` horizontal overflow, zero `window.alert`/`window.confirm`/`window.prompt` & shared `src/utils/clipboard.ts` (`DEC-0098`), one-way `vite.vendorChunks.ts` (`0` ESM cycles), dynamic `<LazySyntaxHighlighter />`, `isFullyHydratedQuestionList()`, no `window.location.reload()` in `handleTakeoverSession` (`DEC-0099`), no `anon`/write grants on `public.payments`, no `current_user` inside `SECURITY DEFINER` triggers, `matchedEnt.status === 'revoked'` ahead of `receipt.status === 'paid'`, paid non-demo `forceRefresh: true` fail-closed background checks (`DEC-0100`), and strict Zero-Leak privacy.

---

## 3. Pre-Planned Execution Brief for Next Version (`v1.0.388`)

### Target: Gen 2 `Step 8` (`v1.0.388`) — Automated Vitest & Playwright Paid Course & Assessment E2E Suite
*(Next in `docs/blueprint/v2.0_blueprint.md` ahead of `Step 9` `v1.0.389` Mobile WebView Perf/Bundle/Security Audit & `Step 10` `v1.0.390` Gen 2 Sign-Off.)*

**Deliverables:**
1. **Playwright E2E Suite (`e2e/`):** Expand deterministic `--workers=1` specs across Desktop (`1280x800`) and Mobile (`390x844`) verifying guest auth portal, RBAC redirects (`#/admin/financials`, `#/admin/test-series`, `#/purchased`), route health, `0px` horizontal overflow, `>=44x44px` controls, and `0` console errors.
2. **Vitest Integration Matrix (`src/features/mock-tests/__tests__/`, `src/pages/__tests__/`):** Close remaining coverage gaps on `AdminTestSeriesDashboard` bulk demo/lock/publish actions (skipping invalid drafts cleanly), `CourseCheckoutDialog` idempotent UI banner & offline UTR preservation, `PurchasedCoursesPage` bundle renewals, and modular CBT switching (`BPSC`, `TCS iON`, `Eduquity`).
3. **Full Regression Gate:** Run `npx.cmd tsc --noEmit`, `npx.cmd vitest --run --pool=forks --maxWorkers=1`, `npx.cmd playwright test --workers=1`, `npx.cmd vite build`, and ESM cycle check (`0` cycles).

---

## 4. Mandatory 7-Step Closeout Checklist (`version-ritual`)

- [ ] Bump `package.json` (`1.0.388`) and `android/app/build.gradle` (`versionCode 51`, `versionName "1.51"`).
- [ ] Run `npx.cmd tsc --noEmit`, full Vitest suite, `npx.cmd playwright test --workers=1`, `npx.cmd vite build` (`0` ESM cycles), and live Chrome DevTools check.
- [ ] Create `docs/versions/v1.0.388.md`.
- [ ] Append `DEC-0101` (and any `OLD-080`) to `docs/DECISIONS_MASTER.md`.
- [ ] Prepend IST release entry to `docs/APP_JOURNEY_LOG.md`.
- [ ] Update `docs/blueprint/v2.0_blueprint.md` (mark `Step 8` `[x] DONE`, promote `Step 9` `v1.0.389` to High-Def NEXT).
- [ ] Overwrite `docs/handovers/CURRENT_HANDOVER.md` (`<10 KB`), run Zero-Leak scan, commit scoped files, open PR, watch CI checks, squash-merge (`--delete-branch`), watch `deploy.yml` on `main` to `success`, and run local post-merge sync/cleanup.

---

## 5. Exact Copy-Paste Starter Prompt for Next Fresh Chat

```text
Start MindFlow v1.0.388 (Gen 2 Step 8) following GEMINI.md cold-start order (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> active v2.0_blueprint.md). Expand and run the automated Vitest & Playwright Paid Course & Assessment E2E Suite (Desktop 1280x800 + Mobile 390x844, covering Admin bulk demo/lock controls, payment idempotency/offline UTR, bundle renewals, modular CBT switching, and RBAC redirects), verify tsc, full vitest, playwright --workers=1, vite build (0 ESM cycles), and complete the full 7-step version-ritual closeout, PR merge, and GitHub Pages deploy check.
```
