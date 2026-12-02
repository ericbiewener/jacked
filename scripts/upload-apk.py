import ftplib
import hashlib
import json
import os
import sys
from contextlib import suppress
from pathlib import Path
from uuid import uuid4


def publish(ftp, staged, filename):
    try:
        ftp.rename(staged, filename)
    except ftplib.error_perm:
        # Some phone servers require the destination name to be free for a rename.
        previous = staged + ".previous"
        ftp.rename(filename, previous)
        try:
            ftp.rename(staged, filename)
        except ftplib.all_errors:
            ftp.rename(previous, filename)
            raise
        ftp.delete(previous)


def upload(app_name):
    output = Path("android/app/build/outputs/apk/debug")
    metadata = output / "output-metadata.json"
    if not metadata.is_file():
        sys.exit("Build the APK first with pnpm android:build.")
    [artifact] = json.loads(metadata.read_text())["elements"]
    filename = f"{app_name}-{artifact['versionName']}.apk"
    host = os.environ.get("APK_FTP_HOST", "192.168.0.138")
    port = int(os.environ.get("APK_FTP_PORT", "2221"))

    with (output / artifact["outputFile"]).open("rb") as apk, ftplib.FTP(timeout=30) as ftp:
        ftp.connect(host, port)
        ftp.login()
        ftp.cwd("/")
        staged = f"{filename}.{uuid4().hex}.part"
        source = hashlib.sha256()
        received = hashlib.sha256()
        try:
            ftp.storbinary(f"STOR {staged}", apk, blocksize=65536, callback=source.update)
            ftp.retrbinary(f"RETR {staged}", received.update, blocksize=65536)
            if received.digest() != source.digest():
                raise OSError("The downloaded APK has a different SHA-256.")
            publish(ftp, staged, filename)
        except BaseException:
            with suppress(*ftplib.all_errors):
                ftp.delete(staged)
            raise
    print(f"Uploaded and verified ftp://{host}:{port}/{filename}")


if __name__ == "__main__":
    try:
        upload(sys.argv[1])
    except ftplib.all_errors as error:
        sys.exit(f"APK upload failed: {error}")
