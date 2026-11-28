# MindFlow Handover Baton (`CURRENT_HANDOVER.md`)

> **First Read on Cold Start!** Keep `< 6 KB`. Full spec: [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md).

---

## 1. Verified Baseline
- **Last:** **`v1.0.385.6`** *(Step `5F`, `feat/v1.0.385.6-studio-blueprints-headers-cloudinary`)* — `pkg` `1.0.385.6` | Android `1.18` (`18`) *(Prior: `v1.0.385.5`)*
- **Proof:** `tsc` `0` err | `vitest` (`51`/`363`, `351s`) | `vite build` (`5509` mod, `216` PWA / `7305.96 KiB`) | `playwright` (`2/2`) | Desktop `1280x800` & Mobile `390x844` DevTools MCP (`0` err, `0px` overflow, `0` nested `<button>`).
- **PENDING DB:** [`20261126220000_v1_0_384_bundles_shifts_mind_id.sql`](../../supabase/migrations/20261126220000_v1_0_384_bundles_shifts_mind_id.sql) — queued for `v1.0.386` (`sjcfagpjstbfxuiwhlps`).
- **SMTP & Slots:** Brevo (`:587`) + OTP live. Slots: `main` (`:3000`) | `worker-1` (`:3001`) | `worker-2` (`:3002`).

## 2. Critical Invariants (`DECISIONS_MASTER.md` `DEC-0001`–`0041`)
- Preserve `<HashRouter>`, OAuth hash parsing (`useAppBootstrap.ts`, `extractAuthHashParams`, `mindflow_auth_hydrating`), `0ms` IndexedDB, `DB_TABLES`/`DB_RPCS`, real auth (`DEC-0001`..`0006`,`0018`).
- Keep 13-subject `question_taxonomy`, 5-key v3.0 `explanation`, `<QuizExplanation />`, `DedicatedPageHeader` + `isHeaderHiddenRoute` (`/mcqs`, `/notification(s)`, `/mcqs/test-series*`, `/quiz/library*`, `/purchased`), 5-tab footer, `#/exam/:testId` `resolveMockTestAccess`, `overflow-x-clip`+`fixed bottom-0` CBT footers, `>=6px` AI orb gap (`DEC-0030`–`0033`).
- Keep `<TestLeaderboardCard />` ONLY in `PreparedMockResultPage` `Leaderboard`, `1:1` `SwipeableTabViewport` + `.mf-h-rail`, `examOnboardingRegistry`, `MIND-`/`ORD-`, `MAX_QUIZ_QUESTIONS = 300`, `examDomainGroups`, `compareExamDateShiftsDesc` (`DEC-0029`–`0034`).
- Keep `__cbt_meta` stripped, `validatePasswordPolicy()`, `formatAuthError()`, `AUTH_EMAIL_TIMEOUT_MS = 30000` + `TimeoutError` guard, zero-tab `AuthPage`, `<EmailOtpInput />` (`shouldCreateUser: false`, `mindflow_recovery_otp_pending`), `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar fullWidth>`, `scroll-mb-28`, `lang="hi"`, `<NativeDialog>`, zero `navigate(-1)` (`DEC-0035`–`0039`).
- Keep `QuizConfig` 5-color cards + `1A` lazy rows + progressive Subject->Topic->Sub-Topic auto-unfold (keeping parent open on `<768px`, `useReducedMotion()`), route-locked exam separation + `hasHydratedInitialFiltersRef`, non-destructive pruning + lazy `includeTags` `<4ms`, `<TagSearchBottomSheet />`, `2A` `All (N)` + `<CreateQuizModeSheet />` (`DEC-0040`,`0041`).
- Keep Exam Blueprints (God-Mode) Admin-only (`McqsQuizHomePage`, `QuizConfig`, `AppRoutes` `ADMIN` + `GodQuizResult`), `"Saved Quizzes"`, inside-border sibling `<InfoHintPopover>` (`0` nested `<button>`), `resolveSafeNotificationLink()`, Cloudinary `mindflow/mock-series` (`<=2MB`, `.webp/.jpg/.png`, `f_auto,q_auto,w_800`), and `BrandedThumbnail` `onError` fallback (`DEC-0041`).

---

## 3. Target Execution Brief: `v1.0.385.7` (Gen 2 Step `5G`, ahead of `v1.0.386`)
- **Branch:** `feat/v1.0.385.7-username-signin-profile-rls` | **Guards:** `<= 10` files (`CB#1`), `0` deps (`CB#2`), **STOP & confirm DDL/RLS (`CB#3`) and Auth (`CB#5`)**.
- **Scope (`v2.0_blueprint.md` Step `5G`):**
  1. **Unique Username Sign-In (incl. Google OAuth):** Case-insensitive unique `@username` claim/onboarding (incl. Google OAuth) + Email-or-Username sign-in in zero-tab `AuthPage.tsx` (`DEC-0039`), preserving `DEC-0005`/`0037`/`0038`.
  2. **Native Android Style A Profile & Edit Profile Overhaul:** Upgrade `ProfilePage.tsx` & Edit Profile to Style A (`DedicatedPageHeader`, `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar>`, `scroll-mb-28`, preserving `MIND-` copy & `ManageTargetExamsModal`).
  3. **`profiles` RLS Hardening:** Harden `public.profiles` RLS + safe `SECURITY DEFINER SET search_path = public, pg_temp` lookup RPC (`supabase_mcp.get_advisors` `0` `ERROR`s).

## 4. Phase 4 Checklist (`v1.0.385.7`)
1. Bump `package.json` (`1.0.385.7`) & `android/app/build.gradle` (`19`, `"1.19"`).
2. Write `docs/versions/v1.0.385.7.md`; update `DECISIONS_MASTER.md` (`DEC-0042`), `APP_JOURNEY_LOG.md`, `v2.0_blueprint.md` (`5G` DONE, Step 6 `v1.0.386` NEXT), `CURRENT_HANDOVER.md` (`< 6 KB`); secret-scan, PR/CI merge, sync `main`, output `v1.0.386` prompt.

---

## 5. Starter Prompt for `v1.0.385.7` (Copy-Paste into Fresh Chat)

```text
Start a new MindFlow session under AGENTS.md, GEMINI.md, and .agents/skills/version-ritual/SKILL.md.
Read in strict Cold-Start order ONLY:
1. docs/handovers/CURRENT_HANDOVER.md
2. docs/DECISIONS_MASTER.md
3. docs/blueprint/v2.0_blueprint.md

Execute Bridge Release v1.0.385.7 (Gen 2 Step 5G, ahead of v1.0.386) on branch feat/v1.0.385.7-username-signin-profile-rls (<= 10 files, 0 new deps; pause & confirm with user per CB#3/CB#5 before applying any profiles DDL/RLS or Auth flow changes):
(1) Unique Username Sign-In (including Google OAuth accounts): allow case-insensitive unique @username claim/onboarding and Email-or-Username sign-in resolution inside MindFlow's zero-tab linear AuthPage (preserving OAuth hash extraction, DPDP consent, and 30s auth email timeout/error mapping);
(2) Native Android Style A Profile & Edit Profile Overhaul: upgrade ProfilePage & Edit Profile into a clean Native Android Style A layout (DedicatedPageHeader, >=44x44px type="button" active:scale-95, KeyboardAwareBottomBar, scroll-mb-28, preserving MIND- Student ID copy and ManageTargetExamsModal state ownership);
(3) profiles RLS Hardening: audit and harden public.profiles RLS policies and any username lookup RPC (SECURITY DEFINER SET search_path = public, pg_temp) to prevent cross-user PII leakage, verified with supabase_mcp.get_advisors (0 ERRORs).
Run System-2 Pre-Flight; verify with Vitest, tsc --noEmit, full vitest (--pool=forks --maxWorkers=1), vite build, playwright (--workers=1), and Desktop/Mobile DevTools MCP, then complete all 7 Phase 4 closeout steps and output the v1.0.386 starter prompt.
```
