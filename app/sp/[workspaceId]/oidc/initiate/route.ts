import { oidcRequestOptions } from "@/lib/request-options";
import { startAttempt, finishAttempt, recordEarlyFailure } from "@/lib/test-evidence";
import { getToolkitOrigin, toolkitOriginError } from "@/lib/toolkit-origin";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { oidcConfigs } from "@/db/schema";
import { eq } from "drizzle-orm";
import { generators } from "openid-client";
import { decryptSecret } from "@/lib/crypto";
import { checkRateLimit } from "@/lib/ratelimit";
import { randomBytes } from "crypto";
import { getWorkspacePolicy, oidcStateCookie, workspaceCookieOptions } from "@/lib/workspace-sso";
import { discoverOidcProvider, restrictOidcClient } from "@/lib/oidc-provider";
import { signOidcState } from "@/lib/oidc-state";

export const dynamic = "force-dynamic";


export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ workspaceId: string }> }
) {
  const { workspaceId } = await params;
  const baseUrl = getToolkitOrigin();
  if (!baseUrl) return NextResponse.json({ error: toolkitOriginError }, { status: 503 });

  // HIGH-3: rate limiting on OIDC initiate
  const rl = await checkRateLimit(req, workspaceId);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const member = req.nextUrl.searchParams.get("mode") === "member";
  if (!member) {
    const { workspaceAdminAuth } = await import("@/lib/workspace-admin");
    const session = await workspaceAdminAuth();
    if ((session?.user as { workspaceId?: string } | undefined)?.workspaceId !== workspaceId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }
  const policy = await getWorkspacePolicy(workspaceId);

  const configs = await db
    .select()
    .from(oidcConfigs)
    .where(eq(oidcConfigs.workspaceId, workspaceId))
    .limit(1);

  if (!configs.length || !configs[0].enabled) {
    return NextResponse.json({ error: "No active OIDC config" }, { status: 400 });
  }

  const config = configs[0];
  if (member && (!policy?.enabled || config.responseType !== "code"
    || !config.scopes.split(/\s+/).includes("openid"))) {
    return NextResponse.json({ error: "Workspace OIDC sign-in is unavailable" }, { status: 400 });
  }


  let attemptId: string | undefined;
  try {
    const options = oidcRequestOptions(config.requestOptionsJson);
    attemptId = await startAttempt(workspaceId, "oidc", config, member);
    const issuer = await discoverOidcProvider(config);

    const clientSecret = config.clientSecretEncrypted
      ? decryptSecret(config.clientSecretEncrypted)
      : undefined;

    const client = restrictOidcClient(new issuer.Client({
      client_id: config.clientId,
      client_secret: clientSecret,
      ...(!clientSecret && { token_endpoint_auth_method: "none" as const }),
      redirect_uris: [`${baseUrl}/sp/${workspaceId}/oidc/callback`],
      response_types: [config.responseType],
    }));

    // HIGH-2: cryptographically secure state and nonce
    const state = randomBytes(16).toString("hex");
    const nonce = randomBytes(16).toString("hex");

    // HIGH-1: PKCE — generate verifier and challenge
    const codeVerifier = generators.codeVerifier();
    const codeChallenge = generators.codeChallenge(codeVerifier);

    const authUrl = client.authorizationUrl({
      ...options,
      scope: config.scopes,
      state,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
      ...(member ? { response_type: "code" as const } : {}),
    });

    const response = NextResponse.redirect(authUrl);
    // Store state, nonce, and codeVerifier in a short-lived cookie
    response.cookies.set(
      oidcStateCookie(workspaceId),
      signOidcState({ attemptId, workspaceId, state, nonce, codeVerifier, configId: config.id, member, policyRevision: policy?.revision ?? null }),
      workspaceCookieOptions(600)
    );
    return response;
  } catch (err: any) {
    // MEDIUM-3: log server-side, return generic message
    if (attemptId) await finishAttempt({ id: attemptId, workspaceId, protocol: "oidc", config, member, error: err, stage: "initiation" });
    else await recordEarlyFailure(workspaceId, "oidc", err, "initiation");
    return NextResponse.json({ error: "OIDC initiation failed" }, { status: 500 });
  }
}
