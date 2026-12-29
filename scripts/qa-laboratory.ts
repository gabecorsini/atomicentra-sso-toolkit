import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { once } from "node:events";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users, sessions, oidcConfigs, samlConfigs, workspaceSignIn, authAttempts, configProfiles, workspaceMembers } from "@/db/schema";
import { ensureOwnedWorkspace } from "@/lib/workspace-provisioning";
import { encryptSecret } from "@/lib/crypto";
import { deriveOidcEndpoints } from "@/lib/oidc-endpoints";
import { oidcRequestOptions, samlRequestOptions } from "@/lib/request-options";
import { samlAuthnRequest } from "@/lib/saml-authn-request";
import { simulatePersona, type SandboxRules } from "@/lib/sandbox-persona";
import { compareRecords } from "@/lib/compare-attempts";
import { startAttempt, finishAttempt, configurationSnapshot, pendingAttempt, claimAttempt } from "@/lib/test-evidence";
import { createWorkspaceLogin, workspaceSessionCookie } from "@/lib/workspace-sso";
import { NextRequest } from "next/server";
import { enforceSameOrigin } from "@/lib/csrf";

async function main() {
  const rules: SandboxRules = {
    denied: { claim: "roles", value: "Block" },
    editor: { claim: "roles", value: "Editor" },
    viewer: { claim: "groups", value: "group-42" },
  };
  const samlEvidence = {
    protocol: "saml", validationStatus: "verified", flow: "test",
    detailExpiresAt: "2026-01-01T01:00:00Z", diagnosticsJson: null, claimsJson: "{}",
  } as const;
  const checkTime = Date.parse("2026-01-01T00:30:00Z");
  const saml = (claims: Record<string, unknown>) => simulatePersona({ ...samlEvidence, claimsJson: JSON.stringify(claims) }, rules, checkTime);
  assert.equal(saml({ roles: ["Block", "Editor"], groups: ["group-42"] }).persona, "denied");
  assert.equal(saml({ roles: ["Editor"] }).persona, "editor");
  assert.equal(saml({ roles: ["editor"], "http://schemas.microsoft.com/ws/2008/06/identity/claims/groups": "group-42" }).persona, "viewer");
  assert.equal(saml({ roles: [], groups: [] }).persona, "denied");
  assert.match(saml({ roles: [], "http://schemas.microsoft.com/claims/groups.link": "present" }).reason, /overage/);
  assert.match(saml({ roles: [] }).reason, /lacks a usable group claim/);
  const oidcEvidence = {
    ...samlEvidence, protocol: "oidc" as const,
    diagnosticsJson: JSON.stringify({ claimSources: { idToken: { roles: [], groups: [] }, userInfo: { roles: ["Editor"] }, ruleInput: "merged" } }),
  };
  assert.equal(simulatePersona(oidcEvidence, rules, checkTime).persona, "denied");
  assert.equal(simulatePersona({ ...samlEvidence, flow: "member" }, rules, checkTime).persona, "unknown");
  assert.equal(simulatePersona({ ...samlEvidence, validationStatus: "rejected" }, rules, checkTime).persona, "unknown");
  assert.equal(simulatePersona(samlEvidence, rules, checkTime + 2 * 3600 * 1000).persona, "unknown");
  assert.match(deriveOidcEndpoints("tenant", "government").issuerUrl, /login.microsoftonline.us\/tenant\/v2.0$/);
  assert.match(deriveOidcEndpoints("https://login.microsoftonline.us/tenant/v2.0").tokenUrl, /\.us\/tenant\/oauth2\/v2.0\/token$/);
  assert.match(deriveOidcEndpoints("tenant").issuerUrl, /microsoftonline.com/);
  assert.equal(deriveOidcEndpoints("https://example.okta.com/oauth2/default").authorizeUrl, "");
  assert.throws(() => deriveOidcEndpoints("https://user:password@login.microsoftonline.us/tenant/v2.0"));
  assert.throws(() => deriveOidcEndpoints("http://example.okta.com"));
  assert.throws(() => oidcRequestOptions('{"state":"caller-controlled"}'));
  assert.throws(() => samlRequestOptions('{"forceAuthn":true,"isPassive":true}'));
  const xml = samlAuthnRequest({ issuer: "https://app.example/sp", destination: "https://idp.example/sso", acs: "https://app.example/acs", nameIdFormat: "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent", options: { forceAuthn: true, authnContext: ["urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport"], comparison: "exact" } });
  assert.match(xml.context, /ForceAuthn="true"/);
  assert.match(xml.context, /RequestedAuthnContext Comparison="exact"/);
  assert.equal(compareRecords({ claim: { a: 1, b: 2 } }, { claim: { b: 2, a: 1 } }).length, 0);
  assert.deepEqual(compareRecords({ old: 1 }, { added: 2 }).map(row => row.kind).sort(), ["added", "removed"]);
  assert.equal(configurationSnapshot({ issuerUrl: "https://example.test?secret=never-export", clientSecretEncrypted: "sensitive" }).issuerUrl, "https://example.test/");

  const canonical = "https://toolkit.example.test";
  assert.equal(enforceSameOrigin(new NextRequest(`${canonical}/api/lab/attempts`, { headers: { origin: canonical } })), null);
  for (const origin of ["http://toolkit.example.test", "https://preview.example.test"]) {
    const request = new NextRequest(`${canonical}/api/lab/attempts`, { headers: { origin, "x-forwarded-host": new URL(origin).host } });
    assert.equal(enforceSameOrigin(request)?.status, 403);
  }

  const userId = crypto.randomUUID();
  const otherUser = crypto.randomUUID();
  const sessionToken = crypto.randomUUID();
  await db.insert(users).values([{ id: userId, email: `lab-${userId}@example.test` }, { id: otherUser, email: `lab-${otherUser}@example.test` }]);
  const workspace = await ensureOwnedWorkspace({ id: userId });
  const other = await ensureOwnedWorkspace({ id: otherUser });
  await db.insert(sessions).values({ sessionToken, userId, expires: new Date(Date.now() + 3600000) });
  const policyRevision = crypto.randomUUID();
  await db.insert(workspaceSignIn).values({ workspaceId: workspace.id, enabled: true, revision: policyRevision, adminRole: "Admin" });
  const secret = "fixture-client-secret";
  await db.update(oidcConfigs).set({ enabled: true, issuerUrl: "https://example.okta.com/oauth2/default", clientId: "client-one", clientSecretEncrypted: encryptSecret(secret) }).where(eq(oidcConfigs.workspaceId, workspace.id));
  const listener = createServer();
  listener.listen(0, "127.0.0.1"); await once(listener, "listening");
  const address = listener.address(); assert(address && typeof address !== "string");
  await new Promise<void>(resolve => listener.close(() => resolve()));
  const base = `http://127.0.0.1:${address.port}`;
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(address.port), "-H", "127.0.0.1"], {
    env: { ...process.env, AUTH_URL: base, NEXTAUTH_URL: base, AUTH_TRUST_HOST: "true" }, stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stdout.on("data", data => { logs = (logs + data).slice(-20000); });
  child.stderr.on("data", data => { logs = (logs + data).slice(-20000); });
  const headers = { cookie: `authjs.session-token=${sessionToken}`, origin: base, "content-type": "application/json" };
  async function call(path: string, body?: unknown, override?: Record<string, string>) {
    return fetch(`${base}/api/lab/${path}`, { method: body ? "POST" : "GET", headers: { ...headers, ...override }, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
  }
  try {
    let ready = false;
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch(`${base}/login`)).ok) { ready = true; break; } } catch { /* Server is starting. */ }
      await new Promise(resolve => setTimeout(resolve, 250));
    }
    assert(ready, logs);
    const oldSetup = await fetch(`${base}/oidc`, { headers, redirect: "manual" });
    assert.equal(oldSetup.status, 307);
    assert.equal(new URL(oldSetup.headers.get("location")!, base).pathname, "/oidc/setup");
    const oidcSetup = await fetch(`${base}/oidc/setup`, { headers, redirect: "manual" });
    assert.equal(oidcSetup.status, 200);
    assert.match(await oidcSetup.text(), /OIDC Setup/);
    const saveSaml = (body: Record<string, unknown>) => fetch(`${base}/api/saml/config`, {
      method: "POST", headers, body: JSON.stringify({ enabled: false, ...body }), redirect: "manual",
    });
    const newSaml = await saveSaml({});
    assert.equal(newSaml.status, 200);
    assert.equal((await newSaml.json()).config.signRequests, false);
    const signedSaml = await saveSaml({ signRequests: true });
    assert.equal(signedSaml.status, 200);
    assert.equal((await signedSaml.json()).config.signRequests, true);
    const legacySamlSave = await saveSaml({ name: "Legacy client edit" });
    assert.equal(legacySamlSave.status, 200);
    assert.equal((await legacySamlSave.json()).config.signRequests, true);
    assert.equal((await saveSaml({ signRequests: "false" })).status, 400);
    const unsignedSaml = await saveSaml({ signRequests: false });
    assert.equal(unsignedSaml.status, 200);
    assert.equal((await unsignedSaml.json()).config.signRequests, false);
    const initial = await call("profiles"); assert.equal(initial.status, 200, await initial.clone().text());
    assert.match(initial.headers.get("cache-control") ?? "", /\bno-store\b/);
    assert.equal(initial.headers.get("content-security-policy"), "frame-ancestors 'none'");
    assert.equal(initial.headers.get("referrer-policy"), "no-referrer");
    const initialText = await initial.text(); assert(!initialText.includes(secret)); assert(!initialText.includes("clientSecretEncrypted"));
    assert.equal((await call("preview", { protocol: "oidc" })).status, 200);
    assert.equal((await call("profiles", { protocol: "oidc", action: "save", name: "Original" })).status, 200);
    const list = await (await call("profiles")).json();
    const profileId = list.profiles[0].id;
    assert.equal((await call("profiles", { protocol: "oidc", action: "options", options: { state: "unsafe" } })).status, 400);
    assert.equal((await call("profiles", { protocol: "saml", action: "options", options: { forceAuthn: true, isPassive: true } })).status, 400);
    assert.equal((await call("profiles", { protocol: "oidc", action: "options", options: { prompt: "login", max_age: 0 } })).status, 200);
    await db.update(oidcConfigs).set({ clientId: "client-two" }).where(eq(oidcConfigs.workspaceId, workspace.id));
    assert.equal((await call("profiles", { protocol: "oidc", action: "activate", id: profileId })).status, 200);
    const [active] = await db.select().from(oidcConfigs).where(eq(oidcConfigs.workspaceId, workspace.id));
    assert.equal(active.clientId, "client-one"); assert(active.clientSecretEncrypted);
    await db.insert(configProfiles).values({ id: "other-workspace-profile", workspaceId: other.id, protocol: "oidc", name: "Private", settingsJson: "{}" });
    assert.equal((await call("profiles", { protocol: "oidc", action: "activate", id: "other-workspace-profile" })).status, 404);
    assert.equal((await call("profiles", { protocol: "oidc", action: "save", name: "Denied" }, { origin: "https://attacker.example" })).status, 403);
    const attemptId = await startAttempt(workspace.id, "oidc", active, false);
    assert(await pendingAttempt(attemptId, workspace.id, active));
    const simultaneous = await Promise.all([claimAttempt(attemptId, workspace.id, active), claimAttempt(attemptId, workspace.id, active)]);
    assert.equal(simultaneous.filter(Boolean).length, 1);
    assert.equal(await pendingAttempt(attemptId, workspace.id, { ...active, clientId: "changed-midflight" }), null);
    await db.update(oidcConfigs).set({ clientId: "later-change" }).where(eq(oidcConfigs.workspaceId, workspace.id));
    await finishAttempt({ id: attemptId, workspaceId: workspace.id, protocol: "oidc", config: active, member: false, error: new Error(`invalid_client ${secret}`) });
    assert.equal(await pendingAttempt(attemptId, workspace.id, active), null);
    const detail = await (await call(`attempts?id=${attemptId}`)).json();
    assert.equal(detail.attempt.validationStatus, "rejected"); assert.equal(JSON.parse(detail.attempt.configSnapshotJson).clientId, "client-one");
    assert(!JSON.stringify(detail).includes(secret));
    assert.equal(JSON.parse(detail.attempt.diagnosticsJson).category, "client_credentials");
    const foreignAttempt = await startAttempt(other.id, "oidc", active, false);
    assert.equal((await call(`attempts?id=${foreignAttempt}`)).status, 404);
    const otherOidcAttempt = await fetch(`${base}/api/oidc/attempt/${foreignAttempt}`, { headers });
    assert.equal(otherOidcAttempt.status, 404);
    const savedAttempt = await startAttempt(workspace.id, "oidc", active, false);
    await finishAttempt({ id: savedAttempt, workspaceId: workspace.id, protocol: "oidc", config: active, member: false, claims: { name: "Synthetic evidence" }, overallPass: true });
    assert.equal((await call("attempts", { id: foreignAttempt, action: "delete" })).status, 404);
    assert.equal((await call("attempts", { id: savedAttempt, action: "save-details" }, { origin: "https://different.example.test" })).status, 403);
    assert.equal((await call("attempts", { id: savedAttempt, action: "save-details" })).status, 200);
    const sixtyMinutesAgo = new Date(Date.now() - 60 * 60 * 1000);
    await db.update(authAttempts).set({ createdAt: sixtyMinutesAgo }).where(eq(authAttempts.id, attemptId));
    await db.update(authAttempts).set({ createdAt: sixtyMinutesAgo }).where(eq(authAttempts.id, savedAttempt));
    const unsavedDetails = (await (await call(`attempts?id=${attemptId}`)).json()).attempt;
    assert.equal(unsavedDetails.detailExpiresAt, null);
    assert.equal(unsavedDetails.configSnapshotJson, null);
    assert.equal((await call("attempts", { id: attemptId, action: "save-details" })).status, 409);
    const savedDetails = (await (await call(`attempts?id=${savedAttempt}`)).json()).attempt;
    assert.equal(JSON.parse(savedDetails.claimsJson).name, "Synthetic evidence");
    assert.equal(Date.parse(savedDetails.detailExpiresAt), sixtyMinutesAgo.getTime() + 24 * 60 * 60 * 1000);
    await db.update(authAttempts).set({ createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) }).where(eq(authAttempts.id, savedAttempt));
    const expiredOidc = await (await fetch(`${base}/api/oidc/attempt/${savedAttempt}`, { headers })).json();
    assert.deepEqual(expiredOidc.claims, {});
    assert.equal(expiredOidc.detailExpiresAt, null);
    const expiredInspector = await fetch(`${base}/inspector?attemptId=${savedAttempt}`, { headers });
    const expiredInspectorMarkup = await expiredInspector.text();
    assert(expiredInspectorMarkup.includes("Detailed evidence has expired"));
    assert(!expiredInspectorMarkup.includes("Synthetic evidence"));
    const expiredSummary = await startAttempt(workspace.id, "oidc", active, false);
    await db.update(authAttempts).set({ createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) }).where(eq(authAttempts.id, expiredSummary));
    assert.equal((await call(`attempts?id=${expiredSummary}`)).status, 404);
    await db.insert(authAttempts).values([
      { id: crypto.randomUUID(), workspaceId: workspace.id, protocol: "saml", validationStatus: "processing" },
      { id: crypto.randomUUID(), workspaceId: workspace.id, protocol: "saml", validationStatus: "verified", overallPass: true },
      { id: crypto.randomUUID(), workspaceId: workspace.id, protocol: "saml", validationStatus: "verified", overallPass: false, flow: "member", diagnosticsJson: JSON.stringify({ access: { allowed: false } }) },
      { id: crypto.randomUUID(), workspaceId: workspace.id, protocol: "saml", validationStatus: "verified", overallPass: false },
      { id: crypto.randomUUID(), workspaceId: workspace.id, protocol: "saml", validationStatus: "legacy" },
    ]);
    const history = await fetch(`${base}/history`, { headers });
    assert.equal(history.status, 200);
    const historyMarkup = await history.text();
    for (const verdict of ["Verifying", "Verified", "Access denied", "Claim checks failed", "Verification failed", "Legacy result"]) {
      assert(historyMarkup.includes(verdict), `History is missing ${verdict}`);
    }
    assert(!historyMarkup.includes(foreignAttempt), "One workspace cannot list another workspace's run");
    assert(!historyMarkup.includes(expiredSummary), "A history summary expires independently of scheduled cleanup");
    const unauthorized = await call("profiles", undefined, { cookie: "" }); assert([307, 401].includes(unauthorized.status));
    // Local Admin can inspect but cannot alter profiles. Use a real workspace cookie.
    const [policy] = await db.select().from(workspaceSignIn).where(eq(workspaceSignIn.workspaceId, workspace.id));
    const login = await createWorkspaceLogin({ workspaceId: workspace.id, policyRevision: policy.revision, protocol: "oidc", issuer: active.issuerUrl, subject: "lab-admin", claims: {}, roles: ["Admin"], rules: [], overallPass: true });
    assert(login);
    await db.update(workspaceMembers).set({ adminAssigned: true }).where(eq(workspaceMembers.subject, "lab-admin"));
    const memberHeaders = { cookie: `${workspaceSessionCookie}=${login.token}` };
    assert.equal((await call("profiles", undefined, memberHeaders)).status, 200);
    assert.equal((await call("profiles", { protocol: "oidc", action: "activate", id: profileId }, memberHeaders)).status, 401);
    assert.equal((await call("attempts", { id: savedAttempt, action: "delete" }, memberHeaders)).status, 401);
    assert.equal((await call("attempts", { id: savedAttempt, action: "delete" })).status, 200);
    assert.equal((await call(`attempts?id=${savedAttempt}`)).status, 404);
    // Disabled protocols produce a useful preflight without remote connectivity.
    await db.update(oidcConfigs).set({ enabled: false }).where(eq(oidcConfigs.workspaceId, workspace.id));
    await db.update(samlConfigs).set({ enabled: false }).where(eq(samlConfigs.workspaceId, workspace.id));
    const preflight = await call("preflight", {}); assert.equal(preflight.status, 200);
    assert((await preflight.json()).checks.some((check: { name: string }) => check.name === "Protocol URLs"));
    assert.equal((await fetch(`${base}/lab`, { headers })).status, 200);
    console.log("Laboratory endpoints, GCC High parsing, profile activation, secret protection, immutable evidence, role authorization, isolation, comparison, and request controls passed.");
  } catch (error) { console.error(logs); throw error; }
  finally {
    child.kill("SIGTERM");
    await once(child, "exit");
    await db.delete(users).where(eq(users.id, userId));
    await db.delete(users).where(eq(users.id, otherUser));
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
