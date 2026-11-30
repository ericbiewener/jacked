Use the cf CLI for Cloudflare unless the project has a Wrangler configuration file. Use the R2 S3-compatible API for backup object uploads and downloads with bucket-scoped credentials.

Before a production migration, bulk change, reset, deletion, or repair, use the protected deployment workflow in [.github/workflows/deploy.yml](.github/workflows/deploy.yml). Put one-off production database changes in reviewed migration SQL so they use the same verified backup. A backup or restore failure stops the operation. Apply the same backup-first rule to local databases that contain irreplaceable data. Disposable test databases can be recreated from fixtures.

See [database recovery](DATABASE-BACKUPS.md) for the recovery procedure. Keep plaintext dumps, private images and credentials outside Git, workflow logs and public artifacts.
