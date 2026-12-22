from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.component import ComponentType, EnvironmentType

DiscoveryMethod = Literal["icmp", "tcp"]
DiscoverySessionStatus = Literal[
    "draft",
    "pending",
    "running",
    "completed",
    "completed_with_errors",
    "failed",
    "cancelled",
]
DiscoveryHostAvailability = Literal["responsive", "no_response", "error", "not_tested"]
DiscoveryPortResultStatus = Literal["open", "closed", "filtered_no_response", "error"]
DiscoveryMatchStatus = Literal["no_match", "exact_ip_match", "multiple_matches"]
DiscoveryImportStatus = Literal["not_imported", "imported", "excluded"]
DiscoveryImportAction = Literal["create", "link"]
SortOrder = Literal["asc", "desc"]


def _ensure_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _strip_opt(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned if cleaned else None


class DiscoverySessionCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    target_scope: str = Field(min_length=2, max_length=4000)
    discovery_methods: list[DiscoveryMethod] = Field(min_length=1)
    selected_ports: list[int] = Field(default_factory=list)

    @field_validator("name", "target_scope")
    @classmethod
    def strip_required(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty.")
        return cleaned

    @field_validator("description")
    @classmethod
    def strip_description(cls, value: str | None) -> str | None:
        return _strip_opt(value)


class DiscoverySessionUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    target_scope: str | None = Field(default=None, min_length=2, max_length=4000)
    discovery_methods: list[DiscoveryMethod] | None = Field(default=None, min_length=1)
    selected_ports: list[int] | None = Field(default=None)


class DiscoverySessionStartRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    authorization_confirmed: bool


class DiscoveryScopeValidationResponse(BaseModel):
    valid: bool
    target_count: int
    resolved_targets_preview: list[str]
    discovery_methods: list[DiscoveryMethod]
    selected_ports: list[int]
    estimated_max_operations: int
    execution_origin: str
    warnings: list[str]


class DiscoverySessionResponse(BaseModel):
    id: str
    name: str
    description: str | None
    target_scope: str
    target_count: int
    discovery_methods: list[DiscoveryMethod]
    selected_ports: list[int]
    execution_origin: str
    authorization_confirmed: bool
    authorization_confirmed_at: datetime | None
    status: DiscoverySessionStatus
    completed_targets: int
    error_count: int
    discovered_host_count: int = 0
    awaiting_review_count: int = 0
    imported_count: int = 0
    started_at: datetime | None
    completed_at: datetime | None
    created_at: datetime
    updated_at: datetime

    @field_validator(
        "authorization_confirmed_at",
        "started_at",
        "completed_at",
        "created_at",
        "updated_at",
    )
    @classmethod
    def ensure_utc_ts(cls, value: datetime | None) -> datetime | None:
        return _ensure_utc(value)


class PaginatedDiscoverySessionsResponse(BaseModel):
    items: list[DiscoverySessionResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class DiscoveryPortResultResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    discovery_host_id: str
    port: int
    protocol: str
    result: DiscoveryPortResultStatus
    response_time_ms: float | None
    error_code: str | None
    tested_at: datetime

    @field_validator("tested_at")
    @classmethod
    def ensure_utc_tested(cls, value: datetime) -> datetime:
        normalized = _ensure_utc(value)
        assert normalized is not None
        return normalized


class DiscoveryImportRecordResponse(BaseModel):
    id: str
    discovery_host_id: str
    component_id: str
    component_name: str | None = None
    import_action: str
    imported_at: datetime

    @field_validator("imported_at")
    @classmethod
    def ensure_utc_imported(cls, value: datetime) -> datetime:
        normalized = _ensure_utc(value)
        assert normalized is not None
        return normalized


class DiscoveryInventoryMatchSummary(BaseModel):
    id: str
    name: str
    component_type: ComponentType
    environment: EnvironmentType
    status: str


class DiscoveryHostResponse(BaseModel):
    id: str
    session_id: str
    ip_address: str
    address_type: Literal["ipv4", "ipv6"]
    hostname: str | None
    host_availability: DiscoveryHostAvailability
    inventory_match_id: str | None
    match_status: DiscoveryMatchStatus
    matched_components: list[DiscoveryInventoryMatchSummary]
    import_status: DiscoveryImportStatus
    discovered_at: datetime
    port_results: list[DiscoveryPortResultResponse]
    import_records: list[DiscoveryImportRecordResponse]

    @field_validator("discovered_at")
    @classmethod
    def ensure_utc_discovered(cls, value: datetime) -> datetime:
        normalized = _ensure_utc(value)
        assert normalized is not None
        return normalized


class PaginatedDiscoveryHostsResponse(BaseModel):
    items: list[DiscoveryHostResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class DiscoveryHostImportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: DiscoveryImportAction = "create"
    # Fields when action == "create"
    name: str | None = Field(default=None, min_length=1, max_length=200)
    component_type: ComponentType = "application_server"
    environment: EnvironmentType = "unspecified"
    zone_id: str | None = Field(default=None, max_length=64)
    owner: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    # Fields when action == "link"
    existing_component_id: str | None = Field(default=None, max_length=64)
    add_ip_if_missing: bool = False


class DiscoveryBulkImportItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    host_id: str = Field(min_length=1, max_length=64)
    action: DiscoveryImportAction = "create"
    name: str | None = Field(default=None, min_length=1, max_length=200)
    component_type: ComponentType = "application_server"
    environment: EnvironmentType = "unspecified"
    zone_id: str | None = Field(default=None, max_length=64)
    owner: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    existing_component_id: str | None = Field(default=None, max_length=64)
    add_ip_if_missing: bool = False


class DiscoveryBulkImportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[DiscoveryBulkImportItem] = Field(min_length=1, max_length=64)


class DiscoveryBulkImportResponse(BaseModel):
    imported_count: int
    records: list[DiscoveryImportRecordResponse]


class DiscoveryLimitsResponse(BaseModel):
    max_targets_per_session: int
    max_ports_per_target: int
    max_concurrency: int
    per_operation_timeout_seconds: float
    max_session_duration_seconds: float
    max_active_sessions: int
    allow_public_ips: bool
    execution_origin: str


class DiscoveryOverviewResponse(BaseModel):
    total_sessions: int
    running_sessions: int
    completed_sessions: int
    total_discovered_hosts: int
    awaiting_review_hosts: int
    imported_hosts: int
    limits: DiscoveryLimitsResponse
