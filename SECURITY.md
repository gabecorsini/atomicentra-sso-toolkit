# Security Policy

## Supported versions

Security fixes are applied to the current `staging` line and to the latest
tagged release on `main`. Older tags are not maintained.

| Version | Supported |
| --- | --- |
| Latest `main` release (1.0.x once published) | Yes |
| `staging` | Yes, as the integration branch for the next release |
| Private pre-release tags | No |

## Reporting a vulnerability

Report suspected vulnerabilities through **GitHub private vulnerability
reporting**:

https://github.com/gabecorsini/atomicentra-sso-toolkit/security/advisories/new

Do not open a public issue, discussion, or pull request for a vulnerability.
Include the affected version or commit, reproduction steps, impact, and any
suggested fix. You should receive an acknowledgement after the report is
reviewed.

Please give maintainers a reasonable window to investigate and ship a fix
before any public disclosure.

## Scope

This policy covers the AtomicEntra SSO Toolkit application and its repository,
including:

- SAML and OIDC test and member sign-in flows
- Workspace authentication, authorization, and session handling
- Storage and encryption of workspace keys and OIDC client secrets
- Rate limiting, origin checks, and outbound metadata or discovery fetches
- CI, dependency, and secret-scanning configuration in this repository

The hosted deployment at https://ssotoolkit.atomicentra.com is in scope when
the issue is caused by this codebase or its documented configuration.

Out of scope:

- Vulnerabilities in Microsoft Entra ID, GitHub, Vercel, Turso, Upstash, or
  Resend themselves
- Findings that require physical access to a maintainer device
- Social engineering of maintainers or users
- Denial of service that depends only on flooding a third-party platform
- Use of a test tenant with synthetic identities as designed

Current storage, encryption, authentication, and retention behavior is
described in [docs/SECURITY_MODEL.md](docs/SECURITY_MODEL.md) and
[docs/PRIVACY.md](docs/PRIVACY.md).
