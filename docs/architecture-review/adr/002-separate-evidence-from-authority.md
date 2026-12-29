# ADR 002 · Separate diagnostic evidence from session authority

**Status:** proposed for maintainer acceptance. **Context:** the OIDC inspector renders mixed-source claims as a decoded ID token. Staged comparisons increase the cost of losing source information.

**Decision:** protocol-specific verification produces the principal for session policy. Diagnostic evidence carries source, verification status, issuer, configuration version, decision timestamp and retention deadline as applicable. Model unknown explicitly. Accept evidence for display even when it cannot support a session. Do not store reusable bearer tokens to implement provenance.

**Alternative:** label existing records as merged without changing storage. This is low-risk for old rows but cannot support accurate new comparisons. Retaining every original response would enable reconstruction but expands sensitive storage and still requires recording how each field was used.

**Migration:** read legacy rows as mixed, write new evidence additively, test simultaneous readers and avoid speculative backfill. Apply a shared presenter to inspector and comparisons after staged profile compatibility checks. Gate enforcement changes on independent signed-fixture review. [LAB-01](../03-security-findings.md)
