# Gen 3 Audit Report — Wave `W1A` (`Step 3A`): Build, CSP, Workbox PWA, CI/CD & Android Native Core

- **Date:** `2027-01-02` (IST)
- **Mode:** Read-Only, Docs-Only, Lean Single-Chat (`0` code/DB edits, `0` version bumps, `0` parallel subagents)
- **Baseline Code Version:** `v1.0.393.24` (`android/app/build.gradle`: `versionCode 58`, `versionName "1.56"`)
- **Pre-Captured Metrics Reused:** `docs/audit/gen3/00_FINDINGS_INDEX.md` Section 2 (`259` JS chunks, `0` ESM cycles, `251` SW precache entries / `5.45 MiB` at `v1.0.393.9`; `254` precache entries at `v1.0.393.24`)
- **Findings Summary:** **`0` `P0`** • **`2` `P1`** • **`6` `P2`** • **`3` `P3`** (`11` total; `SEED-W1-005..008` all verified & promoted)

---

## 1. File Coverage Checklist (`100%` of `W1A` Scope)

| File / Artifact | Lines / Size | Mode | Status / Notes |
| :--- | :---: | :---: | :--- |
| `index.html` | `263`L | Full-read | CSP (`L6`), 3 inline scripts, font async swap (`DEC-0104`), desktop-mode gate |
| `vite.config.ts` | `243`L | Full-read | `VitePWA`, `registerType: 'prompt'`, 38+ `globIgnores`, `define`, `runtimeCaching` |
| `vite.vendorChunks.ts` | `109`L | Full-read | Acyclic chunk classifier (`DEC-0099`), `react-icons` inside eager `vendor-ui` |
| `vitest.config.ts` | `16`L | Full-read | `jsdom`, `pool: 'forks'`, `30s` timeout, excludes `**/e2e/**` |
| `capacitor.config.ts` | `29`L | Full-read | `forceCodeForRefreshToken: false` (`DEC-0050`), `serverClientId`, SplashScreen |
| `package.json` | `94`L | Full-read + grep | `rehype-raw` (`0` imports), misplaced `@types/*` / `jspdf` / `html2canvas`, duplicate libs |
| `public/sw-custom.js` | `176`L | Full-read | Push `icon`/`badge`/`route`, `share-target`, `mf-chat-media-v1`, logout purge |
| `public/404.html` | `35`L | Full-read | GH Pages HashRouter SPA redirect preserving `?search` |
| `public/robots.txt` | `4`L | Full-read | Standard allow + sitemap URL |
| `public/sitemap.xml` | `9`L | Full-read | Root URL only, stale `<lastmod>2026-03-17</lastmod>` |
| `public/images/Temp` | `2` B | Byte check | Git-tracked CRLF (`13,10`) junk file |
| `.github/workflows/deploy.yml` | `96`L | Full-read | `npm install`, unused `API_KEY`/`GEMINI_API_KEY`, workflow-level write perms |
| `.github/workflows/android-build.yml` | `85`L | Full-read | `npm ci`, missing `VITE_CLOUDINARY_*` + Supabase/proxy overrides, no secret cleanup |
| `.github/workflows/Debug_Android_apk_build.txt` | `59`L | Full-read | Stale untriggered workflow draft (`@v4` actions, no `typecheck`/`test`) |
| `.gitignore` | `113`L | Full-read | ~70 lines stale Jules memory comments with outdated instructions |
| `android/.gitignore` & `android/app/.gitignore` | `100`L / `3`L | Full-read | `*.jks`, `google-services.json`, `assets/public` properly ignored |
| `android/build.gradle` | `39`L | Full-read | AGP `8.13.0`, pins `play-services-auth:18.1.0` (`DEC-0054`) |
| `android/variables.gradle` | `16`L | Full-read | `minSdk 24`, `compileSdk 36`, `targetSdk 36`, AndroidX pins |
| `android/gradle.properties` | `22`L | Full-read | `-Xmx1536m`, `android.useAndroidX=true` |
| `android/app/build.gradle` | `72`L | Full-read | `versionCode 58`/`"1.56"`, `minifyEnabled true`, silent unsigned/missing-GS fallbacks |
| `android/app/capacitor.build.gradle` | `28`L | Full-read | Java 21; still links `:codetrix-studio-capacitor-google-auth` |
| `android/app/proguard-rules.pro` | `39`L | Full-read | Keeps `SourceFile,LineNumberTable`; broad `gms`/`cordova` wildcard keeps |
| `android/app/src/main/AndroidManifest.xml` | `135`L | Full-read | `allowBackup="false"`, `FileProvider` unexported, `maxSdkVersion="32"`, 12 `SEND` filters |
| `android/app/src/main/java/.../MainActivity.java` | `29`L | Full-read | Non-root launcher guard, registers 3 first-party plugins |
| `android/app/src/main/java/.../MindFlowGoogleAuthPlugin.java` | `316`L | Full-read | Plaintext `SharedPreferences` `idToken` (90s TTL), deprecated `GoogleSignIn` |
| `android/app/src/main/java/.../MindFlowSecurityPlugin.java` | `44`L | Full-read | Scoped on-demand `FLAG_SECURE` toggle — clean |
| `android/app/src/main/java/.../SharedInboxPlugin.java` | `210`L | Full-read | API 33+ deprecated `getParcelableExtra`, 0-byte orphan edge, no load-time TTL purge |
| `android/app/src/main/res/xml/file_paths.xml` | `5`L | Full-read | Broad `<external-path path="." />` and `<cache-path path="." />` |
| `android/app/src/main/res/xml/config.xml` | `6`L | Full-read | Legacy `<access origin="*" />` (generated/gitignored) |
| `android/app/src/main/res/values/strings.xml` | `8`L | Full-read | Duplicates public `server_client_id` with `capacitor.config.ts` |
| `android/app/src/main/res/values/styles.xml` | `28`L | Full-read | `AppTheme` Light vs `NoActionBar` DayNight; deprecated Android 15+ bar colors |
| Cross-ref slices (`src/config/environment.ts`, `src/vite-env.d.ts`, `src/components/common/PWAUpdateManager.tsx`, `src/services/mediaUploadService.ts:1–45`, `src/features/notifications/hooks/usePushNotifications.ts:1–30`, `src/features/community/services/shareBridgeService.ts:1–210`, `src/layouts/MainLayout.tsx:125–160`, `src/features/auth/context/AuthContext.tsx:510–540`, `src/features/auth/services/nativeGoogleAuthService.ts:1–45`) | Targeted | Targeted | Verified env fallbacks, SW hooks, `clearPendingShare`, `MINDFLOW_NAVIGATE`, logout purge |

---

## 2. 10-Lens Scorecard (`W1A`)

| Lens | Score | Key Basis |
| :--- | :---: | :--- |
| **`L1` UI/UX & Aspirant Value** | **B** | Clean `404.html`, native `FLAG_SECURE` & launcher-root guard; `desktop-mode-warning` lacks dark mode; 12 broad `SEND` intent filters clutter Android share sheet. |
| **`L2` Performance, Offline & Errors** | **B-** | `0` ESM cycles & non-blocking fonts (`DEC-0104`); `PWAUpdateManager` lacks listener/timer cleanup, `mf-runtime-assets-v1` omits `purgeOnQuotaError`, `15 MB` SW file limit is overly generous. |
| **`L3` Legal, Protocol & Compliance** | **C+** | `allowBackup="false"`, `maxSdkVersion="32"`, non-blocking fonts; CSP allows `https:` + `'unsafe-inline'` + `localhost:*` in prod; `file_paths.xml` exposes `.`; `sw-custom.js` permits external push icons & 250 MB share-target staging. |
| **`L4` Security & Hack Resistance** | **C** | `SEED-W1-005` (broad CSP), `SEED-W1-007` (plaintext `idToken` in `SharedPreferences`), `sw-custom.js` push `icon`/`badge`/`route` URL validation gap, logout cache purge misses `controller == null`, unused `API_KEY`/`GEMINI_API_KEY` passed in `deploy.yml`. |
| **`L5` Free-Tier, Modularity & Scale** | **B** | Zero paid services added; `rehype-raw` dead dep + misplaced `@types/*` + duplicate libs (`markdown-it`, `react-icons` in eager `vendor-ui`, `@tanstack/react-virtual` vs `react-virtuoso`, `@radix-ui` vs `@headlessui`) + broad R8 keeps bloat install/build size. |
| **`L6` Exam Authenticity & Content** | **N/A** | Infrastructure wave; KaTeX `.woff2` precache preserved for math/science rendering (`DEC-0102`). |
| **`L7` Accessibility & Low-End RAM** | **B** | `viewport-fit=cover`, `color-scheme`, dark pre-paint script prevent flash; missing `purgeOnQuotaError` & 250 MB share staging risk low-RAM Android storage exhaustion; `desktop-mode-warning` hardcoded light mode. |
| **`L8` Maintainability & Data Integrity** | **C+** | `public/images/Temp`, `Debug_Android_apk_build.txt`, ~70 lines stale `.gitignore` Jules comments, `deploy.yml` `npm install` (non-reproducible), 38+ hardcoded `globIgnores` chunk patterns, decoupled `versionCode`. |
| **`L9` Solo-Founder Zero-Ops** | **B-** | `android-build.yml` missing `VITE_CLOUDINARY_*` causes silent broken uploads in CI APKs; `android/app/build.gradle` silently produces unsigned APKs or disables FCM when secrets are absent. |
| **`L10` Web ↔ PWA ↔ APK Compat** | **C+** | `SEED-W1-008` (`getParcelableExtra` deprecated on `targetSdk 36`), deprecated `GoogleSignIn` (`18.1.0`), GH Pages `registerType: 'prompt'` + evicted lazy chunk 404 risk, `share_target` POST 404 when SW isn't controlling. |

---

## 3. Verified Seed Promotion Table

| Seed ID | Promoted Card | Verdict |
| :--- | :---: | :--- |
| `SEED-W1-005` | `AUD-W1A-001` | **CONFIRMED (`P1`)** — CSP `default-src 'self' https: data: blob:`, `'unsafe-inline'`, `http://localhost:* ws://localhost:*` in prod. |
| `SEED-W1-006` | `AUD-W1A-003` | **CONFIRMED (`P2`)** — `deploy.yml` `npm install` + unused `API_KEY`/`GEMINI_API_KEY`; `android-build.yml` omits `VITE_CLOUDINARY_*` (breaks uploads!) & Supabase/proxy overrides (masked by `environment.ts` fallbacks). |
| `SEED-W1-007` | `AUD-W1A-004` | **CONFIRMED (`P2`)** — Plaintext `SharedPreferences` `idToken` + PII (90s TTL, mitigated by `allowBackup="false"`) & deprecated `GoogleSignIn` / `play-services-auth:18.1.0`. |
| `SEED-W1-008` | `AUD-W1A-005` | **CONFIRMED (`P2`)** — Untyped `getParcelableExtra`/`getParcelableArrayListExtra` on `targetSdkVersion 36`, 0-byte orphan edge, no load-time stale-cache sweep. |

---

## 4. Standardized 7-Field Finding Cards (`AUD-W1A-001..011`)

#### [AUD-W1A-001] Overly Permissive Production CSP in `index.html`
- **1. Exact Location:** `index.html` (`L6`, `<meta http-equiv="Content-Security-Policy">`); coupled inline scripts/handlers at `L30`, `L32`, `L37–L51`, `L202`, `L207–L231`.
- **2. What Is Broken / Risky / Missing / Clutter:** `default-src 'self' https: data: blob:` permits arbitrary HTTPS origins; `script-src 'self' 'unsafe-inline' blob:` disables XSS script blocking; `connect-src` allows `http://localhost:* ws://localhost:*` in production builds; missing `object-src 'none'`, `base-uri 'self'`, and `form-action 'self'`.
- **3. Technical Root Cause:** A single static `<meta>` CSP serves both `vite dev` (needing `localhost:*` HMR) and production GH Pages / Capacitor APK, and inline scripts/handlers (`onload="this.media='all'"`, `onclick="window.location.reload()"`, dark-mode boot script, desktop-mode script) force `'unsafe-inline'`.
- **4. Original Rationale & Invariant Cross-Ref:** Broad `https:` prevented runtime breakage across Cloudinary, Google Fonts, Supabase, and OAuth; non-blocking font swap landed under `DEC-0104` / `OLD-083`. GH Pages cannot serve custom HTTP headers (`frame-ancestors` unsupported in `<meta>`).
- **5. Pros & Cons (Keep vs Change):** Keep = zero risk of blocking valid embeds/dev HMR, but leaves wide XSS exfiltration & local-port probing surface. Change = inject prod-only strict CSP via Vite `transformIndexHtml`, strip `localhost:*` in prod, add `object-src 'none'; base-uri 'self'; form-action 'self'`, move inline boot/desktop/font handlers to external/module or SHA-256-hashed scripts; small regression risk if a new external origin isn't listed.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Tighten production CSP via a tiny Vite HTML transform (zero runtime cost, ₹0 infra), keeping `capacitor://localhost` & `https://localhost` for Android WebView and exact HTTPS origins (`supabase.co`, `cloudinary.com`, `workers.dev`, Google Fonts/OAuth). Defer strict nonce-based CSP since GH Pages is static.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P1` • **Lens:** `L4`, `L3` • **User Impact:** `High` • **Effort:** `S (<=3 files)` • **Action:** `Fix`

#### [AUD-W1A-002] SW Prompt Update Race, Logout Cache Purge Gap & Missing `purgeOnQuotaError`
- **1. Exact Location:** `vite.config.ts` (`L86`, `L152–L218`), `public/sw-custom.js` (`L6–L26`, `L153–L175`), `src/components/common/PWAUpdateManager.tsx` (`L12–L54`), `src/features/auth/context/AuthContext.tsx` (`L523–L527`).
- **2. What Is Broken / Risky / Missing / Clutter:** (a) When GH Pages deploys a new build (`cancel-in-progress: true`), evicted hashed lazy chunks excluded via 38+ `globIgnores` entries can 404 if a user clicks "Later" on the prompt; (b) `mf-runtime-assets-v1` omits `purgeOnQuotaError: true`; (c) `maximumFileSizeToCacheInBytes: 15000000` (15 MB) risks accidental giant chunk precaching vs actual `5.45 MiB` total; (d) `AuthContext.tsx:525` posts `MINDFLOW_CLEAR_USER_CACHES` only to `navigator.serviceWorker.controller`, silently skipping purge if controller is `null`/updating; (e) `PWAUpdateManager` attaches `setInterval` + `visibilitychange` with no cleanup; (f) `sw-custom.js:15` labels FIFO key eviction as LRU.
- **3. Technical Root Cause:** Static GH Pages overwrites `/assets/` atomically on deploy; `registerType: 'prompt'` delays activation while old tabs request un-precached chunks; `AuthContext` never falls back to `caches.delete(...)` directly in window scope; `runtimeCaching` forgot `purgeOnQuotaError` on the JS/CSS/font cache.
- **4. Original Rationale & Invariant Cross-Ref:** `DEC-0102` / `OLD-081` trimmed precache safely using explicit chunk names rather than blanket `**/Admin*.js`, keeping prompt updates so live CBT exam takers aren't force-reloaded mid-test.
- **5. Pros & Cons (Keep vs Change):** Keep = avoids mid-exam reloads, but risks lazy-route 404s, leftover private `mf-chat-media-v1` on shared devices, and storage-quota errors on budget phones. Change = add `purgeOnQuotaError: true`, lower `maximumFileSizeToCacheInBytes` to `2_500_000`, delete `mf-chat-media-v1`/`mf-share-target-v1` directly in `AuthContext` sign-out as fallback, clean up `PWAUpdateManager` listeners, and pair with `vite:preloadError` recovery (`W1B`).
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Keep `registerType: 'prompt'` (essential during timed BPSC/SSC mocks on flaky 3G–4G) while hardening quota eviction, lowering the precache ceiling, guaranteeing logout cache erasure on shared study phones, and ensuring chunk-404 auto-recovery outside active exams.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P1` • **Lens:** `L2`, `L10`, `L4`, `L7` • **User Impact:** `High` • **Effort:** `S (<=3 files)` • **Action:** `Fix`

#### [AUD-W1A-003] CI/CD Workflow Drift, Missing Cloudinary Env in Android Build & Stale Draft
- **1. Exact Location:** `.github/workflows/deploy.yml` (`L21–L24`, `L49`, `L59–L67`), `.github/workflows/android-build.yml` (`L31–L35`, `L45–L64`), `.github/workflows/Debug_Android_apk_build.txt` (`L1–L59`), `src/services/mediaUploadService.ts` (`L26–L31`).
- **2. What Is Broken / Risky / Missing / Clutter:** `deploy.yml` uses `npm install --legacy-peer-deps` without npm cache (non-reproducible), grants `pages: write` / `id-token: write` workflow-wide instead of only on `deploy`, and injects unused `API_KEY` / `GEMINI_API_KEY` secrets. `android-build.yml` omits `VITE_CLOUDINARY_CLOUD_NAME`, `VITE_CLOUDINARY_UPLOAD_PRESET` (throwing runtime errors in `mediaUploadService.ts:29–31` — NO fallback!), plus `SUPABASE_URL`/`SUPABASE_ANON_KEY`/`VITE_LIVE_PROXY_URL` (masked by `environment.ts` fallbacks), and never validates/cleans up decoded `mindflow-release-key.jks` or `google-services.json`. `Debug_Android_apk_build.txt` is an outdated untriggered draft (`@v4` actions, skips `typecheck`/`test`).
- **3. Technical Root Cause:** Incremental edits updated `deploy.yml` and `android-build.yml` independently without a shared env contract; `environment.ts` covers Supabase/Live Proxy defaults, while Cloudinary remains env-only.
- **4. Original Rationale & Invariant Cross-Ref:** `DEC-0054` consolidated Supabase/Proxy defaults into `src/config/environment.ts`; `DEC-0053` established `npm run typecheck` + `npm run test` CI gates. `API_KEY`/`GEMINI_API_KEY` are leftovers from pre-Edge-Function client AI calls.
- **5. Pros & Cons (Keep vs Change):** Keep = web deploy works today, but CI-built Android APKs break Cloudinary uploads (Reels/Flashcards/Admin covers) and `deploy.yml` risks lockfile drift & wasted CI minutes. Change = switch `deploy.yml` to `npm ci --legacy-peer-deps` + `cache: 'npm'`, drop unused `API_KEY`/`GEMINI_API_KEY`, scope write permissions to `deploy` job, pass `VITE_CLOUDINARY_*` (and optional `SUPABASE_*`/`VITE_LIVE_PROXY_URL`) in `android-build.yml` with `if: always()` cleanup of decoded signing files, and delete `Debug_Android_apk_build.txt`.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Fix immediately in Gen 4 batch 1 — deterministic `npm ci` + caching cuts GitHub Actions free-tier minutes and ensures Play Store APKs support media uploads reliably.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P2` • **Lens:** `L4`, `L9`, `L8`, `L10` • **User Impact:** `High` (APK uploads) • **Effort:** `S (<=3 files)` • **Action:** `Fix`

#### [AUD-W1A-004] `MindFlowGoogleAuthPlugin` Plaintext `idToken` Storage & Deprecated `GoogleSignIn` API
- **1. Exact Location:** `android/app/src/main/java/com/aklabxmindflow/app/MindFlowGoogleAuthPlugin.java` (`L14–L18`, `L34–L38`, `L106`, `L293–L301`), `android/build.gradle` (`L29–L33`), `android/app/build.gradle` (`L55`), `android/app/src/main/res/values/strings.xml` (`L7`), `capacitor.config.ts` (`L13`).
- **2. What Is Broken / Risky / Missing / Clutter:** Stores raw Google OIDC `idToken` plus `email`/`displayName`/`imageUrl` JSON in unencrypted `MODE_PRIVATE` `SharedPreferences` (`90s` TTL) on dangling callbacks; relies on deprecated Legacy `GoogleSignIn` (`play-services-auth:18.1.0`, 2020 release). Also duplicates public `server_client_id` across `strings.xml` and `capacitor.config.ts`.
- **3. Technical Root Cause:** Added to survive Play Store first-launch task re-parenting / low-RAM `MainActivity` destruction (`CALLBACK_ID_DANGLING`). `18.1.0` was pinned to prevent dependency conflicts with `@codetrix-studio/capacitor-google-auth`.
- **4. Original Rationale & Invariant Cross-Ref:** `DEC-0050` / `OLD-035` eliminated forced consent loops and Logcat PII leakage; `DEC-0054` / `OLD-039` pinned `play-services-auth:18.1.0` across `:app` and the legacy plugin. `android:allowBackup="false"` already blocks cloud backup extraction.
- **5. Pros & Cons (Keep vs Change):** Keep = proven working on Play Store today, zero auth-regression risk. Change = sweep expired prefs on `load()`, encrypt pending payload (Android Keystore / `EncryptedSharedPreferences` replacement) or keep strictly in-memory when process survives, and plan a dedicated Credential Manager (`androidx.credentials` + `googleid`) migration after removing `@codetrix-studio/capacitor-google-auth` (`W2`). Note Credential Manager migration triggers the auth Circuit Breaker and requires physical Android testing across Android 7–16.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Immediate low-risk fix: purge expired prefs on plugin `load()` and verify single-source `serverClientId`. Schedule Credential Manager migration as its own dedicated Gen 4 auth release — do not break Play Store Google Sign-In hastily.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P2` • **Lens:** `L4`, `L3`, `L10` • **User Impact:** `Medium` • **Effort:** `M (4–10 files, dedicated test)` • **Action:** `Fix`

#### [AUD-W1A-005] `SharedInboxPlugin` API 33+ Deprecated Extras, Orphan Temp File & Broad Intent Filters
- **1. Exact Location:** `android/app/src/main/java/com/aklabxmindflow/app/SharedInboxPlugin.java` (`L70`, `L75`, `L165–L171`, `L198–L209`), `android/app/src/main/AndroidManifest.xml` (`L42–L99`), `android/variables.gradle` (`L4`).
- **2. What Is Broken / Risky / Missing / Clutter:** (a) Calls untyped deprecated `getParcelableExtra` / `getParcelableArrayListExtra` despite `targetSdkVersion = 36`; (b) if `resolver.openInputStream(uri)` returns `null` (`L166`), the empty `FileOutputStream(outFile)` created at `L165` leaves a 0-byte orphan file in `shared_inbox`; (c) `clearSharedCacheDir()` never runs on `load()` when `pendingBatch == null` to clear abandoned files after force-kill; (d) 12 overlapping `SEND`/`SEND_MULTIPLE` intent filters including `*/*` and `application/*` advertise MindFlow for irrelevant binary types in Android's share sheet.
- **3. Technical Root Cause:** Written targeting pre-API-33 `Intent` overloads and generous MIME catch-alls without checking `in == null` before opening `out` or running a startup orphan sweep.
- **4. Original Rationale & Invariant Cross-Ref:** Supports sharing notes/PDFs/images from WhatsApp & Gallery directly into MindFlow Chat (`DEC-0048`). `shareBridgeService.ts:152,223` already invokes `clearPendingShare()` after normal JS consumption.
- **5. Pros & Cons (Keep vs Change):** Keep = works on current Android builds, though generates deprecation warnings and clutters OS share menus / leaves stale temp files after crashes. Change = switch to `IntentCompat.getParcelableExtra(..., Uri.class)` / `Build.VERSION.SDK_INT >= 33` typed calls, open `InputStream` before `FileOutputStream`, delete stale `shared_inbox` files on `load()` when no share intent is present, and tighten MIME filters to `image/*`, `video/*`, `audio/*`, `text/plain`, `application/pdf`, Office docs.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Small, safe native polish (`S` effort) that frees storage on 2–4 GB budget phones and makes Android's share sheet cleaner for WhatsApp study groups.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P2` • **Lens:** `L10`, `L2`, `L1`, `L8` • **User Impact:** `Low–Medium` • **Effort:** `S (<=3 files)` • **Action:** `Fix`

#### [AUD-W1A-006] `sw-custom.js` Push URL Validation & Unbounded Share-Target Cache Pressure
- **1. Exact Location:** `public/sw-custom.js` (`L46–L51`, `L65–L75`, `L88`, `L97–L147`), `src/layouts/MainLayout.tsx` (`L132–L145`).
- **2. What Is Broken / Risky / Missing / Clutter:** `new URL(String(data.icon).replace(/^\/+/, ''), scopeUrl)` accepts absolute external URLs (e.g., `https://attacker.example/pixel.png`), enabling silent tracking or spoofed icons/badges if push payload is tampered. `notificationclick` forwards `rawRoute` without verifying it starts with `/` (rejecting `//` or scheme prefixes) before posting `MINDFLOW_NAVIGATE` to `MainLayout.tsx:140`. `share-target` allows up to `10 × 25 MB = 250 MB` in `MF_SHARE_TARGET_CACHE` with no TTL/quota sweep if user closes the redirected tab before `/messages?shared=pwa` reads it; also GH Pages returns `404` on POST if SW isn't yet active.
- **3. Technical Root Cause:** `new URL(input, base)` always overrides `base` when `input` is an absolute URL; `share-target` lacks an expiration check on `receivedAt` or quota guard.
- **4. Original Rationale & Invariant Cross-Ref:** `DEC-0048` introduced Web Push + PWA Share Target parity with native Android `SharedInboxPlugin`.
- **5. Pros & Cons (Keep vs Change):** Keep = works for trusted backend payloads, minor risk of storage bloat on abandoned shares and tracking/spoofing if push endpoint is abused. Change = enforce same-origin check (`parsed.origin === scopeUrl.origin`) on `icon`/`badge`, validate `rawRoute` against `/^\/(?!\/)/` (fallback `/messages`) in both `sw-custom.js` and `MainLayout.tsx`, purge `MF_SHARE_TARGET_CACHE` items older than 24h on SW `activate`, and cap total batch size (e.g., `<= 50 MB`).
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Tiny defensive fix protecting low-storage Android Chrome PWA installs and closing push spoofing with zero feature loss.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P2` • **Lens:** `L4`, `L3`, `L2` • **User Impact:** `Low–Medium` • **Effort:** `S (<=3 files)` • **Action:** `Fix`

#### [AUD-W1A-007] `package.json` Dead/Misplaced Dependencies & Duplicate Library Pairs
- **1. Exact Location:** `package.json` (`L25`, `L37–L40`, `L48`, `L53`, `L63`, `L80`, `L83`, `L85`), `android/app/capacitor.build.gradle` (`L21`), `vite.vendorChunks.ts` (`L98`).
- **2. What Is Broken / Risky / Missing / Clutter:** (a) **`rehype-raw`** has `0` imports (explicitly banned by `DEC-0083`); (b) runtime libs **`jspdf`** (`6` files) & **`html2canvas`** (`8` files) sit in `devDependencies`; (c) **`4` `@types/*` packages** sit in `dependencies`, with **`@types/react-syntax-highlighter`** duplicated in both blocks; (d) duplicate single-caller libraries: `markdown-it` (`1` file: `TextExporter.tsx`), `react-icons` (`1` file: `SynonymClusterList.tsx`, yet bundled inside eager `vendor-ui`!), `@tanstack/react-virtual` (`1` file: `MultiSelectDropdown.tsx` vs `react-virtuoso` in `5` files), `@radix-ui/react-dropdown-menu` (`3` files vs `@headlessui/react` `8` files); (e) `@codetrix-studio/capacitor-google-auth` (`^3.4.0-rc.4`) remains installed & linked in Gradle despite `DEC-0050` replacing Android runtime auth (check `W2` web usage before removal).
- **3. Technical Root Cause:** Rapid multi-wave feature additions accumulated overlapping libraries without periodic `depcheck`/audit pruning.
- **4. Original Rationale & Invariant Cross-Ref:** `DEC-0083` banned `rehypeRaw` on user/DB Markdown; `DEC-0054` removed `react-hot-toast` and pinned `play-services-auth:18.1.0` specifically because `@codetrix-studio/capacitor-google-auth` stayed in Gradle.
- **5. Pros & Cons (Keep vs Change):** Keep = zero risk of build break, but carries dead/misplaced packages and eager `vendor-ui` bloat. Change = immediately remove `rehype-raw`, move `jspdf`/`html2canvas` to `dependencies` and `@types/*` to `devDependencies` (dedupe `@types/react-syntax-highlighter`); defer `markdown-it`, `react-icons`, `@tanstack/react-virtual`, `@radix-ui`, and `@codetrix-studio` swaps until `W2`/`W7` confirm caller fate.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Immediate risk-free hygiene saves CI install time and clarifies security audits; consolidating `react-icons` -> `lucide-react` in `W7` trims eager initial JS for rural 3G/4G cold loads.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P2` • **Lens:** `L5`, `L8`, `L4` • **User Impact:** `Medium` (eager `vendor-ui`) • **Effort:** `S (<=3 files)` (for hygiene) / `M` (for consolidations) • **Action:** `Simplify` / `Remove`

#### [AUD-W1A-008] Android `file_paths.xml`, Silent Release/FCM Fallbacks & `styles.xml` Target-36 Drift
- **1. Exact Location:** `android/app/src/main/res/xml/file_paths.xml` (`L3–L4`), `android/app/build.gradle` (`L20–L21`, `L32–L39`, `L64–L71`), `android/app/src/main/res/values/styles.xml` (`L5`, `L17–L19`), `android/build.gradle` (`L10`, `L22`).
- **2. What Is Broken / Risky / Missing / Clutter:** (a) `file_paths.xml` exposes entire `<external-path path="." />` and `<cache-path path="." />` via FileProvider instead of scoped subdirs; (b) `build.gradle` silently builds an **unsigned** release APK/AAB if `KEYSTORE_PASSWORD` is absent, and swallows missing `google-services.json` via `catch` + `logger.info` (silently shipping APK without push notifications); (c) `versionCode 58` / `versionName "1.56"` manually drift from `package.json` `1.0.393.24`; (d) `styles.xml` `AppTheme` uses Light-only parent while `NoActionBar` uses `DayNight`, and `statusBarColor`/`navigationBarColor` are deprecated/no-op on Android 15+ edge-to-edge (`targetSdk 36`); (e) `android/build.gradle` still lists legacy `maven-central.storage-download.googleapis.com` mirror.
- **3. Technical Root Cause:** Default Capacitor scaffold files retained during rapid Play Store shipping; defensive `if (hasReleaseSigning)` / `try/catch` helped local unsigned builds but masks CI misconfigurations.
- **4. Original Rationale & Invariant Cross-Ref:** Good baselines already verified: `android:allowBackup="false"`, `FileProvider` `android:exported="false"`, `READ/WRITE_EXTERNAL_STORAGE` capped at `maxSdkVersion="32"`, `minifyEnabled true`, `targetSdkVersion = 36`.
- **5. Pros & Cons (Keep vs Change):** Keep = local unsigned release builds don't crash. Change = narrow `file_paths.xml` (verify `@capacitor/camera` & `@capacitor/share` temp paths first!), fail Gradle release CI when `REQUIRE_RELEASE_SIGNING=true` and keystore/FCM config are missing, align `styles.xml` edge-to-edge with Android 15/16 insets (`enableEdgeToEdge` check), and keep `versionCode` documented in release checklist.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Prevents accidental Play Console uploads missing FCM push notifications and trims unnecessary FileProvider path exposure with zero runtime cost.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P2` • **Lens:** `L3`, `L4`, `L9`, `L10` • **User Impact:** `Medium` • **Effort:** `S (<=3 files)` • **Action:** `Fix`

#### [AUD-W1A-009] Repo & Static Hygiene (`public/images/Temp`, Stale `.gitignore`, `sitemap.xml`, Desktop Gate)
- **1. Exact Location:** `public/images/Temp` (`2` B CRLF), `.gitignore` (`L36–L105`), `public/sitemap.xml` (`L5`), `index.html` (`L116`, `L202`).
- **2. What Is Broken / Risky / Missing / Clutter:** Empty git-tracked junk file `public/images/Temp`; ~70 lines of obsolete Jules memory comments in `.gitignore` actively contradicting repo reality (claiming no `test`/`typecheck` scripts exist and instructing edits to `vite.config.ts` `VITE_APP_VERSION`); stale `<lastmod>2026-03-17</lastmod>` in `sitemap.xml`; `#desktop-mode-warning` in `index.html` uses hardcoded light colors (`#f3f4f6`/`bg-white`) and inline `onclick`.
- **3. Technical Root Cause:** Historical scaffolding/agent notes never pruned after governance moved to `AGENTS.md` / `GEMINI.md` / `DECISIONS_INDEX.md`.
- **4. Original Rationale & Invariant Cross-Ref:** Superseded by `DEC-0013` / `DEC-0053` governance.
- **5. Pros & Cons (Keep vs Change):** Keep = harmless to users except dark-mode flash on rare PWA desktop-mode warning; misleading comments risk confusing future AI tools. Change = delete `public/images/Temp`, strip obsolete Jules comments from `.gitignore`, refresh `sitemap.xml` date, add dark-mode colors + externalized click listener to `#desktop-mode-warning`.
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Quick zero-risk cleanup batch during Gen 4.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P3` • **Lens:** `L8`, `L1`, `L7` • **User Impact:** `Low` • **Effort:** `S (<=3 files)` • **Action:** `Remove` / `Simplify`

#### [AUD-W1A-010] Broad ProGuard Keeps, Eager `react-icons` Chunking & Clean Baseline Checks
- **1. Exact Location:** `android/app/proguard-rules.pro` (`L34`, `L38`), `vite.vendorChunks.ts` (`L98`), `vitest.config.ts` (`L1–L16`), `public/404.html` (`L1–L35`), `android/gradle.properties` (`L12`).
- **2. What Is Broken / Risky / Missing / Clutter:** `-keep class com.google.android.gms.** { *; }` and `-keep class org.apache.cordova.** { *; }` prevent R8 from shrinking unused GMS/Cordova bytecode in release APK/AAB; `react-icons` (`1` caller) is grouped into eager `vendor-ui`. Meanwhile `vitest.config.ts`, `public/404.html`, `gradle.properties` (`-Xmx1536m`), and `vite.vendorChunks.ts` acyclic graph (`0` ESM cycles) are clean.
- **3. Technical Root Cause:** Conservative keep rules added during initial Play Store R8 enablement.
- **4. Original Rationale & Invariant Cross-Ref:** `DEC-0099` keeps `vendor-syntax -> vendor-markdown` strictly one-way (`0` ESM cycles). `SourceFile,LineNumberTable` correctly preserved for Play Console crash deobfuscation.
- **5. Pros & Cons (Keep vs Change):** Keep = guaranteed zero R8 reflection crashes, slightly larger APK download on 3G/4G. Change = rely on Play Services consumer ProGuard rules + test release APK smoke flow before tightening; split `react-icons` out of `vendor-ui` (or remove in `W7`).
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Smaller APK downloads directly help Indian aspirants on limited mobile data & 32 GB phones — test ProGuard trim in a dedicated APK build check.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P3` • **Lens:** `L2`, `L5`, `L8` • **User Impact:** `Low` • **Effort:** `S (<=3 files)` • **Action:** `Simplify` / `Keep`

#### [AUD-W1A-011] `vite.config.ts` `define` Env SSOT Gap & Manual 38-Item `globIgnores`
- **1. Exact Location:** `vite.config.ts` (`L154–L196`, `L223–L234`), `src/vite-env.d.ts` (`L6–L15`), `src/features/notifications/hooks/usePushNotifications.ts` (`L8`).
- **2. What Is Broken / Risky / Missing / Clutter:** `vite.config.ts` defines `process.env.VITE_VAPID_PUBLIC_KEY` (not `import.meta.env.VITE_VAPID_PUBLIC_KEY`, though Vite exposes `VITE_*` automatically) and lacks Cloudinary env handling inside `src/config/environment.ts`. Meanwhile `globIgnores` hardcodes 38+ hashed chunk filenames — renaming any Admin/Tool page silently re-adds it to precache.
- **3. Technical Root Cause:** Incremental opt-out list built during `DEC-0102` precache diet instead of prefix/manifest-based verification.
- **4. Original Rationale & Invariant Cross-Ref:** `DEC-0102` intentionally avoided blanket `**/Admin*.js` so student chunks wouldn't accidentally match. `src/vite-env.d.ts` also retains `VITE_MINDFLOW_UPI_ID` (cross-ref `W1C` / `DEC-0109` / `DEC-0113`).
- **5. Pros & Cons (Keep vs Change):** Keep = explicit allow/deny is safe today, just tedious to maintain. Change = add a tiny CI precache-budget check script (fail if `dist/sw.js` precache exceeds e.g. `6.5 MiB` or includes `vendor-export`/`Admin*`) and unify VAPID/Cloudinary resolution inside `environment.ts` (`W1C`).
- **6. Best Decision for Indian Aspirants & Free-Tier Reality:** Automated budget guard prevents accidental SW bloat regression with zero runtime code.
- **7. Severity, Impact & Recommended Action:** **Severity:** `P3` • **Lens:** `L5`, `L8`, `L2` • **User Impact:** `Low` • **Effort:** `S (<=3 files)` • **Action:** `Simplify`

---

## 5. Cross-Wave Handoff Notes
- **`W1B`:** Verify `vite:preloadError` / `ErrorBoundary` recovery against `AUD-W1A-002` lazy chunk 404s, and inspect `MainLayout.tsx:132–145` `MINDFLOW_NAVIGATE` validation alongside `AUD-W1A-006`.
- **`W1C`:** Check `src/vite-env.d.ts` `VITE_MINDFLOW_UPI_ID` (`DEC-0109`/`DEC-0113`) and centralize VAPID/Cloudinary config validation with `environment.ts`.
- **`W2`:** Confirm whether web Google Auth still needs `@codetrix-studio/capacitor-google-auth` (`AUD-W1A-007`) and verify Play Store Data Safety disclosures for `CAMERA`, `RECORD_AUDIO`, `POST_NOTIFICATIONS`.
- **`W7`:** Re-evaluate single-caller `markdown-it` (`TextExporter.tsx`) and `react-icons` (`SynonymClusterList.tsx`) during anti-clutter triage.
