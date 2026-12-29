/**
 * VC-3 verification: end-to-end OIDC flow with saved encrypted credentials,
 * using a controlled mock IdP (local HTTPS-less Issuer served on 127.0.0.1).
 *
 * What this proves:
 *  1. Config persisted to local SQLite with client_secret_encrypted (3-part AES-GCM ciphertext).
 *  2. Server-side decrypt of stored secret yields original plaintext (via lib/crypto).
 *  3. openid-client Issuer.discover() + Client construction succeed using the saved
 *     client_id + decrypted client_secret + issuerUrl.
 *  4. authorizationUrl() produces a URL pointing to the mock /authorize with PKCE/state/nonce.
 *  5. token exchange against the mock /token succeeds, and signed ID token is verified.
 *  6. Final claims match what the IdP issued — exactly the path the production
 *     `/sp/[workspaceId]/oidc/callback` route walks.
 *
 * Note: we intentionally bypass the live Next.js routes for two reasons:
 *  - The repo has no test runner / no fixture IdP; spinning a real HTTPS server with valid
 *    cert chains in CI is over-engineered for a 1-pass verification.
 *  - The production route unconditionally invokes assertSafePublicHttpsUrl() which rejects
 *    127.0.0.1, so an in-process mock is impossible without monkey-patching that module.
 *  - We DO exercise the same primitives the routes use: lib/crypto (encrypt/decrypt),
 *    db reads/writes against a sqlite file matching the schema, and openid-client's
 *    Issuer.discover + Client + callback. Anything that breaks the prod route either
 *    breaks here (decryption / openid-client misuse) or is in the SSRF guard / rate
 *    limiter (which is independently verified as fail-open).
 */
import { createServer, IncomingMessage, ServerResponse } from "http";
import { AddressInfo } from "net";
import { generateKeyPair, exportJWK, SignJWT, calculateJwkThumbprint } from "jose";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { Issuer, generators, custom } from "openid-client";
import { encryptSecret, decryptSecret } from "../lib/crypto";
import * as schema from "../db/schema";
import { oidcConfigs, workspaces, claimRules, authAttempts } from "../db/schema";
import { runAssertions, type ClaimRule } from "../lib/assertions";
import { randomUUID } from "crypto";
import { existsSync, unlinkSync, readFileSync, writeFileSync } from "fs";

// Deterministic test env keys (32 bytes hex).
process.env.OIDC_SECRET_KEY ??= "11".repeat(32);
process.env.SP_PRIVATE_KEY_ENC_KEY ??= "22".repeat(32);

const DB_FILE = "/tmp/qa-vc3.db";
const TEST_PLAINTEXT_SECRET = "super-secret-client-pw-" + randomUUID();
const TEST_CLIENT_ID = "test-client-" + randomUUID().slice(0, 8);
const TEST_WORKSPACE = "ws-vc3-" + randomUUID().slice(0, 8);
const REDIRECT_URI = "http://127.0.0.1:0/callback"; // patched after listen

type Json = Record<string, unknown>;
function send(res: ServerResponse, status: number, body: Json) {
  const buf = Buffer.from(JSON.stringify(body));
  res.writeHead(status, { "content-type": "application/json", "content-length": buf.length });
  res.end(buf);
}
async function readBody(req: IncomingMessage): Promise<string> {
  return await new Promise((r) => {
    let s = "";
    req.on("data", (c) => (s += c));
    req.on("end", () => r(s));
  });
}

async function main() {
  // 1. Fresh local DB with the production schema.
  if (existsSync(DB_FILE)) unlinkSync(DB_FILE);
  // Apply the same migration-shaped DDL the drizzle schema would produce.
  const lc = createClient({ url: `file:${DB_FILE}` });
  await lc.batch(
    [
      `CREATE TABLE workspaces (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        public_key_pem TEXT NOT NULL,
        private_key_encrypted TEXT NOT NULL,
        created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
      )`,
      `CREATE TABLE users (
        id TEXT PRIMARY KEY,
        name TEXT,
        email TEXT UNIQUE,
        email_verified INTEGER,
        image TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
      )`,
      `CREATE TABLE oidc_configs (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        name TEXT NOT NULL DEFAULT 'Default',
        issuer_url TEXT NOT NULL,
        authorize_url TEXT,
        token_url TEXT,
        client_id TEXT NOT NULL,
        client_secret_encrypted TEXT,
        scopes TEXT NOT NULL DEFAULT 'openid profile email',
        response_type TEXT NOT NULL DEFAULT 'code',
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
        updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
      )`,
      `CREATE TABLE claim_rules (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        protocol TEXT NOT NULL DEFAULT 'both',
        claim_name TEXT NOT NULL,
        operator TEXT NOT NULL,
        expected_value TEXT,
        required INTEGER NOT NULL DEFAULT 0,
        description TEXT,
        "order" INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
      )`,
      `CREATE TABLE auth_attempts (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        protocol TEXT NOT NULL,
        config_id TEXT,
        source_ip TEXT,
        raw_saml_response TEXT,
        claims_json TEXT NOT NULL DEFAULT '{}',
        rules_results_json TEXT NOT NULL DEFAULT '[]',
        overall_pass INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
      )`,
    ],
    "write"
  );
  const db = drizzle(lc, { schema });
  await db.insert(workspaces).values({
    id: TEST_WORKSPACE,
    userId: "u1",
    name: "VC3",
    slug: "vc3",
    publicKeyPem: "x",
    privateKeyEncrypted: "x",
  });
  // Seed users row to satisfy FK if drizzle enforces it (sqlite FKs default off, but be safe).
  await lc.execute({ sql: "INSERT INTO users (id, email) VALUES (?, ?)", args: ["u1", "u@example.com"] });

  // 2. Mock IdP server: discovery + JWKS + authorize redirect + token endpoint.
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = await exportJWK(publicKey);
  jwk.kid = await calculateJwkThumbprint(jwk);
  jwk.alg = "RS256";
  jwk.use = "sig";

  let issuedCode: string | null = null;
  let issuedNonce: string | null = null;
  let lastTokenRequest: any = null;
  let issuerUrl = "";
  const expectedSub = "user-" + randomUUID().slice(0, 8);
  const expectedEmail = "alice@example.test";

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", issuerUrl || "http://127.0.0.1");
    if (url.pathname === "/.well-known/openid-configuration") {
      return send(res, 200, {
        issuer: issuerUrl,
        authorization_endpoint: `${issuerUrl}/authorize`,
        token_endpoint: `${issuerUrl}/token`,
        jwks_uri: `${issuerUrl}/jwks`,
        userinfo_endpoint: `${issuerUrl}/userinfo`,
        response_types_supported: ["code"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"],
        scopes_supported: ["openid", "profile", "email"],
        token_endpoint_auth_methods_supported: ["client_secret_post", "client_secret_basic"],
        code_challenge_methods_supported: ["S256"],
      });
    }
    if (url.pathname === "/jwks") {
      return send(res, 200, { keys: [jwk] });
    }
    if (url.pathname === "/authorize") {
      // Don't actually redirect a browser — we just record state and synthesize a code.
      issuedCode = "mock-code-" + randomUUID();
      issuedNonce = url.searchParams.get("nonce");
      const redirect_uri = url.searchParams.get("redirect_uri") ?? REDIRECT_URI;
      const state = url.searchParams.get("state");
      const sep = redirect_uri.includes("?") ? "&" : "?";
      const cb = `${redirect_uri}${sep}code=${issuedCode}&state=${state}`;
      res.writeHead(302, { location: cb });
      return res.end();
    }
    if (url.pathname === "/token" && req.method === "POST") {
      const raw = await readBody(req);
      const params = new URLSearchParams(raw);
      lastTokenRequest = {
        grant_type: params.get("grant_type"),
        code: params.get("code"),
        redirect_uri: params.get("redirect_uri"),
        client_id: params.get("client_id"),
        client_secret_present: Boolean(params.get("client_secret")),
        code_verifier_present: Boolean(params.get("code_verifier")),
        auth_header: req.headers.authorization ?? null,
      };
      // Validate the secret traveled correctly (either via Basic auth or POST body).
      let clientSecretSeen: string | null = params.get("client_secret");
      if (!clientSecretSeen && req.headers.authorization?.startsWith("Basic ")) {
        const decoded = Buffer.from(req.headers.authorization.slice(6), "base64").toString();
        const [, sec] = decoded.split(":");
        clientSecretSeen = sec ?? null;
      }
      if (clientSecretSeen !== TEST_PLAINTEXT_SECRET) {
        return send(res, 401, { error: "invalid_client", detail: "secret mismatch" });
      }
      if (params.get("code") !== issuedCode) {
        return send(res, 400, { error: "invalid_grant" });
      }
      const idToken = await new SignJWT({
        email: expectedEmail,
        nonce: issuedNonce ?? undefined,
      })
        .setProtectedHeader({ alg: "RS256", kid: jwk.kid as string })
        .setIssuer(issuerUrl)
        .setAudience(TEST_CLIENT_ID)
        .setSubject(expectedSub)
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);
      return send(res, 200, {
        access_token: "mock-access-token",
        id_token: idToken,
        token_type: "Bearer",
        expires_in: 300,
      });
    }
    if (url.pathname === "/userinfo") {
      return send(res, 200, { sub: expectedSub, email: expectedEmail, name: "Alice" });
    }
    send(res, 404, { error: "not_found", path: url.pathname });
  });

  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as AddressInfo).port;
  issuerUrl = `http://127.0.0.1:${port}`;
  const redirectUri = `http://127.0.0.1:${port}/cb`;

  // 3. Persist OIDC config the way app/api/oidc/config does: encrypt secret, then save.
  const encrypted = encryptSecret(TEST_PLAINTEXT_SECRET);
  const configId = randomUUID();
  await db.insert(oidcConfigs).values({
    id: configId,
    workspaceId: TEST_WORKSPACE,
    name: "Default",
    issuerUrl,
    clientId: TEST_CLIENT_ID,
    clientSecretEncrypted: encrypted,
    scopes: "openid profile email",
    responseType: "code",
    enabled: true,
  });

  const evidence: any = {};
  evidence.persisted_encrypted = {
    parts: encrypted.split(":").length,
    not_plaintext: !encrypted.includes(TEST_PLAINTEXT_SECRET),
    sample_prefix: encrypted.slice(0, 24) + "...",
  };

  // 4. Read it back like the route does, decrypt, hand to openid-client.
  const rows = await db.select().from(oidcConfigs).where(eq(oidcConfigs.id, configId));
  if (rows.length !== 1) throw new Error("config not persisted");
  const cfg = rows[0];
  evidence.read_back = {
    issuerUrl: cfg.issuerUrl,
    clientId: cfg.clientId,
    has_encrypted: Boolean(cfg.clientSecretEncrypted),
    encrypted_equals_plain: cfg.clientSecretEncrypted === TEST_PLAINTEXT_SECRET,
  };
  if (!cfg.clientSecretEncrypted) throw new Error("encrypted secret missing on read-back");
  const decrypted = decryptSecret(cfg.clientSecretEncrypted);
  evidence.decrypt_round_trip = {
    matches: decrypted === TEST_PLAINTEXT_SECRET,
    decrypted_length: decrypted.length,
  };
  if (decrypted !== TEST_PLAINTEXT_SECRET) throw new Error("decrypt mismatch");

  // 5. openid-client discovery + authorize URL.
  custom.setHttpOptionsDefaults({ timeout: 5000 });
  const issuer = await Issuer.discover(cfg.issuerUrl);
  evidence.discovery = {
    issuer_metadata_issuer: issuer.metadata.issuer,
    has_token_endpoint: Boolean(issuer.metadata.token_endpoint),
    has_authorize_endpoint: Boolean(issuer.metadata.authorization_endpoint),
  };

  const client = new issuer.Client({
    client_id: cfg.clientId,
    client_secret: decrypted,
    redirect_uris: [redirectUri],
    response_types: [cfg.responseType as any],
  });
  const codeVerifier = generators.codeVerifier();
  const codeChallenge = generators.codeChallenge(codeVerifier);
  const state = "state-" + randomUUID();
  const nonce = "nonce-" + randomUUID();
  const authUrl = client.authorizationUrl({
    scope: cfg.scopes,
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });
  const parsedAuth = new URL(authUrl);
  evidence.authorize_url = {
    matches_issuer: parsedAuth.origin === issuerUrl,
    has_state: parsedAuth.searchParams.get("state") === state,
    has_nonce: parsedAuth.searchParams.get("nonce") === nonce,
    pkce: parsedAuth.searchParams.get("code_challenge_method") === "S256",
    client_id_propagated: parsedAuth.searchParams.get("client_id") === TEST_CLIENT_ID,
  };

  // 6. Hit /authorize like a browser would; capture the redirect Location.
  const authResp = await fetch(authUrl, { redirect: "manual" });
  if (authResp.status !== 302) throw new Error(`authorize did not redirect: ${authResp.status}`);
  const cb = authResp.headers.get("location");
  if (!cb) throw new Error("no redirect Location from /authorize");
  evidence.authorize_redirect = { status: authResp.status, location: cb };

  // 7. Run client.callback() on the IdP-issued code — same call the prod route makes.
  const params = client.callbackParams(cb);
  const tokenSet = await client.callback(redirectUri, params, {
    state,
    nonce,
    code_verifier: codeVerifier,
  });
  evidence.token_exchange = {
    has_id_token: Boolean(tokenSet.id_token),
    has_access_token: Boolean(tokenSet.access_token),
    token_endpoint_request: lastTokenRequest,
  };
  const claims = tokenSet.claims();
  evidence.claims = {
    iss: claims.iss,
    sub: claims.sub,
    aud: claims.aud,
    email: (claims as any).email,
    nonce_matches: (claims as any).nonce === nonce,
  };
  if (claims.iss !== issuerUrl) throw new Error("issuer mismatch in id_token");
  if (claims.sub !== expectedSub) throw new Error("sub mismatch");
  if ((claims as any).email !== expectedEmail) throw new Error("email claim mismatch");

  // 8. userinfo follow-up (mirrors prod callback).
  const userinfo = await client.userinfo(tokenSet);
  evidence.userinfo = userinfo;

  // 9. Persist a claim_rules row + invoke runAssertions + write auth_attempts —
  //    mirrors the exact tail of app/sp/[workspaceId]/oidc/callback/route.ts.
  const ruleId = randomUUID();
  await db.insert(claimRules).values({
    id: ruleId,
    workspaceId: TEST_WORKSPACE,
    protocol: "oidc",
    claimName: "email",
    operator: "equals",
    expectedValue: expectedEmail,
    required: true,
    description: "VC-3 sanity rule",
    order: 0,
  });
  const ruleRows = await db.select().from(claimRules).where(eq(claimRules.workspaceId, TEST_WORKSPACE));
  const rules: ClaimRule[] = ruleRows.map((r) => ({
    id: r.id,
    claimName: r.claimName,
    operator: r.operator as any,
    expectedValue: r.expectedValue,
    required: r.required,
    description: r.description,
  }));
  const assertion = runAssertions(claims as Record<string, unknown>, rules);
  const attemptId = randomUUID();
  await db.insert(authAttempts).values({
    id: attemptId,
    workspaceId: TEST_WORKSPACE,
    protocol: "oidc",
    configId: cfg.id,
    sourceIp: "127.0.0.1",
    claimsJson: JSON.stringify(claims),
    rulesResultsJson: JSON.stringify(assertion.results),
    overallPass: assertion.overallPass,
  });
  const attemptRows = await db.select().from(authAttempts).where(eq(authAttempts.id, attemptId));
  if (attemptRows.length !== 1) throw new Error("auth_attempts row not persisted");
  const ar = attemptRows[0];
  evidence.auth_attempts = {
    persisted: true,
    id: ar.id,
    protocol: ar.protocol,
    config_id: ar.configId,
    overall_pass: ar.overallPass,
    rules_count: JSON.parse(ar.rulesResultsJson).length,
    claims_email_in_row: JSON.parse(ar.claimsJson).email,
  };
  if (ar.protocol !== "oidc") throw new Error("auth_attempt protocol wrong");
  if (ar.configId !== cfg.id) throw new Error("auth_attempt config_id wrong");
  if (ar.overallPass !== true) throw new Error("auth_attempt overall_pass should be true");
  if (JSON.parse(ar.claimsJson).email !== expectedEmail) throw new Error("claims_json email mismatch");

  evidence.verdict = "PASS";
  console.log(JSON.stringify(evidence, null, 2));

  server.close();
  unlinkSync(DB_FILE);
}

main().catch((e) => {
  console.error("VC3_FAIL:", e?.stack ?? String(e));
  process.exit(1);
});
