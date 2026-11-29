# MindFlow Handover Baton (`CURRENT_HANDOVER.md`)

> **First Read on Cold Start!** Strict `< 10 KB` (`DEC-0044`). Full roadmap: [`docs/blueprint/v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md).

---

## 1. Verified Baseline Snapshot
- **Latest Completed Release:** **`v1.0.385.8.2.1`** *(Gen 2 Step `5K`, `PR #1153` on `main`)*
  - `package.json`: `1.0.385.8.2.1` | `android/app/build.gradle`: `versionCode 23`, `versionName "1.23"`
- **Verification Proof:**
  - `npx.cmd tsc --noEmit`: **0 errors** | `npx.cmd vite build`: **5,515 modules, 217 PWA entries (`7397.77 KiB`), 0 CSS warnings**
  - `npx.cmd vitest --run --pool=forks --maxWorkers=1`: **55/55 files, 402/402 passed** (`v1_0_385_8_2_1_chatroomMediaUx.test.tsx` `9/9`)
  - `npx.cmd playwright test --workers=1`: **2/2 passed (`1.4m`)**
  - `supabase_mcp.get_advisors` (`sjcfagpjstbfxuiwhlps`): **0 security `ERROR`s, 0 `auth_rls_initplan`, 0 `unindexed_foreign_keys`**
  - Chrome DevTools MCP (`1280x800` & `390x844`): `#/profile`, `#/messages`, `#/messages/:roomId`, and `SidePanel` verified (`0px` overflow, `0` `<44px` controls, `0` console errors)
- **Live Cloud Artifacts (`sjcfagpjstbfxuiwhlps`):**
  - Migrations live (`0` pending SQL): `20261126220000`, `20261129000000`, `20261129100000`, `v1_0_385_8_1_*`, `profiles_full_name_trgm_idx` dropped. Edge Fn live: `register-username-account`.

## 2. Workstation & Runtime Rules
- **Multi-Slot Ports:** Slot 1 (`main` owner) = `:3000` | Slot 2 (`worker-1`) = `:3001` | Slot 3 (`worker-2`) = `:3002`.
- **Windows Shell:** Always use `npx.cmd` in PowerShell (`;`, not `&&`), `--pool=forks --maxWorkers=1` for Vitest, `--workers=1` for Playwright.
- **Handover Size Rule (`DEC-0044`):** Keep `CURRENT_HANDOVER.md` **strictly `< 10 KB`** (`< 10,240 bytes`).

## 3. Critical Do-Not-Break Invariants (`DECISIONS_MASTER.md` `DEC-0001`–`0046`)
- Preserve `<HashRouter>`, OAuth hash parsing (`useAppBootstrap.ts`, `extractAuthHashParams`), `0ms` IndexedDB, `DB_TABLES`/`DB_RPCS`, real auth only (`DEC-0001`–`0006`, `0018`).
- Keep 13-subject `question_taxonomy`, 5-key `<QuizExplanation />`, `DedicatedPageHeader` + `isHeaderHiddenRoute`, 5-tab footer (`My Purchase`), `#/exam/:testId` `resolveMockTestAccess`, `overflow-x-clip`+`fixed bottom-0` CBT footers, `<TestLeaderboardCard />` only in `Leaderboard`, `1:1` `SwipeableTabViewport`, `MIND-`/`ORD-`, `MAX_QUIZ_QUESTIONS = 300`, `__cbt_meta` stripped (`DEC-0029`–`0035`).
- Keep `validatePasswordPolicy()`, `formatAuthError()`, `AUTH_EMAIL_TIMEOUT_MS = 30000`, zero-tab `AuthPage`, `<EmailOtpInput />` (`shouldCreateUser: false`), `>=44x44px` `type="button"` `active:scale-95`, `<KeyboardAwareBottomBar fullWidth>`, `<NativeDialog>`, zero `navigate(-1)`, 5-color `QuizConfig`, Admin-only God-Mode, Cloudinary covers (`DEC-0036`–`0041`).
- Keep `3–24` `[a-z0-9_.]` `UNIQUE (lower(username))`, enumeration-safe `resolve_login_identifier()`, read-only `ProfilePage` + Dark-Mode `SettingsPage`, owner/admin `profiles` `SELECT` RLS, trigger-synced `public_profiles`, `<GoogleUsernameClaimDialog />`, `checkUsernameAvailability()` 1-shot retry, `>=44px` outside-`<label>` legal links (`DEC-0042`–`0044`).
- Keep Community/Chat writes gated via `useVerificationGate` + `<VerifyIdentityModal />`, 1-tap `Link Google Account`, `<UnverifiedAccountBanner />`, scrubbed exports, `overscroll-behavior: none`, active-tab scroll-to-top, `SidePanel` active-route/badge, `[-#:]` regex hygiene (`DEC-0045`).
- Keep chat overlays inside `<NativeDialog>`, `URL.revokeObjectURL()` cleanup, `VoiceNotePlayer` `totalDuration`-free `Audio` deps, `MediaLightbox` zoom/swipe lock, `returnTo`/`inboxReturnTo` back state, `useNotificationStore` copy toasts, real `unread_count` + `last_message_status`, and badged `↓` smart scroll (`DEC-0046`).

---

## 4. Next Target Brief: `v1.0.385.8.2.2` (Step `5L` — User Pre-Approved CB#1/CB#3/CB#5; `v1.0.385.8.3` Saved for Later)
- **Full Spec in [`v2.0_blueprint.md`](../blueprint/v2.0_blueprint.md) (`Step 5L`):** `0` new deps, additive SQL migration (`CB#1`/`CB#3`/`CB#5` pre-approved):
  1. **Unread RLS & Inbox Security:** Fix `sender_id = auth.uid()` `UPDATE` block via `SECURITY DEFINER` `mark_chat_room_read`, `mark_chat_messages_delivered`, & delta `get_chat_inbox_summary()` RPCs; drop broad `TO public` `chat_rooms`/`chat_participants` `SELECT` policies; add `chat_media` folder-ownership `INSERT` RLS + `25 MB`/MIME guard; add room drafts & `2.5s` typing throttle.
  2. **3-Slide `MediaLightbox` & `/u/` Profile Fix:** 3-panel `-100%/0%/+100%` track (`0ms` drag, `240ms` snap) + `±1` prefetch; add `/u/` to `MainLayout.isHeaderHiddenRoute` & upgrade `UserProfile.tsx` (`DedicatedPageHeader`, dark mode, `returnTo` back, `>=44px`, media count).
  3. **Album Grids & Delete Me/All:** Additive `batch_id` (+ `<=15s` burst fallback) `2x1`/`1+2`/`2x2 (+N)` photo grids opening `MediaLightbox` at tile index (concurrency-2 WebP + `scheduler.yield()`); `chat_message_hidden` + `delete_chat_message_for_me` / `delete_chat_message_for_everyone` RPCs (scrubbing content/media) & `<NativeDialog role="alertdialog">` chooser.
  4. **Icons, Full Emoji, Option A Pin & Direct Voice:** `w-14 h-14` attachment tiles (`w-5 h-5` voice badge); categorized `ChatEmojiPicker` closing on outside `pointerdown`/`Escape`/list-tap/focus; **Option A** composer (`items-end`, horizontal idle $\rightarrow$ compact vertical pin alignment while typing); Hold-to-Record / Slide-to-Cancel / Lock voice notes (`Date.now()` duration, dynamic `mimeType`, `requestData()`, live `AnalyserNode` bars); cursor pagination, quote thumbnails/pulse, unread divider, sticky date pill, double-tap react, haptics, & `https://` sanitization.
- **Queued After `v1.0.385.8.2.2`:** `v1.0.385.8.3` (`Step 5M` Legacy Headers/Dark-Mode, Link Toast & E2E Stability), then `v1.0.386` (`Step 6`).

## 5. Mandatory Phase 4 Closeout Checklist (Next Session)
1. Bump `package.json` & `android/app/build.gradle` (`versionCode` +1, `versionName`).
2. Create `docs/versions/vX.Y.Z.md`; update `docs/DECISIONS_MASTER.md`, `docs/APP_JOURNEY_LOG.md`, `docs/blueprint/v2.0_blueprint.md`, and overwrite `docs/handovers/CURRENT_HANDOVER.md` (`< 10 KB`).
3. Run zero-leak scan, commit, push, open & merge PR via `gh`, sync `main`, and output the `v1.0.385.8.3` starter prompt.

---

## 6. Copy-Paste Starter Prompt for Next Session (`v1.0.385.8.2.2`)

```text
Start a new MindFlow session under AGENTS.md, GEMINI.md, and .agents/skills/version-ritual/SKILL.md.
Read in strict Cold-Start order ONLY:
1. docs/handovers/CURRENT_HANDOVER.md
2. docs/DECISIONS_MASTER.md
3. docs/blueprint/v2.0_blueprint.md

Note: Execute Bridge Release v1.0.385.8.2.2 (Step 5L — WhatsApp-Parity Chatroom Bugs, Security RLS & 30 UX/Perf/Security Upgrades) on branch feat/v1.0.385.8.2.2-chatroom-parity-rls-voice-emoji ahead of v1.0.385.8.3 (0 new deps; CB#1 >10 files, CB#3 additive SQL migration/RLS tightening, and CB#5 MainLayout /u/ header & UserProfile back routing are already user-approved; follow Option A for ChatInputBar):

(1) Unread Count & Chat RLS Security (Additive SQL + chatApi.ts + ActiveChatRoom.tsx): fix peer read_at silent RLS block via SECURITY DEFINER RPCs mark_chat_room_read, mark_chat_messages_delivered, and delta get_chat_inbox_summary(); drop broad TO public SELECT policies on chat_rooms/chat_participants/chat_room_messages; enforce folder-ownership INSERT RLS on chat_media + 25 MB/MIME guard; add room drafts & 2.5s throttled typing;
(2) 3-Slide MediaLightbox + UserProfile /u/ Header Fix: upgrade MediaLightbox to a 3-panel (-100%/0%/+100%) track (0ms drag, 240ms snap so left swipe brings next photo from right) + ±1 prefetch; add /u/ to MainLayout.isHeaderHiddenRoute and migrate UserProfile.tsx to DedicatedPageHeader, dark mode, returnTo back (zero navigate(-1)), >=44x44px controls & shared media count;
(3) Grouped Photo Collages & Delete Me/Everyone: add additive batch_id (+ <=15s burst fallback) rendering 2–10 photos as 2x1/1+2/2x2 (+N) WhatsApp grids opening MediaLightbox at tapped index (concurrency-2 WebP + scheduler.yield()); add chat_message_hidden + delete_chat_message_for_me / delete_chat_message_for_everyone RPCs (scrubbing content/media) + NativeDialog alertdialog chooser for own & peer messages;
(4) Attachment Icons, Categorized Emoji Picker, Option A Pin & Direct Hold-to-Record Voice: fix w-13->w-14 in AttachmentBottomSheet & w-4.5->w-5 in VoiceNotePlayer; build categorized ChatEmojiPicker closing on outside pointerdown/Escape/list-tap/focus; implement Option A composer (items-end, horizontal idle -> compact vertical Paperclip alignment while typing); add Hold-to-Record/Slide-to-Cancel/Lock voice notes (Date.now() duration, dynamic mimeType, requestData(), live AnalyserNode bars); plus Virtuoso cursor pagination, quote thumbnails/pulse, unread divider, sticky date pill, double-tap react, haptics, and https:// sanitization;
(5) Comprehensive Vitest Coverage: cover read RPCs, 3-slide MediaLightbox, /u/ header & dark mode, photo collage grids, Delete Me/Everyone, w-14 icons, Emoji Picker tap-outside close, Option A pin, and Hold-to-Record voice sending.

Run System-2 Pre-Flight; apply & verify SQL migration via supabase_mcp; verify with tsc --noEmit, full vitest (--pool=forks --maxWorkers=1), vite build, playwright (--workers=1), supabase_mcp.get_advisors, and Desktop/Mobile Chrome DevTools MCP; complete all 7 Phase 4 closeout steps (<10 KB CURRENT_HANDOVER.md), merge PR & sync main, and output the v1.0.385.8.3 starter prompt.
```
