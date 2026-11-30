# Database backups and recovery

GitHub Actions reads the hosted Jacked database and private exercise images directly from Supabase. A GitHub-hosted runner encrypts the backup and uploads it to the private R2 bucket `jacked-database-backups`. Use this workflow where GitHub-hosted processing and R2 storage are approved for the data. Device-only journal edits still awaiting sync are outside the backup.

## GitHub setup

Restrict the `production-backup` and `production-database` environments to `main`. Use reviewed migration SQL and keep the credentials in the environment that needs them.

| Location                     | Name                     | Value                                                                                                                                                                 |
| ---------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `production-backup` secret   | `BACKUP_DB_URL`          | PostgreSQL URI for a dedicated read-only login on the Jacked `postgres` database. Use the direct host or session pooler on port 5432 and URL-encode the password.     |
| `production-backup` variable | `BACKUP_DB_CA_CERT`      | Optional PEM certificate from the Supabase dashboard for endpoints that require the project CA. The default is the PostgreSQL client’s system trust store.            |
| `production-backup` secret   | `SUPABASE_STORAGE_TOKEN` | A Jacked-scoped Supabase management access token for the CLI to download private Storage objects. The pinned CLI lists the scopes under `supabase storage cp --help`. |
| `production-backup` secret   | `R2_BACKUP_TOKEN`        | A Cloudflare API token that can read the bucket lock configuration and write and read objects in the backup bucket. The `cf` CLI consumes the token value.            |
| `production-backup` secret   | `BACKUP_ENCRYPTION_KEY`  | A high-entropy GPG passphrase of at least 32 characters. Keep a recovery copy in a password manager. Historical snapshots require the key used to create them.        |
| `production-database` secret | `SUPABASE_ACCESS_TOKEN`  | A Jacked-scoped Supabase management access token for querying migration history and running `supabase db push`. See the permissions under `supabase db push --help`.  |
| Repository variable          | `CLOUDFLARE_ACCOUNT_ID`  | Account containing the Worker and R2 bucket.                                                                                                                          |
| Repository secret            | `CLOUDFLARE_API_TOKEN`   | Existing Worker deployment credential.                                                                                                                                |

The database client verifies the server certificate and hostname for every production connection. The URI supports `sslmode`, `sslrootcert`, `connect_timeout`, `application_name`, and a URL-encoded password. If the endpoint uses a private CA, set `BACKUP_DB_CA_CERT` to its public CA certificate. The runner writes the password to a temporary mode-0600 PostgreSQL password file. Only the database client containers receive the read-only mount. The archive contains the named SQL files and encrypted exercise images. [PostgreSQL password files](https://www.postgresql.org/docs/17/libpq-pgpass.html)

The backup login needs catalog access and read access to all dumped rows across owners, including Auth, Storage, sequences, and migration history. Tables with row-level security require a login that can read across those policies. The dump runs as that login throughout. Keep database write grants and membership in the `postgres` role out of the backup credential. The separate migration job receives the write credential only after a verified backup.

The pinned `cf` CLI uploads through Cloudflare's REST API. Its write permission is account-wide for R2. Scope the token to the Jacked Cloudflare account and keep it in `production-backup`. Cloudflare's bucket-specific **Object Read & Write** tokens are for the S3-compatible API. [Cloudflare R2 token permissions](https://developers.cloudflare.com/r2/api/tokens/)

The backup checks for a bucket-wide R2 lock of at least 30 days. The bucket's lifecycle rule expires objects under `snapshots/` after 31 days. Each snapshot includes its own encrypted image objects so its recovery window is independent of earlier snapshots. [Cloudflare bucket locks](https://developers.cloudflare.com/r2/buckets/bucket-locks/)

## Run a backup

GitHub schedules a backup every day at 3:17 a.m. Pacific once the workflow is on `main` and the backup credentials are set. Scheduled runs only back up and verify recovery, even when migrations are pending. The backup can run while your devices are offline. GitHub can delay scheduled jobs and disables schedules in public repositories after 60 days without repository activity. The Actions run history records the most recent successful backup. [GitHub scheduling](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)

In **Actions → Deploy to Cloudflare → Run workflow**, select `main` and leave `backup_only` checked. The equivalent command is

```sh
gh workflow run deploy.yml --ref main -f backup_only=true
```

The runner downloads its uploads, checks their SHA-256 digests, decrypts the database, restores it into an isolated PostgreSQL 17 container, and checks migration history, journal ownership, and image metadata and bytes. The last object written is the encrypted manifest. The successful backup step prints its R2 key and SHA-256 digest. Keep both with the run record. Partial uploads without a verified manifest are incomplete backups.

On a push to `main`, pending migrations require a successful backup from the same run, attempt, and commit. The migration job rechecks the pending versions against the backup job's output, applies them to Jacked, and verifies the resulting history. With no pending SQL, the workflow can proceed directly to Worker deployment. If a migration fails or history changes, inspect the applied history and start a **new run** or **re-run all jobs** so the current database gets a fresh backup.

## Recover a snapshot

Use an approved recovery machine with encrypted scratch storage and a new, empty Supabase destination matching the source PostgreSQL, Auth, and Storage versions. Keep the plaintext files outside Git and public artifacts. Prepare the destination's Auth providers, project secrets, and role passwords separately. Treat an in-place production repair as a reviewed migration through the protected workflow. [Supabase CLI backup and restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)

1. Find the successful backup step in the Actions run. Set `MANIFEST_KEY` and `MANIFEST_SHA256` to its printed values. Authenticate the project-pinned `cf` CLI for read access to R2. Start in an empty private directory. The following Bash commands use `cf`, `gpg`, `jq`, and `sha256sum`. GPG prompts for the backup passphrase.

   ```bash
   set -euo pipefail
   umask 077
   bucket=jacked-database-backups
   cf r2 objects get "$MANIFEST_KEY" --bucket-name "$bucket" > manifest.gpg
   printf '%s  manifest.gpg\n' "$MANIFEST_SHA256" | sha256sum --check --status
   gpg --output manifest.json --decrypt manifest.gpg
   jq -e '.project == "dxrhdbgltwzdpzfugkxw" and (.parts | length > 0)' manifest.json >/dev/null
   ```

2. Assemble the encrypted database in manifest order. A failed download, checksum, or decryption stops recovery.

   ```bash
   jq -r '.parts[] | [.key, .sha256] | @tsv' manifest.json > parts.tsv
   : > database.gpg
   while IFS=$'\t' read -r key sha; do
     cf r2 objects get "$key" --bucket-name "$bucket" > part
     printf '%s  part\n' "$sha" | sha256sum --check --status
     cat part >> database.gpg
   done < parts.tsv
   gpg --output database.tar.gz --decrypt database.gpg
   tar -xzf database.tar.gz roles.sql schema.sql history-schema.sql policies.sql data.sql history-data.sql
   ```

3. Load `roles.sql`, `schema.sql`, `history-schema.sql`, and `policies.sql`, in that order, into the empty recovery database with `psql -X --set ON_ERROR_STOP=1`. Then import each of `data.sql` and `history-data.sql` in a transaction with `SET LOCAL session_replication_role = replica`, using the destination's privileged restore login. The workflow uses the same sequence in [the restore function](scripts/backup/backup.py). Run [the journal checks](scripts/backup/verify.sql) inside `BEGIN` and `ROLLBACK`, and compare the ordered versions in `supabase_migrations.schema_migrations` with `.migrations` in the manifest.

4. Recover the image bytes. Each file below is named for its Storage object UUID. The manifest maps that UUID to the original bucket, object name, and content metadata.

   ```bash
   mkdir images
   jq -r '.images[] | [.id, .key, .sha256] | @tsv' manifest.json > images.tsv
   while IFS=$'\t' read -r id key sha; do
     cf r2 objects get "$key" --bucket-name "$bucket" > image.gpg
     gpg --output "images/$id" --decrypt image.gpg
     printf '%s  images/%s\n' "$sha" "$id" | sha256sum --check --status
   done < images.tsv
   ```

5. Use the destination Storage API to upload or replace the object at each original bucket and name, preserving its content type from the restored Storage metadata. Download each object from the destination and compare its SHA-256 digest with the manifest. Exercise sign-in, owner-scoped journal reads, workout history, and private image access on the recovery destination before directing clients to it. Dispose of the temporary plaintext under the recovery machine's data-handling policy.

## Rehearse locally

Run `pnpm exec python3 scripts/backup/test_workflow.py` with Docker running and ports 55490–55492 free. This is the same fixture used by the pull-request workflow. It creates a throwaway database with private test images, withholds the latest migration, runs the production database reader with a dedicated read-only login, restore-tests its backup, checks that a stale receipt and a changed plan both stop migration, then applies the migration and checks the fixture data.

With a disposable, migrated local Supabase stack running, use `pnpm exec python3 scripts/backup/backup.py rehearse --workdir /path/to/local/project`. Rehearsal reads that stack, uses a temporary filesystem in place of R2 and a throwaway encryption key, restores into a separate container, then removes the scratch data. Use a retained, recoverable backup before making changes to a local database that contains irreplaceable data.
