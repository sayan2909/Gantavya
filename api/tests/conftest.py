import os
from collections.abc import Iterator
from pathlib import Path

import psycopg
import pytest
from psycopg import Connection
from psycopg.rows import dict_row

from app.db.migrate import DEFAULT_MIGRATIONS_DIR, apply_migrations


@pytest.fixture(scope="session")
def test_database_url() -> str:
    """Return a Postgres connection string for DB integration tests, or skip."""
    url = os.getenv("TEST_DATABASE_URL") or os.getenv("DATABASE_URL") or ""
    if not url:
        pytest.skip("TEST_DATABASE_URL / DATABASE_URL not set; skipping Postgres integration test")
    return url


@pytest.fixture()
def db_conn(test_database_url: str) -> Iterator[Connection]:
    """Provide a migrated Postgres connection rolled back after each test."""
    with psycopg.connect(
        test_database_url,
        prepare_threshold=None,
        row_factory=dict_row,
    ) as conn:
        apply_migrations(conn, DEFAULT_MIGRATIONS_DIR)
        with conn.transaction() as tx:
            yield conn
            tx.rollback = True
            raise _RollbackTest()


@pytest.fixture(scope="session")
def seed_dir() -> Path:
    return Path(__file__).resolve().parents[2] / "db" / "seed"


class _RollbackTest(Exception):
    pass
