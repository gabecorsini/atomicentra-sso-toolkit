import { finishAttempt, diagnosticResponse, attachAccessEvidence, claimAttempt } from "@/lib/test-evidence";
import { getToolkitOrigin, toolkitOriginError } from "@/lib/toolkit-origin";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { workspaces, samlConfigs, samlRequestStates, claimRules } from "@/db/schema";
import { and, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import * as samlify from "samlify";
import { checkRateLimit } from "@/lib/ratelimit";
import { runAssertions, normalizeSamlAttributes, ClaimRule, RuleResult } from "@/lib/assertions";
import { decryptPrivateKey } from "@/lib/crypto";
import { initSamlify } from "@/lib/samlify";
import { loadSamlIdp, SamlMetadataError } from "@/lib/saml-idp-metadata";
import { ensureSamlRequestStatesTable } from "@/lib/saml-request-state";

import { verifyWorkspaceSamlAssertion } from "@/lib/workspace-saml-identity";
import { readSamlForm } from "@/lib/saml-form";
import {
  createWorkspaceLogin, getWorkspacePolicy, hashToken, revokeWorkspaceLogin, samlBrowserCookie,
  workspaceCookieOptions, workspaceSessionCookie,
} from "@/lib/workspace-sso";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ workspaceId: string }> }
) {
  const { workspaceId } = await params;

  // Rate limiting
  const rl = await checkRateLimit(req, workspaceId);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const browserToken = req.cookies.get(samlBrowserCookie(workspaceId))?.value;
  if (browserToken?.length !== 72) {
    return diagnosticResponse(workspaceId, "saml", "Invalid SAML sign-in state", 400, "Start SAML sign-in from the workspace sign-in page and continue in the same browser.");
  }
  const browserHash = await hashToken(browserToken);
  const stateScope = and(
    eq(samlRequestStates.workspaceId, workspaceId),
    inArray(samlRequestStates.id, [`member:${browserHash}`, `test:${browserHash}`]),
    isNull(samlRequestStates.consumedAt),
    gte(samlRequestStates.createdAt, new Date(Date.now() - 10 * 60 * 1000))
  );
  let body: FormData;
  try {
    body = await readSamlForm(req);
  } catch {
    return diagnosticResponse(workspaceId, "saml", "Invalid SAML request body", 400);
  }
  const rawSamlResponse = body.get("SAMLResponse");
  if (typeof rawSamlResponse !== "string" || !rawSamlResponse) {
    return diagnosticResponse(workspaceId, "saml", "Missing SAMLResponse", 400);
  }

  await ensureSamlRequestStatesTable(db);
  const [requestState] = await db.select().from(samlRequestStates).where(stateScope).limit(1);
  if (!requestState) {
    return diagnosticResponse(workspaceId, "saml", "Invalid SAML sign-in state", 400, "Start a fresh test. The previous request expired or was already used.");
  }
  const member = requestState.id.startsWith("member:");
  const policy = await getWorkspacePolicy(workspaceId);
  if (requestState.policyRevision && requestState.policyRevision !== policy?.revision) return diagnosticResponse(workspaceId, "saml", "Restart sign-in after the workspace policy change", 400);
  if (member && !policy?.enabled) {
    return NextResponse.json({ error: "Workspace SAML sign-in is unavailable" }, { status: 400 });
  }

  const ws = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!ws.length) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }

  const workspace = ws[0];

  // Get active SAML config
  const configs = await db
    .select()
    .from(samlConfigs)
    .where(eq(samlConfigs.workspaceId, workspaceId))
    .limit(1);

  if (!configs.length || !configs[0].enabled) {
    return diagnosticResponse(workspaceId, "saml", "No active SAML config", 400);
  }

  const config = configs[0];
  const attempt = requestState.attemptId ? await claimAttempt(requestState.attemptId, workspaceId, config) : null;
  if (requestState.attemptId && !attempt) return diagnosticResponse(workspaceId, "saml", "Restart sign-in after an expired, replayed, or changed request", 400);
  const baseUrl = getToolkitOrigin();
  if (!baseUrl) return NextResponse.json({ error: toolkitOriginError }, { status: 503 });

  let claims: Record<string, unknown> = {};
  let errorMessage: string | undefined;
  let diagnosticError: unknown;
  let stage = "provider_configuration";
  let overallPass = false;
  let rulesResults: RuleResult[] = [];
  let identity: Awaited<ReturnType<typeof verifyWorkspaceSamlAssertion>>["identity"] = null;
  let samlMeta: Record<string, unknown> | null = null;

  try {
    // setSchemaValidator is called once at module init (lib/samlify.ts)
    await initSamlify();

    const idp = await loadSamlIdp(config);

    // Decrypt private key on-demand (CRITICAL-2)
    const privateKeyPem = decryptPrivateKey(workspace.privateKeyEncrypted);

    const sp = samlify.ServiceProvider({
      entityID: `${baseUrl}/sp/${workspaceId}`,
      assertionConsumerService: [
        {
          Binding: samlify.Constants.BindingNamespace.Post,
          Location: `${baseUrl}/sp/${workspaceId}/saml/acs`,
        },
      ],
      authnRequestsSigned: config.signRequests,
      nameIDFormat: [config.nameIdFormat],
      signingCert: workspace.certPem ?? undefined,
      privateKey: privateKeyPem,
      isAssertionEncrypted: config.wantEncryptedAssertions ?? false,
      ...(config.wantEncryptedAssertions
        ? {
            encPrivateKey: privateKeyPem,
            encryptCert: workspace.certPem ?? undefined,
          }
        : {}),
      // CRITICAL-1: enforce signature requirements
      wantAssertionsSigned: config.wantAssertionsSigned,
      wantMessageSigned: config.wantMessageSigned ?? false,
    });

    stage = "validation";
    const relayStateValue = body.get("RelayState");
    const parsed = await sp.parseLoginResponse(idp, "post", {
      body: { SAMLResponse: rawSamlResponse, RelayState: typeof relayStateValue === "string" ? relayStateValue : null },
    });
    if (parsed.extract?.response?.inResponseTo !== requestState.requestId) {
      throw new Error("Unexpected SAML response request ID");
    }
    const result = await verifyWorkspaceSamlAssertion({
      rawResponse: rawSamlResponse, sp, idp, encrypted: config.wantEncryptedAssertions ?? false,
      requireAssertionSignature: config.wantAssertionsSigned,
      requireResponseSignature: config.wantMessageSigned ?? false,
      requestId: requestState.requestId, audience: `${baseUrl}/sp/${workspaceId}`,
      recipient: `${baseUrl}/sp/${workspaceId}/saml/acs`, member,
    });
    const consumed = await db.update(samlRequestStates).set({ consumedAt: new Date() })
      .where(and(stateScope, eq(samlRequestStates.id, requestState.id)))
      .returning({ id: samlRequestStates.id });
    if (consumed.length !== 1) throw new Error("Expired or replayed SAML request");

    // Opportunistic cleanup of consumed/expired request-state rows
    const staleConsumedCutoff = Date.now() - 60 * 60 * 1000;
    const staleUnconsumedCutoff = Date.now() - 15 * 60 * 1000;
    await db.run(sql`
      DELETE FROM saml_request_states
      WHERE workspace_id = ${workspaceId}
        AND (
          (consumed_at IS NOT NULL AND consumed_at < ${staleConsumedCutoff})
          OR
          (consumed_at IS NULL AND created_at < ${staleUnconsumedCutoff})
        )
    `);

    stage = "claims";
    identity = result.identity;
    const { attributes: attrs, nameID: nameId, conditions, audience } = result.extracted;
    claims = normalizeSamlAttributes(attrs ?? {});
    if (nameId) claims["nameID"] = nameId;

    // Store verified AuthnStatement metadata so inspector can show it even for encrypted assertions
    samlMeta = {
      nameID: nameId ?? null,
      notBefore: conditions?.notBefore ?? null,
      notOnOrAfter: result.times.conditionsNotOnOrAfter ?? conditions?.notOnOrAfter ?? null,
      subjectNotOnOrAfter: result.times.subjectNotOnOrAfter,
      assertionIssueInstant: result.times.assertionIssueInstant,
      audience: Array.isArray(audience) ? audience : audience ? [audience] : null,
      authnContextClassRef: result.authn.authnContextClassRef,
      authnInstant: result.authn.authnInstant,
      sessionIndex: result.authn.sessionIndex,
      sessionNotOnOrAfter: result.authn.sessionNotOnOrAfter,
    };

    // Run assertion rules
    const savedRules = attempt?.configSnapshotJson ? JSON.parse(attempt.configSnapshotJson).rules : null;
    const rules = Array.isArray(savedRules) ? savedRules : await db
      .select()
      .from(claimRules)
      .where(eq(claimRules.workspaceId, workspaceId));

    const samlRules = rules.filter(
      (r: any) => r.protocol === "saml" || r.protocol === "both"
    ) as ClaimRule[];

    const assertResult = runAssertions(claims, samlRules);
    overallPass = assertResult.overallPass;
    rulesResults = assertResult.results;
  } catch (err: any) {
    // MEDIUM-3: log server-side, return generic message
    diagnosticError = err;
    errorMessage = "Authentication processing failed";
  }

  const attemptId = await finishAttempt({ id: requestState.attemptId ?? undefined, workspaceId, protocol: "saml", config, member, claims, rules: rulesResults, overallPass, error: diagnosticError, stage, rawSamlResponse, samlMeta });

  if (member) {
    const login = !errorMessage && identity && policy
      ? await createWorkspaceLogin({ workspaceId, protocol: "saml", policyRevision: policy.revision, ...identity, claims, rules: rulesResults, overallPass })
      : null;
    const response = NextResponse.redirect(new URL(
      login ? "/workspace" : `/workspace/sign-in/${encodeURIComponent(workspaceId)}?error=authentication`,
      baseUrl
    ), { status: 303 });
    if (login) {
      await attachAccessEvidence(attemptId, workspaceId, login.token);
      await revokeWorkspaceLogin(req.cookies.get(workspaceSessionCookie)?.value);
      response.cookies.set(workspaceSessionCookie, login.token, workspaceCookieOptions(login.maxAge));
    }
    response.cookies.set(samlBrowserCookie(workspaceId), "", workspaceCookieOptions(0));
    return response;
  }

  if (errorMessage) return NextResponse.json({ error: errorMessage, correlationId: attemptId }, { status: 400 });

  // Redirect to inspector
  const status = overallPass ? "pass" : "fail";
  const response = NextResponse.redirect(`${baseUrl}/inspector?attemptId=${attemptId}&status=${status}`, 303);
  response.cookies.set(samlBrowserCookie(workspaceId), "", workspaceCookieOptions(0));
  return response;
}
