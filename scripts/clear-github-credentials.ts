import { clearLegacyGithubCredentials } from "@/lib/github-account-cleanup";

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1 || !["--dry-run", "--apply"].includes(args[0]) || !process.env.TURSO_DATABASE_URL) {
    throw new Error("Set an explicit TURSO_DATABASE_URL and pass --dry-run or --apply");
  }
  const apply = args[0] === "--apply";
  const affected = await clearLegacyGithubCredentials(apply);
  console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", affected }));
}

main().catch(() => {
  console.error("GitHub credential cleanup could not complete. Check the database configuration and invocation.");
  process.exitCode = 1;
});
