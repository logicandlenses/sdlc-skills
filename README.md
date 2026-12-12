# SDLC Skills (`sdlc-skills`)

A **model- and harness-agnostic** collection of 13 [Agent Skills](https://agentskills.io) and zero-dependency factory scripts that guide **features**, **changes/enhancements**, and **bug fixes** through a repeatable Software Development Life Cycle (SDLC) — from single-item runs up to a parallel **Agentic Software Factory** with isolated git worktrees, deterministic gate validation, risk-tiered autonomy, security auditing, mandatory **functional + UI screenshot verification**, and telemetry-driven retrospectives.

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

## Skill Catalog (13 Skills)

| Skill | Phase | Purpose | Output Artifact |
| :--- | :--- | :--- | :--- |
| **`sdlc-onboard`** | Setup (Once/Repo) | Detects stack, build/lint/test/dev commands, UI auth hooks, multi-account GitHub config, and high-risk paths | `.sdlc/project.json` *(committed)* |
| **`sdlc-intake`** | Queue & Worktrees | Pulls GitHub Issues (concurrency-safe per-process `GH_TOKEN`) or `.sdlc/queue.json`, provisions isolated git worktrees + ports | `.sdlc-worktrees/<work-id>/` |
| **`sdlc-workflow`** | Orchestrator | Classifies work (`feature` / `change` / `bug`), manages state, routes phases, enforces deterministic gates (`validate-gate.mjs`) | `.sdlc/<work-id>/state.json` |
| **`sdlc-discover`** | 1. Discovery | Clarifies requirements, scope, non-goals, UI impact, and testable Acceptance Criteria | `01-spec.md` |
| **`sdlc-triage`** | 1b. Bug Triage | Reproduces bugs, isolates exact root cause in code, maps blast radius | `01b-triage.md` |
| **`sdlc-plan`** | 2. Planning | Surveys codebase, designs solution, breaks down file-level tasks & verification/screenshot matrix | `02-plan.md` |
| **`sdlc-implement`** | 3. Implementation | Executes plan incrementally, enforces failing-test-first for bugs, writes tests | `03-implementation.md` |
| **`sdlc-verify`** | 4. Verification | Runs build/lint/typecheck/tests, proves ACs live, enforces **3-tier UI screenshot + visual inspection gate** | `04-verification.md` + `evidence/*.png` |
| **`sdlc-security`** | 4b. Security | Audits auth, authorization/IDOR, OWASP injection/XSS, secrets/PII, and abuse limits | `04b-security.md` |
| **`sdlc-review`** | 5. Code Review | Adversarial diff review against spec, plan, verification, and security evidence | `05-review.md` |
| **`sdlc-ship`** | 6. Ship & Handoff | Verifies git hygiene, drafts PR description with evidence/screenshots; confirms before push/PR | `06-ship.md` |
| **`sdlc-release`** | 7. Release | Guides post-merge smoke checks, observability monitoring, and rollback readiness | `07-release.md` |
| **`sdlc-retro`** | 8. Retro & Telemetry | Records run KPIs to `.sdlc/history.jsonl` and proposes concrete `AGENTS.md` / test / lint upgrades (`factory-metrics.mjs`) | `.sdlc/history.jsonl` |

---

## Parallel Factory Mode & CI Gate

- **Phase-by-Phase Multi-Model Runner**: Run queued tasks concurrently across isolated `git worktree` sandboxes with independent builder/reviewer harnesses, automatic `validate-gate.mjs` checks, fix loops, and human gate pause/resume (`skills/sdlc-intake/scripts/factory-runner.mjs`).
- **Multi-Repo Control Plane**: Inspect active worktrees, approve/reject paused gates, and aggregate KPIs across all your repos (`skills/sdlc-intake/scripts/factory-status.mjs`).
- **PR Feedback Loop & Auto-Cleanup**: Watch open `sdlc/*` PRs for failing CI or human review comments, loop feedback back into `sdlc-implement`, and auto-record telemetry + clean up worktrees once merged (`skills/sdlc-intake/scripts/factory-watch.mjs`).
- **Ephemeral Backend Isolation Hooks**: Configure `worktree.setupCommand`, `teardownCommand`, `copyEnvFiles`, and `envTemplate` in `.sdlc/project.json` so parallel worktrees get isolated DBs/containers/ports automatically.
- **GitHub Actions CI Gate**: Copy [`templates/ci/sdlc-gate.yml`](templates/ci/sdlc-gate.yml) into `.github/workflows/sdlc-gate.yml` to enforce `.sdlc/project.json` checks and UI screenshot PR evidence in CI.

See [docs/factory-runner.md](docs/factory-runner.md) for full usage.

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

## Deterministic Gate Validation

To eliminate LLM self-grading, `skills/sdlc-workflow/scripts/validate-gate.mjs` programmatically enforces phase exit criteria (and can also run in CI):

```bash
node skills/sdlc-workflow/scripts/validate-gate.mjs \
  --work-dir ".sdlc/<work-id>" \
  --phase verify \
  --repo .
```

Checks include: AC coverage from `01-spec.md`, git-diff UI detection, non-empty PNG screenshots in `evidence/`, zero console/page/4xx-5xx errors & zero horizontal overflow in `.diagnostics.json`, security `PASS`, review `Approved`, and clean git staging (no ephemeral `.sdlc/` work files staged).

---

## Artifact Storage

- **Repo Profile**: `.sdlc/project.json` is committed so every agent, model, and CI runner shares exact commands, UI auth config, and risk policies.
- **Work Items**: `.sdlc/<YYYY-MM-DD>-<slug>/` is gitignored (`.sdlc/*` + `!.sdlc/project.json`) so commit history stays clean while specs, plans, and screenshots remain resumable across sessions.

## License

MIT
