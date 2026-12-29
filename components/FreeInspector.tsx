"use client";

import { useState } from "react";
import { Braces, CodeXml, LockKeyhole, Terminal } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { decodeBase64Utf8 } from "@/lib/browser-decode";

// ── JWT helpers ───────────────────────────────────────────────────────────────

const KNOWN_CLAIMS: Record<string, string> = {
  // Standard JWT
  iss: "Issuer",
  sub: "Subject",
  aud: "Audience",
  exp: "Expires At",
  nbf: "Not Before",
  iat: "Issued At",
  jti: "JWT ID",
  // OpenID Connect
  name: "Full Name",
  given_name: "Given Name",
  family_name: "Family Name",
  middle_name: "Middle Name",
  nickname: "Nickname",
  preferred_username: "Preferred Username",
  profile: "Profile URL",
  picture: "Picture URL",
  website: "Website",
  email: "Email",
  email_verified: "Email Verified",
  gender: "Gender",
  birthdate: "Birthdate",
  zoneinfo: "Timezone",
  locale: "Locale",
  phone_number: "Phone Number",
  phone_number_verified: "Phone Number Verified",
  address: "Address",
  updated_at: "Updated At",
  nonce: "Nonce",
  auth_time: "Auth Time",
  acr: "ACR",
  amr: "AMR",
  azp: "Authorized Party",
  at_hash: "Access Token Hash",
  c_hash: "Code Hash",
  sid: "Session ID",
  // Microsoft Entra / Azure AD
  tid: "Tenant ID",
  oid: "Object ID",
  upn: "User Principal Name",
  unique_name: "Unique Name",
  appid: "App ID",
  appidacr: "App ID ACR",
  scp: "Scopes",
  roles: "Roles",
  groups: "Groups",
  wids: "Directory Role IDs",
  ver: "Token Version",
  xms_st: "xms_st",
  xms_tcdt: "Tenant Creation DateTime",
  ipaddr: "IP Address",
  platf: "Platform",
  deviceid: "Device ID",
  onprem_sid: "On-Prem SID",
  puid: "Passport UID",
  rh: "Replay Hash",
  uti: "Unique Token Identifier",
  aio: "Azure Internal Object",
  in_corp: "In Corporate Network",
  ctry: "Country",
  family_name_entra: "Family Name",
};

const TIMESTAMP_CLAIMS = new Set(["exp", "nbf", "iat", "auth_time", "updated_at", "xms_tcdt"]);

function formatTs(epoch: number): string {
  try {
    const d = new Date(epoch * 1000);
    const now = Date.now();
    const diff = epoch * 1000 - now;
    const abs = Math.abs(diff);
    let rel: string;
    if (abs < 60_000) rel = "just now";
    else if (abs < 3_600_000) rel = `${Math.round(abs / 60_000)}m ${diff < 0 ? "ago" : "from now"}`;
    else if (abs < 86_400_000) rel = `${Math.round(abs / 3_600_000)}h ${diff < 0 ? "ago" : "from now"}`;
    else rel = `${Math.round(abs / 86_400_000)}d ${diff < 0 ? "ago" : "from now"}`;
    return `${d.toUTCString()} (${rel})`;
  } catch {
    return String(epoch);
  }
}

function b64UrlDecode(b64: string): string {
  return decodeBase64Utf8(b64);
}

interface JwtDecoded {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signaturePresent: boolean;
  rawParts: [string, string, string];
}

function tryDecodeJwt(raw: string): JwtDecoded | null {
  try {
    const parts = raw.trim().split(".");
    if (parts.length < 2) return null;
    const header = JSON.parse(b64UrlDecode(parts[0]));
    const payload = JSON.parse(b64UrlDecode(parts[1]));
    return {
      header,
      payload,
      signaturePresent: !!(parts[2] && parts[2].length > 0),
      rawParts: [parts[0], parts[1], parts[2] ?? ""],
    };
  } catch {
    return null;
  }
}

// ── SAML helpers ──────────────────────────────────────────────────────────────

interface SamlDecoded {
  responseId?: string;
  responseIssueInstant?: string;
  inResponseTo?: string;
  destination?: string;
  issuer?: string;
  statusCode?: string;
  statusMessage?: string;
  assertionId?: string;
  assertionIssueInstant?: string;
  assertionIssuer?: string;
  nameId?: string;
  nameIdFormat?: string;
  subjectConfirmationMethod?: string;
  subjectNotOnOrAfter?: string;
  subjectRecipient?: string;
  conditionsNotBefore?: string;
  conditionsNotOnOrAfter?: string;
  audiences?: string[];
  authnContextClassRef?: string;
  authnInstant?: string;
  sessionIndex?: string;
  signatureAlgorithm?: string;
  digestAlgorithm?: string;
  hasSamlSignature: boolean;
  signedElement?: string;
  attributes: Record<string, string | string[]>;
  rawXml: string;
}

function tryDecodeSaml(raw: string): SamlDecoded | null {
  try {
    let xml = raw.trim();
    if (!xml.startsWith("<")) {
      try { xml = decodeBase64Utf8(xml); } catch { return null; }
    }
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, "application/xml");
    if (doc.querySelector("parsererror")) return null;

    const ns = {
      samlp: "urn:oasis:names:tc:SAML:2.0:protocol",
      saml: "urn:oasis:names:tc:SAML:2.0:assertion",
      ds: "http://www.w3.org/2000/09/xmldsig#",
    };
    const q = (selector: string) => doc.querySelector(selector);
    const attr = (el: Element | null, name: string) => el?.getAttribute(name) ?? undefined;
    const text = (el: Element | null) => el?.textContent?.trim() ?? undefined;

    // Response-level
    const resp = q("Response");
    const assertion = q("Assertion");
    const subject = q("Subject");
    const conditions = q("Conditions");
    const authnStmt = q("AuthnStatement");
    const sigEl = q("Signature");

    // Signature details
    let sigAlgo: string | undefined;
    let digestAlgo: string | undefined;
    let signedElement: string | undefined;
    if (sigEl) {
      const sigMethodEl = q("SignatureMethod");
      const digestEl = q("DigestMethod");
      const rawSigAlgo = attr(sigMethodEl, "Algorithm") ?? "";
      const rawDigestAlgo = attr(digestEl, "Algorithm") ?? "";
      sigAlgo = rawSigAlgo.split("#").pop();
      digestAlgo = rawDigestAlgo.split("#").pop();
      signedElement = sigEl.parentElement?.localName;
    }

    // Audiences
    const audiences = Array.from(doc.querySelectorAll("AudienceRestriction Audience"))
      .map((a) => a.textContent?.trim() ?? "")
      .filter(Boolean);

    // Attributes
    const attributes: Record<string, string | string[]> = {};
    doc.querySelectorAll("Attribute").forEach((attrEl) => {
      const name = attrEl.getAttribute("Name") || attrEl.getAttribute("FriendlyName") || "unknown";
      const vals = Array.from(attrEl.querySelectorAll("AttributeValue"))
        .map((v) => v.textContent?.trim() ?? "")
        .filter(Boolean);
      attributes[name] = vals.length === 1 ? vals[0] : vals;
    });

    return {
      responseId: attr(resp, "ID"),
      responseIssueInstant: attr(resp, "IssueInstant"),
      inResponseTo: attr(resp, "InResponseTo"),
      destination: attr(resp, "Destination"),
      issuer: text(q("Response > Issuer") ?? q("Issuer")),
      statusCode: attr(q("StatusCode"), "Value")?.split(":").pop(),
      statusMessage: text(q("StatusMessage")),
      assertionId: attr(assertion, "ID"),
      assertionIssueInstant: attr(assertion, "IssueInstant"),
      assertionIssuer: text(q("Assertion > Issuer")),
      nameId: text(q("NameID")),
      nameIdFormat: attr(q("NameID"), "Format")?.split(":").pop(),
      subjectConfirmationMethod: attr(q("SubjectConfirmation"), "Method")?.split(":").pop(),
      subjectNotOnOrAfter: attr(q("SubjectConfirmationData"), "NotOnOrAfter"),
      subjectRecipient: attr(q("SubjectConfirmationData"), "Recipient"),
      conditionsNotBefore: attr(conditions, "NotBefore"),
      conditionsNotOnOrAfter: attr(conditions, "NotOnOrAfter"),
      audiences,
      authnContextClassRef: text(q("AuthnContextClassRef"))?.split(":").pop(),
      authnInstant: attr(authnStmt, "AuthnInstant"),
      sessionIndex: attr(authnStmt, "SessionIndex"),
      signatureAlgorithm: sigAlgo,
      digestAlgorithm: digestAlgo,
      hasSamlSignature: !!sigEl,
      signedElement,
      attributes,
      rawXml: new XMLSerializer().serializeToString(doc),
    };
  } catch {
    return null;
  }
}

// ── shared UI pieces ──────────────────────────────────────────────────────────

function SectionHeader({ title }: { title: string }) {
  return <h3 className="atomic-label mb-2 mt-5">{title}</h3>;
}

function InfoRow({ label, value, mono = false, color }: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
  color?: string;
}) {
  return (
    <div className="grid min-w-0 gap-1 border-b px-4 py-2.5 text-sm last:border-b-0 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-4">
      <span className="break-words text-muted-foreground">{label}</span>
      <span className={`min-w-0 [overflow-wrap:anywhere] ${mono ? "font-mono text-xs" : ""}`} style={{ color }}>
        {value}
      </span>
    </div>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return <div className="atomic-panel">{children}</div>;
}

function AlgoBadge({ alg }: { alg: string }) {
  return <span className="atomic-status" data-tone={alg === "none" ? "caution" : undefined}>{alg}</span>;
}

function ExpiryBadge({ expired }: { expired: boolean }) {
  return <span className="atomic-status ml-2" data-tone={expired ? "fail" : undefined}>{expired ? "Expired" : "Not expired"}</span>;
}

function DecoderInput({ id, label, placeholder, raw, error, onChange, onDecode, onClear }: {
  id: string;
  label: string;
  placeholder: string;
  raw: string;
  error: string;
  onChange: (value: string) => void;
  onDecode: () => void;
  onClear: () => void;
}) {
  return (
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); onDecode(); }}>
      <label htmlFor={id} className="atomic-label block">{label}</label>
      <textarea
        id={id}
        className="terminal-input"
        placeholder={placeholder}
        value={raw}
        onChange={(event) => onChange(event.target.value)}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
      />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="atomic-button atomic-button-primary">
          <Terminal size={16} strokeWidth={1.5} aria-hidden="true" /> Decode
        </button>
        {raw && <button type="button" onClick={onClear} className="atomic-button">Clear</button>}
      </div>
      {error && <p id={`${id}-error`} role="alert" className="atomic-panel border-l-[3px] border-l-destructive p-3 text-sm text-destructive">{error}</p>}
    </form>
  );
}

// ── OIDC / JWT inspector ──────────────────────────────────────────────────────

function OidcInspector() {
  const [raw, setRaw] = useState("");
  const [result, setResult] = useState<JwtDecoded | null>(null);
  const [error, setError] = useState("");
  const [showRaw, setShowRaw] = useState(false);

  function decode() {
    setError("");
    const r = tryDecodeJwt(raw);
    if (!r) {
      setError("Could not parse token. Make sure it's a valid JWT (header.payload.signature).");
      setResult(null);
    } else {
      setResult(r);
      setShowRaw(false);
    }
  }

  const renderPayloadValue = (k: string, v: unknown) => {
    if (TIMESTAMP_CLAIMS.has(k) && typeof v === "number") {
      return (
        <>
          {formatTs(v)}
          {k === "exp" && <ExpiryBadge expired={v * 1000 < Date.now()} />}
        </>
      );
    }
    if (Array.isArray(v)) return v.join(", ");
    if (typeof v === "object" && v !== null) return JSON.stringify(v);
    return String(v);
  };

  return (
    <div className="min-w-0 space-y-3">
      <DecoderInput
        id="decoder-oidc"
        label="Paste JWT / ID Token / Access Token"
        placeholder="eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9..."
        raw={raw}
        error={error}
        onChange={setRaw}
        onDecode={decode}
        onClear={() => { setRaw(""); setResult(null); setError(""); }}
      />

      {result && (
        <>
          {/* Header */}
          <SectionHeader title="Header" />
          <Panel>
            {Object.entries(result.header).map(([k, v]) => (
              <InfoRow
                key={k}
                label={k}
                mono
                value={
                  k === "alg" ? (
                    <AlgoBadge alg={String(v)} />
                  ) : String(v)
                }
              />
            ))}
          </Panel>

          {/* Signature */}
          <SectionHeader title="Signature" />
          <Panel>
            <InfoRow
              label="Signature present"
              value={result.signaturePresent ? "Yes" : "No (unsigned)"}
              color={result.signaturePresent ? undefined : "var(--atomic-caution)"}
            />
            <InfoRow
              label="Verification"
              value={
                result.header.alg === "none"
                  ? "The token uses the unsigned “none” algorithm."
                  : "Signature verification requires the issuer’s public key or JWKS."
              }
              color={result.header.alg === "none" ? "var(--atomic-fail)" : "var(--atomic-muted)"}
            />
          </Panel>

          {/* Payload */}
          <SectionHeader title="Payload — Claims" />
          <Panel>
            {Object.entries(result.payload).map(([k, v]) => (
              <InfoRow
                key={k}
                label={KNOWN_CLAIMS[k] ? `${KNOWN_CLAIMS[k]} (${k})` : k}
                mono={TIMESTAMP_CLAIMS.has(k) ? false : true}
                value={renderPayloadValue(k, v)}
              />
            ))}
          </Panel>

          {/* Raw */}
          <div className="atomic-panel">
            <button type="button" onClick={() => setShowRaw((open) => !open)} aria-expanded={showRaw} className="atomic-disclosure w-full text-left">
              {showRaw ? "Hide raw token" : "Show raw token"}
            </button>
            {showRaw && <pre tabIndex={0} className="terminal-output max-h-48 whitespace-pre-wrap break-all border-t p-4">{raw.trim()}</pre>}
          </div>
        </>
      )}
    </div>
  );
}

// ── SAML inspector ────────────────────────────────────────────────────────────

function SamlInspector() {
  const [raw, setRaw] = useState("");
  const [result, setResult] = useState<SamlDecoded | null>(null);
  const [error, setError] = useState("");
  const [showXml, setShowXml] = useState(false);

  function decode() {
    setError("");
    const r = tryDecodeSaml(raw);
    if (!r) {
      setError("Could not parse SAML assertion. Paste raw XML or a base64-encoded assertion.");
      setResult(null);
    } else {
      setResult(r);
      setShowXml(false);
    }
  }

  const ts = (v: string | undefined) => {
    if (!v) return undefined;
    try {
      const d = new Date(v);
      const diff = d.getTime() - Date.now();
      const abs = Math.abs(diff);
      let rel: string;
      if (abs < 60_000) rel = "just now";
      else if (abs < 3_600_000) rel = `${Math.round(abs / 60_000)}m ${diff < 0 ? "ago" : "from now"}`;
      else if (abs < 86_400_000) rel = `${Math.round(abs / 3_600_000)}h ${diff < 0 ? "ago" : "from now"}`;
      else rel = `${Math.round(abs / 86_400_000)}d ${diff < 0 ? "ago" : "from now"}`;
      return `${d.toUTCString()} (${rel})`;
    } catch {
      return v;
    }
  };

  const expiredCondition = result?.conditionsNotOnOrAfter
    ? new Date(result.conditionsNotOnOrAfter).getTime() < Date.now()
    : null;

  return (
    <div className="min-w-0 space-y-3">
      <DecoderInput
        id="decoder-saml"
        label="Paste SAML Assertion or Response (XML or base64)"
        placeholder={'<samlp:Response xmlns:samlp="…">…</samlp:Response>'}
        raw={raw}
        error={error}
        onChange={setRaw}
        onDecode={decode}
        onClear={() => { setRaw(""); setResult(null); setError(""); }}
      />

      {result && (
        <>
          {/* Response */}
          <SectionHeader title="Response" />
          <Panel>
            {result.responseId && <InfoRow label="Response ID" value={result.responseId} mono />}
            {result.responseIssueInstant && <InfoRow label="Issue Instant" value={ts(result.responseIssueInstant) ?? result.responseIssueInstant} />}
            {result.destination && <InfoRow label="Destination" value={result.destination} mono />}
            {result.inResponseTo && <InfoRow label="In Response To" value={result.inResponseTo} mono />}
            {result.issuer && <InfoRow label="Issuer" value={result.issuer} mono />}
            {result.statusCode && (
              <InfoRow
                label="Status"
                value={result.statusCode}
                color={result.statusCode === "Success" ? undefined : "var(--atomic-caution)"}
              />
            )}
            {result.statusMessage && <InfoRow label="Status Message" value={result.statusMessage} />}
          </Panel>

          {/* Assertion */}
          <SectionHeader title="Assertion" />
          <Panel>
            {result.assertionId && <InfoRow label="Assertion ID" value={result.assertionId} mono />}
            {result.assertionIssueInstant && <InfoRow label="Issue Instant" value={ts(result.assertionIssueInstant) ?? result.assertionIssueInstant} />}
            {result.assertionIssuer && <InfoRow label="Issuer" value={result.assertionIssuer} mono />}
          </Panel>

          {/* Subject */}
          <SectionHeader title="Subject" />
          <Panel>
            {result.nameId && <InfoRow label="NameID" value={result.nameId} mono />}
            {result.nameIdFormat && <InfoRow label="NameID Format" value={result.nameIdFormat} />}
            {result.subjectConfirmationMethod && <InfoRow label="Confirmation Method" value={result.subjectConfirmationMethod} />}
            {result.subjectRecipient && <InfoRow label="Recipient" value={result.subjectRecipient} mono />}
            {result.subjectNotOnOrAfter && (
              <InfoRow
                label="Not On Or After"
                value={ts(result.subjectNotOnOrAfter) ?? result.subjectNotOnOrAfter}
                color={new Date(result.subjectNotOnOrAfter).getTime() < Date.now() ? "var(--atomic-fail)" : undefined}
              />
            )}
          </Panel>

          {/* Conditions */}
          <SectionHeader title="Conditions" />
          <Panel>
            {!result.conditionsNotBefore && !result.conditionsNotOnOrAfter && !result.audiences?.length && (
              <InfoRow label="Conditions" value="No conditions found in the pasted assertion." />
            )}
            {result.conditionsNotBefore && <InfoRow label="Not Before" value={ts(result.conditionsNotBefore) ?? result.conditionsNotBefore} />}
            {result.conditionsNotOnOrAfter && (
              <InfoRow
                label="Not On Or After"
                value={
                  <>
                    {ts(result.conditionsNotOnOrAfter) ?? result.conditionsNotOnOrAfter}
                    {expiredCondition !== null && <ExpiryBadge expired={expiredCondition} />}
                  </>
                }
              />
            )}
            {result.audiences && result.audiences.length > 0 && (
              <InfoRow label="Audience(s)" value={result.audiences.join(", ")} mono />
            )}
          </Panel>

          {/* AuthN */}
          <SectionHeader title="Authentication Statement" />
          <Panel>
            {!result.authnContextClassRef && !result.authnInstant && !result.sessionIndex && (
              <InfoRow label="Authentication statement" value="No authentication statement found." />
            )}
            {result.authnContextClassRef && <InfoRow label="AuthnContext" value={result.authnContextClassRef} />}
            {result.authnInstant && <InfoRow label="Authn Instant" value={ts(result.authnInstant) ?? result.authnInstant} />}
            {result.sessionIndex && <InfoRow label="Session Index" value={result.sessionIndex} mono />}
          </Panel>

          {/* Signature */}
          <SectionHeader title="Signature" />
          <Panel>
            <InfoRow
              label="Signed"
              value={result.hasSamlSignature ? `Yes (${result.signedElement ?? "unknown element"})` : "No signature found"}
              color={result.hasSamlSignature ? undefined : "var(--atomic-caution)"}
            />
            {result.signatureAlgorithm && (
              <InfoRow
                label="Signature Algorithm"
                value={<AlgoBadge alg={result.signatureAlgorithm} />}
              />
            )}
            {result.digestAlgorithm && <InfoRow label="Digest Algorithm" value={result.digestAlgorithm} />}
            <InfoRow
              label="Verification"
              value="Signature verification requires the identity provider’s public certificate."
              color="var(--atomic-muted)"
            />
          </Panel>

          {/* Attributes */}
          <SectionHeader title="Attributes / Claims" />
          <Panel>
            {Object.keys(result.attributes).length === 0 ? (
              <div className="px-4 py-3 text-xs" style={{ color: "var(--atomic-muted)" }}>
                No attributes found in assertion.
              </div>
            ) : (
              Object.entries(result.attributes).map(([k, v]) => (
                <InfoRow
                  key={k}
                  label={k}
                  mono
                  value={Array.isArray(v) ? v.join(", ") : v}
                />
              ))
            )}
          </Panel>

          {/* Raw XML toggle */}
          <div className="atomic-panel">
            <button type="button" onClick={() => setShowXml((open) => !open)} aria-expanded={showXml} className="atomic-disclosure w-full text-left">
              {showXml ? "Hide raw XML" : "Show raw XML"}
            </button>
            {showXml && <pre tabIndex={0} className="terminal-output max-h-64 whitespace-pre-wrap break-all border-t p-4">{result.rawXml}</pre>}
          </div>
        </>
      )}
    </div>
  );
}

// ── main export ───────────────────────────────────────────────────────────────

export function FreeInspector() {
  return (
    <Tabs defaultValue="oidc" className="blueprint-crosshairs atomic-panel min-w-0">
      <div className="flex flex-col gap-3 border-b p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <TabsList aria-label="Decoder protocol">
          <TabsTrigger value="oidc"><Braces size={16} strokeWidth={1.5} aria-hidden="true" /> OIDC / JWT</TabsTrigger>
          <TabsTrigger value="saml"><CodeXml size={16} strokeWidth={1.5} aria-hidden="true" /> SAML Assertion</TabsTrigger>
        </TabsList>
        <span className="atomic-label flex items-center gap-2">
          <LockKeyhole size={14} strokeWidth={1.5} aria-hidden="true" /> CLIENT_SIDE_ONLY :: ZERO_STORAGE
        </span>
      </div>
      <TabsContent value="oidc" className="p-4 sm:p-5"><OidcInspector /></TabsContent>
      <TabsContent value="saml" className="p-4 sm:p-5"><SamlInspector /></TabsContent>
    </Tabs>
  );
}
