"""Exercise the backup and migration jobs on a throwaway local Supabase project."""
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile
from unittest.mock import patch
from urllib.parse import quote

import backup


def verify_s3(work, db):
    settings = json.loads(backup.command(["supabase", "status", *db, "-o", "json"]))
    bucket = backup.BUCKET
    backup.command(["supabase", "db", "query", *db, "--yes",
                    f"INSERT INTO storage.buckets (id, name) VALUES ('{bucket}', '{bucket}')"])
    blob = work / "synthetic-object"
    original = secrets.token_bytes(1024)
    blob.write_bytes(original)
    with patch.dict(os.environ, AWS_ACCESS_KEY_ID=settings["S3_PROTOCOL_ACCESS_KEY_ID"],
                    AWS_SECRET_ACCESS_KEY=settings["S3_PROTOCOL_ACCESS_KEY_SECRET"]):
        target = (settings["STORAGE_S3_URL"], settings["S3_PROTOCOL_REGION"])
        key = "snapshots/fixture/part-0000"
        backup.s3_transfer("put", key, blob, *target)
        blob.unlink()
        backup.s3_transfer("get", key, blob, *target)
    assert blob.read_bytes() == original


def verify_backup(work, project, storage):
    container = "supabase_db_" + project
    networks = json.loads(backup.command(["docker", "inspect", "--format",
                                          "{{json .NetworkSettings.Networks}}", container]))
    password = secrets.token_hex(16) + ":@%\\' "
    create_role = (
        "CREATE ROLE backup_fixture LOGIN BYPASSRLS PASSWORD '" + password.replace("'", "''") + "';\n"
        "GRANT pg_read_all_data TO backup_fixture;\n"
        "CREATE ROLE cli_login_fixture LOGIN NOINHERIT PASSWORD '" + password.replace("'", "''") + "';\n"
        "GRANT supabase_read_only_user TO cli_login_fixture;"
    )
    backup.command(["docker", "exec", "-i", container, "psql", "-Xq", "-v", "ON_ERROR_STOP=1",
                    "-U", "supabase_admin", "-d", "postgres"], data=create_role.encode())
    network = next(iter(networks))
    reader = backup.BackupReader(work, container, 5432, "backup_fixture", password, {"sslmode": "disable"},
                                 network=network)
    reader.check_permissions()
    with tempfile.TemporaryDirectory(dir=work) as tmp:
        temporary = backup.BackupReader(Path(tmp), container, 5432, "cli_login_fixture", password,
                                        {"sslmode": "disable"}, network=network)
        temporary.check_permissions()
        assert temporary.query("SELECT current_user AS role") == [{"role": "supabase_read_only_user"}]
        temporary.dump(["--schema", "public", "--use-copy", "--data-only"], Path(tmp) / "test.sql")
        assert "Fixture" in (Path(tmp) / "test.sql").read_text()
    assert (work / "connection/pgpass").stat().st_mode & 0o777 == 0o600
    rows = reader.query("SELECT current_user AS login, pg_has_role(current_user, 'postgres', 'SET') AS elevated, "
                        "system_user IS NOT NULL AS authenticated")
    assert rows == [{"login": "backup_fixture", "elevated": False, "authenticated": True}]
    initial = backup.versions(reader)
    pending = backup.plan(initial)
    output = work / "outputs"
    commit = backup.command(["git", "rev-parse", "HEAD"]).decode().strip()
    encoded = quote(password, safe="")
    uri = f"postgresql://backup_fixture:{encoded}@db.{backup.PROJECT}.supabase.co/postgres"
    with tempfile.TemporaryDirectory(dir=work) as tmp, patch.dict(os.environ, BACKUP_DB_URL=uri):
        parsed = backup.backup_target(Path(tmp))
        settings = (Path(tmp) / "connection/service.conf").read_text()
        assert "sslmode=verify-full\n" in settings and password not in settings
        assert "sslrootcert=/run/jacked-db/root.crt\n" in settings
        assert (Path(tmp) / "connection/root.crt").read_bytes() == (
            Path(backup.__file__).with_name("supabase-prod-ca-2021.crt").read_bytes())
        assert password not in str(parsed.client) and encoded not in str(parsed.client)
        assert (Path(tmp) / "connection/pgpass").read_text().endswith(
            password.replace("\\", "\\\\").replace(":", "\\:") + "\n")

    run = subprocess.run
    def check_invocation(args, **kwargs):
        assert all(password not in arg and encoded not in arg for arg in args)
        assert "BACKUP_DB_URL" not in kwargs["env"]
        return run(args, **kwargs)

    with patch.dict(os.environ, BACKUP_DB_URL=uri, GITHUB_OUTPUT=str(output)), \
            patch.object(subprocess, "run", side_effect=check_invocation):
        backup.backup_snapshot(work, reader, storage, initial, pending, commit, "snapshots/rehearsal", local=True)
    receipt = dict(line.split("=", 1) for line in output.read_text().splitlines())
    return initial, receipt


def main():
    os.umask(0o077)
    os.environ.pop("SUPABASE_STACK", None)
    files = sorted((backup.ROOT / "supabase/migrations").glob("*.sql"))
    project = "jacked-fixture-" + secrets.token_hex(5)
    with tempfile.TemporaryDirectory(prefix="jack-") as tmp:
        work = Path(tmp)
        migrations = work / "supabase/migrations"
        migrations.mkdir(parents=True)
        # This Auth release adds COPY columns that the CLI's default restore schema lacks.
        pins = work / "supabase/.temp"
        pins.mkdir()
        (pins / "gotrue-version").write_text("v2.199.0")
        (pins / "storage-version").write_text("v1.100.0")
        config = {"project_id": project, "db": {"major_version": 17, "port": 55491},
                  "api": {"port": 55490}, "studio": {"enabled": False}, "local_smtp": {"enabled": False}}
        (work / "supabase/config.jsonc").write_text(json.dumps(config))
        for path in files[:-1]:
            shutil.copy(path, migrations)
        db = ["--workdir", str(work)]
        try:
            backup.command(["supabase", "start", *db, "--exclude",
                            "studio,imgproxy,edge-runtime,logflare,vector,realtime,inbucket,postgres-meta,supavisor"])
            shutil.copy(files[-1], migrations)
            owner = "00000000-0000-4000-8000-000000000001"
            for size in (192, 512):
                backup.command(["supabase", "storage", "cp", "--experimental", *db, "--content-type", "image/png",
                                str(backup.ROOT / f"public/icon-{size}.png"), f"ss:///exercise-images/{owner}/{size}.png"])
            backup.command(["supabase", "db", "query", *db, "--yes",
                            f"WITH fixture AS (INSERT INTO auth.users (id) VALUES ('{owner}') RETURNING id) "
                            "INSERT INTO public.exercises (id, user_id, name, tracking, image_path) "
                            f"SELECT gen_random_uuid(), id, 'Fixture', 'reps', '{owner}/192.png' FROM fixture"])
            initial, receipt = verify_backup(work, project, db)
            assert receipt["versions"] == files[-1].name.split("_")[0]
            prefix = "snapshots/rehearsal"
            with patch.dict(os.environ, VERIFIED_VERSIONS=receipt["versions"], VERIFIED_BACKUP=receipt["backup"]):
                for mismatch in ({"VERIFIED_BACKUP": "another-run"}, {"VERIFIED_VERSIONS": ""}):
                    with patch.dict(os.environ, mismatch):
                        try:
                            backup.migrate(db, prefix)
                        except ValueError:
                            pass
                        else:
                            raise AssertionError("Migration accepted a stale backup or changed plan")
                assert backup.versions(db) == initial
                backup.migrate(db, prefix)
                assert backup.versions(db) == initial + [receipt["versions"]]
            assert backup.query(db, "SELECT count(*) AS n FROM public.exercises") == [{"n": 1}]
            verify_s3(work, db)
            print("Verified backup, image recovery, migration gates, migrated journal, and S3 object transfer")
        finally:
            backup.command(["supabase", "stop", "--no-backup", "--project-id", project])


if __name__ == "__main__":
    main()
