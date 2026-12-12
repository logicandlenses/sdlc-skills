---
name: sdlc-release
description: >-
  Runs SDLC Phase 7 (Post-Merge Deployment Verification, Monitoring & Rollback):
  guides staging/production smoke checks, post-deploy UI/API verification,
  observability monitoring, and explicit rollback readiness, writing
  `.sdlc/<work-id>/07-release.md`. Use after a PR is merged or deployed to
  verify production health.
---

# SDLC Phase 7: Release Verification & Rollback Readiness

Verify that the merged change behaves cleanly in staging/production, confirm observability signals stay healthy, and document an actionable rollback trigger and procedure.

## Inputs

- `.sdlc/<work-id>/06-ship.md` (PR / commit / rollout notes).
- `.sdlc/<work-id>/01-spec.md` and `04-verification.md`.
- Target environment details (staging/production URL, deploy pipeline, log/metrics source).

## Safety Rules

- **Never** trigger a production deploy, migration, feature-flag flip, or rollback without **explicit user confirmation**.
- Read-only checks (health endpoints, logs, metrics, read-only smoke verification) are preferred by default.

## Procedure

1. **Confirm Deployment State**:
   - Verify the target commit/PR is deployed to the target environment (staging or production).
   - Confirm any required migrations, environment variables, or config changes have been applied.
2. **Run Post-Deploy Smoke Checks**:
   - Verify critical health endpoints / API responses.
   - Verify key user flows from `01-spec.md` in the deployed environment (read-only or safe test account).
   - If UI was impacted and the environment is reachable, verify the deployed UI renders cleanly without console or network errors (capture post-deploy screenshot in `.sdlc/<work-id>/evidence/post-deploy-*.png` if accessible).
3. **Check Observability Signals**:
   - Check error rates, latency, crash reports, and recent application logs over an initial observation window (e.g., 15–30 minutes post-deploy).
   - Note any anomalies or regressions immediately.
4. **Document Rollback Trigger & Procedure**:
   - Record concrete rollback triggers (e.g., elevated 5xx rate, auth failures, broken checkout flow) and exact rollback steps (git revert, redeploy previous build, disable feature flag, or DB rollback caveat).
5. **Write `.sdlc/<work-id>/07-release.md` & Close Work Item**:
   - Use [references/release-template.md](references/release-template.md).
   - Update `.sdlc/<work-id>/state.json` (`completed_phases`, `status: "completed"`).

## Exit Criteria

- `.sdlc/<work-id>/07-release.md` documents deployment confirmation, smoke checks, monitoring check, and rollback procedure.
- Work item is marked `completed` in `state.json` (or `rolled_back` if a rollback was executed).
