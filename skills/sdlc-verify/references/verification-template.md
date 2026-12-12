# Verification Report: <Title>

- **Work ID**: `<work-id>`
- **Overall Status**: `PASS` | `FAIL` | `BLOCKED`
- **UI Impacted**: `true` | `false`
- **Browser Verification Tier Used**: `Tier 1 (Native/MCP)` | `Tier 2 (Playwright CLI)` | `Tier 3 (Blocked)` | `N/A`

## 1. Automated Checks
| Check | Command | Exit Code | Result |
| :--- | :--- | :--- | :--- |
| Build | `<cmd>` | `0` | PASS |
| Typecheck | `<cmd>` | `0` | PASS |
| Lint | `<cmd>` | `0` | PASS |
| Tests | `<cmd>` | `0` | PASS |

## 2. Acceptance Criteria Verification
| AC | How Verified | Observed Result | Status |
| :--- | :--- | :--- | :--- |
| AC-1 | ... | ... | PASS |

## 3. UI Visual Verification & Screenshots *(required when UI Impacted = true)*
| # | Route / State | Viewport | Evidence File | Console / Network Errors | Visual Inspection Notes | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `/path` (default) | `1440x900` | `evidence/01-desktop-default.png` | `0 console, 0 failed reqs` | Layout clean, no overflow, matches spec | PASS |

## 4. Defects or Blockers
- `None` *(or list exact failures/blockers requiring fix loop or user intervention)*
