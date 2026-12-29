import { OidcConfigForm } from "@/app/oidc/OidcConfigForm";

export default function OidcSetupPage() {
  return (
    <div className="max-w-2xl space-y-6">
      <header>
        <h1 className="text-2xl font-bold">OIDC Setup</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Register the redirect URI, connect your provider, then check the configuration and run a test.
        </p>
      </header>
      <OidcConfigForm />
    </div>
  );
}
