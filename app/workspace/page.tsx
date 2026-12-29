import { readWorkspaceLogin, workspaceSessionCookie } from "@/lib/workspace-sso";
import { AuthenticationEvidence } from "@/components/AuthenticationEvidence";
import { authenticationEvidence } from "@/lib/authentication-evidence";
import { WorkspaceClaims } from "@/components/WorkspaceClaims";
import type { RuleResult } from "@/lib/assertions";
import { cookies } from "next/headers";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function WorkspacePage() {
  const session = await readWorkspaceLogin((await cookies()).get(workspaceSessionCookie)?.value);
  if (!session) {
    return <main className="mx-auto max-w-xl space-y-4 p-8">
      <h1 className="text-2xl font-bold">Workspace sign-in</h1>
      <p>Open your workspace&apos;s sign-in link to continue.</p>
      <form action="/workspace/sign-out" method="post">
        <button className="btn-pill" type="submit">Clear workspace session</button>
      </form>
      <Link href="/login">GitHub owner sign-in</Link>
    </main>;
  }

  const rules = JSON.parse(session.login.rulesJson) as RuleResult[];
  return (
    <main className="mx-auto max-w-4xl space-y-6 p-8">
      <header className="space-y-2">
        <p>{session.workspaceName} · {session.login.protocol.toUpperCase()} sign-in</p>
        <h1 className="text-3xl font-bold">{session.member?.displayName ?? "Sign-in blocked"}</h1>
        {session.allowed && <p>{session.member?.username}</p>}
        {session.isAdmin && <Link className="btn-pill btn-pill-primary" href="/dashboard">Go to dashboard</Link>}
      </header>
      {!session.login.overallPass && <p role="alert">
        {session.allowed ? "You signed in in audit mode. Enforcing the required claims would have blocked this sign-in."
          : "This workspace blocked sign-in because a required claim rule failed."}
      </p>}
      {rules.length > 0 && <section className="overflow-x-auto">
        <h2 className="mb-2 text-xl font-semibold">Claim checks</h2>
        <table className="w-full text-left text-sm">
          <thead><tr><th scope="col">Claim</th><th scope="col">Expected</th><th scope="col">Received</th><th scope="col">Result</th></tr></thead>
          <tbody>{rules.map((rule) => <tr key={rule.ruleId} className="border-b align-top">
            <td className="p-2 break-all">{rule.claimName}</td>
            <td className="p-2 break-all">{rule.operator} {rule.expectedValue}</td>
            <td className="p-2 break-all">{rule.actualValue == null ? "Missing" : JSON.stringify(rule.actualValue)}</td>
            <td className="p-2">{rule.pass ? "Pass" : "Fail"}</td>
          </tr>)}</tbody>
        </table>
      </section>}
      <AuthenticationEvidence authentication={authenticationEvidence(JSON.parse(session.login.claimsJson), session.login.protocol === "saml" ? {} : undefined)} access={{ allowed: session.allowed, admin: session.isAdmin, owner: session.isOwner, adminAssigned: session.member?.adminAssigned, ownerAssigned: session.member?.ownerAssigned, requiredRole: session.policy.adminRole, requiredClaimsPassed: session.login.overallPass, sessionExpires: session.login.expires.toISOString() }} />
      <WorkspaceClaims claims={JSON.parse(session.login.claimsJson)} />
      <form action="/workspace/sign-out" method="post">
        <button type="submit" className="btn-pill">{session.allowed ? "Sign out" : "Return to workspace sign-in"}</button>
      </form>
    </main>
  );
}
