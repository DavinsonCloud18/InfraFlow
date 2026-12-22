from __future__ import annotations

from collections.abc import Generator

from fastapi import Request
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.database.session import get_db as _get_db


def get_app_settings(request: Request) -> Settings:
    """FastAPI dependency returning the active application settings."""
    return getattr(request.app.state, "settings", None) or get_settings()


def get_db(request: Request) -> Generator[Session, None, None]:
    """FastAPI dependency yielding a managed SQLAlchemy database session."""
    yield from _get_db(request)
