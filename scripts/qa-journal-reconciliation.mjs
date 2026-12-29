import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { checkDeploymentSchema } from "./deployment-readiness.mjs";
import { reconcileMigrationJournal } from "./reconcile-migration-journal.mjs";

const migrations = readMigrationFiles({ migrationsFolder: "db/migrations" });
const root = await mkdtemp(join(tmpdir(), "atomic-v1-journal-"));
const client = createClient({ url: `file:${join(root, "fixture.db")}` });
try {
  // Match production's repair order and the indexes created by SAML at runtime.
  const statements = migrations.flatMap(migration => migration.sql);
  const policy = statements.find(sql => sql.includes("`saml_request_states` ADD `policy_revision`"));
  const retention = statements.find(sql => sql.includes("ADD `details_saved`"));
  assert(policy && retention);
  const base = migrations.slice(0, 6).flatMap(migration => migration.sql);
  const repair = statements.slice(base.length).filter(sql => sql !== policy && sql !== retention);
  await client.batch([...base, policy, retention, ...repair], "write");
  await client.batch([
    "CREATE TABLE __drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)",
    "CREATE INDEX idx_saml_request_states_lookup ON saml_request_states (workspace_id, request_id, consumed_at)",
    "CREATE INDEX idx_saml_request_states_created ON saml_request_states (workspace_id, created_at)",
    "INSERT INTO users (id) VALUES ('fixture-owner')",
    "INSERT INTO workspaces (id, user_id, name, slug, public_key_pem, private_key_encrypted) VALUES ('fixture-workspace', 'fixture-owner', 'Fixture', 'fixture', 'fixture-pubkey', 'fixture-wrapped-key')",
    "INSERT INTO saml_configs (id, workspace_id, idp_metadata_xml) VALUES ('fixture-saml', 'fixture-workspace', 'fixture-metadata')",
  ], "write");

  const records = async () => (await client.execute("SELECT count(*) AS count FROM __drizzle_migrations")).rows[0].count;
  assert.equal((await reconcileMigrationJournal(client)).status, "ready");
  assert.equal(await records(), 0);

  await client.execute("DROP INDEX workspace_member_identity");
  await assert.rejects(reconcileMigrationJournal(client, { apply: true }), /workspace_members\.workspace_member_identity/);
  assert.equal(await records(), 0);
  await client.execute("CREATE UNIQUE INDEX workspace_member_identity ON workspace_members (workspace_id, protocol, issuer, subject)");

  await client.execute("INSERT INTO __drizzle_migrations (hash, created_at) VALUES ('fixture-conflict', 1)");
  await assert.rejects(reconcileMigrationJournal(client, { apply: true }), /existing entries/);
  assert.equal(await records(), 1);
  await client.execute("DELETE FROM __drizzle_migrations");

  assert.equal((await reconcileMigrationJournal(client, { apply: true })).status, "recorded");
  assert.equal(await records(), migrations.length);
  assert.equal(await checkDeploymentSchema(client), "0008_diagnostic_retention");
  assert.equal((await reconcileMigrationJournal(client, { apply: true })).status, "current");
  assert.equal((await client.execute("SELECT idp_metadata_xml FROM saml_configs")).rows[0].idp_metadata_xml, "fixture-metadata");
  // Drizzle recognizes the reconciled journal and does not replay the schema.
  await migrate(drizzle(client), { migrationsFolder: "db/migrations" });
  assert.equal(await records(), migrations.length);
} finally {
  client.close();
  await rm(root, { recursive: true, force: true });
}
console.log("Migration journal dry run, mismatch refusal, atomic baseline, and subsequent Drizzle migration passed.");
