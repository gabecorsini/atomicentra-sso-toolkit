# ADR 001 · Keep one web deployment

**Status:** proposed for maintainer acceptance. **Context:** Workspace-scoped endpoints and a shared member session already support two protocols. Staging adds experiments within the same deployment.

**Decision:** evolve the current modular monolith. Extract workspace access, protocol verification, policy decisions and evidence persistence along existing call boundaries. Maintain one transactional database and one web release. Scope access by workspace at each boundary.

**Alternative:** a separate synthetic processing worker with independent storage permissions. This improves containment for future external credentials but adds a delivery queue, retention surface, observability and operational cost. Defer until an experiment requires independent privileges or profiling shows contention.

**Migration:** introduce typed results at one callback, keep existing URLs/cookies and compare decision fixtures before applying to the other. Preserve old rows via additive migrations. Roll back readers only after verifying mixed-version support. Revisit once SCIM or workload experiments need independent access. [Target architecture](../05-target-state-architecture.md)
