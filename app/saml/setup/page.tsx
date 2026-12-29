"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { SetupInstructions } from "@/components/SetupInstructions";
import { SetupNextSteps } from "@/components/SetupNextSteps";
import { CheckCircle2 } from "lucide-react";

type Step = 1 | 2 | 3;

interface WorkspaceInfo {
  isOwner: boolean;
  id: string;
  name: string;
  baseUrl: string;
}

interface SamlConfig {
  id: string;
  name: string;
  idpEntityId: string | null;
  idpSsoUrl: string | null;
  idpCert: string | null;
  idpMetadataXml: string | null;
  idpMetadataUrl: string | null;
  signRequests: boolean;
  wantAssertionsSigned: boolean;
  wantMessageSigned: boolean;
  wantEncryptedAssertions: boolean;
  enabled: boolean;
}

export default function SamlSetupPage() {
  const [step, setStep] = useState<Step>(1);
  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    idpEntityId: "",
    idpSsoUrl: "",
    idpCert: "",
    idpMetadataXml: "",
    idpMetadataUrl: "",
    signRequests: false,
    wantAssertionsSigned: true,
    wantMessageSigned: false,
    wantEncryptedAssertions: false,
    enabled: true,
  });

  useEffect(() => {
    const load = async () => {
      try {
        const [workspaceRes, cfgRes] = await Promise.all([
          fetch("/api/workspace", { cache: "no-store" }),
          fetch("/api/saml/config", { cache: "no-store" }),
        ]);

        if (!workspaceRes.ok) throw new Error("Failed to load workspace");
        const ws = await workspaceRes.json();
        setWorkspace(ws);

        if (cfgRes.ok) {
          const cfgData = await cfgRes.json();
          const cfg = cfgData?.config as SamlConfig | null;
          if (cfg) {
            setForm({
              idpEntityId: cfg.idpEntityId ?? "",
              idpSsoUrl: cfg.idpSsoUrl ?? "",
              idpCert: cfg.idpCert ?? "",
              idpMetadataXml: cfg.idpMetadataXml ?? "",
              idpMetadataUrl: cfg.idpMetadataUrl ?? "",
              signRequests: cfg.signRequests,
              wantAssertionsSigned: cfg.wantAssertionsSigned ?? true,
              wantMessageSigned: cfg.wantMessageSigned ?? false,
              wantEncryptedAssertions: cfg.wantEncryptedAssertions ?? false,
              enabled: cfg.enabled ?? true,
            });
          }
        }
      } catch (e: any) {
        setError(e?.message ?? "Failed to load setup");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const baseUrl = workspace?.baseUrl ?? "";
  const workspaceId = workspace?.id ?? "";

  const urls = useMemo(() => {
    if (!baseUrl || !workspaceId) {
      return { entityId: "", acsUrl: "", metaUrl: "", signOnUrl: "" };
    }
    return {
      entityId: `${baseUrl}/sp/${workspaceId}`,
      acsUrl: `${baseUrl}/sp/${workspaceId}/saml/acs`,
      metaUrl: `${baseUrl}/sp/${workspaceId}/saml/metadata`,
      signOnUrl: `${baseUrl}/workspace/sign-in/${workspaceId}`,
    };
  }, [baseUrl, workspaceId]);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: "Default",
        idpEntityId: form.idpEntityId || null,
        idpSsoUrl: form.idpSsoUrl || null,
        idpCert: form.idpCert || null,
        idpMetadataXml: form.idpMetadataXml || null,
        idpMetadataUrl: form.idpMetadataUrl || null,
        signRequests: form.signRequests,
        wantAssertionsSigned: form.wantAssertionsSigned,
        wantMessageSigned: form.wantMessageSigned,
        wantEncryptedAssertions: form.wantEncryptedAssertions,
        enabled: form.enabled,
      };

      const res = await fetch("/api/saml/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "Failed to save SAML config");
      }

      setSaved(true);
      setStep(3);
      setTimeout(() => setSaved(false), 2000);
    } catch (e: any) {
      setError(e?.message ?? "Failed to save SAML config");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">SAML Setup Wizard</h1>
        <p className="text-muted-foreground text-sm mt-1">Connect your Entra ID app as an Identity Provider. In SAML Certificates, select Sign SAML response and assertion with SHA-256. For role mapping, assign the Entra app role and check its exact value in the signed claims.</p>
      </div>

      <div className="flex items-center gap-4 text-sm">
        {[1, 2, 3].map((s) => (
          <div key={s} className="flex items-center gap-1">
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${
                step >= s ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
              }`}
            >
              {s}
            </span>
            <span className={step >= s ? "font-medium" : "text-muted-foreground"}>
              {s === 1 ? "SP Details" : s === 2 ? "IDP Config" : "Done"}
            </span>
          </div>
        ))}
      </div>

      {!loading && workspace && !workspace.baseUrl && (
        <p role="alert" className="text-sm text-destructive">
          The deployment needs an AUTH_URL or NEXTAUTH_URL before it can generate SAML endpoints.
        </p>
      )}
      {loading && <p className="text-sm text-muted-foreground">Loading...</p>}

      {step === 1 && !loading && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Step 1 — Add Atomic Entra SSO Toolkit as a SAML app in Entra ID</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              In Entra ID, create an Enterprise Application using SAML. Enter the values below when prompted.
            </p>
            <SetupInstructions
              title="Service Provider Details"
              fields={[
                { label: "Entity ID (Identifier)", value: urls.entityId },
                { label: "Reply URL (ACS URL)", value: urls.acsUrl },
                { label: "Sign on URL (workspace member sign-in)", value: urls.signOnUrl },
                { label: "Toolkit (SP) Metadata URL", value: urls.metaUrl },
              ]}
            />
            <Button onClick={() => setStep(2)}>Next: Configure IdP →</Button>
          </CardContent>
        </Card>
      )}

      {step === 2 && !loading && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Step 2 — Configure your IdP details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              In Entra, open the enterprise app’s SAML Certificates section. Copy App Federation Metadata Url or download Federation Metadata XML and paste the file contents. If both fields are filled, the toolkit uses the pasted XML. Clear it to switch to the URL.
            </p>
            <div>
              <Label htmlFor="idpEntityId">IdP Entity ID</Label>
              <Input
                id="idpEntityId"
                placeholder="https://sts.windows.net/..."
                value={form.idpEntityId}
                onChange={(e) => setForm((f) => ({ ...f, idpEntityId: e.target.value }))}
              />
            </div>

            <div>
              <Label htmlFor="idpSsoUrl">IdP SSO URL</Label>
              <Input
                id="idpSsoUrl"
                placeholder="https://login.microsoftonline.com/.../saml2"
                value={form.idpSsoUrl}
                onChange={(e) => setForm((f) => ({ ...f, idpSsoUrl: e.target.value }))}
              />
            </div>

            <div>
              <Label htmlFor="metadataUrl">IdP Metadata URL <span className="text-xs font-normal opacity-60">(required unless you paste XML below)</span></Label>
              <Input
                id="metadataUrl"
                placeholder="https://login.microsoftonline.com/.../federationmetadata.xml"
                value={form.idpMetadataUrl}
                onChange={(e) => setForm((f) => ({ ...f, idpMetadataUrl: e.target.value }))}
              />
            </div>

            <div>
              <Label htmlFor="idpCert">IdP x509 certificate (optional if metadata URL is set)</Label>
              <Textarea
                id="idpCert"
                placeholder="-----BEGIN CERTIFICATE-----"
                rows={6}
                className="font-mono text-xs"
                value={form.idpCert}
                onChange={(e) => setForm((f) => ({ ...f, idpCert: e.target.value }))}
              />
            </div>

            <div>
              <Label htmlFor="metadataXml">IdP Metadata XML <span className="text-xs font-normal opacity-60">(alternative to URL above — one is required)</span></Label>
              <Textarea
                id="metadataXml"
                placeholder="<EntityDescriptor ...>..."
                rows={8}
                className="font-mono text-xs"
                value={form.idpMetadataXml}
                onChange={(e) => setForm((f) => ({ ...f, idpMetadataXml: e.target.value }))}
              />
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.signRequests}
                  onChange={(e) => setForm((f) => ({ ...f, signRequests: e.target.checked }))}
                />
                Sign authentication requests
              </label>
              <p className="text-sm text-muted-foreground">
                Enable this after your identity provider trusts the workspace signing certificate.
                {urls.metaUrl && <> The certificate is published in <a className="underline" href={urls.metaUrl}>SP metadata</a>.</>}
              </p>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.wantAssertionsSigned}
                  onChange={(e) => setForm((f) => ({ ...f, wantAssertionsSigned: e.target.checked }))}
                />
                Require signed assertions
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.wantMessageSigned}
                  onChange={(e) => setForm((f) => ({ ...f, wantMessageSigned: e.target.checked }))}
                />
                Require signed SAML response message
              </label>
              {!form.wantAssertionsSigned && !form.wantMessageSigned && (
                <p className="text-red-500 text-sm mt-1">
                  At least one signature requirement must be enabled.
                </p>
              )}
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
                />
                Enable SAML login
              </label>
            </div>

            {/* Token Encryption Section */}
            <div className="space-y-3 border-t pt-4">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={form.wantEncryptedAssertions}
                  onChange={(e) => setForm((f) => ({ ...f, wantEncryptedAssertions: e.target.checked }))}
                />
                Encrypt SAML Assertions
              </label>

              {form.wantEncryptedAssertions && (
                <>
                  <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 space-y-1">
                    <p className="font-semibold">⚠️ Requires Microsoft Entra ID P1 or P2 license</p>
                    <p>
                      After enabling, download the encryption certificate below and upload it to Entra ID:
                    </p>
                    <ol className="list-decimal list-inside space-y-0.5 pl-1">
                      <li>Open <strong>Entra ID → Enterprise Applications → [Your App]</strong></li>
                      <li>Go to <strong>Single sign-on → Token encryption</strong></li>
                      <li>Click <strong>Import Certificate</strong> and upload the downloaded <code>.cer</code> file</li>
                    </ol>
                  </div>

                  <a
                    href="/api/workspace/encryption-cert"
                    download="sso-toolkit-encryption.cer"
                    className="inline-flex items-center rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted transition-colors"
                  >
                    ⬇ Download Encryption Certificate
                  </a>
                </>
              )}
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setStep(1)}>
                Back
              </Button>
              {!workspace?.isOwner && <p className="text-sm text-muted-foreground">Only the workspace owner can change provider settings.</p>}
              <Button
                onClick={save}
                disabled={saving || !workspace?.isOwner || (!form.wantAssertionsSigned && !form.wantMessageSigned)}
              >
                {saving ? "Saving..." : "Save & Finish"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {step === 3 && !loading && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <CheckCircle2 className="text-green-500 w-5 h-5" /> SAML configured!
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Your IdP metadata has been saved. You can now define claim rules and run test logins.
            </p>
            {saved && <p className="text-sm text-green-600">Saved successfully.</p>}
            <div className="flex gap-2">
              <a
                href="/saml/rules"
                className="inline-flex items-center rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted transition-colors"
              >
                Configure claim rules
              </a>
              {baseUrl && form.enabled && <SetupNextSteps protocol="saml" workspaceId={workspaceId} />}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
