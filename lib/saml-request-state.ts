import { sql } from "drizzle-orm";

let ensured = false;

export async function ensureSamlRequestStatesTable(db: any): Promise<void> {
  if (ensured) return;

  await db.run(sql`
    CREATE TABLE IF NOT EXISTS saml_request_states (
      id TEXT PRIMARY KEY NOT NULL,
      workspace_id TEXT NOT NULL,
      request_id TEXT NOT NULL,
      attempt_id TEXT,
      policy_revision TEXT,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
      consumed_at INTEGER,
      FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
    )
  `);

  await db.run(sql`
    CREATE INDEX IF NOT EXISTS idx_saml_request_states_lookup
    ON saml_request_states (workspace_id, request_id, consumed_at)
  `);

  await db.run(sql`
    CREATE INDEX IF NOT EXISTS idx_saml_request_states_created
    ON saml_request_states (workspace_id, created_at)
  `);

  ensured = true;
}
