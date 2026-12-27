# MindFlow Multi-Generation Master Blueprint (main_blueprint.md)

> **Document Role:** Macro-level product trajectory and multi-generation index for the MindFlow platform.  
> **Operating Philosophy:** **Simplicity, Aspirant Utility & Feature-by-Feature Hardening.** Pause feature-piling for the sake of shipping more code. Make MindFlow **simple, clutter-free, reliable, fast, legal, hack-resistant, and sustainable within free-tier limits** for real Indian competitive exam aspirants (**BPSC**, **SSC CGL**, **BPSC TRE**, **UP PSC**, and clerical exams) before adding new surface area.

---

## 1. North Star Product Vision

MindFlow is a fast, offline-first, Android-native-feel exam preparation platform (React 19 + TypeScript + Vite + TailwindCSS + Capacitor Android + Supabase + native IndexedDB `MindFlowDB`) tailored for competitive Indian exam aspirants. Every feature in MindFlow must deliver:
1. **Clutter-Free Aspirant Value:** Every screen and control earns its place by directly helping an Indian exam aspirant learn, practice, revise, or simulate real exams—zero dead placeholders, novelty bloat, or silent failures.
2. **Instant Offline-First Speed:** 0ms local hydration from IndexedDB (`DEC-0004`) and `<16ms` interactive frame budgets (`DEC-0007`) on budget 2–4 GB RAM Android phones and flaky 3G/4G networks.
3. **Native Android Craft:** Tactile touch targets (`>=44x44px`, `type="button"`, `active:scale-95`), keyboard-aware bars, and logical hierarchical back navigation (`DEC-0002`, `DEC-0008`).
4. **Legal, Regulatory & Defense-in-Depth Security:** India DPDP Act 2023 & Consumer Protection compliance, strict RBAC (`public.is_admin()`), least-privilege RLS/grants, server-authoritative scoring & entitlements, zero leaked secrets, and sustainable free-tier economics.

---

## 2. Closed-Loop Blueprint Planning Engine & Side-Track Protocol

```mermaid
flowchart LR
    BP["docs/blueprint/vX.Y_blueprint.md<br/>(Active Generation Plan)"] -->|"Syncs Next Step / Wave"| HO["docs/handovers/CURRENT_HANDOVER.md<br/>(Live Baton & Starter Prompt <10 KB)"]
    HO -->|"Cold-Start (<20 KB)"| FC["Fresh Autonomous Chat<br/>(Code Release or Docs-Only Audit Wave)"]
    FC -->|"Registers Invariants / Audit Ledger"| DM["docs/DECISIONS_MASTER.md &<br/>docs/audit/gen3/* (On-Demand)"]
    DM -->|"Marks DONE & Refines Next Step"| BP
```

### Rolling-Horizon Planning Rule
- **Next Immediate Step:** High-definition, execution-ready spec (exact files, circuit breakers, verification gates).
- **Next 4 Steps:** Medium detail (concrete deliverables, module boundaries, and verification targets).
- **Remaining Steps:** High-level strategic vision (refined as earlier steps close).
- **Audit Wave Docs-Only Rule (`Gen 3 W1–W10`):** Read-only audit waves make `0` production/DB edits and ship as docs-only PRs (`docs/audit/gen3/*`) **without bumping `package.json`/`build.gradle`**, keeping user-facing version numbers reserved for real code releases.
- **Urgent Side-Track / Hotfix Interrupt Protocol (`vX.Y.Z.N`):** Whenever an urgent bug or immediate mini-feature arises mid-blueprint, run it in a 4-part sub-version (`v1.0.<CurrentCodeVersion>.<N>`, `<= 10` files, `1–2` releases max) in `CURRENT_HANDOVER.md` **Section 3A** while parking the active main-blueprint step verbatim in **Section 3B** (never shifting main blueprint step IDs; append a 3-line Post-Audit Delta note if touching an already-audited wave).
- **Future Generations:** Strictly **PARKED** until the active generation hits its graduation milestone.

---

## 3. Multi-Generation Roadmap Table

| Generation | Version / Wave Span | Focus Area & Core Theme | Blueprint File | Status |
| :---: | :---: | :--- | :--- | :---: |
| **Gen 1A** | `v1.0.310` $\rightarrow$ `v1.0.366` | **Platform Foundation & Workflow Engine:** Canonical Exam Registry (`DEC-0001`), Offline-First `MindFlowDB` (`DEC-0004`), Option B Launch (`DEC-0005`), MWG Top-Layer (`DEC-0007`), Android Uplift (`DEC-0008`), Social Chatroom Reskin (`DEC-0011`–`0012`), and Autonomous 1-Chat = 1-Version Engine (`DEC-0013`). | Archived in [`DECISIONS_MASTER.md`](../DECISIONS_MASTER.md) | `[x] COMPLETED` |
| **Gen 1B** | `v1.0.367` $\rightarrow$ `v1.0.380` | **Admin Panel & Dedicated BPSC Prepared Mock Tests Hardening:** Make the existing Admin Mock Tests CMS (`categories`, `series`, `tests`, `question-builder`, admin shell/RBAC) and the Student Dedicated BPSC Prepared Mock Tests experience 100% bug-free, fast, native UI/UX, and secure end-to-end. | [`v1.0_blueprint.md`](./v1.0_blueprint.md) | `[x] COMPLETED` |
| **Gen 2** | `v1.0.381` $\rightarrow$ `v1.0.391` | **Student-First UX Simplification, Centralized Assessment, Paid Mock Courses & Live Voice AI (`10/10 Done`, graduated at `v1.0.391`):** 4-section Home, centralized Custom Quiz Studio (`/mcqs`), Paid-App 5-tab footer (`Dashboard | Mock Tests | AI | My Purchase | Profile`), `DedicatedPageHeader`, 1:1 `SwipeableTabViewport`, 15-subject Taxonomy SSOT + Explanation v3.0, Paid Mock Courses/Bundles/Receipts/RLS/Server Scoring, Modular CBT (`BPSC`, `TCS iON`, `Eduquity`), Unified Result/Solution Hub, Multimodal AI Chat & 3D Mindy Live Viva + Ask Live Doubt, Bundle/PWA Precache Diet (`-971 KiB`), Full `101`-file Vitest & `9`-test Playwright Suite. | [`v2.0_blueprint.md`](./v2.0_blueprint.md) | `[x] COMPLETED` |
| **Gen 3** | `v1.0.392`–`v1.0.393.5` + Waves `W1` $\rightarrow$ `W10` | **Adaptive Learning Foundation & Full-Platform 360° Audit Engine (`2/12 Done`, active side-track `v1.0.393.4`–`.5` $\rightarrow$ next main `W1`):** FSRS v5 daily plans (`v1.0.392` ✅), smart mastery drills (`v1.0.393` ✅), 3-tier Remote App Config (`v1.0.393.1`–`.5`), followed by **10 exhaustive read-only, docs-only Audit Waves (`W1`–`W10`)** across all 20 features, 15 shared `src/` dirs, Android/PWA, Cloudflare/Edge AI (folding in Mindy Voice Coach spec), and live Supabase DB/RLS/Free-Tier economics across 10 lenses, graduating with `00_MASTER_AUDIT_LEDGER.md` & `v4.0_blueprint.md`. | [`v3.0_blueprint.md`](./v3.0_blueprint.md) | `[ ] ACTIVE` |
| **Gen 4** | `v1.0.394+` | **Platform Hardening, De-Clutter, Legal/Security, Free-Tier Optimization & Voice Coach Execution (Planned):** Disciplined `<= 10`-file implementation releases executing approved `Remove` / `Simplify` / `Fix` priorities from Gen 3's Master Audit Ledger (`P0` Security/DPDP/DB $\rightarrow$ `P1` Clutter Removal, Free-Tier Diet & Mindy Voice Coach `AudioWorklet` Hardening $\rightarrow$ `P2` Monolith Splits, Exam/UX Polish & Full Regression Sign-Off). | *Scaffolded in Gen 3 Step 12 (`W10`)* | `[ ] PLANNED` |
| **Gen 5** | `v1.1.0+` | **Future Social & Institutional Expansion (Parked):** Realtime peer quiz battles, study lounges, and multi-tenant educator/batch portals. Strictly frozen until Gen 3 Audit and Gen 4 Platform Hardening graduate. | *Created upon Gen 4 completion* | `[ ] PARKED` |

---

## 4. Template & Governance Links

- **Generation Blueprint Template:** [`docs/blueprint/00-blueprint-template.md`](./00-blueprint-template.md)
- **Active Generation Blueprint (Gen 3):** [`docs/blueprint/v3.0_blueprint.md`](./v3.0_blueprint.md)
- **Completed Gen 2 Blueprint:** [`docs/blueprint/v2.0_blueprint.md`](./v2.0_blueprint.md)
- **Completed Gen 1B Blueprint:** [`docs/blueprint/v1.0_blueprint.md`](./v1.0_blueprint.md)
- **Live Handover Baton:** [`docs/handovers/CURRENT_HANDOVER.md`](../handovers/CURRENT_HANDOVER.md)
- **Master Decision Ledger:** [`docs/DECISIONS_MASTER.md`](../DECISIONS_MASTER.md)
