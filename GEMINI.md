# MindFlow Cold-Start Entrypoint (GEMINI.md)

Welcome, AI Pair Programmer! This repository operates on an automated **"1 Chat = 1 Version"** autonomous workflow governed by [`AGENTS.md`](./AGENTS.md) and the [`version-ritual`](./.agents/skills/version-ritual/SKILL.md) skill.

To prevent context bloat, quota burn, and hallucinations, you MUST strictly follow the **Lean Cold-Start Protocol** below.

---

## ⚡ Cold-Start Reading Order (Strict Lean Hot Context)

When a fresh chat session begins, read ONLY these files in exact order:

1. **Read FIRST (The Live Handover Baton — `< 10 KB`):**
   👉 [`docs/handovers/CURRENT_HANDOVER.md`](./docs/handovers/CURRENT_HANDOVER.md)
   *Contains current verified baseline, execution brief for the single target version/sub-wave, and closeout checklist.*

2. **Read SECOND (Compact Decisions Index — `~15 KB`, replaces reading 278 KB ledger!):**
   👉 [`docs/DECISIONS_INDEX.md`](./docs/DECISIONS_INDEX.md)
   *One-line index of every active `DEC-0001..DEC-0118` invariant + quick-hit hard bans. Grep `docs/DECISIONS_MASTER.md` by ID ONLY when you need full rationale or retired `OLD-*` entries.*

3. **Read THIRD (Targeted Active Step ONLY in Roadmap Blueprint):**
   👉 [`docs/blueprint/v3.0_blueprint.md`](./docs/blueprint/v3.0_blueprint.md)
   *Read ONLY the active step card / summary table via `StartLine`/`EndLine` or search — do NOT load the entire blueprint if not needed.*

---

## 💸 Token & Quota Safety Rules (MANDATORY — Prevents Weekly Quota Drain)

1. **Targeted Reads Over Full-File Dumps:** Use `Select-String` / grep + `StartLine`/`EndLine` slices (`50–200` lines around relevant logic, permissions, effects, queries, or handlers). NEVER read giant files (`> 400` lines, JSON datasets, `DECISIONS_MASTER.md`, full MCP advisor payloads) end-to-end unless investigating a specific bug in that range.
2. **NO High-Cost Parallel Subagents:** Do NOT spawn multiple parallel `research`/`self` subagents on High/XHigh models to scan entire directories. Perform small single-chat sub-waves directly, or limit any optional delegation to a single scoped `flash` helper.
3. **One Small Sub-Wave = One Fresh Chat:** Split broad audit waves into compact sub-waves (`W1A`, `W1B`, `W1C`, `W1D`, `W5A/B/C`, `W9A/B`) so each chat stays short, accurate, and cheap. Use `/compact` if a session grows long.
4. **Never Re-Query Seeded Facts:** Check `docs/audit/gen3/00_FINDINGS_INDEX.md` first for pre-captured bundle/SW/DB metrics before running redundant live queries or build scripts.

---

## ⛔ ON-DEMAND ONLY (NEVER Read End-to-End on Cold Start)

- Full Master Decision Ledger (`278 KB`): `docs/DECISIONS_MASTER.md` *(grep by `DEC-XXXX` / `OLD-XXX` only)*
- Historical Version Dossiers: `docs/versions/*`
- App Journey Changelog: `docs/APP_JOURNEY_LOG.md` *(append-only during Phase 4 closeout)*
- Architecture Decision Records: `docs/ADR/*`
- Historical Audit Reports: `docs/audit/*`

---

## 🎯 Mandatory Execution Rules

1. **Governing Constitution & Rules:** Strictly obey [`AGENTS.md`](./AGENTS.md) and [`docs/MINDFLOW_CONSTITUTION.md`](./docs/MINDFLOW_CONSTITUTION.md).
2. **Circuit Breakers:** STOP and ask the user before touching >10 files, adding npm packages, altering DB schemas, or modifying auth flows.
3. **Cognitive Pre-Flight:** Simulate lifecycles, identify 3 runtime failure modes, and strictly reject cosmetic fake stubs/mocks.
4. **The Closeout Rule:** No chat session ends with "I'm done". Execute the Phase 4 closeout ritual in [`version-ritual`](./.agents/skills/version-ritual/SKILL.md) (updating both `DECISIONS_MASTER.md` and `DECISIONS_INDEX.md` on code releases) and overwrite `docs/handovers/CURRENT_HANDOVER.md`.
