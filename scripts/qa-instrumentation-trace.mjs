import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

const project = process.cwd();
const entry = resolve(project, ".next/server/instrumentation.js");
const { files } = JSON.parse(await readFile(`${entry}.nft.json`, "utf8"));
const bundle = await mkdtemp(join(tmpdir(), "atomic-instrumentation-"));

try {
  // Recreate the traced function without the checkout's full node_modules tree.
  for (const source of [entry, ...files.map((file) => resolve(dirname(entry), file))]) {
    const path = relative(project, source);
    assert(!isAbsolute(path) && path !== ".." && !path.startsWith(`..${sep}`), "Trace escaped the project directory");
    const destination = join(bundle, path);
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(source, destination);
  }

  const env = { ...process.env, NEXT_RUNTIME: "nodejs" };
  delete env.NODE_PATH;
  delete env.NODE_OPTIONS;
  const validResponse = `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" ID="_startup-test" Version="2.0" IssueInstant="2026-01-01T00:00:00Z">
    <samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>
  </samlp:Response>`;
  const run = `
    const assert = require("node:assert/strict");
    const localRequire = require("node:module").createRequire(process.argv[1]);
    async function check() {
      const errors = [];
      const originalError = console.error;
      console.error = (...args) => errors.push(args.map(String).join(" "));
      try {
        await localRequire(process.argv[1]).register();
      } finally {
        console.error = originalError;
      }
      assert.deepEqual(errors, [], "SAML validator logged an error during normal startup");

      const { SamlLib } = localRequire("samlify");
      await SamlLib.isValidXml(process.argv[2]);
      await assert.rejects(SamlLib.isValidXml("<samlp:Response><bad></samlp:Response>"));
    }
    check().catch(error => { console.error(error); process.exitCode = 1; });
  `;
  const result = spawnSync(process.execPath, [
    "-e",
    run,
    join(bundle, relative(project, entry)),
    validResponse,
  ], { cwd: bundle, env, encoding: "utf8", timeout: 15_000 });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr || "Instrumentation checks failed using only traced files");
  console.log("Packaged SAML instrumentation started without validation errors and rejected malformed XML.");
} finally {
  await rm(bundle, { recursive: true, force: true });
}
