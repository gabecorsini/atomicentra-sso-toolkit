import { createHmac, timingSafeEqual } from "node:crypto";

type OidcState = {
  workspaceId: string;
  state: string;
  nonce: string;
  codeVerifier: string;
  configId: string;
  member: boolean;
  policyRevision: string | null;
  attemptId?: string;
  expiresAt: number;
};

function authenticate(value: string) {
  const secret = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("OIDC state signing secret is missing");
  return createHmac("sha256", secret).update("workspace-oidc-state:").update(value).digest();
}

export function signOidcState(state: Omit<OidcState, "expiresAt">) {
  const payload = Buffer.from(JSON.stringify({ ...state, expiresAt: Date.now() + 600_000 })).toString("base64url");
  return `${payload}.${authenticate(payload).toString("base64url")}`;
}

export function readOidcState(cookie?: string): OidcState | null {
  if (!cookie || cookie.length > 2048) return null;
  const [payload, tag, extra] = cookie.split(".");
  if (!payload || !tag || extra !== undefined) return null;
  const supplied = Buffer.from(tag, "base64url");
  const expected = authenticate(payload);
  if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) return null;

  try {
    const state = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as OidcState;
    return state.expiresAt > Date.now() ? state : null;
  } catch {
    return null;
  }
}
