import { workspaceAdminAuth } from "@/lib/workspace-admin";
import { db } from "@/db";
import { workspaceLogins, workspaceMembers, workspaceSignIn, workspaces } from "@/db/schema";
import { getWorkspacePolicy } from "@/lib/workspace-sso";
import { and, asc, eq } from "drizzle-orm";
import { resolveTxt } from "node:dns/promises";
import { getToolkitOrigin } from "@/lib/toolkit-origin";
import { redirect } from "next/navigation";
import Link from "next/link";

const settings = "/settings/workspace-access";
const domainPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

async function ownedWorkspace() {
  const session = await workspaceAdminAuth({ ownerOnly: true });
  if (!session?.user?.id) redirect("/login");
  const [workspace] = await db.select({ id: workspaces.id, name: workspaces.name })
    .from(workspaces).where(eq(workspaces.id, (session.user as { workspaceId?: string }).workspaceId ?? "")).limit(1);
  if (!workspace) redirect("/dashboard");
  return workspace;
}

async function savePolicy(form: FormData) {
  "use server";
  const { id } = await ownedWorkspace();
  const adminRole = String(form.get("adminRole") ?? "").trim();
  const enforceClaims = form.get("claimMode") !== "audit";
  const enabled = form.get("enabled") === "yes";
  if (!adminRole || adminRole.length > 128) redirect(`${settings}?error=role`);

  const policy = { enabled, enforceClaims, adminRole, revision: crypto.randomUUID() };
  const save = db.insert(workspaceSignIn).values({ workspaceId: id, ...policy })
    .onConflictDoUpdate({ target: workspaceSignIn.workspaceId, set: policy });
  if (enabled) {
    await save;
  } else {
    await db.batch([save, db.delete(workspaceLogins).where(eq(workspaceLogins.workspaceId, id))]);
  }
  redirect(`${settings}?saved=policy`);
}

async function verifyDomain(form: FormData) {
  "use server";
  const { id } = await ownedWorkspace();
  const domain = String(form.get("domain") ?? "").trim().toLowerCase().replace(/\.$/, "");
  if (domain.length > 253 || !domainPattern.test(domain)) redirect(`${settings}?error=domain`);
  const records = await resolveTxt(`_atomicentra.${domain}`).catch(() => []);
  if (!records.some((record) => record.join("") === `atomicentra-workspace=${id}`)) {
    redirect(`${settings}?error=dns`);
  }
  try {
    await db.insert(workspaceSignIn).values({ workspaceId: id, domain })
      .onConflictDoUpdate({ target: workspaceSignIn.workspaceId, set: { domain } });
  } catch (error) {
    if (error instanceof Error && error.message.includes("SQLITE_CONSTRAINT_UNIQUE")) {
      redirect(`${settings}?error=claimed`);
    }
    throw error;
  }
  redirect(`${settings}?saved=domain`);
}

async function setAssignment(form: FormData) {
  "use server";
  const { id } = await ownedWorkspace();
  const memberId = String(form.get("memberId") ?? "");
  const action = form.get("assignment");
  if (!["grantOwner", "revokeOwner", "grantAdmin", "revokeAdmin"].includes(String(action))) return;
  const change = action === "grantOwner" || action === "revokeOwner"
    ? { ownerAssigned: action === "grantOwner" }
    : { adminAssigned: action === "grantAdmin" };
  await db.batch([
    db.update(workspaceMembers).set(change)
      .where(and(eq(workspaceMembers.workspaceId, id), eq(workspaceMembers.id, memberId))),
    db.delete(workspaceLogins)
      .where(and(eq(workspaceLogins.workspaceId, id), eq(workspaceLogins.memberId, memberId))),
  ]);
  redirect(`${settings}?saved=member`);
}

export default async function WorkspaceAccess({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const workspace = await ownedWorkspace();
  const { error, saved } = await searchParams;
  const [policy, members] = await Promise.all([
    getWorkspacePolicy(workspace.id),
    db.select().from(workspaceMembers).where(eq(workspaceMembers.workspaceId, workspace.id))
      .orderBy(asc(workspaceMembers.displayName)),
  ]);
  const path = `/workspace/sign-in/${policy?.domain ?? workspace.id}`;
  const baseUrl = getToolkitOrigin();
  const errors: Record<string, string> = {
    role: "Enter an app role value between 1 and 128 characters.",
    domain: "Enter a valid domain name.",
    dns: "The required DNS TXT record was not found. Check the record and try again.",
    claimed: "This domain is already assigned to another workspace.",
  };
  return (
    <div className="mx-auto max-w-4xl space-y-7">
      <h1 className="text-3xl font-bold">Workspace access</h1>
      {error && Object.hasOwn(errors, error) && <p role="alert">{errors[error]}</p>}
      {saved && <p role="status">Saved.</p>}
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Member sign-in</h2>
        <p>Configure an enabled provider in <Link className="underline" href="/oidc/setup">OIDC setup</Link> or <Link className="underline" href="/saml/setup">SAML setup</Link>.</p>
        {policy?.enabled && <p>Share this sign-in link with members. <Link className="underline break-all" href={path}>{baseUrl ? new URL(path, baseUrl).href : path}</Link></p>}
        <form action={savePolicy} className="grid max-w-md gap-3">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="enabled" value="yes" defaultChecked={policy?.enabled ?? true} />
            Enable member sign-in
          </label>
          <label>Required claim failures
            <select name="claimMode" className="atomic-input block w-full" defaultValue={policy?.enforceClaims === false ? "audit" : "enforce"}>
              <option value="enforce">Block sign-in</option>
              <option value="audit">Allow sign-in and show failures</option>
            </select>
          </label>
          <label>Entra admin app role value
            <input name="adminRole" className="atomic-input block w-full" defaultValue={policy?.adminRole ?? "Admin"} required maxLength={128} />
          </label>
          <button type="submit" className="btn-pill btn-pill-primary">Save sign-in settings</button>
        </form>
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Workspace domain</h2>
        {policy?.domain && <p>Verified domain <strong>{policy.domain}</strong></p>}
        <p>To use a domain in your sign-in link, add a DNS TXT record at <code>_atomicentra</code> on that domain with this value.</p>
        <code className="block break-all">{`atomicentra-workspace=${workspace.id}`}</code>
        <form action={verifyDomain} className="flex flex-wrap items-end gap-3">
          <label>Domain <input name="domain" className="atomic-input block" placeholder="example.com" required maxLength={254} /></label>
          <button type="submit" className="btn-pill">Verify domain</button>
        </form>
      </section>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Workspace roles</h2>
        <p>Members appear after their first allowed SSO sign-in. Assigned admins and owners also need the configured Entra app role in a fresh sign-in.</p>
        {!members.length && <p>No members yet.</p>}
        {members.map((member) => <form key={member.id} action={setAssignment} className="flex flex-wrap items-center justify-between gap-3 border-b py-2">
          <input type="hidden" name="memberId" value={member.id} />
          <p><strong>{member.displayName}</strong> · {member.username} · {member.protocol.toUpperCase()} · {member.ownerAssigned ? "Owner assigned" : member.adminAssigned ? "Admin assigned" : "Member"}</p>
          <button type="submit" name="assignment" value={member.adminAssigned ? "revokeAdmin" : "grantAdmin"} className="btn-pill">
            {member.adminAssigned ? "Remove admin assignment" : "Assign admin"}
          </button>
          <button type="submit" name="assignment" value={member.ownerAssigned ? "revokeOwner" : "grantOwner"} className="btn-pill">
            {member.ownerAssigned ? "Revoke Owner" : "Grant Owner"}
          </button>
        </form>)}
      </section>
    </div>
  );
}
