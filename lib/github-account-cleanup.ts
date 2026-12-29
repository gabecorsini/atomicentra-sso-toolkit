import { and, count, eq, isNotNull, or } from "drizzle-orm";
import { db } from "@/db";
import { accounts } from "@/db/schema";

const githubWithStoredCredentials = and(eq(accounts.provider, "github"), or(
  isNotNull(accounts.access_token),
  isNotNull(accounts.refresh_token),
  isNotNull(accounts.id_token),
  isNotNull(accounts.token_type),
  isNotNull(accounts.expires_at),
  isNotNull(accounts.scope),
  isNotNull(accounts.session_state),
));

export async function clearLegacyGithubCredentials(apply: boolean) {
  if (!apply) {
    const [result] = await db.select({ affected: count() }).from(accounts).where(githubWithStoredCredentials);
    return result.affected;
  }

  const result = await db.update(accounts).set({
    access_token: null, refresh_token: null, id_token: null, token_type: null,
    expires_at: null, scope: null, session_state: null,
  }).where(githubWithStoredCredentials);
  return result.rowsAffected;
}
