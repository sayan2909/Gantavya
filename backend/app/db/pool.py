from collections.abc import Iterator
from contextlib import contextmanager

from psycopg import Connection
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from app.core.config import get_settings
from app.db.demo import get_demo_conn

_pool: ConnectionPool | None = None


def create_pool(
    database_url: str,
    *,
    min_size: int = 1,
    max_size: int = 10,
    open_pool: bool = True,
) -> ConnectionPool:
    """Create a psycopg ConnectionPool safe for Supabase's transaction pooler."""
    if not database_url:
        raise ValueError("DATABASE_URL is not configured")
    return ConnectionPool(
        conninfo=database_url,
        min_size=min_size,
        max_size=max_size,
        open=open_pool,
        kwargs={"prepare_threshold": None, "row_factory": dict_row},
    )


def init_pool(database_url: str | None = None) -> ConnectionPool:
    """Initialise the module-level connection pool if not already created."""
    global _pool
    if _pool is None:
        url = database_url if database_url is not None else get_settings().database_url
        _pool = create_pool(url)
    return _pool


def get_pool() -> ConnectionPool:
    """Return the active connection pool, initialising it if necessary."""
    return init_pool()


def close_pool() -> None:
    """Close and clear the module-level connection pool."""
    global _pool
    if _pool is not None:
        _pool.close()
        _pool = None


@contextmanager
def get_conn() -> Iterator[Connection]:
    """Yield a pooled database connection."""
    pool = get_pool()
    with pool.connection() as conn:
        yield conn


def db_session() -> Iterator[Connection]:
    """FastAPI dependency yielding a pooled database connection (or local demo store)."""
    settings = get_settings()
    if not settings.database_url and settings.app_env == "local":
        yield get_demo_conn()  # type: ignore[misc]
        return
    with get_conn() as conn:
        yield conn
