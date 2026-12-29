# AtomicEntra SSO Toolkit

[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![CI](https://github.com/gabecorsini/atomicentra-sso-toolkit/actions/workflows/verify.yml/badge.svg)](https://github.com/gabecorsini/atomicentra-sso-toolkit/actions/workflows/verify.yml)

Entra-first SAML and OIDC test toolkit. Configure a Microsoft Entra ID
application, run a live sign-in, inspect the assertion or token, and check
claim rules against the verified result.

Hosted app: **https://ssotoolkit.atomicentra.com**

Use a test tenant and synthetic identities. Keep production credentials and
real user data out of the toolkit.

## Features

- Workspace SAML service provider with metadata, ACS, optional signed
  AuthnRequests, and optional encrypted assertions
- Workspace OIDC relying party with authorization code flow, state, nonce,
  and PKCE
- Entra commercial and GCC High / US Government issuer selection, plus
  generic HTTPS issuers
- Claims inspector for verified SAML assertions and OIDC ID tokens, including
  UserInfo on diagnostic tests
- Claim rules (`equals`, `contains`, `startsWith`, `regex`, `exists`) with
  pass/fail results
- SSO Laboratory: named profiles, request options, provider preflight, and
  before/after comparison
- Browser decoder for pasted JWTs or SAML samples (decode only; live tests
  verify signatures)
- Workspace member sign-in with optional custom domain, claim enforcement,
  and Entra app-role based delegated admin or owner access
- GitHub OAuth for workspace owners; optional Resend email sign-in
- Rate limiting on sign-in initiation and callbacks

## Quick start (hosted)

1. Open https://ssotoolkit.atomicentra.com and sign in with GitHub.
2. Follow [docs/entra-setup.md](docs/entra-setup.md) to register a test Entra
   application.
3. Save SAML or OIDC settings, run preflight in **SSO Laboratory**, and start
   a test sign-in.
4. Review claims and rule results in the inspector.

## Self-host

Use Node.js 20.9 or newer.

1. Copy `.env.example` to `.env.local` and set:

   | Variable | Purpose |
   | --- | --- |
   | `TURSO_DATABASE_URL` | libSQL / Turso database URL |
   | `TURSO_AUTH_TOKEN` | Turso auth token |
   | `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | GitHub OAuth app. `AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET` are accepted as fallbacks. |
   | `NEXTAUTH_URL` | Stable origin for this deployment. `AUTH_URL` takes precedence when set. Use HTTPS except on loopback. |
   | `NEXTAUTH_SECRET` | Auth.js secret, at least 32 characters |
   | `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Distributed rate limiting. Without them, each instance uses a local fallback. |
   | `OIDC_SECRET_KEY` | 64 hex characters; encrypts OIDC client secrets |
   | `SP_PRIVATE_KEY_ENC_KEY` | 64 hex characters; encrypts workspace SP private keys |
   | `ENABLE_EMAIL_SIGN_IN` | Set `true` to offer email sign-in |
   | `RESEND_API_KEY` / `RESEND_FROM_EMAIL` | Required for email sign-in and inactivity warnings |
   | `TRUSTED_CLIENT_IP_HEADER` | Self-hosted only, and only behind an ingress that overwrites this header |

   Generate encryption keys with `openssl rand -hex 32`. Keep the same keys
   across redeploys so existing ciphertext can be decrypted.

2. Install dependencies and apply schema:

   ```bash
   npm ci
   npm run db:push
   ```

   For a database already managed with the checked-in migrations, use
   `npm run db:migrate`.

3. Run the app:

   ```bash
   npm run dev
   ```

4. Verify locally:

   ```bash
   npm run lint
   npm run typecheck
   npm test
   ```

Each workspace exposes:

- `GET /sp/:workspaceId/saml/metadata` — SAML SP metadata
- `POST /sp/:workspaceId/saml/acs` — SAML assertion consumer
- `GET /sp/:workspaceId/oidc/initiate` — start OIDC
- `GET /sp/:workspaceId/oidc/callback` — OIDC callback

Set `CRON_SECRET` if you run the daily workspace cleanup route.

## Security and privacy

- [Security policy](SECURITY.md) — supported versions and private reporting
- [Security model](docs/SECURITY_MODEL.md) — current auth, encryption, and
  rate-limiting behavior
- [Privacy](docs/PRIVACY.md) — what is stored in Turso, retention, and what
  is encrypted

Report vulnerabilities through GitHub private vulnerability reporting. Do not
open a public issue for a security report.

## Contributing

Pull requests target **`staging`**. See [CONTRIBUTING.md](CONTRIBUTING.md)
for setup, required checks, and the branch model. Please follow the
[Code of Conduct](CODE_OF_CONDUCT.md).

Notable changes are recorded in [CHANGELOG.md](CHANGELOG.md). Planned work is
in [ROADMAP.md](ROADMAP.md).

## License

Licensed under the [Apache License 2.0](LICENSE). Copyright 2026 Gabe Corsini.

## Support

If this toolkit saves you time, you can [support the project on Ko-fi](https://ko-fi.com/gabecorsini).
