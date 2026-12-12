# Security Audit Checklist & Template

## Audit Categories

1. **Authentication**: Are protected endpoints/actions verifying caller identity server-side (never trusting client-supplied `userId` or role claims)?
2. **Authorization (IDOR & Multi-Tenancy)**: Does every read/write/delete verify the authenticated caller owns or has permission on the target record and its parent container?
3. **Input Validation & Injection**:
   - Are inputs validated for type, length, range, and format at the boundary?
   - Are SQL/NoSQL queries parameterized? Are shell calls avoiding unsanitized string interpolation?
   - Are file paths normalized and constrained to allowed directories (no `../` traversal)?
   - Are outbound URLs validated against SSRF (private IPs, metadata endpoints)?
4. **XSS & Output Encoding**: Is untrusted HTML/markdown sanitized? Are `dangerouslySetInnerHTML`, `innerHTML`, or raw HTML templates avoided or strictly sanitized?
5. **Secrets & Sensitive Data**:
   - Zero hardcoded API keys, tokens, passwords, or private keys in code or tests.
   - Sensitive fields (passwords, tokens, PII) excluded from logs, client responses, and error stacks.
6. **Abuse & Dependencies**:
   - Bounded pagination/limits on queries and uploads (no unbounded reads or memory exhaustion).
   - No newly added unmaintained or suspicious packages.

---

## Report Template (`04b-security.md`)

```markdown
# Security Audit: <Title>

- **Work ID**: `<work-id>`
- **Status**: `PASS` | `FAIL`
- **Trust Boundaries Touched**: ...

## Checklist Summary
| Category | Applicable | Result | Notes |
| :--- | :--- | :--- | :--- |
| Authentication | Yes/No | PASS/FAIL/N/A | ... |
| Authorization / Ownership | Yes/No | PASS/FAIL/N/A | ... |
| Input Validation & Injection | Yes/No | PASS/FAIL/N/A | ... |
| XSS & Output Encoding | Yes/No | PASS/FAIL/N/A | ... |
| Secrets & PII | Yes/No | PASS/FAIL/N/A | ... |
| Abuse / Resource Limits | Yes/No | PASS/FAIL/N/A | ... |

## Findings
- *(None, or list each with Severity, `file:line`, Impact, and Remediation)*
```
