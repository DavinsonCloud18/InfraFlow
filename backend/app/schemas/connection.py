from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.component import ComponentStatus, ComponentType, EnvironmentType, IPAddressResponse

ConnectionProtocol = Literal["tcp", "udp", "icmp", "other"]
ConnectionSortBy = Literal["name", "created_at", "updated_at"]
SortOrder = Literal["asc", "desc"]
ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def _ensure_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _strip_optional(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned if cleaned else None


class ConnectionPortInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    protocol: ConnectionProtocol
    port: int | None = Field(default=None, ge=1, le=65535)
    description: str | None = Field(default=None, max_length=300)

    @field_validator("description")
    @classmethod
    def clean_desc(cls, v: str | None) -> str | None:
        return _strip_optional(v)

    @model_validator(mode="after")
    def validate_protocol_port_rules(self) -> ConnectionPortInput:
        if self.protocol in ("tcp", "udp"):
            if self.port is None:
                raise ValueError(
                    f"Protocol '{self.protocol.upper()}' requires a valid port number (1-65535)."
                )
        elif self.protocol == "icmp":
            if self.port is not None:
                raise ValueError("Protocol 'ICMP' does not accept a port number.")
        return self


class ConnectionCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, max_length=200)
    environment: EnvironmentType | None = None
    source_component_id: str = Field(min_length=1, max_length=64)
    destination_component_id: str = Field(min_length=1, max_length=64)
    source_assignment_id: str | None = Field(default=None, max_length=64)
    destination_assignment_id: str | None = Field(default=None, max_length=64)
    purpose: str | None = Field(default=None, max_length=500)
    description: str | None = Field(default=None, max_length=4000)
    ports: list[ConnectionPortInput] = Field(min_length=1, max_length=100)

    @field_validator("name", "purpose", "description")
    @classmethod
    def clean_optional(cls, v: str | None) -> str | None:
        return _strip_optional(v)

    @field_validator("source_component_id", "destination_component_id")
    @classmethod
    def check_ids(cls, v: str) -> str:
        if not ID_PATTERN.match(v):
            raise ValueError("Invalid component identifier format.")
        return v

    @model_validator(mode="after")
    def validate_endpoints_and_ports(self) -> ConnectionCreateRequest:
        if self.source_component_id == self.destination_component_id:
            raise ValueError("Source and destination components must be different.")
        seen: set[tuple[str, int | None]] = set()
        for p in self.ports:
            key = (p.protocol, p.port)
            if key in seen:
                label = f"{p.protocol.upper()}:{p.port}" if p.port is not None else p.protocol.upper()
                raise ValueError(f"Duplicate protocol/port entry '{label}' in the same connection.")
            seen.add(key)
        return self


class ConnectionUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, max_length=200)
    environment: EnvironmentType | None = None
    source_component_id: str = Field(min_length=1, max_length=64)
    destination_component_id: str = Field(min_length=1, max_length=64)
    source_assignment_id: str | None = Field(default=None, max_length=64)
    destination_assignment_id: str | None = Field(default=None, max_length=64)
    purpose: str | None = Field(default=None, max_length=500)
    description: str | None = Field(default=None, max_length=4000)
    ports: list[ConnectionPortInput] = Field(min_length=1, max_length=100)

    @field_validator("name", "purpose", "description")
    @classmethod
    def clean_optional(cls, v: str | None) -> str | None:
        return _strip_optional(v)

    @field_validator("source_component_id", "destination_component_id")
    @classmethod
    def check_ids(cls, v: str) -> str:
        if not ID_PATTERN.match(v):
            raise ValueError("Invalid component identifier format.")
        return v

    @model_validator(mode="after")
    def validate_endpoints_and_ports(self) -> ConnectionUpdateRequest:
        if self.source_component_id == self.destination_component_id:
            raise ValueError("Source and destination components must be different.")
        seen: set[tuple[str, int | None]] = set()
        for p in self.ports:
            key = (p.protocol, p.port)
            if key in seen:
                label = f"{p.protocol.upper()}:{p.port}" if p.port is not None else p.protocol.upper()
                raise ValueError(f"Duplicate protocol/port entry '{label}' in the same connection.")
            seen.add(key)
        return self


class ConnectionPortResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    connection_id: str
    protocol: ConnectionProtocol
    port: int | None
    description: str | None
    created_at: datetime
    updated_at: datetime

    @field_validator("created_at", "updated_at", mode="after")
    @classmethod
    def normalize_utc(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


class ConnectionEndpointSummary(BaseModel):
    id: str
    name: str
    component_type: ComponentType
    hostname: str | None
    environment: EnvironmentType
    status: ComponentStatus
    primary_ip: str | None
    zone_id: str | None
    zone_name: str | None
    ip_addresses: list[IPAddressResponse] = Field(default_factory=list)


class ConnectionLinkSummary(BaseModel):
    """Live connection projection attached to linked DiagramEdge responses."""

    id: str
    name: str | None
    source_component_id: str
    source_component_name: str
    destination_component_id: str
    destination_component_name: str
    purpose: str | None
    description: str | None
    status: ComponentStatus
    requires_attention: bool
    ports: list[ConnectionPortResponse]


class ConnectionSummaryResponse(BaseModel):
    id: str
    name: str | None
    source_component_id: str
    source_component_name: str
    source_component_status: ComponentStatus
    destination_component_id: str
    destination_component_name: str
    destination_component_status: ComponentStatus
    environment: EnvironmentType
    purpose: str | None
    description: str | None
    status: ComponentStatus
    requires_attention: bool
    ports: list[ConnectionPortResponse]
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


class ConnectionLinkedDiagramRef(BaseModel):
    diagram_id: str
    diagram_name: str
    edge_id: str


class ConnectionDetailResponse(BaseModel):
    id: str
    name: str | None
    purpose: str | None
    description: str | None
    environment: EnvironmentType
    status: ComponentStatus
    requires_attention: bool
    source_component: ConnectionEndpointSummary
    destination_component: ConnectionEndpointSummary
    ports: list[ConnectionPortResponse]
    diagrams: list[ConnectionLinkedDiagramRef]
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


class PaginatedConnectionsResponse(BaseModel):
    items: list[ConnectionSummaryResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
