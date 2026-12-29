# Contributing

Thanks for helping improve the AtomicEntra SSO Toolkit. This document covers
local setup, the branch model, and how contributions are reviewed.

The canonical repository is
https://github.com/gabecorsini/atomicentra-sso-toolkit.

By participating, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development setup

Use Node.js 20.9 or newer.

1. Fork the repository and clone your fork.
2. Copy `.env.example` to `.env.local` and fill in values for the services you
   need. Local verification uses a disposable SQLite database and generated
   secrets; hosted Turso, Upstash, GitHub OAuth, and Resend credentials are
   required only when you run the full app against those services.
3. Install dependencies:

   ```bash
   npm ci
   ```

4. Apply the schema to your local or development database:

   ```bash
   npm run db:push
   ```

   For a database already managed with the checked-in migration history, use
   `npm run db:migrate` instead.

5. Start the development server:

   ```bash
   npm run dev
   ```

## Checks

Before opening a pull request, run:

```bash
npm run lint
npm run typecheck
npm test
```

`npm test` checks Drizzle migrations against the schema snapshots, applies
those migrations to disposable SQLite, builds the app, and runs the packaged
instrumentation and workspace SSO tests. It does not need Turso or Entra
credentials.

GitHub also runs dependency audit and a gitleaks secret scan on pull requests
into `staging` and `main`.

## Branch model

- Open feature and fix pull requests against **`staging`**.
- Do not open feature pull requests against `main`.
- After a change lands on `staging`, it is verified on the staging preview
  before a separate promotion pull request from `staging` to `main`.

Keep each pull request focused. Describe the user-visible change, how you
tested it, and any migration or configuration impact.

## Developer Certificate of Origin

This project does **not** require a Developer Certificate of Origin (DCO)
sign-off. A normal commit is enough.

## Contributor credit

Merged contributions are credited in the pull request history. When a change
ships in a tagged release, notable contributors are also named in
[CHANGELOG.md](CHANGELOG.md) and, where practical, in the README.

## Security reports

Do not file public issues for vulnerabilities. Follow [SECURITY.md](SECURITY.md)
and use GitHub private vulnerability reporting.

## License

By submitting a contribution, you agree that it is licensed under the
[Apache License 2.0](LICENSE).
