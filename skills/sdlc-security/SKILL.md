---
name: sdlc-security
description: >-
  Runs dedicated security, threat-modeling, OWASP, and authorization checks on
  the current change, writing `.sdlc/<work-id>/04b-security.md`. Use after
  `sdlc-verify` for features, security-related bug fixes, or any change
  touching auth, permissions, user input, APIs, secrets, or persistence.
---

# SDLC Security Audit

Identify and eliminate security vulnerabilities, authorization gaps, and data-exposure risks before code review and shipping.

## Inputs

- Current `git diff` (staged + unstaged + untracked new files).
- `.sdlc/<work-id>/01-spec.md` and `02-plan.md`.
- [references/security-checklist.md](references/security-checklist.md).

## Procedure

1. **Map Trust Boundaries & Attack Surface**:
   - Identify every new or modified entry point (HTTP routes, RPC/server functions, CLI inputs, file uploads, webhooks, client-side rendering, database queries).
   - Identify what caller identity and privileges are required for each entry point.
2. **Audit Against Security Checklist**:
   - Walk through [references/security-checklist.md](references/security-checklist.md):
     - Authentication & session handling
     - Authorization & object-level ownership (IDOR / tenant isolation / role checks)
     - Input validation & injection (SQL, NoSQL, command, path traversal, SSRF, XSS)
     - Secrets, credentials, and PII leakage (code, logs, client bundles, error messages)
     - CSRF, CORS, and security headers
     - Rate limiting, resource exhaustion, and dependency risk
3. **Classify Findings by Severity**:
   - **Critical / High**: Exploitable vulnerability, auth bypass, secret leak, injection, or unauthorized data access. **Blocks shipping** — must loop back to `sdlc-implement` → `sdlc-verify` → `sdlc-security`.
   - **Medium**: Defense-in-depth gap or non-trivial hardening issue. Fix now unless user explicitly accepts risk.
   - **Low / Informational**: Minor hardening suggestions.
4. **Write `.sdlc/<work-id>/04b-security.md`**:
   - Record every checked category, findings with exact `file:line` references, severity, and remediation.
   - Set overall status to `PASS` (no open Critical/High findings) or `FAIL`.

## Exit Criteria

- `.sdlc/<work-id>/04b-security.md` is complete.
- Zero open `Critical` or `High` findings remain before advancing to `sdlc-review`.
