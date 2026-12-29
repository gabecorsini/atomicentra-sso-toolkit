# Privacy

This document describes **current** data handling in the AtomicEntra SSO
Toolkit. It is based on the application code, not on a separate privacy
program. Hosted operators may apply additional vendor controls at Vercel,
Turso, Upstash, GitHub, and Resend.

Related reading: [SECURITY_MODEL.md](SECURITY_MODEL.md).

Use a test tenant and synthetic identities. The home page warns against
putting production credentials or real user data in the toolkit.

## Who the data is about

- **Workspace owners** who sign in with GitHub, or with email when that
  option is enabled.
- **Workspace members** who sign in with the workspace SAML or OIDC provider.
- **Test identities** whose assertions or tokens are returned during a
  diagnostic sign-in.

## What is stored in Turso

The application database (Turso / libSQL in hosted deployments) stores:

### Account and session records

- User id, name, email, email verification time, and image from the owner
  identity provider.
- GitHub account link fields: provider, provider account ID, type, and user
  ID. New GitHub sign-ins do **not** store OAuth access, refresh, or ID
  tokens (`auth.ts` maps the provider account to an empty token object).
- Owner session tokens and expiry.
- Email verification tokens when email sign-in is enabled.

### Workspace configuration

- Workspace name, slug, owner user id, activity timestamps, RSA public key,
  encrypted RSA private key, and public certificate.
- SAML configuration, including IdP metadata XML or URL, IdP certificates,
  signing and encryption flags, and request options.
- OIDC configuration, including issuer, client ID, endpoints, scopes, and
  the **encrypted** client secret.
- Claim rules.
- Workspace sign-in policy, optional custom domain, and member records
  (issuer, subject, display name, username, delegated role flags).
- Saved laboratory profiles as JSON snapshots of protocol settings. OIDC
  snapshots include the encrypted client secret envelope.

### Diagnostic and member sign-in evidence

- Auth attempts: protocol, timestamps, validation status, pass/fail, error
  summary, configuration snapshot, request options, extracted claims, claim
  rule results, SAML metadata, and structured diagnostics.
- **Raw SAML responses are stored in plaintext** for successful **owner or
  admin diagnostic tests**. Member SAML sign-ins do not keep the raw
  response. Failed attempts do not keep the raw response.
- Member login rows store claims, rule results, roles, a hashed session
  token, and expiry for the life of that member session.

Stored raw SAML responses and diagnostic claims are not encrypted at rest.
They remain available for the detail-retention window described below.

## Retention

| Data | Current retention |
| --- | --- |
| Attempt summary (protocol, time, verdict, short diagnostics) | 7 days |
| Detailed claims, rules, snapshots, raw SAML, SAML metadata | 30 minutes, or 24 hours if the owner saves details |
| Member session claims | Until the member session expires (5 minutes, 15 minutes, or 8 hours depending on outcome and role) |
| Inactive workspace warning | After 30 days without activity, if an owner email is stored and Resend is configured |
| Inactive workspace deletion | After 45 days without activity |

Owners can delete a finished attempt from the laboratory. Daily cleanup also
expires member sessions and redacts expired attempt details.

History and inspector views hide detailed fields after the detail window even
if cleanup has not yet run.

## What is encrypted

- Workspace SP private keys: AES-256-GCM with `SP_PRIVATE_KEY_ENC_KEY`.
- OIDC client secrets: AES-256-GCM with `OIDC_SECRET_KEY`.

Claims, raw SAML responses, emails, and IdP metadata are stored without
application-level encryption.

## Authentication data from GitHub

GitHub OAuth is used to identify the workspace owner. The toolkit requests
the GitHub sign-in needed by Auth.js and then discards provider tokens. It
does not call the GitHub API with a stored user token after login.

Legacy account rows or backups created before token minimization may still
contain GitHub credentials until they are cleaned up or expire.

## Rate limiting data

When Upstash is configured, rate-limit keys derived from client IP and
workspace ID are stored in Upstash Redis for the sliding window. The
application database is not the rate-limit store.

## Email

Resend receives the owner email address, workspace name, deletion date, and
login URL when an inactivity warning is sent. Optional email sign-in sends a
single-use link to the address the user entered.

## Cookies and browser storage

Owner sessions use Auth.js cookies. Member sessions and protocol state use
`HttpOnly` cookies. OIDC state cookies contain a signed payload with state,
nonce, PKCE verifier, and attempt identifiers for up to ten minutes.

The home-page decoder runs in the browser and does not upload the pasted
sample unless the user later starts a live test.

## HTTPS

The hosted service is intended to be used over HTTPS. Toolkit origin
configuration rejects non-HTTPS origins except loopback development URLs.
Outbound IdP metadata and discovery fetches require public HTTPS.

## Sharing

The toolkit does not sell personal data. Diagnostic evidence is visible to
the workspace owner and to delegated workspace admins. Members see claims
and rule results for their own sign-in.

Community discussions and issue reports should use synthetic data.

## Contact

Privacy questions that are also security issues should use GitHub private
vulnerability reporting as described in [SECURITY.md](../SECURITY.md).
