---
name: sdlc-implement
description: >-
  Runs SDLC Phase 3 (Implementation): executes the approved `.sdlc/<work-id>/02-plan.md`
  incrementally, enforces failing-test-first for bug fixes, writes automated
  tests, and records changes in `.sdlc/<work-id>/03-implementation.md`. Use
  after `sdlc-plan` is approved or when looping back from `sdlc-verify`,
  `sdlc-security`, or `sdlc-review`.
---

# SDLC Phase 3: Implementation

Execute the approved plan cleanly, incrementally, and with minimal blast radius, leaving the codebase ready for thorough functional and visual verification.

## Inputs

- `.sdlc/<work-id>/02-plan.md` (approved).
- `.sdlc/<work-id>/01-spec.md` and (if bug) `01b-triage.md`.
- If looping back from a later phase: `04-verification.md`, `04b-security.md`, or `05-review.md` containing the findings to fix.

## Procedure

1. **Bug-Fix First Rule (`work_type == "bug"`)**:
   - Before modifying production code, add or run a failing automated test (or scripted reproduction check) that proves the bug fails today.
   - Confirm the test fails for the exact reason identified in `01b-triage.md`.
2. **Execute Plan Incrementally**:
   - Follow the ordered tasks in `02-plan.md`.
   - Match existing codebase conventions (naming, formatting, error handling, typing, component patterns).
   - Keep changes tightly scoped to the spec — avoid unrelated refactors or drive-by edits.
   - If you discover a blocker or need to deviate significantly from the approved architecture, **stop and notify the user** before making unapproved structural changes. Minor implementation adjustments should be logged in `03-implementation.md`.
3. **Write & Run Focused Tests**:
   - Add or update unit and integration tests covering every new behavior and edge case in `01-spec.md`.
   - Run targeted tests as you implement so regressions are caught immediately.
4. **Check UI Impact Flag**:
   - Inspect `git diff --name-only`. If any frontend, UI component, stylesheet, template, or client route file was added or modified, ensure `ui_impacted` is set to `true` in `.sdlc/<work-id>/state.json`.
5. **Write/Update `.sdlc/<work-id>/03-implementation.md`**:
   - Use [references/implementation-template.md](references/implementation-template.md).
   - If this is a fix loop iteration, append a section recording which verification/security/review findings were addressed and how.
6. **Hand Off Immediately to `sdlc-verify`**:
   - Do not claim the work is "done" or "working" after editing code — proceed directly to `sdlc-verify` to prove it.

## Exit Criteria

- All tasks in `02-plan.md` (or all blocking findings from the latest loop) are implemented.
- Relevant automated tests exist and pass locally.
- `.sdlc/<work-id>/03-implementation.md` is updated.
- Ready to enter `sdlc-verify`.
