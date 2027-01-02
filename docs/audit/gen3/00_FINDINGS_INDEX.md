# Gen 3 Full-Platform Audit — Findings Index (`00_FINDINGS_INDEX.md`)

> **Classification:** ON-DEMAND ONLY (do NOT load on cold start except targeted lookup of the active wave's pre-captured facts).
> **Parent Blueprint:** [`docs/blueprint/v3.0_blueprint.md`](../../blueprint/v3.0_blueprint.md)
> **Token-Safety Governance:** Compact single-chat sub-waves (`W1A`–`W1D`, `W5A`–`W5C`, `W9A`–`W9B`), targeted grep/line-range reads, `docs/DECISIONS_INDEX.md` (`~15 KB`) instead of `docs/DECISIONS_MASTER.md` (`278 KB`).

---

## 1. Wave Status Tracker

| Wave | Scope | Status | Report |
| :--- | :--- | :---: | :--- |
| **`W1A`** | Build, CSP, Workbox PWA, CI/CD & Android Native Core | `[x] DONE` | `wave-01a-build-pwa-android.md` |
| **`W1B`** | Bootstrap Entry, CSS, Routing, Providers, Shell & Intro Engine | `[x] DONE` | `wave-01b-shell-routing-intro.md` |
| **`W1C`** | Offline `MindFlowDB` v15, `syncService`, Supabase, Nav & Config | `[x] DONE` | `wave-01c-storage-sync-nav-config.md` |
| **`W1D`** | Stores, Hooks, Shared UI Components, Utils, Services & Archive | `[x] DONE` | `wave-01d-stores-hooks-components.md` |
| **`W2`** | Auth, Identity, Onboarding, Profile, Settings, Notifs & DPDP/Legal | `[x] DONE` | `wave-02-auth-identity-dpdp-legal.md` |
| **`W3`** | Mock Discovery, Paid Courses, Bundles, UPI Checkout & Cache | `[ ] NEXT` | `wave-03-mock-catalog-paid-upi.md` |
| **`W4`** | Live CBT Runners (`BPSC`/`TCS iON`/`Eduquity`), Scoring & Solutions | `[ ] PLANNED` | `wave-04-cbt-runners-scoring-solutions.md` |
| **`W5A–C`** | Custom Quiz, Learning/Mock/God, Dashboard, FSRS & Bookmarks | `[ ] PLANNED` | `wave-05a/b/c-*.md` |
| **`W6`** | AI Ecosystem, 3D Mindy, Live Voice Coach/Viva & Edge/CF Proxies | `[ ] VISION` | `wave-06-ai-mindy-live-voice-proxies.md` |
| **`W7`** | Vocab, English, Flashcards, Tools (`9.5 MB` JSON) & School Mode | `[ ] VISION` | `wave-07-vocab-tools-school-clutter.md` |
| **`W8`** | Community Feed, Reels, Messaging, Push & Private Signed Media | `[ ] VISION` | `wave-08-community-chat-media.md` |
| **`W9A–B`** | Admin CMS (`136` files), Pipelines & Live Supabase DB/Infra | `[ ] VISION` | `wave-09a/b-*.md` |
| **`W10`** | Master Synthesis, `Keep/Simplify/Remove` Triage & Gen 4 Blueprint | `[ ] VISION` | `00_MASTER_AUDIT_LEDGER.md` |

---

## 2. Pre-Captured Baseline Metrics (`2026-12-29` — Do NOT Re-Query!)

- **Production `dist/` Build (`v1.0.393.9` snapshot; `main` now `v1.0.393.12`):**
  - JS chunks: `259` (`9,928.71 KiB` raw total); CSS: `424.71 KiB` (`index--ufMIdc8.css`: `392.59 KiB` raw / `54.4 KiB` gzip; `vendor-markdown`: `29.07 KiB`; `BlueIntro`: `3.05 KiB`).
  - **ESM cycles:** `0` • **SW broken static edges:** `0` • Static importers of `vendor-export`/`vendor-syntax`/`vendor-capture`: `0` each.
  - **Initial static JS (5 chunks, `1,551.77 KiB` raw / `~445.5 KiB` gzip):**
    - `index-DUUJUs0d.js`: `774.93 KiB` raw / `217.6 KiB` gzip
    - `vendor-react-vsIZR7DC.js`: `239.39 KiB` raw / `76.5 KiB` gzip
    - `vendor-ui-D3sh81U_.js`: `221.21 KiB` raw / `59.8 KiB` gzip
    - `vendor-supabase-Dhx9rcK6.js`: `188.43 KiB` raw / `49.5 KiB` gzip
    - `vendor-framer-B94X8QhX.js`: `127.80 KiB` raw / `42.1 KiB` gzip
  - **Largest lazy chunks:** `vendor-syntax` `1,709.16 KiB` (`529.9 KiB` gz), `vendor-export` `1,140.03 KiB` (`346.4 KiB` gz), `CrewAvatar3D` `557.0 KiB` (`148.5 KiB` gz), `vendor-markdown` `457.07 KiB` (`150.3 KiB` gz), `AppConfigHub` `199.22 KiB`, `vendor-capture` `197.56 KiB` (`46.9 KiB` gz), `ActiveChatRoom` `196.39 KiB`, `AdminTestBuilderPage` `169.18 KiB`, `PreparedMockExamPage` `129.18 KiB`, `AdminTestSeriesDashboard` `127.11 KiB`, `TestsListPage` `111.31 KiB`, `CommunityFeed` `97.72 KiB`.
  - **Workbox SW Precache (`dist/sw.js`):** `251` entries, `5,584.63 KiB` (`5.45 MiB`), `0` missing — `.js`: 220 (`4,747.14 KiB`), `.css`: 3 (`424.71 KiB`), `.woff2`: 19 (`250.16 KiB`), `.png`: 2 (`143.87 KiB`), `.html`: 3 (`15.62 KiB`, incl. `googlef2cc72f43f58845a.html` & `404.html`), `.svg`: 1 (`1.72 KiB`), `.webmanifest`: 1 (`1.04 KiB`), `.xml`: 1 (`0.28 KiB`), `.txt`: 1 (`0.08 KiB`).
  - **Git-tracked `android/app/src/main/assets/public/`:** `0` files (clean). `public/images/Temp` IS tracked (`2` bytes).
- **Live Supabase (`sjcfagpjstbfxuiwhlps`, read-only snapshot):**
  - DB size: **`178.53 MB` / `500 MB`** free tier (**35.7%** full) with only **`25`** `auth.users`.
  - `app_ui_config`: `version: 11` (`updated_at: 2026-12-27`), `intro.active: "ripple"` *(drifted from old handover note `v9`/`particle`)*, `loading.activeVariant: "morphing"`, `has_upi_in_ui_config: false`, `has_livetalk_in_ui_config: true`, `has_onboarding_in_ui_config: true`.
  - `app_runtime_config`: `version: 2`, `payments_keys: null`, `support_legal: {}`, `live_talk.activeBackend: "cloudflare"`.
  - `app_feature_flags`: `6` rows (`community_chat`, `exam_blueprints`, `hindi_first_ui`, `live_ai_talk`, `new_intro_beta`, `paid_checkout`); `app_config_revisions`: `2` rows.
  - `supabase_realtime` tables (`12`): `app_feature_flags`, `app_runtime_config`, `app_ui_config`, `chat_participants`, `chat_room_messages`, `notifications`, `payments`, `post_comments`, `posts`, `profiles`, `questions`, `user_active_sessions`.
  - Active `pg_cron` jobs: **`14`** (incl. `reset_minute_ai_quotas` `* * * * *`, `process_extraction_jobs` `*/10`, `process_taxonomy_jobs`/`process_question_enrichment_jobs`/`process_enrichment_jobs`/`purge-expired-chat-messages` `*/15`, `seed_enrichment_jobs` `*/30`).
  - **Advisors Summary (do NOT re-fetch full `48 KB` dump unless verifying fixes!):**
    - Security WARNs: `2` `extension_in_public` (`pg_trgm`, `pg_net`), `2` `anon_security_definer_function_executable` (`check_username_available`, `resolve_login_identifier`), **`95` `authenticated_security_definer_function_executable`**, `1` `auth_leaked_password_protection` disabled.
    - Performance: `2` `unindexed_foreign_keys` (`ai_quota_reset_events`), `71` `unused_index`, `68` `multiple_permissive_policies`.
- **Realtime `.channel(` sites across `src/`:** `AuthContext.tsx:366`, `useSocialRealtime.ts:35,109,122,135,253,298`, `ActiveChatRoom.tsx:568`, `useNotifications.ts:77`, `PresenceProvider.tsx:15`, `useAppConfigStore.ts:303`.

---

## 3. Pre-Seeded Verified Leads (Verify & Promote into 7-Field Cards in Target Sub-Wave)

| Seed ID | Target Wave | Severity (Est.) | Location | Summary | Status |
| :--- | :---: | :---: | :--- | :--- | :---: |
| `SEED-GOV-001` | Governance | `P1` | `docs/DECISIONS_MASTER.md` (`278 KB`) & `GEMINI.md` | Cold-start read blew past `<20 KB` budget by 14x (`~70k` tokens/turn). | `FIXED` (this PR: `DECISIONS_INDEX.md` `~15 KB`) |
| `SEED-W1-002` | `W1C` | `P1` | `src/lib/syncService.ts:322–352` | Unclosed JSDoc comment accidentally swallows `deleteQuizHistory` body (`// }` + `supabase.from(...).delete()`). | `PROMOTED -> AUD-W1C-001` |
| `SEED-W1-003` | `W1B` | `P1` | `dist/assets/index-DUUJUs0d.js` (`774.93 KiB` raw / `217.6 KiB` gz) | Initial static JS is `~445.5 KiB` gz (`+54.4 KiB` gz CSS) vs `<35 kB` Constitution Section 8 budget; identify eager imports in `App.tsx`/`MainLayout.tsx`/`AppRoutes.tsx`. | `PROMOTED -> AUD-W1B-001` |
| `SEED-W1-004` | `W1B` | `P1` | `src/providers/PresenceProvider.tsx:15–70` | Every logged-in user holds a permanent `global_presence` channel (no background pause; N×N sync msgs toward 200-conn / 2M-msg free-tier cap) and calls async `getSession().then()` inside `beforeunload`. | `PROMOTED -> AUD-W1B-002` |
| `SEED-W1-005` | `W1A` | `P1` | `index.html:6` | CSP uses `default-src 'self' https: data: blob:`, `'unsafe-inline'` in `script-src`, and `http://localhost:* ws://localhost:*` in production builds. | `PROMOTED -> AUD-W1A-001` |
| `SEED-W1-006` | `W1A` | `P2` | `.github/workflows/deploy.yml` & `android-build.yml` | `deploy.yml` uses `npm install` (not `npm ci`) & passes unused `API_KEY`/`GEMINI_API_KEY`; `android-build.yml` omits `SUPABASE_URL`/`SUPABASE_ANON_KEY`/`VITE_CLOUDINARY_*`/`VITE_LIVE_PROXY_URL`. | `PROMOTED -> AUD-W1A-003` |
| `SEED-W1-007` | `W1A` | `P2` | `android/.../MindFlowGoogleAuthPlugin.java` | Persists raw `idToken` + PII in plaintext `SharedPreferences` (90s recovery TTL) and uses deprecated `GoogleSignIn` / `play-services-auth:18.1.0`. | `PROMOTED -> AUD-W1A-004` |
| `SEED-W1-008` | `W1A` | `P2` | `android/.../SharedInboxPlugin.java` | Uses deprecated `getParcelableExtra` / `getParcelableArrayListExtra` (API 33+, `targetSdkVersion 36`); verify `shared_inbox` temp file cleanup. | `PROMOTED -> AUD-W1A-005` |
| `SEED-W1-009` | `W1C` | `P2` | `public.app_ui_config`, `app_runtime_config`, `app_feature_flags`, `app_config_revisions` | `authenticated` holds `TRUNCATE`/`REFERENCES`/`TRIGGER` (outside RLS); `anon` holds `REFERENCES`/`TRIGGER` on `app_ui_config`; `v11` still mirrors `liveTalk` & `onboarding`. | `PROMOTED -> AUD-W1C-005` |

---

## 4. Confirmed Finding Rows (`AUD-W*` — Appended by Each Sub-Wave)

| ID | Wave | Severity | Lens | Location | Action | Summary |
| :--- | :---: | :---: | :---: | :--- | :---: | :--- |
| `AUD-W1A-001` | `W1A` | `P1` | `L4`,`L3` | `index.html:6` | `Fix` | Overly permissive prod CSP (`https:`, `'unsafe-inline'`, `localhost:*`, missing `object-src`/`base-uri`/`form-action`). |
| `AUD-W1A-002` | `W1A` | `P1` | `L2`,`L10`,`L4`,`L7` | `vite.config.ts`, `sw-custom.js`, `PWAUpdateManager.tsx`, `AuthContext.tsx:525` | `Fix` | GH Pages prompt/evicted lazy-chunk 404 risk, `controller`-only logout cache purge, missing `purgeOnQuotaError`, `15 MB` precache cap, uncleaned timer/listener. |
| `AUD-W1A-003` | `W1A` | `P2` | `L4`,`L9`,`L8`,`L10` | `.github/workflows/deploy.yml`, `android-build.yml`, `Debug_Android_apk_build.txt` | `Fix` | `deploy.yml` `npm install` + unused `API_KEY`/`GEMINI_API_KEY`; `android-build.yml` missing `VITE_CLOUDINARY_*` (breaks APK uploads) + no signing cleanup; stale draft. |
| `AUD-W1A-004` | `W1A` | `P2` | `L4`,`L3`,`L10` | `MindFlowGoogleAuthPlugin.java`, `android/build.gradle`, `strings.xml` | `Fix` | Plaintext `SharedPreferences` `idToken`+PII (90s TTL), deprecated `GoogleSignIn` (`18.1.0`), duplicate `server_client_id`. |
| `AUD-W1A-005` | `W1A` | `P2` | `L10`,`L2`,`L1`,`L8` | `SharedInboxPlugin.java`, `AndroidManifest.xml:42-99` | `Fix` | Deprecated `getParcelableExtra` on `targetSdk 36`, 0-byte orphan edge, no load-time cache TTL sweep, 12 overlapping `SEND` intent filters. |
| `AUD-W1A-006` | `W1A` | `P2` | `L4`,`L3`,`L2` | `public/sw-custom.js:46-147`, `MainLayout.tsx:132-145` | `Fix` | Push `icon`/`badge` accept external origins, `rawRoute` lacks relative-path guard, `MF_SHARE_TARGET_CACHE` allows up to `250 MB` w/o TTL sweep. |
| `AUD-W1A-007` | `W1A` | `P2` | `L5`,`L8`,`L4` | `package.json`, `android/app/capacitor.build.gradle`, `vite.vendorChunks.ts` | `Simplify` / `Remove` | Dead `rehype-raw` (`0` imports), `jspdf`/`html2canvas` in `devDependencies`, 4 `@types/*` in `dependencies` (1 dup), duplicate UI/virt/md libs, legacy `@codetrix-studio`. |
| `AUD-W1A-008` | `W1A` | `P2` | `L3`,`L4`,`L9`,`L10` | `file_paths.xml`, `android/app/build.gradle`, `styles.xml`, `android/build.gradle` | `Fix` | Broad FileProvider `.` paths, silent unsigned release / missing `google-services.json`, decoupled `versionCode`, deprecated bar attrs (`targetSdk 36`), legacy Maven mirror. |
| `AUD-W1A-009` | `W1A` | `P3` | `L8`,`L1`,`L7` | `public/images/Temp`, `.gitignore:36-105`, `sitemap.xml`, `index.html:116,202` | `Remove` / `Simplify` | Git-tracked CRLF junk file, ~70 lines stale Jules comments in `.gitignore`, stale sitemap date, light-only `#desktop-mode-warning` w/ inline `onclick`. |
| `AUD-W1A-010` | `W1A` | `P3` | `L2`,`L5`,`L8` | `proguard-rules.pro:34,38`, `vite.vendorChunks.ts:98`, `vitest.config.ts`, `404.html` | `Simplify` / `Keep` | Broad `gms`/`cordova` ProGuard keeps, `react-icons` in eager `vendor-ui`; `vitest.config.ts`/`404.html`/`gradle.properties` clean. |
| `AUD-W1A-011` | `W1A` | `P3` | `L5`,`L8`,`L2` | `vite.config.ts:154-196,223-234`, `src/vite-env.d.ts`, `usePushNotifications.ts:8` | `Simplify` | VAPID/Cloudinary env SSOT gap & 38+ hardcoded `globIgnores` chunk names (add CI precache-budget check). |
| `AUD-W1B-001` | `W1B` | `P1` | `L5`,`L2`,`L7` | `App.tsx`, `AppLayout.tsx`, `MainLayout.tsx`, `SidePanel.tsx`, `AppRoutes.tsx` | `Simplify` | Eager entry chunk (`774.93 KiB` raw / `217.6 KiB` gz; `~445.5 KiB` gz total) pulls `ShareToChatSheet`, `SettingsModal`, `Fireballs`, `HydrationDebugger`, `framer-motion`, `chatApi`, `OnboardingFlow`, overlays & unused `supabase`. |
| `AUD-W1B-002` | `W1B` | `P1` | `L5`,`L2`,`L8`,`L10` | `src/providers/PresenceProvider.tsx:12-75` | `Fix` | Permanent `global_presence` channel for every user (only 2 UI consumers), async `getSession().then()` in `beforeunload`, no `removeChannel()`, undeduped IDs, post-logout PATCH. |
| `AUD-W1B-003` | `W1B` | `P1` | `L2`,`L10`,`L1`,`L7` | `src/providers/ErrorBoundary.tsx`, `src/routes/AppRoutes.tsx:255,454-585` | `Fix` | `0` `vite:preloadError`/`ChunkLoadError` handlers (`AUD-W1A-002`), missing per-route EB/Suspense on live quiz/flashcard/AdminLayout routes, stale `state.quizId` nav bug (`L459`). |
| `AUD-W1B-004` | `W1B` | `P1` | `L4`,`L3`,`L10` | `src/layouts/MainLayout.tsx:125-145`, `src/layouts/SidePanel.tsx:84-91` | `Fix` | `MINDFLOW_NAVIGATE` allows `//evil.com` (`AUD-W1A-006`), raw `detail.route` in `handlePushNavigate`, Drive `window.open` missing `noopener`, `HOME_LINK` breaks APK/offline. |
| `AUD-W1B-005` | `W1B` | `P2` | `L2`,`L7`,`L10`,`L1` | `src/index.css:26-27`, `MainLayout.tsx:474-523,619-639,820`, `SidePanel.tsx:207` | `Simplify` | Double `env(safe-area-inset-*)` padding, runtime `innerHTML` `animate-flow` root repaint (no reduced-motion), `backdrop-blur-2xl/3xl` + `blur-[60px]` + pulsing offline pill. |
| `AUD-W1B-006` | `W1B` | `P2` | `L7`,`L2`,`L10`,`L8` | `IntroEngine.tsx:18`, `IntroRegistry.ts:81`, `Blue`/`MinimalFade`/`Particle` intros | `Fix` / `Simplify` | 3 legacy intros bypass `introMotion.tsx` (`ParticleIntro` `O(n^2)` w/o DPR clamp/GPU release/reduced-motion); `hasPlayed` starts `false` (1-frame dark flash). |
| `AUD-W1B-007` | `W1B` | `P2` | `L2`,`L3`,`L8`,`L1` | `MainLayout.tsx:101-108,201-206`, `AppLayout.tsx:24-33`, `ErrorBoundary.tsx:60-75` | `Fix` | Unselected store hooks, 1-frame social header flash, loose `.includes()` tab checks, `ErrorBoundary` copies raw `location.href` (OAuth token risk) + uncleaned timer. |
| `AUD-W1B-008` | `W1B` | `P2` | `L8`,`L5`,`L1` | `AppRoutes.tsx:62-71,163,414`, `AppLayout.tsx:1,19`, `MainLayout.tsx:162-198` | `Remove` / `Simplify` | 3 unused lazy imports, unused eager `supabase`, 14 unused vars, dead `/bookmarks` in `isHeaderHiddenRoute`, duplicate `/notifications` route. |
| `AUD-W1B-009` | `W1B` | `P2` | `L7`,`L1`,`L3`,`L8` | `ThemeAndBrandingInjector.tsx:33-124`, `tailwind.config.js:11`, `index.css:73,172` | `Fix` | Unvalidated `fontFamily` class concat, missing `:root` `--color-primary-*` fallbacks, stale `<style>`, no OS dark listener, spinner/shake reduced-motion gaps. |
| `AUD-W1B-010` | `W1B` | `P3` | `L7`,`L1`,`L8` | `App.tsx:64-86`, `ErrorBoundary.tsx`, `MainLayout.tsx:587,639`, `SidePanel.tsx:296,343` | `Simplify` | Missing `type="button"` / `min-h-[100dvh]`, `<44px` EB toggle, dark-only EB, stray `dark:bg-gray-800`, `z-[10000]` nav, Play badge offline fallback, undefined `custom-scrollbar`. |
| `AUD-W1B-011` | `W1B` | `P3` | `L8`,`L4`,`L1` | `MainLayout.tsx:97-99,635`, `SidePanel.tsx:68,104-119` | `Remove` / `Simplify` | Unconditional prod `useDebugStore.logEvent` (avatar URLs) & always-mounted `HydrationDebugger`; duplicate `"Home"` vs `"Dashboard"` drawer item. |
| `AUD-W1C-001` | `W1C` | `P1` | `L8`,`L1`,`L2` | `src/lib/syncService.ts:344-356,371-373,290-295` | `Fix` | Unclosed JSDoc swallows `deleteQuizHistory` body (`0` callers), orphaned bookmark JSDoc, inconsistent `pushSavedQuiz` return. |
| `AUD-W1C-002` | `W1C` | `P1` | `L4`,`L3`,`L10` | `syncMetadataCache.ts:168-181`, `usePerformanceAnalytics.ts`, `cmsCacheAndConstants.ts` | `Fix` | Sign-out/account-switch leaves `lifetime_progress_analytics_v1_*`, `admin_mock_test_analytics_v1:*` & admin CMS IDB caches in `sync_metadata`; quota skips `quiz_metadata_cache`. |
| `AUD-W1C-003` | `W1C` | `P1` | `L2`,`L5`,`L8` | `src/lib/syncService.ts:840-852,962-975,1136-1146` | `Fix` | `syncOnLogin` pulls 5 unbounded tables w/ ignored errors & stamps success in `finally`; `processEventQueue` retries 4xx poison-pills infinitely. |
| `AUD-W1C-004` | `W1C` | `P1` | `L4`,`L3` | `navigation/types.ts`, `NavigationManager.tsx`, `IntentPolicy.ts`, `analytics.ts` | `Fix` | Unhandled `RouteAccessType` (`EMAIL_VERIFIED`/`PREMIUM`/`EXPERIMENTAL`) fail open; raw `search`/`hash` in `page_viewed`; canonical `sanitizeInternalRoute` missing (`remoteConfigSchema.ts:305`). |
| `AUD-W1C-005` | `W1C` | `P2` | `L4`,`L3`,`L8` | `app_*_config` tables, `LiveTalkConfigPanel.tsx`, `LiveConnection.ts`, `useAppConfigStore.ts` | `Fix` | Broad DB `TRUNCATE`/`REFERENCES`/`TRIGGER` grants (`SEED-W1-009`); live code still reads/writes Tier 1 `app_ui_config.dashboard.liveTalk` (`DEC-0109` drift) & deprecated `upi_id` comment. |
| `AUD-W1C-006` | `W1C` | `P2` | `L2`,`L10`,`L8` | `indexedDbCore.ts:41-103`, `vocabAndChatStores.ts:130-280,365-393` | `Fix` | `openDB()` leaks connections (no singleton/`onblocked`/`onversionchange`); vocab mode reset schema drift (`is_read` vs `known_ows`); missing `tx.onerror` rejects. |
| `AUD-W1C-007` | `W1C` | `P2` | `L2`,`L5`,`L10` | `supabase.ts`, `fetchWithTimeout.ts`, `RecoveryManager.ts`, `queryClient.ts` | `Fix` | Non-aborting auth timeouts, `AbortSignal.any` listener leak, retry on any `TypeError`, prod Storage URL log, uncleaned `2s` timer, prod `window.__queryClient`. |
| `AUD-W1C-008` | `W1C` | `P2` | `L5`,`L3`,`L2` | `telemetryService.ts:64,131-169,192-210`, `piiScrubber.ts` | `Simplify` | Unbatched `analytics_events` inserts (`178.53 MB` / `25` users DB); shallow 7-key filter skips `piiScrubber.ts` & forwards raw `referrer`. |
| `AUD-W1C-009` | `W1C` | `P2` | `L8`,`L3`,`L1` | `config/storage.ts`, `app.ts`, `branding.ts`, `permissions.ts`, `features.ts`, `environment.ts`, `constants/config.ts` | `Simplify` | `'MindflowDB'` case bug, dup `STORAGE_KEYS`/`APP_NAME`, placeholder email/repo, `'guest'` role (`DEC-0006`), static flags drift, hardcoded worker subdomain. |
| `AUD-W1C-010` | `W1C` | `P3` | `L8`,`L5`,`L2` | `src/lib/tools/*` (`invisibleInk`, `numberArt`, `stego`, `downloadHelper`) | `Simplify` / `Move` | `629` LOC novelty tools in core `src/lib/tools/`; `stego.ts` TS lie; `downloadHelper.ts` leaks string-Blob URLs & uses deprecated `unescape`. |
| `AUD-W1C-011` | `W1C` | `P3` | `L7`,`L8`,`L2` | `useAppConfigStore.ts:158`, `remoteConfigSchema.ts:252`, `stateOwnershipRegistry.ts`, `navigation/policies/*`, `models.ts` | `Simplify` | Warm `IntroEngine` cache OK (`AUD-W1B-006`) but cold install defaults to legacy `'blue'`; stale registry/imports/comments, unguarded storage, unhandled `startViewTransition`. |
| `AUD-W1C-012` | `W1C` | `P3` | `L8`,`L10` | `dbTables.ts:86-88`, `syncService.ts`, `haptics.ts`, `nativeScreenSecurity.ts`, `touchScrollGuard.ts` | `Keep` / `Simplify` | Platform/scroll/security libs strong `Keep`; dup `MOCK_LEADERBOARD` alias & raw table strings bypassing `DB_TABLES`. |
| `AUD-W1D-001` | `W1D` | `P1` | `L4`,`L3`,`L10` | `src/hooks/useAppBootstrap.ts:207-212,263,364` | `Fix` | Incomplete URL token redaction (logs PKCE `?code=`/`token_hash=`), unguarded `sessionStorage.setItem`, stale `"guest"` log. |
| `AUD-W1D-002` | `W1D` | `P1` | `L2`,`L10`,`L5`,`L8` | `src/features/quiz/stores/useSyncStore.ts:4-19,35-133,143` | `Fix` | Confirms `AUD-W1C-003`: unbounded `localStorage` queue, zero retry metadata (`attempts`/`lastError`), untyped `payload`, no UUID fallback. |
| `AUD-W1D-003` | `W1D` | `P1` | `L2`,`L10`,`L1`,`L7` | `PWAUpdateManager.tsx:10-54`, `useAppVisibilityReawakening.ts:36-47` | `Fix` | Confirms `AUD-W1A-002`: leaked timer/listener, unguarded `r.update()`, unused `needRefresh`, blind mid-exam reload, duplicate SW poller. |
| `AUD-W1D-004` | `W1D` | `P2` | `L4`,`L3`,`L8` | `src/stores/useAppConfigStore.ts:87-96,249-290,548-571` | `Fix` | Realtime teardown OK (`AuthContext:443`); Tier-1 write mirrors (`DEC-0109`), stale in-memory mirror on sign-out, version-tie bug. |
| `AUD-W1D-005` | `W1D` | `P2` | `L4`,`L2`,`L5`,`L9` | `src/services/mediaUploadService.ts:20-75` | `Fix` | Unsigned Cloudinary XHR lacks size/MIME caps, `xhr.timeout`, `AbortSignal`, safe `JSON.parse`; links to `AUD-W1A-003`. |
| `AUD-W1D-006` | `W1D` | `P2` | `L4`,`L8`,`L1`,`L7` | `HydrationDebugger.tsx:8-106`, `useDebugStore.ts:18-31` | `Remove` / `Fix` | `useDebugStore` capped at 100 events (OK), but `HydrationDebugger` mounts in prod (`z-[100000]`), copies PII, lacks `type="button"`/`aria-label`/`44px`. |
| `AUD-W1D-007` | `W1D` | `P2` | `L2`,`L8`,`L10`,`L5` | `usePushNotifications.ts:8,39-57,103-118,179-184` | `Fix` | Unsafe `process.env.VITE_VAPID_PUBLIC_KEY` RHS (`ReferenceError` risk), raw table strings bypassing `DB_TABLES`, redundant mount upserts. |
| `AUD-W1D-008` | `W1D` | `P2` | `L2`,`L7`,`L10`,`L1` | `useSettingsStore.ts`, `useAppVisibilityReawakening.ts`, `Fireballs.tsx` | `Fix` | Cold-boot dark `StatusBar` desync, unhandled View Transition, raw `vibrate`, leaked `3s` timer/`capListener`, unpaused `Fireballs` (`shadowBlur=15`). |
| `AUD-W1D-009` | `W1D` | `P3` | `L8`,`L5`,`L1` | `src/archive/*`, `aalok.jpg`, `InstallPwaModal`, `default-avatar.svg`, `useSound`/`useTimer`/`useLocalStorageState` | `Remove` | `7` pure-dead / archive-only files (`~653` LOC + `76.1 KB` binaries) with `0` live importers. |
| `AUD-W1D-010` | `W1D` | `P3` | `L7`,`L8`,`L3`,`L1` | `avatar.ts:16`, `useRecoveryStore.ts`, `useScrollDirection.ts`, `SystemOpsAndAnnouncementsGate.tsx:217` | `Keep` / `Simplify` | Strong core primitives (`NativeDialog`/`MarkdownRenderer`/`SwipeableTabViewport` `Keep`); DiceBear raw email seed (`W2`), prod logs, dup `isInternalRoute`. |
| `AUD-W2-001` | `W2` | **`P0`** | `L4`,`L3`,`L8` | `public.resolve_login_identifier(text)` | `Fix` | **`P0` Privacy Breach:** `anon`-executable `SECURITY DEFINER` returns full unmasked `resolved_email` + provider flags for any public `@username`. |
| `AUD-W2-002` | `W2` | `P1` | `L4`,`L3`,`L9` | `supabase/functions/push-notifications`, `trigger_push_notification()` | `Fix` | Zero caller auth/admin/secret check (all-user push spam risk), ignores `target_audience`, `*` CORS, `admin@mindflow.com`, missing `pg_temp`. |
| `AUD-W2-003` | `W2` | `P1` | `L3`,`L4`,`L8` | `PrivacyPolicy`, `TermsOfUse`, `AuthLegalModal`, `PublicDeletionRequest`, `SignUpStep`, `register-username-account` | `Fix` | Drifted/stale v2.1 legal copies, unnamed Grievance Officer, missing Sec 9 verifiable minor consent & Sec 16 cross-border notice, dead `reason` field, truthy `"false"` consent check. |
| `AUD-W2-004` | `W2` | `P1` | `L2`,`L4`,`L10`,`L8` | `src/features/auth/context/AuthContext.tsx` | `Fix` | Async `active_session_watcher` leak, `forceEvict` skips FCM revoke, incomplete local/session wipe (`AUD-W1C-002`), `controller`-only SW purge (`AUD-W1A-002`), double purge race, prod logs. |
| `AUD-W2-005` | `W2` | `P1` | `L2`,`L4`,`L8` | `useNotificationPreferences.ts`, `useNotifications.ts` | `Fix` | Live `PGRST116` on `.maybeSingle()` `null.categories` crash; ignored `{ error }` on reads/updates; unbounded `user_notifications`; `localStorage` shadow read; permanent Realtime channel. |
| `AUD-W2-006` | `W2` | `P2` | `L4`,`L3` | 6 W2 DB tables, `profiles` col grants, `restore_account()` | `Fix` | `anon`/`authenticated` hold `TRUNCATE/REFERENCES/TRIGGER`+CRUD on 6 tables; `TO public` policies; client-writable DPDP columns; `restore_account` missing `status='pending_deletion'` guard. |
| `AUD-W2-007` | `W2` | `P2` | `L4`,`L5`,`L2` | `storage.buckets` (`avatars`), `SettingsPage.tsx:464-515` | `Fix` | `allowed_mime_types: null`, `TO public` `INSERT` w/o `auth.uid()` prefix, no client MIME/size check (WebView OOM), orphaned timestamped avatars leaking `1 GB` cap. |
| `AUD-W2-008` | `W2` | `P2` | `L3`,`L4`,`L2` | `src/utils/avatar.ts`, `CommunitySearch.tsx:147`, `avatar.test.ts` | `Simplify` | Confirms `AUD-W1D-010`: sends raw `full_name`/`email` to `api.dicebear.com` (plus `6.x` dup); `?t=` appended to external/signed URLs. |
| `AUD-W2-009` | `W2` | `P2` | `L1`,`L3`,`L8`,`L7` | `DeleteAccountPage.tsx`, `export_user_data()`, `delete_scheduled_users()` | `Fix` | Mobile `DELETE` case-sensitivity trap (`uppercase` CSS), dead `hasDownloadedData`, dup/missing export tables, orphaned Storage/Cloudinary files on purge. |
| `AUD-W2-010` | `W2` | `P2` | `L4`,`L5`,`L8`,`L10` | `register-username-account`, `usePushNotifications`, `nativeGoogleAuthService`, Auth HIBP | `Fix` | Per-isolate IP limiter + `*` CORS; confirms `AUD-W1D-007` (`process.env` RHS/raw tables) & `AUD-W1A-004`/`W1A-007` (`@codetrix-studio`/90s prefs); HIBP disabled. |
| `AUD-W2-011` | `W2` | `P2` | `L1`,`L8`,`L7` | `SubscriptionPage.tsx`, `AppPreferencesPage.tsx`, `AuthPage`/`SettingsPage`/`OnboardingInteractiveStages` | `Remove` / `Simplify` | Live dead stub at `/profile/subscription` (`FLOW24X`, no-op CTAs, light-on-dark); `AppPreferencesPage` gaps; 3 `>1.1k`-line monoliths. |
| `AUD-W2-012` | `W2` | `P3` | `L1`,`L2`,`L7`,`L8` | Legal/About pages (`7` files), `NotificationsPage.tsx` | `Simplify` | `navigate(-1)` (`DEC-0002`), `min-h-screen`, missing `type="button"`, `backdrop-blur-2xl`/`blur-[120px]`, uncleaned `800ms` delay in `AboutUs`. |
| `AUD-W2-013` | `W2` | `P3` | `L8`,`L10`,`L1` | `src/config/app.ts:8`, `SupportPage.tsx:35,148`, onboarding/admin timers | `Fix` | Placeholder `support@mindflow.com`/`admin@mindflow.com`, dup `isInternalRoute`, hardcoded GH Pages share URL, uncleaned animation timers. |
| `AUD-W2-014` | `W2` | `P3` | `L8`,`L10` | `RestoreAccountModal`, `authRedirect`, `identityVerificationService`, `MyReportsPage`, `profiles` split | `Keep` | Strong auth/deletion primitives & cron `Keep` inventory; test gaps noted for hooks/deletion/Edge Fn. |
