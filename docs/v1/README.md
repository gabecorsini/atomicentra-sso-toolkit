# AtomicEntra V1 handbook

AtomicEntra V1 helps an Entra administrator answer three questions in a test
workspace. What did the provider send? What did the app verify? What experience
would a user get under the selected access policy?

Start with the audit and V1 scope. Use the release and operations guides when
making changes or recovering the hosted service.

| Document | Use it for |
| --- | --- |
| [Codebase audit](audit.md) | Verified baseline, findings, release blockers, and evidence limits |
| [V1 standard and roadmap](standard.md) | What ships, how to accept it, and the order of follow-on work |
| [Design framework](design.md) | Navigation, interaction patterns, accessibility, and phone experience |
| [Security and engineering](engineering.md) | Coding rules, threat boundaries, CI and release test matrix |
| [Architecture and infrastructure](infrastructure.md) | System diagrams, environment boundaries, cost ceiling, and reliability |
| [Operator runbook](operations.md) | Deploy, roll back, manage DNS and secrets, restore data, and troubleshoot |
| [User setup guide](quickstart.md) | Guided Entra SAML and OIDC tests with claims, encryption, and access experiments |

These are proposed V1 standards. The audit identifies which behaviors exist now
and which require implementation. The repository's staging human tests and the
earlier architecture review provide detailed supporting evidence.
[Staging tests](../HUMAN-TESTING.md) · [Architecture review](../architecture-review/00-executive-assessment.md)

The handbook is maintained on the private repository's staging branch. See the [operator runbook](operations.md) for owner-approved Vercel deployments.
