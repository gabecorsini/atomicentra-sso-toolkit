"use client";

import { useCallback, useEffect, useState } from "react";
import { readOidcClaimEvidence } from "@/lib/oidc-claim-evidence";
import { OidcClaimSources } from "@/components/OidcClaimSources";
import { AuthenticationEvidence } from "@/components/AuthenticationEvidence";
import { SandboxPersonaPreview } from "@/components/SandboxPersonaPreview";
import Link from "next/link";
import { compareRecords, volatileClaimKeys } from "@/lib/compare-attempts";

type Protocol = "oidc" | "saml";
type Settings = { name?: string; activeProfileId?: string; requestOptionsJson?: string; enabled?: boolean; revision?: string };
type Profile = { id: string; name: string; protocol: Protocol; createdAt: string };
type Summary = { id: string; protocol: Protocol; createdAt: string; validationStatus: string; overallPass: boolean; errorMessage?: string; flow: string };
type Attempt = Summary & { claimsJson: string; rulesResultsJson: string; configSnapshotJson: string | null; requestOptionsJson: string | null; diagnosticsJson: string | null; samlMetaJson: string | null; detailExpiresAt: string | null };
type Preflight = { checkedAt: string; checks: { name: string; status: string; detail: string }[] };
function parsed(value: string | null | undefined): Record<string, unknown> {
  try { return JSON.parse(value ?? "{}") ?? {}; } catch { return {}; }
}
function Json({ value }: { value: unknown }) { return <pre className="overflow-auto whitespace-pre-wrap break-all rounded border p-3 text-xs">{JSON.stringify(value, null, 2)}</pre>; }
async function api(path: string, body?: unknown) {
  const response = await fetch(`/api/lab/${path}`, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
  if (!response.headers.get("content-type")?.includes("application/json")) throw new Error("Your session needs a fresh sign-in. Open the workspace sign-in link again.");
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "The request could not be completed.");
  return result;
}

export function Laboratory({ workspaceId }: { workspaceId: string }) {
  const [protocol, setProtocol] = useState<Protocol>("oidc");
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [settings, setSettings] = useState<{ oidc: Settings | null; saml: Settings | null }>({ oidc: null, saml: null });
  const [isOwner, setIsOwner] = useState(false);
  const [name, setName] = useState("");
  const [options, setOptions] = useState<Record<string, unknown>>({});
  const [claimsRequest, setClaimsRequest] = useState("");
  const [context, setContext] = useState("");
  const [attempts, setAttempts] = useState<Summary[]>([]);
  const [beforeId, setBeforeId] = useState("");
  const [afterId, setAfterId] = useState("");
  const [before, setBefore] = useState<Attempt | null>(null);
  const [after, setAfter] = useState<Attempt | null>(null);
  const [hideVolatile, setHideVolatile] = useState(true);
  const [preview, setPreview] = useState<unknown>(null);
  const [preflight, setPreflight] = useState<Preflight | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [configuration, history] = await Promise.all([api("profiles"), api("attempts")]);
    setProfiles(configuration.profiles); setSettings({ oidc: configuration.oidc, saml: configuration.saml });
    setIsOwner(configuration.isOwner); setAttempts(history.attempts);
    return configuration;
  }, []);
  useEffect(() => { load().catch(error => setMessage(error.message)); }, [load]);
  useEffect(() => {
    const current = parsed(settings[protocol]?.requestOptionsJson);
    setPreview(null);
    setOptions(current); setClaimsRequest(String(current.claims ?? ""));
    setContext(Array.isArray(current.authnContext) ? current.authnContext.join("\n") : "");
  }, [settings, protocol]);
  async function perform(action: () => Promise<void>) {
    setBusy(true); setMessage("");
    try { await action(); } catch (error) { setMessage(error instanceof Error ? error.message : "Request failed."); }
    finally { setBusy(false); }
  }
  function field(key: string, value: unknown) {
    setOptions(current => { const next = { ...current }; if (value === "" || value === undefined) delete next[key]; else next[key] = value; return next; });
  }
  const selected = settings[protocol];
  const beforeSources = readOidcClaimEvidence(before?.diagnosticsJson ?? null);
  const afterSources = readOidcClaimEvidence(after?.diagnosticsJson ?? null);
  const omitClaims = hideVolatile ? volatileClaimKeys : [];
  const sourcesComparable = beforeSources && afterSources;
  return <main className="max-w-5xl space-y-8 pb-12">
    <h1 className="text-3xl font-bold">SSO Laboratory</h1>
    <p>Save a setup, inspect its requests, and compare the evidence from your tests.</p>
    {message && <p role="status" className="rounded border p-3">{message} <Link className="underline" href={`/workspace/sign-in/${workspaceId}`}>Workspace sign-in</Link></p>}
    <section className="space-y-3">
      <h2 className="text-xl font-semibold">Configuration profiles</h2>
      <label>Protocol <select className="atomic-input" value={protocol} onChange={event => setProtocol(event.target.value as Protocol)}><option value="oidc">OIDC</option><option value="saml">SAML</option></select></label>
      <p>Active configuration {selected?.name ?? "not configured"}. {selected?.activeProfileId ? `Loaded profile ${selected.activeProfileId}` : "Current setup"}.</p>
      <p>Activation replaces this protocol’s current setup and ends existing workspace sign-ins. Configure and save settings on the setup page before capturing a profile.</p>
      <Link className="underline" href={protocol === "oidc" ? "/oidc/setup" : "/saml/setup"}>Edit provider settings</Link>
      {isOwner && <form onSubmit={event => { event.preventDefault(); perform(async () => { await api("profiles", { action: "save", protocol, name }); await load(); setName(""); setMessage("Profile saved as a new version."); }); }} className="flex flex-wrap gap-3">
        <input aria-label="New profile name" className="atomic-input" value={name} onChange={event => setName(event.target.value)} required maxLength={100} placeholder="Profile name" />
        <button className="btn-pill" disabled={busy || !selected}>Save current setup as profile</button>
      </form>}
      <ul className="space-y-2">{profiles.filter(profile => profile.protocol === protocol).map(profile => <li key={profile.id} className="flex flex-wrap items-center gap-3 border-b py-2"><span>{profile.name} · {new Date(profile.createdAt).toLocaleString()}</span>
        {isOwner && <button disabled={busy} className="btn-pill" onClick={() => {
          if (!window.confirm(`Activate ${profile.name}? Current settings will be replaced and workspace members will need to sign in again.`)) return;
          perform(async () => { await api("profiles", { action: "activate", protocol, id: profile.id }); await load(); setMessage("Profile activated. Start a fresh sign-in."); });
        }}>Activate</button>}
      </li>)}</ul>
    </section>
    <section className="space-y-3">
      <h2 className="text-xl font-semibold">Authorization request options</h2>
      <p>Saved options apply to new diagnostic and member requests. Saving requires a fresh member sign-in.</p>
      <fieldset disabled={!isOwner || busy || !selected} className="grid gap-4 sm:grid-cols-2">
        {protocol === "oidc" ? <>
          <label>Prompt <select className="atomic-input block w-full" value={String(options.prompt ?? "")} onChange={event => field("prompt", event.target.value)}><option value="">Provider default</option>{["none", "login", "consent", "select_account"].map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Maximum authentication age in seconds <input className="atomic-input block w-full" type="number" min={0} max={86400} value={String(options.max_age ?? "")} onChange={event => field("max_age", event.target.value === "" ? undefined : Number(event.target.value))} /></label>
          {[["login_hint", "Login hint"], ["domain_hint", "Domain hint"], ["acr_values", "Authentication context values"]].map(([key, label]) => <label key={key}>{label}<input className="atomic-input block w-full" maxLength={key === "acr_values" ? 512 : 256} value={String(options[key] ?? "")} onChange={event => field(key, event.target.value)} /></label>)}
          <label>Claims request JSON <textarea className="atomic-input block w-full" rows={4} maxLength={4096} value={claimsRequest} onChange={event => setClaimsRequest(event.target.value)} placeholder={'{"id_token":{"auth_time":{"essential":true}}}'} /></label>
        </> : <>
          <label><input type="checkbox" checked={Boolean(options.forceAuthn)} onChange={event => field("forceAuthn", event.target.checked)} /> Force fresh authentication</label>
          <label><input type="checkbox" checked={Boolean(options.isPassive)} onChange={event => field("isPassive", event.target.checked)} /> Passive authentication</label>
          <label>NameID format<select className="atomic-input block w-full" value={String(options.nameIdFormat ?? "")} onChange={event => field("nameIdFormat", event.target.value)}><option value="">Configured NameID format</option>{["urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress", "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent", "urn:oasis:names:tc:SAML:2.0:nameid-format:transient", "urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified"].map(value => <option key={value}>{value}</option>)}</select></label>
          <label>Context comparison<select className="atomic-input block w-full" value={String(options.comparison ?? "exact")} onChange={event => field("comparison", event.target.value)}>{["exact", "minimum", "maximum", "better"].map(value => <option key={value}>{value}</option>)}</select></label>
          <label className="sm:col-span-2">Authentication context URIs, one per line<textarea className="atomic-input block w-full" rows={3} value={context} onChange={event => setContext(event.target.value)} /></label>
        </>}
      </fieldset>
      <button className="btn-pill" disabled={busy || !isOwner || !selected} onClick={() => perform(async () => {
        const save = { ...options };
        if (protocol === "oidc") { if (claimsRequest.trim()) save.claims = claimsRequest; else delete save.claims; }
        else { if (context.trim()) save.authnContext = context.split("\n").map(value => value.trim()).filter(Boolean); else delete save.authnContext; }
        await api("profiles", { action: "options", protocol, options: save }); await load(); setMessage("Options saved. Start a new test.");
      })}>Save request options</button>
      <button disabled={busy || !selected} className="btn-pill" onClick={() => perform(async () => { setPreview(await api("preview", { protocol })); })}>Preview saved request</button>
      {preview !== null && <Json value={preview} />}
      <details><summary>Saved request options</summary><Json value={parsed(selected?.requestOptionsJson)} /></details>
      <a className="btn-pill btn-pill-primary" href={`/sp/${workspaceId}/${protocol}/initiate`}>Start {protocol.toUpperCase()} test</a>
    </section>
    <section id="preflight" className="space-y-3">
      <h2 className="text-xl font-semibold">Preflight</h2>
      <button className="btn-pill" disabled={busy} onClick={() => perform(async () => { setPreflight(await api("preflight", {})); })}>Check provider configuration</button>
      {preflight && <><p>Checked {new Date(preflight.checkedAt).toLocaleString()}</p><ul className="space-y-2">{preflight.checks.map((check, index) => <li key={index} className="rounded border p-3"><strong>{check.status.toUpperCase()} · {check.name}</strong><p className="break-words">{check.detail}</p></li>)}</ul></>}
    </section>
    <section className="space-y-4">
      <h2 className="text-xl font-semibold">Inspect and compare sign-ins</h2>
      <button className="btn-pill" disabled={busy} onClick={() => perform(async () => { await load(); })}>Refresh history</button>
      <div className="grid gap-3 sm:grid-cols-2">{[["First run", beforeId, setBeforeId], ["Second run", afterId, setAfterId]].map(([label, value, setter]) => <label key={String(label)}>{String(label)}<select className="atomic-input block w-full" value={String(value)} onChange={event => (setter as (id: string) => void)(event.target.value)}><option value="">Choose a run</option>{attempts.map(attempt => <option key={attempt.id} value={attempt.id}>{new Date(attempt.createdAt).toLocaleString()} · {attempt.protocol} · {attempt.flow} · {attempt.validationStatus} · {attempt.id.slice(0, 8)}</option>)}</select></label>)}</div>
      <button disabled={!beforeId || busy} className="btn-pill" onClick={() => perform(async () => { setBefore((await api(`attempts?id=${encodeURIComponent(beforeId)}`)).attempt); setAfter(afterId ? (await api(`attempts?id=${encodeURIComponent(afterId)}`)).attempt : null); })}>Load evidence</button>
      {before && <article className="space-y-3">
        <h3 className="font-semibold">{before.id} · {before.validationStatus}</h3>
        <p>{before.validationStatus === "legacy" ? "This older run has limited configuration and validation evidence." : before.errorMessage}</p>
        {["pending", "processing"].includes(before.validationStatus) && <p>The callback has not completed. If the request expired or the browser was closed, start a fresh test.</p>}
        <AuthenticationEvidence authentication={parsed(before.diagnosticsJson).authentication as object} access={parsed(before.diagnosticsJson).access as object} />
        <Json value={parsed(before.diagnosticsJson)} />
        {!before.detailExpiresAt && <p>Only the summary is available for this run.</p>}
        {before.detailExpiresAt && <><details><summary>Configuration used for this run</summary><Json value={parsed(before.configSnapshotJson)} /></details>
        <details><summary>Claims and rule results</summary>
          {before.protocol === "oidc" ? <OidcClaimSources evidence={beforeSources} claims={parsed(before.claimsJson)} /> : <Json value={parsed(before.claimsJson)} />}
          <Json value={JSON.parse(before.rulesResultsJson)} />
        </details></>}
        <Link prefetch={false} className="underline" href={`/inspector?attemptId=${before.id}`}>Open inspector</Link>
      </article>}
      {before && after && <article className="space-y-3">
        <h3 className="font-semibold">Changes from {before.id.slice(0, 8)} to {after.id.slice(0, 8)}</h3>
        <p>{before.protocol.toUpperCase()} to {after.protocol.toUpperCase()}. Second run validation {after.validationStatus}.</p>
        {before.detailExpiresAt && after.detailExpiresAt ? <>
        <label><input type="checkbox" checked={hideVolatile} onChange={event => setHideVolatile(event.target.checked)} /> Hide timestamps, nonce, and session identifiers in claim differences</label>
        {sourcesComparable ? <>
          <h4 className="font-semibold">Verified ID token claim changes</h4>
          <Json value={compareRecords(beforeSources.idToken, afterSources.idToken, omitClaims)} />
          <h4 className="font-semibold">UserInfo claim changes</h4>
          {beforeSources.userInfo && afterSources.userInfo
            ? <Json value={compareRecords(beforeSources.userInfo, afterSources.userInfo, omitClaims)} />
            : <p>Comparable UserInfo was unavailable in one or both runs ({beforeSources.userInfoStatus} / {afterSources.userInfoStatus}).</p>}
        </> : <>
          <h4 className="font-semibold">Recorded claim changes</h4>
          {(before.protocol === "oidc" || after.protocol === "oidc") && <p>At least one run lacks comparable source information. These are the recorded rule inputs.</p>}
          <Json value={compareRecords(parsed(before.claimsJson), parsed(after.claimsJson), omitClaims)} />
        </>}
        <h4 className="font-semibold">Rule outcome changes</h4><Json value={compareRecords(Object.fromEntries(JSON.parse(before.rulesResultsJson).map((rule: { ruleId: string }) => [rule.ruleId, rule])), Object.fromEntries(JSON.parse(after.rulesResultsJson).map((rule: { ruleId: string }) => [rule.ruleId, rule])))} />
        <h4 className="font-semibold">Configuration changes</h4><Json value={compareRecords(parsed(before.configSnapshotJson), parsed(after.configSnapshotJson))} />
        <h4 className="font-semibold">SAML protocol metadata changes</h4><Json value={compareRecords(parsed(before.samlMetaJson), parsed(after.samlMetaJson))} />
        <h4 className="font-semibold">Authentication and access changes</h4><Json value={compareRecords(parsed(before.diagnosticsJson), parsed(after.diagnosticsJson), ["claimSources"])} />
        <details><summary>Second run evidence</summary><Json value={parsed(after.diagnosticsJson)} /><Json value={parsed(after.claimsJson)} /><Json value={parsed(after.configSnapshotJson)} /></details>
        </> : <p>Detailed evidence is unavailable for one or both runs. Start a fresh diagnostic test to compare claims and configuration.</p>}
      </article>}
      {before && <SandboxPersonaPreview runs={after ? [before, after] : [before]} />}
    </section>
  </main>;
}
