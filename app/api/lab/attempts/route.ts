import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gt, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { authAttempts } from "@/db/schema";
import { workspaceAdminAuth } from "@/lib/workspace-admin";
import { ATTEMPT_DETAIL_MS, attemptSummaryCutoff, canDeleteAttempt, canSaveAttemptDetails, visibleAttempt } from "@/lib/attempt-retention";
import { enforceSameOrigin } from "@/lib/csrf";

export async function GET(req: NextRequest) {
  const session = await workspaceAdminAuth();
  const workspaceId = (session?.user as { workspaceId?: string } | undefined)?.workspaceId;
  if (!workspaceId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = req.nextUrl.searchParams.get("id");
  if (id) {
    const [attempt] = await db.select().from(authAttempts).where(and(
      eq(authAttempts.workspaceId, workspaceId), eq(authAttempts.id, id), gt(authAttempts.createdAt, attemptSummaryCutoff()),
    )).limit(1);
    if (!attempt) return NextResponse.json({ error: "Attempt not found." }, { status: 404 });
    const visible = visibleAttempt(attempt);
    return NextResponse.json({ attempt: {
      id: visible.id, protocol: visible.protocol, createdAt: visible.createdAt, flow: visible.flow,
      claimsJson: visible.claimsJson, rulesResultsJson: visible.rulesResultsJson,
      configSnapshotJson: visible.configSnapshotJson, requestOptionsJson: visible.requestOptionsJson,
      diagnosticsJson: visible.diagnosticsJson, validationStatus: visible.validationStatus,
      overallPass: visible.overallPass, errorMessage: visible.errorMessage, samlMetaJson: visible.samlMetaJson,
      detailExpiresAt: visible.detailExpiresAt,
    } });
  }
  const attempts = await db.select({ id: authAttempts.id, protocol: authAttempts.protocol, createdAt: authAttempts.createdAt, flow: authAttempts.flow,
    overallPass: authAttempts.overallPass, validationStatus: authAttempts.validationStatus, errorMessage: authAttempts.errorMessage,
  }).from(authAttempts).where(and(eq(authAttempts.workspaceId, workspaceId), gt(authAttempts.createdAt, attemptSummaryCutoff())))
    .orderBy(desc(authAttempts.createdAt)).limit(100);
  return NextResponse.json({ attempts });
}

export async function POST(req: NextRequest) {
  const session = await workspaceAdminAuth({ ownerOnly: true });
  const workspaceId = (session?.user as { workspaceId?: string } | undefined)?.workspaceId;
  if (!workspaceId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const csrf = enforceSameOrigin(req);
  if (csrf) return csrf;
  const body = await req.json().catch(() => null);
  if (typeof body?.id !== "string" || !body.id || body.id.length > 128 || !["save-details", "delete"].includes(body?.action)) {
    return NextResponse.json({ error: "Choose an attempt and an evidence action." }, { status: 400 });
  }

  const now = Date.now();
  const scope = and(eq(authAttempts.workspaceId, workspaceId), eq(authAttempts.id, body.id), gt(authAttempts.createdAt, attemptSummaryCutoff(now)));
  const [attempt] = await db.select().from(authAttempts).where(scope).limit(1);
  if (!attempt) return NextResponse.json({ error: "Attempt not found." }, { status: 404 });

  if (body.action === "delete") {
    if (!canDeleteAttempt(attempt, now)) return NextResponse.json({ error: "Wait for the run to finish or time out before deleting it." }, { status: 409 });
    await db.delete(authAttempts).where(scope);
    return NextResponse.json({ deleted: true });
  }

  if (attempt.detailsSaved && visibleAttempt(attempt, now).detailExpiresAt) return NextResponse.json({ saved: true });
  if (!canSaveAttemptDetails(attempt, now)) return NextResponse.json({ error: "Details can be saved only during the initial diagnostic window." }, { status: 409 });
  const [saved] = await db.update(authAttempts).set({ detailsSaved: true }).where(and(
    scope, gt(authAttempts.createdAt, new Date(Date.now() - ATTEMPT_DETAIL_MS)), isNotNull(authAttempts.configSnapshotJson),
  )).returning({ id: authAttempts.id });
  return saved ? NextResponse.json({ saved: true }) : NextResponse.json({ error: "Details are no longer available to save." }, { status: 409 });
}
