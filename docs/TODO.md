# AtomicEntra backlog

Selected specifications are tracked here alongside implementation and live acceptance status.

This is the source of truth for selected work, acceptance criteria, and staging verification.
Unselected ideas remain in [the feature backlog](FEATURE-BACKLOG.md).

## Architecture review follow-ups

- Implemented for staging verification: exact OIDC issuer and member response contract (#16), minimized GitHub account persistence (#17), distributed denial precedence (#18), warning submission handling (#19), and OIDC claim provenance (#20).
- [ ] Verify returning GitHub owner recovery and review the count-only cleanup before clearing legacy hosted account credentials. See the [operator guide](architecture-review/11-operational-remediation.md).
- [ ] Review the proposed wrapping key contract with the crypto and operations owners (#21). The synthetic backup, restore, interruption, resume, and rollback rehearsal is included in CI.

## Staging acceptance and operations

Follow [HUMAN-TESTING.md](HUMAN-TESTING.md) for the full scenario checklist and result template.

- [ ] Apply migrations through 0008 and complete H04–H17 and evidence expiry on staging. The running-app suite verifies disposable databases only.
- [ ] Review CAE resource and tenant prerequisites with the administrator using H18. Live CAE execution requires a subsequent resource-client implementation.

- [ ] Apply migration 0006 to the staging database using its established migration workflow. Exercise Owner grant, fresh SSO with the elevated role, settings writes, and revocation.
- [ ] Verify live OIDC member and elevated sign-in on staging, including role mapping and GitHub owner recovery. Keep live Entra sign-in in the promotion checklist and smoke-test production after promotion. See the [Entra setup walkthrough](entra-setup.md).
- [ ] Enable email sign-in on staging with a verified Resend sender and test mail delivery and link redemption.
- [ ] Require **Build and SSO checks** on both staging and main when repository settings and plan permit. Confirm green CI before merging.
- [ ] Verify owner-approved deployments by full SHA and record the staging and production Vercel deployment history. Use the [operator runbook](v1/operations.md#deployment-and-rollback).
- [ ] Rehearse a restore of a hosted backup and matching keys into isolated storage. Record recovery time and recovery point using the [restore drill](v1/operations.md#backup-and-restore-drill).
- [ ] Verify the redesigned decoder and inspector at desktop and phone widths and confirm member SAML evidence cleanup on staging. See the [human testing guide](HUMAN-TESTING.md).
- [ ] Verify canonical-origin writes and response cache and framing headers through the hosted staging edge. Record cleanup duration and provider submissions before tuning quotas or adding indexes.
- [ ] Enable new discussion and reply notifications for the maintainer in the [community repository](https://github.com/gabecorsini/atomicentra-sso-toolkit-community) under **Watch → Custom → Discussions** and confirm delivery. The GitHub integration returned 403 for the account subscription.
- [x] Verify workflow-file push and workflow dispatch permissions. The laboratory branch updated the verification workflow and successfully dispatched [run 45730680149](https://github.com/gabecorsini/atomic-Entra-SAML-OIDC-testkit/actions/runs/45730680149).

## Feature implementation and live acceptance

- [x] **F23 — GCC High compatibility.** Implementation adds commercial/GCC High selection and generic HTTPS issuers. Verify live `.us` discovery, OIDC, and SAML using H05.
- [x] **F01 — Guided failure diagnosis.** Initiation and callback evidence includes correlation IDs, validation status, sanitized failure categories, and correction guidance. Verify live failures using H12.
- [x] **F04 — Preflight configuration checks.** Laboratory preflight checks origin, protocol URLs, discovery, JWKS, signing algorithms, member-flow compatibility, SAML metadata, and certificate dates. Verify H09.
- [x] **F03 — Named profiles and configuration versions.** Capture immutable named profiles, activate each protocol’s member/test setup, and retain configuration/rule snapshots per run. Verify H08.
- [x] **F02 — Compare two sign-ins.** Compare claims, rules, configuration, SAML metadata, and access evidence, with optional volatile-claim filters. Verify H13.
- [x] **F06 — OIDC request controls.** Typed OIDC prompt, max_age, hints, context, and claims requests are saved and sent through normal sign-in with PKCE. Verify H10.
- [x] **F07 — SAML request controls.** SAML XML generation supports ForceAuthn, IsPassive, NameID policy, and authentication context with a saved-request preview. Verify H11.
- [x] **F08 — Roles, groups, and PIM diagnostics.** Verified role and group evidence, local assignments, access decisions, and session expiry are visible. Verify the PIM lifecycle using H15.
- [x] **F09 — MFA and Conditional Access evidence.** Verified authentication claims and SAML context are shown with guidance for Entra log correlation. Verify policy outcomes using H16.
- [x] **F24 — CAE feasibility.** Feasibility review complete with official sources, supported cloud observations, and concrete resource-client requirements in [cae-feasibility.md](cae-feasibility.md). End-to-end CAE requires the documented follow-on integration.

## Additional provider implementation

- [x] **F12 — Additional identity providers.** Generic OIDC discovery and existing SAML integration support Okta configuration. Added Okta registration and claim-mapping guidance. Live Okta acceptance remains H06–H07.

## Implemented for staging

- [x] Add a read-only hosted deployment and schema check, with a disposable upgrade from populated pre-V1 data.
- [x] Share one OIDC setup editor and link both providers from setup to preflight and a new test.
- [x] Show distinct test verdicts in responsive history and manage keyboard focus in the mobile navigation.
- [x] Bound detailed diagnostic evidence and add workspace-owner save and deletion controls.
- [x] Main login accepts a workspace link, ID, or verified domain and offers GitHub recovery.
- [x] The SSO result groups claims, supports copying raw JSON, and links authorized users to the dashboard.
- [x] Owners can grant and revoke SSO ownership. Assignment changes invalidate the affected member's sessions.
- [x] Optional passwordless personal workspaces use single-use email links. GitHub-linked accounts continue using GitHub.
- [x] In-app Entra setup guidance and the walkthrough cover registration, claim mapping, and common errors.
- [x] The IP limiter uses the platform IP on Vercel and supports an explicitly trusted header on self-hosted deployments.

## Completed

- [x] Verify live Entra SAML sign-in in staging and production. Both environments passed, as reported on November 25, 2026.
- [x] Verify release drafts in both repositories. The [successful workflow run](https://github.com/gabecorsini/atomic-Entra-SAML-OIDC-testkit/actions/runs/45724591083) prepared a private pre-release draft. Public versioning starts at 1.0.0.
- [x] Merge migration and SSO verification into `staging` and promote it to `main`. [PR #10](https://github.com/gabecorsini/atomic-Entra-SAML-OIDC-testkit/pull/10) and [PR #11](https://github.com/gabecorsini/atomic-Entra-SAML-OIDC-testkit/pull/11) landed with passing CI.
- [x] Verify Codex repository reads, branch pushes, and PR creation. [PR #12](https://github.com/gabecorsini/atomic-Entra-SAML-OIDC-testkit/pull/12) exercised the authenticated staging PR workflow.
- [x] Address the older SAML metadata DNS and boot-time validator follow-ups. Metadata fetching validates the addresses used by the HTTPS connection, and [PR #4](https://github.com/gabecorsini/atomic-Entra-SAML-OIDC-testkit/pull/4) and [PR #5](https://github.com/gabecorsini/atomic-Entra-SAML-OIDC-testkit/pull/5) covered startup validation.

## Selected feature specifications

### F01 — Guided failure diagnosis

**Value.** Explain why an attempt failed and which setting to inspect next.

**Initial scope.** Record initiation and callback failures under a correlation
ID. Show the stage, sanitized error category, expected audience or destination,
received value when safe, and a suggested correction. Include rejected member
flows with workspace access controls and short retention.

**Acceptance.** An expired SAML assertion, wrong OIDC audience, missing browser
state, and Entra denial each produce a useful diagnosis. Unverified payloads
carry their validation status. Secrets stay out of the diagnostic record.

**Size.** Medium. Establishes the attempt record used by F02, F09, and F11.

### F02 — Compare two sign-ins

**Value.** Answer what changed after a claim, role, signing, or Entra setting changed.

**Initial scope.** Compare claims, rule outcomes, protocol metadata, and recorded
configuration versions. Mark added, removed, and changed values. Provide display
filters for volatile fields such as timestamps and request IDs.

**Acceptance.** Before and after runs show a newly issued role and a changed
audience. Filtered fields remain available in the full result. Older attempts
with incomplete evidence show which comparison fields are unavailable.

**Size.** Medium. Uses F01's normalized evidence and F03 for historical settings.

### F03 — Named configuration profiles and versions

**Value.** Test several Entra apps, environments, and signing configurations without
repeatedly overwriting the active setup.

**Initial scope.** Add named SAML and OIDC profiles, clone settings, and save a
sanitized immutable settings snapshot with each test. Choose the profile for
each diagnostic run and explicitly select the member sign-in profile.

**Acceptance.** Two profiles retain independent settings and history. Editing a
profile preserves the settings shown for earlier runs. Existing workspace URLs
continue resolving to the selected member profile.

**Size.** Large. Requires callback, policy revision, and legacy-data handling.

### F04 — Preflight configuration checks

**Value.** Find setup errors before sending a person through an SSO flow.

**Initial scope.** Check the current deployment's exact URLs, metadata and discovery
reachability, issuer consistency, signing certificate validity, supported
algorithms, and obvious configuration conflicts. Generate the corresponding
Entra setup checklist from the selected profile.

**Acceptance.** An expired certificate and mismatched discovery issuer produce
actionable results. Every check shows its observation time. All remote checks
use the existing destination-safety and response-size protections.

**Size.** Medium. Can start with the current single-profile model.

### F06 — OIDC authorization request controls

**Value.** Exercise fresh authentication, account selection, consent, and session age.

**Initial scope.** Add typed controls for `prompt`, `max_age`, `login_hint`,
`domain_hint`, `acr_values`, and supported `claims` requests. Preview the
authorization parameters and compare returned `auth_time`, `acr`, and `amr`.

**Acceptance.** Each supported control reaches the generated request. Unsupported
provider options are explained. State, nonce, PKCE, and callback URLs continue
to be generated and validated by the app.

**Size.** Medium. Useful with F02 and F05.

### F07 — SAML authentication request controls

**Value.** Test how the IdP responds to authentication and identifier requirements.

**Initial scope.** Expose ForceAuthn, IsPassive, NameID policy, supported
RequestedAuthnContext values and comparison modes, and a sanitized request preview.

**Acceptance.** Generated XML reflects the selected options. The result explains
the returned context or IdP status and links it to that request's options.

**Size.** Medium. Validate supported library and Entra combinations first.

### F08 — Entra roles, groups, and PIM walkthrough

**Value.** Explain why a user received elevated access or remained a member.

**Initial scope.** Show received roles, local assignments, current policy, session
age, group overage indicators, and the resulting access decision. Walk through
before activation, after activation and fresh sign-in, and after deactivation.

**Acceptance.** A missing app role and a missing local assignment have distinct
explanations. Group overage is recognized. Initial scope uses recorded claims
and user observations, with Graph enrichment available as a future extension.

**Size.** Medium. Reuses existing role gating and benefits from F02 and F05.

### F09 — MFA and Conditional Access evidence

**Value.** Investigate which authentication requirements a test requested and observed.

**Initial scope.** Display verified `amr`, `acr`, `auth_time`, and SAML context,
request options, Entra error and correlation IDs when supplied, and guidance for
finding the corresponding Entra sign-in log. Support importing a sanitized log
excerpt before considering a permissioned Graph integration.

**Acceptance.** The page identifies the source of each observation and represents
unknown evidence explicitly. A claim alone never establishes the complete
Conditional Access policy evaluation.

**Size.** Medium. Uses F01 and F06 or F07 for request correlation.

### F12 — Additional identity providers, starting with Okta

**Value.** Use the same workspace to compare Entra, Okta, Auth0, and Keycloak behavior.

**Initial scope.** Add generic OIDC discovery configuration and an Okta recipe
first, covering OIDC and SAML. Consider Auth0 and Keycloak after Okta validation. Document supported signing algorithms, client authentication methods,
and endpoint constraints. Expose provider capability mismatches in preflight.

**Acceptance.** Okta completes passing and expected-failure OIDC and SAML tests,
including claim and role mapping. Existing outbound URL protections apply. Provider
recipes state their tested version or service date.

**Size.** Large. Selected as a later target. Start with generic discovery and
Okta, then expand.

### F23 — Verify and support GCC High endpoints

**Status.** Endpoint compatibility implemented. Live tenant verification remains H05. Community discussion #5 reports that OIDC
rejects `login.microsoftonline.us` while SAML works. Both OIDC setup components
currently restrict the host to `login.microsoftonline.com` and derive endpoints
from that commercial-cloud host.

**Initial scope.** Provide explicit commercial and US Government cloud selection.
Accept the tenant-specific GCC High authority, derive authorization and token
endpoints for the selected cloud, and check discovery issuer and JWKS behavior.
Update both OIDC setup entry points, validation, examples, and setup guidance.
Keep the selected cloud through save and reload. Verify SAML metadata and login
against a GCC High tenant as a compatibility check.

**Acceptance.** `https://login.microsoftonline.us/{tenant-id}/v2.0` can be saved
and used for a successful live GCC High OIDC test. The request uses the selected
cloud's endpoints. Test issuer mismatches, commercial-cloud regression, secret
handling, and remote URL protections. Record the tenant cloud, environment, and
result. Live GCC High verification requires access to an appropriate tenant.

**Size.** Medium, subject to live tenant validation.

[Reported OIDC for GCCH issue](https://github.com/gabecorsini/atomicentra-sso-toolkit-community/discussions/5)

### F24 — Evaluate Continuous Access Evaluation support

**Status.** Feasibility review complete in [cae-feasibility.md](cae-feasibility.md).
Supported resource experiments depend on the documented API-client implementation
and tenant permissions. Review prerequisites using H18.

**Value.** Explore how an API client responds when an access token becomes
insufficient following a relevant identity or policy event.

**Initial scope.** Choose a CAE-capable test resource and delegated access flow.
Evaluate requesting the `cp1` client capability through `xms_cc`, obtaining a
token for that resource, handling a `401` response with a `WWW-Authenticate`
claims challenge, and requesting a new token with the required claims. Check
commercial and GCC High availability separately. Define required permissions
and an authorized test event before exercising revocation behavior.

**Acceptance.** Document a supported resource and cloud combination or the
specific blocker. Where supported, demonstrate the resource's challenge,
correlated reauthentication or token acquisition, and the resulting API call.
Bound challenge retries and validate the resource destination. Explain how the
observed result relates to CAE, access-token expiry, and the toolkit's own
workspace session. Keep access and refresh tokens out of persisted reports.

**Size.** Medium investigation. Implementation size follows the findings and
may require a dedicated API test target from F22.
