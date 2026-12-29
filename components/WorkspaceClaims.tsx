"use client";

import { useState } from "react";

function groupFor(key: string) {
  const name = key.split("/").pop()?.toLowerCase() ?? key;
  if (["role", "roles", "group", "groups", "scp", "wids"].includes(name)) return "Access";
  if (["sub", "nameid", "name", "displayname", "email", "emailaddress", "preferred_username", "upn", "oid", "objectidentifier", "tid", "tenantid"].includes(name)) return "Identity";
  return "Other claims";
}

export function WorkspaceClaims({ claims }: { claims: Record<string, unknown> }) {
  const [status, setStatus] = useState("");
  const json = JSON.stringify(claims, null, 2);
  return <section className="space-y-4">
    <h2 className="text-xl font-semibold">Claims from your identity provider</h2>
    {["Identity", "Access", "Other claims"].map(group => {
      const entries = Object.entries(claims).filter(([key]) => groupFor(key) === group);
      if (!entries.length) return null;
      return <table key={group} className="w-full table-fixed text-left text-sm">
        <caption className="text-left font-semibold">{group}</caption>
        <thead><tr><th scope="col">Claim</th><th scope="col">Value</th></tr></thead>
        <tbody>{entries.map(([key, value]) => <tr key={key} className="border-t align-top">
          <th scope="row" className="break-all py-2 font-normal">{key}</th>
          <td className="break-words whitespace-pre-wrap py-2">{typeof value === "string" ? value : JSON.stringify(value, null, 2)}</td>
        </tr>)}</tbody>
      </table>;
    })}
    <details><summary>Raw claims</summary>
      <button className="btn-pill my-2" onClick={async () => {
        try { await navigator.clipboard.writeText(json); setStatus("Copied"); }
        catch { setStatus("Select and copy the JSON below."); }
      }}>Copy JSON</button> <span role="status">{status}</span>
      <pre className="overflow-auto whitespace-pre-wrap break-all">{json}</pre>
    </details>
  </section>;
}
