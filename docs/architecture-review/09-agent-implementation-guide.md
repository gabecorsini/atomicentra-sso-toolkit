# Implementation guide

Start from staging and compare the relevant code with the immutable [review baseline](10-review-coverage-and-limitations.md). Staging has a laboratory, delegated owner and different migrations. Verify the issue still applies. Follow [CONTRIBUTING.md](../../CONTRIBUTING.md) for setup and pull requests against `staging`. Record selected work in staging's existing TODO.

1. PM records the finding, current behavior, scope, old-row compatibility and measurable result. Reviewer translates this into a validation contract before implementation.
2. Implement one independently testable change. Trace every affected entry point: admin test, public member, historical inspector, owner recovery and staged profile activation where applicable. Preserve transaction boundaries for trust edits and revision invalidation.
3. Use a workspace ID derived from the authorized principal for private reads/writes. Scope by both workspace and object in SQL. Do not derive privilege from display aliases, decoded samples, request mode or email suffix. Keep provider-specific code near its verification adapter.
4. Include migration generation and review for schema changes. Use disposable local storage for development validation. Treat stale rows and missing fields explicitly. Never include raw provider payloads, email, tokens, keys or DB dumps in handoff evidence.
5. Engineer handoff lists touched paths, assumptions, commands, exact results and residual risks. A fresh reviewer inspects code against the contract; independent code-QA records PASS/FAIL/PARTIAL for each item. Remediate and repeat failed items. Ops owns staging smoke and separate deploy approval.

**Smaller-model scope:** deterministic limiter decision and notification result handling with injected fakes, UI labels for legacy evidence, fixtures and docs under an approved contract. **Senior scrutiny required:** callback acceptance criteria, credential/account mapping, cryptographic migration, grant semantics, schema for provenance and any new external credential boundary. Use the existing missions for implemented staging features. No reimplementation from review prose.
