---
name: sdlc-retro
description: >-
  Records work-item telemetry to `.sdlc/history.jsonl` and analyzes completed
  SDLC runs via `factory-metrics.mjs` to propose concrete upgrades to
  `AGENTS.md`, `.sdlc/project.json`, lint rules, or test fixtures so recurring
  defects are eliminated permanently. Use periodically or after a batch of
  shipped/failed work items.
---

# SDLC Factory Retrospective & Self-Improvement

Close the feedback loop on your Agentic Software Factory: measure where work loops or fails, identify systemic root causes, and harden the repository so the same defect class never recurs.

## Inputs

- `.sdlc/history.jsonl` (appended at the end of completed/aborted work items).
- Recent `.sdlc/<work-id>/` artifacts (when still present locally).
- [references/retro-template.md](references/retro-template.md).

## Procedure

1. **Record Latest Run (if not already recorded)**:
   ```bash
   node <path-to-sdlc-retro>/scripts/factory-metrics.mjs record \
     --repo . \
     --work-dir ".sdlc/<work-id>" \
     --outcome shipped
   ```
2. **Compute Aggregate Metrics**:
   ```bash
   node <path-to-sdlc-retro>/scripts/factory-metrics.mjs summary --repo . --last 20
   ```
   Inspect:
   - Shipped rate & first-pass verification rate (`loop_count === 0`).
   - Average fix loops by `work_type` and `risk_tier`.
   - Which gate caught the most defects (`verify` vs. `security` vs. `review`).
3. **Identify Systemic Patterns**:
   - Look for recurring failure modes across runs (e.g., agents repeatedly missing a repo convention, failing auth setup during UI screenshots, missing ownership checks in a backend folder, or hitting flaky tests).
4. **Propose Concrete Hardening Actions**:
   - Translate each recurring pattern into a durable fix:
     - Add a rule to `AGENTS.md` (concise, actionable).
     - Tighten `riskPolicy.highRiskGlobs` or `ui.auth` in `.sdlc/project.json`.
     - Add a lint rule, type check, or shared test fixture.
   - **Pause for user approval** before modifying `AGENTS.md`, `.sdlc/project.json`, or repo tooling.
5. **Write Retro Summary**:
   - Output using [references/retro-template.md](references/retro-template.md) (save to `.sdlc/retro-YYYY-MM-DD.md` if desired).

## Exit Criteria

- Metrics summary is computed from `.sdlc/history.jsonl`.
- Concrete, evidence-backed improvement proposals are presented to the user.
