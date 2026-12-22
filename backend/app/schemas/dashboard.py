from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, field_validator

ActivityEntityType = Literal[
    "component", "zone", "connection", "network_test", "diagram", "discovery_session"
]
AttentionSeverity = Literal["warning", "info", "error"]
SearchEntityType = Literal["diagram", "component", "zone", "connection", "discovery_session"]


def _ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


class DashboardCounts(BaseModel):
    total_components: int
    active_components: int
    archived_components: int
    total_zones: int
    active_zones: int
    total_connections: int
    active_connections: int
    verified_connections: int
    partially_verified_connections: int
    failed_connections: int
    untested_connections: int
    error_or_unknown_connections: int
    indirect_only_connections: int
    total_diagrams: int
    total_discovery_sessions: int = 0
    discovery_awaiting_review: int = 0


class DistributionItem(BaseModel):
    key: str
    label: str
    count: int
    color: str | None = None


class RecentActivityItem(BaseModel):
    id: str
    activity_type: str
    entity_type: ActivityEntityType
    entity_id: str
    entity_name: str
    summary: str
    status: str | None = None
    timestamp: datetime

    @field_validator("timestamp")
    @classmethod
    def ensure_utc_ts(cls, value: datetime) -> datetime:
        return _ensure_utc(value)


class RecentDiagramItem(BaseModel):
    id: str
    name: str
    description: str | None
    updated_at: datetime
    node_count: int
    component_count: int
    edge_count: int
    connection_count: int

    @field_validator("updated_at")
    @classmethod
    def ensure_utc_updated(cls, value: datetime) -> datetime:
        return _ensure_utc(value)


class AttentionItem(BaseModel):
    id: str
    category: str
    severity: AttentionSeverity
    title: str
    description: str
    entity_type: ActivityEntityType
    entity_id: str


class DashboardOverviewResponse(BaseModel):
    counts: DashboardCounts
    components_by_type: list[DistributionItem]
    components_by_environment: list[DistributionItem]
    components_by_zone: list[DistributionItem]
    recent_activity: list[RecentActivityItem]
    recent_diagrams: list[RecentDiagramItem]
    attention_items: list[AttentionItem]


class GlobalSearchResultItem(BaseModel):
    id: str
    entity_type: SearchEntityType
    title: str
    subtitle: str | None = None
    status: str | None = None
    matched_field: str | None = None


class GlobalSearchResponse(BaseModel):
    query: str
    total: int
    items: list[GlobalSearchResultItem]
