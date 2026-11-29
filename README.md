# Jacked

Jacked is a mobile-first strength training journal built with React, Radix Primitives, Supabase and Cloudflare Workers static assets. The installed app can record a workout offline after its first online visit. The sign-in screen also offers a disposable local demo with sample routines and history.

**Production** is hosted at [jacked.ebiewener.workers.dev](https://jacked.ebiewener.workers.dev). On each push to `main`, the [deployment workflow](.github/workflows/deploy.yml) runs `pnpm check`, builds the app, and publishes `dist/` with the Cloudflare CLI. GitHub Actions stores the account ID in the repository variable `CLOUDFLARE_ACCOUNT_ID` and the deployment credential in the secret `CLOUDFLARE_API_TOKEN`.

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

The tracked `.env.production` contains the browser publishable key and API URL. The database migration creates owner-scoped tables, the private image bucket, and the transactional journal API. Apply outstanding migrations to the intended project with the pinned CLI.

```sh
pnpm exec supabase login
pnpm exec supabase link --project-ref dxrhdbgltwzdpzfugkxw
pnpm exec supabase db push --remote --dry-run
pnpm exec supabase db push --remote
```

In Google Auth Platform, create a Web application OAuth client. Set the authorized JavaScript origin to `https://jacked.ebiewener.workers.dev` and the authorized redirect URI to `https://dxrhdbgltwzdpzfugkxw.supabase.co/auth/v1/callback`. Enable Google in Supabase Auth and store the client ID and secret there. The Supabase Site URL is the Cloudflare origin. A Google consent screen in testing requires the signing-in account to be a test user. [Supabase Google sign-in guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)

For a manual deployment from a local checkout, run

```sh
pnpm check
pnpm deploy
```

The deploy script builds the installable app and uploads `dist/` through the `cf` CLI using [cloudflare.config.ts](cloudflare.config.ts). When using a different Supabase project, override both browser variables for that build.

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
