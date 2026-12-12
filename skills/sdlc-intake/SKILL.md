---
name: sdlc-intake
description: >-
  Pulls ready work items from GitHub Issues (with multi-account GH_TOKEN
  isolation) or `.sdlc/queue.json`, scores readiness, and provisions isolated
  git worktrees with unique dev-server ports via `worktree-manager.mjs`. Use
  when starting parallel factory runs or pulling the next queued task.
---

# SDLC Queue Intake & Worktree Isolation

Turn queued tickets (GitHub Issues or `.sdlc/queue.json`) into isolated, collision-free `git worktree` sandboxes ready for parallel SDLC execution.

## Inputs

- Target repository root (with `.sdlc/project.json` recommended).
- Either GitHub Issues (`github.account`, `github.repo`, `github.intakeLabel` in `.sdlc/project.json`) or local `.sdlc/queue.json`.
- [references/queue-schema.md](references/queue-schema.md).

## Multi-Account GitHub Safety Rule

- **Never** run `gh auth switch` during intake or parallel execution (it mutates global `~/.config/gh/hosts.yml` and causes race conditions across concurrent workers).
- `scripts/worktree-manager.mjs` automatically resolves `github.account` from `.sdlc/project.json` (or infers the owner from `origin` remote) and injects `GH_TOKEN` in memory per subprocess via `gh auth token --user <account>` (or uses existing `GH_TOKEN` in CI).

## Procedure

1. **Sync or Read Queue**:
   - To pull open labeled GitHub Issues into `.sdlc/queue.json`:
     ```bash
     node <path-to-sdlc-intake>/scripts/worktree-manager.mjs sync-github --repo .
     ```
   - Or read `.sdlc/queue.json` directly for locally queued tasks.
2. **Score Readiness**:
   - For each `queued` item, check whether it has enough context to start:
     - Clear problem statement or user outcome.
     - Work type (`feature`, `change`, or `bug`) — for bugs, reproducible symptoms or error context.
   - If critically ambiguous, mark status `"needs_clarification"` in `.sdlc/queue.json` and draft clarifying questions rather than guessing.
3. **Provision an Isolated Worktree**:
   ```bash
   node <path-to-sdlc-intake>/scripts/worktree-manager.mjs create \
     --repo . \
     --work-id "2026-12-12-short-slug" \
     --work-type feature \
     --title "Short summary"
   ```
   - Creates `.sdlc-worktrees/<work-id>` on branch `sdlc/<work-id>`.
   - Assigns an isolated dev-server port (`basePort + offset`) so parallel dev servers never collide.
   - Initializes `.sdlc/<work-id>/state.json` inside the worktree.
4. **Ensure `.sdlc-worktrees/` Is Gitignored**:
   - Confirm `.gitignore` ignores `.sdlc-worktrees/` so sibling worktrees are never accidentally staged.
5. **Hand Off to `sdlc-workflow` (or `factory-runner.mjs`)**:
   - Run the SDLC pipeline inside the newly created worktree directory.
6. **Clean Up After Merge/Abort**:
   ```bash
   node <path-to-sdlc-intake>/scripts/worktree-manager.mjs cleanup \
     --repo . \
     --work-id "2026-12-12-short-slug"
   ```

## Exit Criteria

- Work item has an isolated worktree, dedicated branch (`sdlc/<work-id>`), assigned port, and initialized `.sdlc/<work-id>/state.json`.
- Queue status is updated to `"in_progress"` (or `"needs_clarification"` if blocked).
