"use client";

import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Copy } from "lucide-react";

interface Field {
  label: string;
  value: string;
}

interface Props {
  title: string;
  fields: Field[];
}

export function SetupInstructions({ title, fields }: Props) {
  const [copyStatus, setCopyStatus] = useState("");

  async function copyField(field: Field) {
    try {
      await navigator.clipboard.writeText(field.value);
      setCopyStatus(`Copied ${field.label}.`);
    } catch {
      setCopyStatus(`Could not copy ${field.label}. Select and copy the value directly.`);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {fields.map((f) => (
          <div key={f.label}>
            <p className="text-xs text-muted-foreground mb-1">{f.label}</p>
            <div className="flex items-center gap-2 bg-muted rounded px-3 py-2">
              <code className="text-xs flex-1 break-all">{f.value}</code>
              <button
                type="button"
                onClick={() => copyField(f)}
                disabled={!f.value}
                className="grid size-11 shrink-0 place-items-center text-muted-foreground hover:text-foreground transition-colors"
                aria-label={`Copy ${f.label}`}
              >
                <Copy className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ))}
        <p role="status" className="text-sm text-muted-foreground">{copyStatus}</p>
      </CardContent>
    </Card>
  );
}
