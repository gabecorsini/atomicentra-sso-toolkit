#!/usr/bin/env bash
set -euo pipefail

scratch=$(mktemp -d /tmp/atomic-entra-ci.XXXXXX)
trap 'rm -rf -- "$scratch"' EXIT

export TURSO_DATABASE_URL="file:$scratch/toolkit.db"
export AUTH_URL=https://toolkit.example.test
export NEXTAUTH_URL="$AUTH_URL"
unset TURSO_AUTH_TOKEN UPSTASH_REDIS_REST_URL UPSTASH_REDIS_REST_TOKEN
export NEXTAUTH_SECRET="$(openssl rand -hex 32)"
export SP_PRIVATE_KEY_ENC_KEY="$(openssl rand -hex 32)"
export OIDC_SECRET_KEY="$(openssl rand -hex 32)"

echo 'Checking Drizzle schema against the migration snapshots'
cp -R db/migrations "$scratch/migrations"
schema="$PWD/db/schema.ts"
drizzle="$PWD/node_modules/.bin/drizzle-kit"
# Drizzle Kit expects the output directory to be relative to its working directory.
if ! output=$(cd "$scratch" && "$drizzle" generate \
  --dialect=turso --schema="$schema" --out=./migrations </dev/null 2>&1); then
  printf '%s\n' "$output" >&2
  exit 1
fi
printf '%s\n' "$output"
# Drizzle Kit can report generation errors with a successful exit code.
if ! diff -qr db/migrations "$scratch/migrations" ||
  [[ "$output" != *"No schema changes, nothing to migrate"* ]]; then
  echo 'Could not verify migrations. For an intentional schema change, run npm run db:generate and review the generated migration.' >&2
  exit 1
fi

npm run db:migrate
node scripts/qa-deployment-readiness.mjs
node scripts/qa-journal-reconciliation.mjs
npm run build
npm run qa:instrumentation
./node_modules/.bin/esbuild scripts/qa-workspace-sso.ts \
  --bundle --platform=node --packages=external --outfile=.next/qa-workspace-sso.cjs
node .next/qa-workspace-sso.cjs
./node_modules/.bin/esbuild scripts/qa-saml-authn-statement.ts \
  --bundle --platform=node --packages=external --outfile=.next/qa-saml-authn-statement.cjs
node .next/qa-saml-authn-statement.cjs
./node_modules/.bin/esbuild scripts/qa-browser-decode.ts \
  --bundle --platform=node --packages=external --outfile=.next/qa-browser-decode.cjs
node .next/qa-browser-decode.cjs
./node_modules/.bin/esbuild scripts/qa-laboratory.ts \
  --bundle --platform=node --packages=external --outfile=.next/qa-laboratory.cjs
node .next/qa-laboratory.cjs
./node_modules/.bin/esbuild scripts/qa-review-operations.ts \
  --bundle --platform=node --packages=external --outfile=.next/qa-review-operations.cjs
node .next/qa-review-operations.cjs
./node_modules/.bin/esbuild scripts/qa-wrapping-key-restore.ts \
  --bundle --platform=node --packages=external --outfile=.next/qa-wrapping-key-restore.cjs
node .next/qa-wrapping-key-restore.cjs
