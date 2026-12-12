---
name: sdlc-plan
description: >-
  Runs SDLC Phase 2 (Architecture & Implementation Planning): explores the
  codebase, evaluates trade-offs, breaks work into file-level tasks, and defines
  the exact verification and UI screenshot matrix in `.sdlc/<work-id>/02-plan.md`.
  Use after discovery/triage is approved and before writing code.
---

# SDLC Phase 2: Architecture & Implementation Plan

Design the cleanest, lowest-risk solution that satisfies `01-spec.md`, and define *before coding* exactly how every acceptance criterion will be verified.

## Inputs

- `.sdlc/<work-id>/01-spec.md` (required).
- `.sdlc/<work-id>/01b-triage.md` (if bug).
- `.sdlc/<work-id>/state.json`.

## Procedure

1. **Explore the Codebase**:
   - Read `.sdlc/project.json` first if present (created by `sdlc-onboard`) for exact build, typecheck, lint, test, dev-server, viewport, and high-risk path rules.
   - Locate existing patterns, conventions, shared utilities, data models, API routes, UI components, and test setups relevant to the spec.
   - If `.sdlc/project.json` is absent, discover build/lint/typecheck/test/dev-server commands from `package.json`, `Makefile`, `pyproject.toml`, `Cargo.toml`, `go.mod`, etc.
   - Check whether any planned file paths match `riskPolicy.highRiskGlobs` in `.sdlc/project.json`; if so, ensure `security` is included in `state.json`'s `track`.
2. **Design & Trade-offs**:
   - Choose the simplest architecture consistent with existing repo patterns.
   - If there is a meaningful architectural trade-off (e.g., schema change, new dependency, breaking API change), document the options and rationale.
   - Identify risks (migrations, backward compatibility, performance, security boundaries) and mitigations.
3. **Break Down Tasks**:
   - List ordered, concrete tasks with exact target file paths (new, modified, deleted).
   - For bugs: the first implementation task **must** be writing a failing automated test (or reproducible check) that captures the bug from `01b-triage.md`.
4. **Define the Verification Matrix**:
   - Map every Acceptance Criterion (`AC-1`, `AC-2`, ...) to specific verification methods:
     - Automated tests (unit / integration / E2E).
     - Exact CLI commands for build, typecheck, lint, and tests.
     - Runtime checks (live API/CLI/app flows).
   - **If `ui_impacted` is `true` (or any UI files are in the task list)**:
     - Upgrade `ui_impacted` to `true` in `state.json`.
     - Enumerate the exact **UI Screenshot Matrix**: URLs/routes, user states (default, active/mutated, empty/error), and viewports (e.g., `1440x900` desktop, `375x812` mobile) that `sdlc-verify` must capture and inspect.
5. **Write `.sdlc/<work-id>/02-plan.md`**:
   - Use [references/plan-template.md](references/plan-template.md).
6. **Human Gate 2**:
   - Present a concise summary of the plan (approach, affected files, risks, verification/screenshot matrix) and stop for user approval before entering `sdlc-implement`.

## Exit Criteria

- `.sdlc/<work-id>/02-plan.md` includes file-level tasks, automated test plan, and Verification Matrix (including UI Screenshot Matrix if UI is impacted).
- User has approved the plan (`gates.plan_approved = true`).
