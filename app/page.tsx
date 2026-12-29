import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, Braces, CircleAlert, Fingerprint, ListChecks, ScanLine, Workflow } from "lucide-react";
import { auth } from "@/auth";
import { FreeInspector } from "@/components/FreeInspector";

const communityUrl = "https://github.com/gabecorsini/atomicentra-sso-toolkit-community";

export default async function Home() {
  const session = await auth();
  const workspaceUrl = session ? "/dashboard" : "/login";
  const workspaceLabel = session ? "Open dashboard" : "Open workspace";

  const modules = [
    { id: "01", title: "AUTH_FLOWS", href: workspaceUrl, icon: Workflow, description: "Run a live SAML or OIDC test against your Entra tenant." },
    { id: "02", title: "CLAIMS_INSPECTOR", href: "#claims-inspector", icon: Braces, description: "Read token headers, assertions, and claim values in your browser." },
    { id: "03", title: "RULE_VALIDATION", href: session ? "/oidc/rules" : "/login", icon: ListChecks, description: "Check expected claims against the values returned during sign-in." },
  ];

  return (
    <>
      <header className="border-b bg-background">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-8">
          <Link href="/" className="flex min-w-0 items-center gap-3 font-semibold tracking-tight">
            <span className="grid size-9 shrink-0 place-items-center border border-primary text-primary">
              <ScanLine size={20} strokeWidth={1.5} aria-hidden="true" />
            </span>
            <span>Atomic Entra <span className="hidden text-muted-foreground sm:inline">SSO Toolkit</span></span>
          </Link>
          <nav aria-label="Main" className="flex shrink-0 items-center gap-5">
            <a href="#claims-inspector" className="atomic-label hidden hover:text-primary sm:inline">Inspector</a>
            <Link href={workspaceUrl} className="atomic-button">
              {session ? "Dashboard" : "Sign in"} <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden="true" />
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="blueprint-grid border-b">
          <div className="mx-auto grid max-w-7xl gap-9 px-4 py-12 sm:px-8 sm:py-16 lg:grid-cols-[1.75fr_1fr] lg:items-center lg:gap-16 lg:py-20">
            <div>
              <p className="atomic-label mb-5 text-primary">{"// IDENTITY_TESTING_PLATFORM"}</p>
              <h1 className="text-balance text-4xl font-semibold leading-[1.04] sm:text-6xl lg:text-7xl">
                SSO testing for <span className="block text-primary">Microsoft Entra ID</span>
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground">
                Test SAML and OIDC sign-in, inspect the claims your identity provider sends, and verify your rules against real results.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href={workspaceUrl} className="atomic-button atomic-button-primary">
                  {workspaceLabel} <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
                </Link>
                <a href="#claims-inspector" className="atomic-button">
                  Decode a sample <ArrowDown size={16} strokeWidth={1.5} aria-hidden="true" />
                </a>
              </div>
            </div>
            <figure className="blueprint-crosshairs atomic-panel hidden lg:block">
              <figcaption className="atomic-label flex items-center gap-3 border-b px-5 py-3">
                <Workflow size={16} strokeWidth={1.5} className="text-primary" aria-hidden="true" /> Verified test flow
              </figcaption>
              <ol className="blueprint-grid grid gap-0 px-6 py-5 font-mono text-sm">
                <li className="flex items-center gap-3 border bg-background px-4 py-3">
                  <Fingerprint size={18} strokeWidth={1.5} aria-hidden="true" className="text-primary" /> Entra identity provider
                </li>
                <li aria-hidden="true" className="ml-6 flex items-center gap-3 border-l border-dashed border-metadata py-1.5 pl-4 text-xs text-muted-foreground">SAML / OIDC</li>
                <li className="flex items-center gap-3 border bg-background px-4 py-3">
                  <ScanLine size={18} strokeWidth={1.5} aria-hidden="true" className="text-primary" /> Toolkit verification
                </li>
                <li aria-hidden="true" className="ml-6 h-5 border-l border-dashed border-metadata" />
                <li className="flex items-center gap-3 border bg-background px-4 py-3">
                  <ListChecks size={18} strokeWidth={1.5} aria-hidden="true" className="text-primary" /> Claims and rule results
                </li>
              </ol>
            </figure>
          </div>
        </section>

        <div className="mx-auto max-w-7xl px-4 sm:px-8">
          <nav aria-label="Toolkit modules" className="grid border-x border-b md:grid-cols-3">
            {modules.map(({ id, title, href, icon: Icon, description }) => (
              <Link key={id} href={href} className="group min-w-0 bg-card p-4 focus-visible:relative focus-visible:z-10 [&+&]:border-t sm:p-5 md:[&+&]:border-l md:[&+&]:border-t-0">
                <div className="flex items-center gap-2">
                  <Icon size={17} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-primary" />
                  <h2 className="atomic-label min-w-0 text-foreground group-hover:text-primary">
                    <span className="text-primary">[{id}]</span> {title}
                  </h2>
                  <ArrowUpRight size={15} strokeWidth={1.5} aria-hidden="true" className="ml-auto shrink-0 text-muted-foreground group-hover:text-primary" />
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
              </Link>
            ))}
          </nav>

          <section id="claims-inspector" aria-labelledby="claims-heading" className="scroll-mt-6 py-10 sm:py-14">
            <div className="mb-5">
              <h2 id="claims-heading" className="text-2xl font-semibold sm:text-3xl">Claims Inspector</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                Decode a JWT or SAML assertion locally. No account is required, and signature verification requires a live test.
              </p>
            </div>
            <FreeInspector />
          </section>

          <aside className="atomic-caution mb-10 flex items-start gap-3 p-4 sm:mb-14 sm:p-5" aria-labelledby="lab-notice">
            <CircleAlert size={20} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-caution" />
            <div>
              <h2 id="lab-notice" className="atomic-label text-caution">Testing Tool Only</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Use a test tenant and synthetic identities. Keep production credentials and real user data out of the toolkit.
              </p>
            </div>
          </aside>
        </div>
      </main>

      <footer className="border-t bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-5 text-sm text-muted-foreground sm:px-8">
          <span>Atomic Entra SSO Toolkit</span>
          <nav aria-label="External resources" className="flex flex-wrap gap-x-5 gap-y-2">
            <a href={communityUrl} className="hover:text-primary">Community</a>
            <a href="https://ko-fi.com/gabecorsini" className="hover:text-primary">Support on Ko-fi</a>
            <a href="https://atomicentra.com" className="hover:text-primary">Atomic Entra</a>
          </nav>
        </div>
      </footer>
    </>
  );
}
