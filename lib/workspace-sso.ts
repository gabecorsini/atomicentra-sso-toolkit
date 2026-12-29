import { db } from "@/db";
import { oidcConfigs, samlConfigs, workspaceLogins, workspaceMembers, workspaceSignIn, workspaces } from "@/db/schema";
import type { RuleResult } from "@/lib/assertions";
import { and, eq, gt, lte, sql } from "drizzle-orm";

export const workspaceSessionCookie = "__Host-atomic_workspace_session";
export const samlBrowserCookie = (workspaceId: string) => `__Host-atomic_saml_${workspaceId}`;
export const oidcStateCookie = (workspaceId: string) => `__Host-atomic_oidc_${workspaceId}`;
export const newBrowserToken = () => crypto.randomUUID() + crypto.randomUUID();

export async function hashToken(token: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function firstString(...values: unknown[]) {
  return values.find((value): value is string => typeof value === "string" && value.trim().length > 0);
}

export function stringRoles(value: unknown) {
  const values = Array.isArray(value) ? value : [value];
  return values.filter((role): role is string => typeof role === "string");
}

export async function getWorkspacePolicy(workspaceId: string) {
  const [policy] = await db.select().from(workspaceSignIn)
    .where(eq(workspaceSignIn.workspaceId, workspaceId)).limit(1);
  return policy;
}

export function bumpWorkspacePolicy(workspaceId: string) {
  return db.update(workspaceSignIn).set({ revision: crypto.randomUUID() })
    .where(eq(workspaceSignIn.workspaceId, workspaceId));
}

export async function createWorkspaceLogin(input: {
  policyRevision: string;
  workspaceId: string;
  protocol: "oidc" | "saml";
  issuer: string;
  subject: string;
  claims: Record<string, unknown>;
  rules: RuleResult[];
  overallPass: boolean;
  roles: string[];
}) {
  const { workspaceId, protocol, issuer, subject, claims, rules, overallPass, roles } = input;
  const policy = await getWorkspacePolicy(workspaceId);
  if (!policy?.enabled || policy.revision !== input.policyRevision) return null;

  const allowed = overallPass || !policy.enforceClaims;
  const username = firstString(claims.preferred_username, claims.upn, claims.email, claims.nameID) ?? subject;
  const displayName = firstString(claims.displayname, claims.name) ?? username;
  const memberIdentity = and(
    eq(workspaceMembers.workspaceId, workspaceId),
    eq(workspaceMembers.protocol, protocol),
    eq(workspaceMembers.issuer, issuer),
    eq(workspaceMembers.subject, subject),
  );
  const memberId = db.select({ id: workspaceMembers.id }).from(workspaceMembers).where(memberIdentity);
  const upsertMember = db.insert(workspaceMembers).values({
    id: crypto.randomUUID(), workspaceId, protocol, issuer, subject, username, displayName,
  }).onConflictDoUpdate({
    target: [workspaceMembers.workspaceId, workspaceMembers.protocol, workspaceMembers.issuer, workspaceMembers.subject],
    set: { username, displayName },
  });

  const token = newBrowserToken();
  const now = new Date();
  const roleMatched = overallPass && roles.includes(policy.adminRole);
  const maxAge = allowed ? (roleMatched ? 15 * 60 : 8 * 60 * 60) : 5 * 60;
  const insertLogin = db.insert(workspaceLogins).values({
    tokenHash: await hashToken(token), workspaceId, policyRevision: input.policyRevision,
    memberId: allowed ? sql`(${memberId})` : null,
    protocol,
    claimsJson: JSON.stringify(claims),
    rulesJson: JSON.stringify(rules),
    overallPass,
    rolesJson: JSON.stringify(roleMatched ? [policy.adminRole] : []),
    expires: new Date(now.getTime() + maxAge * 1000),
  });
  const clearExpired = db.delete(workspaceLogins).where(lte(workspaceLogins.expires, now));
  if (allowed) {
    const touchWorkspace = db.update(workspaces).set({ lastActiveAt: now, warningEmailSentAt: null })
      .where(eq(workspaces.id, workspaceId));
    await db.batch([upsertMember, insertLogin, touchWorkspace, clearExpired]);
  } else {
    await db.batch([insertLogin, clearExpired]);
  }
  return { token, maxAge };
}

export async function readWorkspaceLogin(token?: string) {
  if (!token || token.length !== 72) return null;
  const [row] = await db.select({
    login: workspaceLogins,
    member: workspaceMembers,
    policy: workspaceSignIn,
    workspaceName: workspaces.name,
    providerEnabled: sql<number>`case ${workspaceLogins.protocol}
      when 'oidc' then (
        select ${oidcConfigs.enabled} from ${oidcConfigs}
        where ${oidcConfigs.workspaceId} = ${workspaceLogins.workspaceId} limit 1
      )
      when 'saml' then (
        select ${samlConfigs.enabled} from ${samlConfigs}
        where ${samlConfigs.workspaceId} = ${workspaceLogins.workspaceId} limit 1
      )
    end`,
  }).from(workspaceLogins)
    .innerJoin(workspaceSignIn, and(
      eq(workspaceLogins.workspaceId, workspaceSignIn.workspaceId),
      eq(workspaceLogins.policyRevision, workspaceSignIn.revision)
    ))
    .innerJoin(workspaces, eq(workspaceLogins.workspaceId, workspaces.id))
    .leftJoin(workspaceMembers, and(
      eq(workspaceLogins.memberId, workspaceMembers.id),
      eq(workspaceLogins.workspaceId, workspaceMembers.workspaceId)
    ))
    .where(and(eq(workspaceLogins.tokenHash, await hashToken(token)), gt(workspaceLogins.expires, new Date())))
    .limit(1);
  if (!row?.policy.enabled || row.providerEnabled !== 1) return null;
  const allowed = Boolean(row.member && (row.login.overallPass || !row.policy.enforceClaims));
  const elevated = Boolean(allowed && row.login.overallPass
    && stringRoles(JSON.parse(row.login.rolesJson)).includes(row.policy.adminRole));
  const isOwner = elevated && Boolean(row.member?.ownerAssigned);
  const isAdmin = isOwner || (elevated && Boolean(row.member?.adminAssigned));
  return { ...row, allowed, isAdmin, isOwner };
}

export async function revokeWorkspaceLogin(token?: string) {
  if (token?.length !== 72) return;
  await db.delete(workspaceLogins).where(eq(workspaceLogins.tokenHash, await hashToken(token)));
}

export function workspaceCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}
