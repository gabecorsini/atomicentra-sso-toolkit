import assert from "node:assert/strict";
import { SignedXml } from "xml-crypto";
import * as samlify from "samlify";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { authAttempts, samlConfigs, samlRequestStates, users, workspaces } from "@/db/schema";
import { authenticationEvidence, samlAcrNotApplicable } from "@/lib/authentication-evidence";
import { encryptPrivateKey } from "@/lib/crypto";
import { initSamlify } from "@/lib/samlify";
import { generateRsaKeyPair } from "@/lib/rsa";
import { hashToken, newBrowserToken, samlBrowserCookie } from "@/lib/workspace-sso";
import { extractSamlAssertionTimes, extractSamlAuthnStatement, verifyWorkspaceSamlAssertion } from "@/lib/workspace-saml-identity";
import { POST as samlCallback } from "@/app/sp/[workspaceId]/saml/acs/route";

const protocolNs = "urn:oasis:names:tc:SAML:2.0:protocol";
const assertionNs = "urn:oasis:names:tc:SAML:2.0:assertion";
const passwordClass = "urn:oasis:names:tc:SAML:2.0:ac:classes:Password";
const passwordTransportClass = "urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport";
const entraMfaClass = "http://schemas.microsoft.com/claims/multipleauthn";
const unspecifiedClass = "urn:oasis:names:tc:SAML:2.0:ac:classes:Unspecified";
const authnInstant = new Date(Date.now() - 30_000).toISOString();
const assertionIssueInstant = new Date(Date.now() - 20_000).toISOString();
const responseIssueInstant = new Date(Date.now() - 10_000).toISOString();
const sessionIndex = "_entra_session_42";
const sessionNotOnOrAfter = new Date(Date.now() + 60 * 60_000).toISOString();
const wrappingInstant = "1999-01-01T00:00:00.000Z";
const wrappingSession = "_wrapped_session";
const wrappingExpiry = "1999-01-01T00:05:00.000Z";
const base = "https://toolkit.example.test";

type PrefixStyle = "saml" | "saml2" | "default";

function iso(offsetMs: number) {
  return new Date(Date.now() + offsetMs).toISOString();
}

function assertionTag(style: PrefixStyle, name: string) {
  return style === "default" ? name : `${style}:${name}`;
}

function assertionXmlns(style: PrefixStyle) {
  return style === "default" ? `xmlns="${assertionNs}"` : `xmlns:${style}="${assertionNs}"`;
}

function authnStatementXml(style: PrefixStyle, values: {
  instant?: string; session?: string; until?: string; classRef?: string;
} | null) {
  if (!values) return "";
  const t = (name: string) => assertionTag(style, name);
  const attrs = [
    values.instant ? `AuthnInstant="${values.instant}"` : "",
    values.session ? `SessionIndex="${values.session}"` : "",
    values.until ? `SessionNotOnOrAfter="${values.until}"` : "",
  ].filter(Boolean).join(" ");
  const classRef = values.classRef
    ? `<${t("AuthnContext")}><${t("AuthnContextClassRef")}>${values.classRef}</${t("AuthnContextClassRef")}></${t("AuthnContext")}>`
    : `<${t("AuthnContext")}></${t("AuthnContext")}>`;
  return `<${t("AuthnStatement")} ${attrs}>${classRef}</${t("AuthnStatement")}>`;
}

function wrappingXml() {
  return `<samlp:Extensions>
    <saml:Assertion xmlns:saml="${assertionNs}" ID="_wrapped_assertion" Version="2.0" IssueInstant="${wrappingInstant}">
      <saml:Subject>
        <saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer">
          <saml:SubjectConfirmationData NotOnOrAfter="${wrappingExpiry}"/>
        </saml:SubjectConfirmation>
      </saml:Subject>
      <saml:Conditions NotBefore="${wrappingInstant}" NotOnOrAfter="${wrappingExpiry}"/>
      ${authnStatementXml("saml", {
        instant: wrappingInstant, session: wrappingSession, until: wrappingInstant, classRef: unspecifiedClass,
      })}
    </saml:Assertion>
  </samlp:Extensions>`;
}

function buildUnsignedResponse(input: {
  style: PrefixStyle;
  issuer: string;
  audience: string;
  recipient: string;
  requestId: string;
  nameId: string;
  authn: { instant?: string; session?: string; until?: string; classRef?: string } | null;
  wrapping?: boolean;
  omitConditions?: boolean;
  omitConditionsExpiry?: boolean;
  conditionsNotOnOrAfter?: string;
  subjectNotOnOrAfter?: string;
  issueInstant?: string;
}) {
  const t = (name: string) => assertionTag(input.style, name);
  const assertionNsDecl = assertionXmlns(input.style);
  const issueInstant = input.issueInstant ?? assertionIssueInstant;
  const notBefore = iso(-60_000);
  const conditionsNotOnOrAfter = input.conditionsNotOnOrAfter ?? iso(5 * 60_000);
  const subjectNotOnOrAfter = input.subjectNotOnOrAfter ?? iso(4 * 60_000);
  const wrapping = input.wrapping ? wrappingXml() : "";
  const conditions = input.omitConditions
    ? ""
    : `<${t("Conditions")} NotBefore="${notBefore}"${input.omitConditionsExpiry ? "" : ` NotOnOrAfter="${conditionsNotOnOrAfter}"`}>
      <${t("AudienceRestriction")}><${t("Audience")}>${input.audience}</${t("Audience")}></${t("AudienceRestriction")}>
    </${t("Conditions")}>`;
  return `<samlp:Response xmlns:samlp="${protocolNs}" ${input.style === "default" ? "" : assertionNsDecl} ID="_entra_response" Version="2.0" IssueInstant="${responseIssueInstant}" Destination="${input.recipient}" InResponseTo="${input.requestId}">
  <${t("Issuer")} ${input.style === "default" ? assertionNsDecl : ""}>${input.issuer}</${t("Issuer")}>
  <samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>
  ${wrapping}
  <${t("Assertion")} ${assertionNsDecl} ID="_entra_assertion" Version="2.0" IssueInstant="${issueInstant}">
    <${t("Issuer")}>${input.issuer}</${t("Issuer")}>
    <${t("Subject")}>
      <${t("NameID")} Format="urn:oasis:names:tc:SAML:2.0:nameid-format:persistent">${input.nameId}</${t("NameID")}>
      <${t("SubjectConfirmation")} Method="urn:oasis:names:tc:SAML:2.0:cm:bearer">
        <${t("SubjectConfirmationData")} InResponseTo="${input.requestId}" Recipient="${input.recipient}" NotOnOrAfter="${subjectNotOnOrAfter}"/>
      </${t("SubjectConfirmation")}>
    </${t("Subject")}>
    ${conditions}
    ${authnStatementXml(input.style, input.authn)}
    <${t("AttributeStatement")}>
      <${t("Attribute")} Name="http://schemas.microsoft.com/claims/authnmethodsreferences">
        <${t("AttributeValue")}>http://schemas.microsoft.com/ws/2008/06/identity/authenticationmethod/password</${t("AttributeValue")}>
      </${t("Attribute")}>
    </${t("AttributeStatement")}>
  </${t("Assertion")}>
</samlp:Response>`;
}

function signAssertion(xml: string, privateKey: string, certPem: string) {
  const signer = new SignedXml({
    privateKey,
    publicCert: certPem,
    signatureAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
    canonicalizationAlgorithm: "http://www.w3.org/2001/10/xml-exc-c14n#",
  });
  signer.addReference({
    xpath: "//*[@ID='_entra_assertion']",
    transforms: [
      "http://www.w3.org/2000/09/xmldsig#enveloped-signature",
      "http://www.w3.org/2001/10/xml-exc-c14n#",
    ],
    digestAlgorithm: "http://www.w3.org/2001/04/xmlenc#sha256",
  });
  signer.computeSignature(xml, {
    location: { reference: "//*[@ID='_entra_assertion']/*[local-name(.)='Issuer']", action: "after" },
  });
  return signer.getSignedXml();
}

function expectedAuthn(classRef: string) {
  return {
    authnInstant,
    sessionIndex,
    sessionNotOnOrAfter,
    authnContextClassRef: classRef,
  };
}

function expectedTimes(conditionsNotOnOrAfter: string | null, subjectNotOnOrAfter: string) {
  return {
    assertionIssueInstant,
    conditionsNotOnOrAfter,
    subjectNotOnOrAfter,
  };
}

async function main() {
  await initSamlify();
  const keys = await generateRsaKeyPair();
  const workspaceId = crypto.randomUUID();
  const issuer = "https://sts.windows.net/qa-tenant/";
  const audience = `${base}/sp/${workspaceId}`;
  const recipient = `${audience}/saml/acs`;
  const requestId = "_entra_request";
  const conditionsNotOnOrAfter = iso(5 * 60_000);
  const subjectNotOnOrAfter = iso(4 * 60_000);

  const metadataIdp = samlify.IdentityProvider({
    entityID: issuer,
    signingCert: keys.certPem,
    privateKey: keys.privateKey,
    isAssertionEncrypted: true,
    singleSignOnService: [{ Binding: samlify.Constants.BindingNamespace.Redirect, Location: `${issuer}saml2` }],
  });
  const idp = samlify.IdentityProvider({ metadata: metadataIdp.getMetadata(), isAssertionEncrypted: true });
  const sp = samlify.ServiceProvider({
    entityID: audience,
    wantAssertionsSigned: true,
    isAssertionEncrypted: true,
    assertionConsumerService: [{ Binding: samlify.Constants.BindingNamespace.Post, Location: recipient }],
    privateKey: keys.privateKey,
    encryptCert: keys.certPem,
    encPrivateKey: keys.privateKey,
  });

  const fixtures: Array<{
    name: string;
    style: PrefixStyle;
    classRef: string;
    authn: { instant?: string; session?: string; until?: string; classRef?: string } | null;
    wrapping?: boolean;
    encrypted?: boolean;
    omitConditionsExpiry?: boolean;
  }> = [
    { name: "saml prefix", style: "saml", classRef: passwordClass, authn: { instant: authnInstant, session: sessionIndex, until: sessionNotOnOrAfter, classRef: passwordClass } },
    { name: "saml2 prefix", style: "saml2", classRef: passwordTransportClass, authn: { instant: authnInstant, session: sessionIndex, until: sessionNotOnOrAfter, classRef: passwordTransportClass } },
    { name: "default assertion namespace", style: "default", classRef: entraMfaClass, authn: { instant: authnInstant, session: sessionIndex, until: sessionNotOnOrAfter, classRef: entraMfaClass } },
    { name: "absent AuthnStatement", style: "saml", classRef: "", authn: null },
    { name: "unsigned wrapping AuthnStatement", style: "saml", classRef: passwordClass, wrapping: true, authn: { instant: authnInstant, session: sessionIndex, until: sessionNotOnOrAfter, classRef: passwordClass } },
    { name: "encrypted assertion", style: "saml", classRef: passwordClass, encrypted: true, authn: { instant: authnInstant, session: sessionIndex, until: sessionNotOnOrAfter, classRef: passwordClass } },
    { name: "missing Conditions NotOnOrAfter", style: "saml", classRef: passwordClass, omitConditionsExpiry: true, authn: { instant: authnInstant, session: sessionIndex, until: sessionNotOnOrAfter, classRef: passwordClass } },
  ];

  for (const fixture of fixtures) {
    const unsigned = buildUnsignedResponse({
      style: fixture.style, issuer, audience, recipient, requestId, nameId: "entra-user",
      authn: fixture.authn, wrapping: fixture.wrapping, omitConditionsExpiry: fixture.omitConditionsExpiry,
      conditionsNotOnOrAfter, subjectNotOnOrAfter,
    });
    const signed = signAssertion(unsigned, keys.privateKey, keys.certPem);
    const rawResponse = fixture.encrypted
      ? await samlify.SamlLib.encryptAssertion(idp, sp, signed)
      : Buffer.from(signed).toString("base64");
    const verified = await verifyWorkspaceSamlAssertion({
      rawResponse,
      sp, idp, encrypted: Boolean(fixture.encrypted),
      requireAssertionSignature: true, requireResponseSignature: false,
      requestId, recipient, audience, member: false,
    });
    if (fixture.authn) {
      assert.deepEqual(verified.authn, expectedAuthn(fixture.classRef), fixture.name);
    } else {
      assert.deepEqual(verified.authn, {
        authnInstant: null, sessionIndex: null, sessionNotOnOrAfter: null, authnContextClassRef: null,
      }, fixture.name);
    }
    assert.deepEqual(
      verified.times,
      expectedTimes(fixture.omitConditionsExpiry ? null : conditionsNotOnOrAfter, subjectNotOnOrAfter),
      fixture.name,
    );
    assert.notEqual(verified.times.assertionIssueInstant, responseIssueInstant, fixture.name);
    if (fixture.wrapping) {
      assert.notEqual(verified.authn.authnInstant, wrappingInstant);
      assert.notEqual(verified.authn.sessionIndex, wrappingSession);
      assert.notEqual(verified.authn.authnContextClassRef, unspecifiedClass);
      assert.notEqual(verified.times.assertionIssueInstant, wrappingInstant);
      assert.notEqual(verified.times.conditionsNotOnOrAfter, wrappingExpiry);
      assert.notEqual(verified.times.subjectNotOnOrAfter, wrappingExpiry);
    }
    const evidence = authenticationEvidence({}, {
      assertionIssueInstant: verified.times.assertionIssueInstant,
      notOnOrAfter: verified.times.conditionsNotOnOrAfter,
      subjectNotOnOrAfter: verified.times.subjectNotOnOrAfter,
      authnInstant: verified.authn.authnInstant,
      authnContextClassRef: verified.authn.authnContextClassRef,
    });
    assert.equal(evidence.issuedAt, assertionIssueInstant, fixture.name);
    assert.equal(
      evidence.expiresAt,
      fixture.omitConditionsExpiry ? subjectNotOnOrAfter : conditionsNotOnOrAfter,
      fixture.name,
    );
    assert.equal(evidence.acr, samlAcrNotApplicable, fixture.name);
  }

  const signedAssertion = extractSamlAuthnStatement(
    `<Assertion xmlns="${assertionNs}" ID="_a" Version="2.0" IssueInstant="${assertionIssueInstant}">${authnStatementXml("default", {
      instant: authnInstant, session: sessionIndex, until: sessionNotOnOrAfter, classRef: passwordClass,
    })}</Assertion>`,
  );
  assert.deepEqual(signedAssertion, expectedAuthn(passwordClass));

  const missingConditions = extractSamlAssertionTimes(
    `<Assertion xmlns="${assertionNs}" ID="_a" Version="2.0" IssueInstant="${assertionIssueInstant}">
      <Subject>
        <SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer">
          <SubjectConfirmationData NotOnOrAfter="${subjectNotOnOrAfter}"/>
        </SubjectConfirmation>
      </Subject>
    </Assertion>`,
  );
  assert.deepEqual(missingConditions, expectedTimes(null, subjectNotOnOrAfter));

  const prefixedTimes = extractSamlAssertionTimes(
    `<saml:Assertion xmlns:saml="${assertionNs}" ID="_a" Version="2.0" IssueInstant="${assertionIssueInstant}">
      <saml:Subject>
        <saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer">
          <saml:SubjectConfirmationData NotOnOrAfter="${subjectNotOnOrAfter}"/>
        </saml:SubjectConfirmation>
      </saml:Subject>
      <saml:Conditions NotOnOrAfter="${conditionsNotOnOrAfter}"/>
    </saml:Assertion>`,
  );
  assert.deepEqual(prefixedTimes, expectedTimes(conditionsNotOnOrAfter, subjectNotOnOrAfter));

  const older = authenticationEvidence({ amr: ["pwd"] }, { notBefore: "2026-01-01T00:00:00Z", notOnOrAfter: "2026-01-01T00:05:00Z" });
  assert.equal(older.authTime, null);
  assert.equal(older.samlContext, null);
  assert.equal(older.issuedAt, null);
  assert.equal(older.expiresAt, "2026-01-01T00:05:00Z");
  assert.equal(older.acr, samlAcrNotApplicable);
  const current = authenticationEvidence(
    { amr: ["pwd"] },
    {
      authnInstant, authnContextClassRef: passwordClass, sessionIndex,
      assertionIssueInstant, notOnOrAfter: conditionsNotOnOrAfter, subjectNotOnOrAfter,
    },
  );
  assert.equal(current.authTime, authnInstant);
  assert.equal(current.samlContext, passwordClass);
  assert.equal(current.issuedAt, assertionIssueInstant);
  assert.equal(current.expiresAt, conditionsNotOnOrAfter);
  assert.equal(current.acr, samlAcrNotApplicable);

  const oidc = authenticationEvidence({ acr: "c1", acrs: ["c1"], iat: 1_700_000_000, exp: 1_700_000_300, auth_time: 1_699_999_900 });
  assert.equal(oidc.acr, "c1");
  assert.equal(oidc.issuedAt, 1_700_000_000);
  assert.equal(oidc.expiresAt, 1_700_000_300);
  assert.equal(oidc.source, "Verified OIDC ID token");

  await db.insert(users).values({ id: `qa-authn-${workspaceId}` });
  await db.insert(workspaces).values({
    id: workspaceId, userId: `qa-authn-${workspaceId}`, name: "Authn QA", slug: workspaceId,
    publicKeyPem: keys.publicKey, certPem: keys.certPem, privateKeyEncrypted: encryptPrivateKey(keys.privateKey),
  });
  await db.insert(samlConfigs).values({
    id: workspaceId, workspaceId, idpMetadataXml: metadataIdp.getMetadata(), signRequests: false,
    wantAssertionsSigned: true, wantMessageSigned: false,
  });

  const diagnosticToken = newBrowserToken();
  await db.insert(samlRequestStates).values({
    id: `test:${await hashToken(diagnosticToken)}`, workspaceId, requestId,
  });
  const diagnosticXml = signAssertion(buildUnsignedResponse({
    style: "saml", issuer, audience, recipient, requestId, nameId: "entra-user",
    authn: { instant: authnInstant, session: sessionIndex, until: sessionNotOnOrAfter, classRef: passwordClass },
    conditionsNotOnOrAfter, subjectNotOnOrAfter,
  }), keys.privateKey, keys.certPem);
  const diagnostic = await samlCallback(new NextRequest(recipient, {
    method: "POST",
    headers: { cookie: `${samlBrowserCookie(workspaceId)}=${diagnosticToken}` },
    body: new URLSearchParams({ SAMLResponse: Buffer.from(diagnosticXml).toString("base64") }),
  }), { params: Promise.resolve({ workspaceId }) });
  assert.equal(diagnostic.status, 303);
  const attemptId = new URL(diagnostic.headers.get("location")!).searchParams.get("attemptId");
  assert(attemptId);
  const [attempt] = await db.select().from(authAttempts).where(eq(authAttempts.id, attemptId));
  const samlMeta = JSON.parse(attempt.samlMetaJson ?? "null");
  const diagnostics = JSON.parse(attempt.diagnosticsJson ?? "null");
  assert.equal(samlMeta.authnContextClassRef, passwordClass);
  assert.equal(samlMeta.authnInstant, authnInstant);
  assert.equal(samlMeta.sessionIndex, sessionIndex);
  assert.equal(samlMeta.sessionNotOnOrAfter, sessionNotOnOrAfter);
  assert.equal(samlMeta.assertionIssueInstant, assertionIssueInstant);
  assert.equal(samlMeta.notOnOrAfter, conditionsNotOnOrAfter);
  assert.equal(samlMeta.subjectNotOnOrAfter, subjectNotOnOrAfter);
  assert.equal(diagnostics.authentication.authTime, authnInstant);
  assert.equal(diagnostics.authentication.samlContext, passwordClass);
  assert.equal(diagnostics.authentication.issuedAt, assertionIssueInstant);
  assert.equal(diagnostics.authentication.expiresAt, conditionsNotOnOrAfter);
  assert.equal(diagnostics.authentication.acr, samlAcrNotApplicable);

  console.log("Verified SAML AuthnStatement extraction, assertion times, inspector evidence mapping, prefixes, wrapping, absence, encryption, and missing Conditions passed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
