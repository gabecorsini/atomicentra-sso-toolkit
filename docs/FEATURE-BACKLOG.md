# SSO test bed feature backlog

Selection updated November 25, 2026, America/Denver. The selected work is
F01–F04 and F06–F09. Additional provider support is a later target, with Okta
first. F23 covers the reported GCC High issue. F24 begins with CAE feasibility.
Other cards are retained as unselected ideas for future discussion.
Reviewed against staging at `bc1eb4a` on November 25, 2026, America/Denver.
The [delivery backlog](TODO.md) tracks existing work and staging acceptance.

## Current foundation

The app has workspace SAML and OIDC configuration, claim assertions, a browser
decoder, raw SAML inspection, test history, signed protocol tests, and member
sign-in with delegated roles. OIDC initiation already uses state, nonce, and
PKCE. SAML initiation tracks request IDs. These proposals build on those paths.

Current gaps that influence the ordering include generic authentication errors,
uneven recording of failed attempts, configuration records without historical
snapshots, and a history page capped at the latest 100 attempts. Member callbacks
create workspace sessions through a separate path from diagnostic attempt history.

Sizing is relative. Small extends an existing page or helper. Medium adds a
workflow or data model. Large spans protocol behavior, infrastructure, or an
external integration. Sizes include verification and depend on the final scope.

## Candidate scenarios

### F05 — Saved test scenarios and expected outcomes

**Value.** Repeat a known test instead of reconstructing its settings and expectations.

**Initial scope.** Save a profile, request options, claim-rule set, and expected
protocol and access outcome. Start a run, complete the IdP interaction, and
retain the result. Include scenarios for regular member, eligible PIM user,
activated admin, revoked admin, and required-claim failure.

**Acceptance.** A saved scenario distinguishes an expected denial from an
unexpected success. Historical runs retain their original expectations.

**Size.** Large. Start after F01 and F03. Individual runs remain interactive
where the identity provider requires authentication or MFA.

## Protocol and Entra experiments

### F10 — Signing, encryption, and key rollover rehearsal

**Value.** Rehearse certificate and JWKS changes before changing a real integration.

**Initial scope.** Display certificate fingerprints, validity dates, JWKS key IDs,
and algorithms. Exercise old/new IdP key overlap and separate response signing,
assertion signing, and assertion encryption expectations. Add planned SP key
rollover with a preview of metadata changes and recovery steps.

**Acceptance.** Runs record the key used for validation. Tests cover overlapping
keys, an unknown key, expiry, and successful encrypted assertion decryption.

**Size.** Large. Stage IdP inspection before SP key lifecycle changes.

### F11 — Session and logout laboratory

**Value.** Observe app-session expiry, IdP-session reuse, and role changes after sign-out.

**Initial scope.** Begin with local session lifetime and reauthentication tests.
Add OIDC RP-initiated logout and SAML Single Logout where supported, with a
record of each app and IdP step.

**Acceptance.** The result identifies which session ended, whether a subsequent
sign-in prompted the user, and any unsupported logout capability. Test return
URLs, logout state, and signed SAML logout messages.

**Size.** Large. Ship local session diagnostics ahead of protocol logout support.

## Repeatability and collaboration

### F13 — Claim-rule playground

**Value.** Develop rules against a captured test before changing live sign-in policy.

**Initial scope.** Evaluate draft rules against stored verified claims. Add typed
number, array, absence, and logical conditions as real scenarios require them.
Preview affected saved examples before publishing a policy change.

**Acceptance.** Editing a draft leaves the active policy intact. Tests explain
missing values, types, array matching, and expected denials. Published rule
revisions are attached to later runs.

**Size.** Medium. Builds on the current assertions engine and F03.

### F14 — Synthetic IdP and failure fixtures

**Value.** Practice protocol troubleshooting and verify rejection behavior on demand.

**Initial scope.** Turn the existing signed SAML and mock OIDC test utilities into
an isolated test service. Provide expired token, wrong audience, wrong issuer,
invalid signature, missing claim, and key rollover fixtures.

**Acceptance.** Each fixture has an expected outcome and exercises the normal
verification path. Synthetic identities and keys are confined to test profiles.

**Size.** Large. Reuse the current automated fixtures before building a UI.

### F15 — Automated regression runner

**Value.** Detect an SSO regression after a deployment or configuration change.

**Initial scope.** Run saved scenarios against the synthetic IdP using a scoped,
revocable test credential. Export machine-readable and JUnit reports for CI.
Allow a human-completed live Entra run to be attached to a release checklist.

**Acceptance.** CI fails on an unexpected accept or reject, stores the profile
version, and produces a report without private keys or reusable tokens.

**Size.** Large. Depends on F05 and F14. Live Entra interaction needs its own
supported automation approach where organizational policy permits it.

### F16 — Redacted support reports

**Value.** Share a reproducible problem with a teammate or provider support.

**Initial scope.** Export a report with request settings, sanitized result,
validation checks, rule outcomes, and profile version. Preview redactions and
allow the user to remove additional fields before download.

**Acceptance.** Default exports remove tokens, cookies, private keys, client
secrets, and configured personal fields. Redactions preserve useful structure
and are checked in nested values and XML.

**Size.** Medium. Uses F01 and F03. Start with a downloadable report.

### F17 — Configuration audit and reproducible setup bundles

**Value.** Explain who changed a setting and reproduce a known setup elsewhere.

**Initial scope.** Record owner and admin changes with actor, time, and sanitized
diff. Export named profiles and rules as versioned configuration bundles with
secret references. Preview environment-specific URL changes during import.

**Acceptance.** A bundle round-trip preserves rules and settings. Secret values
are supplied separately. Audit records identify role grants and revocations.

**Size.** Large. Depends on F03. Configuration audit can ship first.

## Later candidates

### F18 — Searchable history, baselines, and retention controls

**Value.** Find an older result and keep selected evidence for a release review.

**Initial scope.** Filter and paginate by protocol, profile, outcome, scenario,
and date. Pin sanitized baseline results and add explicit retention and deletion
controls. Aggregate counts by failure category as history grows.

**Acceptance.** Older matching results remain discoverable beyond the current
100-row limit. Baseline retention and deletion behavior is visible to owners.

**Size.** Medium. Benefits from F01, F03, and F16.

### F19 — Browser and concurrent sign-in diagnostics

**Value.** Understand sign-in failures caused by browser state and parallel tabs.

**Initial scope.** Exercise two simultaneous flows, missing or blocked cookies,
expired callbacks, cross-site SAML POST, and back-button navigation. Show which
correlation cookie was expected and whether it arrived. Extend state storage
to support independent outstanding flows if needed.

**Acceptance.** Two tabs either complete independently or receive a clear restart
instruction. The report records observed browser behavior and cookie attributes.

**Size.** Medium. Uses F01 and a repeatable browser test suite.

### F20 — IdP-initiated SAML experiment

**Value.** Test launch behavior from an enterprise application portal or My Apps.

**Initial scope.** Add a separately enabled diagnostic destination for unsolicited
SAML responses, with its own trust and replay requirements and clear evidence
capture. Evaluate membership behavior in a later design decision.

**Acceptance.** The diagnostic flow validates signature, issuer, audience,
destination, time bounds, and response replay rules. Its route and enabled state
are explicit in configuration.

**Size.** Large. Requires a protocol review because the current flow binds each
response to a preceding request and browser state.

### F21 — SCIM provisioning test endpoint

**Value.** Test provisioning, group membership, and deprovisioning alongside SSO.

**Initial scope.** Add a sandbox SCIM 2.0 Users and Groups endpoint, scoped
provisioning tokens, request history, and fixtures for create, update, disable,
pagination, and retry behavior.

**Acceptance.** Entra provisions a test user and group, retries without duplicate
records, and disables the user with the documented effect on test access.

**Size.** Large. A substantial expansion into identity lifecycle testing.

### F22 — API authorization test target

**Value.** Explore delegated scopes and application roles alongside interactive SSO.

**Initial scope.** Offer a dedicated test API audience and explain token type,
issuer, audience, delegated scopes, application roles, and expected endpoint
access. Add client-credentials examples and optional delegated API scenarios.

**Acceptance.** A token for another API is rejected. Delegated and app-only
examples produce the expected endpoint decisions with traceable evidence.

**Size.** Large. Requires separate resource-server registration and trust design.

## Code references used for this review

- [SAML configuration and diagnostic records](../db/schema.ts)
- [OIDC request generation](../app/sp/[workspaceId]/oidc/initiate/route.ts)
- [SAML request generation](../app/sp/[workspaceId]/saml/initiate/route.ts)
- [OIDC callback](../app/sp/[workspaceId]/oidc/callback/route.ts)
- [SAML callback](../app/sp/[workspaceId]/saml/acs/route.ts)
- [History query](../app/history/page.tsx)
- [Claim assertion engine](../lib/assertions.ts)
- [Local sign-out](../app/workspace/sign-out/route.ts)
- [Signed protocol test fixtures](../scripts/qa-workspace-sso.ts)
