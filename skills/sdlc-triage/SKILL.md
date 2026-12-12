---
name: sdlc-triage
description: >-
  Runs dedicated bug reproduction and root-cause analysis, writing
  `.sdlc/<work-id>/01b-triage.md`. Use before planning or fixing any bug,
  regression, crash, or unexpected behavior so the root cause is proven rather
  than guessed.
---

# SDLC Triage: Bug Reproduction & Root-Cause Analysis

Prove the bug exists, isolate the exact root cause in code, and map the blast radius before designing a fix. Never patch symptoms without understanding the cause.

## Inputs

- Bug report, error message, stack trace, or user observation.
- `.sdlc/<work-id>/state.json` (create if invoked standalone with `work_type: "bug"`).

## Procedure

1. **Capture Exact Symptoms**:
   - Document expected behavior vs. actual behavior, environment/runtime details, and exact error messages or logs.
2. **Reproduce Reliably**:
   - Reproduce the issue locally via an existing test, a minimal reproduction script, CLI command, API call, or browser flow.
   - If the bug is visual/UI, capture a "before" screenshot in `.sdlc/<work-id>/evidence/00-bug-before.png` when possible.
   - If you cannot reproduce after reasonable investigation, document every attempt and ask the user for missing inputs/environment details before guessing a fix.
3. **Isolate Root Cause**:
   - Trace the execution path from entry point to failure.
   - Pinpoint the exact file(s), symbol(s), and line range(s) responsible, and explain *why* the bug happens (not just *where* it crashes).
   - Check `git log` / `git blame` if helpful to see whether this is a recent regression or a long-standing edge case.
4. **Assess Blast Radius & Risk**:
   - Identify other callers, screens, or data paths that share the same faulty logic.
   - Note whether any persisted data is corrupted or needs migration/cleanup.
   - Flag whether the bug has security implications (if yes, ensure `sdlc-security` is included in `state.json`).
5. **Write `.sdlc/<work-id>/01b-triage.md`**:
   - Use [references/triage-template.md](references/triage-template.md).
   - Update `state.json` (`completed_phases`, `ui_impacted`).

## Exit Criteria

- `.sdlc/<work-id>/01b-triage.md` documents a verified reproduction (or explicitly states why local repro is blocked).
- Root cause is cited with exact file paths and explanation.
- Ready to hand off to `sdlc-discover` (lightweight spec) and `sdlc-plan`.
