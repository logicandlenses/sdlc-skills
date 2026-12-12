# Release Verification: <Title>

- **Work ID**: `<work-id>`
- **Environment**: `Staging` | `Production`
- **Deployed Commit / PR**: `<sha / link>`
- **Release Status**: `Healthy` | `Monitoring` | `Rolled Back`

## 1. Pre-Flight & Migrations
- [ ] Target commit deployed
- [ ] Migrations / env vars / feature flags configured as planned

## 2. Post-Deploy Smoke Checks
| Check | Target / Flow | Observed Result | Status |
| :--- | :--- | :--- | :--- |
| Health / API | ... | ... | PASS |
| Primary User Flow | ... | ... | PASS |
| UI Render *(if applicable)* | ... | ... | PASS |

## 3. Observability Window
- **Window Checked**: `<start> – <end>`
- **Error Rate / Logs**: Normal / Anomaly details
- **Latency / Performance**: Normal / Anomaly details

## 4. Rollback Plan
- **Rollback Triggers**: ...
- **Rollback Procedure**: ...
- **Data / Migration Caveats**: `None` | `details...`
