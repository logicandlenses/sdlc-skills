---
name: sdlc-ship
description: >-
  Runs SDLC Phase 6 (Ship & Handoff): verifies git hygiene, confirms `.sdlc/`
  is excluded from commits, prepares a complete PR title/description with
  verification evidence and UI screenshot references, and writes
  `.sdlc/<work-id>/06-ship.md`. Always pauses for explicit user confirmation
  before pushing branches, creating PRs, or merging.
---

# SDLC Phase 6: Ship & Handoff

Package verified, reviewed work cleanly for human review and merge — with zero surprises and full evidence attached.

## Inputs

- `.sdlc/<work-id>/01-spec.md`, `02-plan.md`, `03-implementation.md`, `04-verification.md`, `04b-security.md` (if run), `05-review.md`, and `evidence/*`.

## Safety Rules

- **Never** push to a remote, open a PR, merge, or force-push without **explicit user confirmation** at Gate 3.
- **Never** commit `.sdlc/` scratch artifacts unless the user explicitly asks to commit them.
- **Never** bypass git hooks (`--no-verify`) or force-push `main`/`master`.

## Procedure

1. **Pre-Ship Hygiene & Merge-Queue Re-Verify Check**:
   - Confirm `04-verification.md` is `PASS` and `05-review.md` is `Approved`.
   - If working in a parallel worktree or a branch behind the base branch:
     - Fetch latest base branch (`git fetch origin <base>`) and rebase cleanly (`git rebase origin/<base>`).
     - Re-run `build`, `typecheck`, and `test` from `.sdlc/project.json` (and re-run `sdlc-verify` visual checks if any UI files had rebase conflicts).
   - Run `validate-gate.mjs --work-dir .sdlc/<work-id> --phase ship --repo .`.
   - Run `git status` and `git diff --stat`:
     - Verify no unintended files, secrets, `.env` files, or ephemeral `.sdlc/<work-id>/` artifacts are staged.
     - Verify you are on an appropriate feature/fix branch (not committing directly to `main`/`master` unless that is the user's explicit workflow).
   - For multi-account GitHub machines, use per-process `GH_TOKEN` (`gh auth token --user <github.account>`) when creating PRs — never call `gh auth switch` globally.
2. **Draft PR & Handoff Package**:
   - Write `.sdlc/<work-id>/06-ship.md` using [references/pr-template.md](references/pr-template.md), including:
     - Clear PR title and summary (problem, solution, key changes).
     - Link/reference to Acceptance Criteria verified.
     - Exact test/build verification results from `04-verification.md`.
     - List of UI evidence screenshots in `.sdlc/<work-id>/evidence/` (ready for the user to attach to the PR description).
     - Migration, env var, feature-flag, and rollback notes.
3. **Human Gate 3 (Confirm External Actions)**:
   - Present the prepared commit/PR summary and ask the user whether they want you to:
     - Commit locally only,
     - Push branch & open PR (using `gh` CLI or repo tooling if available), or
     - Leave changes unstaged/staged for manual handling.
4. **Execute Confirmed Action**:
   - Perform only what the user confirmed, record commit SHA / PR URL in `06-ship.md`, and update `state.json` (`gates.ship_confirmed = true`, `completed_phases`).

## Exit Criteria

- `.sdlc/<work-id>/06-ship.md` is written.
- Git working tree is clean of unintended files.
- Confirmed handoff action is completed (and ready for `sdlc-release` post-merge if applicable).
