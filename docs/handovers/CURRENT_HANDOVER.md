# MindFlow Live Handover Baton (CURRENT_HANDOVER.md)

> **Cold-Start Instruction:** Always read `CURRENT_HANDOVER.md` -> [`docs/DECISIONS_MASTER.md`](../DECISIONS_MASTER.md) -> [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md). Never load `docs/versions/*` or `docs/APP_JOURNEY_LOG.md` during cold start.

---

## 1. Current Verified State
- **Latest Version:** `v1.0.386.9.7.3` (`22 December 2026`, `feat/v1.0.386.9.7.3-series-ui-autohide-nav` -> `main`)
- **CI/CD Policy:** `.github/workflows/deploy.yml` auto-runs on PR & `main` push; `.github/workflows/android-build.yml` is manual `workflow_dispatch`-only (trigger on demand via `gh workflow run android-build.yml --ref main` when requested).
- **Android Manifest:** `versionCode 44`, `versionName "1.44"` (`android/app/build.gradle`)
- **Baseline Health (Verified Post-Final-Edit):**
  - Typecheck (`tsc --noEmit`): `0` errors
  - Vitest Mock Tests Suites: `6/6` files, `33/33` passed (`v10386_9_7_1_dualViewAndPypHide` `4/4`, `v10386_9_7_tre4ExpertTracks` `3/3`, `roadmapLockView` `5/5`, `v10386_1_quizMockOnboardingPauseSort` `6/6`, `v10386_8_dualModeSwitching` `5/5`, `v10386_8_2_learningTimerPolicy` `6/6`)
  - Build (`vite build`): `5587` modules transformed, `223` PWA precache entries (`5891.97 KiB`)
  - Live Cloudflare Worker (`mindflow-live-proxy`): `version: "1.0.386.9.7.2"`, `hasSecrets: true`, `defaultModels: ["gemini-4-live","gemini-3.8-live","gemini-2.5-flash-native-audio-preview-12-2025"]`
  - Live Supabase (`sjcfagpjstbfxuiwhlps`): Migration `20261222100000_mindy_audio_bucket_and_live_search_model.sql` applied; `mindy-audio` public bucket (`11/11` HTTP `200`, 4 RLS policies); Security Advisors `0` ERRORs
  - Live Browser (Chrome DevTools MCP): Mobile (`390x844`) & Desktop (`1280x800`) verified on `#/mcqs/test-series/series/577f6437-cdb6-4f78-a405-dfac02186d02` & `#/mcqs/test-series` — decluttered `Day X · Date [TODAY]` directly under header, `#E8ECF2` light / `slate-900` dark canvas, `bg-amber-500 text-black` `#01` pills, zero mode badges, `SeriesViewSettingsSheet` `44x44px` trigger on both rails, scroll-aware auto-hiding bottom nav (`translate-y-[calc(100%+2.5rem)]`, `maxScroll < 64` guard, zero AI orb peek, synced floating overlays), `0px` overflow, `0` console errors
- **Previous Dossier:** [`docs/versions/v1.0.386.9.7.3.md`](../versions/v1.0.386.9.7.3.md)

---

## 2. Workstation Slot & Dev Port Rules
| Slot | Workspace Directory | Branch Rule | Dev Port | Preview URL |
| :--- | :--- | :--- | :---: | :--- |
| **Slot 1 (Host)** | Repo root (`main` host) | Sole owner of `main`; pull `origin/main` first; branch `feat/vX.Y.Z-<slug>` | `3000` | `http://localhost:3000/` |
| **Slot 2 (Worker 1)** | `worktrees/.../supabase_user_profiles_count` | Never checkout `main`; `git checkout -B feat/vX.Y.Z-<slug> origin/main` | `3001` | `http://localhost:3001/` |
| **Slot 3 (Worker 2)** | `worktrees/.../update_main_feature_branch` | Never checkout `main`; `git checkout -B feat/vX.Y.Z-<slug> origin/main` | `3002` | `http://localhost:3002/` |

- Always check `pwd` and branch on startup. Verify Vite startup output before reporting URLs.

---

## 3. Critical Active Invariants (Quick Reference)
- `DEC-0005`: Never remove `<HashRouter>` (`src/App.tsx`) or OAuth hash token interception (`useAppBootstrap.ts`). Zero Guest Mode (`DEC-0006`).
- `DEC-0007` / `DEC-0008`: Native Android APK feel (`>=44x44px` `type="button"` controls, `<KeyboardAwareBottomBar>`, `0px` horizontal overflow), HTML `<dialog>` / `popover="auto"` Top-Layer UI, `<16ms` INP.
- `DEC-0083` / `DEC-0085`: Never run `DOMPurify.sanitize()` before `<ReactMarkdown>`; keep `audit_question_format_issues()` at `0` rows after uploads; keep `isHindiDominantLine()` and bidirectional `LearningSession` swipe.
- `DEC-0086` / `DEC-0087` / `DEC-0089`: Keep `PYQ Papers` tab hidden strictly when count is `0`; keep `Day-Wise` default starting directly below `DedicatedPageHeader` with `SeriesViewSettingsSheet` (`44x44px` `rightSlot` on both `ExpertMockDayRail` and `ExpertMockTrackRail`); keep `Tests in this Series` heading inside `series-bottom-info-section`; keep `isBottomNavHidden` single-owned in `useLayoutStore` with `maxScroll < 64` guard and `translate-y-[calc(100%+2.5rem)]`; keep `MockTestListCard` free of mode pills with `bg-amber-500 text-black` index badges; preserve `#E8ECF2` light canvas on `TestsListPage`.
- `DEC-0088`: Keep `gemini-4-live` strictly #1 in `ai_feature_config.live_talk` and `workerCore.js`; NEVER combine `thinkingLevel` and `functionDeclarations` on `gemini-4-live`; keep `mindyAudioService.stopAll()` synchronous before live mic connect; keep `<MindyAvatar />` single source of truth; keep `AIHome` hero clean (3D Mindy + single `Talk to Mindy` CTA; `FsrsMemoryCurveCard` on `/todays-plan`); keep immutable **Aalok** creator attribution & sanitized `<user_preferences>`.
- Zero-Shortcut Rule: No dummy stubs/mocks/placeholders. Never commit secrets, personal emails, tokens, or local OS paths.

---

## 4. Next Execution Brief: Blueprint Step 7 (`v1.0.387`)
- **Milestone:** **Step 7 (`v1.0.387`) — Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification**
- **Target Scope:**
  1. **Admin Course/Pricing & Enrollment Diagnostic Tools (`src/features/admin/test-series/`, `src/features/admin/financials/`):** Upgrade Admin CMS and Financials views with bulk course/demo controls, Admin `MIND-*` Student-ID enrollment diagnostic lookup, revoke/extend diagnostics, and `invalidateAdminCmsCatalogCaches()` propagation.
  2. **Hardened RLS & Locked Question Verification:** Address the verified `v1.0.386.9.7.1` RLS audit finding — `mock_tests` `SELECT` RLS enforces `release_date <= now()`, **but** does NOT yet enforce `user_course_entitlements` for paid series (`price_inr > 0`, `is_free_demo = false`), and `public.questions` `SELECT` policy is `TO public USING (true)`. Plan a non-breaking paid-gating boundary without breaking Custom Quiz Studio / Subject Hub.
  3. **Idempotent Payment Retry & Receipt Recovery (`CourseCheckoutDialog.tsx`, `PurchasedCoursesPage.tsx`, `entitlementsAndPayments.ts`):** Harden interrupted mobile UPI / Razorpay verification retry UX so flaky reconnects reconcile cleanly without double-charging or duplicating receipts.
- **Circuit Breakers to Check Before Editing:** Check `CB#1` (`>10` files), `CB#3` (RLS/RPC migrations), and `CB#5` (entitlement/payment boundary changes).

---

## 5. Starter Prompt for Next Chat
```text
Execute Gen 2 Blueprint Step 7 (v1.0.387): Admin Enrollment Audit, Edge-Case Payment Recovery & Hardened RLS Verification.

First follow GEMINI.md cold-start order cleanly (CURRENT_HANDOVER.md -> DECISIONS_MASTER.md -> v2.0_blueprint.md), confirm workspace slot & clean origin/main sync, inspect Admin Financials/CMS enrollment diagnostics, CourseCheckoutDialog / PurchasedCoursesPage / entitlementsAndPayments.ts idempotent retry recovery, and live Supabase RLS/RPC boundaries (note: mock_tests SELECT RLS checks release_date but NOT user_course_entitlements for paid courses, and questions SELECT is TO public USING (true)). Present a concise System-2 cognitive pre-flight & file count (checking Circuit Breakers #1/#3/#5 before editing), implement end-to-end on feat/v1.0.387-enrollment-payment-rls-audit, verify with tsc + full vitest + vite build + Supabase Advisors + Chrome DevTools MCP (Desktop & Mobile), and complete the full 7-step closeout & post-merge ritual.
```
