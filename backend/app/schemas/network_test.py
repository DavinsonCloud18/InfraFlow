from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

NetworkTestType = Literal["icmp", "tcp"]
ExecutionMethod = Literal["local", "pam"]
TestResultStatus = Literal["success", "failed", "error", "cancelled"]
PamResultStatus = Literal["success", "failed"]
TestApplicability = Literal["direct", "indirect", "unknown"]
PortTestStatus = Literal["untested", "verified", "failed", "error", "unknown"]
ConnectionOverallTestStatus = Literal[
    "all_verified",
    "partially_verified",
    "failed",
    "untested",
    "error_or_unknown",
]
ServerIcmpStatus = Literal["icmp_responding", "no_icmp_response", "not_tested"]
NetworkTestSortBy = Literal["tested_at", "created_at", "result", "test_type", "execution_method"]
SortOrder = Literal["asc", "desc"]


def _ensure_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _strip_optional(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned if cleaned else None


class LocalNetworkTestRequest(BaseModel):
    """Request payload to execute an on-demand Local ICMP or TCP test from the InfraFlow host."""

    model_config = ConfigDict(extra="forbid")

    test_type: NetworkTestType
    destination_ip: str = Field(min_length=2, max_length=64)
    destination_port: int | None = Field(default=None, ge=1, le=65535)
    connection_id: str | None = Field(default=None, max_length=64)
    connection_port_id: str | None = Field(default=None, max_length=64)
    target_component_id: str | None = Field(default=None, max_length=64)
    execution_origin: str | None = Field(default=None, max_length=200)
    timeout_seconds: float | None = Field(default=None, gt=0.1, le=15.0)
    attempts: int | None = Field(default=None, ge=1, le=10)
    notes: str | None = Field(default=None, max_length=2000)
    client_test_id: str | None = Field(default=None, max_length=64)

    @field_validator("test_type", mode="before")
    @classmethod
    def normalize_test_type(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @field_validator("destination_ip")
    @classmethod
    def strip_destination_ip(cls, value: str) -> str:
        return value.strip()

    @field_validator(
        "connection_id",
        "connection_port_id",
        "target_component_id",
        "execution_origin",
        "notes",
        "client_test_id",
    )
    @classmethod
    def normalize_optionals(cls, value: str | None) -> str | None:
        return _strip_optional(value)

    @model_validator(mode="after")
    def validate_protocol_port_rules(self) -> LocalNetworkTestRequest:
        if self.test_type == "icmp" and self.destination_port is not None:
            raise ValueError("ICMP tests must not specify a destination port.")
        if self.test_type == "tcp" and self.destination_port is None and self.connection_port_id is None:
            raise ValueError("TCP tests require a destination port or connection port.")
        if self.connection_id and self.test_type == "tcp" and not self.connection_port_id:
            raise ValueError("TCP tests for a Connection must specify connection_port_id.")
        return self


class PamNetworkTestRequest(BaseModel):
    """Request payload to manually record an externally executed PAM network test."""

    model_config = ConfigDict(extra="forbid")

    test_type: NetworkTestType
    execution_method: Literal["pam"] = "pam"
    execution_origin: str = Field(min_length=1, max_length=200)
    execution_component_id: str | None = Field(default=None, max_length=64)
    target_component_id: str | None = Field(default=None, max_length=64)
    connection_id: str | None = Field(default=None, max_length=64)
    connection_port_id: str | None = Field(default=None, max_length=64)
    destination_ip: str = Field(min_length=2, max_length=64)
    destination_port: int | None = Field(default=None, ge=1, le=65535)
    result: PamResultStatus
    response_time_ms: float | None = Field(default=None, ge=0.0, le=600000.0)
    packet_loss_percent: float | None = Field(default=None, ge=0.0, le=100.0)
    tested_at: datetime
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("test_type", "execution_method", "result", mode="before")
    @classmethod
    def normalize_enums(cls, value: object) -> object:
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @field_validator("execution_origin", "destination_ip")
    @classmethod
    def strip_required_strings(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty.")
        return cleaned

    @field_validator(
        "execution_component_id",
        "target_component_id",
        "connection_id",
        "connection_port_id",
        "notes",
    )
    @classmethod
    def normalize_optionals(cls, value: str | None) -> str | None:
        return _strip_optional(value)

    @field_validator("tested_at")
    @classmethod
    def normalize_tested_at(cls, value: datetime) -> datetime:
        normalized = _ensure_utc(value)
        assert normalized is not None
        return normalized

    @model_validator(mode="after")
    def validate_protocol_port_rules(self) -> PamNetworkTestRequest:
        if self.test_type == "icmp" and self.destination_port is not None:
            raise ValueError("ICMP tests must not specify a destination port.")
        if self.test_type == "tcp" and self.destination_port is None and self.connection_port_id is None:
            raise ValueError("TCP tests require a destination port or connection port.")
        if self.connection_id and self.test_type == "tcp" and not self.connection_port_id:
            raise ValueError("TCP PAM tests for a Connection must specify connection_port_id.")
        return self


class NetworkTestResponse(BaseModel):
    """Canonical immutable NetworkTest record returned by API endpoints."""

    model_config = ConfigDict(from_attributes=True)

    id: str
    test_type: NetworkTestType
    execution_method: ExecutionMethod
    execution_origin: str
    execution_component_id: str | None
    execution_component_name: str | None = None
    target_component_id: str | None
    target_component_name: str | None = None
    connection_id: str | None
    connection_name: str | None = None
    connection_source_name: str | None = None
    connection_destination_name: str | None = None
    connection_port_id: str | None
    applicability: TestApplicability | None
    source_ip_snapshot: str | None
    destination_ip: str
    protocol: NetworkTestType
    destination_port: int | None
    result: TestResultStatus
    response_time_ms: float | None
    packet_loss_percent: float | None
    attempts: int | None
    error_code: str | None
    error_message: str | None
    notes: str | None
    tested_at: datetime
    created_at: datetime
    updated_at: datetime

    @field_validator("tested_at", "created_at", "updated_at")
    @classmethod
    def ensure_utc_timestamps(cls, value: datetime) -> datetime:
        normalized = _ensure_utc(value)
        assert normalized is not None
        return normalized


class PaginatedNetworkTestsResponse(BaseModel):
    items: list[NetworkTestResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class CancelNetworkTestResponse(BaseModel):
    test_id: str
    cancelled: bool


class ConnectionPortTestingSummary(BaseModel):
    connection_port_id: str
    protocol: str
    port: int | None
    description: str | None
    status: PortTestStatus
    latest_applicable_test: NetworkTestResponse | None = None
    has_indirect_observations: bool = False
    latest_indirect_test: NetworkTestResponse | None = None


class ConnectionTestingSummaryResponse(BaseModel):
    connection_id: str
    overall_status: ConnectionOverallTestStatus
    has_indirect_observations: bool = False
    latest_applicable_test: NetworkTestResponse | None = None
    latest_indirect_test: NetworkTestResponse | None = None
    ports: list[ConnectionPortTestingSummary]


class ComponentTestingHistoryResponse(BaseModel):
    component_id: str
    icmp_status: ServerIcmpStatus
    latest_icmp_test: NetworkTestResponse | None = None
    latest_tcp_tests: list[NetworkTestResponse]
    items: list[NetworkTestResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class NetworkTestingDefaultsResponse(BaseModel):
    local_origin: str
    icmp_attempts: int
    icmp_timeout_seconds: float
    tcp_timeout_seconds: float
    max_duration_seconds: float
    max_concurrency: int
    allow_public_ips: bool


class NetworkTestingOverviewResponse(BaseModel):
    total_tests: int
    successful_tests: int
    failed_tests: int
    error_tests: int
    cancelled_tests: int
    untested_active_connections: int
    defaults: NetworkTestingDefaultsResponse
