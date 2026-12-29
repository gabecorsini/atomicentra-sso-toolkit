"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { AlertTriangle } from "lucide-react";

export default function SettingsPage() {
  const [isOwner, setIsOwner] = useState(false);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [certRegenerated, setCertRegenerated] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch("/api/workspace", { cache: "no-store" });
        if (!res.ok) throw new Error("Failed to load workspace");
        const ws = await res.json();
        setName(ws.name ?? "");
        setIsOwner(ws.isOwner === true);
      } catch (e: any) {
        setError(e?.message ?? "Failed to load workspace");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const saveName = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/workspace", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "Failed to save workspace name");
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e: any) {
      setError(e?.message ?? "Failed to save workspace name");
    } finally {
      setSaving(false);
    }
  };

  const regenCert = async () => {
    setRotating(true);
    setError(null);
    try {
      const res = await fetch("/api/workspace/rotate-cert", { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "Failed to rotate certificate");
      }
      setCertRegenerated(true);
    } catch (e: any) {
      setError(e?.message ?? "Failed to rotate certificate");
    } finally {
      setRotating(false);
    }
  };

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Workspace Settings</h1>
        {isOwner && <Link className="btn-pill" href="/settings/workspace-access">Workspace sign-in and access</Link>}
        <p className="text-muted-foreground text-sm mt-1">Manage your workspace configuration.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Rename workspace</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading...</p>
          ) : (
            <>
              <div>
                <Label htmlFor="ws-name">Workspace name</Label>
                <Input
                  id="ws-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="my-workspace"
                />
              </div>
              <Button onClick={saveName} disabled={saving}>
                {saved ? "Saved!" : saving ? "Saving..." : "Save name"}
              </Button>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Token Encryption Certificate</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Download the public certificate to upload to Entra ID for SAML token encryption.
          </p>
          <a
            href="/api/workspace/encryption-cert"
            download="sso-toolkit-encryption.cer"
            className="inline-flex items-center justify-center rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 border border-input bg-background hover:bg-accent hover:text-accent-foreground h-10 px-4 py-2"
          >
            Download Encryption Certificate
          </a>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">SP Certificate</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Regenerating the SP certificate will invalidate your existing Entra ID app configuration.
            You will need to re-upload the certificate to Entra ID after regenerating.
          </p>
          {certRegenerated ? (
            <p className="text-sm text-green-600 font-medium">
              Certificate regenerated. Download it and upload to Entra ID.
            </p>
          ) : (
            <Dialog>
              <DialogTrigger>
                <Button variant="destructive" disabled={!isOwner}>Regenerate SP Certificate</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <AlertTriangle className="text-yellow-500 w-5 h-5" />
                    Regenerate certificate?
                  </DialogTitle>
                  <DialogDescription>
                    This will generate a new SP signing certificate. Your existing SAML integration
                    will break until you upload the new certificate to Entra ID. This action cannot
                    be undone.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button variant="outline">Cancel</Button>
                  <Button variant="destructive" onClick={regenCert} disabled={rotating}>
                    {rotating ? "Regenerating..." : "Yes, regenerate"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
