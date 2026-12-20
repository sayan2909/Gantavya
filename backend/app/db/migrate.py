import argparse
import sys
from pathlib import Path

import psycopg
from psycopg import Connection
from psycopg.rows import dict_row

from app.core.config import get_settings

DEFAULT_MIGRATIONS_DIR = Path(__file__).resolve().parents[2] / "db" / "migrations"


def ensure_migrations_table(conn: Connection) -> None:
    """Create the schema_migrations tracking table if it does not exist."""
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version TEXT PRIMARY KEY,
            applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        """
    )


def get_applied_migrations(conn: Connection) -> set[str]:
    """Return the set of migration filenames already applied."""
    rows = conn.execute("SELECT version FROM schema_migrations").fetchall()
    return {row["version"] for row in rows}


def apply_migrations(
    conn: Connection,
    migrations_dir: Path = DEFAULT_MIGRATIONS_DIR,
) -> list[str]:
    """Apply unapplied .sql migration files in filename order and record each."""
    if not migrations_dir.exists():
        raise FileNotFoundError(f"Migrations directory not found: {migrations_dir}")

    with conn.transaction():
        ensure_migrations_table(conn)

    applied = get_applied_migrations(conn)
    sql_files = sorted(migrations_dir.glob("*.sql"), key=lambda p: p.name)
    newly_applied: list[str] = []

    for path in sql_files:
        if path.name in applied:
            continue
        sql = path.read_text(encoding="utf-8")
        with conn.transaction():
            conn.execute(sql)
            conn.execute(
                "INSERT INTO schema_migrations (version) VALUES (%s)",
                (path.name,),
            )
        newly_applied.append(path.name)

    return newly_applied


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Apply Gantavya SQL migrations.")
    parser.add_argument(
        "--dir",
        type=Path,
        default=DEFAULT_MIGRATIONS_DIR,
        help="Path to SQL migrations directory",
    )
    args = parser.parse_args(argv)

    database_url = get_settings().database_url
    if not database_url:
        print("Error: DATABASE_URL is not set", file=sys.stderr)
        return 1

    with psycopg.connect(
        database_url,
        prepare_threshold=None,
        row_factory=dict_row,
    ) as conn:
        applied = apply_migrations(conn, args.dir)

    if applied:
        for name in applied:
            print(f"Applied {name}")
    else:
        print("No pending migrations")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
