"""Prepare the protected GitHub environments immediately before the first deployment."""
import getpass
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import urllib.request
from urllib.parse import quote

import backup


def main():
    repo = "ericbiewener/jacked"
    # Prompt outside CI. Never pass either credential as a command-line argument.
    if not sys.stdin.isatty():
        raise SystemExit("Run this setup in your own interactive terminal.")
    token = getpass.getpass("Jacked-scoped Supabase migration token: ").strip()
    if not token:
        raise ValueError("Missing migration token")
    request = urllib.request.Request(
        f"https://api.supabase.com/v1/projects/{backup.PROJECT}/cli/login-role",
        headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"},
        data=b'{"read_only":true}',
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        login = json.load(response)
    host = "aws-2-us-east-1.pooler.supabase.com"
    user = quote(login["role"], safe="") + "." + backup.PROJECT
    url = f"postgresql://{user}:{quote(login['password'], safe='')}@{host}:5432/postgres"
    with tempfile.TemporaryDirectory(prefix="jacked-reader-") as tmp:
        os.environ["BACKUP_DB_URL"] = url
        reader = backup.backup_target(Path(tmp))
        reader.check_permissions()
        backup.versions(reader)
        existing, = reader.query("SELECT to_regrole('jacked_backup') IS NOT NULL AS present")
        if existing["present"]:
            raise SystemExit("The permanent login already exists. Use the password setup in DATABASE-BACKUPS.md.")
    for name, value, environment in (
        ("SUPABASE_ACCESS_TOKEN", token, "production-database"),
        ("BACKUP_DB_URL", url, "production-backup"),
    ):
        subprocess.run(["gh", "secret", "set", name, "--repo", repo, "--env", environment],
                       input=value.encode(), check=True)
    print(f"Verified the temporary reader. Supabase issued it for {login['ttl_seconds']} seconds.")
    print("Start the reviewed deployment immediately. If it expires, repeat setup and start a new run.")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, ValueError, OSError, subprocess.CalledProcessError) as exc:
        raise SystemExit(f"First backup setup stopped: {exc}") from None
