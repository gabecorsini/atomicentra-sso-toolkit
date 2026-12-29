import { NextRequest, NextResponse } from "next/server";
import { workspaceAdminAuth } from "@/lib/workspace-admin";
import { db } from "@/db";
import { authAttempts } from "@/db/schema";
import { readOidcClaimEvidence } from "@/lib/oidc-claim-evidence";
import { and, eq, gt } from "drizzle-orm";
import { attemptSummaryCutoff, visibleAttempt } from "@/lib/attempt-retention";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ attemptId: string }> }
) {
  const session = await workspaceAdminAuth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const workspaceId = (session.user as any).workspaceId as string | undefined;
  if (!workspaceId) return NextResponse.json({ error: "No workspace" }, { status: 400 });

  const rows = await db
    .select()
    .from(authAttempts)
    .where(and(eq(authAttempts.id, (await params).attemptId), eq(authAttempts.workspaceId, workspaceId), gt(authAttempts.createdAt, attemptSummaryCutoff())))
    .limit(1);

  if (!rows.length) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const attempt = visibleAttempt(rows[0]);
  let claims: Record<string, unknown> = {};
  try {
    claims = JSON.parse(attempt.claimsJson ?? "{}");
  } catch {
    // leave empty
  }

  return NextResponse.json({
    attemptId: attempt.id,
    protocol: attempt.protocol,
    overallPass: attempt.overallPass,
    errorMessage: attempt.errorMessage,
    claims,
    claimSources: readOidcClaimEvidence(attempt.diagnosticsJson),
    createdAt: attempt.createdAt,
    detailExpiresAt: attempt.detailExpiresAt,
  });
}
