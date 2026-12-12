# Implementation Plan: <Title>

- **Work ID**: `<work-id>`
- **Spec**: `01-spec.md`
- **UI Impacted**: `true` | `false`

## 1. Architecture & Approach
Brief summary of the design, key conventions matched, and any trade-offs considered.

## 2. Impacted Files
| Action | Path | Purpose |
| :--- | :--- | :--- |
| Modify | `path/to/file` | ... |
| Create | `path/to/new-file` | ... |

## 3. Ordered Implementation Tasks
1. [ ] *(For bugs: write failing regression test reproducing `01b-triage.md`)*
2. [ ] ...
3. [ ] ...

## 4. Risks, Migrations & Rollback Notes
- Risks & mitigations: ...
- Data/schema/config migrations: `none` | `details...`
- Rollback strategy: ...

## 5. Verification Matrix
### Automated Commands
- Build: `<command>`
- Typecheck: `<command>`
- Lint: `<command>`
- Tests: `<command>`

### Acceptance Criteria Mapping
| AC | Verification Method | Expected Result |
| :--- | :--- | :--- |
| AC-1 | Unit test + runtime check | ... |

### UI Screenshot Matrix *(required when UI Impacted = true)*
| # | Route / Screen | State / Interaction | Viewport | Evidence File |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `/path` | Default rendered state | `1440x900` | `evidence/01-desktop-default.png` |
| 2 | `/path` | After user action | `1440x900` | `evidence/02-desktop-after-action.png` |
| 3 | `/path` | Mobile layout | `375x812` | `evidence/03-mobile.png` |
