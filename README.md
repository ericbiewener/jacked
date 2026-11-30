# Jacked

Jacked is a mobile-first strength training journal built with React, Radix Primitives, Supabase and Cloudflare Workers static assets. The installed app can record a workout offline after its first online visit. The sign-in screen also offers a disposable local demo with sample routines and history.

**Production** is hosted at [jacked.ebiewener.workers.dev](https://jacked.ebiewener.workers.dev). GitHub Actions schedules a restore-tested R2 backup every day at 3:17 a.m. Pacific. On each push to `main`, it checks and builds the app. When database migrations are pending, it first creates an encrypted R2 backup and tests recovery, then applies the migrations. A successful workflow publishes `dist/` with the Cloudflare CLI. See the [deployment workflow](.github/workflows/deploy.yml).

## Development

Use the Node version in `.nvmrc` and the pnpm version in `package.json`.

```sh
fnm use
pnpm install
pnpm exec supabase start
pnpm dev
```

For a local backend, put `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.development.local`. Use the local API URL and publishable key from `pnpm exec supabase status`. The demo works without a backend. Docker runs the local database, auth, storage and Data API. The local Auth configuration supports a Google client through the environment variables in [config.jsonc](supabase/config.jsonc). Enable its Google provider to exercise local OAuth.

## Production setup

The Supabase project also serves [Felt](https://github.com/ericbiewener/felt). Felt uses the same Google provider, its own allowed redirect origin, and separate mood entries protected by owner and Google-session policies. This repository owns the shared database migration history and backups.

The tracked `.env.production` contains the browser publishable key and API URL. The database migrations create owner-scoped tables, the private image bucket, and the transactional journal API. Submit production changes as reviewed SQL in `supabase/migrations/`. GitHub Actions applies them after verifying the backup. For environment setup, a manual backup, and recovery, see [Database backups](DATABASE-BACKUPS.md).

In Google Auth Platform, create a Web application OAuth client. Set the authorized JavaScript origin to `https://jacked.ebiewener.workers.dev` and the authorized redirect URI to `https://dxrhdbgltwzdpzfugkxw.supabase.co/auth/v1/callback`. Enable Google in Supabase Auth and store the client ID and secret there. The Supabase Site URL is the Cloudflare origin. A Google consent screen in testing requires the signing-in account to be a test user. [Supabase Google sign-in guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)

For a manual production deployment, run **Deploy to Cloudflare** on `main` with `backup_only` cleared. The workflow checks migration history and deploys the installable app through the `cf` CLI using [cloudflare.config.ts](cloudflare.config.ts). When using a different Supabase project, override both browser variables for that build.

### Shared Fuel backend

The Fuel nutrition diary uses this project's Google Auth provider and the separate `fuel` Postgres schema. Expose `fuel` alongside `public` and `graphql_public` in the Data API, and add `https://fuel.ebiewener.workers.dev` to Auth's redirect allowlist. Jacked keeps its own Site URL. Fuel's migrations and database backups run through this repository's protected workflow.

## Persistence

- IndexedDB keeps an acknowledged server snapshot, local edits and device-only workout state under each account ID. A small synchronous receipt protects a set tapped immediately before reload. The receipt is cleared after the IndexedDB transaction commits.
- Sync compares the base, local and remote records field by field. A revision-checked RPC applies changes in foreign-key order under a per-owner lock. Concurrent edits to one field and edits concurrent with set deletion open a choice in Settings. Stable occurrence IDs and deterministic set IDs make retries idempotent.
- Workout intervals use absolute timestamps. The database view and the live clock take their union. Repeated exercises retain their own order and set numbers. Completed sets store canonical kilograms and their original tracking type and completion time.
- The service worker precaches the app shell, fonts and icons. Downloaded private exercise images are cached by owner. Drafts, hidden exercise cards, navigation and rest deadlines remain local.

## Verification

```sh
pnpm check
pnpm build
pnpm test:e2e
```

Vitest covers history lookup, defaults, repeated exercises, timing intervals, units, idempotency and conflict resolution. Playwright uses installed Chrome with a mobile viewport. For the full Data API and two-device suite, start the local Supabase stack, configure `.env.development.local`, and run `pnpm test:integration`. This test uses temporary accounts on loopback Supabase. Run `pnpm build` to replace the local integration build with the production build.

Regenerate the typed Data API contract from the migrated local database with `pnpm db:types`. Android verification results and outstanding hardware checks are in [Android testing](ANDROID.md).
