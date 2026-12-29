import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { hostedDatabaseCredentials } from "../lib/hosted-database.mjs";

const baseline = "0008_diagnostic_retention";
const journalTable = "__drizzle_migrations";
const migrationsUrl = new URL("../db/migrations/", import.meta.url);
const tables = `type = 'table' AND name NOT GLOB 'sqlite_*' AND name <> '${journalTable}'`;
const journalSql = `CREATE TABLE IF NOT EXISTS ${journalTable} (
  id SERIAL PRIMARY KEY,
  hash text NOT NULL,
  created_at numeric
)`;

async function migrationPlan() {
  const { entries } = JSON.parse(await readFile(new URL("meta/_journal.json", migrationsUrl), "utf8"));
  if (entries.at(-1)?.tag !== baseline) {
    throw new Error(`Use the V1 checkout whose migration chain ends at ${baseline}.`);
  }
  const migrations = readMigrationFiles({ migrationsFolder: fileURLToPath(migrationsUrl) });
  const statements = migrations.flatMap(migration => migration.sql.map(sql => sql.trim()).filter(Boolean));
  if (statements.some(sql => !/^(?:CREATE\s+(?:TABLE|(?:UNIQUE\s+)?INDEX)\s|ALTER\s+TABLE\s+\S+\s+ADD\s+(?:COLUMN\s+)?)/i.test(sql))) {
    throw new Error("The baseline contains a migration that requires review beyond schema comparison.");
  }
  return { migrations, statements };
}

function normalizedDefault(value) {
  const token = value?.trim();
  if (/^\(?\s*(?:true|false|[01])\s*\)?$/i.test(token ?? "")) {
    return /true|1/i.test(token) ? "1" : "0";
  }
  if (/^\(?\s*unixepoch\(\)\s*\*\s*1000\s*\)?$/i.test(token ?? "")) return "unixepoch()*1000";
  return token ?? null;
}

async function inspectSchema(db) {
  const [objects, columns, foreignKeys, indexes] = await db.batch([
    { sql: `SELECT name, type, sql FROM sqlite_schema WHERE (${tables}) OR type IN ('trigger','view')` },
    { sql: `WITH tables AS (SELECT name FROM sqlite_schema WHERE ${tables})
      SELECT t.name AS table_name, p.name, upper(p.type) AS type, p."notnull" AS required,
        p.dflt_value, p.pk, p.hidden
      FROM tables t JOIN pragma_table_xinfo(t.name) p` },
    { sql: `WITH tables AS (SELECT name FROM sqlite_schema WHERE ${tables})
      SELECT t.name AS table_name, f.seq, f."table" AS target, f."from" AS source_column,
        f."to" AS target_column, f.on_update, f.on_delete, f.match
      FROM tables t JOIN pragma_foreign_key_list(t.name) f` },
    { sql: `WITH tables AS (SELECT name FROM sqlite_schema WHERE ${tables})
      SELECT t.name AS table_name, i.name, i."unique" AS is_unique, i.origin, i.partial,
        x.seqno, x.name AS column_name, x.desc, upper(x.coll) AS collation
      FROM tables t JOIN pragma_index_list(t.name) i JOIN pragma_index_xinfo(i.name) x
      WHERE x.key = 1` },
  ]);
  return {
    objects: objects.rows.map(({ name, type, sql }) => ({
      name, type,
      // Baseline tables use simple declarative DDL. These clauses need a separate review.
      special: /\b(?:CHECK|DEFERRABLE|AUTOINCREMENT|COLLATE|STRICT|GENERATED|WITHOUT\s+ROWID|ON\s+CONFLICT)\b/i.test(sql ?? ""),
    })),
    columns: columns.rows.map(row => ({ ...row, dflt_value: normalizedDefault(row.dflt_value) })),
    foreignKeys: foreignKeys.rows.map(row => ({ ...row })),
    indexes: indexes.rows.map(row => ({ ...row })),
  };
}

function compareSchema(expected, target) {
  const differences = [];
  function compare(expectedRows, targetRows, label) {
    const encodedExpected = new Set(expectedRows.map(row => JSON.stringify(row)));
    const encodedTarget = new Set(targetRows.map(row => JSON.stringify(row)));
    for (const row of expectedRows) {
      if (!encodedTarget.has(JSON.stringify(row))) differences.push(`Expected ${label(row)}`);
    }
    for (const row of targetRows) {
      if (!encodedExpected.has(JSON.stringify(row))) differences.push(`Unexpected ${label(row)}`);
    }
  }
  if (expected.objects.some(row => row.special) || expected.indexes.some(row => row.partial || !row.column_name)) {
    throw new Error("The baseline contains a constraint or index expression that requires manual comparison.");
  }
  compare(expected.objects, target.objects, row => `${row.type} ${row.name}${row.special ? " with additional DDL clauses" : ""}`);
  compare(expected.columns, target.columns, row => `column definition ${row.table_name}.${row.name}`);
  compare(expected.foreignKeys, target.foreignKeys, row => `foreign key ${row.table_name}.${row.source_column}`);
  const requiredIndexes = new Set(expected.indexes.map(row => row.name));
  // Extra non-unique indexes, including the app's runtime SAML indexes, do not constrain writes.
  const relevantIndexes = target.indexes.filter(row => row.is_unique || requiredIndexes.has(row.name));
  compare(expected.indexes, relevantIndexes, row => `index definition ${row.table_name}.${row.name}`);
  return [...new Set(differences)];
}

export async function reconcileMigrationJournal(client, { apply = false } = {}) {
  const { migrations, statements } = await migrationPlan();
  const reference = createClient({ url: "file::memory:" });
  let expected;
  try {
    await reference.batch(statements, "write");
    expected = await inspectSchema(reference);
  } finally {
    reference.close();
  }

  // Keep the schema check, empty-journal check, and inserts in the same transaction.
  const tx = await client.transaction(apply ? "write" : "read");
  try {
    const differences = compareSchema(expected, await inspectSchema(tx));
    if (differences.length) throw new Error(`Schema differs from ${baseline}:\n${differences.join("\n")}`);

    const existing = await tx.execute({
      sql: "SELECT name FROM sqlite_schema WHERE type = 'table' AND name = ?",
      args: [journalTable],
    });
    const { rows } = existing.rows.length
      ? await tx.execute(`SELECT hash, created_at FROM ${journalTable} ORDER BY created_at`)
      : { rows: [] };
    if (rows.length === migrations.length && rows.every((row, index) => (
      row.hash === migrations[index].hash && Number(row.created_at) === migrations[index].folderMillis
    ))) return { status: "current", baseline, count: rows.length };
    if (rows.length) throw new Error("The migration journal has existing entries that differ from the full baseline. Review its history before changing it.");
    if (!apply) return { status: "ready", baseline, count: migrations.length };

    await tx.batch([
      { sql: journalSql },
      ...migrations.map(migration => ({
        sql: `INSERT INTO ${journalTable} (hash, created_at) VALUES (?, ?)`,
        args: [migration.hash, migration.folderMillis],
      })),
    ]);
    await tx.commit();
    return { status: "recorded", baseline, count: migrations.length };
  } finally {
    tx.close();
  }
}

async function main() {
  const [host, flag, ...rest] = process.argv.slice(2);
  if (!host || (flag && flag !== "--apply") || rest.length) {
    throw new Error("Usage: npm run db:reconcile-journal -- <verified-turso-host> [--apply]");
  }
  const credentials = hostedDatabaseCredentials();
  if (credentials.host !== host) throw new Error("Database host does not match the intended Turso target.");
  const client = createClient(credentials);
  try {
    const result = await reconcileMigrationJournal(client, { apply: flag === "--apply" });
    if (result.status === "ready") console.log(`Schema matches ${result.baseline}. Dry run complete. ${result.count} migration records can be written after backup verification.`);
    if (result.status === "recorded") console.log(`Recorded ${result.count} entries through ${result.baseline}.`);
    if (result.status === "current") console.log(`All ${result.count} migration records already match ${result.baseline}.`);
  } finally {
    client.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error instanceof Error && error.name === "Error" ? error.message : "Migration journal check failed. Verify database access and connectivity.");
    process.exitCode = 1;
  });
}
