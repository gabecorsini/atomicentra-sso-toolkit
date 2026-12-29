import { db } from "@/db";
import { workspaces } from "@/db/schema";
import { eq } from "drizzle-orm";

/**
 * Updates lastActiveAt and clears any pending warning email flag.
 * Call this on any meaningful workspace action (config save, cert rotate, etc.).
 * Safe to call on every request — DB write is cheap, and the cron only cares
 * about day-level granularity.
 */
export async function touchWorkspaceActivity(workspaceId: string) {
  await db
    .update(workspaces)
    .set({ lastActiveAt: new Date(), warningEmailSentAt: null })
    .where(eq(workspaces.id, workspaceId));
}
