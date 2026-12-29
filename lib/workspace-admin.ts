import { auth } from "@/auth";
import { readWorkspaceLogin, workspaceSessionCookie } from "@/lib/workspace-sso";
import { cookies } from "next/headers";

export async function workspaceAdminAuth({ ownerOnly = false } = {}) {
  const token = (await cookies()).get(workspaceSessionCookie)?.value;
  if (!token) {
    const session = await auth();
    return session?.user?.id ? { ...session, isOwner: true } : null;
  }
  const session = await readWorkspaceLogin(token);
  if (!session?.isAdmin || !session.member || (ownerOnly && !session.isOwner)) return null;
  return {
    isOwner: session.isOwner,
    expires: session.login.expires.toISOString(),
    user: { id: session.member.id, workspaceId: session.login.workspaceId, workspaceSlug: undefined },
  };
}
