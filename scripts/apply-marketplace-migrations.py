"""Apply the marketplace foundation migrations to the configured database.

This helper reads the complete SQL files from disk and executes them with
psycopg2, so the Supabase SQL Editor's selection/truncation quirks cannot
produce partial-statement syntax errors.

Usage:
    backend\\venv\\Scripts\\python.exe scripts\\apply-marketplace-migrations.py
    backend\\venv\\Scripts\\python.exe scripts\\apply-marketplace-migrations.py --file db/migrations/20261204_marketplace_foundation.sql

The database URL is read from ``DATABASE_URL`` in ``backend/.env`` (or the
environment). Transaction-pooler URLs on port 6543 are switched to the session
pooler on port 5432, which is the supported connection for DDL and multi-
statement migration scripts.
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import psycopg2
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_FILES = (
    ROOT / "db" / "migrations" / "20261204_marketplace_foundation.sql",
    ROOT / "db" / "migrations" / "20261204_service_provider_foundation.sql",
    ROOT / "db" / "migrations" / "20261204_marketplace_discovery_indexes.sql",
    ROOT / "db" / "migrations" / "20261204_ev_services_backend.sql",
)


def normalize_url(url: str, use_session_pooler: bool = True) -> str:
    url = url.replace("postgresql+psycopg2://", "postgresql://")
    url = url.replace("postgresql+psycopg://", "postgresql://")
    if not use_session_pooler:
        return url
    parts = urlsplit(url)
    if parts.port == 6543:
        netloc = parts.netloc.replace(":6543", ":5432")
        url = urlunsplit(
            (parts.scheme, netloc, parts.path, parts.query, parts.fragment)
        )
    return url


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Apply EV Grid marketplace migrations from disk.",
    )
    parser.add_argument(
        "--file",
        action="append",
        dest="files",
        help="Migration file to apply. Repeat for multiple files. Defaults to both marketplace migrations.",
    )
    parser.add_argument(
        "--env-file",
        default=str(ROOT / "backend" / ".env"),
        help="Path to the .env file containing DATABASE_URL.",
    )
    parser.add_argument(
        "--keep-port",
        action="store_true",
        help="Do not switch a transaction-pooler URL (6543) to the session pooler (5432).",
    )
    args = parser.parse_args()

    load_dotenv(args.env_file)
    raw_url = os.getenv("DATABASE_URL", "").strip()
    if not raw_url:
        print(
            f"DATABASE_URL is not set in {args.env_file} or the environment.",
            file=sys.stderr,
        )
        return 1

    files = (
        [Path(item) for item in args.files]
        if args.files
        else list(DEFAULT_FILES)
    )
    for path in files:
        if not path.is_file():
            print(f"Migration file not found: {path}", file=sys.stderr)
            return 1

    url = normalize_url(raw_url, use_session_pooler=not args.keep_port)
    host = urlsplit(url).hostname or "unknown"
    port = urlsplit(url).port or 5432
    print(f"Connecting to {host}:{port} ...")

    connection = psycopg2.connect(url)
    connection.autocommit = True
    try:
        for path in files:
            sql = path.read_text(encoding="utf-8")
            label = path.relative_to(ROOT) if path.is_relative_to(ROOT) else path
            print(f"Applying {label} ...")
            try:
                with connection.cursor() as cursor:
                    cursor.execute(sql)
            except Exception as exc:  # noqa: BLE001 - surface the server error
                connection.rollback()
                print(f"FAILED {label}: {exc}", file=sys.stderr)
                return 1
            print(f"  applied {label}")
    finally:
        connection.close()

    print("All marketplace migrations applied successfully.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
