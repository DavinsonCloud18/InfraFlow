from __future__ import annotations

from collections.abc import Generator
from pathlib import Path
from typing import Any

from fastapi import Request
from sqlalchemy import Engine, create_engine, event, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import Settings, get_settings


def _ensure_sqlite_parent_dir(database_url: str) -> bool:
    """Create parent directory for file-backed SQLite databases. Returns True if file-backed."""
    url = make_url(database_url)
    if not url.drivername.startswith("sqlite"):
        return False

    db_path = url.database
    if not db_path or db_path == ":memory:":
        return False

    Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    return True


def build_engine(settings: Settings) -> Engine:
    """Build a SQLAlchemy engine with SQLite foreign-key enforcement and WAL configuration."""
    database_url = settings.resolved_database_url
    is_sqlite = make_url(database_url).drivername.startswith("sqlite")
    is_file_sqlite = _ensure_sqlite_parent_dir(database_url)

    connect_args: dict[str, Any] = {}
    if is_sqlite:
        connect_args["check_same_thread"] = False

    engine = create_engine(
        database_url,
        connect_args=connect_args,
        future=True,
        pool_pre_ping=True,
    )

    if is_sqlite:
        @event.listens_for(engine, "connect")
        def _set_sqlite_pragmas(dbapi_connection: Any, _: Any) -> None:
            cursor = dbapi_connection.cursor()
            try:
                cursor.execute("PRAGMA foreign_keys=ON")
                cursor.execute(f"PRAGMA busy_timeout={int(settings.sqlite_busy_timeout_ms)}")
                if is_file_sqlite and settings.sqlite_wal_mode:
                    cursor.execute("PRAGMA journal_mode=WAL")
                    cursor.execute("PRAGMA synchronous=NORMAL")
            finally:
                cursor.close()

    return engine


def build_session_factory(engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(
        bind=engine,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
    )


def check_database_connection(session: Session) -> dict[str, Any]:
    """Verify database responsiveness and active SQLite integrity pragmas."""
    session.execute(text("SELECT 1")).scalar_one()
    dialect = session.bind.dialect.name if session.bind is not None else "unknown"

    details: dict[str, Any] = {"status": "ok", "dialect": dialect}
    if dialect == "sqlite":
        foreign_keys = session.execute(text("PRAGMA foreign_keys")).scalar_one()
        journal_mode = session.execute(text("PRAGMA journal_mode")).scalar_one()
        details["foreign_keys_enabled"] = bool(foreign_keys)
        details["journal_mode"] = str(journal_mode)
    return details


def get_db(request: Request) -> Generator[Session, None, None]:
    """FastAPI dependency yielding a managed database session bound to app state."""
    session_factory: sessionmaker[Session] | None = getattr(
        request.app.state, "session_factory", None
    )
    if session_factory is None:
        settings = getattr(request.app.state, "settings", None) or get_settings()
        engine = build_engine(settings)
        session_factory = build_session_factory(engine)
        request.app.state.engine = engine
        request.app.state.session_factory = session_factory

    db = session_factory()
    try:
        yield db
    finally:
        db.close()
