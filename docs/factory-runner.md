# Harness-Agnostic Factory Runner Guide

`skills/sdlc-intake/scripts/factory-runner.mjs` lets you run multiple SDLC work items in parallel across isolated `git worktree` sandboxes using **any** agent CLI (Claude Code, Codex, Antigravity, or a custom wrapper).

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
   `factory-runner.mjs` resolves `GH_TOKEN` per subprocess in memory via `gh auth token --user <account>` without mutating your active `gh` account.

---

## 2. Dry-Run Preview

Preview worktree provisioning, port assignment, and exact CLI commands without invoking any LLM:

```bash
node skills/sdlc-intake/scripts/factory-runner.mjs \
  --repo /path/to/repo \
  --concurrency 2 \
  --harness claude \
  --dry-run
```

---

## 3. Running Against Different Harnesses

```bash
# Claude Code
node skills/sdlc-intake/scripts/factory-runner.mjs --repo . --concurrency 2 --harness claude

# Codex CLI
node skills/sdlc-intake/scripts/factory-runner.mjs --repo . --concurrency 2 --harness codex

# Antigravity CLI
node skills/sdlc-intake/scripts/factory-runner.mjs --repo . --concurrency 2 --harness antigravity

# Custom command template (placeholders: {prompt}, {cwd}, {work_id}, {port})
node skills/sdlc-intake/scripts/factory-runner.mjs \
  --repo . \
  --concurrency 3 \
  --agent-cmd 'my-agent-cli --prompt "{prompt}" --dir "{cwd}"'
```

Add `--sync-github` to pull open labeled GitHub Issues into `.sdlc/queue.json` before spawning workers.

---

## 4. Cleaning Up Finished Worktrees

```bash
node skills/sdlc-intake/scripts/worktree-manager.mjs list --repo .
node skills/sdlc-intake/scripts/worktree-manager.mjs cleanup --repo . --work-id 2026-12-12-my-item --delete-branch
```
