import Link from "next/link";

export function SetupNextSteps({ protocol, workspaceId }: { protocol: "saml" | "oidc"; workspaceId: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Link href="/lab#preflight" className="atomic-button">Check provider configuration</Link>
      <Link prefetch={false} href={`/sp/${workspaceId}/${protocol}/initiate`} className="atomic-button atomic-button-primary">
        Run {protocol.toUpperCase()} test
      </Link>
    </div>
  );
}
