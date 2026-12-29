# Account cleanup and wrapping key recovery

## GitHub account cleanup

New GitHub account links retain the provider name, provider account ID, type,
and user ID. Owner recovery still uses that link. Existing database rows and
older backups may contain provider credentials.

After confirming GitHub owner recovery on the new staging build, an authorized
database operator can run a count-only rehearsal and then the cleanup against
the intended database. Use an approved backup and confirm the database target
before applying. Existing backups containing credentials follow their approved
retention and access policy. Cleanup does not revoke previously issued tokens.

```sh
./node_modules/.bin/esbuild scripts/clear-github-credentials.ts \
  --bundle --platform=node --packages=external --outfile=.next/clear-github-credentials.cjs
node .next/clear-github-credentials.cjs --dry-run
node .next/clear-github-credentials.cjs --apply
node .next/clear-github-credentials.cjs --dry-run
```

The tool requires an explicit database URL. It changes only GitHub account rows
with legacy credential values, leaves link fields intact, and reports counts.
Expect the final dry run to report zero. Verify a returning owner and a new
owner using separate staging browser sessions.

## Inactivity warnings and rate limits

The workspace cleanup job records a warning after the email provider accepts
the submission and the inactivity period still matches. Provider errors remain
eligible on the next invocation within the existing warning period. Acceptance
records submission. Verify inbox delivery separately. Concurrent invocations
can both submit before one records the warning, and a crash after submission
can allow another attempt. An outbox or provider idempotency would be needed
for a stronger delivery guarantee.

A known distributed denial from either limit takes precedence over timeout or
dependency errors. When at least one result is unavailable and neither denies,
the app uses its bounded local buckets. The local limits apply per instance and
can therefore permit a larger aggregate volume during a dependency outage.

## Wrapping key transition contract

The rehearsal in `scripts/qa-wrapping-key-restore.ts` uses fresh synthetic keys
and a disposable SQLite database. It tests backup and restore with legacy
wrappers used by the runtime, purpose-specific mixed reads, interrupted and
repeated conversion, missing and incorrect keys, tamper rejection, and restore
from the original backup. Keep the converter in the rehearsal until the
cryptographic and operations review approves a runtime contract.

1. Inventory workspace signing keys, live OIDC configurations, and saved OIDC
   profiles. The saved profile JSON can hold encrypted OIDC client secrets.
   Inventory counts and key identifiers. Keep the purpose-specific recovery keys
   separately from encrypted database backups with restricted access.
2. Rehearse restore using a representative copy and its matching keys before
   allowing writes in a new format. The backup operator owns database capture
   and retention. The secrets operator owns key custody and restore access.
   Record the recovery point, retention deadline, and owners on the change.
3. Deploy readers for legacy and versioned records before enabling new writes.
   The proposed envelope is `v1:kid:iv:tag:ciphertext` with a random 96-bit nonce,
   AES-256-GCM, a full tag, and authenticated version, purpose, and key ID.
   Select each key by purpose and key ID. Retain the legacy key during migration.
4. Convert bounded batches. Commit each row only if the encrypted value still
   matches the value read. Skip rows already at the target version, count
   conflicts and errors, and retry updated rows from their new values. For saved
   profiles, preserve every other JSON field. Compare total row counts and verify
   decryptability across all sources before retiring any key.
5. During mixed writes, a rollback release must still read both formats. A
   writer rollback can switch back to the previous key while keeping mixed
   readers. Restoring a pre-conversion snapshot for legacy-only readers requires
   a write freeze or an explicit decision about the loss of newer writes. The
   rehearsal tests restoration at that recovery point.
6. Keep old keys until all retained backups and replicas that depend on them
   expire or have been verified after conversion. Rotate one purpose at a time.
   Treat SP certificate replacement as a separate operation.

Runtime key rotation remains subject to contract approval, a representative
backup restore with operators, and rollout and rollback verification. The
rehearsal does not apply wrapping key changes to hosted data.
