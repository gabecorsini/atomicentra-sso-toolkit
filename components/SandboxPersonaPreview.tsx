"use client";

import { useState } from "react";
import { sandboxPersonas, simulatePersona, type SandboxRules } from "@/lib/sandbox-persona";

type TestRun = Parameters<typeof simulatePersona>[0] & { id: string };
const labels = { denied: "Denied", editor: "Editor", viewer: "Viewer", unknown: "Unknown" };

export function SandboxPersonaPreview({ runs }: { runs: TestRun[] }) {
  const [rules, setRules] = useState<SandboxRules>({
    denied: { claim: "roles", value: "" },
    editor: { claim: "roles", value: "" },
    viewer: { claim: "groups", value: "" },
  });

  return (
    <section className="atomic-panel space-y-4 p-4" aria-labelledby="sandbox-personas">
      <h3 id="sandbox-personas" className="text-lg font-semibold">Access simulation</h3>
      <p className="text-sm text-muted-foreground">
        Map exact app-role values or group IDs to a sample workspace. Rules are checked in order and apply only to this preview.
      </p>
      <fieldset className="space-y-3">
        <legend className="sr-only">Simulation rules in evaluation order</legend>
        {sandboxPersonas.map(persona => (
          <div key={persona} className="grid gap-2 sm:grid-cols-[5rem_9rem_minmax(0,1fr)] sm:items-center">
            <span className="text-sm font-medium">{labels[persona]}</span>
            <select
              aria-label={`${labels[persona]} claim type`}
              className="atomic-input min-w-0"
              value={rules[persona].claim}
              onChange={event => {
                const claim = event.target.value === "groups" ? "groups" : "roles";
                setRules(current => ({ ...current, [persona]: { ...current[persona], claim } }));
              }}
            >
              <option value="roles">App role</option>
              <option value="groups">Group ID</option>
            </select>
            <input
              aria-label={`${labels[persona]} exact value`}
              className="atomic-input min-w-0"
              type="text"
              maxLength={160}
              value={rules[persona].value}
              placeholder={rules[persona].claim === "groups" ? "Group object ID" : "App role value"}
              onChange={event => {
                const value = event.target.value;
                setRules(current => ({ ...current, [persona]: { ...current[persona], value } }));
              }}
            />
          </div>
        ))}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2" aria-live="polite">
        {runs.map((run, index) => {
          const result = simulatePersona(run, rules);
          return (
            <article key={`${index}-${run.id}`} className="min-w-0 space-y-2 border p-3">
              <h4 className="text-sm font-medium">{index === 0 ? "First run" : "Second run"} · {run.protocol.toUpperCase()}</h4>
              <p className="atomic-status" data-tone={result.persona === "unknown" ? "caution" : result.persona === "denied" ? "fail" : "pass"}>{labels[result.persona]}</p>
              <p className="text-sm text-muted-foreground">{result.reason}</p>
              {(result.persona === "viewer" || result.persona === "editor") && <p className="text-sm">Sample records are visible.</p>}
              {result.persona === "editor" && <label className="block text-sm">Editable sample field<input className="atomic-input mt-1 block w-full" defaultValue="Example record" /></label>}
            </article>
          );
        })}
      </div>
    </section>
  );
}
