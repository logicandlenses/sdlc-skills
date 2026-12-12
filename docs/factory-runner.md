# Harness-Agnostic Factory Runner & Control Plane Guide

Run multiple SDLC work items in parallel across isolated `git worktree` sandboxes using **any** agent CLI (Claude Code, Codex, Antigravity, or custom commands), route builder vs. reviewer phases to different models, and monitor/approve gates across all your repos from one CLI.

---

## 1. Prerequisites

1. Onboard the target repo once with `sdlc-onboard` so `.sdlc/project.json` exists.
2. Add `.sdlc-worktrees/` to `.gitignore`.
3. For GitHub Issues intake on machines with multiple GitHub accounts, set `github.account` and `github.repo` in `.sdlc/project.json`:
   ```json
   "github": {
     "account": "logicandlenses",
     "repo": "logicandlenses/my-repo",
     "intakeLabel": "sdlc:ready"
   }
   ```
   `worktree-manager.mjs` and `factory-runner.mjs` resolve `GH_TOKEN` per subprocess in memory via `gh auth token --user <account>` without mutating your active `gh` account.

---

## 2. Phase-by-Phase Multi-Model Mode (Recommended for Factory Runs)

Route `discover`, `plan`, `implement`, `verify`, and `ship` to a builder harness, while routing `security` and `review` to a fresh-context reviewer harness (automatically satisfying `riskPolicy.requireIndependentReview: true`):

```bash
node skills/sdlc-intake/scripts/factory-runner.mjs \
  --repo /path/to/repo \
  --concurrency 2 \
  --mode phased \
  --builder-harness claude \
  --reviewer-harness codex
```

Between phases, `factory-runner.mjs`:
- Runs `validate-gate.mjs` deterministically.
- Loops back to `implement` → `verify` automatically on gate failures (up to `max_loops`).
- Pauses cleanly with `status: "awaiting_approval"` at human Gates 1 (`discover`), 2 (`plan`), and 3 (`ship`) unless `riskPolicy.autoApproveLowRiskGates: true` for a `low`-risk item.

---

## 3. Multi-Repo Control Plane (`factory-status.mjs`)

Monitor active worktrees, pending human gates, and aggregate KPIs across all repos:

```bash
# Scan all repos under ~/Development/GitHub (up to depth 2)
node skills/sdlc-intake/scripts/factory-status.mjs status --scan-dir ~/Development/GitHub

# Approve a paused gate and get the exact --resume command
node skills/sdlc-intake/scripts/factory-status.mjs approve \
  --repo /path/to/repo \
  --work-id 2026-12-12-my-item \
  --gate plan

# Resume the approved worktree
node skills/sdlc-intake/scripts/factory-runner.mjs \
  --repo /path/to/repo \
  --resume \
  --work-id 2026-12-12-my-item \
  --builder-harness claude \
  --reviewer-harness codex

# Roll up factory KPIs across all repos
node skills/sdlc-intake/scripts/factory-status.mjs metrics --scan-dir ~/Development/GitHub
```

---

## 4. PR Feedback Loop & Auto-Cleanup (`factory-watch.mjs`)

Poll open `sdlc/*` PRs (using per-process `GH_TOKEN`), automatically feed failing CI or `CHANGES_REQUESTED` reviews back into `sdlc-implement`, and record telemetry + clean up worktrees once merged:

```bash
node skills/sdlc-intake/scripts/factory-watch.mjs check \
  --repo /path/to/repo \
  --auto-cleanup \
  --auto-resume \
  --builder-harness claude \
  --reviewer-harness codex
```

---

## 5. Ephemeral Backend Isolation Hooks (`.sdlc/project.json`)

When parallel worktrees modify schemas or databases, configure the `worktree` block in `.sdlc/project.json` so `worktree-manager.mjs create` provisions an isolated backend and `cleanup` tears it down automatically. Available placeholders: `{work_id}`, `{work_slug}`, `{port}`, `{backend_port}`, `{worktree_path}`, `{repo_root}` (also exported as `SDLC_*` env vars and saved to `.sdlc/<work-id>/worktree.env`).

### Example: Docker Compose / Postgres per Worktree
```json
"worktree": {
  "copyEnvFiles": [".env.local"],
  "envTemplate": {
    "COMPOSE_PROJECT_NAME": "sdlc_{work_slug}",
    "DATABASE_URL": "postgres://postgres:postgres@localhost:{backend_port}/sdlc_{work_slug}"
  },
  "setupCommand": "docker compose -p sdlc_{work_slug} up -d db && npm run db:migrate",
  "teardownCommand": "docker compose -p sdlc_{work_slug} down -v"
}
```

### Example: Ephemeral SQLite / Local DB File
```json
"worktree": {
  "envTemplate": { "DATABASE_URL": "file:./.sdlc/{work_id}/dev.sqlite" },
  "setupCommand": "npm run db:push && npm run db:seed",
  "teardownCommand": null
}
```

Pass `--skip-hooks` to `worktree-manager.mjs create` or `cleanup` to bypass hooks when debugging.

---

## 6. GitHub Actions CI Merge Gate

Copy [`templates/ci/sdlc-gate.yml`](../templates/ci/sdlc-gate.yml) into `.github/workflows/sdlc-gate.yml` in any onboarded repository to enforce `.sdlc/project.json` commands (`lint`, `typecheck`, `test`, `build`), block accidentally committed `.sdlc/` work folders, and require screenshot evidence in PR descriptions whenever UI files change.
