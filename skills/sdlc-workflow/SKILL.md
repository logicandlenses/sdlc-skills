---
name: sdlc-workflow
description: >-
  Orchestrates features, changes/enhancements, and bug fixes end-to-end through
  a standardized, model- and harness-agnostic SDLC pipeline using file-backed
  handoffs under `.sdlc/<work-id>/`. Use whenever the user asks to build a
  feature, make a non-trivial change, fix a bug with full rigor, or resume an
  existing `.sdlc/` work item.
---

# SDLC Workflow Orchestrator

Walk every feature request, change, or bug fix through a disciplined, repeatable Software Development Life Cycle with file-backed artifacts, explicit human approval gates, and mandatory functional + visual verification.

## Core Rules

1. **Harness- & Model-Agnostic**: Never assume a specific agent harness or vendor tool. Rely on standard capabilities: reading/writing files, running shell commands, and browser automation (with fallback) when UI is involved.
2. **File-Backed State**: All phase artifacts live in `.sdlc/<work-id>/` inside the target repository. Never rely solely on conversation memory across phases.
3. **Keep Git Clean**: Before creating `.sdlc/<work-id>/`, check `.gitignore` at the repo root. Ensure ephemeral work folders are ignored while allowing `.sdlc/project.json` to be committed:
   ```gitignore
   .sdlc/*
   !.sdlc/project.json
   ```
4. **Use Repo Profile (`.sdlc/project.json`)**: If `.sdlc/project.json` exists, read it for build/test/dev commands, UI auth config, and high-risk path globs. If missing on a new repo, suggest running `sdlc-onboard` once.
5. **Enforce Deterministic Gates**: After completing `discover`, `plan`, `verify`, `security`, `review`, or `ship`, run [scripts/validate-gate.mjs](scripts/validate-gate.mjs) to programmatically confirm exit criteria before advancing:
   ```bash
   node <path-to-sdlc-workflow>/scripts/validate-gate.mjs \
     --work-dir ".sdlc/<work-id>" \
     --phase <phase> \
     --repo .
   ```
6. **Respect Gate Cadence**:
   - **Pause & wait for explicit user approval** after **Discovery** (`01-spec.md`) and after **Planning** (`02-plan.md`).
   - **Run autonomously** through **Implement → Verify → Security → Review**, automatically looping back to `sdlc-implement` whenever `sdlc-verify`, `sdlc-security`, or `sdlc-review` reports blocking issues (cap automatic fix loops at 3 iterations; if still failing, stop and escalate to the user with full diagnostics).
   - **Pause & wait for explicit user confirmation** before **Ship** pushes branches, opens PRs, or merges, and before any production action in **Release**.

## Procedure

### Step 1: Resume or Initialize Work Item

1. Check if `.sdlc/` already contains an active work item matching the user's request.
   - If resuming, read `.sdlc/<work-id>/state.json` and jump directly to `current_phase`.
2. If starting new work:
   - Classify `work_type`:
     - `feature` — New user-facing or system capability.
     - `change` — Modification, refactor, or enhancement to existing behavior.
     - `bug` — Defect, regression, crash, or incorrect behavior.
   - Create `<work-id>` using `YYYY-MM-DD-<short-kebab-slug>` (e.g., `2026-12-12-fix-checkout-tax`).
   - Create `.sdlc/<work-id>/evidence/` and write `.sdlc/<work-id>/state.json` following [references/state-schema.md](references/state-schema.md).

### Step 2: Route Through the Adaptive Track

Follow the track for the classified `work_type`:

| Work Type | Phase Sequence |
| :--- | :--- |
| **`feature`** | `sdlc-discover` → **[Gate 1]** → `sdlc-plan` → **[Gate 2]** → `sdlc-implement` → `sdlc-verify` → `sdlc-security` → `sdlc-review` → **[Gate 3]** → `sdlc-ship` → `sdlc-release` |
| **`change`** | `sdlc-discover` → **[Gate 1]** → `sdlc-plan` → **[Gate 2]** → `sdlc-implement` → `sdlc-verify` → `sdlc-security` *(if auth, data, input, or external boundaries touched)* → `sdlc-review` → **[Gate 3]** → `sdlc-ship` → `sdlc-release` *(optional)* |
| **`bug`** | `sdlc-triage` → `sdlc-discover` *(lightweight)* → **[Gate 1]** → `sdlc-plan` *(lightweight)* → **[Gate 2]** → `sdlc-implement` → `sdlc-verify` → `sdlc-security` *(if security-related)* → `sdlc-review` → **[Gate 3]** → `sdlc-ship` → `sdlc-release` *(optional)* |

### Step 3: Execute Each Phase & Update State

For each phase in the active track:

1. Read the corresponding `sdlc-<phase>` skill and follow its instructions completely.
2. Verify the phase's required output file exists in `.sdlc/<work-id>/` and meets its exit criteria.
3. Update `.sdlc/<work-id>/state.json` (`current_phase`, `completed_phases`, `ui_impacted`, `loop_count`, `updated_at`).
4. At **Gate 1** (after `sdlc-discover`) and **Gate 2** (after `sdlc-plan`):
   - Present a concise summary and link to the artifact.
   - Stop and wait for the user to approve or request revisions before proceeding.
5. During the autonomous loop (`sdlc-implement` → `sdlc-verify` → `sdlc-security` → `sdlc-review`):
   - If `sdlc-verify` fails or reports `BLOCKED` on UI screenshots:
     - If `BLOCKED` by missing environment/browser tooling or auth wall, stop immediately and report the blocker to the user.
     - If a functional or visual defect is found, increment `loop_count` in `state.json` and loop back to `sdlc-implement` to fix it, then re-run `sdlc-verify`.
   - If `sdlc-security` reports any `Critical` or `High` finding, loop back to `sdlc-implement` → `sdlc-verify` → `sdlc-security`.
   - If `sdlc-review` returns `Changes Requested`, loop back to `sdlc-implement` → `sdlc-verify` → `sdlc-review`.
6. At **Gate 3** (before `sdlc-ship`):
   - Summarize what was built, verified (including screenshot paths if UI was touched), audited, and reviewed.
   - Ask for confirmation before running `sdlc-ship` actions that push code or create a PR.

## Exit Criteria

- Every required phase in the track is recorded in `state.json` under `completed_phases`.
- `04-verification.md` has status `PASS` (with inspected screenshots in `evidence/` whenever `ui_impacted` is `true`).
- `05-review.md` has disposition `Approved`.
- User has confirmed `sdlc-ship` handoff (and `sdlc-release` if applicable).
