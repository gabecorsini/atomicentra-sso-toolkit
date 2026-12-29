# Roadmap

This roadmap describes planned work for the AtomicEntra SSO Toolkit. Dates are
not committed. Implementation order can change after staging verification.

The toolkit stays **Entra-first**: SAML and OIDC testing is built around
Microsoft Entra ID app registrations, enterprise applications, claims, and
certificates. Other identity platforms appear later as sources that migrate
**to** Entra.

## Phase 0 — Hardening and public launch

- Remove internal QA notes, probe scripts, and private workflow docs from the
  public tree.
- Publish license, community health files, security reporting, and privacy
  documentation that match current code.
- Keep CI green: lint, production build, SSO checks, dependency audit, and
  gitleaks secret scanning.
- Document hosted use at https://ssotoolkit.atomicentra.com and self-host
  setup from `.env.example`.

## Phase 1 — Entra depth

- Map token and assertion inspection to Entra app configuration: redirect
  URIs, entity ID, ACS, assignment required, signing options, and encryption
  certificates.
- First-class group and app-role claim handling, including group overage and
  the Entra role claim URI.
- SAML certificate rollover rehearsal for identity-provider signing certs and
  workspace SP certificates.
- Microsoft Entra External ID scenarios.
- Agent ID and workload identity sign-in evidence.
- Per-scenario documentation for the Entra tests above, including commercial
  and GCC High tenants.

## Phase 2 — Diagnostics and migration parity

- AADSTS error explainer that ties provider error codes to toolkit setup and
  Entra sign-in logs.
- Okta → Entra migration parity tester: run the same SAML or OIDC scenario
  against Okta and Entra and compare claims, roles, and failure modes.
- SecureAuth → Entra migration parity tester with the same comparison model.

## Phase 3 — Other platforms migrating to Entra

- Additional source platforms framed as migrations to Entra, not as equal
  long-term IdP targets.
- Reuse the Phase 2 parity tester pattern: capture the source IdP result,
  replay the equivalent Entra configuration, and report claim and policy
  differences.
