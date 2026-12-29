import { authenticationEvidence } from "@/lib/authentication-evidence";
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { authAttempts, claimRules, oidcConfigs, samlConfigs, workspaces } from "@/db/schema";

export type Protocol = "saml" | "oidc";
const snapshotKeys = ["name", "activeProfileId", "issuerUrl", "authorizeUrl", "tokenUrl", "clientId", "scopes", "responseType", "enabled", "idpEntityId", "idpMetadataUrl", "idpSsoUrl", "signRequests", "wantAssertionsSigned", "wantMessageSigned", "wantEncryptedAssertions", "nameIdFormat", "requestOptionsJson"];

export function configurationSnapshot(config: Record<string, unknown>): Record<string, unknown> & { revision: string } {
  const settings: Record<string, unknown> = {};
  for (const key of snapshotKeys) {
    if (config[key] === undefined) continue;
    settings[key] = config[key];
    if (key.endsWith("Url") && typeof config[key] === "string") {
      try { const url = new URL(config[key]); url.search = ""; url.hash = ""; url.username = ""; url.password = ""; settings[key] = url.href; }
      catch { settings[key] = "Invalid URL"; }
    }
  }
  if (config.idpMetadataXml) settings.metadataDigest = createHash("sha256").update(String(config.idpMetadataXml)).digest("hex");
  if (config.clientSecretEncrypted) settings.credentialRevision = createHash("sha256").update(String(config.clientSecretEncrypted)).digest("hex");
  // The digest identifies a revision without including client secrets or signing keys.
  const revision = createHash("sha256").update(JSON.stringify(settings)).digest("hex");
  return { ...settings, revision };
}

export function diagnose(error: unknown, stage = "validation") {
  const message = error instanceof Error ? error.message : String(error);
  const rules = [
    [/state|request ID|replay|policy change/i, "browser_state", "The request state is missing, expired, changed, or already used.", "Start a fresh test in the same browser and environment. Avoid overlapping sign-ins."],
    [/access_denied|interaction_required|login_required|consent_required|AADSTS|SAML_RESPONSE_STATUS|NoPassive|AuthnFailed/i, "provider_denial", "The identity provider could not complete the requested sign-in.", "Check user assignment, consent, requested prompt, and the provider's sign-in log."],
    [/audience|\baud\b|subject confirmation|recipient|destination/i, "audience_destination", "The token audience or response destination did not match this app.", "Compare the configured client ID, entity ID, reply URL, and the current deployment's URLs."],
    [/expired|expiry|time window|notBefore|notOnOrAfter|\bexp\b|auth_time|max_age/i, "time_bounds", "The response or authentication time is outside the accepted window.", "Start a fresh sign-in and verify the provider and server clocks and requested maximum age."],
    [/signature|signing|JWKS|JWK|kid|JWT.*alg/i, "signature", "The signature could not be validated with the configured trust material.", "Check the active IdP certificate or signing key, signing requirements, and recent key rotation."],
    [/issuer|\biss\b/i, "issuer", "The received issuer does not match the configured provider.", "Use the exact tenant and cloud-specific issuer from the provider's discovery document."],
    [/secret|invalid_client|client authentication/i, "client_credentials", "The provider rejected client authentication.", "Check the client ID, secret value, expiration, and token endpoint authentication method."],
    [/metadata|discover|endpoint|fetch|ENOTFOUND|ECONN|timeout|public|HTTPS/i, "provider_configuration", "Provider configuration or connectivity could not be verified.", "Run preflight and check metadata, discovery, HTTPS endpoints, and deployment connectivity."],
  ] as const;
  const match = rules.find(([pattern]) => pattern.test(message));
  return {
    providerCode: message.match(/AADSTS\d+/)?.[0] ?? null,
    providerCorrelationId: message.match(/Correlation ID:\s*([a-f\d-]{36})/i)?.[1] ?? null,
    stage, category: match?.[1] ?? "authentication",
    summary: match?.[2] ?? "Authentication could not be verified.",
    correction: match?.[3] ?? "Run preflight, start a fresh sign-in, and compare provider configuration with a known passing run.",
  };
}

export async function startAttempt(workspaceId: string, protocol: Protocol, config: Record<string, unknown>, member: boolean) {
  const id = crypto.randomUUID();
  const rules = await db.select().from(claimRules).where(eq(claimRules.workspaceId, workspaceId));
  await db.insert(authAttempts).values({
    id, workspaceId, protocol, configId: String(config.id), flow: member ? "member" : "test",
    configSnapshotJson: JSON.stringify({ ...configurationSnapshot(config), rules: rules.filter(rule => rule.protocol === protocol || rule.protocol === "both").map(({ id, protocol, claimName, operator, expectedValue, required }) => ({ id, protocol, claimName, operator, expectedValue, required })) }),
    requestOptionsJson: String(config.requestOptionsJson ?? "{}"), validationStatus: "pending",
    diagnosticsJson: JSON.stringify({ stage: "initiation", summary: "Waiting for the identity provider callback." }),
  });
  return id;
}

export async function finishAttempt(input: {
  id?: string; workspaceId: string; protocol: Protocol; config: Record<string, unknown>;
  member: boolean; claims?: Record<string, unknown>; rules?: unknown[]; overallPass?: boolean;
  claimSources?: import("@/lib/oidc-claim-evidence").OidcClaimEvidence;
  error?: unknown; stage?: string; rawSamlResponse?: string; samlMeta?: Record<string, unknown> | null; verifiedClaims?: Record<string, unknown>;
}) {
  const id = input.id ?? await startAttempt(input.workspaceId, input.protocol, input.config, input.member);
  const diagnosis = input.error ? diagnose(input.error, input.stage) : {
    stage: "complete", category: input.overallPass ? "success" : "claim_rules",
    summary: input.overallPass ? "Protocol verification and required claim checks passed." : "Protocol verification passed; review the claim-rule results.",
    correction: input.overallPass ? "" : "Compare expected and received values in the rule results.",
  };
  const update = await db.update(authAttempts).set({
    claimsJson: JSON.stringify(input.error || input.member ? {} : input.claims ?? {}),
    rulesResultsJson: JSON.stringify(input.error || input.member ? [] : input.rules ?? []),
    ...(input.member ? { configSnapshotJson: null, requestOptionsJson: null } : {}),
    overallPass: !input.error && Boolean(input.overallPass),
    errorMessage: input.error ? diagnosis.summary : null,
    validationStatus: input.error ? "rejected" : "verified",
    diagnosticsJson: JSON.stringify({ ...diagnosis, ...(input.error || input.member ? {} : {
      claimSources: input.claimSources,
      authentication: authenticationEvidence(input.verifiedClaims ?? input.claims ?? {}, input.samlMeta ?? undefined),
    }) }),
    rawSamlResponse: input.protocol === "saml" && !input.member && !input.error ? input.rawSamlResponse ?? null : null,
    samlMetaJson: !input.error && !input.member && input.samlMeta ? JSON.stringify(input.samlMeta) : null,
  }).where(and(eq(authAttempts.id, id), eq(authAttempts.workspaceId, input.workspaceId), inArray(authAttempts.validationStatus, ["pending", "processing"]))).returning({ id: authAttempts.id });
  if (!update.length) throw new Error("Expired or already completed diagnostic attempt");
  return id;
}

export async function recordEarlyFailure(workspaceId: string, protocol: Protocol, error: unknown, stage: string) {
  const [workspace] = await db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1);
  if (!workspace) return null;
  const table = protocol === "oidc" ? oidcConfigs : samlConfigs;
  const [config] = await db.select().from(table).where(eq(table.workspaceId, workspaceId)).limit(1);
  if (!config) return null;
  return finishAttempt({ workspaceId, protocol, config, member: false, error, stage });
}

export async function diagnosticResponse(workspaceId: string, protocol: Protocol, error: string, status: number, detail?: string) {
  const id = await recordEarlyFailure(workspaceId, protocol, new Error(error), "callback");
  return NextResponse.json({ error, detail, correlationId: id }, { status });
}

export async function attachAccessEvidence(attemptId: string, workspaceId: string, token: string) {
  const { readWorkspaceLogin } = await import("@/lib/workspace-sso");
  const session = await readWorkspaceLogin(token);
  if (!session) return;
  const [attempt] = await db.select().from(authAttempts).where(and(eq(authAttempts.id, attemptId), eq(authAttempts.workspaceId, workspaceId))).limit(1);
  if (!attempt) return;
  const access = { allowed: session.allowed, admin: session.isAdmin, owner: session.isOwner,
    adminAssigned: session.member?.adminAssigned ?? false, ownerAssigned: session.member?.ownerAssigned ?? false,
    requiredClaimsPassed: session.login.overallPass, sessionExpires: session.login.expires.toISOString(),
    recordedAt: new Date().toISOString() };
  await db.update(authAttempts).set({ diagnosticsJson: JSON.stringify({ ...JSON.parse(attempt.diagnosticsJson ?? "{}"), access }) })
    .where(and(eq(authAttempts.id, attemptId), eq(authAttempts.workspaceId, workspaceId)));
}

export async function pendingAttempt(id: string, workspaceId: string, config: Record<string, unknown>) {
  const [attempt] = await db.select().from(authAttempts).where(and(eq(authAttempts.id, id), eq(authAttempts.workspaceId, workspaceId))).limit(1);
  if (!attempt || attempt.validationStatus !== "pending") return null;
  const revision = JSON.parse(attempt.configSnapshotJson ?? "{}").revision;
  return revision === configurationSnapshot(config).revision ? attempt : null;
}

export async function claimAttempt(id: string, workspaceId: string, config: Record<string, unknown>) {
  const attempt = await pendingAttempt(id, workspaceId, config);
  if (!attempt) return null;
  const [claimed] = await db.update(authAttempts).set({ validationStatus: "processing" })
    .where(and(eq(authAttempts.id, id), eq(authAttempts.workspaceId, workspaceId), eq(authAttempts.validationStatus, "pending"))).returning();
  return claimed ?? null;
}
