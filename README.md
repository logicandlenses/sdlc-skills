# SDLC Skills (`sdlc-skills`)

A **model- and harness-agnostic** collection of 10 [Agent Skills](https://agentskills.io) that guide **features**, **changes/enhancements**, and **bug fixes** through a repeatable Software Development Life Cycle (SDLC) with file-backed handoffs, explicit human approval gates, security auditing, and mandatory **functional + UI screenshot verification**.

Works across **Antigravity**, **Claude Code**, **Codex**, **Cursor**, **Gemini CLI**, **Windsurf**, and any other agent supporting the open `SKILL.md` standard.

---

## SDLC Phase Flow

```mermaid
flowchart TD
    Start["User Request"] --> WF["sdlc-workflow"]
    WF -->|Bug Fix| Triage["sdlc-triage"]
    WF -->|Feature / Change| Discover["sdlc-discover"]
    Triage --> Discover
    Discover --> Gate1{"Gate 1: Approve Spec"}
    Gate1 --> Plan["sdlc-plan"]
    Plan --> Gate2{"Gate 2: Approve Plan"}
    Gate2 --> Impl["sdlc-implement"]
    Impl --> Verify["sdlc-verify (Tests + UI Screenshots)"]
    Verify -->|Defect| Impl
    Verify -->|Pass| Sec["sdlc-security"]
    Sec -->|Critical/High| Impl
    Sec -->|Pass / N/A| Review["sdlc-review"]
    Review -->|Changes Requested| Impl
    Review -->|Approved| Gate3{"Gate 3: Confirm Ship"}
    Gate3 --> Ship["sdlc-ship"]
    Ship --> Release["sdlc-release"]
```

---

## Skill Catalog (10 Skills)

| Skill | Phase | Purpose | Output Artifact |
| :--- | :--- | :--- | :--- |
| **`sdlc-workflow`** | Orchestrator | Classifies work (`feature` / `change` / `bug`), manages state, routes phases, enforces gates | `.sdlc/<work-id>/state.json` |
| **`sdlc-discover`** | 1. Discovery | Clarifies requirements, scope, non-goals, UI impact, and testable Acceptance Criteria | `01-spec.md` |
| **`sdlc-triage`** | 1b. Bug Triage | Reproduces bugs, isolates exact root cause in code, maps blast radius | `01b-triage.md` |
| **`sdlc-plan`** | 2. Planning | Surveys codebase, designs solution, breaks down file-level tasks & verification/screenshot matrix | `02-plan.md` |
| **`sdlc-implement`** | 3. Implementation | Executes plan incrementally, enforces failing-test-first for bugs, writes tests | `03-implementation.md` |
| **`sdlc-verify`** | 4. Verification | Runs build/lint/typecheck/tests, proves ACs live, enforces **3-tier UI screenshot + visual inspection gate** | `04-verification.md` + `evidence/*.png` |
| **`sdlc-security`** | 4b. Security | Audits auth, authorization/IDOR, OWASP injection/XSS, secrets/PII, and abuse limits | `04b-security.md` |
| **`sdlc-review`** | 5. Code Review | Adversarial diff review against spec, plan, verification, and security evidence | `05-review.md` |
| **`sdlc-ship`** | 6. Ship & Handoff | Verifies git hygiene, drafts PR description with evidence/screenshots; confirms before push/PR | `06-ship.md` |
| **`sdlc-release`** | 7. Release | Guides post-merge smoke checks, observability monitoring, and rollback readiness | `07-release.md` |

---

## UI Screenshot Verification (3-Tier Fallback)

Whenever a work item touches UI files or sets `ui_impacted: true`, `sdlc-verify` enforces visual proof:

1. **Tier 1 (Native / MCP Browser)**: Uses the active harness's built-in browser tool or MCP server (Chrome DevTools MCP, Playwright MCP, etc.).
2. **Tier 2 (Scripted Headless Browser)**: Falls back to the project's E2E runner or the bundled `skills/sdlc-verify/scripts/capture-screenshots.mjs` (captures multi-viewport PNGs + console/network error diagnostics).
3. **Tier 3 (Hard Block)**: If neither tier can run, `sdlc-verify` marks verification `BLOCKED` and reports the exact blocker — it **never** silently skips UI verification.

---

## Installation

### Option 1: Install via `skills` CLI (Recommended)

```bash
npx skills add logicandlenses/sdlc-skills
```

To install a single skill (each skill folder is self-contained):

```bash
npx skills add logicandlenses/sdlc-skills --skill sdlc-verify
```

### Option 2: Local Clone + Symlink (Global Across Sessions)

```bash
git clone https://github.com/logicandlenses/sdlc-skills.git
for skill in sdlc-skills/skills/sdlc-*; do
  ln -sfn "$(pwd)/$skill" "$HOME/.agents/skills/$(basename "$skill")"
done
```

For Claude Code (`~/.claude/skills`) or Codex (`~/.codex/skills`), symlink the same `sdlc-*` folders into those directories if your harness doesn't already read `~/.agents/skills/`.

---

## Wiring into `AGENTS.md` (Default Instructions)

To make any agent automatically follow this SDLC workflow for features, changes, and bug fixes, copy the snippet from [`AGENTS.snippet.md`](AGENTS.snippet.md) into your repository's `AGENTS.md` (or your global `AGENTS.md` / `CLAUDE.md` / `GEMINI.md`).

---

## Artifact Storage

All work-item artifacts live under `.sdlc/<YYYY-MM-DD>-<slug>/` inside the target repository and are **gitignored by default** so commit history stays clean while full specs, plans, and screenshots remain resumable across sessions, models, and agents.

## License

MIT
