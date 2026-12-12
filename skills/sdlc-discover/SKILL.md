---
name: sdlc-discover
description: >-
  Runs SDLC Phase 1 (Intake & Discovery): clarifies requirements, scope,
  non-goals, edge cases, UI impact, and testable acceptance criteria, writing
  `.sdlc/<work-id>/01-spec.md`. Use at the start of any feature, change, or
  post-triage bug fix before planning or writing code.
---

# SDLC Phase 1: Discovery & Specification

Turn a raw feature request, change request, or triaged bug into a clear, unambiguous, testable specification before any design or implementation begins.

## Inputs

- The user's request.
- `.sdlc/<work-id>/state.json` (create it if invoked standalone).
- `.sdlc/<work-id>/01b-triage.md` (if `work_type` is `bug`).

## Procedure

1. **Gather Context Quickly**:
   - Inspect top-level repo files (e.g., `README.md`, `package.json`, directory layout) to understand the stack and domain without doing deep implementation design yet.
   - For bugs, read `01b-triage.md` first so you don't re-ask questions already answered during triage.
2. **Surface Ambiguities**:
   - Identify anything that would force guessing: unclear user behavior, permissions/roles, error handling, backward compatibility, data migration, or target platforms/viewports.
   - Ask concise, high-leverage clarifying questions (prefer concrete options with a recommended default). Do not ask trivial questions you can answer by reading the repo.
   - Wait for the user's answers before finalizing the spec if critical ambiguities exist.
3. **Determine UI Impact**:
   - Set `ui_impacted: true` if the change touches any visible UI, HTML/CSS/components, client-side interaction, responsive layout, or user-facing flow.
   - Update `ui_impacted` in `.sdlc/<work-id>/state.json`.
4. **Write `.sdlc/<work-id>/01-spec.md`**:
   - Use [references/spec-template.md](references/spec-template.md).
   - Every Acceptance Criterion (`AC-1`, `AC-2`, ...) must be **binary and verifiable** (observable input → expected output or UI state).
   - For lightweight changes or straightforward bugs, keep the spec brief but never omit Acceptance Criteria or Non-Goals.
5. **Human Gate 1**:
   - Present a short summary of `01-spec.md` (scope, non-goals, acceptance criteria, UI impact) and ask the user to approve it or request edits before moving to `sdlc-plan`.

## Exit Criteria

- `.sdlc/<work-id>/01-spec.md` is written with numbered, testable Acceptance Criteria.
- `ui_impacted` is explicitly recorded in both `01-spec.md` and `state.json`.
- User has approved the spec (`gates.discover_approved = true`).
