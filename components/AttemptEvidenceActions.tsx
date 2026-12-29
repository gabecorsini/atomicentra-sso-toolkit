"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

export function AttemptEvidenceActions({ id, canSave, canDelete }: { id: string; canSave: boolean; canDelete: boolean }) {
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();

  async function changeEvidence(action: "save-details" | "delete") {
    if (action === "delete" && !window.confirm("Delete this test result and its evidence from workspace history?")) return;
    setWorking(true);
    setMessage("");
    try {
      const response = await fetch("/api/lab/attempts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      if (!response.ok || response.redirected) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error ?? "The evidence change did not go through. Reload and try again.");
      }
      if (action === "delete") router.replace("/history");
      else router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The evidence change did not go through.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {canSave && <Button variant="outline" disabled={working} onClick={() => changeEvidence("save-details")}>Save details for 24 hours</Button>}
        {canDelete && <Button variant="outline" disabled={working} onClick={() => changeEvidence("delete")}>Delete result</Button>}
      </div>
      {message && <p role="alert" className="text-destructive">{message}</p>}
    </div>
  );
}
