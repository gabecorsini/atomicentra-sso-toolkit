import { redirect } from "next/navigation";
import { workspaceAdminAuth } from "@/lib/workspace-admin";
import { Laboratory } from "@/components/Laboratory";

export default async function Page() {
  const session = await workspaceAdminAuth();
  const workspaceId = (session?.user as { workspaceId?: string } | undefined)?.workspaceId;
  if (!workspaceId) redirect("/login");
  return <Laboratory workspaceId={workspaceId} />;
}
