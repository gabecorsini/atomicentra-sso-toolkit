# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project uses [Semantic Versioning](https://semver.org/).

Earlier private pre-releases are not carried over. Public versioning starts at
1.0.0.

## [Unreleased]

### Fixed

- Claims Inspector now shows SAML Token issued from the signature-verified Assertion IssueInstant and Token expires from Conditions NotOnOrAfter, falling back to the bearer SubjectConfirmationData NotOnOrAfter. The acr/acrs row is marked not applicable for SAML, and Assertion IssueInstant appears in the SAML summary.
- Claims Inspector now reads AuthnInstant, AuthnContextClassRef, SessionIndex, and SessionNotOnOrAfter from the signature-verified SAML AuthnStatement, including encrypted assertions and namespaced Entra responses.
- The homepage decoder now reads JWT and SAML payloads as UTF-8, so names and claim values with non-ASCII characters display correctly.
- Homepage, sidebar, issue-template, and documentation Community links now point to the public repository at https://github.com/gabecorsini/atomicentra-sso-toolkit.

### Security

- Member OIDC callbacks require the promised authorization-code response, reject front-channel tokens, and keep PKCE, state, and nonce (SEC-01).
- A known distributed rate-limit denial wins over a timeout or error in the other Upstash dimension (SEC-03).
- Workspace inactivity warnings are stamped only after Resend accepts the submission, and failure logs record a sanitized error class without recipient addresses (OPS-01).

## [1.0.0] - 2026-12-29

First public release of the AtomicEntra SSO Toolkit.

### Added

- Entra-first SAML and OIDC test workspace with live sign-in, claims
  inspection, and claim-rule evaluation.
- SSO Laboratory profiles, request options, provider preflight, and
  before/after comparison.
- Workspace member sign-in with optional custom domain, claim enforcement,
  and Entra app-role based delegated admin or owner access.
- Browser decoder for pasted JWTs or SAML samples.
- Optional SAML assertion encryption and signed AuthnRequests.
- GitHub OAuth for workspace owners, with `AUTH_GITHUB_ID` /
  `AUTH_GITHUB_SECRET` accepted when `GITHUB_CLIENT_ID` /
  `GITHUB_CLIENT_SECRET` are unset.
- Optional Resend email sign-in.
- Apache-2.0 license, community health files, security reporting, and
  privacy documentation.
- Dependabot weekly updates for npm and GitHub Actions, targeting `staging`.
- gitleaks secret scanning on pull requests and pushes to `staging` and
  `main`.

### Security

- Dependency security fixes for high-severity npm audit findings.
- GitHub OAuth tokens are not retained after sign-in. New account links store
  provider identifiers only.
- Member OIDC sign-in requires authorization-code callbacks and rejects
  front-channel tokens on a code-flow transaction.
- Distributed rate-limit denials take precedence when the other Upstash
  dimension times out or errors.
- Workspace cleanup records an inactivity warning only after the email
  provider accepts the submission, and logs a sanitized error class.
- Verify CI scans the commit range for secrets.

[Unreleased]: https://github.com/gabecorsini/atomicentra-sso-toolkit/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/gabecorsini/atomicentra-sso-toolkit/releases/tag/v1.0.0
