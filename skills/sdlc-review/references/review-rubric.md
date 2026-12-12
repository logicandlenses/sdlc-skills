# Code Review Rubric & Template

## Review Dimensions

1. **Spec & Scope**: Matches `01-spec.md`; no silent scope expansion or unapproved breaking changes.
2. **Correctness & Edge Cases**: Boundary conditions, error paths, concurrency/ordering, cleanup/disposal.
3. **Tests & Verification**: Meaningful assertions; bug fixes have regression tests; `04-verification.md` is `PASS` with UI screenshots if UI files changed.
4. **Performance**: No obvious N+1 queries, unbounded loops/fetches, or heavy re-renders.
5. **Accessibility** *(UI)*: Interactive elements are keyboard-accessible, labeled, and semantically structured.
6. **Code Hygiene**: No stray `console.log`/`print`, dead code, secrets, or `.sdlc/` files staged for commit.

---

## Report Template (`05-review.md`)

```markdown
# Code Review: <Title>

- **Work ID**: `<work-id>`
- **Disposition**: `Approved` | `Changes Requested`
- **Review Mode**: `Fresh-Context Subagent` | `Structured Self-Review`

## Checklist
| Dimension | Status | Notes |
| :--- | :--- | :--- |
| Spec & Scope | PASS/FAIL | ... |
| Correctness & Edge Cases | PASS/FAIL | ... |
| Tests & Verification Evidence | PASS/FAIL | ... |
| Performance | PASS/FAIL/N/A | ... |
| Accessibility | PASS/FAIL/N/A | ... |
| Code Hygiene | PASS/FAIL | ... |

## Blocking Findings (`Must Fix`)
- *(None, or list with `file:line` and concrete fix)*

## Non-Blocking Suggestions
- *(Optional)*
```
