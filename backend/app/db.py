"""PostgreSQL + PostGIS connection management (psycopg pool with pure-Python pg8000 fallback)."""

from __future__ import annotations

import logging
import ssl
from contextlib import contextmanager
from typing import Any, Iterator
from urllib.parse import parse_qs, urlparse

from app.config import get_settings

logger = logging.getLogger("roadbouncer.db")
_pool: Any = None
_driver_mode: str = "unconfigured"


class DatabaseUnavailableError(RuntimeError):
    pass


class _Pg8000DictCursor:
    """Wraps a pg8000 DBAPI cursor to yield dict rows compatible with psycopg dict_row."""

    def __init__(self, raw_cur: Any) -> None:
        self._cur = raw_cur

    def __enter__(self) -> "_Pg8000DictCursor":
        return self

    def __exit__(self, *_args: Any) -> None:
        self._cur.close()

    def execute(self, sql: str, params: Any = None) -> None:
        if params is None:
            self._cur.execute(sql)
        else:
            self._cur.execute(sql, tuple(params))

    @property
    def rowcount(self) -> int:
        return self._cur.rowcount

    def _to_dict(self, row: tuple | None) -> dict[str, Any] | None:
        if row is None:
            return None
        cols = [d[0] for d in (self._cur.description or [])]
        return dict(zip(cols, row))

    def fetchone(self) -> dict[str, Any] | None:
        return self._to_dict(self._cur.fetchone())

    def fetchall(self) -> list[dict[str, Any]]:
        rows = self._cur.fetchall() or []
        cols = [d[0] for d in (self._cur.description or [])]
        return [dict(zip(cols, r)) for r in rows]


class _Pg8000ConnWrapper:
    def __init__(self, raw_conn: Any) -> None:
        self._conn = raw_conn

    def cursor(self) -> _Pg8000DictCursor:
        return _Pg8000DictCursor(self._conn.cursor())

    def commit(self) -> None:
        self._conn.commit()

    def rollback(self) -> None:
        self._conn.rollback()

    def close(self) -> None:
        self._conn.close()


def _open_pg8000_connection(database_url: str) -> _Pg8000ConnWrapper:
    import pg8000.dbapi

    parsed = urlparse(database_url)
    qs = parse_qs(parsed.query)
    sslmode = (qs.get("sslmode", ["prefer"])[0] or "prefer").lower()
    ssl_ctx = ssl.create_default_context() if sslmode in {"require", "verify-ca", "verify-full"} else None

    raw_conn = pg8000.dbapi.connect(
        user=parsed.username or "postgres",
        password=parsed.password or "",
        host=parsed.hostname or "localhost",
        port=parsed.port or 5432,
        database=(parsed.path or "/postgres").lstrip("/"),
        ssl_context=ssl_ctx,
    )
    return _Pg8000ConnWrapper(raw_conn)


def init_pool() -> None:
    global _pool, _driver_mode
    settings = get_settings()
    if not settings.database_url:
        logger.warning("DATABASE_URL is not configured; database routes will return 503.")
        _driver_mode = "unconfigured"
        return

    try:
        from psycopg.rows import dict_row
        from psycopg_pool import ConnectionPool

        _pool = ConnectionPool(
            conninfo=settings.database_url,
            min_size=1,
            max_size=10,
            max_idle=120,
            max_lifetime=300,
            check=ConnectionPool.check_connection,
            kwargs={
                "row_factory": dict_row,
                "keepalives": 1,
                "keepalives_idle": 30,
                "keepalives_interval": 10,
                "keepalives_count": 3,
            },
            open=True,
        )
        _driver_mode = "psycopg_pool"
        logger.info("PostgreSQL connection pool initialized (psycopg).")
        return
    except ImportError as exc:
        logger.info("psycopg native driver unavailable (%s); using pure-Python pg8000 driver.", exc)
    except Exception as exc:
        logger.error("Failed to initialize psycopg pool: %s", exc)
        _pool = None
        _driver_mode = "error"
        return

    # Pure-Python pg8000 fallback (compatible with Windows App Control environments)
    _pool = settings.database_url
    _driver_mode = "pg8000"
    logger.info("PostgreSQL configured with pure-Python pg8000 driver.")


def close_pool() -> None:
    global _pool, _driver_mode
    if _driver_mode == "psycopg_pool" and _pool is not None:
        _pool.close()
    _pool = None
    _driver_mode = "unconfigured"


@contextmanager
def get_db_conn() -> Iterator[Any]:
    if _pool is None:
        raise DatabaseUnavailableError(
            "Database is not configured or unavailable. Set DATABASE_URL with PostGIS enabled."
        )
    if _driver_mode == "psycopg_pool":
        with _pool.connection() as conn:
            yield conn
        return

    conn = _open_pg8000_connection(_pool)
    try:
        yield conn
    finally:
        conn.close()


def check_db_health() -> dict:
    if _pool is None:
        return {
            "connected": False,
            "driver": _driver_mode,
            "postgis_version": None,
            "reason": "DATABASE_URL not initialized",
        }
    try:
        with get_db_conn() as conn, conn.cursor() as cur:
            cur.execute("SELECT PostGIS_Version() AS postgis_version;")
            row = cur.fetchone()
            return {
                "connected": True,
                "driver": _driver_mode,
                "postgis_version": row["postgis_version"] if row else None,
            }
    except Exception as exc:
        return {
            "connected": False,
            "driver": _driver_mode,
            "postgis_version": None,
            "reason": str(exc),
        }
