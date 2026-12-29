# Target-state architecture

Adopt a modular monolith. Keep one deployment, one transactional store and the existing workspace URL space. The extraction boundary should be the point where data gains authority.

| Boundary | Owns | Interface / constraint |
|---|---|---|
| Workspace and access | Owner, member, delegation, provider revision, revocation | Resolve a typed principal per request. Query by workspace plus object ID. Keep owner-only operations explicit. |
| Federation | SAML SP and OIDC RP transactions | Each adapter owns initiation, callback binding and protocol-specific validation. Return a verified subject with issuer, protocol, subject and narrowly selected authorization claims. |
| Policy | Rule inputs, exact role and local grant decision | Pure evaluation plus workspace-scoped session issuance. Preserve original claim names and distinguish local assignment from provider claims. |
| Evidence | Diagnostics, per-field provenance, redaction, retention and comparisons | A verified result can generate an evidence record. A pasted or reloaded evidence record cannot issue a session. Readers support older rows with unknown provenance. |
| Experiments | Objective, prerequisites, configuration version, run and interpretation | Start with the staged profile/run design. Introduce a second implementation before generalizing an adapter contract. |
| Operations | Provider credentials, wrapping keys, cleanup, quotas and operational events | Keep secrets out of snapshots and alerts. Use expiry indexes and bounded batches after measuring query plans and row counts. |

Introduce typed workspace-scoped attempt lookup and an explicit protocol result at the next touched read/write path. Replace session casts incrementally. Prefer one setup form per protocol: `app/oidc/OidcConfigForm.tsx` and `app/oidc/setup/page.tsx` each maintain field validation and submission. Consolidate only after documenting both entry points and staged options. Move runtime replay-table DDL/index creation into a forward migration after parity testing old and fresh databases. Avoid a generic IAM policy language, plug-in loader, protocol-neutral token class or service per protocol.

**Viable alternative.** Keep identity enforcement and sessions in the web application and move expensive, synthetic experiment processing to a separate worker. A worker can have independent quotas and no session-writing permission, at the price of queue authentication, privacy-sensitive payloads, retries and two deployments. Start with a narrow typed job and synthetic data if measurements show XML/report generation dominates cost or SCIM/workload features require a distinct credential boundary. A general microservice rewrite would move the existing trust problems across a network.

For modest traffic, track DB reads per protected page, callback duration by protocol, XML CPU, egress volume, attempts per workspace, cleanup backlog and limiter fallback rate. Set initial budgets from measured staging data. Metadata caching should have a short bounded lifetime, workspace/config-version key, size bound and defined emergency key invalidation. Pinning stale keys to save an outbound request changes trust. Store high-cardinality diagnostic details in short-lived workspace storage, limit metrics to coarse categories, and exercise encrypted restore and key rollback privately. [ADR 001](adr/001-keep-one-deployment.md) · [ADR 002](adr/002-separate-evidence-from-authority.md)
