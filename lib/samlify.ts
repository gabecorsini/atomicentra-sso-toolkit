import * as samlify from "samlify";
import * as validator from "@authenio/samlify-node-xmllint";

const startupResponse = `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" ID="_validator-startup" Version="2.0" IssueInstant="2026-01-01T00:00:00Z">
  <samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>
</samlp:Response>`;

let initialization: Promise<void> | undefined;

async function initialize() {
  if (typeof validator.validate !== "function") {
    throw new Error("SAML validator is missing its validate function");
  }

  try {
    await validator.validate(startupResponse);
  } catch (cause) {
    throw new Error("SAML startup self-test could not validate a known-good response", { cause });
  }

  samlify.setSchemaValidator(validator);
}

export function initSamlify(): Promise<void> {
  return initialization ??= initialize();
}
