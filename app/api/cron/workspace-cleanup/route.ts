import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { authAttempts, workspaceLogins, workspaces, users } from "@/db/schema";
import { and, eq, gte, isNotNull, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { sendWorkspaceWarningEmail } from "@/lib/email";
import { ATTEMPT_DETAIL_MS, SAVED_ATTEMPT_DETAIL_MS, attemptSummaryCutoff } from "@/lib/attempt-retention";
import { getToolkitOrigin } from "@/lib/toolkit-origin";

export const dynamic = "force-dynamic";

const WARN_AFTER_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const DELETE_AFTER_MS = 45 * 24 * 60 * 60 * 1000; // 45 days

export async function GET(req: NextRequest) {
  // Verify this is an authorized cron invocation (Vercel sets this header)
  const authHeader = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const warnCutoff = new Date(now.getTime() - WARN_AFTER_MS);
  const deleteCutoff = new Date(now.getTime() - DELETE_AFTER_MS);
  const lastActivity = sql<number>`coalesce(${workspaces.lastActiveAt}, ${workspaces.createdAt})`;
  const redactedDiagnostics = sql<string | null>`case when json_valid(${authAttempts.diagnosticsJson}) then json_remove(${authAttempts.diagnosticsJson}, '$.authentication', '$.claimSources', '$.providerCorrelationId', '$.access.issuedRoles', '$.access.requiredRole') end`;

  // --- Delete workspaces inactive for 45+ days ---
  // lastActiveAt NULL = never explicitly touched; fall back to createdAt
  const [deletion] = await db.batch([
    db.delete(workspaces).where(lt(lastActivity, deleteCutoff.getTime())),
    db.delete(workspaceLogins).where(lte(workspaceLogins.expires, now)),
    db.delete(authAttempts).where(lte(authAttempts.createdAt, attemptSummaryCutoff(now.getTime()))),
    db.update(authAttempts).set({
      rawSamlResponse: null,
      configSnapshotJson: null,
      requestOptionsJson: null,
      claimsJson: "{}",
      rulesResultsJson: "[]",
      samlMetaJson: null,
      sourceIp: null,
      diagnosticsJson: redactedDiagnostics,
    }).where(and(
      or(
        eq(authAttempts.flow, "member"),
        and(eq(authAttempts.detailsSaved, false), lte(authAttempts.createdAt, new Date(now.getTime() - ATTEMPT_DETAIL_MS))),
        and(eq(authAttempts.detailsSaved, true), lte(authAttempts.createdAt, new Date(now.getTime() - SAVED_ATTEMPT_DETAIL_MS))),
      ),
      or(
        isNotNull(authAttempts.rawSamlResponse), isNotNull(authAttempts.configSnapshotJson), isNotNull(authAttempts.requestOptionsJson),
        ne(authAttempts.claimsJson, "{}"), ne(authAttempts.rulesResultsJson, "[]"), isNotNull(authAttempts.samlMetaJson), isNotNull(authAttempts.sourceIp),
        sql`${authAttempts.diagnosticsJson} is not ${redactedDiagnostics}`,
      ),
    )),
  ]);
  const deleted = deletion.rowsAffected;

  // --- Send warning emails for workspaces inactive 30–45 days (no warning sent yet) ---
  const warnTargets = await db
    .select({
      workspaceId: workspaces.id,
      workspaceName: workspaces.name,
      lastActiveAt: workspaces.lastActiveAt,
      createdAt: workspaces.createdAt,
      userEmail: users.email,
      userName: users.name,
    })
    .from(workspaces)
    .innerJoin(users, eq(workspaces.userId, users.id))
    .where(and(
      isNull(workspaces.warningEmailSentAt),
      isNotNull(users.email),
      lt(lastActivity, warnCutoff.getTime()),
      gte(lastActivity, deleteCutoff.getTime()),
    ));

  const loginUrl = `${getToolkitOrigin() ?? "https://ssotoolkit.atomicentra.com"}/login`;

  let warned = 0;
  for (const row of warnTargets) {
    if (!row.userEmail) continue;

    const deletionDate = new Date((row.lastActiveAt ?? row.createdAt).getTime() + DELETE_AFTER_MS).toLocaleDateString(
      "en-US",
      { year: "numeric", month: "long", day: "numeric" }
    );

    try {
      await sendWorkspaceWarningEmail({
        toEmail: row.userEmail,
        userName: row.userName ?? "there",
        workspaceName: row.workspaceName,
        deletionDate,
        loginUrl,
      });
      // Leave the new inactivity period untouched if the owner returned while mail was in flight.
      const result = await db
        .update(workspaces)
        .set({ warningEmailSentAt: now })
        .where(and(
          eq(workspaces.id, row.workspaceId),
          isNull(workspaces.warningEmailSentAt),
          row.lastActiveAt ? eq(workspaces.lastActiveAt, row.lastActiveAt) : isNull(workspaces.lastActiveAt),
        ));
      warned += result.rowsAffected;
    } catch (err) {
      const errorClass = err instanceof Error && err.name ? err.name : "UnknownError";
      console.warn(`[workspace-cleanup] Warning email submission or persistence failed (${errorClass})`);
    }
  }

  return NextResponse.json({ ok: true, warned, deleted });
}
