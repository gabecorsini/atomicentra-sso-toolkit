import { oidcRequestOptions } from "@/lib/request-options";
import { finishAttempt, diagnosticResponse, attachAccessEvidence, claimAttempt } from "@/lib/test-evidence";
import { getToolkitOrigin, toolkitOriginError } from "@/lib/toolkit-origin";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { oidcConfigs, claimRules } from "@/db/schema";
import { eq } from "drizzle-orm";
import { discoverOidcProvider, restrictOidcClient } from "@/lib/oidc-provider";
import { readOidcState } from "@/lib/oidc-state";
import { decryptSecret } from "@/lib/crypto";
import { checkRateLimit } from "@/lib/ratelimit";
import { runAssertions, ClaimRule, RuleResult } from "@/lib/assertions";

import {
  createWorkspaceLogin, firstString, getWorkspacePolicy, oidcStateCookie, revokeWorkspaceLogin, stringRoles,
  workspaceCookieOptions, workspaceSessionCookie,
} from "@/lib/workspace-sso";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ workspaceId: string }> }
) {
  const { workspaceId } = await params;
  const baseUrl = getToolkitOrigin();
  if (!baseUrl) return NextResponse.json({ error: toolkitOriginError }, { status: 503 });

  // Rate limiting
  const rl = await checkRateLimit(req, workspaceId);
  if (!rl.allowed) {
    return NextResponse.json({ error: rl.reason }, { status: 429 });
  }

  const cookieName = oidcStateCookie(workspaceId);
  const stateData = readOidcState(req.cookies.get(cookieName)?.value);
  if (!stateData || stateData.workspaceId !== workspaceId || stateData.state !== req.nextUrl.searchParams.get("state")) {
    return diagnosticResponse(workspaceId, "oidc", "Invalid OIDC sign-in state", 400);
  }
  const { state, nonce, codeVerifier, configId, member, policyRevision } = stateData;
  const policy = await getWorkspacePolicy(workspaceId);
  if ((policy?.revision ?? null) !== policyRevision || (member && !policy?.enabled)) {
    return diagnosticResponse(workspaceId, "oidc", "Restart sign-in after the workspace policy change", 400);
  }

  const configs = await db
    .select()
    .from(oidcConfigs)
    .where(eq(oidcConfigs.workspaceId, workspaceId))
    .limit(1);

  if (!configs.length || !configs[0].enabled || configs[0].id !== configId) {
    return diagnosticResponse(workspaceId, "oidc", "No active OIDC config", 400);
  }

  const config = configs[0];
  const attempt = stateData.attemptId ? await claimAttempt(stateData.attemptId, workspaceId, config) : null;
  if (stateData.attemptId && !attempt) return diagnosticResponse(workspaceId, "oidc", "Restart sign-in after an expired, replayed, or changed request", 400);

  let claims: Record<string, unknown> = {};
  let verifiedClaims: Record<string, unknown> = {};
  let claimSources: import("@/lib/oidc-claim-evidence").OidcClaimEvidence | undefined;
  let errorMessage: string | undefined;
  let diagnosticError: unknown;
  let stage = "provider_configuration";
  let overallPass = false;
  let rulesResults: RuleResult[] = [];
  let identity: { issuer: string; subject: string; roles: string[] } | undefined;

  try {
    const issuer = await discoverOidcProvider(config);
    const clientSecret = config.clientSecretEncrypted
      ? decryptSecret(config.clientSecretEncrypted)
      : undefined;

    const client = restrictOidcClient(new issuer.Client({
      client_id: config.clientId,
      client_secret: clientSecret,
      ...(!clientSecret && { token_endpoint_auth_method: "none" as const }),
      redirect_uris: [`${baseUrl}/sp/${workspaceId}/oidc/callback`],
    }));

    const options = oidcRequestOptions(attempt?.requestOptionsJson ?? config.requestOptionsJson);
    stage = "validation";
    const params = client.callbackParams(req.url);
    if (member && !params.error) {
      const query = req.nextUrl.searchParams;
      const fragment = new URLSearchParams(req.nextUrl.hash.startsWith("#") ? req.nextUrl.hash.slice(1) : "");
      const unexpected = ["id_token", "access_token", "token_type", "response"].some(
        (key) => query.has(key) || fragment.has(key) || Boolean(params[key]),
      );
      if (config.responseType !== "code" || typeof params.code !== "string" || !params.code
        || query.getAll("code").length !== 1 || query.getAll("state").length !== 1 || unexpected) {
        throw new Error("Unexpected OIDC callback response type. Start a fresh authorization code sign-in.");
      }
    }
    const tokenSet = await client.callback(
      `${baseUrl}/sp/${workspaceId}/oidc/callback`,
      params,
      { state, nonce, code_verifier: codeVerifier, max_age: options.max_age, response_type: member ? "code" : undefined }
    );

    const idTokenClaims = tokenSet.claims();
    verifiedClaims = idTokenClaims;
    stage = "claims";
    if (member) {
      const issuer = firstString(idTokenClaims.iss);
      const subject = firstString(idTokenClaims.sub);
      if (!issuer || !subject || !tokenSet.id_token) throw new Error("Missing verified OIDC identity");
      identity = { issuer, subject, roles: stringRoles(idTokenClaims.roles) };
      claims = idTokenClaims;
      claimSources = { idToken: idTokenClaims, userInfo: null, userInfoStatus: "not_requested", ruleInput: "id_token" };
    } else {
      let userInfo: Record<string, unknown> | null = null;
      let userInfoStatus: "not_available" | "returned" | "failed" = "not_available";
      if (issuer.metadata.userinfo_endpoint && tokenSet.access_token) {
        try {
          userInfo = await client.userinfo(tokenSet);
          userInfoStatus = "returned";
        } catch {
          userInfoStatus = "failed";
        }
      }
      claimSources = { idToken: idTokenClaims, userInfo, userInfoStatus, ruleInput: userInfo ? "merged" : "id_token" };
      claims = { ...idTokenClaims, ...userInfo };
    }

    const savedRules = attempt?.configSnapshotJson ? JSON.parse(attempt.configSnapshotJson).rules : null;
    const rules = Array.isArray(savedRules) ? savedRules : await db
      .select()
      .from(claimRules)
      .where(eq(claimRules.workspaceId, workspaceId));

    const oidcRules = rules.filter(
      (r: any) => r.protocol === "oidc" || r.protocol === "both"
    ) as ClaimRule[];

    const assertResult = runAssertions(claims, oidcRules);
    overallPass = assertResult.overallPass;
    rulesResults = assertResult.results;
  } catch (err: any) {
    // MEDIUM-3: log server-side, return generic message to client
    diagnosticError = err;
    errorMessage = "Authentication processing failed";
  }

  const attemptId = await finishAttempt({ id: stateData.attemptId, workspaceId, protocol: "oidc", config, member, claims, rules: rulesResults, overallPass, error: diagnosticError, stage, verifiedClaims, claimSources });

  if (member) {
    const login = !errorMessage && identity && policyRevision
      ? await createWorkspaceLogin({ workspaceId, protocol: "oidc", policyRevision, ...identity, claims, rules: rulesResults, overallPass })
      : null;
    const response = NextResponse.redirect(new URL(
      login ? "/workspace" : `/workspace/sign-in/${encodeURIComponent(workspaceId)}?error=authentication`,
      baseUrl
    ));
    if (login) {
      await attachAccessEvidence(attemptId, workspaceId, login.token);
      await revokeWorkspaceLogin(req.cookies.get(workspaceSessionCookie)?.value);
      response.cookies.set(workspaceSessionCookie, login.token, workspaceCookieOptions(login.maxAge));
    }
    response.cookies.set(oidcStateCookie(workspaceId), "", workspaceCookieOptions(0));
    return response;
  }

  const status = errorMessage ? "error" : overallPass ? "pass" : "fail";
  const response = NextResponse.redirect(
    `${baseUrl}/inspector?attemptId=${attemptId}&status=${status}`
  );
  // Clear state cookie
  response.cookies.set(oidcStateCookie(workspaceId), "", workspaceCookieOptions(0));
  return response;
}
