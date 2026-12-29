import { verify } from "node:crypto";
import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { createServer, request as httpRequest } from "node:http";
import https, { type RequestOptions } from "node:https";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { checkRateLimit, rateLimitClientIp } from "@/lib/ratelimit";
import { publicHttpsUrl } from "@/lib/url-safety";
import { readOidcState, signOidcState } from "@/lib/oidc-state";
import { readOidcClaimEvidence } from "@/lib/oidc-claim-evidence";
import { approvedOidcTokenUrl, discoverOidcProvider } from "@/lib/oidc-provider";
import { NextRequest } from "next/server";
import * as samlify from "samlify";
import { db } from "@/db";
import {
  authAttempts, oidcConfigs, samlConfigs, samlRequestStates, users, workspaceLogins, workspaceMembers, workspaceSignIn, workspaces,
} from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { runAssertions, type RuleResult } from "@/lib/assertions";
import { assertSamlConditionsTimeWindow } from "@/lib/workspace-saml-identity";
import { generateRsaKeyPair } from "@/lib/rsa";
import { encryptPrivateKey, encryptSecret } from "@/lib/crypto";
import {
  bumpWorkspacePolicy, createWorkspaceLogin, getWorkspacePolicy, hashToken, newBrowserToken, oidcStateCookie, readWorkspaceLogin, revokeWorkspaceLogin, samlBrowserCookie,
  workspaceSessionCookie,
} from "@/lib/workspace-sso";
import { GET as cleanupWorkspaces } from "@/app/api/cron/workspace-cleanup/route";
import { loadSamlIdp } from "@/lib/saml-idp-metadata";
import { getToolkitOrigin } from "@/lib/toolkit-origin";
import { GET as samlStart } from "@/app/sp/[workspaceId]/saml/initiate/route";
import { GET as samlMetadata } from "@/app/sp/[workspaceId]/saml/metadata/route";
import { POST as samlCallback } from "@/app/sp/[workspaceId]/saml/acs/route";

import { GET as oidcStart } from "@/app/sp/[workspaceId]/oidc/initiate/route";
import { GET as oidcCallback } from "@/app/sp/[workspaceId]/oidc/callback/route";

const ownerId = "qa-owner";
const base = "https://toolkit.example.test";

async function checkOidc(workspaceId: string) {
  const issuer = "https://idp.example.test";
  const clientId = "qa-toolkit";
  const redirectUri = `${base}/sp/${workspaceId}/oidc/callback`;
  const secret = crypto.randomUUID();
  const keys = await generateKeyPair("RS256");
  const jwk = { ...await exportJWK(keys.publicKey), kid: "qa-key", use: "sig", alg: "RS256" };
  let nonce: string | null;
  let challenge: string | null;
  let roles = ["User"];
  let advertisedIssuer = issuer;
  let provideUserInfo = true;
  let exchanges = 0;
  const provider = createServer(async (req, res) => {
    if (req.url === "/.well-known/openid-configuration") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
        issuer: advertisedIssuer, userinfo_endpoint: provideUserInfo ? `${issuer}/userinfo` : undefined, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`, jwks_uri: `${issuer}/jwks`,
        id_token_signing_alg_values_supported: ["RS256"], token_endpoint_auth_methods_supported: ["client_secret_basic"],
      }));
      return;
    }
    if (req.url === "/jwks") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ keys: [jwk] }));
      return;
    }
    if (req.url === "/userinfo") {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ sub: "oidc-member", name: "Name from UserInfo" }));
      return;
    }
    if (req.url !== "/token") {
      res.writeHead(404).end();
      return;
    }
    exchanges++;
    const chunks: Buffer[] = [];
    for await (const part of req) chunks.push(part);
    const body = new URLSearchParams(Buffer.concat(chunks).toString());
    const verifier = body.get("code_verifier") ?? "";
    const digest = await crypto.subtle.digest("SHA-256", Buffer.from(verifier));
    if (body.get("redirect_uri") !== redirectUri || Buffer.from(digest).toString("base64url") !== challenge ||
      req.headers.authorization !== `Basic ${Buffer.from(`${clientId}:${secret}`).toString("base64")}`) {
      res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ error: "invalid_grant" }));
      return;
    }
    const idToken = await new SignJWT({ nonce, roles, auth_time: Math.floor(Date.now() / 1000), amr: ["pwd"], name: "Test OIDC member" })
      .setProtectedHeader({ alg: "RS256", kid: jwk.kid }).setIssuer(issuer).setAudience(clientId)
      .setSubject("oidc-member").setIssuedAt().setExpirationTime("5m").sign(keys.privateKey);
    res.writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify({ id_token: idToken, access_token: "qa-access-token", token_type: "Bearer" }));
  });

  await new Promise<void>((resolve) => provider.listen(0, "127.0.0.1", resolve));
  const localAddress = provider.address();
  assert(localAddress && typeof localAddress !== "string");
  const endpoint = `http://127.0.0.1:${localAddress.port}`;
  const originalRequest = https.request;
  const originalTrustedHeader = process.env.TRUSTED_CLIENT_IP_HEADER;
  process.env.TRUSTED_CLIENT_IP_HEADER = "x-fixture-ip";
  const fixtureIp = { "x-fixture-ip": "192.0.2.77" };
  const rejectionIp = { "x-fixture-ip": "192.0.2.78" };
  // Route only this fixture's logical HTTPS origin to its ephemeral loopback transport.
  https.request = ((url: string, options: RequestOptions) => {
    const destination = new URL(url);
    assert.equal(destination.origin, issuer);
    assert.equal(typeof options.lookup, "function");
    return httpRequest(new URL(destination.pathname + destination.search, endpoint), {
      method: options.method, headers: options.headers,
    });
  }) as typeof https.request;
  try {
    await db.update(oidcConfigs).set({
      issuerUrl: issuer, clientId, clientSecretEncrypted: encryptSecret(secret),
      requestOptionsJson: JSON.stringify({ prompt: "login", max_age: 300, login_hint: "qa@example.test" }),
    }).where(eq(oidcConfigs.workspaceId, workspaceId));

    advertisedIssuer = issuer + "/";
    await assert.rejects(discoverOidcProvider({ issuerUrl: issuer, authorizeUrl: null, tokenUrl: null }), /issuer mismatch/);
    advertisedIssuer = issuer;

    const begin = async (headers: Record<string, string> = fixtureIp) => {
      const initiated = await oidcStart(new NextRequest(`${base}/sp/${workspaceId}/oidc/initiate?mode=member`, { headers }), {
        params: Promise.resolve({ workspaceId }),
      });
      const location = initiated.headers.get("location");
      assert(location, await initiated.clone().text());
      const authorize = new URL(location);
      assert.equal(authorize.searchParams.get("prompt"), "login");
      assert.equal(authorize.searchParams.get("max_age"), "300");
      assert.equal(authorize.searchParams.get("login_hint"), "qa@example.test");
      assert.equal(authorize.searchParams.get("response_type"), "code");
      assert.equal(authorize.searchParams.get("code_challenge_method"), "S256");
      nonce = authorize.searchParams.get("nonce");
      challenge = authorize.searchParams.get("code_challenge");
      const state = authorize.searchParams.get("state");
      const cookie = initiated.cookies.get(oidcStateCookie(workspaceId))?.value;
      assert(cookie && state && challenge && nonce);
      return { cookie, state };
    };

    async function callback(
      { cookie, state }: Awaited<ReturnType<typeof begin>>,
      fields: Record<string, string>,
      fragment = "",
    ) {
      const query = new URLSearchParams({ ...fields, state });
      const hash = fragment ? `#${fragment}` : "";
      return oidcCallback(new NextRequest(`${redirectUri}?${query}${hash}`, {
        headers: { ...fixtureIp, cookie: `${oidcStateCookie(workspaceId)}=${encodeURIComponent(cookie)}` },
      }), { params: Promise.resolve({ workspaceId }) });
    }

    async function rejectedCallback(fields: Record<string, string>, fragment = "") {
      const started = await begin(rejectionIp);
      const query = new URLSearchParams({ ...fields, state: started.state });
      const hash = fragment ? `#${fragment}` : "";
      return oidcCallback(new NextRequest(`${redirectUri}?${query}${hash}`, {
        headers: { ...rejectionIp, cookie: `${oidcStateCookie(workspaceId)}=${encodeURIComponent(started.cookie)}` },
      }), { params: Promise.resolve({ workspaceId }) });
    }

    async function assertRejectedMemberCallback(response: Awaited<ReturnType<typeof callback>>) {
      assert.equal(response.cookies.has(workspaceSessionCookie), false);
      assert.match(response.headers.get("location") ?? "", /error=authentication/);
    }

    const signIn = async () => {
      const result = await callback(await begin(), { code: "qa-code" });
      assert.equal(result.headers.get("location"), `${base}/workspace`);
      const session = await readWorkspaceLogin(result.cookies.get(workspaceSessionCookie)?.value);
      assert(session?.member);
      return session;
    }

    await assertRejectedMemberCallback(await rejectedCallback({ error: "access_denied", error_description: "The user cancelled authentication" }));
    const unexpectedSuccesses: Record<string, string>[] = [
      {},
      { id_token: "front-channel-id-token" },
      { access_token: "front-channel-access-token", token_type: "Bearer" },
      { code: "qa-code", id_token: "hybrid-id-token" },
    ];
    for (const fields of unexpectedSuccesses) {
      await assertRejectedMemberCallback(await rejectedCallback(fields));
    }
    await assertRejectedMemberCallback(await rejectedCallback(
      {},
      "id_token=front-channel-id-token&access_token=front-channel-access-token&token_type=Bearer",
    ));
    assert.equal(exchanges, 0);

    const initial = await signIn();
    assert.equal(initial.member?.displayName, "Test OIDC member");
    assert.equal(initial.isAdmin, false);
    assert(initial.member);
    await db.update(workspaceMembers).set({ adminAssigned: true }).where(eq(workspaceMembers.id, initial.member.id));
    assert.equal((await signIn()).isAdmin, false);
    roles = ["Admin"];
    assert.equal((await signIn()).isAdmin, true);
    roles = ["User"];
    assert.equal((await signIn()).isAdmin, false);

    for (const expectUserInfo of [true, false]) {
      provideUserInfo = expectUserInfo;
      const started = await begin();
      const state = readOidcState(started.cookie);
      assert(state?.attemptId);
      // Reuse the fixture's correlated request to exercise the diagnostic callback.
      const result = await callback({ ...started, cookie: signOidcState({ ...state, member: false }) }, { code: "qa-code" });
      assert.match(result.headers.get("location") ?? "", /inspector/);
      const [record] = await db.select().from(authAttempts).where(eq(authAttempts.id, state.attemptId));
      const source = readOidcClaimEvidence(record.diagnosticsJson);
      assert.equal(source?.idToken.name, "Test OIDC member");
      assert.equal(source?.userInfo?.name, expectUserInfo ? "Name from UserInfo" : undefined);
      assert.equal(source?.ruleInput, expectUserInfo ? "merged" : "id_token");
      assert.equal(JSON.parse(record.claimsJson).name, expectUserInfo ? "Name from UserInfo" : "Test OIDC member");
    }
    assert.equal(readOidcClaimEvidence(null), null);
  } finally {
    https.request = originalRequest;
    if (originalTrustedHeader === undefined) delete process.env.TRUSTED_CLIENT_IP_HEADER;
    else process.env.TRUSTED_CLIENT_IP_HEADER = originalTrustedHeader;
    provider.closeAllConnections();
    await new Promise<void>((resolve) => provider.close(() => resolve()));
  }
}

function checkSamlConditionsTimeWindow() {
  const before = "2026-01-01T00:00:00.000Z";
  const after = "2026-01-01T00:01:00.000Z";
  const open = Date.parse(before);
  const close = Date.parse(after);
  const conditions = { notBefore: before, notOnOrAfter: after };

  assert.doesNotThrow(() => assertSamlConditionsTimeWindow(conditions, open));
  assert.doesNotThrow(() => assertSamlConditionsTimeWindow(conditions, close - 1));
  assert.doesNotThrow(() => assertSamlConditionsTimeWindow({}, open));
  assert.throws(() => assertSamlConditionsTimeWindow({ notBefore: before }, open - 1), /assertion time window/);
  assert.throws(() => assertSamlConditionsTimeWindow({ notOnOrAfter: after }, close), /assertion time window/);
  assert.throws(() => assertSamlConditionsTimeWindow(conditions, close + 1), /assertion time window/);
  assert.throws(() => assertSamlConditionsTimeWindow({ notBefore: "invalid" }, open), /assertion time window/);
  assert.throws(() => assertSamlConditionsTimeWindow({ notOnOrAfter: "" }, open), /assertion time window/);
}

async function main() {
  checkSamlConditionsTimeWindow();
  process.env.NEXTAUTH_SECRET ??= crypto.randomUUID();
  assert.equal(publicHttpsUrl("https://login.microsoftonline.com").protocol, "https:");
  assert.throws(() => publicHttpsUrl("http://idp.example.test"));
  assert.throws(() => approvedOidcTokenUrl("https://idp.example.test", "https://other.example.test/token"));
  for (const operator of ["equals", "contains", "startsWith", "regex", "exists"] as const) {
    const assertion = runAssertions({}, [{ id: "missing", claimName: "missing", operator, expectedValue: "", required: true }]);
    assert.equal(assertion.overallPass, false);
  }
  const regexResult = runAssertions({ department: "Engineering" }, [{
    id: "match", claimName: "department", operator: "regex", expectedValue: "^Eng", required: true,
  }]);
  assert.equal(regexResult.overallPass, true);
  assert.match(process.env.TURSO_DATABASE_URL ?? "", /^file:\/tmp\//, "Use a new temporary QA database");
  assert.equal(process.env.NEXTAUTH_URL, base);
  const previousAuthUrl = process.env.AUTH_URL;
  delete process.env.AUTH_URL;
  assert.equal(getToolkitOrigin(), base);
  delete process.env.NEXTAUTH_URL;
  assert.equal(getToolkitOrigin(), null);
  process.env.NEXTAUTH_URL = "https://wrong-environment.example.test";
  process.env.AUTH_URL = `${base}/api/auth`;

  const keys = await generateRsaKeyPair();
  const workspaceId = crypto.randomUUID();
  const otherId = crypto.randomUUID();
  await db.insert(users).values({ id: ownerId });
  await db.insert(workspaces).values([workspaceId, otherId].map((id) => ({
    id, userId: ownerId, name: "QA workspace", slug: id,
    publicKeyPem: keys.publicKey, certPem: keys.certPem, privateKeyEncrypted: encryptPrivateKey(keys.privateKey),
  })));
  await db.insert(workspaceSignIn).values([workspaceId, otherId].map((id) => ({ workspaceId: id, enabled: true })));
  await db.insert(oidcConfigs).values([workspaceId, otherId].map((id) => ({
    id, workspaceId: id, issuerUrl: "https://idp.example.test", clientId: "qa-toolkit",
  })));

  const input = {
    workspaceId, protocol: "oidc" as const, issuer: "https://idp.example.test", subject: "member-123",
    claims: { name: "Test Member", preferred_username: "member@example.test" },
    rules: [] as RuleResult[], overallPass: true, roles: [] as string[],
  };
  const start = async (overrides: Partial<typeof input> = {}) => {
    const policy = await getWorkspacePolicy(overrides.workspaceId ?? input.workspaceId);
    assert(policy);
    const session = await createWorkspaceLogin({ ...input, ...overrides, policyRevision: policy.revision });
    assert(session);
    const login = await readWorkspaceLogin(session.token);
    assert(login);
    return { session, login };
  };
  const first = await start();
  assert.equal(first.login.allowed, true);
  assert.equal(first.login.isAdmin, false);
  assert.equal(first.login.member?.username, "member@example.test");
  assert.notEqual(first.login.login.tokenHash, first.session.token);
  assert.equal(first.login.login.tokenHash, await hashToken(first.session.token));
  assert(first.login.member);

  const otherWorkspace = await start({ workspaceId: otherId, roles: ["Admin"] });
  assert.notEqual(first.login.member.id, otherWorkspace.login.member?.id);
  assert.equal(otherWorkspace.login.isAdmin, false);
  const otherIssuer = await start({ issuer: "https://another.example.test", roles: ["Admin"] });
  assert.notEqual(first.login.member.id, otherIssuer.login.member?.id);
  assert.equal(otherIssuer.login.isAdmin, false);

  await db.update(workspaceMembers).set({ adminAssigned: true }).where(eq(workspaceMembers.id, first.login.member.id));
  assert.equal((await readWorkspaceLogin(first.session.token))?.isAdmin, false);
  assert.equal((await start({ roles: ["admin", "SuperAdmin"] })).login.isAdmin, false);
  const elevated = await start({ roles: ["User", "Admin"] });
  assert.equal(elevated.login.member?.id, first.login.member.id);
  assert.equal(elevated.login.isAdmin, true);
  assert.equal(elevated.session.maxAge, 900);

  assert.equal(elevated.login.isOwner, false);
  await db.update(workspaceMembers).set({ ownerAssigned: true }).where(eq(workspaceMembers.id, first.login.member.id));
  assert.equal((await start({ roles: ["Admin"] })).login.isOwner, true);
  assert.equal((await start({ roles: [] })).login.isOwner, false);
  assert.equal((await readWorkspaceLogin(otherWorkspace.session.token))?.isOwner, false);
  await db.update(workspaceMembers).set({ ownerAssigned: false }).where(eq(workspaceMembers.id, first.login.member.id));
  assert.equal((await readWorkspaceLogin(elevated.session.token))?.isOwner, false);

  const failed = runAssertions(input.claims, [{
    id: "required-test", claimName: "department", operator: "equals", expectedValue: "Engineering", required: true,
  }]);
  const blocked = await start({ overallPass: failed.overallPass, rules: failed.results, roles: ["Admin"], subject: "new-blocked-subject" });
  assert.equal(blocked.login.allowed, false);
  assert.equal(blocked.login.member, null);
  assert.equal(JSON.parse(blocked.login.login.rulesJson)[0].expectedValue, "Engineering");
  await db.update(workspaceSignIn).set({ enforceClaims: false }).where(eq(workspaceSignIn.workspaceId, workspaceId));
  const audited = await start({ overallPass: failed.overallPass, rules: failed.results, roles: ["Admin"] });
  assert.equal(audited.login.allowed, true);
  assert.equal(audited.login.isAdmin, false);
  await db.update(workspaceSignIn).set({ enforceClaims: true }).where(eq(workspaceSignIn.workspaceId, workspaceId));
  assert.equal((await readWorkspaceLogin(audited.session.token))?.allowed, false);

  await db.update(workspaceMembers).set({ adminAssigned: false }).where(eq(workspaceMembers.id, first.login.member.id));
  assert.equal((await readWorkspaceLogin(elevated.session.token))?.isAdmin, false);
  await db.update(oidcConfigs).set({ enabled: false }).where(eq(oidcConfigs.workspaceId, workspaceId));
  assert.equal(await readWorkspaceLogin(first.session.token), null);
  await db.update(oidcConfigs).set({ enabled: true }).where(eq(oidcConfigs.workspaceId, workspaceId));
  await revokeWorkspaceLogin(first.session.token);
  assert.equal(await readWorkspaceLogin(first.session.token), null);
  await db.update(workspaceLogins).set({ expires: new Date(0) }).where(eq(workspaceLogins.tokenHash, elevated.login.login.tokenHash));
  assert.equal(await readWorkspaceLogin(elevated.session.token), null);

  const issuer = "https://idp.example.test/saml";
  const acs = `${base}/sp/${workspaceId}/saml/acs`;
  const persistent = "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent";
  const idp = samlify.IdentityProvider({
    entityID: issuer,
    nameIDFormat: [persistent],
    privateKey: keys.privateKey,
    signingCert: keys.certPem,
    singleSignOnService: [{ Binding: samlify.Constants.BindingNamespace.Redirect, Location: `${issuer}/login` }],
  });
  assert.equal((await loadSamlIdp({ idpMetadataXml: idp.getMetadata() })).entityMeta.getEntityID(), issuer);
  await assert.rejects(loadSamlIdp({ idpMetadataXml: "https://login.microsoftonline.com/example/saml2" }), /valid XML/);
  await assert.rejects(loadSamlIdp({ idpMetadataXml: "<html><body>Sign in</body></html>" }), /identity provider EntityDescriptor/);

  const noState = await samlCallback(new NextRequest(acs, {
    method: "POST",
    body: new URLSearchParams(),
  }), { params: Promise.resolve({ workspaceId }) });
  assert.equal(noState.status, 400);
  const noStateBody = await noState.json();
  assert.match(noStateBody.detail, /start SAML sign-in from the workspace/i);
  assert.equal(noState.cookies.has(workspaceSessionCookie), false);

  // The SAML metadata must advertise the configured Auth.js origin even on a different preview alias.
  const metadata = await samlMetadata(new NextRequest(`https://preview-alias.example.test/sp/${workspaceId}/saml/metadata`), {
    params: Promise.resolve({ workspaceId }),
  });
  assert.equal(metadata.status, 200);
  const metadataXml = await metadata.text();
  assert(metadataXml.includes(`entityID="${base}/sp/${workspaceId}"`));
  assert(metadataXml.includes(`Location="${acs}"`));
  assert.match(metadataXml, /AuthnRequestsSigned="false"/);
  const sp = samlify.ServiceProvider({
    entityID: `${base}/sp/${workspaceId}`,
    wantAssertionsSigned: true,
    assertionConsumerService: [{ Binding: samlify.Constants.BindingNamespace.Post, Location: acs }],
  });
  await db.insert(samlConfigs).values({ id: workspaceId, workspaceId, idpMetadataXml: idp.getMetadata(), signRequests: false });
  const unsignedSaml = await samlStart(new NextRequest(`${base}/sp/${workspaceId}/saml/initiate?mode=member`), {
    params: Promise.resolve({ workspaceId }),
  });
  assert.equal(unsignedSaml.status, 302);
  const unsignedLocation = new URL(unsignedSaml.headers.get("location")!);
  assert(unsignedLocation.searchParams.has("SAMLRequest"));
  assert.equal(unsignedLocation.searchParams.has("Signature"), false);
  assert.equal(unsignedLocation.searchParams.has("SigAlg"), false);

  const requiredSigningMetadata = idp.getMetadata().replace('WantAuthnRequestsSigned="false"', 'WantAuthnRequestsSigned="true"');
  await db.update(samlConfigs).set({ idpMetadataXml: requiredSigningMetadata }).where(eq(samlConfigs.id, workspaceId));
  const missingSignature = await samlStart(new NextRequest(`${base}/sp/${workspaceId}/saml/initiate?mode=member`), {
    params: Promise.resolve({ workspaceId }),
  });
  assert.equal(missingSignature.status, 400);
  assert.match((await missingSignature.json()).error, /enable Sign authentication requests/);
  await db.update(samlConfigs).set({ signRequests: true }).where(eq(samlConfigs.id, workspaceId));
  const initiatedSaml = await samlStart(new NextRequest(`https://preview-alias.example.test/sp/${workspaceId}/saml/initiate?mode=member`), {
    params: Promise.resolve({ workspaceId }),
  });
  assert.equal(initiatedSaml.status, 302);
  assert(initiatedSaml.cookies.has(samlBrowserCookie(workspaceId)));
  const generatedRequest = new URL(initiatedSaml.headers.get("location")!).searchParams.get("SAMLRequest");
  assert(generatedRequest);
  const signedLocation = new URL(initiatedSaml.headers.get("location")!);
  const signedQuery = new URLSearchParams({ SAMLRequest: generatedRequest, SigAlg: signedLocation.searchParams.get("SigAlg")! });
  assert(verify("RSA-SHA256", Buffer.from(signedQuery.toString()), keys.publicKey, Buffer.from(signedLocation.searchParams.get("Signature")!, "base64")));
  await db.update(samlConfigs).set({ idpMetadataXml: idp.getMetadata() }).where(eq(samlConfigs.id, workspaceId));
  const requestXml = inflateRawSync(Buffer.from(generatedRequest, "base64")).toString("utf8");
  assert(requestXml.includes(`${base}/sp/${workspaceId}`));
  assert(requestXml.includes(`AssertionConsumerServiceURL="${acs}"`));
  assert(!requestXml.includes("wrong-environment.example.test"));
  await db.update(samlConfigs).set({ requestOptionsJson: JSON.stringify({ forceAuthn: true, nameIdFormat: "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent", authnContext: ["urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport"], comparison: "exact" }) }).where(eq(samlConfigs.workspaceId, workspaceId));
  const configuredRequest = await samlStart(new NextRequest(`${base}/sp/${workspaceId}/saml/initiate?mode=member`), { params: Promise.resolve({ workspaceId }) });
  const configuredXml = inflateRawSync(Buffer.from(new URL(configuredRequest.headers.get("location")!).searchParams.get("SAMLRequest")!, "base64")).toString("utf8");
  assert.match(configuredXml, /ForceAuthn="true"/);
  assert.match(configuredXml, /RequestedAuthnContext Comparison="exact"/);
  await db.update(samlConfigs).set({ requestOptionsJson: "{}" }).where(eq(samlConfigs.workspaceId, workspaceId));

  const requestId = "_qa_request";
  const browserToken = newBrowserToken();
  await db.insert(samlRequestStates).values({
    id: `member:${await hashToken(browserToken)}`, workspaceId, requestId,
  });
  const saml = await idp.createLoginResponse(sp, { extract: { request: { id: requestId } } }, "post", { email: "persistent-member" });
  const body = () => {
    const form = new FormData();
    form.set("SAMLResponse", saml.context);
    return form;
  };
  const samlRequest = () => new NextRequest(acs, {
    method: "POST", headers: { cookie: `${samlBrowserCookie(workspaceId)}=${browserToken}` }, body: body(),
  });
  await db.update(samlConfigs).set({ wantMessageSigned: true }).where(eq(samlConfigs.workspaceId, workspaceId));
  const mismatch = await samlCallback(samlRequest(), { params: Promise.resolve({ workspaceId }) });
  assert.match(mismatch.headers.get("location") ?? "", /error=authentication/);
  assert.equal(mismatch.cookies.has(workspaceSessionCookie), false);
  await db.update(samlConfigs).set({ wantMessageSigned: false }).where(eq(samlConfigs.workspaceId, workspaceId));

  const callback = await samlCallback(samlRequest(), { params: Promise.resolve({ workspaceId }) });
  assert.equal(callback.status, 303);
  assert.equal(callback.headers.get("location"), `${base}/workspace`);
  const samlLogin = await readWorkspaceLogin(callback.cookies.get(workspaceSessionCookie)?.value);
  assert.equal(samlLogin?.member?.subject, "nameid:persistent-member");
  assert.equal(samlLogin?.allowed, true);
  assert.equal(samlLogin?.isAdmin, false);
  const [memberAttempt] = await db.select().from(authAttempts).where(and(
    eq(authAttempts.workspaceId, workspaceId),
    eq(authAttempts.protocol, "saml"),
    eq(authAttempts.flow, "member"),
    eq(authAttempts.validationStatus, "verified"),
  ));
  assert(memberAttempt);
  assert.equal(memberAttempt.rawSamlResponse, null);
  assert.equal(memberAttempt.claimsJson, "{}");

  const retried = await samlCallback(samlRequest(), { params: Promise.resolve({ workspaceId }) });
  assert.equal(retried.status, 400);
  assert.equal(retried.cookies.has(workspaceSessionCookie), false);

  const diagnosticRequestId = "_qa_diagnostic_request";
  const diagnosticToken = newBrowserToken();
  await db.insert(samlRequestStates).values({
    id: `test:${await hashToken(diagnosticToken)}`, workspaceId, requestId: diagnosticRequestId,
  });
  await db.update(samlConfigs).set({ wantAssertionsSigned: false, wantMessageSigned: true })
    .where(eq(samlConfigs.workspaceId, workspaceId));
  const responseSigningSp = samlify.ServiceProvider({
    entityID: `${base}/sp/${workspaceId}`,
    wantMessageSigned: true,
    assertionConsumerService: [{ Binding: samlify.Constants.BindingNamespace.Post, Location: acs }],
  });
  const responseSigned = await idp.createLoginResponse(
    responseSigningSp, { extract: { request: { id: diagnosticRequestId } } }, "post", { email: "diagnostic-member" }
  );
  const diagnostic = await samlCallback(new NextRequest(acs, {
    method: "POST",
    headers: { cookie: `${samlBrowserCookie(workspaceId)}=${diagnosticToken}` },
    body: new URLSearchParams({ SAMLResponse: responseSigned.context }),
  }), { params: Promise.resolve({ workspaceId }) });
  assert.equal(diagnostic.status, 303);
  const diagnosticLocation = new URL(diagnostic.headers.get("location")!);
  assert.equal(diagnosticLocation.pathname, "/inspector");
  const attemptId = diagnosticLocation.searchParams.get("attemptId");
  assert(attemptId);
  const [attempt] = await db.select().from(authAttempts).where(eq(authAttempts.id, attemptId));
  assert.equal(attempt.overallPass, true);
  assert.equal(attempt.rawSamlResponse, responseSigned.context);
  assert.equal(diagnostic.cookies.has(workspaceSessionCookie), false);

  const encryptedRequestId = "_qa_encrypted_request";
  const encryptedToken = newBrowserToken();
  await db.insert(samlRequestStates).values({
    id: `member:${await hashToken(encryptedToken)}`, workspaceId, requestId: encryptedRequestId,
  });
  await db.update(samlConfigs).set({
    wantAssertionsSigned: true, wantMessageSigned: true, wantEncryptedAssertions: true,
  }).where(eq(samlConfigs.workspaceId, workspaceId));
  const encryptedIdp = samlify.IdentityProvider({
    metadata: idp.getMetadata(), privateKey: keys.privateKey, isAssertionEncrypted: true,
  });
  const encryptionSp = samlify.ServiceProvider({
    entityID: `${base}/sp/${workspaceId}`,
    wantAssertionsSigned: true,
    wantMessageSigned: true,
    isAssertionEncrypted: true,
    encryptCert: keys.certPem,
    assertionConsumerService: [{ Binding: samlify.Constants.BindingNamespace.Post, Location: acs }],
  });
  const encryptedResponse = await encryptedIdp.createLoginResponse(
    encryptionSp, { extract: { request: { id: encryptedRequestId } } },
    "post", { email: "encrypted-member" }, undefined, true,
  );
  const encryptedLogin = await samlCallback(new NextRequest(acs, {
    method: "POST",
    headers: { cookie: `${samlBrowserCookie(workspaceId)}=${encryptedToken}` },
    body: new URLSearchParams({ SAMLResponse: encryptedResponse.context }),
  }), { params: Promise.resolve({ workspaceId }) });
  assert.equal(encryptedLogin.headers.get("location"), `${base}/workspace`);
  assert((await readWorkspaceLogin(encryptedLogin.cookies.get(workspaceSessionCookie)?.value))?.allowed);

  const active = await start();
  await bumpWorkspacePolicy(workspaceId);
  assert.equal(await readWorkspaceLogin(active.session.token), null);
  assert.equal(await createWorkspaceLogin({ ...input, policyRevision: active.login.policy.revision }), null);

  await checkOidc(workspaceId);

  const rateRequest = new NextRequest(base, { headers: { "x-forwarded-for": "198.51.100.1" } });
  assert.equal(process.env.UPSTASH_REDIS_REST_URL, undefined);
  assert.equal(process.env.UPSTASH_REDIS_REST_TOKEN, undefined);
  const previousTrustedHeader = process.env.TRUSTED_CLIENT_IP_HEADER;
  process.env.TRUSTED_CLIENT_IP_HEADER = "x-fixture-ip";
  try {
    assert.equal((await checkRateLimit(new NextRequest(base, { headers: { "x-fixture-ip": "192.0.2.90" } }), `${workspaceId}-missing-upstash`)).allowed, true);
  } finally {
    if (previousTrustedHeader === undefined) delete process.env.TRUSTED_CLIENT_IP_HEADER;
    else process.env.TRUSTED_CLIENT_IP_HEADER = previousTrustedHeader;
  }
  assert.equal(rateLimitClientIp(new Headers()), "unknown");
  assert.equal(rateLimitClientIp(new Headers({ "x-untrusted": "192.0.2.2" })), "unknown");
  const savedVercel = process.env.VERCEL;
  try {
    process.env.VERCEL = "1";
    assert.equal(rateLimitClientIp(new Headers({ "x-forwarded-for": "192.0.2.2" })), "unknown");
    assert.equal(rateLimitClientIp(new Headers({ "x-vercel-forwarded-for": "192.0.2.2" })), "192.0.2.2");
    assert.equal(rateLimitClientIp(new Headers({ "x-vercel-forwarded-for": "invalid" })), "unknown");
  } finally {
    if (savedVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = savedVercel;
  }
  const originalNow = Date.now;
  try {
    Date.now = () => 1800000000000;
    for (let i = 0; i < 20; i++) assert.equal((await checkRateLimit(rateRequest, workspaceId)).allowed, true);
    assert.equal((await checkRateLimit(rateRequest, workspaceId)).allowed, false);
    Date.now = () => 1800000060000;
    assert.equal((await checkRateLimit(rateRequest, workspaceId)).allowed, true);
  } finally {
    Date.now = originalNow;
  }

  const expiredAttempt = crypto.randomUUID();
  const expiredDetails = crypto.randomUUID();
  await db.insert(authAttempts).values({
    id: expiredAttempt, workspaceId, protocol: "saml",
    createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
  });
  await db.insert(authAttempts).values({
    id: expiredDetails, workspaceId, protocol: "saml", claimsJson: '{"name":"Fixture"}', rawSamlResponse: saml.context,
    diagnosticsJson: '{"summary":"Retain summary","authentication":{"name":"Fixture"}}',
    createdAt: new Date(Date.now() - 60 * 60 * 1000),
  });
  await db.update(authAttempts).set({ rawSamlResponse: saml.context }).where(eq(authAttempts.id, memberAttempt.id));
  const previousCronSecret = process.env.CRON_SECRET;
  const cronSecret = crypto.randomUUID();
  process.env.CRON_SECRET = cronSecret;
  try {
    const cleanup = await cleanupWorkspaces(new NextRequest(`${base}/api/cron/workspace-cleanup`, {
      headers: { authorization: `Bearer ${cronSecret}` },
    }));
    assert.equal(cleanup.status, 200);
    assert.equal((await db.select().from(authAttempts).where(eq(authAttempts.id, expiredAttempt))).length, 0);
    const [retainedTest] = await db.select().from(authAttempts).where(eq(authAttempts.id, attemptId));
    const [scrubbedMember] = await db.select().from(authAttempts).where(eq(authAttempts.id, memberAttempt.id));
    const [scrubbedDetails] = await db.select().from(authAttempts).where(eq(authAttempts.id, expiredDetails));
    assert.equal(retainedTest.rawSamlResponse, responseSigned.context);
    assert.equal(scrubbedMember.rawSamlResponse, null);
    assert.equal(scrubbedMember.claimsJson, memberAttempt.claimsJson);
    assert.equal(scrubbedDetails.claimsJson, "{}");
    assert.equal(scrubbedDetails.rawSamlResponse, null);
    assert.equal(scrubbedDetails.diagnosticsJson, '{"summary":"Retain summary"}');
  } finally {
    if (previousCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = previousCronSecret;
  }

  if (previousAuthUrl === undefined) delete process.env.AUTH_URL;
  else process.env.AUTH_URL = previousAuthUrl;
  process.env.NEXTAUTH_URL = base;

  console.log("Signed OIDC and SAML sign-in, workspace isolation, claim enforcement and audit, role gating, revocation, expiry, rate-limit fallback, and diagnostic retention passed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
