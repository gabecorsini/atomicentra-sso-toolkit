# Security model

This document describes **current** behavior in the AtomicEntra SSO Toolkit
code. Where a later change is planned but not implemented, that is stated
explicitly. It is not a guarantee of hosted-environment configuration.

Related reading: [PRIVACY.md](PRIVACY.md), [SECURITY.md](../SECURITY.md).

## Deployment assumptions

The hosted app is served at `https://ssotoolkit.atomicentra.com`. Toolkit SSO
URLs are built from `AUTH_URL` or `NEXTAUTH_URL`. Those values must be an
HTTPS origin, except for loopback HTTP during local development
(`lib/toolkit-origin.ts`).

The Next.js config sets `X-Content-Type-Options: nosniff`,
`Referrer-Policy: no-referrer`, and `Content-Security-Policy: frame-ancestors 'none'`
on all paths. Diagnostic and callback responses also send
`Cache-Control: private, no-store`.

The application does not set HSTS itself. HTTPS termination and HSTS, if
present, are supplied by the host.

## Authentication

### Workspace owners

Owners sign in with GitHub OAuth through Auth.js. Optional passwordless email
sign-in is available only when `ENABLE_EMAIL_SIGN_IN=true` and both
`RESEND_API_KEY` and `RESEND_FROM_EMAIL` are set.

GitHub OAuth client credentials are read from `GITHUB_CLIENT_ID` /
`GITHUB_CLIENT_SECRET`, falling back to `AUTH_GITHUB_ID` /
`AUTH_GITHUB_SECRET`.

The GitHub provider is configured with `account: () => ({})`. New GitHub
account rows keep the provider name, provider account ID, type, and user ID.
Access tokens, refresh tokens, and ID tokens are not retained after sign-in.
The `accounts` table still has token columns. A cleanup utility
(`scripts/clear-github-credentials.ts`) can null leftover token fields on
legacy GitHub rows. Older database backups may still contain historical
credentials until those backups expire.

Owner sessions last seven days and do not roll forward except on a new
sign-in.

### Workspace members

Members sign in with the workspace identity provider (SAML or OIDC). The
toolkit stores a SHA-256 hash of the member session token, not the raw cookie
value. Member cookies are `HttpOnly`, `Secure`, and `SameSite=Lax`, and use
the `__Host-` prefix. Role-bearing member sessions expire after 15 minutes.
Ordinary allowed member sessions last eight hours. Denied claim checks can
still create a short five-minute session when enforcement is set to warn.

SAML initiation uses a per-workspace `Secure`, `HttpOnly`, `SameSite=None`
browser cookie so the cross-site ACS POST can be correlated.

## Authorization

Dashboard, inspector, history, laboratory, and configuration APIs require
either the GitHub/email owner session or a workspace member session with
delegated admin or owner rights. Mutating APIs also require the request
`Origin` to match the configured toolkit origin (`lib/csrf.ts`).

Workspace IDs used for private reads and writes come from the authenticated
session, not from a client-supplied owner identifier.

## Secrets and encryption

| Secret | How it is stored |
| --- | --- |
| Workspace RSA private key | AES-256-GCM with `SP_PRIVATE_KEY_ENC_KEY`. Database format: `iv:authTag:ciphertext` (hex). |
| OIDC client secret | AES-256-GCM with `OIDC_SECRET_KEY`. Same envelope format. GET APIs return only whether a secret is set. |
| Workspace public key and X.509 certificate | Stored as PEM. These are public SP materials. |
| IdP SAML metadata and certificates | Stored as provided. These are identity-provider public materials. |
| Saved laboratory profiles | JSON snapshot of the current protocol config. For OIDC this includes the already-encrypted client secret envelope, not the plaintext secret. |

OIDC client secrets and SP private keys are decrypted in process memory when a
sign-in or configuration change needs them.

**Current limitation:** diagnostic claims, member session claims, and raw SAML
responses are **not** encrypted at rest. See [PRIVACY.md](PRIVACY.md).

## Protocol verification

SAML tests verify signatures according to the workspace settings, check
request correlation, audience, recipient, and assertion time bounds, and can
decrypt encrypted assertions with the workspace private key. IdP metadata URLs
must be public HTTPS endpoints; fetches reject private or loopback addresses
(`lib/url-safety.ts`).

OIDC tests use authorization code flow with state, nonce, and PKCE. Discovery
and token endpoints must be public HTTPS. Token endpoints must share the
approved issuer origin. Member OIDC callbacks reject unexpected implicit
tokens in the query string.

The home-page decoder inspects pasted JWTs or SAML locally in the browser. It
does not verify signatures.

## Rate limiting

Sign-in initiation, callbacks, and email sign-in requests are rate limited.

When `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set, the app
uses Upstash Redis sliding windows:

- 20 requests per minute per client IP
- 100 requests per minute per workspace (or the `email-sign-in` bucket)

If Upstash is missing or unavailable, each app instance applies a local
fallback with the same numeric limits. Local limits are not shared across
instances.

On Vercel the client IP is taken from `x-vercel-forwarded-for`. On other
hosts, `TRUSTED_CLIENT_IP_HEADER` is used only when configured. Missing or
invalid addresses share one `unknown` bucket.

## Email

Resend sends optional email sign-in links and workspace inactivity warnings.
The default From address in code is `SSO Toolkit <noreply@atomicentra.com>`
unless `RESEND_FROM_EMAIL` is set. Email sign-in links expire after 15
minutes.

## Data retention

A daily cron (`/api/cron/workspace-cleanup`) requires `CRON_SECRET`.

- Diagnostic attempt **summaries** are deleted after seven days.
- Detailed claims, rule results, configuration snapshots, request options,
  SAML metadata, source IP, and raw SAML responses are cleared after 30
  minutes, or after 24 hours if the owner saved details.
- Member-flow attempts do not keep claims or raw SAML responses.
- Workspaces inactive for 30 days receive a warning email when Resend is
  configured. Workspaces inactive for 45 days are deleted.

The `auth_attempts.source_ip` column exists and is cleared by retention, but
the current attempt writer does not populate it.

## Transport and outbound requests

Toolkit origin configuration requires HTTPS outside loopback. Outbound IdP
metadata and OIDC discovery requests require public HTTPS URLs and resolve
only to public addresses.

## What this model does not claim

- Database-level encryption beyond Turso's hosted defaults is not implemented
  in this repository.
- Raw SAML responses for successful owner diagnostic tests are stored in
  plaintext for the detail-retention window. Application-level encryption of
  those stored responses is not implemented.
- Runtime wrapping-key rotation is rehearsed in tests; it is not an automatic
  production operation.
