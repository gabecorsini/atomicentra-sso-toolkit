import assert from "node:assert/strict";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { db } from "@/db";
import { accounts, users, workspaces } from "@/db/schema";
import { GET as cleanup } from "@/app/api/cron/workspace-cleanup/route";
import { clearLegacyGithubCredentials } from "@/lib/github-account-cleanup";
import { distributedLimitDecision } from "@/lib/ratelimit";

async function main() {
  assert.match(process.env.TURSO_DATABASE_URL ?? "", /^file:\/tmp\/atomic-entra-ci\.[^/]+\/toolkit\.db$/,
    "Run this fixture through npm test with a disposable database");

  const allow = { status: "fulfilled", value: { success: true } } as const;
  const deny = { status: "fulfilled", value: { success: false } } as const;
  const timeout = { status: "fulfilled", value: { success: true, reason: "timeout" } } as const;
  const outage = { status: "rejected", reason: new Error("offline") } as const;
  assert.deepEqual(distributedLimitDecision(allow, allow), { allowed: true });
  for (const unavailable of [timeout, outage]) {
    assert.deepEqual(distributedLimitDecision(unavailable, deny), { allowed: false, reason: "Workspace rate limit exceeded" });
    assert.deepEqual(distributedLimitDecision(deny, unavailable), { allowed: false, reason: "IP rate limit exceeded" });
    assert.equal(distributedLimitDecision(unavailable, allow), null);
    assert.equal(distributedLimitDecision(allow, unavailable), null);
  }
  assert.equal(distributedLimitDecision(timeout, outage), null);
  assert.equal(distributedLimitDecision(outage, timeout), null);

  const userId = crypto.randomUUID();
  const mailbox = "review-fixture@example.test";
  await db.insert(users).values({ id: userId, email: mailbox });
  await db.insert(accounts).values([
    { userId, provider: "github", providerAccountId: "review-test", type: "oauth", access_token: "synthetic" },
    { userId, provider: "other", providerAccountId: "review-test", type: "oauth", access_token: "other" },
  ]);
  const adapter = DrizzleAdapter(db, { accountsTable: accounts, usersTable: users });
  const link = { provider: "github", providerAccountId: "review-test" };
  assert.equal((await adapter.getUserByAccount!(link))?.id, userId);
  assert.equal(await clearLegacyGithubCredentials(false), 1);
  assert.equal(await clearLegacyGithubCredentials(true), 1);
  assert.equal(await clearLegacyGithubCredentials(true), 0);
  assert.equal((await adapter.getUserByAccount!(link))?.id, userId);
  assert.equal((await db.select().from(accounts).where(eq(accounts.provider, "other")))[0].access_token, "other");

  const now = Date.now();
  const day = 86400000;
  for (const [slug, age, warned] of [["too-recent", 29, false], ["warning", 31, false], ["already-warned", 32, true], ["expired", 46, false]] as const) {
    await db.insert(workspaces).values({
      id: crypto.randomUUID(), userId, name: slug, slug, publicKeyPem: "synthetic", privateKeyEncrypted: "synthetic",
      createdAt: new Date(now - age * day), warningEmailSentAt: warned ? new Date(now - day) : null,
    });
  }
  process.env.CRON_SECRET = crypto.randomUUID();
  process.env.RESEND_API_KEY = "fixture-api-key";
  const originalFetch = globalThis.fetch;
  const originalWarn = console.warn;
  const warnings: unknown[] = [];
  let responseMode: "rejected" | "throws" | "accepted" = "rejected";
  let submissions = 0;
  console.warn = (...args) => warnings.push(args);
  globalThis.fetch = async (input) => {
    assert.equal(String(input), "https://api.resend.com/emails");
    submissions++;
    if (responseMode === "throws") throw new Error(mailbox);
    if (responseMode === "rejected") return Response.json({ name: "validation_error", message: mailbox }, { status: 422 });
    return Response.json({ id: "accepted-fixture" });
  };
  async function runCleanup() {
    const request = new NextRequest("https://toolkit.example.test/api/cron/workspace-cleanup", {
      headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    return (await cleanup(request)).json();
  }
  async function warningTime() {
    const [row] = await db.select().from(workspaces).where(eq(workspaces.slug, "warning"));
    return row.warningEmailSentAt;
  }
  try {
    const first = await runCleanup();
    assert.equal(first.warned, 0);
    assert.equal(first.deleted, 1);
    assert.equal(await warningTime(), null);
    responseMode = "throws";
    assert.equal((await runCleanup()).warned, 0);
    assert.equal(await warningTime(), null);
    responseMode = "accepted";
    assert.equal((await runCleanup()).warned, 1);
    assert(await warningTime());
    assert.equal((await runCleanup()).warned, 0);
    assert.equal(submissions, 3);
    const warningText = JSON.stringify(warnings);
    assert(!warningText.includes(mailbox));
    assert(!warningText.includes(process.env.RESEND_API_KEY));
    assert(!warningText.includes("validation_error"));
    assert(warningText.includes("WarningEmailSubmissionError"));
  } finally {
    globalThis.fetch = originalFetch;
    console.warn = originalWarn;
    await db.delete(users).where(eq(users.id, userId));
  }
  console.log("Review operation checks passed: account linking, cleanup dry run and retries, and distributed limiter decisions.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
