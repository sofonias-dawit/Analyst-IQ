# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `0.1.x` (main) | Yes |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Instead, report vulnerabilities privately to the repository maintainer via GitHub Security Advisories (**Security → Advisories → Report a vulnerability**). Include:
- Affected component/endpoint
- Steps to reproduce or minimal proof of concept
- Potential impact

We aim to acknowledge reports within 72 hours and provide remediation guidance as quickly as possible.

## Core Security Controls

- **Local-first AI privacy:** `AI_ALLOW_EXTERNAL_EGRESS=false` blocks outbound document text to external AI APIs by default.
- **Prompt-injection defense:** Uploaded document text is treated strictly as untrusted data, sanitized, and never allowed to auto-approve requirements or execute tools.
- **File upload hardening:** Extension allowlist, magic-byte inspection, DOCX ZIP-bomb guards, UUID storage keys outside web root, and `X-Content-Type-Options: nosniff`.
- **Auth & isolation:** Native `scrypt` password hashing, HTTP-only cookies, rotating SHA-256 refresh tokens with reuse detection, double-submit CSRF protection, and project-level access guards.
