import { samlRequestOptions } from "@/lib/request-options";
import { samlAuthnRequest, samlRedirect } from "@/lib/saml-authn-request";
import { startAttempt, recordEarlyFailure } from "@/lib/test-evidence";
import { getToolkitOrigin, toolkitOriginError } from "@/lib/toolkit-origin";
import { NextRequest, NextResponse } from "next/server";
import { getWorkspacePolicy, hashToken, newBrowserToken, samlBrowserCookie } from "@/lib/workspace-sso";
import { db } from "@/db";
import { workspaces, samlConfigs, samlRequestStates } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { initSamlify } from "@/lib/samlify";
import { decryptPrivateKey } from "@/lib/crypto";
import { loadSamlIdp, SamlMetadataError, samlRequestSigningRequired } from "@/lib/saml-idp-metadata";
import { ensureSamlRequestStatesTable } from "@/lib/saml-request-state";
import { checkRateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ workspaceId: string }> }
) {
  const { workspaceId } = await params;
  try {
  const member = req.nextUrl.searchParams.get("mode") === "member";
  const policy = await getWorkspacePolicy(workspaceId);
  if (member) {
    if (!policy?.enabled) {
      return NextResponse.json({ error: "Workspace SAML sign-in is unavailable" }, { status: 400 });
    }
  } else {
    const { workspaceAdminAuth } = await import("@/lib/workspace-admin");
    const session = await workspaceAdminAuth();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if ((session.user as { workspaceId?: string }).workspaceId !== workspaceId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const baseUrl = getToolkitOrigin();
  if (!baseUrl) return NextResponse.json({ error: toolkitOriginError }, { status: 503 });

  const rl = await checkRateLimit(req, workspaceId);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const ws = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!ws.length) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }

  const configs = await db
    .select()
    .from(samlConfigs)
    .where(eq(samlConfigs.workspaceId, workspaceId))
    .limit(1);

  if (!configs.length || !configs[0].enabled) {
    return NextResponse.json({ error: "SAML not configured" }, { status: 400 });
  }

  const workspace = ws[0];
  const config = configs[0];

  try {
    // setSchemaValidator is called once at module init (lib/samlify.ts)
    await initSamlify();
    await ensureSamlRequestStatesTable(db);

    let idp;
    try {
      idp = await loadSamlIdp(config);
    } catch (error) {
      if (!(error instanceof SamlMetadataError)) throw error;
      await recordEarlyFailure(workspaceId, "saml", error, "initiation");
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (idp.entityMeta.isWantAuthnRequestsSigned() && !config.signRequests) {
      await recordEarlyFailure(workspaceId, "saml", new Error(samlRequestSigningRequired), "initiation");
      return NextResponse.json({ error: samlRequestSigningRequired }, { status: 400 });
    }
    const privateKeyPem = config.signRequests ? decryptPrivateKey(workspace.privateKeyEncrypted) : undefined;

    const options = samlRequestOptions(config.requestOptionsJson);
    const request = samlAuthnRequest({ issuer: `${baseUrl}/sp/${workspaceId}`, destination: idp.entityMeta.getSingleSignOnService("redirect") as string, acs: `${baseUrl}/sp/${workspaceId}/saml/acs`, options, nameIdFormat: config.nameIdFormat });
    const redirectUrl = await samlRedirect(request, idp.entityMeta.getSingleSignOnService("redirect") as string, config.signRequests, privateKeyPem);
    const attemptId = await startAttempt(workspaceId, "saml", config, member);
    const requestId = request.id;

    if (!requestId || !redirectUrl) {
      throw new Error("Failed to generate SAML login request");
    }

    const browserToken = newBrowserToken();
    await db.insert(samlRequestStates).values({
      id: `${member ? "member" : "test"}:${await hashToken(browserToken)}`,
      workspaceId,
      requestId,
      attemptId,
      policyRevision: policy?.revision ?? null,
    });

    // Opportunistic TTL cleanup for replay-state table
    const cutoff = Date.now() - 15 * 60 * 1000;
    await db
      .delete(samlRequestStates)
      .where(
        sql`${samlRequestStates.workspaceId} = ${workspaceId} AND ${samlRequestStates.createdAt} < ${cutoff}`
      );

    const response = NextResponse.redirect(redirectUrl, { status: 302 });
    response.cookies.set(samlBrowserCookie(workspaceId), browserToken, {
      httpOnly: true, secure: true, sameSite: "none", maxAge: 600, path: "/",
    });
    return response;
  } catch (err: any) {
    await recordEarlyFailure(workspaceId, "saml", err, "initiation");
    return NextResponse.json({ error: "SAML initiation failed" }, { status: 500 });
  }
  } catch (err: any) {
    await recordEarlyFailure(workspaceId, "saml", err, "initiation");
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
