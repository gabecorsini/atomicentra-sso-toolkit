import Link from "next/link";

export default function WorkspaceNotFound() {
  return <main className="mx-auto max-w-lg space-y-4 p-8">
    <h1 className="text-2xl font-bold">Workspace sign-in unavailable</h1>
    <p>Check the workspace link or verified domain with your workspace owner.</p>
    <Link className="btn-pill" href="/login">Back to sign-in</Link>
  </main>;
}
