import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { hostedDatabaseCredentials } from "../lib/hosted-database.mjs";

const migrationsUrl = new URL("../db/migrations/", import.meta.url);

export function deploymentCredentials(env, expectedOrigin, expectedDatabaseHost) {
  const credentials = hostedDatabaseCredentials(env);
  if (credentials.host !== expectedDatabaseHost) throw new Error("Database host does not match the intended deployment target.");
  const origin = (env.AUTH_URL ?? env.NEXTAUTH_URL ?? "").replace(/\/$/, "");
  if (!origin.startsWith("https://") || origin !== expectedOrigin || new URL(origin).origin !== origin) {
    throw new Error("AUTH_URL or NEXTAUTH_URL must match the intended canonical HTTPS origin.");
  }
  for (const key of ["OIDC_SECRET_KEY", "SP_PRIVATE_KEY_ENC_KEY"]) {
    if (!/^[a-f0-9]{64}$/i.test(env[key] ?? "")) throw new Error(`${key} must contain 64 hex characters.`);
  }
  if (!(env.AUTH_SECRET ?? env.NEXTAUTH_SECRET)?.trim()) throw new Error("Set AUTH_SECRET or NEXTAUTH_SECRET.");
  const githubClientId = env.GITHUB_CLIENT_ID?.trim() || env.AUTH_GITHUB_ID?.trim();
  const githubClientSecret = env.GITHUB_CLIENT_SECRET?.trim() || env.AUTH_GITHUB_SECRET?.trim();
  if (!githubClientId) throw new Error("Set GITHUB_CLIENT_ID or AUTH_GITHUB_ID for the intended environment.");
  if (!githubClientSecret) throw new Error("Set GITHUB_CLIENT_SECRET or AUTH_GITHUB_SECRET for the intended environment.");
  if (!env.CRON_SECRET?.trim()) throw new Error("Set CRON_SECRET for the intended environment.");
  return credentials;
}

export async function checkDeploymentSchema(client) {
  const { entries } = JSON.parse(await readFile(new URL("meta/_journal.json", migrationsUrl), "utf8"));
  const latest = entries.at(-1);
  const snapshot = JSON.parse(await readFile(new URL(`meta/${String(latest.idx).padStart(4, "0")}_snapshot.json`, migrationsUrl), "utf8"));
  const tables = Object.values(snapshot.tables);
  const metadata = await client.batch([
    { sql: "SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = '__drizzle_migrations'" },
    ...tables.map(table => ({ sql: "SELECT name FROM pragma_table_info(?)", args: [table.name] })),
  ], "read");
  const [journal, ...columns] = metadata;
  const missing = tables.flatMap((table, index) => {
    const present = new Set(columns[index].rows.map(row => row.name));
    return Object.keys(table.columns).filter(column => !present.has(column)).map(column => `${table.name}.${column}`);
  });
  if (missing.length) throw new Error(`The target database is missing required schema. First missing columns: ${missing.slice(0, 8).join(", ")}.`);
  if (!journal.rows.length) throw new Error("The schema exists but the Drizzle migration journal is missing. Review the schema-push or manual migration history before running db:migrate.");

  const expected = readMigrationFiles({ migrationsFolder: fileURLToPath(migrationsUrl) });
  const applied = await client.execute("SELECT hash, created_at FROM __drizzle_migrations ORDER BY created_at");
  const alreadyApplied = new Map(applied.rows.map(row => [Number(row.created_at), row.hash]));
  const unverified = expected.filter(migration => alreadyApplied.get(migration.folderMillis) !== migration.hash);
  if (unverified.length) throw new Error("The Drizzle journal does not match the checked-in migration chain. Reconcile its history before deploying.");
  return latest.tag;
}

async function main() {
  const [origin, databaseHost, ...extra] = process.argv.slice(2);
  if (!origin || !databaseHost || extra.length) throw new Error("Usage: npm run deploy:check -- <canonical-https-origin> <turso-host>");
  const credentials = deploymentCredentials(process.env, origin, databaseHost);
  let client;
  try {
    client = createClient(credentials);
    const migration = await checkDeploymentSchema(client).catch(error => {
      if (error instanceof Error && error.name === "LibsqlError") throw new Error("The read-only schema check could not query the intended database. Verify access and connectivity.");
      throw error;
    });
    console.log(`Deployment configuration and database schema verified through ${migration}.`);
  } finally {
    client?.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error instanceof Error && error.name === "Error" ? error.message : "Deployment readiness check failed. Verify the database credentials and connectivity.");
    process.exitCode = 1;
  });
}
