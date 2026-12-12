"""Copy a local PROSPECTX workspace without overwriting any database."""

import argparse
import os
from contextlib import closing
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory

from .database import DATABASE_NAME, data_directory


REQUIRED_TABLES = {"users", "sessions", "prospects", "job_queue", "system_settings"}


def verify_workspace(connection):
    tables = {
        name for name, in connection.execute("SELECT name FROM sqlite_schema WHERE type = 'table'")
    }
    if not REQUIRED_TABLES <= tables:
        raise ValueError("This file is missing required PROSPECTX workspace tables.")
    if connection.execute("PRAGMA quick_check").fetchall() != [("ok",)]:
        raise ValueError("The SQLite workspace failed its integrity check.")


def snapshot_workspace(source: Path, destination: Path, *, restore=False):
    source = source.resolve(strict=True)
    destination = destination.resolve()
    related = [destination, Path(str(destination) + "-wal"), Path(str(destination) + "-shm"),
               Path(str(destination) + "-journal")]
    if any(path.exists() or path.is_symlink() for path in related):
        raise FileExistsError("The destination already has a database or SQLite sidecar file.")
    destination.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=".prospectx-copy-", dir=destination.parent) as temporary:
        staged = Path(temporary) / DATABASE_NAME
        with closing(sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)) as original:
            with closing(sqlite3.connect(staged)) as copy:
                original.backup(copy, pages=256)
                copy.execute("PRAGMA trusted_schema=OFF")
                copy.execute("PRAGMA foreign_keys=ON")
                verify_workspace(copy)
                if restore:
                    with copy:
                        for table in ("sessions", "extension_pairing_codes", "extension_devices"):
                            if copy.execute("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?", (table,)).fetchone():
                                copy.execute(f"DELETE FROM {table}")
        os.link(staged, destination)
    return destination


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    backup = commands.add_parser("backup", help="Write a snapshot to a new SQLite file.")
    backup.add_argument("destination", type=Path)
    restore = commands.add_parser("restore", help="Restore a snapshot into a separate data directory.")
    restore.add_argument("source", type=Path)
    restore.add_argument("directory", type=Path)
    args = parser.parse_args()
    try:
        if args.command == "backup":
            path = snapshot_workspace(data_directory() / DATABASE_NAME, args.destination)
        else:
            path = snapshot_workspace(args.source, args.directory / DATABASE_NAME, restore=True)
    except (OSError, sqlite3.Error, ValueError) as error:
        parser.exit(1, f"PROSPECTX {args.command} failed: {error}\n")
    print(path)


if __name__ == "__main__":
    main()
