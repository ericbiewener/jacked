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

## Android app

The Capacitor app bundles the journal for offline use and shows a live rest countdown in the Android notification shade. On Android 16 and later, Jacked also requests a status-bar countdown during rests. Enable **Settings → Workout notifications** in Jacked, then complete a set with rest enabled. The status-bar timer follows the phone’s Live Updates setting for Jacked.

For an on-time chime with the screen locked, open **Settings → Rest timer sound** in Jacked and allow **Alarms & reminders** if prompted. The chime uses the phone’s alarm volume and works with workout notifications turned off. If alarm access is off, Android can delay background chimes.

Turn on **Settings → PT reminder** and choose a local time to get a daily list of unfinished PT exercises. A set logged in PT or a workout counts toward today’s list. Jacked skips days with nothing left. Tap the notification to open PT.

Reminders use the schedule and sets saved on this device. Android can deliver them offline with Jacked closed. Allow **Alarms & reminders** for on-time delivery. In a browser, Jacked needs to be running at the chosen time.

To build and install the debug APK on a connected device, use JDK 21 or newer and the Android SDK with platform 37.0 and build tools 36.0.0.

```sh
pnpm install
pnpm android:build
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

With the phone’s FTP server running, use `pnpm android:upload` to build the debug APK and upload it to the phone’s FTP root as `Jacked-<version>.apk`. The script uses Python 3, connects anonymously to `192.168.0.138:2221`, and verifies the uploaded file with SHA-256. Set `APK_FTP_HOST` or `APK_FTP_PORT` if the address changes.

Set `ANDROID_HOME` to the SDK directory for command-line builds. For Android Studio, run `pnpm android:sync` followed by `pnpm exec cap open android`. Sync again after web changes to refresh the bundled assets.

Google sign-in opens in a browser tab and returns to the app using PKCE. Production Supabase Auth allows `dev.ebiewener.jacked://auth/callback`. For another Supabase project, add that exact URL under **Authentication → URL Configuration → Redirect URLs**. The local demo works offline on first launch. [Supabase mobile deep linking](https://supabase.com/docs/guides/auth/native-mobile-deep-linking)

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
