# Bug Triage: <Title>

- **Work ID**: `<work-id>`
- **Severity**: `Critical` | `High` | `Medium` | `Low`
- **Security Impact**: `yes` | `no`
- **UI Impacted**: `true` | `false`

## 1. Observed vs. Expected Behavior
- **Expected**: ...
- **Actual**: ...
- **Environment / Versions**: ...

## 2. Reproduction Steps
1. ...
2. ...
3. **Observed failure / log / screenshot**: `...`

## 3. Root-Cause Analysis
- **Location**: `path/to/file.ext` (lines X–Y, symbol `...`)
- **Mechanism**: Exact explanation of why the failure occurs.
- **Introduced by** *(if known)*: commit / PR / long-standing.

## 4. Blast Radius & Related Code
- Other affected callers / flows: ...
- Persisted data impact: `none` | `details...`

## 5. Recommended Fix Direction
High-level fix approach and the exact failing regression test to write first in `sdlc-implement`.
