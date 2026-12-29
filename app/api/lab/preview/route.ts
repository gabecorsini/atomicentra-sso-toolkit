import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { oidcConfigs, samlConfigs } from "@/db/schema";
import { workspaceAdminAuth } from "@/lib/workspace-admin";
import { enforceSameOrigin } from "@/lib/csrf";
import { getToolkitOrigin } from "@/lib/toolkit-origin";
import { samlAuthnRequest } from "@/lib/saml-authn-request";
import { oidcRequestOptions, samlRequestOptions } from "@/lib/request-options";
import { loadSamlIdp } from "@/lib/saml-idp-metadata";
import { checkRateLimit } from "@/lib/ratelimit";
import { diagnose } from "@/lib/test-evidence";

export async function POST(req: NextRequest) {
  const session = await workspaceAdminAuth();
  const workspaceId = (session?.user as { workspaceId?: string } | undefined)?.workspaceId;
  if (!workspaceId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const csrf = enforceSameOrigin(req); if (csrf) return csrf;
  if (!(await checkRateLimit(req, `preview:${workspaceId}`)).allowed) return NextResponse.json({ error: "Too many previews." }, { status: 429 });
  const origin = getToolkitOrigin();
  if (!origin) return NextResponse.json({ error: "Configure the deployment origin." }, { status: 503 });
  const body = await req.json().catch(() => null);
  try {
    if (body?.protocol === "saml") {
      const [config] = await db.select().from(samlConfigs).where(eq(samlConfigs.workspaceId, workspaceId)).limit(1);
      if (!config?.enabled) return NextResponse.json({ error: "Enable SAML first." }, { status: 400 });
      const idp = await loadSamlIdp(config);
      const request = samlAuthnRequest({ issuer: `${origin}/sp/${workspaceId}`, destination: idp.entityMeta.getSingleSignOnService("redirect") as string, acs: `${origin}/sp/${workspaceId}/saml/acs`, options: samlRequestOptions(config.requestOptionsJson), nameIdFormat: config.nameIdFormat });
      return NextResponse.json({ preview: request.context, note: "This preview uses a fresh illustrative ID. Starting a test creates the browser-bound request and applies configured signing." });
    }
    if (body?.protocol !== "oidc") return NextResponse.json({ error: "Choose OIDC or SAML." }, { status: 400 });
    const [config] = await db.select().from(oidcConfigs).where(eq(oidcConfigs.workspaceId, workspaceId)).limit(1);
    if (!config?.enabled) return NextResponse.json({ error: "Enable OIDC first." }, { status: 400 });
    return NextResponse.json({ preview: { issuer: config.issuerUrl, authorizationEndpoint: config.authorizeUrl ?? "Resolved through discovery", client_id: config.clientId, redirect_uri: `${origin}/sp/${workspaceId}/oidc/callback`, response_type: config.responseType, scope: config.scopes, ...oidcRequestOptions(config.requestOptionsJson), state: "Generated for each sign-in", nonce: "Generated for each sign-in", code_challenge_method: "S256", code_challenge: "Generated for each sign-in" } });
  } catch (error) { const diagnosis = diagnose(error, "preview"); return NextResponse.json({ error: `${diagnosis.summary} ${diagnosis.correction}` }, { status: 400 }); }
}
