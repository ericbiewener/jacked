"""Create an encrypted Jacked backup and verify recovery before releasing a migration."""
import argparse
import contextlib
import datetime
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tarfile
import tempfile
from urllib.parse import parse_qsl, unquote, urlsplit

PROJECT = "dxrhdbgltwzdpzfugkxw"
BUCKET = "jacked-database-backups"
ROOT = Path(__file__).resolve().parents[2]
SQL_FILES = ("roles.sql", "schema.sql", "history-schema.sql", "policies.sql", "data.sql", "history-data.sql")
IMAGE_SQL = """SELECT id, bucket_id, name, version, metadata->>'eTag' AS etag,
  (metadata->>'size')::bigint AS size FROM storage.objects ORDER BY bucket_id, name"""
CHUNK = 64 * 1024 * 1024
# Supabase PostgreSQL 17.12.0.002, multi-architecture image.
PG_CLIENT = "public.ecr.aws/supabase/postgres@sha256:0b64586fb84124b9070525a6528616594a1aa84a75d84cd4c3d43acc8de3ba92"


def command(args, *, stdin=None, stdout=subprocess.PIPE, data=None, env=None):
    # Keep private rows, storage names and credentials out of CI logs, including on failure.
    child = dict(os.environ if env is None else env)
    for key in ("BACKUP_DB_URL", "BACKUP_ENCRYPTION_KEY", "BACKUP_DB_CA_CERT"):
        child.pop(key, None)
    if args[:1] != ["aws"]:
        for key in ("AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN"):
            child.pop(key, None)
    child.pop("CLOUDFLARE_API_TOKEN", None)
    if args[:3] not in (["supabase", "storage", "cp"], ["supabase", "db", "push"], ["supabase", "db", "query"]):
        child.pop("SUPABASE_ACCESS_TOKEN", None)
    argv = args
    if args[0] == "supabase":
        argv = [str(ROOT / "node_modules/.bin" / args[0]), *args[1:]]
    result = subprocess.run(argv, stdin=stdin, input=data, stdout=stdout, stderr=subprocess.PIPE, env=child)
    if result.returncode:
        operation = " ".join(args[:3]) if args[0] == "supabase" else " ".join(args[:2])
        if args[:3] == ["supabase", "db", "dump"]:
            operation += " " + Path(args[-1]).name
        if args[:2] == ["aws", "s3api"]:
            operation = " ".join(args[:3])
        if args[:2] == ["docker", "exec"] and "psql" in args:
            state = re.search(rb"(?:ERROR|FATAL):\s+([A-Z0-9]{5})\b", result.stderr)
            if state:
                operation += " (SQLSTATE " + state[1].decode() + ")"
        if args[:2] == ["docker", "run"] and "psql" in args and result.returncode == 2:
            error = result.stderr.lower()
            for message, reason in (
                (b"certificate verify failed", "PostgreSQL could not verify the server certificate. Check the Supabase CA."),
                (b"does not match host name", "The database hostname does not match the server certificate."),
                (b"password authentication failed", "PostgreSQL rejected the login. A temporary login may have expired."),
                (b"tenant or user not found", "The pooler could not find the specified project or database login."),
                (b"no password supplied", "PostgreSQL did not receive a password for this login."),
                (b"timeout", "The connection to the database timed out."),
                (b"could not translate host name", "The database hostname could not be resolved."),
            ):
                if message in error:
                    raise RuntimeError(reason)
            raise RuntimeError("PostgreSQL could not connect to the database.")
        raise RuntimeError(f"{operation} failed (exit {result.returncode})")
    return result.stdout


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def s3_transfer(action, name, path, endpoint, region="auto"):
    args = ["aws", "s3api", action + "-object", "--endpoint-url", endpoint,
            "--region", region, "--bucket", BUCKET, "--key", name]
    if action == "put":
        args += ["--body", str(path), "--if-none-match", "*"]
    else:
        args.append(str(path))
    command(args, env=dict(os.environ, AWS_REQUEST_CHECKSUM_CALCULATION="when_required",
                           AWS_EC2_METADATA_DISABLED="true", AWS_PAGER=""))


def backup_target(directory):
    url = os.environ.pop("BACKUP_DB_URL", "")
    try:
        d = urlsplit(url)
        port = d.port
    except ValueError:
        raise ValueError("Invalid BACKUP_DB_URL") from None
    direct = d.hostname == f"db.{PROJECT}.supabase.co"
    user = unquote(d.username or "")
    pooled = re.fullmatch(r"[a-z0-9-]+\.pooler\.supabase\.com", d.hostname or "") and user.endswith("." + PROJECT)
    if (d.scheme not in ("postgres", "postgresql") or not (direct or pooled)
            or port not in (None, 5432) or d.path != "/postgres" or not user or d.fragment):
        raise ValueError("BACKUP_DB_URL must name the Jacked project, using a direct or session connection")
    options = dict(parse_qsl(d.query, keep_blank_values=True))
    password = options.pop("password", unquote(d.password or ""))
    if options.keys() - {"sslmode", "connect_timeout", "application_name", "sslrootcert"}:
        raise ValueError("Unsupported BACKUP_DB_URL option. See DATABASE-BACKUPS.md")
    if options.pop("sslmode", "verify-full") not in ("require", "verify-ca", "verify-full"):
        raise ValueError("The production backup requires TLS")
    options["sslmode"] = "verify-full"
    cert = os.environ.get("BACKUP_DB_CA_CERT")
    if "sslrootcert" in options and options["sslrootcert"] != "system" and not cert:
        raise ValueError("Supply the database CA certificate in BACKUP_DB_CA_CERT")
    if not cert and "sslrootcert" not in options:
        cert = Path(__file__).with_name("supabase-prod-ca-2021.crt").read_text()
    options["sslrootcert"] = "/run/jacked-db/root.crt" if cert else "system"
    return BackupReader(directory, d.hostname, port or 5432, user, password, options, cert=cert)


class BackupReader:
    """Run PostgreSQL clients with a private, read-only mount for connection settings."""

    def __init__(self, directory, host, port, user, password, options, *, cert=None, network=None):
        if not password or any(c in password for c in "\r\n\0"):
            raise ValueError("The backup login needs a single-line password")
        settings = dict(options, host=host, port=str(port), user=user, dbname="postgres")
        if any(any(c in value for c in "\r\n\0") for value in settings.values()):
            raise ValueError("Invalid database connection setting")
        credentials = directory / "connection"
        credentials.mkdir(mode=0o700)
        def private_file(name, contents):
            fd = os.open(credentials / name, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
            with os.fdopen(fd, "w") as f:
                f.write(contents)
        private_file("service.conf", "[backup]\n" + "".join(f"{k}={v}\n" for k, v in settings.items()))
        # Escape the two special characters in PostgreSQL password-file fields.
        fields = (host, str(port), "postgres", user, password)
        private_file("pgpass", ":".join(v.replace("\\", "\\\\").replace(":", "\\:") for v in fields) + "\n")
        if cert:
            private_file("root.crt", cert)
        self.client = ["docker", "run", "--rm", "-i", "--user", f"{os.getuid()}:{os.getgid()}",
                       "--mount", f"type=bind,src={credentials},dst=/run/jacked-db,readonly",
                       "-e", "PGSERVICE=backup", "-e", "PGSERVICEFILE=/run/jacked-db/service.conf",
                       "-e", "PGPASSFILE=/run/jacked-db/pgpass"]
        if network:
            self.client += ["--network", network]
        self.assume_reader = False

    def check_permissions(self):
        rights, = self.query("""
            SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR
                     pg_has_role(current_user, 'postgres', 'SET') OR
                     pg_has_role(current_user, 'pg_write_all_data', 'MEMBER') OR
                     has_table_privilege(current_user, 'public.exercises', 'INSERT, UPDATE, DELETE, TRUNCATE')
                     AS can_write,
                   rolbypassrls AND pg_has_role(current_user, 'pg_read_all_data', 'USAGE') AS can_dump,
                   pg_has_role(current_user, 'supabase_read_only_user', 'SET') AS can_assume_reader
            FROM pg_roles WHERE rolname = current_user""")
        if rights["can_write"]:
            raise ValueError("The database backup requires a login without database write or admin access")
        if not rights["can_dump"]:
            if not rights["can_assume_reader"]:
                raise ValueError("The database backup login needs read access to every row")
            self.assume_reader = True

    def query(self, sql):
        statement = sql.strip().removesuffix(";")
        role = "SET LOCAL ROLE supabase_read_only_user;" if self.assume_reader else ""
        script = f"BEGIN READ ONLY;\n{role}\nSELECT coalesce(json_agg(r), '[]') FROM ({statement}) r;\nROLLBACK;"
        raw = command([*self.client, "--entrypoint", "psql", PG_CLIENT, "-XqAtw", "-v", "ON_ERROR_STOP=1"],
                      data=script.encode())
        return json.loads(raw)

    def dump(self, flags, path):
        # Generate Supabase's version-matched filters using only fixed, non-secret input.
        template = command(["supabase", "db", "dump", "--dry-run",
                            "--remote=postgresql://fixture@127.0.0.1:1/postgres", *flags])
        _, marker, script = template.partition(b'export PGDATABASE="postgres"\n')
        role = b'    --role "postgres" \\\n'
        if not marker or script.count(role) != 1:
            raise ValueError("Unexpected Supabase dump template. Review the pinned CLI")
        # A temporary CLI login may have to assume its managed read-only role.
        run_as = role.replace(b'"postgres"', b'"supabase_read_only_user"') if self.assume_reader else b""
        with path.open("wb") as f:
            command([*self.client, "--entrypoint", "bash", PG_CLIENT, "-euo", "pipefail", "-s"],
                    data=script.replace(role, run_as), stdout=f)


def workflow_snapshot(commit):
    run = os.environ.get("GITHUB_RUN_ID", "")
    attempt = os.environ.get("GITHUB_RUN_ATTEMPT", "")
    if (os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("GITHUB_REF") != "refs/heads/main"
            or os.environ.get("GITHUB_SHA") != commit or not run.isdecimal() or not attempt.isdecimal()):
        raise ValueError("Run the production workflow from its checked-out main commit")
    return f"snapshots/{run}/{attempt}-{commit}"


def query(db, sql):
    if isinstance(db, BackupReader):
        return db.query(sql)
    raw = command(["supabase", "db", "query", "--read-only", "--agent=no", "--output", "json", *db, sql])
    rows = json.loads(raw)
    if not isinstance(rows, list):
        raise ValueError("Unexpected Supabase query response")
    return rows


def versions(db):
    return [r["version"] for r in query(db, "SELECT version FROM supabase_migrations.schema_migrations ORDER BY version")]


def plan(applied):
    files = sorted((ROOT / "supabase/migrations").glob("*.sql"))
    local = []
    for path in files:
        match = re.fullmatch(r"(\d+)_.+\.sql", path.name)
        if not match:
            raise ValueError("Expected a versioned Supabase migration filename")
        local.append(match[1])
    if applied != local[:len(applied)] or len(set(local)) != len(local):
        raise ValueError("Migration history diverges from the checked-out commit")
    return local[len(applied):]


def migrate(db, snapshot):
    if os.environ.get("VERIFIED_BACKUP") != snapshot + "/verified.json.gpg":
        raise ValueError("This workflow attempt needs a successful restore-tested backup")
    pending = plan(versions(db))
    if not pending or ",".join(pending) != os.environ.get("VERIFIED_VERSIONS"):
        raise ValueError("The migration plan changed after backup. Start a fresh workflow run")
    command(["supabase", "db", "push", *db, "--skip-vault", "--yes"])
    if plan(versions(db)):
        raise ValueError("The database did not reach the checked-out migration version")
    print("Applied and verified migration versions " + ", ".join(pending))


def receipt_output(**values):
    if output := os.environ.get("GITHUB_OUTPUT"):
        with open(output, "a") as f:
            for key, value in values.items():
                print(f"{key}={value}", file=f)


class Archive:
    def __init__(self, root, rehearsal):
        self.root = root
        self.rehearsal = rehearsal
        self.key = secrets.token_hex(32) if rehearsal else os.environ["BACKUP_ENCRYPTION_KEY"]
        if len(self.key) < 32 or "\n" in self.key:
            raise ValueError("Use a high-entropy backup encryption key of at least 32 characters")
        self.env = dict(os.environ, GNUPGHOME=str(root / "gpg"))
        (root / "gpg").mkdir(mode=0o700)

    def crypt(self, src, dst, decrypt=False):
        opts = ["--decrypt"] if decrypt else ["--symmetric", "--cipher-algo", "AES256", "--compress-algo", "none"]
        command(["gpg", "--batch", "--yes", "--no-symkey-cache", "--pinentry-mode", "loopback",
                 "--passphrase-fd", "0", "--output", str(dst), *opts, str(src)],
                data=(self.key + "\n").encode(), env=self.env)

    def transfer(self, action, name, path):
        if self.rehearsal:
            remote = self.root / "test-store" / name
            remote.parent.mkdir(parents=True, exist_ok=True)
            if action == "put":
                shutil.copyfile(path, remote)
            else:
                shutil.copyfile(remote, path)
        else:
            account = os.environ["CLOUDFLARE_ACCOUNT_ID"]
            if not re.fullmatch(r"[0-9a-f]{32}", account):
                raise ValueError("Invalid Cloudflare account ID")
            s3_transfer(action, name, path, f"https://{account}.r2.cloudflarestorage.com")

    def roundtrip(self, name, path):
        expected = digest(path)
        self.transfer("put", name, path)
        self.transfer("get", name, path)
        if digest(path) != expected:
            raise ValueError("Off-site checksum mismatch")
        return expected


def restore_service_versions(storage, local):
    if local:
        services = json.loads(command(["supabase", "services", *storage, "--output-format", "json"]))["services"]
        tags = {s["name"]: s["local"] for s in services}
        auth, objects = tags["supabase/gotrue"], tags["supabase/storage-api"]
    else:
        # The same public version endpoints used by supabase link. Only the app's
        # publishable key is needed. A redirect or a missing version stops the backup.
        config = dict(line.split("=", 1) for line in (ROOT / ".env.production").read_text().splitlines()
                      if line.startswith("VITE_") and "=" in line)
        headers = {"apikey": config["VITE_SUPABASE_PUBLISHABLE_KEY"]}
        def get_version(path):
            with contextlib.closing(http.client.HTTPSConnection(f"{PROJECT}.supabase.co", timeout=20)) as connection:
                connection.request("GET", path, headers=headers)
                response = connection.getresponse()
                if response.status != 200:
                    raise ValueError(f"Supabase version check for {path} returned HTTP {response.status}")
                return response.read(4096).decode().strip()
        auth = json.loads(get_version("/auth/v1/health"))["version"]
        objects = get_version("/storage/v1/version")
    versions = {}
    for service, tag in (("gotrue", auth), ("storage", objects)):
        if not isinstance(tag, str) or not re.fullmatch(r"v?[0-9]+\.[0-9]+\.[0-9]+(?:-[A-Za-z0-9.-]+)?", tag):
            raise ValueError(f"Unexpected Supabase {service} version")
        versions[service] = "v" + tag.removeprefix("v")
    return versions


@contextlib.contextmanager
def scratch(directory, service_versions):
    # A new CLI stack provides the managed auth/storage schemas. Disconnect its network
    # before loading any backup. All subsequent access is through docker exec.
    project = "jacked-restore-" + secrets.token_hex(6)
    work = directory / project
    config = work / "supabase/config.jsonc"
    config.parent.mkdir(parents=True)
    config.write_text(json.dumps({"project_id": project, "db": {"major_version": 17, "port": 55492}}))
    pins = config.parent / ".temp"
    pins.mkdir()
    for service, version in service_versions.items():
        (pins / f"{service}-version").write_text(version)
    container = "supabase_db_" + project
    try:
        command(["supabase", "db", "start", "--workdir", str(work)])
        networks = json.loads(command(["docker", "inspect", "--format", "{{json .NetworkSettings.Networks}}", container]))
        for network in networks:
            command(["docker", "network", "disconnect", network, container])
        def sql(data, *, file=False):
            args = ["docker", "exec", "-i", container, "psql", "-XqAt", "-U", "supabase_admin", "-d", "postgres",
                    "--set", "ON_ERROR_STOP=1", "--set", "VERBOSITY=sqlstate"]
            if file:
                with data.open("rb") as f:
                    return command(args, stdin=f, stdout=subprocess.DEVNULL)
            return command(args, data=data.encode())
        yield sql
    finally:
        command(["supabase", "stop", "--no-backup", "--project-id", project])


def dump(db, directory):
    for filename, flags in [
        ("roles.sql", ["--role-only"]), ("schema.sql", []),
        ("data.sql", ["--use-copy", "--data-only"]),
        ("history-schema.sql", ["--schema", "supabase_migrations"]),
        ("history-data.sql", ["--schema", "supabase_migrations", "--data-only", "--use-copy"]),
    ]:
        path = directory / filename
        if isinstance(db, BackupReader):
            db.dump(flags, path)
        else:
            command(["supabase", "db", "dump", *db, *flags, "-f", str(path)])
    policies = query(db, Path(__file__).with_name("managed-policies.sql").read_text())
    (directory / "policies.sql").write_text("\n".join(row["statement"] for row in policies))


def restore(sql, directory):
    # psql's replica mode is session-local and applies only during data import.
    for name in SQL_FILES:
        path = directory / name
        if name in ("data.sql", "history-data.sql"):
            wrapped = directory / "import.sql"
            with wrapped.open("wb") as out, path.open("rb") as src:
                out.write(b"BEGIN; SET LOCAL session_replication_role = replica;\n")
                shutil.copyfileobj(src, out)
                out.write(b"\nCOMMIT;\n")
            path = wrapped
        try:
            sql(path, file=True)
        except RuntimeError as exc:
            raise RuntimeError(f"Restore of {name} failed: {exc}") from None
    sql("BEGIN;\n" + Path(__file__).with_name("verify.sql").read_text() + "\nROLLBACK;")


def archive_database(store, directory, prefix):
    bundle = directory / "database.tar.gz"
    with tarfile.open(bundle, "w:gz") as archive:
        for filename in SQL_FILES:
            archive.add(directory / filename, arcname=filename)
    cipher = directory / "database.gpg"
    store.crypt(bundle, cipher)
    parts = []
    with cipher.open("rb") as reader, (directory / "download.gpg").open("wb") as writer:
        while data := reader.read(CHUNK):
            part = directory / "part"
            part.write_bytes(data)
            key = f"{prefix}/part-{len(parts):04}"
            parts.append({"key": key, "sha256": store.roundtrip(key, part)})
            with part.open("rb") as f:
                shutil.copyfileobj(f, writer)
    store.crypt(directory / "download.gpg", bundle, decrypt=True)
    restored = directory / "restored"
    restored.mkdir()
    with tarfile.open(bundle, "r:gz") as archive:
        for name in SQL_FILES:
            member = archive.getmember(name)
            if not member.isfile():
                raise ValueError("Expected SQL file in backup")
            with archive.extractfile(member) as src, (restored / name).open("wb") as dest:
                shutil.copyfileobj(src, dest)
    return parts, restored


def backup_images(store, rows, storage, prefix):
    result = []
    for row in rows:
        if row["bucket_id"] != "exercise-images" or not row["version"]:
            raise ValueError("Unexpected bucket or unversioned Storage object")
        identity = hashlib.sha256(json.dumps(row, sort_keys=True).encode()).hexdigest()
        key = f"{prefix}/images/{identity}.gpg"
        plain, encrypted = store.root / "image", store.root / "image.gpg"
        plain.unlink(missing_ok=True)  # The Storage CLI requires a new download destination.
        command(["supabase", "storage", "cp", "--experimental", *storage,
                 "ss:///exercise-images/" + row["name"], str(plain)])
        expected = digest(plain)
        store.crypt(plain, encrypted)
        store.roundtrip(key, encrypted)
        store.crypt(encrypted, plain, decrypt=True)
        if digest(plain) != expected or plain.stat().st_size != row["size"]:
            raise ValueError("A Storage object changed during backup")
        if re.fullmatch("[0-9a-fA-F]{32}", (row["etag"] or "").strip('"')):
            with plain.open("rb") as f:
                if hashlib.file_digest(f, "md5").hexdigest() != row["etag"].strip('"').lower():
                    raise ValueError("Image ETag mismatch")
        result.append({**row, "key": key, "sha256": expected})
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    for name in ("plan", "backup", "migrate"):
        sub.add_parser(name)
    rehearsal = sub.add_parser("rehearse")
    rehearsal.add_argument("--workdir", type=Path, default=ROOT, help="Source local Supabase project")
    args = parser.parse_args()
    local = args.action == "rehearse"
    os.umask(0o077)
    work = args.workdir.resolve() if local else ROOT
    os.chdir(ROOT)
    commit = command(["git", "rev-parse", "HEAD"]).decode().strip()
    prefix = "snapshots/rehearsal" if local else workflow_snapshot(commit)
    if args.action == "migrate":
        migrate(["--remote=" + PROJECT], prefix)
        return
    with tempfile.TemporaryDirectory(prefix="jacked-backup-") as tmp:
        directory = Path(tmp)
        db = ["--workdir", str(work)] if local else backup_target(directory)
        if not local:
            db.check_permissions()
        before = versions(db)
        pending = plan(before)
        if args.action == "plan":
            print(f"{len(pending)} pending migrations")
            receipt_output(pending=str(bool(pending)).lower())
            return
        storage = db if local else ["--remote=" + PROJECT]
        backup_snapshot(directory, db, storage, before, pending, commit, prefix, local)


def backup_snapshot(directory, db, storage, before, pending, commit, prefix, local):
    store = Archive(directory, local)
    service_versions = restore_service_versions(storage, local)
    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    dump(db, directory)
    parts, restored = archive_database(store, directory, prefix)
    with scratch(directory, service_versions) as sql:
        restore(sql, restored)
        recovered = sql("SELECT version FROM supabase_migrations.schema_migrations ORDER BY version").decode().splitlines()
        if recovered != before:
            raise ValueError("Restored migration history differs from source")
        rows = json.loads(sql(f"SELECT coalesce(json_agg(i),'[]') FROM ({IMAGE_SQL}) i"))
        images = backup_images(store, rows, storage, prefix)
    if before != versions(db) or rows != query(db, IMAGE_SQL):
        raise ValueError("Source schema or image inventory changed; retry the backup")
    receipt = {"project": "local" if local else PROJECT, "commit": commit, "utc": stamp,
               "parts": parts, "images": images, "migrations": before, "pending": pending,
               "service_versions": service_versions}
    plain, sealed = directory / "manifest.json", directory / "manifest.gpg"
    plain.write_text(json.dumps(receipt))
    store.crypt(plain, sealed)
    key = prefix + "/verified.json.gpg"
    checksum = store.roundtrip(key, sealed)
    store.crypt(sealed, plain, decrypt=True)
    if json.loads(plain.read_bytes()) != receipt:
        raise ValueError("Backup manifest verification failed")
    print(f"Verified {'local rehearsal' if local else BUCKET}: {key} (SHA-256 {checksum}), {len(images)} images")
    receipt_output(backup=key, versions=",".join(pending))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"Backup stopped: {exc}", file=sys.stderr)
        sys.exit(1)
