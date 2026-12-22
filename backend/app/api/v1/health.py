from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.database.session import check_database_connection
from app.dependencies import get_app_settings, get_db
from app.schemas.common import DatabaseHealth, HealthResponse

router = APIRouter(prefix="/health", tags=["health"])


@router.get("", response_model=HealthResponse, summary="Check local backend and database health")
def get_health(
    settings: Settings = Depends(get_app_settings),
    db: Session = Depends(get_db),
) -> HealthResponse:
    db_info = check_database_connection(db)

    return HealthResponse(
        status="ok",
        application=settings.app_name,
        version=settings.app_version,
        environment=settings.environment,
        timestamp=datetime.now(timezone.utc),
        database=DatabaseHealth(**db_info),
    )
