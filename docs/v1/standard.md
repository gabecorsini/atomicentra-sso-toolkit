# V1 standard and roadmap

## Product promise

An Entra administrator can configure SAML or OIDC against a test workspace,
sign in as two test users, and explain the difference in the verified claims,
encryption or signing checks, and resulting test permissions. One application,
one repository, one shared workspace and evidence model, and two protocol
adapters provide the core.

## Launch scope

| Capability | V1 behavior | Acceptance |
| --- | --- | --- |
| Owner workspace | GitHub owner entry and recovery, workspace copyable test link, and clear owner versus test-user roles | An owner can recover the workspace after a test identity loses access. A foreign workspace cannot read or change it. |
| Guided Entra SAML | Show Entity ID, ACS and metadata URLs. Import Entra federation metadata. Verify SP-initiated sign-in, request/response signing settings, and optional assertion encryption. | One signed and one encrypted live test succeed. A mismatched certificate or audience gives actionable feedback. Older working configurations survive upgrade. |
| Guided Entra OIDC | Show the exact Web callback and tenant issuer. Use authorization code, PKCE, nonce, and typed request settings. | A valid code login succeeds and a cancellation produces a useful controlled failure. Claims remain separated by verified ID token and UserInfo source. |
| Claims and permissions | Compare two runs. Show name, stable subject, role/group values, missing claims and overage. Allow explicit group ID or app-role rules to drive a sandbox persona such as viewer, editor, or denied. | Two test users receive different sandbox views and see why. A missing/overage case is explained. Simulated access cannot grant workspace management or change live member configuration. |
| Preflight, result, and history | One primary setup-to-run path, configuration version, trust verdict, policy verdict, encryption/signing evidence, and recent runs. Existing public paste decoders remain available. | The tester can distinguish decoded content, verified evidence, and effective permissions and rerun from the failure screen. History is usable on mobile. |
| Data lifecycle | Seven-day redacted run summaries, explicitly saved detailed test evidence up to 24 hours, user deletion, and full claims in the active verified result as needed. | A routine member run persists no raw assertion or reusable token. Expired or deleted evidence is inaccessible even before physical cleanup. |
| Supported provider | Commercial Microsoft Entra receives the full launch matrix. GCC High ships as verified only if its own tenant tests pass. Previously accepted issuer data remains readable. | Record exact tenant cloud, app registration and association to a test case. Existing generic configuration can appear under advanced settings as unverified compatibility until its own matrix passes. |

V1 group experiments use verified claim values and exact stable group IDs.
Treat group overage as unknown unless separately resolved. Keep experimental
mapping outside workspace management authorization. Existing delegated roles
must be reviewed and preserved for current workspaces with explicit
migration, rollback, and revocation tests. New workspaces default to one
management owner. Existing laboratory controls can live under **Advanced**.
Keep profile switching out of the basic path until diagnostics can use a
profile without replacing the member configuration.

Prefer browser-only paste decoding for raw samples. The guided result should
show enough redacted data to explain a failed check and explain where to find
Entra's correlation ID. An unknown claim or incomplete flow stays visibly
unknown. Full verified payloads should be visible only to the appropriate
test principal within the documented retention window.

## Roadmap and exit gates

| Order | Deliverable | Exit |
| --- | --- | --- |
| 1 | Establish operational control | Confirm owner access, plan and spend inventory, environment isolation, commit approval and deployment control, migration readiness, and restore rehearsal. Resolve A01–A05 and A12. |
| 2 | Consolidate V1 surfaces | Shared SAML/OIDC setup and result patterns, mobile run/history, accessible navigation, standardized diagnostic status, and protected evidence retention. |
| 3 | Complete Entra test scenarios | Signed and encrypted SAML, code-flow OIDC, comparison, verified app-role and group personas, missing/overage case, and owner recovery. Record host and browser evidence. |
| 4 | Release V1 baseline | Complete both promotion gates, measure performance and spend, verify public onboarding, and have the owner restore and deploy from the handbook. |
| 5 | Expand protocol/provider coverage | Run GCC High live acceptance if deferred. Then test Okta OIDC and SAML. Add saved scenarios, test-only profile selection, and support exports once data retention and source provenance are established. |
| 6 | Evaluate adjacent experiments | Investigate CAE against a supported resource and approved test tenant, key rollover, explicit logout experiments, then SCIM/workload features with scoped credentials. Each needs its own contract and spend estimate. |

Existing work is tracked in the [staging TODO](../TODO.md). Unselected ideas
remain available in the [feature backlog](../FEATURE-BACKLOG.md).
