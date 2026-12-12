---
name: sdlc-verify
description: >-
  Runs SDLC Phase 4 (Verification & Evidence): executes build, typecheck, lint,
  and tests, verifies every acceptance criterion against the live running
  feature or fix, and enforces a mandatory 3-tier UI screenshot + visual
  inspection gate whenever UI is touched. Writes `.sdlc/<work-id>/04-verification.md`
  and saves visual proof under `.sdlc/<work-id>/evidence/`.
---

# SDLC Phase 4: Verification & Visual Evidence

Prove with concrete evidence — never assumptions — that the feature, change, or bug fix builds cleanly, passes all checks, satisfies every acceptance criterion, and renders correctly in the UI.

## Inputs

- `.sdlc/<work-id>/01-spec.md` (Acceptance Criteria).
- `.sdlc/<work-id>/02-plan.md` (Verification Matrix & UI Screenshot Matrix).
- `.sdlc/<work-id>/03-implementation.md` and `state.json`.

## Procedure

### Step 1: Automated Build, Static Analysis & Test Gate

Run every applicable check discovered in `02-plan.md` (or from project config):
- Build / compile
- Typecheck
- Lint / format check
- Unit, integration, and E2E test suites

Record the exact command, exit code, and summary output in `04-verification.md`. Any failure is a `FAIL` — do not proceed to `sdlc-security` or `sdlc-review` until fixed.

### Step 2: Functional / Runtime Acceptance Verification

Exercise the actual working feature or fix against **every** Acceptance Criterion (`AC-1`, `AC-2`, ...) in `01-spec.md`:
- For APIs/backends: start the server/service or run integration requests exercising happy paths, edge cases, and error responses.
- For CLIs/libraries: execute real commands/scripts with representative inputs and verify outputs and exit codes.
- For bug fixes: re-run the exact reproduction steps from `01b-triage.md` and confirm the bug no longer occurs.

### Step 3: Mandatory UI Screenshot Gate (When UI Is Impacted)

Check **both** `state.json` (`ui_impacted`) and `git diff --name-only` (any `.tsx`, `.jsx`, `.vue`, `.svelte`, `.html`, `.css`, `.scss`, `.dart`, `.swift`, template, or UI component files). If UI is impacted, read [references/visual-verification.md](references/visual-verification.md) and execute the **3-tier fallback**:

1. **Tier 1 — Native / MCP Browser Tool**: Use the active harness's browser automation capability (e.g., built-in browser tool, Chrome DevTools MCP, Playwright MCP) to start/open the running app, exercise each flow in the UI Screenshot Matrix, capture console/network errors, and save PNGs to `.sdlc/<work-id>/evidence/`.
2. **Tier 2 — Scripted Headless Browser Fallback**: If no native browser tool is available in the harness, use the project's Playwright/Cypress runner or run the bundled script [scripts/capture-screenshots.mjs](scripts/capture-screenshots.mjs) against the running dev server to capture screenshots and console/network diagnostics.
3. **Tier 3 — Hard Block (Never Silently Skip)**: If neither Tier 1 nor Tier 2 can run (e.g., missing browser binary, unmockable third-party auth/CAPTCHA wall, or broken local runtime), **STOP**, set `status: "blocked"` in `state.json`, record status `BLOCKED` in `04-verification.md` with the exact blocker and commands needed, and report to the user. **Never** mark UI verification `PASS` without captured and inspected screenshots.

### Step 4: Visual Inspection (Mandatory)

For **every** captured screenshot in `.sdlc/<work-id>/evidence/`:
1. Open/read the image file directly using your multimodal/file-reading capability.
2. Check against the Visual Inspection Rubric in [references/visual-verification.md](references/visual-verification.md):
   - Layout, spacing, alignment, text truncation, overlap, or horizontal overflow.
   - Expected content/state matches the Acceptance Criterion.
   - Responsive behavior across planned viewports (desktop + mobile if layout changed).
   - Zero unexpected console errors, uncaught exceptions, or `4xx`/`5xx` network errors.
3. If any visual or runtime defect is found, record it as `FAIL` in `04-verification.md` and loop back to `sdlc-implement`.

### Step 5: Write `.sdlc/<work-id>/04-verification.md` & Validate Gate

Use [references/verification-template.md](references/verification-template.md). Set overall status to `PASS`, `FAIL`, or `BLOCKED`.
Then run `sdlc-workflow`'s `scripts/validate-gate.mjs --work-dir .sdlc/<work-id> --phase verify --repo .` to confirm all Acceptance Criteria, UI screenshot files, and browser diagnostics pass deterministically.

## Exit Criteria

- All automated checks pass.
- Every Acceptance Criterion in `01-spec.md` is verified with evidence.
- If UI is impacted: every planned screenshot exists in `.sdlc/<work-id>/evidence/`, has been visually inspected, and shows zero defects or unexpected console/network errors.
- `.sdlc/<work-id>/04-verification.md` has status `PASS`.
