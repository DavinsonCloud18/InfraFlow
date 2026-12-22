from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class ErrorDetail(BaseModel):
    code: str
    message: str
    details: list[dict[str, Any]] = Field(default_factory=list)


class ErrorEnvelope(BaseModel):
    error: ErrorDetail


class DatabaseHealth(BaseModel):
    status: Literal["ok", "error"]
    dialect: str
    foreign_keys_enabled: bool | None = None
    journal_mode: str | None = None


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    application: str
    version: str
    environment: str
    timestamp: datetime
    database: DatabaseHealth
