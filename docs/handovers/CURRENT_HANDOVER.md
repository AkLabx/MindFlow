# MindFlow Handover Baton (`CURRENT_HANDOVER.md`)

> **First Read on Cold Start!** Strict `< 10 KB` (`DEC-0044`). Full roadmap: [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md).

---

## 1. Verified Baseline Snapshot
- **Latest Completed Release:** **`v1.0.385.8.2.2`** *(Gen 2 Step `5L` on `main`)*
  - `package.json`: `1.0.385.8.2.2` | `android/app/build.gradle`: `versionCode 24`, `versionName "1.24"`
- **Verification Proof:**
  - `npx.cmd tsc --noEmit` (post-final-edit): **0 errors** | `npx.cmd vite build` (post-final-edit): **5,518 modules, 218 PWA entries (`7448.31 KiB`), 0 CSS warnings**
  - `npx.cmd vitest --run --pool=forks --maxWorkers=1 src/features/community/` (post-final-edit): **4/4 files, 28/28 passed** (`v1_0_385_8_2_2_chatApiRls` `8/8`, `v1_0_385_8_2_2_chatroomParityRlsVoiceEmoji` `7/7`, `v1_0_385_8_2_1_chatroomMediaUx` `9/9`, `communityApi.publicProfiles` `4/4`)
  - Full `vitest --run --pool=forks --maxWorkers=1` (prior to final `ChatEmojiPicker` `44px` CSS class update): **57/57 files, 417/417 passed (`481.19s`)** | `playwright test --workers=1`: **2/2 passed (`1.6m`)**
  - `supabase_mcp.get_advisors`: **0 security `ERROR`s, 0 new `auth_rls_initplan` or chat index issues**
  - Chrome DevTools MCP (`1280x800` & `390x844`): `#/messages`, `#/messages/:roomId` (`56x56px` `AttachmentBottomSheet` tiles, `>=44x44px` `ChatEmojiPicker`, Option A composer), & `#/u/:username` (`global-header` hidden, `<DedicatedPageHeader>`, `0px` overflow, `0` console errors)
- **Live Cloud Artifacts:**
  - Migrations live (`0` pending SQL): `20261126220000`, `20261129000000`, `20261129100000`, `v1_0_385_8_1_*`, `20261129210000` (4 applied `v1_0_385_8_2_2_*` parts). Edge Fn live: `register-username-account`.

## 2. Workstation & Runtime Rules
- **Multi-Slot Ports:** Slot 1 (`main` owner) = `:3000` | Slot 2 (`worker-1`) = `:3001` | Slot 3 (`worker-2`) = `:3002`.
- **Windows Shell:** Always use `npx.cmd` / `npm.cmd` in PowerShell (`;`, not `&&`), `--pool=forks --maxWorkers=1` for Vitest, `--workers=1` for Playwright.
- **Handover Size Rule (`DEC-0044`):** Keep `CURRENT_HANDOVER.md` **strictly `< 10 KB`** (`< 10,240 bytes`).

## 3. Critical Do-Not-Break Invariants (`DECISIONS_MASTER.md` `DEC-0001`–`0047`)
- Preserve `<HashRouter>`, OAuth hash parsing (`useAppBootstrap.ts`, `extractAuthHashParams`), `0ms` IndexedDB, `DB_TABLES`/`DB_RPCS`, real auth only (`DEC-0001`–`0006`, `0018`).
- Keep 13-subject `question_taxonomy`, 5-key `<QuizExplanation />`, `DedicatedPageHeader` + `isHeaderHiddenRoute`, 5-tab footer (`My Purchase`), `#/exam/:testId` `resolveMockTestAccess`, `overflow-x-clip`+`fixed bottom-0` CBT footers, `<TestLeaderboardCard />` only in `Leaderboard`, `1:1` `SwipeableTabViewport`, `MIND-`/`ORD-`, `MAX_QUIZ_QUESTIONS = 300`, `__cbt_meta` stripped (`DEC-0029`–`0035`).
- Keep `validatePasswordPolicy()`, `formatAuthError()`, `AUTH_EMAIL_TIMEOUT_MS = 30000`, zero-tab `AuthPage`, `<EmailOtpInput />` (`shouldCreateUser: false`), `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar fullWidth>`, `<NativeDialog>`, zero `navigate(-1)`, 5-color `QuizConfig`, Admin-only God-Mode, Cloudinary covers (`DEC-0036`–`0041`).
- Keep `3–24` `[a-z0-9_.]` `UNIQUE (lower(username))`, enumeration-safe `resolve_login_identifier()`, read-only `ProfilePage` + Dark-Mode `SettingsPage`, owner/admin `profiles` `SELECT` RLS, trigger-synced `public_profiles`, `<GoogleUsernameClaimDialog />`, `useVerificationGate`, 1-tap `Link Google Account`, `[-#:]` regex hygiene (`DEC-0042`–`0045`).
- Keep chat overlays inside `<NativeDialog>`, `URL.revokeObjectURL()` cleanup, `VoiceNotePlayer` `totalDuration`-free `Audio` deps + `w-5 h-5`, `MediaLightbox` 3-panel carousel (`-100%/0%/+100%`) & zoom/swipe lock, `returnTo`/`inboxReturnTo` back state, `useNotificationStore` toasts, `mark_chat_room_read`/`delivered`/`get_chat_inbox_summary`/`delete_chat_message_for_me`/`delete_chat_message_for_everyone`/`create_or_get_direct_chat_room` RPCs, `/u/` in `isHeaderHiddenRoute`, `batch_id` photo albums, `w-14 h-14` `AttachmentBottomSheet`, `ChatEmojiPicker` outside-dismiss + Option A composer, window-scoped Hold-to-Record voice gestures, and `chat_media` folder-ownership RLS (`DEC-0046`, `DEC-0047`).

---

## 4. Next Target Brief: `v1.0.385.8.3` (Step `5M` — Legacy Header/Dark-Mode Audit, Post-OAuth Link Toast & Playwright Stability)
- **Full Spec in [`v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md) (`Step 5M`):** `0` new deps, `0` SQL/Edge Fn edits:
  1. **Legacy Header, Dark-Mode & `navigate(-1)` Migration (`SupportPage.tsx`, `PostPage.tsx`, `ReelCommentsPage.tsx`, `MyReportsPage.tsx` / `PerformanceAnalytics.tsx`, `MainLayout.tsx`):** Migrate remaining legacy sub-pages to `<DedicatedPageHeader />` + `isHeaderHiddenRoute` suppression where appropriate, full dark-mode contrast (`dark:bg-slate-950`), `>=44x44px` `type="button"` `active:scale-95` controls, and deterministic back targets (`resolveHardwareBackTarget` + `returnTo`, zero `navigate(-1)`).
  2. **Post-OAuth `Link Google Account` Confirmation Toast (`SettingsPage.tsx`, `AuthContext.tsx`):** Surface clear confirmation feedback when returning from `supabase.auth.linkIdentity({ provider: 'google' })` OAuth redirect and sync `Google Connected` + `Password Enabled` badges immediately.
  3. **Playwright Dev-Server Hydration Stability (`e2e/mock-tests-smoke.spec.ts`, `playwright.config.ts`):** Harden cold-start `domcontentloaded` / splash readiness so `playwright test --workers=1` passes consistently on first cold local runs.
- **Circuit Breakers to Check Before Editing:** `CB#1` if `>10` files, `CB#5` for `MainLayout` / `AuthContext` OAuth linking redirects (`useAppBootstrap.ts` OAuth hash parser must remain intact).
- **Queued After `v1.0.385.8.3`:** `v1.0.386` (`Step 6` Offline Mock Caching, Entitlement Hydration & Sync Resilience).

## 5. Mandatory Phase 4 Closeout Checklist (Next Session)
1. Bump `package.json` & `android/app/build.gradle` (`versionCode` +1, `versionName`).
2. Create `docs/versions/vX.Y.Z.md`; update `docs/DECISIONS_MASTER.md`, `docs/APP_JOURNEY_LOG.md`, `docs/blueprint/v2.0_blueprint.md`, and overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`).
3. Run zero-leak scan, commit, push, open & merge PR via `gh`, sync `main`, and output the `v1.0.386` starter prompt.

---

## 6. Copy-Paste Starter Prompt for Next Session (`v1.0.385.8.3`)

```text
Start a new MindFlow session under AGENTS.md, GEMINI.md, and .agents/skills/version-ritual/SKILL.md.
Read in strict Cold-Start order ONLY:
1. docs/handovers/CURRENT_HANDOVER.md
2. docs/DECISIONS_MASTER.md
3. docs/blueprint/v2.0_blueprint.md

Plan & execute Gen 2 Bridge Release v1.0.385.8.3 (Step 5M — Legacy Header/Dark-Mode Audit, Post-OAuth Link Toast & Playwright Stability) on branch feat/v1.0.385.8.3-legacy-headers-link-toast-e2e ahead of Step 6 (v1.0.386):
(1) Audit remaining secondary screens (SupportPage, PostPage, ReelCommentsPage, MyReportsPage / PerformanceAnalytics, and MainLayout isHeaderHiddenRoute) — migrate to <DedicatedPageHeader />, dark mode, >=44x44px type="button" active:scale-95 controls, and deterministic returnTo/hierarchical back (zero raw navigate(-1));
(2) Add post-OAuth Link Google Account confirmation toast handling when returning from supabase.auth.linkIdentity({ provider: 'google' }) so Google Connected & Password Enabled badges update cleanly;
(3) Harden cold-start Playwright hydration stability (e2e/mock-tests-smoke.spec.ts / playwright.config.ts) + add comprehensive Vitest unit/component coverage for all v1.0.385.8.3 changes.

Check Circuit Breakers (CB#1 if >10 files, CB#5 for auth/navigation hooks) BEFORE editing; preserve 0 new dependencies; run System-2 Pre-Flight; verify with tsc --noEmit, full vitest (--pool=forks --maxWorkers=1), vite build, playwright test --workers=1, supabase_mcp.get_advisors, and Desktop/Mobile Chrome DevTools MCP; complete all 7 Phase 4 closeout steps (<10 KB CURRENT_HANDOVER.md), merge PR & sync main, and output the v1.0.386 starter prompt.
```
