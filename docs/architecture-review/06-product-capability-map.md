# Product capability map

Organize the product around a repeatable experiment: choose a workspace and learning objective, configure a trust, run a sign-in, inspect evidence, then change one input and compare. Keep owner setup, member sign-in and offline inspection visibly distinct.

| Capability | Main baseline | Integration / product decision |
|---|---|---|
| Onboarding | GitHub owner creates one workspace; DNS alias optional | Offer a first successful test using an explicit Entra registration or enterprise-app walkthrough. Surface issuer, client/entity ID, redirect/ACS and who must configure each side. |
| Federation | SAML and OIDC initiators, metadata/discovery, callbacks | Preserve protocol-specific terminology. Staging adds request controls, preflight, profiles, GCC High and Okta guidance; use existing human acceptance scenarios. |
| Inspection | Free browser decoder, admin attempts/history, SAML raw data, OIDC rule summaries | Display phase, source, verification method, scope and expiry. Keep an advanced raw view and a short beginner explanation. Fix LAB-01 before relying on comparisons. |
| Authorization | Required rules, audit/block, local assignment plus IdP role | Teach four outcomes independently: provider authentication, rule decision, local grant, session lifetime. Show why an authenticated member can still be denied. |
| PIM / conditional access | Token claims and session state are observable | Staging adds guided diagnostics. Compare pre-activation, fresh sign-in and old session. A directory or policy verdict requires corroborating external evidence. |
| Delegation and recovery | Owner-only trust changes, narrower member administration | Staging expands delegated owner and email sign-in. Review grants, recovery, role withdrawal and mixed-cookie precedence before promotion. |
| Provisioning | No SCIM service on main | Optional isolated SCIM resource simulator with scoped credentials, synthetic users and idempotent create/update/deactivate. Start with a disposable directory separate from real workspace membership. |
| Workload / delegated authority | Outside baseline interactive principal model | Separate opt-in module or project with its own audience, permissions and retention. Never infer a human member from a client credential. |
| General offensive tooling, IdP replacement, production provisioning | Outside educational remit | No product dependency. Defer live tenant mutation, arbitrary third-party code and autonomous policy changes. |

For newcomers show one next setup action and safe correction per failure. For experts expose claim source, expected/actual context, config version and timing. Audit success/error announcements, focus return after redirects, keyboard expansion of raw views, contrast and non-color pass/fail text. These accessibility items require rendered verification. A stable preview and two nonproduction identities are prerequisites for the full learning-path review.
