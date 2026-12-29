import assert from "node:assert/strict";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { checkDeploymentSchema, deploymentCredentials } from "./deployment-readiness.mjs";

const databaseHost = "staging-db.example.test";
const origin = "https://staging.example.test";
const env = {
  ...process.env,
  TURSO_DATABASE_URL: `libsql://${databaseHost}`,
  TURSO_AUTH_TOKEN: "fixture-db-token",
  AUTH_URL: origin,
  GITHUB_CLIENT_ID: "fixture-client",
  GITHUB_CLIENT_SECRET: "fixture-client-secret",
  CRON_SECRET: "fixture-cron-secret",
};
assert.equal(deploymentCredentials(env, origin, databaseHost).host, databaseHost);
assert.throws(() => deploymentCredentials({ ...env, TURSO_DATABASE_URL: "file:local.db" }, origin, databaseHost), /hosted libSQL or HTTPS/);
assert.throws(() => deploymentCredentials(env, origin, "production-db.example.test"), /database host/i);
assert.throws(() => deploymentCredentials(env, "https://production.example.test", databaseHost), /canonical HTTPS origin/);
assert.throws(() => deploymentCredentials({ ...env, OIDC_SECRET_KEY: "invalid" }, origin, databaseHost), /OIDC_SECRET_KEY/);
const authGithubEnv = {
  ...env,
  GITHUB_CLIENT_ID: "",
  GITHUB_CLIENT_SECRET: "",
  AUTH_GITHUB_ID: "fixture-auth-github-id",
  AUTH_GITHUB_SECRET: "fixture-auth-github-secret",
};
assert.equal(deploymentCredentials(authGithubEnv, origin, databaseHost).host, databaseHost);
assert.throws(
  () => deploymentCredentials({ ...authGithubEnv, AUTH_GITHUB_ID: "", AUTH_GITHUB_SECRET: "" }, origin, databaseHost),
  /GITHUB_CLIENT_ID or AUTH_GITHUB_ID/,
);

const temporary = await mkdtemp(join(tmpdir(), "atomic-upgrade-"));
const previousMigrations = join(temporary, "previous");
const client = createClient({ url: `file:${join(temporary, "previous.db")}` });
try {
  await mkdir(join(previousMigrations, "meta"), { recursive: true });
  const journal = JSON.parse(await readFile("db/migrations/meta/_journal.json", "utf8"));
  const previous = journal.entries.filter(entry => entry.idx <= 5);
  await writeFile(join(previousMigrations, "meta/_journal.json"), JSON.stringify({ ...journal, entries: previous }));
  await Promise.all(previous.map(entry => copyFile(`db/migrations/${entry.tag}.sql`, join(previousMigrations, `${entry.tag}.sql`))));
  await migrate(drizzle(client), { migrationsFolder: previousMigrations });
  await client.batch([
    "INSERT INTO users (id) VALUES ('owner')",
    "INSERT INTO workspaces (id, user_id, name, slug, public_key_pem, private_key_encrypted) VALUES ('workspace', 'owner', 'Older workspace', 'legacy', 'fixture-public-key', 'fixture-wrapped-key')",
    "INSERT INTO workspace_members (id, workspace_id, protocol, issuer, subject, display_name, username, admin_assigned) VALUES ('admin', 'workspace', 'saml', 'issuer', 'subject', 'Admin', 'admin', 1)",
    "INSERT INTO saml_configs (id, workspace_id, sign_requests) VALUES ('saml', 'workspace', 0)",
    "INSERT INTO oidc_configs (id, workspace_id, issuer_url, client_id, client_secret_encrypted) VALUES ('oidc', 'workspace', 'https://idp.example.test', 'fixture-client', 'fixture-wrapped-secret')",
    "INSERT INTO auth_attempts (id, workspace_id, protocol, claims_json) VALUES ('run', 'workspace', 'saml', '{\"role\":\"fixture\"}')",
  ], "write");
  await assert.rejects(checkDeploymentSchema(client), /missing required schema/);
  await migrate(drizzle(client), { migrationsFolder: "db/migrations" });
  assert.equal(await checkDeploymentSchema(client), journal.entries.at(-1).tag);
  const retained = await client.execute(`
    SELECT w.user_id, w.private_key_encrypted, m.admin_assigned, m.owner_assigned,
           s.sign_requests, o.client_secret_encrypted, a.claims_json, a.validation_status
    FROM workspaces w JOIN workspace_members m ON m.workspace_id = w.id
    JOIN saml_configs s ON s.workspace_id = w.id JOIN oidc_configs o ON o.workspace_id = w.id
    JOIN auth_attempts a ON a.workspace_id = w.id
  `);
  assert.deepEqual(retained.rows.map(row => Array.from(row)), [["owner", "fixture-wrapped-key", 1, 0, 0, "fixture-wrapped-secret", '{"role":"fixture"}', "legacy"]]);
  await client.execute("DROP TABLE __drizzle_migrations");
  await assert.rejects(checkDeploymentSchema(client), /migration journal is missing/);
} finally {
  client.close();
  await rm(temporary, { recursive: true, force: true });
}
console.log("Hosted target checks and migration from a populated pre-V1 database passed.");
