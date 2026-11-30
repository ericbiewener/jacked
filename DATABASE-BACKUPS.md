# Database backups and recovery

GitHub Actions reads the hosted Jacked database and private exercise images directly from Supabase. A GitHub-hosted runner encrypts the backup and uploads it to the private R2 bucket `jacked-database-backups`. Use this workflow where GitHub-hosted processing and R2 storage are approved for the data. Device-only journal edits still awaiting sync are outside the backup.

## GitHub setup

Restrict the `production-backup` and `production-database` environments to `main`. Use reviewed migration SQL and keep the credentials in the environment that needs them.

| Location                     | Name                     | Value                                                                                                                                                                                  |
| ---------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `production-backup` secret   | `BACKUP_DB_URL`          | PostgreSQL URI for a dedicated read-only login on the Jacked `postgres` database. Use the direct host or session pooler on port 5432 and URL-encode the password.                      |
| `production-backup` variable | `BACKUP_DB_CA_CERT`      | Optional PEM trust override. The default is the bundled Supabase production root certificate.                                                                                          |
| `production-backup` secret   | `SUPABASE_STORAGE_TOKEN` | A Jacked-scoped Supabase management access token for the CLI to download private Storage objects. Set **API keys**, **API key secrets**, and **Production branches** to **Read only**. |
| `production-backup` secret   | `R2_ACCESS_KEY_ID`       | S3 Access Key ID for **Object Read & Write** on the `jacked-database-backups` bucket only.                                                                                             |
| `production-backup` secret   | `R2_SECRET_ACCESS_KEY`   | Secret Access Key from the same R2 credential.                                                                                                                                         |
| `production-backup` secret   | `R2_LOCK_READ_TOKEN`     | Cloudflare token with **Workers R2 Storage Metadata Read** on the Jacked account. The lock check is the only step that receives it.                                                    |
| `production-backup` secret   | `BACKUP_ENCRYPTION_KEY`  | A high-entropy GPG passphrase of at least 32 characters. Keep a recovery copy in a password manager. Historical snapshots require the key used to create them.                         |
| `production-database` secret | `SUPABASE_ACCESS_TOKEN`  | A Jacked-scoped Supabase management access token for querying migration history and running `supabase db push`. See the permissions under `supabase db push --help`.                   |
| Repository variable          | `CLOUDFLARE_ACCOUNT_ID`  | Account containing the Worker and R2 bucket.                                                                                                                                           |
| Repository secret            | `CLOUDFLARE_API_TOKEN`   | Existing Worker deployment credential.                                                                                                                                                 |

The database client verifies the server certificate and hostname for every production connection. The URI supports `sslmode`, `sslrootcert`, `connect_timeout`, `application_name`, and a URL-encoded password. By default it trusts the [public production CA distributed by Supabase](https://supabase-downloads.s3-ap-southeast-1.amazonaws.com/prod/ssl/prod-ca-2021.crt). Set `BACKUP_DB_CA_CERT` for a different trusted CA, or explicitly select `sslrootcert=system` to use the system trust store. The runner writes the password to a temporary mode-0600 PostgreSQL password file. Only the database client containers receive the read-only mount. The archive contains the named SQL files and encrypted exercise images. [PostgreSQL password files](https://www.postgresql.org/docs/17/libpq-pgpass.html)

The backup login needs catalog access and read access to all dumped rows across owners, including Auth, Storage, sequences, and migration history. Tables with row-level security require a login that can read across those policies. The permanent login reads directly. A temporary Supabase login can assume the built-in database reader for the first backup. Keep database write grants and membership in the `postgres` role out of the backup credential. The separate migration job receives the write credential only after a verified backup.

### Set up the backup database login

1. Generate and save a new password named `Jacked backup database login` in your password manager. Choosing 40 random letters and digits lets you paste the password into the URL without escaping characters. Keep the backup encryption passphrase in its own entry.
2. Review the pending migrations and complete the other backup secrets first. Just before the first deployment, run `python3 scripts/backup/first_backup.py` from the checkout with Docker running. Enter a personal access token restricted to Jacked with **Database** set to **Read and write**, and **Projects (account-wide)**, **Connection pooling**, and **Production branches** set to **Read only**. The helper requests a temporary read-only database login, tests its permissions, then saves the temporary URL in `production-backup` and the migration token in `production-database`. Start the deployment while that login is valid. The workflow verifies the backup before it applies [the migration that creates the permanent reader](supabase/migrations/202611300001_backup_reader.sql). [Supabase temporary CLI login](https://supabase.com/docs/reference/api/v1-create-login-role)
3. After the migration succeeds, run the command below from the repository root in your terminal. At the first password prompt, enter the existing Jacked project database password. At the two prompts for `jacked_backup`, enter the new password from step 1. Docker supplies the PostgreSQL client. [PostgreSQL password prompt](https://www.postgresql.org/docs/17/app-psql.html)

   ```sh
   docker run --rm -it --mount "type=bind,src=$PWD/scripts/backup/supabase-prod-ca-2021.crt,dst=/run/supabase-root.crt,readonly" \
     --entrypoint psql public.ecr.aws/supabase/postgres@sha256:0b64586fb84124b9070525a6528616594a1aa84a75d84cd4c3d43acc8de3ba92 \
     'postgresql://postgres.dxrhdbgltwzdpzfugkxw@aws-2-us-east-1.pooler.supabase.com:5432/postgres?sslmode=verify-full&sslrootcert=/run/supabase-root.crt' \
     -W -c '\password jacked_backup'
   ```

4. In GitHub, open **Settings → Environments → production-backup** and update `BACKUP_DB_URL`. Paste the full URL below, replacing `YOUR_BACKUP_LOGIN_PASSWORD` with the new password. Run a manual backup on `main` with `backup_only` checked to verify the permanent credential.

   ```text
   postgresql://jacked_backup.dxrhdbgltwzdpzfugkxw:YOUR_BACKUP_LOGIN_PASSWORD@aws-2-us-east-1.pooler.supabase.com:5432/postgres
   ```

### R2 storage

Use an R2 **Object Read & Write** credential scoped to **jacked-database-backups**. The AWS CLI sends the encrypted objects to Cloudflare’s S3-compatible endpoint. The workflow uses the pinned `cf` CLI and its separate metadata reader to check the retention rule. [Cloudflare R2 token permissions](https://developers.cloudflare.com/r2/api/tokens/)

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

Use an approved recovery machine with encrypted scratch storage and a new, empty Supabase destination matching the source PostgreSQL, Auth, and Storage versions. The restore test uses the Auth and Storage versions reported by the source and records them in the encrypted manifest under `service_versions`. Keep the plaintext files outside Git and public artifacts. Prepare the destination's Auth providers, project secrets, and role passwords separately. Treat an in-place production repair as a reviewed migration through the protected workflow. [Supabase CLI backup and restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)

1. Find the successful backup step in the Actions run. Set `MANIFEST_KEY` and `MANIFEST_SHA256` to its printed values. Configure an AWS CLI profile named `jacked-recovery` with an R2 **Object Read only** key scoped to the backup bucket, and set `CLOUDFLARE_ACCOUNT_ID` to the Jacked account ID. Start in an empty private directory. The following Bash commands use `aws`, `gpg`, `jq`, and `sha256sum`. GPG prompts for the backup passphrase.

   ```bash
   set -euo pipefail
   umask 077
   bucket=jacked-database-backups
   get_backup() {
     aws s3api get-object --profile jacked-recovery --region auto \
       --endpoint-url "https://${CLOUDFLARE_ACCOUNT_ID}.r2.cloudflarestorage.com" \
       --bucket "$bucket" --key "$1" "$2" >/dev/null
   }
   get_backup "$MANIFEST_KEY" manifest.gpg
   printf '%s  manifest.gpg\n' "$MANIFEST_SHA256" | sha256sum --check --status
   gpg --output manifest.json --decrypt manifest.gpg
   jq -e '.project == "dxrhdbgltwzdpzfugkxw" and (.parts | length > 0)' manifest.json >/dev/null
   ```

2. Assemble the encrypted database in manifest order. A failed download, checksum, or decryption stops recovery.

   ```bash
   jq -r '.parts[] | [.key, .sha256] | @tsv' manifest.json > parts.tsv
   : > database.gpg
   while IFS=$'\t' read -r key sha; do
     get_backup "$key" part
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
     get_backup "$key" image.gpg
     gpg --output "images/$id" --decrypt image.gpg
     printf '%s  images/%s\n' "$sha" "$id" | sha256sum --check --status
   done < images.tsv
   ```

5. Use the destination Storage API to upload or replace the object at each original bucket and name, preserving its content type from the restored Storage metadata. Download each object from the destination and compare its SHA-256 digest with the manifest. Exercise sign-in, owner-scoped journal reads, workout history, and private image access on the recovery destination before directing clients to it. Dispose of the temporary plaintext under the recovery machine's data-handling policy.

## Rehearse locally

Run `pnpm exec python3 scripts/backup/test_workflow.py` with Docker running, the AWS CLI on your PATH, and ports 55490–55492 free. This is the same fixture used by the pull-request workflow. It creates a throwaway database with private test images, withholds the latest migration, runs the production database reader with a dedicated read-only login, restore-tests its backup, checks that a stale receipt and a changed plan both stop migration, then applies the migration and checks the fixture data. The S3 upload and download use the disposable stack’s Storage endpoint.

With a disposable, migrated local Supabase stack running, use `pnpm exec python3 scripts/backup/backup.py rehearse --workdir /path/to/local/project`. Rehearsal reads that stack, uses a temporary filesystem in place of R2 and a throwaway encryption key, restores into a separate container, then removes the scratch data. Use a retained, recoverable backup before making changes to a local database that contains irreplaceable data.
