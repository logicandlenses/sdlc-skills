# Ship & PR Package: <Title>

- **Work ID**: `<work-id>`
- **Branch**: `<branch-name>`
- **Commit / PR**: `<pending user confirmation>`

---

## Proposed PR Title
`<type>(<scope>): <concise summary>`

## Proposed PR Description

### Summary
- What changed and why.

### Key Changes
- `path/to/file`: ...

### Verification Evidence
- Automated checks: Build ✅ | Typecheck ✅ | Lint ✅ | Tests ✅
- Acceptance Criteria: All verified (`04-verification.md`)
- Security Audit: `PASS` / `N/A` (`04b-security.md`)
- Code Review: `Approved` (`05-review.md`)

### UI Screenshots *(attach from `.sdlc/<work-id>/evidence/` if UI impacted)*
- `evidence/01-desktop-default.png` — Desktop default state
- `evidence/02-desktop-after-action.png` — Post-interaction state
- `evidence/03-mobile.png` — Mobile responsive check

### Rollout, Migrations & Rollback
- Migrations / env vars: `None` | `details...`
- Rollback plan: `Revert PR` | `details...`
