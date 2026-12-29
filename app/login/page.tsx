import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn } from "@/auth";
import { emailSignInEnabled } from "@/lib/email-sign-in";

async function findWorkspace(form: FormData) {
  "use server";
  const input = String(form.get("workspace") ?? "").trim();
  let key = input;
  if (input.includes("://")) {
    try {
      key = new URL(input).pathname.match(/^\/workspace\/sign-in\/([^/]+)\/?$/)?.[1] ?? "";
    } catch {
      key = "";
    }
  }
  if (!/^[a-z\d][a-z\d.-]{0,252}$/i.test(key)) redirect("/login?error=workspace");
  redirect(`/workspace/sign-in/${key.toLowerCase()}`);
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <main className="min-h-screen mx-auto max-w-lg px-6 py-20 space-y-8">
    <h1 className="text-3xl font-bold">Sign in to Atomic Entra SSO Toolkit</h1>
    <form action={findWorkspace} className="space-y-3">
      <label htmlFor="workspace">Workspace link, ID, or verified domain</label>
      <input id="workspace" name="workspace" required maxLength={2048} className="atomic-input w-full" />
      {error === "workspace" && <p role="alert">Enter your workspace link, ID, or verified domain.</p>}
      <button className="btn-pill btn-pill-primary">Sign in with SSO</button>
    </form>
    {emailSignInEnabled && <form action={async (form: FormData) => {
      "use server";
      try {
        await signIn("resend", { email: form.get("email"), redirectTo: "/dashboard" });
      } catch (error) {
        if (error instanceof AuthError) redirect("/login?error=email");
        throw error;
      }
    }} className="space-y-3">
      <label htmlFor="email">Email for your personal workspace</label>
      <input id="email" name="email" type="email" autoComplete="email" required className="atomic-input w-full" />
      {error === "email" && <p role="alert">The sign-in email could not be sent. Try again later.</p>}
      <button className="btn-pill">Email me a sign-in link</button>
    </form>}
    <form action={async () => {
      "use server";
      await signIn("github", { redirectTo: "/dashboard" });
    }}>
      <button className="btn-pill">Sign in with GitHub</button>
    </form>
  </main>;
}
