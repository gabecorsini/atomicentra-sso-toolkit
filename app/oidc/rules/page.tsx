"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { RuleEditor, Rule } from "@/components/RuleEditor";

interface DbRule {
  id: string;
  protocol: "saml" | "oidc" | "both";
  claimName: string;
  operator: Rule["operator"];
  expectedValue: string | null;
}

export default function OidcRulesPage() {
  const [isOwner, setIsOwner] = useState(false);
  const [rules, setRules] = useState<Rule[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const [res, workspace] = await Promise.all([
          fetch("/api/claim-rules", { cache: "no-store" }),
          fetch("/api/workspace", { cache: "no-store" }),
        ]);
        if (!res.ok || !workspace.ok) throw new Error("Failed to load rules");
        const data = await res.json();
        setIsOwner((await workspace.json()).isOwner === true);
        const mapped = ((data.rules ?? []) as DbRule[])
          .filter((r) => r.protocol === "oidc" || r.protocol === "both")
          .map((r) => ({
            id: r.id,
            attribute: r.claimName,
            operator: r.operator,
            value: r.expectedValue ?? "",
          }));
        setRules(mapped);
      } catch (e: any) {
        setError(e?.message ?? "Failed to load rules");
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch("/api/claim-rules", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          protocol: "oidc",
          rules: rules.map((rule) => ({
            id: rule.id,
            claimName: rule.attribute,
            operator: rule.operator,
            expectedValue: rule.operator === "exists" ? null : rule.value,
          })),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Failed to save rules");
      setRules((data.rules as DbRule[]).map((rule) => ({
        id: rule.id, attribute: rule.claimName, operator: rule.operator, value: rule.expectedValue ?? "",
      })));

      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e: any) {
      setError(e?.message ?? "Failed to save rules");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">OIDC Claim Rules</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Define rules that each OIDC ID token must satisfy to pass.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">ID token claim rules</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading...</p>
          ) : (
            <fieldset disabled={!isOwner}>
              <RuleEditor rules={rules} onChange={setRules} />
            </fieldset>
          )}
          {error && <p className="text-sm text-red-600">{error}</p>}
          {!loading && !isOwner && <p className="text-sm text-muted-foreground">Only the workspace owner can change claim rules.</p>}
          <Button onClick={save} disabled={saving || loading || !isOwner}>
            {saved ? "Saved!" : saving ? "Saving..." : "Save rules"}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
