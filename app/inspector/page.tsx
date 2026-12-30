import { AuthenticationEvidence } from "@/components/AuthenticationEvidence";
import { workspaceAdminAuth } from "@/lib/workspace-admin";
import { db } from "@/db";
import { authAttempts } from "@/db/schema";
import { and, eq, gt } from "drizzle-orm";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { redirect } from "next/navigation";
import type { ComponentProps, ReactNode } from "react";
import { attemptVerdict } from "@/lib/attempt-verdict";
import { attemptSummaryCutoff, canDeleteAttempt, canSaveAttemptDetails, visibleAttempt } from "@/lib/attempt-retention";
import { AttemptEvidenceActions } from "@/components/AttemptEvidenceActions";
import { OidcClaimSources } from "@/components/OidcClaimSources";
import { readOidcClaimEvidence } from "@/lib/oidc-claim-evidence";
import { JsonHighlight } from "@/components/JsonHighlight";

interface Props {
  searchParams: Promise<{ attemptId?: string; status?: string }>;
}

type JsonValue =
  | string
  | number
  | boolean
  | null
  | { [key: string]: JsonValue }
  | JsonValue[];

interface SamlSummary {
  issuer?: string;
  subjectNameId?: string;
  notBefore?: string;
  notOnOrAfter?: string;
  audienceRestriction?: string[];
  authnContextClassRef?: string;
  authnInstant?: string;
  sessionIndex?: string;
  sessionNotOnOrAfter?: string;
  assertionIssueInstant?: string;
  signatureSigned: boolean;
  attributes: Record<string, string[]>;
}

function storedSamlField(meta: JsonValue | null, key: string): string | null | undefined {
  if (!meta || typeof meta !== "object" || Array.isArray(meta) || !(key in meta)) return undefined;
  const value = meta[key];
  return typeof value === "string" && value.trim() ? value : null;
}

function verifiedOrDecoded(meta: JsonValue | null, key: string, decoded?: string | null) {
  const stored = storedSamlField(meta, key);
  return stored !== undefined ? stored : decoded ?? null;
}

export const dynamic = "force-dynamic";

function safeJsonParse(raw: string): JsonValue | null {
  try {
    return JSON.parse(raw) as JsonValue;
  } catch {
    return null;
  }
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x2F;/g, "/");
}

function prettifyXml(xml: string): string {
  const normalized = xml.replace(/>\s+</g, "><").trim();
  const lines = normalized.replace(/(>)(<)(\/*)/g, "$1\n$2$3").split("\n");

  let indent = 0;
  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return "";

      if (/^<\//.test(trimmed)) indent = Math.max(indent - 1, 0);
      const current = `${"  ".repeat(indent)}${trimmed}`;
      if (/^<[^!?/][^>]*[^/]>$/.test(trimmed)) indent += 1;
      return current;
    })
    .filter(Boolean)
    .join("\n");
}

function decodeRawSamlResponse(rawSamlResponse: string | null): string | null {
  if (!rawSamlResponse) return null;

  const trimmed = rawSamlResponse.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("<")) return prettifyXml(trimmed);

  try {
    const normalized = trimmed.replace(/\s+/g, "");
    const decoded = Buffer.from(normalized, "base64").toString("utf8").trim();
    if (decoded.startsWith("<")) return prettifyXml(decoded);
  } catch {
    // no-op
  }

  return null;
}

function getFirstTagText(xml: string, tagName: string): string | undefined {
  const regex = new RegExp(`<(?:\\w+:)?${tagName}\\b[^>]*>([\\s\\S]*?)<\\/(?:\\w+:)?${tagName}>`, "i");
  const match = xml.match(regex);
  return match?.[1] ? decodeXmlEntities(match[1].trim()) : undefined;
}

function getFirstTagAttr(xml: string, tagName: string, attr: string): string | undefined {
  const tagRegex = new RegExp(`<(?:\\w+:)?${tagName}\\b[^>]*>`, "i");
  const tagMatch = xml.match(tagRegex)?.[0];
  if (!tagMatch) return undefined;

  const attrRegex = new RegExp(`${attr}=(["'])(.*?)\\1`, "i");
  const attrMatch = tagMatch.match(attrRegex);
  return attrMatch?.[2];
}

function getAssertionIssueInstant(xml: string): string | undefined {
  const tagMatch = xml.match(/<(?:\w+:)?Assertion\b[^>]*>/i)?.[0];
  if (!tagMatch) return undefined;
  return tagMatch.match(/IssueInstant=(["'])(.*?)\1/i)?.[2];
}

function parseSamlSummary(xml: string): SamlSummary {
  const audienceRestriction = Array.from(
    xml.matchAll(/<(?:\w+:)?Audience\b[^>]*>([\s\S]*?)<\/(?:\w+:)?Audience>/gi)
  )
    .map((m) => decodeXmlEntities(m[1].trim()))
    .filter(Boolean);

  const attributes: Record<string, string[]> = {};
  const attrBlocks = Array.from(
    xml.matchAll(/(<(?:\w+:)?Attribute\b[^>]*>)([\s\S]*?)<\/(?:\w+:)?Attribute>/gi)
  );
  attrBlocks.forEach((block) => {
    const openTag = block[1];
    const body = block[2];

    const nameMatch = openTag.match(/\bName=(["'])(.*?)\1/i) ?? openTag.match(/\bFriendlyName=(["'])(.*?)\1/i);
    const name = nameMatch?.[2] ?? "unknown";

    const values = Array.from(
      body.matchAll(/<(?:\w+:)?AttributeValue\b[^>]*>([\s\S]*?)<\/(?:\w+:)?AttributeValue>/gi)
    )
      .map((m) => decodeXmlEntities(m[1].trim()))
      .filter(Boolean);

    if (!attributes[name]) attributes[name] = [];
    attributes[name].push(...values);
  });

  return {
    issuer: getFirstTagText(xml, "Issuer"),
    subjectNameId: getFirstTagText(xml, "NameID"),
    notBefore: getFirstTagAttr(xml, "Conditions", "NotBefore"),
    notOnOrAfter:
      getFirstTagAttr(xml, "Conditions", "NotOnOrAfter") ??
      getFirstTagAttr(xml, "SubjectConfirmationData", "NotOnOrAfter"),
    audienceRestriction,
    authnContextClassRef: getFirstTagText(xml, "AuthnContextClassRef"),
    authnInstant: getFirstTagAttr(xml, "AuthnStatement", "AuthnInstant"),
    sessionIndex: getFirstTagAttr(xml, "AuthnStatement", "SessionIndex"),
    sessionNotOnOrAfter: getFirstTagAttr(xml, "AuthnStatement", "SessionNotOnOrAfter"),
    assertionIssueInstant: getAssertionIssueInstant(xml),
    signatureSigned: /<(?:\w+:)?Signature\b/i.test(xml),
    attributes,
  };
}

function XmlLine({ line }: { line: string }) {
  const tagPattern = /<[^>]+>|[^<]+/g;
  const segments = line.match(tagPattern) ?? [];

  return (
    <>
      {segments.map((segment, idx) => {
        if (!segment.startsWith("<")) {
          return (
            <span key={idx} style={{ color: "var(--atomic-muted)" }}>
              {segment}
            </span>
          );
        }

        const nameMatch = segment.match(/^<\/?\s*([\w:-]+)/);
        const tagName = nameMatch?.[1] ?? "";

        return (
          <span key={idx} style={{ color: "var(--atomic-accent)" }}>
            {"<"}
            {segment.startsWith("</") ? "/" : ""}
            <span style={{ color: "var(--atomic-accent)" }}>{tagName}</span>
            {segment
              .replace(/^<\/?\s*[\w:-]+/, "")
              .replace(/>$/, "")
              .replace(/\/>$/, "")
              .split(/\s+/)
              .filter(Boolean)
              .map((token, tokenIdx) => {
                const [rawKey, ...rest] = token.split("=");
                if (!rest.length) {
                  return (
                    <span key={`${idx}-tok-${tokenIdx}`} style={{ color: "var(--atomic-accent)" }}>
                      {` ${rawKey}`}
                    </span>
                  );
                }

                return (
                  <span key={`${idx}-tok-${tokenIdx}`}>
                    {" "}
                    <span style={{ color: "var(--atomic-muted)" }}>{rawKey}</span>
                    <span style={{ color: "var(--atomic-accent)" }}>=</span>
                    <span style={{ color: "var(--atomic-text)" }}>{rest.join("=")}</span>
                  </span>
                );
              })}
            {segment.endsWith("/>") ? "/>" : ">"}
          </span>
        );
      })}
    </>
  );
}

function JsonTree({ value, depth = 0 }: { value: JsonValue; depth?: number }) {
  const indentClass = depth > 0 ? "border-l border-[var(--atomic-border)] pl-3 ml-1" : "";

  if (value === null) return <span style={{ color: "var(--atomic-caution)" }}>null</span>;
  if (typeof value === "string") return <span style={{ color: "var(--atomic-text)" }}>{"\""}{value}{"\""}</span>;
  if (typeof value === "number") return <span style={{ color: "var(--atomic-text)" }}>{String(value)}</span>;
  if (typeof value === "boolean") return <span style={{ color: "var(--atomic-caution)" }}>{String(value)}</span>;

  if (Array.isArray(value)) {
    return (
      <div className={indentClass}>
        <span style={{ color: "var(--atomic-muted)" }}>[{value.length}]</span>
        <div className="mt-1 space-y-1">
          {value.map((item, idx) => (
            <div key={idx} className="text-xs font-mono">
              <span style={{ color: "var(--atomic-muted)" }}>{idx}: </span>
              <JsonTree value={item} depth={depth + 1} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={indentClass}>
      <div className="space-y-1">
        {Object.entries(value).map(([key, val]) => (
          <div key={key} className="text-xs font-mono">
            <span style={{ color: "var(--atomic-accent)" }}>{key}</span>
            <span style={{ color: "var(--atomic-muted)" }}>: </span>
            <JsonTree value={val} depth={depth + 1} />
          </div>
        ))}
      </div>
    </div>
  );
}

function DetailSection({
  title,
  children,
  border = true,
}: {
  title: string;
  children: ReactNode;
  border?: boolean;
}) {
  return (
    <details className={`group min-w-0 ${border ? "border-b" : ""}`} open>
      <summary className="atomic-disclosure flex items-center justify-between gap-2">
        {title}
        <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0 group-open:rotate-180" />
      </summary>
      {children}
    </details>
  );
}

function SummaryRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-1 border-b px-4 py-2.5 text-sm last:border-b-0 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-4">
      <span className="break-words text-muted-foreground">{label}</span>
      <span className="min-w-0 font-mono text-xs [overflow-wrap:anywhere]">{value}</span>
    </div>
  );
}

export default async function InspectorPage({ searchParams }: Props) {
  const session = await workspaceAdminAuth();
  if (!session?.user?.id) redirect("/login");

  const sessionWorkspaceId = (session.user as any).workspaceId as string | undefined;
  if (!sessionWorkspaceId) redirect("/login");

  const { attemptId } = await searchParams;

  let record: typeof authAttempts.$inferSelect | null = null;
  if (attemptId) {
    const rows = await db
      .select()
      .from(authAttempts)
      .where(and(eq(authAttempts.id, attemptId), eq(authAttempts.workspaceId, sessionWorkspaceId), gt(authAttempts.createdAt, attemptSummaryCutoff())))
      .limit(1);

    record = rows[0] ?? null;
  }
  const attempt = record ? visibleAttempt(record) : null;

  const diagnostics = attempt?.diagnosticsJson ? safeJsonParse(attempt.diagnosticsJson) as (ComponentProps<typeof AuthenticationEvidence> & { summary?: string; correction?: string }) | null : null;
  const verdict = attempt ? attemptVerdict({ ...attempt, accessAllowed: diagnostics?.access?.allowed }) : null;
  const claims = attempt ? safeJsonParse(attempt.claimsJson) : null;
  const rules = attempt ? safeJsonParse(attempt.rulesResultsJson) : null;
  const decodedXml = attempt?.protocol === "saml" && attempt.flow === "test"
    ? decodeRawSamlResponse(attempt.rawSamlResponse)
    : null;
  const samlSummary = decodedXml ? parseSamlSummary(decodedXml) : null;

  // For encrypted assertions, samlMetaJson holds nameID/conditions extracted by samlify after decryption
  const samlMeta = attempt && "samlMetaJson" in attempt
    ? safeJsonParse((attempt as any).samlMetaJson)
    : null;

  // Merge samlSummary with samlMeta: samlMeta fills the gaps for encrypted assertions
  const mergedSummary = samlSummary
    ? {
        ...samlSummary,
        subjectNameId: samlSummary.subjectNameId ?? (samlMeta as any)?.nameID ?? null,
        notBefore: samlSummary.notBefore ?? (samlMeta as any)?.notBefore ?? null,
        notOnOrAfter: samlSummary.notOnOrAfter ?? (samlMeta as any)?.notOnOrAfter ?? null,
        audienceRestriction: (samlSummary.audienceRestriction?.length
          ? samlSummary.audienceRestriction
          : (samlMeta as any)?.audience) ?? null,
        authnContextClassRef: verifiedOrDecoded(samlMeta, "authnContextClassRef", samlSummary.authnContextClassRef),
        authnInstant: verifiedOrDecoded(samlMeta, "authnInstant", samlSummary.authnInstant),
        sessionIndex: verifiedOrDecoded(samlMeta, "sessionIndex", samlSummary.sessionIndex),
        sessionNotOnOrAfter: verifiedOrDecoded(samlMeta, "sessionNotOnOrAfter", samlSummary.sessionNotOnOrAfter),
        assertionIssueInstant: verifiedOrDecoded(samlMeta, "assertionIssueInstant", samlSummary.assertionIssueInstant),
      }
    : samlMeta
    ? {
        issuer: null,
        signatureSigned: false,
        subjectNameId: (samlMeta as any).nameID ?? null,
        notBefore: (samlMeta as any).notBefore ?? null,
        notOnOrAfter: (samlMeta as any).notOnOrAfter ?? null,
        audienceRestriction: (samlMeta as any).audience ?? null,
        authnContextClassRef: storedSamlField(samlMeta, "authnContextClassRef") ?? null,
        authnInstant: storedSamlField(samlMeta, "authnInstant") ?? null,
        sessionIndex: storedSamlField(samlMeta, "sessionIndex") ?? null,
        sessionNotOnOrAfter: storedSamlField(samlMeta, "sessionNotOnOrAfter") ?? null,
        assertionIssueInstant: storedSamlField(samlMeta, "assertionIssueInstant") ?? null,
        attributes: {},
      }
    : null;

  // Technical/token-metadata attributes: shown in Summary, not in the Attributes table.
  // These describe the token/session/IdP context rather than the user's identity.
  const TECHNICAL_ATTR_KEYS = new Set([
    "tenantid", "tid",
    "objectidentifier", "oid",
    "identityprovider", "idp",
    "authnmethodsreferences", "amr",
    "authenticationinstant",
    "ver", "version",
    "appid", "applicationid", "clientid",
    "uti", "uniquetokenidentifier",
    "nbf", "exp", "iat", "iss", "aud", "sub",
    "inreplyto",
  ]);

  // Build deduplicated attribute map from XML parse or claimsJson fallback.
  // Strip URI-keyed entries and deduplicate aliases by value signature.
  function buildAttrMap(source: Record<string, string[]> | Record<string, unknown>): Record<string, string[]> {
    const seen = new Set<string>();
    const result: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(source)) {
      if (k.startsWith("http://") || k.startsWith("https://")) continue;
      const values = Array.isArray(v) ? v.map(String) : [String(v)];
      const sig = values.join("\0");
      if (seen.has(sig)) continue;
      seen.add(sig);
      result[k] = values;
    }
    return result;
  }

  const samlAttrMap =
    samlSummary && Object.keys(samlSummary.attributes).length > 0
      ? buildAttrMap(samlSummary.attributes)
      : null;

  const allAttributes: Record<string, string[]> =
    samlAttrMap && Object.keys(samlAttrMap).length > 0
      ? samlAttrMap
      : claims && typeof claims === "object" && !Array.isArray(claims)
        ? buildAttrMap(claims as Record<string, unknown>)
        : {};

  // Split: technical attrs go into Summary, user identity attrs go into the Attributes table.
  const technicalAttrs: Record<string, string[]> = {};
  const userAttrs: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(allAttributes)) {
    if (TECHNICAL_ATTR_KEYS.has(k.toLowerCase())) {
      technicalAttrs[k] = v;
    } else {
      userAttrs[k] = v;
    }
  }

  return (
    <div className="min-w-0 max-w-4xl space-y-6">
      <header>
        <p className="atomic-label mb-2 text-primary">[02] CLAIMS_INSPECTOR</p>
        <h1 className="text-3xl font-semibold sm:text-4xl">Claims Inspector</h1>
        <p className="mt-2 text-sm text-muted-foreground">Inspect a single authentication attempt.</p>
      </header>

      {!attempt && (
        <div className="blueprint-crosshairs atomic-panel p-5 sm:p-6">
          <p className="text-sm text-muted-foreground">
            {attemptId ? "Attempt not found or not accessible." : "Run a test from the dashboard or select an attempt in history."}
          </p>
          <Link href="/history" className="atomic-button mt-4">Open history</Link>
        </div>
      )}

      {attempt && (
        <div className="blueprint-crosshairs atomic-panel min-w-0">
          <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
            <span className="atomic-status">{attempt.protocol}</span>
            <span className="atomic-status" data-tone={verdict?.tone}>{verdict?.label}</span>
            {attempt.createdAt && <time dateTime={new Date(attempt.createdAt).toISOString()} className="font-mono text-xs text-muted-foreground sm:ml-auto">
              {new Date(attempt.createdAt).toLocaleString()}
            </time>}
          </div>

          <section className="space-y-3 border-b p-4 text-sm">
            <h2 className="font-semibold">Test verification</h2>
            <p className="break-all font-mono text-xs text-muted-foreground">Correlation ID {attempt.id} · {attempt.validationStatus}</p>
            {attempt.errorMessage && <p className="text-destructive">{attempt.errorMessage}</p>}
            {(attempt.validationStatus === "pending" || attempt.validationStatus === "processing") && (
              <p className="text-muted-foreground">If this run timed out or you closed the sign-in tab, start a fresh test.</p>
            )}
            {attempt.validationStatus === "legacy" && <p className="text-muted-foreground">This older run has limited verification evidence. The recorded result was {attempt.overallPass ? "pass" : "fail"}.</p>}
            {diagnostics && <>
              <p>{diagnostics.summary}</p>
              <p className="text-muted-foreground">{diagnostics.correction}</p>
              <AuthenticationEvidence authentication={diagnostics.authentication} access={diagnostics.access} />
            </>}
            {attempt.detailExpiresAt
              ? <p className="text-muted-foreground">{attempt.detailsSaved ? "Saved details expire" : "Temporary details expire"} <time dateTime={attempt.detailExpiresAt}>{new Date(attempt.detailExpiresAt).toLocaleString()}</time>.</p>
              : <p className="text-muted-foreground">{attempt.flow === "member" ? "Member history keeps a summary. Members can view their own claims during their verified session." : "Detailed evidence has expired. This run remains available as a summary."}</p>}
            {record && session.isOwner && (canSaveAttemptDetails(record) || canDeleteAttempt(record)) && (
              <AttemptEvidenceActions id={record.id} canSave={canSaveAttemptDetails(record)} canDelete={canDeleteAttempt(record)} />
            )}
            <div className="flex flex-wrap items-center gap-3">
              {(attempt.protocol === "saml" || attempt.protocol === "oidc") && (
                <Link prefetch={false} className="atomic-button" href={`/sp/${sessionWorkspaceId}/${attempt.protocol}/initiate`}>Run another {attempt.protocol.toUpperCase()} test</Link>
              )}
              <Link className="text-primary underline underline-offset-4" href="/lab">Compare runs and check provider configuration</Link>
            </div>
          </section>

          {attempt.detailExpiresAt && attempt.protocol === "saml" && (
            <>
              <DetailSection title="SAML Summary">
                <div>
                  <SummaryRow label="Issuer" value={mergedSummary?.issuer ?? "—"} />
                  <SummaryRow label="Assertion IssueInstant" value={mergedSummary?.assertionIssueInstant ?? "—"} />
                  <SummaryRow label="Subject NameID" value={mergedSummary?.subjectNameId ?? "—"} />
                  <SummaryRow label="NotBefore" value={mergedSummary?.notBefore ?? "—"} />
                  <SummaryRow label="NotOnOrAfter" value={mergedSummary?.notOnOrAfter ?? "—"} />
                  <SummaryRow
                    label="AudienceRestriction"
                    value={mergedSummary?.audienceRestriction?.length ? (mergedSummary.audienceRestriction as string[]).join(", ") : "—"}
                  />
                  <SummaryRow label="AuthnContextClassRef" value={mergedSummary?.authnContextClassRef ?? "—"} />
                  <SummaryRow label="AuthnInstant" value={mergedSummary?.authnInstant ?? "—"} />
                  <SummaryRow label="SessionIndex" value={mergedSummary?.sessionIndex ?? "—"} />
                  <SummaryRow label="SessionNotOnOrAfter" value={mergedSummary?.sessionNotOnOrAfter ?? "—"} />
                  <SummaryRow
                    label="Signature in decoded XML"
                    value={<span className="atomic-status" data-tone={mergedSummary?.signatureSigned ? undefined : "caution"}>
                      {decodedXml ? (mergedSummary?.signatureSigned ? "Observed" : "Not observed") : "Unknown"}
                    </span>}
                  />
                  {Object.entries(technicalAttrs).map(([k, v]) => {
                    const isAmr = k.toLowerCase() === "amr" || k.toLowerCase() === "authnmethodsreferences";
                    const displayValue = isAmr
                      ? v.map((uri) => {
                          const tail = uri.split(/[/#]/).filter(Boolean).pop() ?? uri;
                          return tail;
                        }).join(", ")
                      : v.join(", ");
                    return <SummaryRow key={k} label={k} value={displayValue} />;
                  })}
                </div>
              </DetailSection>

              <DetailSection title="Claims">
                <div className="overflow-x-auto">
                  <table className="w-full table-fixed text-xs">
                    <colgroup>
                      <col style={{ width: "45%" }} />
                      <col style={{ width: "55%" }} />
                    </colgroup>
                    <thead>
                      <tr style={{ borderBottom: "1px solid var(--atomic-border)" }}>
                        <th scope="col" className="atomic-label px-4 py-2 text-left">
                          Claim
                        </th>
                        <th scope="col" className="atomic-label px-4 py-2 text-left">
                          Value(s)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.keys(userAttrs).length === 0 ? (
                        <tr>
                          <td colSpan={2} className="px-4 py-3" style={{ color: "var(--atomic-muted)" }}>
                            No claims found.
                          </td>
                        </tr>
                      ) : (
                        Object.entries(userAttrs).map(([name, values]) => (
                          <tr key={name} style={{ borderBottom: "1px solid var(--atomic-border)" }}>
                            <td className="px-4 py-2.5 align-top font-mono break-all" style={{ color: "var(--atomic-accent)" }}>
                              {name}
                            </td>
                            <td className="break-all px-4 py-2.5 align-top font-mono" style={{ color: "var(--atomic-text)" }}>
                              {values.length <= 1 ? (
                                values[0] ?? ""
                              ) : (
                                <ul className="list-disc pl-4 space-y-1">
                                  {values.map((v, idx) => (
                                    <li key={`${name}-${idx}`} className="break-all">
                                      {v}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </DetailSection>

              <DetailSection title="Decoded SAML XML" border={false}>
                <pre
                  tabIndex={0}
                  className="terminal-output max-h-80 whitespace-pre px-4 py-3"
                >
                  {decodedXml ? (
                    decodedXml.split("\n").map((line, idx) => (
                      <div key={idx}>
                        <XmlLine line={line} />
                      </div>
                    ))
                  ) : (
                    <span style={{ color: "var(--atomic-muted)" }}>rawSamlResponse not available for this attempt.</span>
                  )}
                </pre>
              </DetailSection>
            </>
          )}

          {attempt.detailExpiresAt && attempt.protocol === "oidc" && (
            <div className="px-4 py-4">
              {claims && typeof claims === "object" && !Array.isArray(claims) ? (
                <OidcClaimSources evidence={readOidcClaimEvidence(attempt.diagnosticsJson)} claims={claims as Record<string, unknown>} />
              ) : (
                <span className="text-xs" style={{ color: "var(--atomic-muted)" }}>
                  Invalid or empty claims JSON.
                </span>
              )}
            </div>
          )}

          {attempt.detailExpiresAt && <DetailSection title="Rule Results" border={false}>
            <JsonHighlight
              json={JSON.stringify(rules, null, 2)}
              className="max-h-64 whitespace-pre px-4 py-3"
            />
          </DetailSection>}
        </div>
      )}
    </div>
  );
}
