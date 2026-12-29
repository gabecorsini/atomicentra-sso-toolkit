import { X509Certificate } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { oidcConfigs, samlConfigs } from "@/db/schema";
import { workspaceAdminAuth } from "@/lib/workspace-admin";
import { getToolkitOrigin } from "@/lib/toolkit-origin";
import { discoverOidcProvider } from "@/lib/oidc-provider";
import { fetchSamlMetadata } from "@/lib/url-safety";
import { loadSamlIdp, samlRequestSigningRequired } from "@/lib/saml-idp-metadata";
import { checkRateLimit } from "@/lib/ratelimit";
import { enforceSameOrigin } from "@/lib/csrf";
import { diagnose } from "@/lib/test-evidence";

export async function POST(req: NextRequest) {
  const session = await workspaceAdminAuth();
  const workspaceId = (session?.user as { workspaceId?: string } | undefined)?.workspaceId;
  if (!workspaceId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const csrf = enforceSameOrigin(req);
  if (csrf) return csrf;
  if (!(await checkRateLimit(req, `preflight:${workspaceId}`)).allowed) return NextResponse.json({ error: "Too many checks. Try again shortly." }, { status: 429 });
  const checks: { name: string; status: "pass" | "fail" | "info"; detail: string }[] = [];
  const origin = getToolkitOrigin();
  checks.push({ name: "Deployment origin", status: origin ? "pass" : "fail", detail: origin ?? "Configure AUTH_URL or NEXTAUTH_URL." });
  if (origin) checks.push({ name: "Protocol URLs", status: "info", detail: `OIDC callback ${origin}/sp/${workspaceId}/oidc/callback · SAML entity ${origin}/sp/${workspaceId} · SAML ACS ${origin}/sp/${workspaceId}/saml/acs` });
  const [oidc] = await db.select().from(oidcConfigs).where(eq(oidcConfigs.workspaceId, workspaceId)).limit(1);
  if (oidc?.enabled) {
    try {
      const issuer = await discoverOidcProvider(oidc);
      checks.push({ name: "OIDC discovery and issuer", status: "pass", detail: String(issuer.issuer) });
      if (!issuer.metadata.jwks_uri) throw new Error("Provider discovery is missing a JWKS endpoint");
      const jwks = JSON.parse(await fetchSamlMetadata(issuer.metadata.jwks_uri));
      if (!Array.isArray(jwks.keys) || !jwks.keys.length) throw new Error("JWKS contains no signing keys");
      checks.push({ name: "OIDC public signing keys", status: "pass", detail: `${jwks.keys.length} keys published. Token verification selects the matching trusted key.` });
      const advertised = issuer.metadata.id_token_signing_alg_values_supported;
      const algorithms: string[] = Array.isArray(advertised) ? advertised.filter((value): value is string => typeof value === "string") : [];
      const supported = algorithms.some(algorithm => ["RS256", "RS384", "RS512", "PS256", "PS384", "PS512", "ES256", "ES384", "ES512"].includes(algorithm));
      checks.push({ name: "OIDC signing algorithms", status: supported ? "pass" : "fail", detail: algorithms.join(", ") || "No signing algorithms advertised." });
      checks.push({ name: "OIDC member compatibility", status: oidc.responseType === "code" && oidc.scopes.split(/\s+/).includes("openid") ? "pass" : "fail", detail: "Member sign-in requires authorization code flow and the openid scope." });
    } catch (error) {
      const diagnosis = diagnose(error, "preflight");
      checks.push({ name: "OIDC provider", status: "fail", detail: `${diagnosis.summary} ${diagnosis.correction}` });
    }
  } else checks.push({ name: "OIDC provider", status: "info", detail: "OIDC is disabled." });
  const [saml] = await db.select().from(samlConfigs).where(eq(samlConfigs.workspaceId, workspaceId)).limit(1);
  if (saml?.enabled) {
    try {
      const idp = await loadSamlIdp(saml);
      checks.push({ name: "SAML metadata", status: "pass", detail: idp.entityMeta.getEntityID() });
      const signingRequired = idp.entityMeta.isWantAuthnRequestsSigned() && !saml.signRequests;
      checks.push({ name: "SAML request signing", status: signingRequired ? "fail" : "pass", detail: signingRequired ? samlRequestSigningRequired : saml.signRequests ? "The toolkit signs authentication requests with the workspace key." : "The IdP permits unsigned authentication requests." });
      const certs = [idp.entityMeta.getX509Certificate("signing")].flat(Infinity).filter((value): value is string => typeof value === "string");
      for (const [index, value] of certs.entries()) {
        const cert = new X509Certificate(`-----BEGIN CERTIFICATE-----\n${value.replace(/-----[^-]+-----|\s/g, "")}\n-----END CERTIFICATE-----`);
        const valid = Date.parse(cert.validFrom) <= Date.now() && Date.now() < Date.parse(cert.validTo);
        checks.push({ name: `SAML signing certificate ${index + 1}`, status: valid ? "pass" : "fail", detail: `${cert.fingerprint256} · valid ${cert.validFrom} through ${cert.validTo}` });
      }
      checks.push({ name: "SAML signing requirements", status: saml.wantAssertionsSigned || saml.wantMessageSigned ? "pass" : "fail", detail: "Require a trusted assertion or response signature." });
    } catch (error) {
      const diagnosis = diagnose(error, "preflight");
      checks.push({ name: "SAML provider", status: "fail", detail: `${diagnosis.summary} ${diagnosis.correction}` });
    }
  } else checks.push({ name: "SAML provider", status: "info", detail: "SAML is disabled." });
  return NextResponse.json({ checkedAt: new Date().toISOString(), checks });
}
