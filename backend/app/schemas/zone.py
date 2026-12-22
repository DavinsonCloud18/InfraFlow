from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.component import ComponentStatus, ComponentSummaryResponse, EnvironmentType

ZoneType = Literal[
    "internet",
    "dmz",
    "web",
    "application",
    "database",
    "internal",
    "monitoring",
    "external",
    "custom",
]

ZoneSortBy = Literal["name", "zone_type", "environment", "created_at", "updated_at"]
SortOrder = Literal["asc", "desc"]
HEX_COLOR_PATTERN = re.compile(r"^#[0-9a-fA-F]{6}$")


def _ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _strip_optional(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned if cleaned else None


class ZoneCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    zone_type: ZoneType
    environment: EnvironmentType = "unspecified"
    description: str | None = Field(default=None, max_length=4000)
    color: str | None = Field(default=None, max_length=20)

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Zone name cannot be empty.")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_desc(cls, v: str | None) -> str | None:
        return _strip_optional(v)

    @field_validator("color")
    @classmethod
    def check_color(cls, v: str | None) -> str | None:
        cleaned = _strip_optional(v)
        if cleaned is None:
            return None
        if not HEX_COLOR_PATTERN.match(cleaned):
            raise ValueError("Zone color must be a 6-digit hex code (e.g. #2563eb).")
        return cleaned


class ZoneUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    zone_type: ZoneType
    environment: EnvironmentType
    description: str | None = Field(default=None, max_length=4000)
    color: str | None = Field(default=None, max_length=20)

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Zone name cannot be empty.")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_desc(cls, v: str | None) -> str | None:
        return _strip_optional(v)

    @field_validator("color")
    @classmethod
    def check_color(cls, v: str | None) -> str | None:
        cleaned = _strip_optional(v)
        if cleaned is None:
            return None
        if not HEX_COLOR_PATTERN.match(cleaned):
            raise ValueError("Zone color must be a 6-digit hex code (e.g. #2563eb).")
        return cleaned


class ZoneLinkSummary(BaseModel):
    """Live zone projection attached to DiagramZone responses."""

    id: str
    name: str
    zone_type: ZoneType
    environment: EnvironmentType
    description: str | None
    color: str | None
    status: ComponentStatus
    component_count: int


class ZoneSummaryResponse(BaseModel):
    id: str
    name: str
    zone_type: ZoneType
    environment: EnvironmentType
    description: str | None
    color: str | None
    status: ComponentStatus
    component_count: int
    diagram_count: int
    created_at: datetime
    updated_at: datetime
    archived_at: datetime | None

    @field_validator("created_at", "updated_at", mode="after")
    @classmethod
    def normalize_utc(cls, v: datetime) -> datetime:
        return _ensure_utc(v)

    @field_validator("archived_at", mode="after")
    @classmethod
    def normalize_optional_utc(cls, v: datetime | None) -> datetime | None:
        return _ensure_utc(v) if v is not None else None


class ZoneDetailResponse(ZoneSummaryResponse):
    components: list[ComponentSummaryResponse] = Field(default_factory=list)


class PaginatedZonesResponse(BaseModel):
    items: list[ZoneSummaryResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
