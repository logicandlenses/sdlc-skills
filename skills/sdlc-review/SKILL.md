---
name: sdlc-review
description: >-
  Runs SDLC Phase 5 (Adversarial Code Review & Hardening): audits the full git
  diff against `01-spec.md`, `02-plan.md`, `04-verification.md`, and
  `04b-security.md` for correctness, edge cases, accessibility, performance,
  and maintainability, writing `.sdlc/<work-id>/05-review.md`. Use after
  verification and security pass, before shipping.
---

# SDLC Phase 5: Adversarial Code Review

Act as an independent, skeptical senior engineer reviewing the diff for the first time. Catch subtle bugs, missing edge cases, maintainability issues, and spec drift before a human reviewer ever sees the PR.

## Inputs

- Full `git diff` (against the base branch) and `git status`.
- `.sdlc/<work-id>/01-spec.md`, `02-plan.md`, `04-verification.md`, and (if run) `04b-security.md`.
- [references/review-rubric.md](references/review-rubric.md).

## Procedure

1. **Prefer Fresh-Context Review When Supported**:
   - If the active agent harness supports delegating a read-only subagent with fresh context, you may delegate the diff review to it using [references/review-rubric.md](references/review-rubric.md).
   - Otherwise, perform the structured self-review directly in the current session by inspecting the raw `git diff` line by line (never rely on memory of what you think you wrote).
2. **Audit Against the Review Rubric**:
   - **Spec Fidelity**: Every Acceptance Criterion in `01-spec.md` is satisfied; no unrequested scope creep.
   - **Correctness & Edge Cases**: Null/empty/boundary values, race conditions, async error handling, partial failures, idempotency.
   - **Test Quality**: Tests assert real behavior (not mocks of the thing under test); bug fixes include a regression test.
   - **Verification Integrity**: Confirm `04-verification.md` is `PASS` and — if UI files appear in `git diff` — confirm screenshots exist in `evidence/` and were inspected.
   - **Accessibility & UX** *(if UI touched)*: Semantic HTML/roles, keyboard focus, labels, contrast, loading/error feedback.
   - **Maintainability & Cleanliness**: No leftover debug logs, dead code, commented-out blocks, hardcoded local URLs, or unnecessary dependencies.
3. **Classify Review Findings**:
   - **Blocking (`Must Fix`)**: Correctness bugs, broken edge cases, missing tests, accessibility blockers, unverified UI changes, or spec violations.
   - **Non-Blocking (`Suggestion`)**: Style or optional polish that doesn't block shipping.
4. **Write `.sdlc/<work-id>/05-review.md`**:
   - Set disposition to `Approved` (zero `Must Fix` items) or `Changes Requested`.
   - If `Changes Requested`, loop back to `sdlc-implement` → `sdlc-verify` → `sdlc-review`.

## Exit Criteria

- `.sdlc/<work-id>/05-review.md` is complete with disposition `Approved`.
- Ready to present Gate 3 summary to the user and proceed to `sdlc-ship`.
