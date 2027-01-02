# Gen 3 Full-Platform Audit — Findings Index (`00_FINDINGS_INDEX.md`)

> **Classification:** ON-DEMAND ONLY (do NOT load on cold start except targeted lookup of the active wave's pre-captured facts).
> **Parent Blueprint:** [`docs/blueprint/v3.0_blueprint.md`](../../blueprint/v3.0_blueprint.md)
> **Token-Safety Governance:** Compact single-chat sub-waves (`W1A`–`W1D`, `W5A`–`W5C`, `W9A`–`W9B`), targeted grep/line-range reads, `docs/DECISIONS_INDEX.md` (`~15 KB`) instead of `docs/DECISIONS_MASTER.md` (`278 KB`).

---

## 1. Wave Status Tracker

| Wave | Scope | Status | Report |
| :--- | :--- | :---: | :--- |
| **`W1A`** | Build, CSP, Workbox PWA, CI/CD & Android Native Core | `[x] DONE` | `wave-01a-build-pwa-android.md` |
| **`W1B`** | Bootstrap Entry, CSS, Routing, Providers, Shell & Intro Engine | `[ ] NEXT` | `wave-01b-shell-routing-intro.md` |
| **`W1C`** | Offline `MindFlowDB` v15, `syncService`, Supabase, Nav & Config | `[ ] PLANNED` | `wave-01c-storage-sync-nav-config.md` |
| **`W1D`** | Stores, Hooks, Shared UI Components, Utils, Services & Archive | `[ ] PLANNED` | `wave-01d-stores-hooks-components.md` |
| **`W2`** | Auth, Identity, Onboarding, Profile, Settings, Notifs & DPDP/Legal | `[ ] PLANNED` | `wave-02-auth-identity-dpdp-legal.md` |
| **`W3`** | Mock Discovery, Paid Courses, Bundles, UPI Checkout & Cache | `[ ] PLANNED` | `wave-03-mock-catalog-paid-upi.md` |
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
| `SEED-W1-002` | `W1C` | `P1` | `src/lib/syncService.ts:322–352` | Unclosed JSDoc comment accidentally swallows `deleteQuizHistory` body (`// }` + `supabase.from(...).delete()`). | `OPEN` |
| `SEED-W1-003` | `W1B` | `P1` | `dist/assets/index-DUUJUs0d.js` (`774.93 KiB` raw / `217.6 KiB` gz) | Initial static JS is `~445.5 KiB` gz (`+54.4 KiB` gz CSS) vs `<35 kB` Constitution Section 8 budget; identify eager imports in `App.tsx`/`MainLayout.tsx`/`AppRoutes.tsx`. | `OPEN` |
| `SEED-W1-004` | `W1B` | `P1` | `src/providers/PresenceProvider.tsx:15–70` | Every logged-in user holds a permanent `global_presence` channel (no background pause; N×N sync msgs toward 200-conn / 2M-msg free-tier cap) and calls async `getSession().then()` inside `beforeunload`. | `OPEN` |
| `SEED-W1-005` | `W1A` | `P1` | `index.html:6` | CSP uses `default-src 'self' https: data: blob:`, `'unsafe-inline'` in `script-src`, and `http://localhost:* ws://localhost:*` in production builds. | `PROMOTED -> AUD-W1A-001` |
| `SEED-W1-006` | `W1A` | `P2` | `.github/workflows/deploy.yml` & `android-build.yml` | `deploy.yml` uses `npm install` (not `npm ci`) & passes unused `API_KEY`/`GEMINI_API_KEY`; `android-build.yml` omits `SUPABASE_URL`/`SUPABASE_ANON_KEY`/`VITE_CLOUDINARY_*`/`VITE_LIVE_PROXY_URL`. | `PROMOTED -> AUD-W1A-003` |
| `SEED-W1-007` | `W1A` | `P2` | `android/.../MindFlowGoogleAuthPlugin.java` | Persists raw `idToken` + PII in plaintext `SharedPreferences` (90s recovery TTL) and uses deprecated `GoogleSignIn` / `play-services-auth:18.1.0`. | `PROMOTED -> AUD-W1A-004` |
| `SEED-W1-008` | `W1A` | `P2` | `android/.../SharedInboxPlugin.java` | Uses deprecated `getParcelableExtra` / `getParcelableArrayListExtra` (API 33+, `targetSdkVersion 36`); verify `shared_inbox` temp file cleanup. | `PROMOTED -> AUD-W1A-005` |
| `SEED-W1-009` | `W1C` | `P2` | `public.app_ui_config`, `app_runtime_config`, `app_feature_flags`, `app_config_revisions` | `authenticated` holds `TRUNCATE`/`REFERENCES`/`TRIGGER` (outside RLS); `anon` holds `REFERENCES`/`TRIGGER` on `app_ui_config`; `v11` still mirrors `liveTalk` & `onboarding`. | `OPEN` |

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
