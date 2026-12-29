/**
 * VC-7b: prove the new authorize_url / token_url columns are present and queryable
 * after migrations apply. This is the schema-only complement to qa-vc7-saml-smoke.
 */
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { oidcConfigs } from "../db/schema";
import { sql } from "drizzle-orm";

async function main() {
  // Use a temp file DB so we exercise the real migration SQL, not in-memory drift.
  const url = `file:/tmp/qa-vc7b-${Date.now()}.db`;
  const client = createClient({ url });
  // Disable FK enforcement so we can insert oidc_configs without seeding workspaces.
  await client.execute("PRAGMA foreign_keys = OFF");
  const db = drizzle(client);

  // Apply both migrations in order.
  const fs = await import("node:fs/promises");
  const path = await import("node:path");
  const migDir = path.resolve(process.cwd(), "db/migrations");
  const files = (await fs.readdir(migDir)).filter((f) => f.endsWith(".sql")).sort();

  for (const f of files) {
    const content = await fs.readFile(path.join(migDir, f), "utf-8");
    // libsql can't multi-statement in one exec; split on `--> statement-breakpoint`
    const statements = content
      .split(/--> statement-breakpoint|;\s*\n/g)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const s of statements) {
      try {
        await client.execute(s);
      } catch (e: any) {
        // Tolerate already-exists; surface anything else.
        if (!/already exists/i.test(String(e?.message))) throw e;
      }
    }
  }

  // 1. PRAGMA confirms the new columns exist.
  const cols = await client.execute("PRAGMA table_info(oidc_configs)");
  const colNames = cols.rows.map((r: any) => r.name);
  const hasAuthorizeUrl = colNames.includes("authorize_url");
  const hasTokenUrl = colNames.includes("token_url");

  // 2. Insert with the new columns and read it back via Drizzle.
  await db.insert(oidcConfigs).values({
    id: "vc7b-test",
    workspaceId: "vc7b-ws",
    name: "VC-7b",
    issuerUrl: "https://example.com",
    authorizeUrl: "https://example.com/oauth2/v2.0/authorize",
    tokenUrl: "https://example.com/oauth2/v2.0/token",
    clientId: "vc7b-client",
    clientSecretEncrypted: null,
    scopes: "openid email profile",
    responseType: "code",
    enabled: true,
  });
  const rows = await db.select().from(oidcConfigs);
  const row = rows[0];

  const evidence = {
    migration_files: files,
    columns_present: colNames,
    has_authorize_url: hasAuthorizeUrl,
    has_token_url: hasTokenUrl,
    drizzle_roundtrip: {
      id: row?.id,
      authorize_url: row?.authorizeUrl,
      token_url: row?.tokenUrl,
    },
    verdict:
      hasAuthorizeUrl &&
      hasTokenUrl &&
      row?.authorizeUrl === "https://example.com/oauth2/v2.0/authorize" &&
      row?.tokenUrl === "https://example.com/oauth2/v2.0/token"
        ? "PASS"
        : "FAIL",
  };
  console.log(JSON.stringify(evidence, null, 2));
  if (evidence.verdict !== "PASS") process.exit(1);
}

main().catch((e) => {
  console.error("VC7b_FAIL:", e?.stack ?? String(e));
  process.exit(1);
});
