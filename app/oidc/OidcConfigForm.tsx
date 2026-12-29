"use client";

import { useEffect, useMemo, useState } from "react";
import { deriveOidcEndpoints, type EntraCloud } from "@/lib/oidc-endpoints";
import { z } from "zod";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SetupInstructions } from "@/components/SetupInstructions";
import { SetupNextSteps } from "@/components/SetupNextSteps";
import { OidcInfoPanel } from "@/components/oidc/OidcInfoPanel";

interface WorkspaceInfo {
  isOwner: boolean;
  id: string;
  baseUrl: string;
}

interface OidcConfig {
  name: string;
  issuerUrl: string;
  authorizeUrl?: string;
  tokenUrl?: string;
  clientId: string;
  scopes: string;
  responseType: string;
  enabled: boolean;
  hasClientSecret?: boolean;
}

const oidcConfigSchema = z.object({
  issuerOrTenant: z.string().trim().min(1, "Issuer / Tenant ID is required"),
  clientId: z.string().trim().min(1, "Client ID is required"),
  scopes: z.string().trim().min(1, "Scopes are required"),
  responseType: z.string().trim().min(1, "Response Type is required"),
});

export function OidcConfigForm() {
  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    issuerInput: "",
    cloud: "commercial" as EntraCloud,
    clientId: "",
    clientSecret: "",
    scopes: "openid profile email",
    responseType: "code",
    enabled: true,
  });
  const [clearSavedSecret, setClearSavedSecret] = useState(false);
  const [hasSavedClientSecret, setHasSavedClientSecret] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const [workspaceRes, cfgRes] = await Promise.all([
          fetch("/api/workspace", { cache: "no-store" }),
          fetch("/api/oidc/config", { cache: "no-store" }),
        ]);

        if (!workspaceRes.ok || !cfgRes.ok) throw new Error("Failed to load workspace OIDC settings. Reload to try again.");
        const ws = await workspaceRes.json();
        const data = await cfgRes.json();
        setWorkspace(ws);
        const cfg = data?.config as OidcConfig | null;
        if (cfg) {
          setForm((f) => ({
            ...f,
            issuerInput: cfg.issuerUrl ?? "",
            cloud: cfg.issuerUrl?.startsWith("https://login.microsoftonline.us/") ? "government" : "commercial",
            clientId: cfg.clientId ?? "",
            clientSecret: "",
            scopes: cfg.scopes ?? "openid profile email",
            responseType: cfg.responseType ?? "code",
            enabled: cfg.enabled ?? true,
          }));
          setHasSavedClientSecret(Boolean(cfg.hasClientSecret));
          setConfigured(Boolean(cfg.enabled && cfg.clientId));
        }
      } catch (e: any) {
        setError(e?.message ?? "Failed to load OIDC setup");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const oidcCallback = useMemo(() => {
    if (!workspace?.baseUrl || !workspace?.id) return "";
    return `${workspace.baseUrl}/sp/${workspace.id}/oidc/callback`;
  }, [workspace]);

  const derivedEndpoints = useMemo(() => {
    try {
      return deriveOidcEndpoints(form.issuerInput, form.cloud);
    } catch {
      return null;
    }
  }, [form.issuerInput, form.cloud]);

  const save = async () => {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      const parsed = oidcConfigSchema.safeParse({
        issuerOrTenant: form.issuerInput,
        clientId: form.clientId,
        scopes: form.scopes,
        responseType: form.responseType,
      });

      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? "Invalid OIDC configuration");
      }

      const derived = deriveOidcEndpoints(parsed.data.issuerOrTenant, form.cloud);

      const res = await fetch("/api/oidc/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Default",
          issuerUrl: derived.issuerUrl,
          authorizeUrl: derived.authorizeUrl,
          tokenUrl: derived.tokenUrl,
          clientId: parsed.data.clientId,
          ...(form.clientSecret || clearSavedSecret ? { clientSecret: form.clientSecret } : {}),
          scopes: parsed.data.scopes,
          responseType: parsed.data.responseType,
          enabled: form.enabled,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "Failed to save OIDC config");
      }

      const data = await res.json().catch(() => ({}));
      setHasSavedClientSecret(Boolean(data?.config?.hasClientSecret));
      setConfigured(Boolean(data?.config?.enabled && data?.config?.clientId));
      setClearSavedSecret(false);
      setForm((f) => ({ ...f, clientSecret: "" }));
      setSaved(true);
    } catch (e: any) {
      setError(e?.message ?? "Failed to save OIDC config");
    } finally {
      setSaving(false);
    }
  };

  const setField =
    (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <div className="max-w-2xl space-y-6">
      {oidcCallback && (
        <SetupInstructions
          title="Redirect URI — add this in Entra ID"
          fields={[{ label: "Redirect URI", value: oidcCallback }]}
        />
      )}
      {!loading && workspace && !oidcCallback && (
        <p role="alert" className="text-sm text-destructive">Set the deployment’s canonical URL to generate its redirect URI.</p>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">App credentials</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading...</p>
          ) : (
            <>
              <div className="space-y-2">
                <Label htmlFor="cloud">Entra cloud for tenant IDs</Label>
                <select id="cloud" className="atomic-input block w-full" value={form.cloud} onChange={event => setForm(current => ({ ...current, cloud: event.target.value as EntraCloud }))}>
                  <option value="commercial">Commercial</option><option value="government">US Government / GCC High</option>
                </select>
                <Label htmlFor="issuerInput">Tenant ID or provider issuer URL</Label>
                <Input
                  id="issuerInput"
                  placeholder="contoso.onmicrosoft.com or https://login.microsoftonline.com/{tenant}/v2.0"
                  value={form.issuerInput}
                  onChange={setField("issuerInput")}
                  required
                  aria-describedby="oidc-issuer-help"
                />
                <p id="oidc-issuer-help" className="text-xs text-muted-foreground leading-relaxed">
                  Enter an Entra tenant ID for the selected cloud, or a full issuer URL. GCC High uses login.microsoftonline.us. Other providers, including Okta, use their exact discovery issuer URL.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="authorizeUrl">Authorization Endpoint (derived)</Label>
                <Input id="authorizeUrl" value={derivedEndpoints?.authorizeUrl ?? ""} readOnly />
              </div>

              <div className="space-y-2">
                <Label htmlFor="tokenUrl">Token Endpoint (derived)</Label>
                <Input id="tokenUrl" value={derivedEndpoints?.tokenUrl ?? ""} readOnly />
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {derivedEndpoints
                    ? `Resolved tenant: ${derivedEndpoints.tenant}`
                    : "Provide a valid Entra Issuer URL or tenant identifier to preview derived endpoints."}
                </p>
              </div>

              <div>
                <Label htmlFor="client">Client ID</Label>
                <Input
                  id="client"
                  placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  value={form.clientId}
                  onChange={setField("clientId")}
                />
              </div>

              <div>
                <Label htmlFor="secret">Client Secret</Label>
                <Input
                  id="secret"
                  type="password"
                  placeholder={hasSavedClientSecret ? "set" : "your secret"}
                  value={form.clientSecret}
                  onChange={setField("clientSecret")}
                />
                {hasSavedClientSecret && workspace?.isOwner && !form.clientSecret && (
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={clearSavedSecret} onChange={(event) => setClearSavedSecret(event.target.checked)} />
                    Clear saved client secret
                  </label>
                )}
                <p className="mt-1 text-xs text-muted-foreground">
                  {hasSavedClientSecret
                    ? "A client secret is already saved. Enter a new value only to replace it."
                    : "No client secret saved yet."}
                </p>
              </div>

              <div>
                <Label htmlFor="scopes">Scopes</Label>
                <Input
                  id="scopes"
                  placeholder="openid profile email"
                  value={form.scopes}
                  onChange={setField("scopes")}
                />
              </div>

              <div>
                <Label htmlFor="responseType">Response Type</Label>
                <Input
                  id="responseType"
                  placeholder="code"
                  value={form.responseType}
                  onChange={setField("responseType")}
                />
              </div>

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
                />
                Enable OIDC login
              </label>

              <OidcInfoPanel />

              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              {saved && <p role="status" className="text-sm text-[var(--atomic-pass)]">Configuration saved.</p>}

              {!workspace?.isOwner && <p className="text-sm text-muted-foreground">Only the workspace owner can change provider settings.</p>}
              <Button onClick={save} disabled={saving || !workspace?.isOwner}>
                {saving ? "Saving..." : "Save configuration"}
              </Button>
            </>
          )}
        </CardContent>
      </Card>
      {workspace && oidcCallback && configured && <SetupNextSteps protocol="oidc" workspaceId={workspace.id} />}
    </div>
  );
}
